const API_URL = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
  ? `${location.origin}/api`
  : 'https://your-render-backend.onrender.com/api';
const $ = (id) => document.getElementById(id);
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const showMsg = (el, text, type = 'info') => { el.className = `msg ${type}`; el.textContent = text; };

async function api(path, method = 'GET', body) {
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const res = await fetch(`${API_URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || `HTTP ${res.status}`), { data, status: res.status });
  return data;
}

function showView(isDash) {
  $('authView').classList.toggle('hidden', isDash);
  $('dashView').classList.toggle('hidden', !isDash);
}

async function initDashboard() {
  let user;
  try { user = (await api('/auth/me')).user; } catch { localStorage.removeItem('token'); return showView(false); }
  showView(true);
  $('roleBadge').textContent = user.role;
  $('roleBadge').className = `badge ${user.role}`;
  $('userLabel').textContent = `${user.name} (${user.department})`;
  $('logoutBtn').onclick = () => { localStorage.removeItem('token'); ['toast', 'slotsBox', 'bookFeedback', 'authMsg'].forEach((id) => $(id).classList.add('hidden')); showView(false); };
  $('bookingsTitle').textContent = user.role === 'admin' ? 'All Booking Requests' : 'My Bookings';
  $('bookDate').value = $('bookDate').min = today();
  document.querySelectorAll('[data-roles]').forEach((el) => el.classList.toggle('hidden', !el.dataset.roles.split(' ').includes(user.role)));

  let resources = [];
  const loadResources = async () => {
    const q = new URLSearchParams({ search: $('resSearch').value, type: $('resTypeFilter').value });
    const data = await api(`/resources?${q}`);
    resources = data.resources;
    if (!$('resType').options.length) data.types.forEach((t) => { $('resType').add(new Option(t, t)); $('resTypeFilter').add(new Option(t, t)); });
    $('resBody').innerHTML = resources.map((r) => `<tr>
      <td><strong>${esc(r.name)}</strong></td><td>${esc(r.type)}</td><td>${esc(r.location)}</td><td>${r.capacity}</td>
      <td><span class="badge ${r.status}">${r.status}</span></td>
      <td class="row"><button class="btn sm" data-slots="${r._id}" data-name="${esc(r.name)}">Slots</button>
      ${user.role === 'admin' ? `<button class="btn sm" data-edit="${r._id}">Edit</button><button class="btn sm danger" data-del="${r._id}">Del</button>` : ''}</td>
    </tr>`).join('') || '<tr><td colspan="6" class="muted">No resources found.</td></tr>';
    $('bookRes').innerHTML = resources.filter((r) => r.status === 'available').map((r) => `<option value="${r._id}">${esc(r.name)} (${esc(r.type)})</option>`).join('');
  };

  const loadBookings = async () => {
    if (user.role === 'student') return;
    const { bookings } = await api('/bookings');
    $('bookBody').innerHTML = bookings.map((b) => {
      const actions = [];
      if (user.role === 'admin' && b.status === 'pending') actions.push(`<button class="btn sm success" data-act="approved" data-id="${b._id}">Approve</button><button class="btn sm danger" data-act="rejected" data-id="${b._id}">Reject</button>`);
      if (['pending', 'approved'].includes(b.status) && (user.role === 'admin' || b.userId?._id === user._id)) actions.push(`<button class="btn sm" data-act="cancelled" data-id="${b._id}">Cancel</button>`);
      return `<tr><td>${esc(b.userId?.name)}</td><td>${esc(b.resourceId?.name)}</td><td>${b.date}<br>${b.startTime}–${b.endTime}</td>
        <td>${esc(b.purpose)}${b.remarks ? `<br><span class="muted">${esc(b.remarks)}</span>` : ''}</td>
        <td><span class="badge ${b.status}">${b.status}</span></td><td class="row">${actions.join('') || '—'}</td></tr>`;
    }).join('') || '<tr><td colspan="6" class="muted">No bookings yet.</td></tr>';
  };

  const refreshAll = () => Promise.all([loadResources(), loadBookings(), user.role === 'admin' ? window.loadCharts(api, esc) : null]);
  const showSuggestions = (message, data) => {
    const slots = (data.suggestions?.slots || []).map((s) => `<button type="button" class="btn sm" data-s="${s.startTime}" data-e="${s.endTime}">${s.startTime}–${s.endTime}</button>`).join('');
    const rooms = (data.suggestions?.resources || []).map((r) => `<button type="button" class="btn sm" data-r="${r._id}">Switch: ${esc(r.name)}</button>`).join('');
    $('bookFeedback').className = 'msg err';
    $('bookFeedback').innerHTML = `<strong>${esc(message)}</strong><div class="chips">${slots || '<span class="muted">No free slots today.</span>'}</div><div class="chips">${rooms || '<span class="muted">No free equivalent rooms.</span>'}</div>`;
  };

  $('resSearch').oninput = $('resTypeFilter').onchange = loadResources;
  $('resReset').onclick = () => { $('resForm').reset(); $('resId').value = ''; };
  $('resForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = $('resId').value;
    const body = { name: $('resName').value, type: $('resType').value, location: $('resLocation').value, capacity: Number($('resCap').value), status: $('resStatus').value };
    try { await api(id ? `/resources/${id}` : '/resources', id ? 'PUT' : 'POST', body); $('resForm').reset(); $('resId').value = ''; showMsg($('toast'), 'Resource saved.', 'ok'); refreshAll(); }
    catch (err) { showMsg($('toast'), err.message, 'err'); }
  };

  $('resBody').onclick = async (e) => {
    const d = e.target.dataset;
    if (d.slots) {
      const date = $('bookDate').value || today();
      const { slots } = await api(`/resources/${d.slots}/slots?date=${date}`);
      showMsg($('slotsBox'), slots.length ? `${d.name} busy on ${date}: ${slots.map((s) => `${s.startTime}–${s.endTime} (${s.status})`).join(', ')}` : `${d.name} is free all day on ${date} (08:00–20:00).`, 'info');
    } else if (d.edit) {
      const r = resources.find((x) => x._id === d.edit);
      if (r) { ['Id', 'Name', 'Type', 'Location', 'Status'].forEach((k) => ($(`res${k}`).value = r[k === 'Id' ? '_id' : k.toLowerCase()])); $('resCap').value = r.capacity; }
    } else if (d.del && confirm('Delete this resource?')) {
      try { await api(`/resources/${d.del}`, 'DELETE'); showMsg($('toast'), 'Resource deleted.', 'ok'); refreshAll(); } catch (err) { showMsg($('toast'), err.message, 'err'); }
    }
  };

  const bookPayload = () => ({ resourceId: $('bookRes').value, date: $('bookDate').value, startTime: $('bookStart').value, endTime: $('bookEnd').value, purpose: $('bookPurpose').value });
  $('checkBtn').onclick = async () => {
    try { const data = await api('/bookings/check', 'POST', bookPayload()); data.available ? showMsg($('bookFeedback'), 'Slot is available!', 'ok') : showSuggestions('Conflict detected! Alternatives:', data); }
    catch (err) { showMsg($('bookFeedback'), err.message, 'err'); }
  };
  $('bookForm').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/bookings', 'POST', bookPayload()); $('bookPurpose').value = ''; showMsg($('bookFeedback'), 'Booking submitted (pending approval).', 'ok'); refreshAll(); }
    catch (err) { err.status === 409 ? showSuggestions(err.message, err.data) : showMsg($('bookFeedback'), err.message, 'err'); }
  };
  $('bookFeedback').onclick = (e) => {
    if (e.target.dataset.s) { $('bookStart').value = e.target.dataset.s; $('bookEnd').value = e.target.dataset.e; $('checkBtn').click(); }
    if (e.target.dataset.r) { $('bookRes').value = e.target.dataset.r; $('checkBtn').click(); }
  };
  $('bookBody').onclick = async (e) => {
    const { act, id } = e.target.dataset;
    if (!act) return;
    const remarks = act === 'cancelled' ? '' : (prompt(`Optional remarks for ${act}:`) || '');
    try { await api(`/bookings/${id}/status`, 'PUT', { status: act, remarks }); showMsg($('toast'), `Booking marked ${act}.`, 'ok'); refreshAll(); }
    catch (err) { showMsg($('toast'), err.message, 'err'); }
  };
  await refreshAll();
}

document.addEventListener('DOMContentLoaded', () => {
  const toggle = (isReg) => {
    $('loginForm').classList.toggle('hidden', isReg);
    $('regForm').classList.toggle('hidden', !isReg);
    $('loginTab').classList.toggle('active', !isReg);
    $('regTab').classList.toggle('active', isReg);
  };
  $('loginTab').onclick = () => toggle(false);
  $('regTab').onclick = () => toggle(true);
  const authSubmit = async (path, body) => {
    try { const { token } = await api(path, 'POST', body); localStorage.setItem('token', token); initDashboard(); }
    catch (err) { showMsg($('authMsg'), err.message, 'err'); }
  };
  $('loginForm').onsubmit = (e) => { e.preventDefault(); authSubmit('/auth/login', { email: $('loginEmail').value, password: $('loginPass').value }); };
  $('regForm').onsubmit = (e) => { e.preventDefault(); authSubmit('/auth/register', { name: $('regName').value, email: $('regEmail').value, department: $('regDept').value, role: $('regRole').value, password: $('regPass').value }); };
  localStorage.getItem('token') ? initDashboard() : showView(false);
});
