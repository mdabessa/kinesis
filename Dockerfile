# Stage 1: Build the Vite React PWA static bundle
FROM --platform=$BUILDPLATFORM node:22-alpine AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Lean Python runtime serving both API and static PWA (single worker)
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MALLOC_ARENA_MAX=2 \
    KINESIS_ENV=production \
    KINESIS_DATABASE_URL=sqlite:////data/kinesis.db \
    KINESIS_STATIC_DIR=/app/static \
    KINESIS_SEED_CATALOG_PATH=/app/data/seed_catalog.json \
    KINESIS_AUTO_MIGRATE=true \
    KINESIS_AUTO_SEED=true

WORKDIR /app

COPY backend/pyproject.toml ./
COPY backend/app ./app
RUN pip install --no-cache-dir . && rm -rf ./app ./pyproject.toml

COPY backend/alembic.ini ./
COPY backend/alembic ./alembic
COPY backend/data/seed_catalog.json ./data/seed_catalog.json
COPY --from=frontend-builder /frontend/dist ./static
COPY scripts/docker-entrypoint.sh /app/docker-entrypoint.sh

RUN chmod +x /app/docker-entrypoint.sh \
    && useradd --create-home --uid 1000 kinesis \
    && mkdir -p /data \
    && chown -R kinesis:kinesis /app /data

USER kinesis
VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import json, urllib.request; r = urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=3); d = json.loads(r.read()); assert r.status == 200 and d.get('database') == 'ok'" || exit 1

ENTRYPOINT ["/app/docker-entrypoint.sh"]
