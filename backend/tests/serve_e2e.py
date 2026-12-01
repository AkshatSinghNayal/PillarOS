"""Start an isolated disposable API for browser tests; never use the user's DATABASE_URL."""

import os
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory(prefix="pillaros-browser-tests-") as directory:
    environment = dict(
        os.environ,
        DATABASE_URL=f"sqlite:///{directory}/browser.db",
        MIGRATION_DATABASE_URL=f"sqlite:///{directory}/browser.db",
        JWT_SECRET=secrets.token_urlsafe(48),
        APP_ENV="test",
        FRONTEND_URL="http://localhost:5174",
    )
    root = Path(__file__).resolve().parents[1]
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"], cwd=root, env=environment, check=True
    )
    subprocess.run(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8001"],
        cwd=root,
        env=environment,
        check=True,
    )
