/* Centralised API layer — edit API_CONFIG to remap Django URLs. */
const API_CONFIG = {
  BASE_URL: '',
  AUTH_LOGIN: '/api/auth/login/',
  AUTH_SIGNUP: '/api/auth/signup/',
  AUTH_LOGOUT: '/api/auth/logout/',
  AUTH_ME: '/api/auth/me/',
  CHAT_STREAM: '/api/chat/stream/',
  CHAT_ESCALATE: '/api/chat/escalate/',
  ORDER_DETAIL: (id) => `/api/orders/${encodeURIComponent(id)}/`,
  ORDER_TRACKING: (id) => `/api/orders/${encodeURIComponent(id)}/tracking/`,
  ADMIN_METRICS: '/api/admin/metrics/',
  ADMIN_TICKETS: '/api/admin/tickets/',
  ADMIN_TICKET_DETAIL: (id) => `/api/admin/tickets/${encodeURIComponent(id)}/`,
  ADMIN_TICKET_REPLY: (id) => `/api/admin/tickets/${encodeURIComponent(id)}/reply/`,
  TELEMETRY_LOGS: '/api/telemetry/logs/',
  /* Map tiles. CARTO Positron now needs a CARTO Basemaps key; until one is configured,
     OSM tiles are rendered monochrome warm-gray to match. */
  MAP_TILES: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    monochrome: true,
    // Positron: url 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png' + your CARTO key, monochrome: false
  },
};

const ApiService = (() => {
  const getCookie = (name) => {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  };

  const headers = (extra = {}) => ({
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'X-CSRFToken': getCookie('csrftoken') || '',
    ...extra,
  });

  async function request(path, { method = 'GET', body, params } = {}) {
    const url = new URL(API_CONFIG.BASE_URL + path, window.location.origin);
    if (params) Object.entries(params).forEach(([k, v]) => v != null && v !== '' && url.searchParams.set(k, v));
    const res = await fetch(url, {
      method, credentials: 'same-origin', headers: headers(),
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && (data.detail || data.error)) || `${res.status} ${res.statusText}`);
    return data;
  }

  /* POST + Server-Sent Events over fetch. onEvent receives parsed JSON (or {token: text}). */
  async function stream(path, body, onEvent, signal) {
    const res = await fetch(API_CONFIG.BASE_URL + path, {
      method: 'POST', credentials: 'same-origin', signal,
      headers: headers({ Accept: 'text/event-stream' }), body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) throw new Error(`${res.status} ${res.statusText}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop();
      for (const evt of events) {
        const data = evt.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
        if (!data) continue;
        if (data === '[DONE]') return;
        let parsed;
        try { parsed = JSON.parse(data); } catch { parsed = { token: data }; }
        onEvent(parsed);
      }
    }
  }

  const unwrap = (d) => (Array.isArray(d) ? d : (d && (d.results || d.items)) || []);

  return {
    getCookie, unwrap,
    login: (creds) => request(API_CONFIG.AUTH_LOGIN, { method: 'POST', body: creds }),
    signup: (data) => request(API_CONFIG.AUTH_SIGNUP, { method: 'POST', body: data }),
    logout: () => request(API_CONFIG.AUTH_LOGOUT, { method: 'POST' }),
    me: () => request(API_CONFIG.AUTH_ME),
    streamChat: (payload, onEvent, signal) => stream(API_CONFIG.CHAT_STREAM, payload, onEvent, signal),
    escalate: (payload) => request(API_CONFIG.CHAT_ESCALATE, { method: 'POST', body: payload }),
    getOrder: (id) => request(API_CONFIG.ORDER_DETAIL(id)),
    getTracking: (id) => request(API_CONFIG.ORDER_TRACKING(id)),
    getMetrics: () => request(API_CONFIG.ADMIN_METRICS),
    getTickets: (params) => request(API_CONFIG.ADMIN_TICKETS, { params }),
    getTicket: (id) => request(API_CONFIG.ADMIN_TICKET_DETAIL(id)),
    replyTicket: (id, message) => request(API_CONFIG.ADMIN_TICKET_REPLY(id), { method: 'POST', body: { message } }),
    getTelemetry: (params) => request(API_CONFIG.TELEMETRY_LOGS, { params }),
  };
})();
