# Customer Support & Order Intelligence Agent — Frontend

Django-ready single-page shell (Bootstrap 5 CDN, vanilla JS, Leaflet). No mock data: every view renders empty/loading states and binds to the API.

```
templates/index.html     # {% load static %} shell with 5 views
static/css/theme.css     # design system
static/js/api_client.js  # API_CONFIG + ApiService (auto X-CSRFToken)
static/js/app.js         # view controllers
```

Serve `index.html` with `render(request, 'index.html')` and add `static/` to `STATICFILES_DIRS`. Remap URLs in `API_CONFIG`.

## Expected API responses (lists may be arrays or DRF `{results: []}`)

| Endpoint | Shape |
|---|---|
| `POST /api/chat/stream/` | SSE `data:` JSON events `{session_id?, token?, order_id?, escalated?, error?}`, end with `data: [DONE]` |
| `POST /api/chat/escalate/` | body `{session_id, order_id, reason}` → `{ticket_id?, message?}` |
| `GET /api/orders/<id>/` | `{order_id, status, placed_at, items:[{name, quantity, price}], total, currency, return_eligible, return_window?}` |
| `GET /api/orders/<id>/tracking/` | `{status: PLACED\|PACKED\|IN_TRANSIT\|DELIVERED, milestones:[{key, timestamp}], route:[[lat,lng]], courier:{lat,lng}, distance_km, eta, carrier}` |
| `GET /api/admin/metrics/` | `{active_chats, escalation_queue, avg_resolution_time (s), csat}` |
| `GET /api/admin/tickets/?status=` | `[{id, status, customer_name, subject, updated_at}]` |
| `GET /api/admin/tickets/<id>/` | `{id, status, trigger_reason, messages:[{role, content, timestamp}]}` |
| `POST /api/admin/tickets/<id>/reply/` | body `{message}` |
| `GET /api/telemetry/logs/?session_id=` | `[{timestamp, session_id, routing_decision, tool_calls[], token_count, latency_ms, status, confidence, error?}]` |

Map tiles: CARTO Positron requires a CARTO Basemaps key; by default OSM tiles are shown in monochrome warm-gray. Set `API_CONFIG.MAP_TILES` to switch.

## Admin dashboard (Supportly AI)

`templates/dashboard.html` is a standalone admin dashboard (route it at e.g. `/dashboard/`):

- `static/css/dashboard.css` — dark navy sidebar, indigo/violet accent, responsive layout
- `static/js/dashboard_data.js` — **mock data** (`DASHBOARD_DATA`); swap for API calls when the backend is ready
- `static/js/dashboard.js` — section navigation (hash-based), Chart.js charts, reusable conversations table with search/filters, live inbox, CSV export

```python
path('dashboard/', TemplateView.as_view(template_name='dashboard.html')),
```

The Django-backed app now lives in `backend/`. See [`backend/README.md`](../backend/README.md)
for local run instructions, authentication and order API behavior, Strands
configuration, and Redis/Celery policy ingestion.
