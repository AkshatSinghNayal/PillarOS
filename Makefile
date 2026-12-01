.PHONY: setup test build test-postgres
setup:
	python3 scripts/init_local.py
	uv sync --project backend --frozen
	npm --prefix frontend ci

test:
	cd backend && uv run --frozen pytest -q
	npm --prefix frontend test

build:
	npm --prefix frontend run build

test-postgres:
	./scripts/verify_postgres.sh
