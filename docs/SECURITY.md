# Security and data integrity

## Implemented

- Argon2id password hashes; no plaintext passwords or auth tokens in localStorage.
- Signed, expiring access JWTs with issuer, audience, token type and required-claim validation.
- Opaque refresh tokens stored as SHA-256 digests, rotated on every refresh, with logout revocation. Password changes revoke previous sessions.
- HttpOnly SameSite=Lax auth cookies, Secure under production settings.
- Explicit CORS allowlist, origin validation and double-submit CSRF tokens on cookie-authenticated mutations.
- In-process bounded login/registration/refresh rate limiting; generic login errors and dummy password verification for unknown accounts.
- Authenticated owner-scoped queries for all user-owned records; linked objects are resolved in the same account.
- Partial unique index for one open focus interval per user, plus PostgreSQL user-row locks on timer operations.
- Transactional imports, session/topic completion, assessment submission and restores. Repeated completion does not add time.
- Assessment question/mark snapshots preserve historical answers and scores when imports update curriculum.
- HTTP/HTTPS-only resource URLs; Markdown raw HTML disabled and unsafe link protocols rejected by the renderer.
- Bounded import sizes, nesting, record counts and server-side validation. Upload bodies are bounded before parsing.
- UUID remapping and reference validation during backup restore; credentials excluded from exports.

## Operational limits

The in-process rate limiter assumes a single API worker. A trusted reverse proxy must supply shared rate limiting before multi-worker or multi-instance deployment. The complete backend suite has also passed against disposable PostgreSQL 16, including multi-connection timer and refresh rotation tests. Neon connectivity and production TLS deployment remain environment-specific release gates. There is no password recovery or email verification flow in this release.

Current focus intervals remain active until a user pauses or finishes them. A browser cannot determine whether someone is still studying, prevent external browsing, or deliver reliable alarms after the browser is closed. Dashboard values are recorded curriculum progress, not a placement probability.
