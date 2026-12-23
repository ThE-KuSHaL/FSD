const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { User, Resource, Booking } = require('./models');

const JWT_SECRET = process.env.JWT_SECRET || 'sampada_local_dev_secret_set_env_on_render';
const OPEN_MIN = 8 * 60;
const CLOSE_MIN = 20 * 60;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function auth(req, res, next) {
  const token = (req.headers.authorization || '').split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Login required (missing token).' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    if (!user) return res.status(401).json({ message: 'User not found.' });
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
}

const allow = (...roles) => (req, res, next) =>
  req.user && roles.includes(req.user.role)
    ? next()
    : res.status(403).json({ message: `Role '${req.user?.role}' cannot perform this action.` });

const toMin = (t) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(t || '') ? +t.slice(0, 2) * 60 + +t.slice(3) : null);
const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const hasOverlap = (aS, aE, bS, bE) => aS < bE && aE > bS;
const localNow = () => {
  const d = new Date();
  return {
    date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    min: d.getHours() * 60 + d.getMinutes(),
  };
};

async function checkSlot({ resourceId, date, startTime, endTime, excludeId = null }) {
  const [s, e, now] = [toMin(startTime), toMin(endTime), localNow()];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || s === null || e === null) {
    return { status: 400, message: 'Use YYYY-MM-DD date and HH:MM start/end times.' };
  }
  if (e <= s) return { status: 400, message: 'End time must be after start time.' };
  if (s < OPEN_MIN || e > CLOSE_MIN) return { status: 400, message: 'Bookings allowed between 08:00 and 20:00.' };
  if (date < now.date || (date === now.date && s <= now.min)) {
    return { status: 400, message: 'Cannot book a past date or time slot.' };
  }

  const resource = await Resource.findById(resourceId);
  if (!resource) return { status: 404, message: 'Resource not found.' };
  if (resource.status !== 'available') return { status: 409, message: `Resource is currently ${resource.status}.` };

  const active = await Booking.find({ resourceId, date, status: { $in: ['pending', 'approved'] } });
  const others = active.filter((b) => String(b._id) !== String(excludeId || ''));
  const conflicts = others.filter((b) => hasOverlap(s, e, toMin(b.startTime), toMin(b.endTime)));
  if (!conflicts.length) return { available: true, resource, conflicts: [], suggestions: { slots: [], resources: [] } };

  // Suggest free slots of the same duration on the same resource and date
  const dur = e - s;
  const startCur = date === now.date ? Math.max(OPEN_MIN, Math.ceil((now.min + 1) / 30) * 30) : OPEN_MIN;
  const slots = [];
  for (let cur = startCur; cur + dur <= CLOSE_MIN; cur += 30) {
    if (!others.some((b) => hasOverlap(cur, cur + dur, toMin(b.startTime), toMin(b.endTime)))) {
      slots.push({ startTime: toTime(cur), endTime: toTime(cur + dur), diff: Math.abs(cur - s) });
    }
  }
  slots.sort((a, b) => a.diff - b.diff);

  // Suggest equivalent free rooms/equipment of the same type
  const peers = await Resource.find({ _id: { $ne: resource._id }, type: resource.type, status: 'available' });
  const altResources = [];
  for (const peer of peers) {
    const pBookings = await Booking.find({ resourceId: peer._id, date, status: { $in: ['pending', 'approved'] } });
    if (!pBookings.some((b) => hasOverlap(s, e, toMin(b.startTime), toMin(b.endTime)))) {
      altResources.push({ _id: peer._id, name: peer.name, location: peer.location, capacity: peer.capacity });
    }
  }

  return {
    available: false,
    resource,
    conflicts: conflicts.map((c) => ({ startTime: c.startTime, endTime: c.endTime, status: c.status })),
    suggestions: {
      slots: slots.slice(0, 5).map(({ startTime: st, endTime: et }) => ({ startTime: st, endTime: et })),
      resources: altResources.slice(0, 5),
    },
  };
}

let mailer = null;
async function sendMail(to, subject, text) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.log(`[EMAIL:SKIP] ${to} | ${subject}`);
    return { sent: false };
  }
  try {
    mailer ||= nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    await mailer.sendMail({ from: process.env.EMAIL_FROM || process.env.SMTP_USER, to, subject, text });
    return { sent: true };
  } catch (err) {
    console.error('[EMAIL:ERR]', err.message);
    return { sent: false };
  }
}

async function buildAnalytics() {
  const [resources, bookings] = await Promise.all([
    Resource.find().lean(),
    Booking.find().select('resourceId startTime endTime status').lean(),
  ]);
  const statusCounts = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
  const categoryCounts = {};
  const perResource = {};
  for (const r of resources) {
    categoryCounts[r.type] = (categoryCounts[r.type] || 0) + 1;
    perResource[r._id] = { name: r.name, bookings: 0, hours: 0 };
  }
  for (const b of bookings) {
    statusCounts[b.status] = (statusCounts[b.status] || 0) + 1;
    const entry = perResource[b.resourceId];
    if (!entry) continue;
    entry.bookings += 1;
    if (['pending', 'approved'].includes(b.status)) entry.hours += Math.max(0, (toMin(b.endTime) - toMin(b.startTime)) / 60);
  }
  return {
    totals: { resources: resources.length, bookings: bookings.length, ...statusCounts },
    statusCounts,
    categoryCounts,
    resources: Object.values(perResource).map((x) => ({
      ...x,
      hours: Number(x.hours.toFixed(1)),
      utilizationPercent: Number(Math.min(100, (x.hours / 360) * 100).toFixed(1)),
    })),
  };
}

module.exports = { JWT_SECRET, wrap, auth, allow, checkSlot, sendMail, buildAnalytics };
