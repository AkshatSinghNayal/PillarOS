#!/usr/bin/env bash
# Disposable local verification. Never uses DATABASE_URL from the user's environment or .env.
set -euo pipefail
PILLAROS_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
PILLAROS_CONTAINER="pillaros-verify-${RANDOM}-${RANDOM}"
PILLAROS_TEST_PASSWORD="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
cleanup() { docker stop "$PILLAROS_CONTAINER" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM
POSTGRES_PASSWORD="$PILLAROS_TEST_PASSWORD" docker run --rm --detach --name "$PILLAROS_CONTAINER" \
  --publish 127.0.0.1::5432 --memory 384m \
  --env POSTGRES_USER=pillaros_test --env POSTGRES_PASSWORD --env POSTGRES_DB=pillaros_test \
  postgres:16-alpine >/dev/null
for PILLAROS_ATTEMPT in {1..30}; do
  if docker exec "$PILLAROS_CONTAINER" pg_isready -U pillaros_test >/dev/null 2>&1; then break; fi
  sleep 0.5
done
PILLAROS_PORT="$(docker port "$PILLAROS_CONTAINER" 5432/tcp)"
PILLAROS_PORT="${PILLAROS_PORT##*:}"
export DATABASE_URL="postgresql+psycopg://pillaros_test:${PILLAROS_TEST_PASSWORD}@127.0.0.1:${PILLAROS_PORT}/pillaros_test"
export MIGRATION_DATABASE_URL="$DATABASE_URL"
export PILLAROS_TEST_POSTGRES_URL="$DATABASE_URL"
export JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
export APP_ENV=test
cd "$PILLAROS_ROOT/backend"
uv run --frozen alembic upgrade head
uv run --frozen alembic check
uv run --frozen alembic downgrade base
uv run --frozen alembic upgrade head
uv run --frozen pytest -q
