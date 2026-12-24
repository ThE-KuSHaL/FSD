require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { connectDB, User, Resource, Booking, RESOURCE_TYPES, seedData } = require('./models');
const { wrap, auth, allow, checkSlot, sendMail, buildAnalytics } = require('./helpers');

const app = express();
const allowed = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: (origin, cb) => cb(null, !origin || !allowed.length || allowed.includes(origin)) }));
app.use(express.json());

const sign = (u) => jwt.sign({ id: u._id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
const pubUser = (u) => ({ _id: u._id, name: u.name, email: u.email, role: u.role, department: u.department });

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'SAMPADA Simple API' }));

app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, email, password, role = 'student', department = 'General' } = req.body;
  if (!name || !email || !password || password.length < 6) return res.status(400).json({ message: 'Name, email, and 6+ char password required.' });
  if (!['student', 'faculty'].includes(role)) return res.status(403).json({ message: 'Only student or faculty can self-register.' });
  if (await User.findOne({ email: email.toLowerCase() })) return res.status(409).json({ message: 'Email already registered.' });
  const user = await User.create({ name, email, password: await bcrypt.hash(password, 10), role, department });
  res.status(201).json({ token: sign(user), user: pubUser(user) });
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const user = await User.findOne({ email: (req.body.email || '').toLowerCase() }).select('+password');
  if (!user || !(await bcrypt.compare(req.body.password || '', user.password))) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }
  res.json({ token: sign(user), user: pubUser(user) });
}));

app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));

app.get('/api/resources', wrap(async (req, res) => {
  const filter = {};
  if (req.query.type && req.query.type !== 'all') filter.type = req.query.type;
  if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
  if (req.query.search) {
    const rx = new RegExp(req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: rx }, { location: rx }, { type: rx }];
  }
  res.json({ resources: await Resource.find(filter).sort({ type: 1, name: 1 }), types: RESOURCE_TYPES });
}));

app.get('/api/resources/:id/slots', auth, wrap(async (req, res) => {
  const slots = await Booking.find({ resourceId: req.params.id, date: req.query.date, status: { $in: ['pending', 'approved'] } })
    .select('startTime endTime status -_id').sort({ startTime: 1 });
  res.json({ slots });
}));

const pickResource = ({ name, type, location, capacity, status }) => ({ name, type, location, capacity, status });

app.post('/api/resources', auth, allow('admin'), wrap(async (req, res) => {
  res.status(201).json({ resource: await Resource.create(pickResource(req.body)) });
}));

app.put('/api/resources/:id', auth, allow('admin'), wrap(async (req, res) => {
  const resource = await Resource.findByIdAndUpdate(req.params.id, pickResource(req.body), { new: true, runValidators: true });
  if (!resource) return res.status(404).json({ message: 'Resource not found.' });
  res.json({ resource });
}));

app.delete('/api/resources/:id', auth, allow('admin'), wrap(async (req, res) => {
  const resource = await Resource.findByIdAndDelete(req.params.id);
  if (!resource) return res.status(404).json({ message: 'Resource not found.' });
  await Booking.updateMany({ resourceId: resource._id, status: { $in: ['pending', 'approved'] } }, { status: 'cancelled', remarks: 'Resource deleted.' });
  res.json({ message: 'Resource deleted.' });
}));

app.post('/api/bookings/check', auth, wrap(async (req, res) => {
  const r = await checkSlot(req.body);
  if (r.status) return res.status(r.status).json({ message: r.message });
  res.json({ available: r.available, conflicts: r.conflicts, suggestions: r.suggestions });
}));

app.post('/api/bookings', auth, allow('faculty', 'admin'), wrap(async (req, res) => {
  const { resourceId, date, startTime, endTime, purpose } = req.body;
  if (!purpose || purpose.trim().length < 3) return res.status(400).json({ message: 'Purpose is required.' });
  const r = await checkSlot({ resourceId, date, startTime, endTime });
  if (r.status) return res.status(r.status).json({ message: r.message });
  if (!r.available) return res.status(409).json({ message: 'Time slot conflict detected.', conflicts: r.conflicts, suggestions: r.suggestions });
  const booking = await Booking.create({ userId: req.user._id, resourceId, date, startTime, endTime, purpose });
  const email = await sendMail(req.user.email, `[SAMPADA] Booking Received: ${r.resource.name}`, `Pending approval for ${r.resource.name} on ${date} (${startTime}-${endTime}).`);
  res.status(201).json({ booking, email });
}));

app.get('/api/bookings', auth, allow('faculty', 'admin'), wrap(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { userId: req.user._id };
  const bookings = await Booking.find(filter).populate('userId', 'name email role').populate('resourceId', 'name type location').sort({ createdAt: -1 });
  res.json({ bookings });
}));

app.put('/api/bookings/:id/status', auth, allow('faculty', 'admin'), wrap(async (req, res) => {
  const { status, remarks = '' } = req.body;
  const booking = await Booking.findById(req.params.id).populate('userId', 'name email').populate('resourceId', 'name');
  if (!booking) return res.status(404).json({ message: 'Booking not found.' });
  const isOwner = String(booking.userId._id) === String(req.user._id);
  const isAdmin = req.user.role === 'admin';
  if (!['approved', 'rejected', 'cancelled'].includes(status)) return res.status(400).json({ message: 'Invalid status.' });
  if (['approved', 'rejected'].includes(status) && !isAdmin) return res.status(403).json({ message: 'Admin only.' });
  if (status === 'cancelled' && !isOwner && !isAdmin) return res.status(403).json({ message: 'Not your booking.' });
  if (status === 'approved') {
    const check = await checkSlot({ resourceId: booking.resourceId._id, date: booking.date, startTime: booking.startTime, endTime: booking.endTime, excludeId: booking._id });
    if (check.status) return res.status(check.status).json({ message: check.message });
    if (!check.available) return res.status(409).json({ message: 'Conflicts with another booking.', conflicts: check.conflicts });
  }
  booking.status = status;
  booking.remarks = remarks;
  await booking.save();
  const email = await sendMail(booking.userId.email, `[SAMPADA] Booking ${status.toUpperCase()}`, `${booking.resourceId.name} on ${booking.date} (${booking.startTime}-${booking.endTime}) is ${status}. ${remarks}`);
  res.json({ booking, email });
}));

app.get('/api/analytics', auth, allow('admin'), wrap(async (_req, res) => res.json(await buildAnalytics())));
app.get('/api/users', auth, allow('admin'), wrap(async (_req, res) => res.json({ users: await User.find().sort({ createdAt: -1 }) })));

app.use((err, _req, res, _next) => {
  res.status(err.name === 'ValidationError' || err.name === 'CastError' ? 400 : 500).json({ message: err.message || 'Server error.' });
});

const PORT = process.env.PORT || 5000;
connectDB()
  .then(async () => {
    if (process.argv.includes('--seed')) { await seedData(); process.exit(0); }
    app.listen(PORT, () => console.log(`[SERVER] http://localhost:${PORT}`));
  })
  .catch((err) => { console.error('[START ERROR]', err.message); process.exit(1); });
