# Supportly Django backend

The Django project serves the customer app at `/`, the support dashboard at
`/dashboard/`, and JSON/SSE endpoints under `/api/`. SQLite is the local
default; PostgreSQL can be selected with `DB_ENGINE=postgresql`.

## Local development

From the repository root in PowerShell:

```powershell
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\venv\Scripts\python.exe backend\manage.py migrate
.\venv\Scripts\python.exe backend\manage.py runserver
```

Set `DJANGO_SECRET_KEY` and `DJANGO_ALLOWED_HOSTS` before deployment. For
PostgreSQL, set `DB_ENGINE=postgresql`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
`DB_HOST`, and `DB_PORT`.

## Agent configuration

The Strands agent supports Amazon Bedrock or a local Ollama server. Set
`STRANDS_PROVIDER=bedrock` (default) or `STRANDS_PROVIDER=ollama`, then set
`STRANDS_MODEL_ID` to enable the model. Bedrock uses the normal AWS credentials
chain. For Ollama, start its local server, pull a tool-capable model (for
example, `ollama pull llama3.1`), set `OLLAMA_HOST` if it is not listening at
`http://127.0.0.1:11434`, and use `STRANDS_MODEL_ID=llama3.1`. Without a model
ID, the service uses its constrained local route for exact product lookups,
verified order lookups, and retrieved policy answers; unknown questions are
handed to the human queue. `ORDER_TRACKING_URL` may include
`{tracking_number}` and can be paired with `ORDER_TRACKING_API_TOKEN` to
refresh live tracking from a carrier/aggregator.

Products, customer orders, policies, conversations, and handoff tickets are
managed through Django Admin at `/admin/`. Customers must sign in before
order details are disclosed. The agent's order tools are read-only; payment,
refund, cancellation, privacy, and low-confidence requests are escalated.
Payment card numbers and security codes are redacted before conversation
messages are persisted.

## Redis and Celery policy preprocessing

Run a Redis server, then start a worker in another PowerShell window:

```powershell
$env:CELERY_BROKER_URL = "redis://127.0.0.1:6379/0"
$env:CELERY_RESULT_BACKEND = "redis://127.0.0.1:6379/1"
.\venv\Scripts\celery.exe -A supportly worker --pool=solo --loglevel=info
```

The Django process must use the same Redis URLs. Upload a PDF as staff with
`POST /api/admin/policies/upload/` (`multipart/form-data`: `file`, `title`,
`category`). The response returns a policy ID and Celery task ID. Check
processing state at `/api/admin/policies/` and task state at
`/api/admin/policies/tasks/<task_id>/`. Policies are activated only after
successful text extraction and chunking.

Policy embeddings are optional. Set `POLICY_EMBEDDING_MODEL` to a
Sentence-Transformers model to create normalized embeddings in the worker;
retrieval uses semantic ranking when embeddings are available and lexical
ranking otherwise. PostgreSQL migrations enable pgvector and create an HNSW
index over the stored chunk vectors. SQLite uses lexical ranking for local
development and tests.

To enqueue an existing local policy PDF:

```powershell
.\venv\Scripts\python.exe backend\manage.py import_policies C:\path\to\returns.pdf --category Returns
```

## Tests

```powershell
.\venv\Scripts\python.exe backend\manage.py test dashboard
```
