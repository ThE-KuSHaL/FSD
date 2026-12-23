const chartInstances = {};

function makeChart(id, type, labels, datasets, extraOptions = {}) {
  const canvas = document.getElementById(id);
  if (!canvas || !window.Chart) return;
  if (chartInstances[id]) chartInstances[id].destroy();
  chartInstances[id] = new Chart(canvas, {
    type,
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      ...extraOptions,
    },
  });
}

window.loadCharts = async function loadCharts(api, esc) {
  const [data, usersRes] = await Promise.all([api('/analytics'), api('/users')]);

  const kpiRow = document.getElementById('kpiRow');
  if (kpiRow) {
    const t = data.totals;
    const cards = [
      ['Resources', t.resources],
      ['Bookings', t.bookings],
      ['Pending', t.pending],
      ['Approved', t.approved],
      ['Rejected', t.rejected],
    ];
    kpiRow.innerHTML = cards
      .map(([label, val]) => `<div class="kpi"><span class="muted">${label}</span><strong>${val}</strong></div>`)
      .join('');
  }

  const sc = data.statusCounts;
  makeChart(
    'statusChart',
    'doughnut',
    ['Approved', 'Pending', 'Rejected', 'Cancelled'],
    [{ data: [sc.approved, sc.pending, sc.rejected, sc.cancelled], backgroundColor: ['#16a34a', '#d97706', '#dc2626', '#94a3b8'] }]
  );

  const cats = Object.entries(data.categoryCounts);
  makeChart(
    'categoryChart',
    'bar',
    cats.map(([k]) => k),
    [{ label: 'Resources', data: cats.map(([, v]) => v), backgroundColor: '#2563eb' }],
    { scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  );

  makeChart(
    'utilChart',
    'bar',
    data.resources.map((r) => r.name),
    [
      { label: 'Active Hours', data: data.resources.map((r) => r.hours), backgroundColor: '#0f172a' },
      { label: 'Bookings', data: data.resources.map((r) => r.bookings), backgroundColor: '#3b82f6' },
    ],
    { scales: { y: { beginAtZero: true } } }
  );

  const userBody = document.getElementById('userBody');
  if (userBody) {
    userBody.innerHTML = (usersRes.users || [])
      .map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td><span class="badge ${u.role}">${u.role}</span></td><td>${esc(u.department)}</td></tr>`)
      .join('');
  }
};
