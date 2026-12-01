#!/usr/bin/env python3
"""Create a development-only environment once, without printing its secret."""
from pathlib import Path
import os
import secrets
root = Path(__file__).resolve().parents[1]
env = root / '.env'
if env.exists():
    print('Existing .env preserved. No configuration changed.')
else:
    descriptor = os.open(env, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, 'w') as output:
        output.write('DATABASE_URL=sqlite:///./pillaros.db\nJWT_SECRET=' + secrets.token_urlsafe(48) + '\nJWT_ACCESS_TOKEN_EXPIRE_MINUTES=30\nJWT_REFRESH_TOKEN_EXPIRE_DAYS=7\nFRONTEND_URL=http://localhost:5173\nAPP_ENV=development\n')
    print('Created private local SQLite configuration in .env. No external database accessed.')
