# Browser session recovery regression

Run from the frontend root: `node pre-tests/session-recovery.cjs`.
Requires the repository's existing TypeScript and Playwright dependencies and installed Chromium.
No app/backend server, environment configuration, production cookies or credentials are needed.
Every HTTP request is intercepted in a fresh browser context at a synthetic HTTPS origin.

The test runs the real shared auth/API client and React auth provider, authenticated layout,
and table. It stubs UI primitives, routing and realtime transports to check state behavior.
It is not a visual/layout check or a live-server acceptance test.

Coverage:
- Two tabs sharing a rotating HttpOnly cookie recover concurrently without replay or logout.
- Expired access recovers before a protected drafts request; same-tab callers share one refresh.
- A delayed 401 reuses a replacement token; an ordinary 403 does not end authentication.
- Offline and 503 failures preserve the durable session and support retry.
- Focus/online checks preserve the mounted editor and unsaved text.
- Confirmed expiry clears cached identity/query data and redirects without a page reload.
- Failed startup verification offers retry; loading/errors never show empty-draft copy.

The cross-tab lock uses Web Locks on the same frontend origin. Browsers/native runtimes
without Web Locks retain per-process single flight; they do not gain cross-tab serialization.
Cookie mutations during login, logout, two-factor completion and impersonation share the lock.
Refresh and best-effort logout cleanup each have a 15-second deadline where AbortSignal.timeout exists.
No token lifetime or backend policy is changed.

For CTO acceptance after deploying the frontend: leave two signed-in tabs open beyond the
five-minute production access lifetime, then resume both. Drafts should load without login.
Also verify an actually revoked session reaches login directly with its return destination.
