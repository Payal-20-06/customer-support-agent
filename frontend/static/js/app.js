/* UI controller — every view renders from ApiService responses only. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const empty = (icon, text) => `<div class="empty"><i class="bi bi-${icon}"></i>${esc(text)}</div>`;
  const skeleton = (n = 3) => '<div class="p-3">' + '<div class="skeleton"></div>'.repeat(n) + '</div>';
  const badge = (s) => `<span class="badge-s b-${esc(s || 'neutral')}">${esc(s || 'UNKNOWN')}</span>`;
  const toast = (msg, isError = true) => {
    const el = $('#toast');
    el.style.background = isError ? 'var(--terra-soft)' : 'var(--sage-soft)';
    $('#toast-body').textContent = msg;
    bootstrap.Toast.getOrCreateInstance(el).show();
  };

  /* ---------- Navigation ---------- */
  const loaders = {};
  function show(view) {
    if (!$(`#view-${view}`)) view = 'home';
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
    $$('.navbar .nav-link').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
    bootstrap.Collapse.getInstance($('#nav'))?.hide();
    loaders[view]?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-view]');
    if (!t) return;
    e.preventDefault();
    history.replaceState(null, '', `#${t.dataset.view}`);
    show(t.dataset.view);
  });
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));

  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('visible'); io.unobserve(en.target); }
  }), { threshold: 0.15 });
  $$('.reveal').forEach((el, i) => { el.style.transitionDelay = `${(i % 4) * 90}ms`; io.observe(el); });

/* ---------- Auth ---------- */

let currentUser = null;

// Determine the current user's role
function getUserRole(user) {
  if (!user) return 'public';
  return user.is_staff ? 'staff' : 'customer';
}

// Update navbar according to authentication state
function setUser(user) {
  currentUser = user || null;

  const role = getUserRole(currentUser);

  const name = currentUser && (
    currentUser.full_name ||
    currentUser.username ||
    currentUser.email
  );

  // Login button
  $('#nav-login').classList.toggle('d-none', !!currentUser);

  // User dropdown
  $('#nav-user').classList.toggle('d-none', !currentUser);

  // Username
  $('#nav-user-name').textContent = name || '';

  // Role-based navigation
  $$('[data-nav-roles]').forEach((item) => {
    const allowedRoles = item.dataset.navRoles.split(' ');

    item.classList.toggle(
      'd-none',
      !allowedRoles.includes(role)
    );
  });

  // Start chat button
  $('#nav-start-chat').classList.toggle(
    'd-none',
    role === 'staff'
  );
}

// Normalize API user responses
function normalizeUser(data) {
  const user = data?.user ?? data;

  if (
    user &&
    (user.id != null || user.username || user.email)
  ) {
    return user;
  }

  return null;
}

// Restore existing login session
ApiService.me()
  .then((data) => {
    setUser(normalizeUser(data));
  })
  .catch(() => {
    setUser(null);
  });

// Authentication tabs
$$('[data-auth-tab]').forEach((b) => {
  b.addEventListener('click', () => {

    $$('[data-auth-tab]').forEach((x) => {
      x.classList.toggle('active', x === b);
    });

    $('#login-form').classList.toggle(
      'd-none',
      b.dataset.authTab !== 'login'
    );

    $('#signup-form').classList.toggle(
      'd-none',
      b.dataset.authTab !== 'signup'
    );

  });
});

// Common authentication handler
async function submitAuth(form, call, validate) {

  const err = $('.auth-error', form);
  const btn = $('button', form);

  const data = Object.fromEntries(new FormData(form));

  const problem = !form.checkValidity()
    ? 'Please fill in every field (password: 8+ characters).'
    : validate?.(data);

  err.classList.toggle('d-none', !problem);
  err.textContent = problem || '';

  if (problem) return;

  btn.disabled = true;

  try {

    const response = await call(data);
    const user = normalizeUser(response);

    if (!user) {
      throw new Error('Authentication succeeded, but no user information was returned.');
    }

    setUser(user);

    form.reset();

    toast('Authentication successful', false);

    const target = getUserRole(user) === 'staff'
      ? 'admin'
      : 'customer';

    history.replaceState(null, '', `#${target}`);
    show(target);

  } catch (e) {

    err.textContent = e.message;
    err.classList.remove('d-none');

  } finally {

    btn.disabled = false;

  }
}

// Login
$('#login-form').addEventListener('submit', (e) => {

  e.preventDefault();

  submitAuth(
    e.target,
    (d) => ApiService.login({
      email: d.email,
      password: d.password,
      remember: !!d.remember
    })
  );

});

// Signup
$('#signup-form').addEventListener('submit', (e) => {

  e.preventDefault();

  submitAuth(
    e.target,
    ({ password_confirm, ...d }) => ApiService.signup(d),
    (d) => (
      d.password !== d.password_confirm
        ? 'Passwords do not match.'
        : null
    )
  );

});

// Logout
$('#btn-logout').addEventListener('click', async () => {

  try {

    await ApiService.logout();

    setUser(null);

    history.replaceState(null, '', '#home');
    show('home');

    toast('Logged out successfully', false);

  } catch (e) {

    toast(`Logout failed: ${e.message}`);

  }

});
  /* ---------- Hero quick actions ---------- */
  $('#hero-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const order = $('#hero-order').value.trim(), q = $('#hero-question').value.trim();
    if (q || !order) {
      history.replaceState(null, '', '#customer'); show('customer');
      if (order) loadOrder(order);
      const input = $('#chat-input'); input.value = q; input.focus();
      if (q) $('#chat-form').requestSubmit();
    } else { history.replaceState(null, '', '#tracking'); show('tracking'); track(order); }
  });

  /* ---------- Customer chat ---------- */
  const chat = { sessionId: sessionStorage.getItem('chat_session') || null, busy: false };
  const ORDER_RE = /\b(?:order\s*(?:id|#|no\.?|number)?\s*[:#]?\s*)([A-Z0-9][A-Z0-9-]{3,})\b/i;
  const setSession = (id) => {
    if (!id) return;
    chat.sessionId = id; sessionStorage.setItem('chat_session', id);
    $('#chat-session').textContent = `Session ${id}`;
  };
  setSession(chat.sessionId);

  function bubble(role, text = '') {
    $('#chat-empty')?.remove();
    const el = document.createElement('div');
    el.className = `bubble ${role}`;
    el.textContent = text;
    $('#chat-window').append(el);
    el.scrollIntoView({ block: 'end', behavior: 'smooth' });
    return el;
  }

  $('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#chat-input'), message = input.value.trim();
    if (!message || chat.busy) return;
    input.value = ''; chat.busy = true; $('#chat-send').disabled = true;
    bubble('user', message);
    const mentioned = message.match(ORDER_RE)?.[1];
    if (mentioned) loadOrder(mentioned);
    const out = bubble('agent'); out.classList.add('typing');
    try {
      await ApiService.streamChat({ message, session_id: chat.sessionId }, (evt) => {
        if (evt.session_id) setSession(evt.session_id);
        if (evt.error) throw new Error(evt.error);
        const token = evt.token ?? evt.delta ?? evt.content;
        if (token) { out.textContent += token; out.scrollIntoView({ block: 'end' }); }
        if (evt.order_id && evt.order_id !== chat.orderId) loadOrder(evt.order_id);
        if (evt.escalated) bubble('system', 'Conversation routed to a human specialist.');
      });
      if (!out.textContent) out.textContent = 'No response received.';
    } catch (err) {
      out.remove(); bubble('system', `Unable to reach the assistant: ${err.message}`);
    } finally {
      out.classList.remove('typing'); chat.busy = false; $('#chat-send').disabled = false; input.focus();
    }
  });

  $('#btn-escalate').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const res = await ApiService.escalate({ session_id: chat.sessionId, order_id: chat.orderId, reason: 'CUSTOMER_REQUEST' });
      if (res?.session_id) setSession(res.session_id);
      bubble('system', res?.message || `A human specialist has been requested${res?.ticket_id ? ` (ticket ${res.ticket_id})` : ''}.`);
    } catch (err) { toast(`Escalation failed: ${err.message}`); btn.disabled = false; }
  });

  /* ---------- Order context drawer ---------- */
  async function loadOrder(id) {
    chat.orderId = id; $('#order-input').value = id;
    const box = $('#order-drawer'); box.innerHTML = skeleton(5);
    try {
      const o = await ApiService.getOrder(id);
      const items = o.items || [];
      const eligible = o.return_eligible ?? o.return_eligibility?.eligible;
      box.innerHTML = `
        <div class="d-flex justify-content-between align-items-start mb-2">
          <div><h3 class="h5 mb-0">#${esc(o.order_id || o.id || id)}</h3><small class="text-stone">${fmtTime(o.placed_at || o.created_at)}</small></div>
          ${badge(o.status)}</div>
        <ul class="list-group list-group-flush mb-3">${items.length ? items.map((it) => `
          <li class="list-group-item bg-transparent px-0 d-flex justify-content-between hairline">
            <span>${esc(it.name || it.product_name)} <small class="text-stone">× ${esc(it.quantity ?? it.qty ?? 1)}</small></span>
            <span>${esc(it.price ?? '')}</span></li>`).join('') : '<li class="list-group-item bg-transparent px-0 text-stone">No items on this order.</li>'}
        </ul>
        ${o.total != null ? `<div class="d-flex justify-content-between mb-3"><b>Total</b><b>${esc(o.currency || '')} ${esc(o.total)}</b></div>` : ''}
        <div class="arch-pill ${eligible ? 'pill-sage' : 'pill-terra'} mb-3">
          <i class="bi bi-${eligible ? 'check-circle' : 'x-circle'}"></i> ${eligible ? 'Eligible for return' : 'Not eligible for return'}
          ${o.return_window || o.return_deadline ? `<br><small>Window: ${esc(o.return_window || fmtTime(o.return_deadline))}</small>` : ''}
          ${o.return_reason ? `<br><small>${esc(o.return_reason)}</small>` : ''}</div>
        <button class="btn btn-ghost btn-sm w-100" data-track="${esc(o.order_id || o.id || id)}"><i class="bi bi-geo-alt"></i> View live map</button>`;
    } catch (err) { box.innerHTML = empty('exclamation-circle', `Order ${id} could not be loaded (${err.message}).`); }
  }
  $('#order-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#order-input').value.trim(); v && loadOrder(v); });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-track]');
    if (!t) return;
    history.replaceState(null, '', '#tracking'); show('tracking'); track(t.dataset.track);
  });

  /* ---------- Admin ---------- */
  const admin = { status: '', selected: null };
  const fmtKpi = (k, v) => {
    if (v == null) return '—';
    if (k === 'avg_resolution_time' && typeof v === 'number') return v >= 60 ? `${Math.round(v / 60)}m` : `${Math.round(v)}s`;
    if (k === 'csat' && typeof v === 'number') return v <= 5 ? v.toFixed(1) : `${Math.round(v)}%`;
    return v;
  };
  async function loadAdmin() {
    ApiService.getMetrics().then((m) => $$('[data-kpi]').forEach((el) => { el.textContent = fmtKpi(el.dataset.kpi, m?.[el.dataset.kpi]); }))
      .catch((err) => { $$('[data-kpi]').forEach((el) => { el.textContent = '—'; }); toast(`Metrics unavailable: ${err.message}`); });
    const list = $('#ticket-list'); list.innerHTML = skeleton(6);
    try {
      const tickets = ApiService.unwrap(await ApiService.getTickets({ status: admin.status }));
      list.innerHTML = tickets.length ? tickets.map((t) => `
        <div class="ticket ${t.id == admin.selected ? 'active' : ''}" data-ticket="${esc(t.id)}">
          <div class="d-flex justify-content-between"><b>${esc(t.customer_name || t.customer || `Ticket ${t.id}`)}</b>${badge(t.status)}</div>
          <div class="small text-stone text-truncate">${esc(t.subject || t.last_message || t.trigger_reason || '')}</div>
          <div class="small text-stone">${fmtTime(t.updated_at || t.created_at)}</div></div>`).join('')
        : empty('inbox', 'The queue is empty.');
    } catch (err) { list.innerHTML = empty('exclamation-circle', `Tickets unavailable (${err.message}).`); }
  }
  loaders.admin = loadAdmin;
  $('#btn-admin-refresh').addEventListener('click', loadAdmin);
  $('#ticket-filters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-status]'); if (!b) return;
    $$('#ticket-filters .list-group-item').forEach((x) => x.classList.toggle('active', x === b));
    admin.status = b.dataset.status; loadAdmin();
  });
  $('#ticket-list').addEventListener('click', (e) => {
    const t = e.target.closest('[data-ticket]'); if (!t) return;
    $$('.ticket').forEach((x) => x.classList.toggle('active', x === t));
    openTicket(t.dataset.ticket);
  });

  async function openTicket(id) {
    admin.selected = id;
    const box = $('#inspector'); box.innerHTML = skeleton(8);
    try {
      const t = await ApiService.getTicket(id);
      const msgs = t.messages || t.transcript || [];
      box.innerHTML = `
        <div class="p-3 border-bottom hairline d-flex justify-content-between align-items-center">
          <div><h2 class="h6 mb-0">Ticket ${esc(t.id || id)}</h2><small class="text-stone">${esc(t.customer_name || t.customer || '')}</small></div>${badge(t.status)}</div>
        ${t.trigger_reason ? `<div class="arch-pill pill-terra mx-3"><b>Escalation trigger:</b> ${esc(t.trigger_reason)}</div>` : ''}
        <div class="chat-window flex-grow-1" style="height:360px" id="inspector-msgs">${msgs.length ? msgs.map((m) => {
          const role = m.role === 'user' || m.role === 'customer' ? 'user' : m.role === 'system' ? 'system' : 'agent';
          return `<div class="bubble ${role}"><small class="d-block text-stone">${esc(m.role)} · ${fmtTime(m.timestamp || m.created_at)}</small>${esc(m.content || m.message)}</div>`;
        }).join('') : empty('chat', 'No messages in this transcript.')}</div>
        <form class="p-3 border-top hairline d-flex gap-2" id="reply-form">
          <input class="form-control" id="reply-input" placeholder="Take over with a reply…" required>
          <button class="btn btn-ink px-3">Send</button></form>`;
      const pane = $('#inspector-msgs'); pane.scrollTop = pane.scrollHeight;
      $('#reply-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = $('#reply-input').value.trim(); if (!text) return;
        try { await ApiService.replyTicket(id, text); toast('Reply sent', false); openTicket(id); }
        catch (err) { toast(`Reply failed: ${err.message}`); }
      });
    } catch (err) { box.innerHTML = empty('exclamation-circle', `Ticket could not be loaded (${err.message}).`); }
  }

  /* ---------- Telemetry ---------- */
  let teleTimer;
  async function loadTelemetry() {
    const body = $('#tele-body');
    if (!body.children.length) body.innerHTML = `<tr><td colspan="7">${skeleton(4)}</td></tr>`;
    try {
      const logs = ApiService.unwrap(await ApiService.getTelemetry({ session_id: $('#tele-search').value.trim() }));
      body.innerHTML = logs.length ? logs.map((l) => {
        const tools = l.tool_calls || l.tools || [];
        const ok = !l.error && (l.status || 'ok').toString().toLowerCase() !== 'error';
        const conf = l.confidence != null ? ` · ${Math.round(l.confidence * (l.confidence <= 1 ? 100 : 1))}%` : '';
        return `<tr>
          <td class="text-nowrap">${fmtTime(l.timestamp)}</td>
          <td><code class="text-stone">${esc(l.session_id)}</code></td>
          <td>${badge(l.routing_decision || l.route)}</td>
          <td>${tools.length ? tools.map((t) => `<span class="tool-chip">${esc(typeof t === 'string' ? t : t.name)}</span>`).join('') : '<span class="text-stone">—</span>'}</td>
          <td class="text-end">${esc(l.token_count ?? l.tokens ?? '—')}</td>
          <td class="text-end">${l.latency_ms != null ? `${esc(l.latency_ms)} ms` : '—'}</td>
          <td><span class="badge-s ${ok ? 'b-ok' : 'b-err'}" title="${esc(l.error || '')}">${ok ? 'OK' : 'ERROR'}${esc(conf)}</span></td></tr>`;
      }).join('') : `<tr><td colspan="7">${empty('activity', 'No telemetry recorded yet.')}</td></tr>`;
    } catch (err) { body.innerHTML = `<tr><td colspan="7">${empty('exclamation-circle', `Logs unavailable (${err.message}).`)}</td></tr>`; }
  }
  loaders.telemetry = loadTelemetry;
  $('#btn-tele-refresh').addEventListener('click', loadTelemetry);
  $('#tele-search').addEventListener('input', () => { clearTimeout(teleTimer?.debounce); teleTimer = { ...teleTimer, debounce: setTimeout(loadTelemetry, 350) }; });
  $('#tele-auto').addEventListener('change', (e) => {
    clearInterval(teleTimer?.poll);
    teleTimer = { ...teleTimer, poll: e.target.checked ? setInterval(loadTelemetry, 10000) : null };
  });

  /* ---------- Tracking & map ---------- */
  const STEPS = [['PLACED', 'Order Placed'], ['PACKED', 'Packed'], ['IN_TRANSIT', 'In Transit'], ['DELIVERED', 'Delivered']];
  let map, layer;
  function ensureMap() {
    if (map) return map.invalidateSize();
    map = L.map('map', { zoomControl: false, attributionControl: true }).setView([20, 0], 2);
    L.control.zoom({ position: 'topright' }).addTo(map);
    const tiles = API_CONFIG.MAP_TILES;
    L.tileLayer(tiles.url, { attribution: tiles.attribution, subdomains: 'abcd', maxZoom: 19 }).addTo(map);
    $('#map').classList.toggle('monochrome', !!tiles.monochrome);
    layer = L.layerGroup().addTo(map);
  }
  loaders.tracking = () => setTimeout(ensureMap, 50);

  const pt = (p) => (Array.isArray(p) ? p : p && [p.lat ?? p.latitude, p.lng ?? p.lon ?? p.longitude]);

  async function track(id) {
    $('#track-input').value = id;
    const panel = $('#track-panel'); panel.innerHTML = skeleton(6);
    ensureMap(); layer.clearLayers(); $('#map-card').classList.add('d-none'); $('#map-overlay').classList.remove('d-none');
    try {
      const t = await ApiService.getTracking(id);
      const status = (t.status || '').toUpperCase().replace(/\s+/g, '_');
      const idx = STEPS.findIndex(([k]) => k === status);
      const stamps = Object.fromEntries((t.milestones || []).map((m) => [(m.key || m.status || m.label || '').toUpperCase().replace(/\s+/g, '_'), m.timestamp]));
      panel.innerHTML = `
        <div class="d-flex justify-content-between mb-4"><h3 class="h5 mb-0">#${esc(t.order_id || id)}</h3>${badge(status || 'PENDING')}</div>
        <ul class="timeline mb-0">${STEPS.map(([k, label], i) => `
          <li class="${i < idx || status === 'DELIVERED' ? 'done' : i === idx ? 'current' : ''}"><span class="dot"></span>
            <b>${label}</b><br><small class="text-stone">${stamps[k] ? fmtTime(stamps[k]) : i < idx || status === 'DELIVERED' ? 'Completed' : i === idx ? 'In progress' : 'Pending'}</small></li>`).join('')}</ul>`;

      const route = (t.route || []).map(pt).filter((p) => p && p[0] != null);
      const courier = pt(t.courier || t.current_location);
      const dest = pt(t.destination) || route[route.length - 1];
      if (route.length > 1) {
        L.polyline(route, { color: '#E6E6E4', weight: 6 }).addTo(layer);
        L.polyline(route, { color: '#0A0A0A', weight: 3, className: 'route-flow' }).addTo(layer);
      }
      if (dest) L.marker(dest, { icon: L.divIcon({ className: '', html: '<div class="dest-pin"></div>', iconSize: [12, 12] }) }).addTo(layer);
      if (courier) L.marker(courier, { icon: L.divIcon({ className: '', html: '<div class="courier"><span class="ring"></span><span class="core"></span></div>', iconSize: [18, 18] }) }).addTo(layer);
      const bounds = [...route, courier, dest].filter(Boolean);
      if (bounds.length) {
        map.fitBounds(bounds, { padding: [60, 60], maxZoom: 15 });
        $('#map-overlay').classList.add('d-none');
        const card = $('#map-card'); card.classList.remove('d-none');
        $('[data-t="distance"]', card).textContent = t.distance_km != null ? `${t.distance_km} km` : (t.distance ?? '—');
        $('[data-t="eta"]', card).textContent = t.eta ? (isNaN(Date.parse(t.eta)) ? t.eta : new Date(t.eta).toLocaleTimeString([], { timeStyle: 'short' })) : '—';
        $('[data-t="carrier"]', card).textContent = t.carrier || '—';
      }
    } catch (err) { panel.innerHTML = empty('exclamation-circle', `Tracking unavailable for ${id} (${err.message}).`); }
  }
  $('#track-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#track-input').value.trim(); v && track(v); });

  show(location.hash.slice(1) || 'home');
  /* Light / Dark Theme Toggle (synced with Admin Dashboard via localStorage) */
  function applySiteTheme(mode) {
    const isDark = mode === 'dark';
    document.body.classList.toggle('dark', isDark);
    const icon = document.getElementById('site-theme-icon');
    const label = document.getElementById('site-theme-label');
    if (icon) icon.className = isDark ? 'bi bi-sun' : 'bi bi-moon-stars';
    if (label) label.textContent = isDark ? 'Light' : 'Dark';
  }
  applySiteTheme(localStorage.getItem('supportly-theme') || 'light');
  document.getElementById('site-theme-toggle')?.addEventListener('click', () => {
    const next = document.body.classList.contains('dark') ? 'light' : 'dark';
    localStorage.setItem('supportly-theme', next);
    applySiteTheme(next);
  });

  /* Cursor-moving ambient glow + Click ripple effect */
  const glow = document.createElement('div');
  glow.className = 'cursor-glow';
  document.body.appendChild(glow);
  let gx = -999, gy = -999, tx = -999, ty = -999;
  document.addEventListener('pointermove', (e) => {
    tx = e.clientX;
    ty = e.clientY;
    glow.style.opacity = '1';
  });
  document.addEventListener('pointerleave', () => { glow.style.opacity = '0'; });
  (function tickGlow() {
    gx += (tx - gx) * 0.16;
    gy += (ty - gy) * 0.16;
    glow.style.left = `${gx}px`;
    glow.style.top = `${gy}px`;
    requestAnimationFrame(tickGlow);
  })();

  document.addEventListener('pointerdown', (e) => {
    const ripple = document.createElement('span');
    ripple.className = 'click-ripple';
    ripple.style.left = `${e.clientX}px`;
    ripple.style.top = `${e.clientY}px`;
    document.body.appendChild(ripple);
    setTimeout(() => ripple.remove(), 560);
  });
})();
