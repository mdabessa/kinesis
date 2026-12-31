#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> Backend checks (pytest, ruff, mypy)"
cd "${ROOT_DIR}/backend"
.venv/bin/pytest
.venv/bin/ruff check app tests
.venv/bin/mypy app

echo "==> Frontend checks (typecheck, vitest, build)"
cd "${ROOT_DIR}/frontend"
npm run typecheck
npm run test
npm run build

echo "==> All checks passed!"
