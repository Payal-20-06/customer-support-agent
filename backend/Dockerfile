FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN groupadd --system app && useradd --system --gid app --home-dir /app app

COPY backend/requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt

COPY --chown=app:app backend /app/backend
COPY --chown=app:app frontend/static /app/frontend/static
COPY --chown=app:app frontend/templates /app/frontend/templates

WORKDIR /app/backend
RUN mkdir -p /app/backend/staticfiles && chown app:app /app/backend/staticfiles

USER app
RUN python manage.py collectstatic --noinput

EXPOSE 8000

CMD ["sh", "-c", "python manage.py migrate --noinput && gunicorn supportly.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers 2 --timeout 120 --max-requests 1000 --max-requests-jitter 100 --access-logfile - --error-logfile -"]
