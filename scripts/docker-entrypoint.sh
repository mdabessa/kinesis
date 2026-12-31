#!/bin/sh
set -eu

if [ "${KINESIS_AUTO_MIGRATE:-true}" = "true" ]; then
  alembic upgrade head
fi

if [ "${KINESIS_AUTO_SEED:-true}" = "true" ]; then
  python -m app.services.seed_catalog
fi

exec uvicorn app.main:app \
  --host 0.0.0.0 \
  --port "${KINESIS_PORT:-8000}" \
  --workers 1 \
  --proxy-headers \
  --forwarded-allow-ips "${KINESIS_FORWARDED_ALLOW_IPS:-127.0.0.1}" \
  --limit-concurrency "${KINESIS_LIMIT_CONCURRENCY:-32}" \
  --timeout-keep-alive 5
