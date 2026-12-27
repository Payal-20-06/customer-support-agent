<p align="center">
  <img src="frontend/static/img/logo.png" alt="Supportly AI 3D Logo" width="110" style="border-radius: 24px;" />
</p>

<h1 align="center">Supportly AI — Customer Support & Order Intelligence Agent</h1>

AI-powered customer support platform built with **Django**, **Bootstrap 5**, **Vanilla JS**, **Chart.js**, **Neon PostgreSQL (pgvector)**, **Redis + Celery**, **Pinecone**, **MCP (Model Context Protocol)**, and **Ollama + Sentence-Transformers** (zero paid LLM APIs required).

---

## Live Preview

### Customer App (`/`)
![Supportly AI Customer App](frontend/static/img/app-preview.png)

### Admin Dashboard (`/dashboard/`)
![Supportly AI Admin Dashboard](frontend/static/img/dashboard-preview.png)

---

## Key Features

- **Customer Support App (`/`)**: Streaming SSE chat, sign-in/signup, product lookup, verified order & live shipment tracking, and one-click human escalation.
- **Admin Dashboard (`/dashboard/`)**: Minimal monochrome SaaS UI with overview KPIs, Chart.js analytics, live inbox & ticket takeover, knowledge base PDF upload, and a split-pane **Orders & Shipment Detail** view.
- **Multi-Agent Supervisor + MCP Boundary**: Bounded supervisor graph (`input_guard -> supervisor -> policy/product/order/support agent -> evidence_guard`) calling 5 allowlisted tools on `SupportlyMCPClient` / `MCPServer` (`search_policy`, `get_product_info`, `get_order_details`, `get_live_order_status`, `create_support_ticket`) with server-verified user & tenant identity.
- **Hybrid RAG & Grounding**: Celery PDF chunking, pgvector + lexical reciprocal-rank fusion, optional Pinecone cross-encoder reranking, citation validation, and claim-support verification (`verify_claim_support`).
- **Conversation Memory & Guardrails**: Pinecone vector memory (text stays in Neon with ownership rechecks), Luhn payment-card redaction, high-stakes escalation rules, prompt-injection blocking, and Redis API rate limits.
- **Multi-Tenant Authorization**: `Tenant` & `TenantMembership` models with strict tenant-scoped ORM queries across views, policy RAG, and MCP tools.

---

## Project Structure

```text
backend/
  manage.py
  Dockerfile
  docker-compose.yml
  requirements.txt
  .env.example
  supportly/                # Django settings, URLs, Celery app, evaluation dataset (120 cases)
  dashboard/
    models.py               # Tenant, Product, Order, StorePolicy, Conversation, SupportTicket, AgentEvent
    views.py                # Customer, auth, order, admin, policy upload, and SSE chat endpoints
    tasks.py                # Celery policy PDF extraction/chunking and Pinecone memory indexing
    throttles.py            # Redis-backed API rate limits
    tests.py                # Consolidated backend + frontend integration test suite
    services/
      agent.py              # Multi-agent supervisor graph + Strands/Ollama integration
      mcp_server.py         # FastMCP/MCPServer + Django SupportlyMCPClient (5 allowlisted tools)
      policies.py           # Hybrid RAG retrieval, reranking, and claim-support verification
      embeddings.py         # Sentence-Transformers local embeddings adapter
      memory.py             # Pinecone vector memory + Neon ownership lookup
      guardrails.py         # Payment redaction, prompt-injection detection, high-stakes rules
      tracking.py           # Order tracking & carrier refresh
frontend/
  templates/
    index.html              # Customer app
    dashboard.html          # Supportly AI admin dashboard
  static/
    css/                    # theme.css, dashboard.css
    js/                     # api_client.js, app.js, dashboard_data.js, dashboard.js
```

---

## Local Setup

```powershell
# 1. Install dependencies
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt

# 2. Configure environment (copy backend/.env.example -> .env and fill Neon/Pinecone keys)
#    Default LLM: Ollama (ollama pull llama3.1) + Sentence-Transformers (all-MiniLM-L6-v2)

# 3. Run migrations & seed demo data
.\venv\Scripts\python.exe backend\manage.py migrate
.\venv\Scripts\python.exe backend\manage.py seed_demo_data --password "Choose-a-strong-demo-password-91!"

# 4. Run Django dev server (serves both / and /dashboard/)
.\venv\Scripts\python.exe backend\manage.py runserver
```

### Run Standalone MCP Server
```powershell
.\venv\Scripts\python.exe backend\dashboard\services\mcp_server.py
```

### Run Full Test Suite (Backend + Frontend Integration)
```powershell
.\venv\Scripts\python.exe backend\manage.py test dashboard -v 1
```

---

## Free Deployment Guide

For a **$0 / low-cost** production deployment without AWS Bedrock or paid cloud databases:

| Component | Recommended Free / Low-Cost Option |
|---|---|
| **Django Web + Celery Worker** | **Railway** (easiest Docker Compose / Dockerfile deploy with $5/mo starter credit) or **Koyeb** / **Fly.io** (free tier for small web containers) |
| **PostgreSQL + pgvector** | **Neon** (free tier — already configured via `DATABASE_URL`) |
| **Redis (Cache + Celery)** | **Upstash Redis** (free tier) or Railway Redis plugin |
| **Vector Memory** | **Pinecone** (free Starter index, 384 dimensions for `all-MiniLM-L6-v2`) |
| **LLM Inference** | **Groq** (free tier API for `llama-3.1-8b-instant` / `llama-3.3-70b`) in cloud hosting, or **Ollama (`llama3.1`)** for local/VM hosting |

### Deploying on Railway (Recommended)
1. Push this repo to GitHub and create a new **Railway** project from the repo.
2. Set the **Root Directory** to `backend` (Railway automatically detects `backend/Dockerfile`).
3. Add environment variables in Railway:
   - `DJANGO_DEBUG=false`
   - `DJANGO_SECRET_KEY=<random-secret>`
   - `DJANGO_ALLOWED_HOSTS=<your-app>.up.railway.app`
   - `CSRF_TRUSTED_ORIGINS=https://<your-app>.up.railway.app`
   - `DATABASE_URL=<your-neon-postgres-url>`
   - `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND` (from Railway Redis or Upstash)
   - `PINECONE_MEMORY_ENABLED=true`, `PINECONE_API_KEY`, `PINECONE_INDEX`
   - `POLICY_EMBEDDING_PROVIDER=sentence-transformers`, `POLICY_EMBEDDING_MODEL=all-MiniLM-L6-v2`, `POLICY_EMBEDDING_DIMENSIONS=384`
4. Run `python manage.py migrate && python manage.py collectstatic --noinput` as the release command.
5. Verify health at `https://<your-app>.up.railway.app/healthz/`, customer app at `/`, and admin dashboard at `/dashboard/`.
