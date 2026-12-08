---
title: "Draft plan for privileged account TOTP and temporary assumption"
status: draft
class: build-plan
created: 2026-11-30
last_updated: 2026-11-30

---

# Draft plan for privileged account TOTP and temporary assumption

The CTO approved planning TOTP for staff/superusers and fixing the lifetime of
credentials issued by `assume`. Messaging must continue to work during assumption
(CTO, 2026-11-30). Implementation and production activation follow review.
This plan covers core, Livewire, the shared authentication client, web and mobile.
Max (Codex, GPT-6) prepared it; no application code or production state changed.
Earlier reports in this thread used MA; the CTO clarified the identity as Max.

## Evidence and intended behavior

CTO-run production queries returned one superuser, one staff account and no OAuth
Application rows. The counts alone do not prove those are the same person, so
implementation must support every staff/superuser. CTO uses privileged login on
mobile; both clients must support a second factor before enforcement.

Local source inspected: core `accounts/api/{views,serializers,jwt_views,
authentication,auth_urls}.py`, `accounts/models.py`, `livewire/api/views.py`,
frontend `packages/api/src/clients/auth/api.ts`, web `LoginPage.tsx` and
`AuthContext.tsx`, mobile `LoginScreen.tsx` and `stores/authStore.ts`.
Livewire inspection located handshake verification in server.ts, service-token
caching in chat/events.ts and room broadcasts in chat/events.ts and rabbit.ts.
Local dependency declarations pin Django 5.2.8, DRF 3.16.1 and SimpleJWT 5.5.1.
Confirm deployed revisions and dependency compatibility before implementation;
local source is not proof of the current production revision.

Currently `_build_auth_payload(target)` creates ordinary member JWTs. The local
refresh lifetime is 30 days; access lifetime is five minutes. Exit replaces the
cookie but does not revoke that assumption's credential family. The one-hour
assumption limit is checked only on exit. Livewire can separately issue a
30-minute member token with no assumption binding.

Required outcome: a privileged password alone cannot produce usable privileged
credentials once enforcement is enabled. Assumed credentials work only within
their explicit, bounded session. Exit, logout and expiry stop future requests
using that session without signing out the real member's independent sessions.
Already-authorized in-flight requests are not retroactively undone.

## Design decisions proposed for review

1. Use django-otp for verification, replay prevention and device throttling.
   Pin a compatible version after checking the existing dependency process;
   do not install or upgrade dependencies during planning.
2. Keep ordinary member login compatible. Add explicit begin/complete login
   operations for web/mobile; retain the existing `login()` contract as a
   compatibility wrapper that gives a clear second-factor-required error to
   clients which cannot complete it. It must never bypass the factor.
3. Store challenges and assumption sessions durably in Postgres, not solely in
   process-local cache. Use transactions and row locking for single use and
   refresh/exit races. No new always-running service or infrastructure.
4. Keep the assumption absolute lifetime at the existing one-hour default;
   refresh must not extend it. Require a currently valid factor-verified
   superuser session to start and restore an assumption.
5. Preserve messaging during assumption. Bind Livewire websocket and service
   tokens to the assumption and originating verified session, enforce their
   revocation throughout their use, and support existing-socket disconnection.
   Disconnect the previous identity's client sockets before reconnecting as the
   assumed member. Refuse unrelated durable credential minting (runtime/OAuth/
   integration tokens) while assuming; these are not required for messaging.
6. Treat OTP seeds as recoverable secrets at rest: use the existing field
   encryption convention through a django-otp-compatible custom Device adapter,
   reusing its TOTP implementation and throttling, not a new OTP algorithm.
   Store recovery codes as salted password hashes, consumed atomically through a
   recovery Device adapter. Default stock key/token columns are not assumed to
   provide this protection. Validate existing encryption behavior and admin
   integration in the first slice; never print real seeds/codes in agent output.

## Persistent state and validation

Proposed account-owned models belong in `accounts`, with direct user foreign keys
because these are authentication records for users, not sponsor-owned content:

| Record | Minimum purpose |
|---|---|
| PrivilegedAuthState | User, auth epoch, enforcement/enrollment state |
| LoginChallenge | Random identifier digest, user, epoch, purpose, expiry, attempt count, consumed time |
| VerifiedAuthSession | User, auth epoch, factor time/method, expiry and revocation |
| AssumptionSession | Actor verified session, target, start/absolute expiry, ended time/reason and audit link |
| OTP and recovery devices | Encrypted seed or hashed single-use recovery values, confirmation and throttle/replay state |

JWTs for privileged sessions carry a verified-session identifier and auth epoch.
Verified sessions have a proposed absolute 30-day maximum, matching today's
refresh horizon; refresh does not extend that deadline. Starting an assumption
requires factor verification within the previous ten minutes, otherwise perform
a fresh password/factor step-up. Existing assumption restoration is limited to
its own one-hour deadline and the still-active originating verified session.
Assumption access AND refresh tokens additionally carry the assumption identifier
and actor/target binding. Claims are issuer-created, never trusted request input.
The server looks up durable state and validates active users, current privilege,
epoch, expiry, revocation and subject binding on every relevant request/refresh.
An assumption must remain identifiable if its target later becomes staff; reject
privileged targets at start and revoke if target privilege changes mid-session.

Extend the existing DenylistJWTAuthentication and refresh serializer; do not replace
their blacklist/rotation checks. Refresh preserves all required claims and caps
expiry to the session's absolute deadline. Revoked/missing sessions fail closed;
database failure must not silently authorize. Keep additional database reads
limited to privileged/assumption credentials; do not add a blanket new read for
ordinary member JWTs. Positive caches must not delay revocation.

Inventory alternate JWT validators, middleware, service exchanges and direct
`RefreshToken.for_user()` sites before coding. Route all privileged minting
through the same policy. Do not assume changing the default DRF backend covers
custom validators, Django sessions, service credentials or existing sockets.

## API and client contract

Existing successful member login and final verified login retain today's token
response shape and refresh cookie behavior. Do not reintroduce refresh tokens in
browser JSON; current login delivers refresh through the HttpOnly cookie.
Assume endpoints currently include refresh in JSON; align their web handling to
the same cookie boundary. Verify native cookie persistence and scope on a real
device; do not introduce insecure token storage to make the new flow work.

Proposed API additions use the existing `/api/auth/` namespace and no trailing
slash, matching `auth_urls.py`:

| Request | Result |
|---|---|
| POST token with identifier/password | HTTP 200 existing member success, or `success:false, otp_required:true, challenge, expires_at, methods` for enrolled privileged user |
| POST token/verify with challenge/method/code | Atomic factor/challenge verification, then HTTP 200 existing successful login response and cookie |
| POST two-factor/enroll/begin and two-factor/enroll/confirm | Password-verified setup-only challenge; return seed/QR only over authenticated no-store response; confirm code before activation |
| Recovery-code login | Same challenge flow with explicit recovery method; one code works once |
| POST two-factor/replace/begin, two-factor/replace/confirm and two-factor/recovery/regenerate | Recent password plus verified factor; invalidate appropriate prior factors/challenges and credentials |
| POST assume / assume/exit | Existing user identity response plus explicit assumption metadata; no ordinary unbounded target credentials |
| POST logout | Idempotently end the presented assumption/verified session and clear its browser/native state |

Route names above are proposed additions under /api/auth/. Recovery login uses
token/verify with method recovery; TOTP uses method totp. Expired/used challenges
return 401 with challenge_expired or challenge_used; invalid codes return 401
with invalid_code; attempt throttling returns 429 and Retry-After. The shared
client must branch on otp_required before treating success:false as a failure.
Invalid passwords and unknown accounts retain the same generic failure. Challenge failure
codes distinguish expiry/restart, invalid code and throttling without exposing
secrets. Responses with challenges, tokens or enrollment material use no-store;
never place them in URLs, analytics, logs or exception telemetry.

For a privileged account subject to enforcement, the password step produces no
access/refresh token, auth cookie or privileged Django session. A signed challenge
alone is insufficient: check durable purpose, epoch,
expiry and consumed state. Proposed lifetime five minutes, five attempts per
challenge, account-level verification throttling across replacement challenges,
and existing IP/login throttles. TOTP tolerance at most one adjacent time step;
use the device's replay protection and row lock. Store no password after step one.

Web/mobile share a discriminated challenge/success result. Only final success
stores an access token, loads identity, sets isAuthenticated, triggers successful
login navigation or emits success analytics. Challenge state stays in memory;
cancel, restart, app reload and expiry return to password login. Support code
paste and recovery method selection; do not repeat the existing pre-login logout
cleanup on each OTP attempt. Preserve web return/invite redirects only after
completion. Native uses the existing navigation/state conventions.

## Django sessions and enrollment safety

Integrate django-otp middleware after Django authentication and gate admin,
`/api-auth/login/` and OAuth authorization on a current verified session whenever
the account is privileged and enforcement applies. Merely changing the admin
login form leaves other password-session paths open. Challenge completion must
not call Django login until verification succeeds.

After confirmation of initial enrollment, factor reset/replacement or a security
reset: increment the user's auth epoch, revoke relevant verified/assumption
sessions, blacklist outstanding refresh tokens and invalidate Django sessions.
Existing access tokens are rejected through epoch/session checks, not just by
blacklisting refresh. Old privileged tokens without the new claims are rejected
when enforcement is enabled. Promotion of a member to staff cannot retain a
password-only privileged token.

Implement the CTO-only shell recovery command before activation. It resets to
restricted enrollment, revokes prior credentials and requires password plus a
new confirmed factor before restoring privileged use; it must not silently grant
password-only normal access. Avoid printing secrets/tokens by default. Enrollment
never counts an unconfirmed device as a verified factor. Recovery codes are shown
once to the CTO and never inspected or filed by an agent.

## Assumption lifecycle and restoration

Start requires a factor-verified active superuser, rejects nested assumptions,
self-assumption and privileged targets, cycles the Django session identifier,
and creates one durable assumption with a start audit entry. Preserve current
target restrictions; add staff exclusion to prevent assuming privileged staff.

Exit requires BOTH the assumed credential and its bound initiating Django session,
CSRF/origin checks, actor verified-session validity and actor privilege. An arbitrary
member login plus a stale browser cookie cannot restore a superuser. Under a lock,
end the assumption and its refresh family BEFORE returning actor credentials.
Repeated exit must not mint additional actor tokens. Expired/revoked assumptions
return to full privileged login rather than using stale restoration authority.

Logout ends the current assumption and its restoration authority without signing
out the member. Closing a tab cannot be relied upon as logout; server absolute
expiry is the backstop. Record actor, target, start/end/reason and session IDs,
not bearer tokens. Make audit failures visible; do not claim an audited session
if its mandatory start record could not be written.

Deploy handling for legacy tokens explicitly: before activating the new assumption
flow, invalidate the recorded legacy assumption targets' outstanding refresh
tokens and wait out the configured access lifetime. Existing tokens lack a session
marker, so selective identification is impossible. Reconcile outstanding-token and
audit retention first; if completeness cannot be established, a CTO-approved broader
member logout is required. Do not use a global signing-key rotation as an implicit
cleanup step. Show affected account counts only; obtain this production sign-off
separately. New-flow revocation remains limited to its own session thereafter.

## Messaging during assumption

Core's Livewire token issuer copies the assumption ID, actor verified-session ID,
target identity and absolute deadline into signed websocket claims. Token exchange
preserves the same binding in every scoped service token. Cap both expiries to
the assumption deadline; neither exchange nor a cached token may extend it.
Normal conversation membership checks and target permissions remain in force.

Livewire verifies the signed token and authoritative session state at handshake.
For assumed sessions it rechecks state before processing inbound events, room
joins and outbound deliveries. Add a narrow authenticated internal core check
using the existing service-auth convention; if that convention needs a new
caller credential, the CTO provisions it and independently revocable hosts use
kid-keyed credentials. Never reuse a user bearer token as server authentication.
Core service-token validators also check the binding on every resulting API call.
Do not merely check service tokens once at exchange or websocket connect time.

Core publishes session-ended notifications after transaction commit using the
existing RabbitMQ infrastructure, and each Livewire process disconnects matching
sockets and clears that session's cached service tokens. Absolute-expiry timers
close sockets even with no traffic. Notifications accelerate disconnection;
authoritative checks prevent a missed/delayed event from granting new actions or
deliveries. No positive authorization cache may outlive revocation. On a state
check timeout/unavailability, fail closed for the assumed connection; don't
expose new message data. Requests authorized before revocation are in flight.

Current io.to(room).emit paths bypass per-recipient authorization. Route assumed
recipients through a guarded delivery helper in rabbit/chat/threadworks/dispatch
paths, preserving ordinary recipient delivery. Cover unread bootstrap/counts,
typing, new-message notifications, room replay and collaborative events, not just
send_message. Measure local request overhead and batch checks within one delivery
operation; do not add a polling loop per socket or a new resident service.

Web/native identity changes disconnect and reconnect sockets under the new token,
clear identity-scoped unread/query caches and retain the assumption indicator.
Exit restores the actor only after core confirms restoration. Expired sessions
return to login with clear messaging; they never silently become actor sessions.

Acceptance includes sending/receiving as the target, target-only room access,
refresh/reconnect while active, and rejection after exit/logout/expiry with a
copied websocket token, cached service token and already-open socket. Verify
outbound delivery stops even without a subsequent client action, across multiple
Livewire processes and delayed/lost notifications. Ordinary member sockets and
the actor's other independent sessions must remain unaffected.

## Implementation slices and acceptance gates

1. Contract and threat-model review: token-consumer inventory, encrypted Device
   compatibility, exact routes, dependency pin, shared-client call sites and
   session/CSRF/native-cookie boundaries and Livewire revocation integration.
2. Additive core models/migrations/services, shell recovery and focused tests.
   Keep enforcement inactive; test factor/session logic with synthetic accounts.
3. Shared API/types plus web/mobile challenge and recovery UX. Stage new frontend
   checks under pre-tests, reuse existing harnesses and add classNames on materially
   edited Chakra layout containers. Verify all login() callers remain compatible.
4. Core API/session enforcement and assumption lifecycle plus Livewire handshake,
   token exchange, service validation, guarded delivery and revocation notifications
   integrated behind the rollout gate. Account for old and derived credentials.
5. Run backend tests against the repository's existing test database setup;
   transaction races need PostgreSQL, not just SQLite/mocks. Perform existing client
   type checks and web/native integration checks; no unrelated broad refactors.
6. CTO reviews exact diff, migrations, dependency changes, backup/rollback batch
   and native build; deploy compatibility support before activating enforcement.
   Confirm current source revisions and existing OAuth applications again at activation.
7. CTO confirms recovery readiness, enrolls, verifies new web/mobile/admin login,
   invalidates legacy credentials with approved scope, then enables enforcement.
   Record live acceptance and file an agent-inbox report. No agent push/deploy.

Backend acceptance must prove: password-only denial, no cookie before factor,
expired/replayed challenges and OTP/recovery-code replay rejection, bounded retries,
concurrent single-use verification, old access/refresh/session rejection after
epoch change, privilege changes and factor reset, admin/browsable/OAuth-session
bypass refusal, no nested assumption, copied/rotated access/refresh refusal after
exit/logout/expiry, refresh-versus-exit ordering, actor/target mismatch refusal,
restoration CSRF/session binding, cache/process restart safety, unrelated member
session survival, messaging token binding/revocation and denial of unrelated
durable credential minting while assuming. Test no secret-bearing logs.

Client acceptance must prove ordinary member login unchanged, no identity fetch/
authenticated state/navigation before OTP, recovery and restart paths, web redirects,
native login and refresh after app restart, assumption UI identity transitions,
socket disconnect on switching, server-rejected stale credentials and safe errors.
Existing sessions may require deliberate re-login during rollout; document it.

Rollback is not simply dropping device rows: retain additive tables, revoke affected
credentials, stop privileged issuance if verification fails and use the CTO recovery
path. Reverting to the old authentication code can reopen password-only access and
legacy-token acceptance, so requires explicit CTO sign-off and isolation/maintenance
controls first. Never disable enforcement automatically on an error.

## Files expected during implementation

Core: accounts/models.py, new migrations/services/device adapters, api authentication,
serializers, jwt_views, views, auth_urls and throttles; account shell recovery command;
mixtape/settings/base.py, urls.py and admin/session integration; livewire token-issuer
guards and any discovered alternate credential issuers; requirements/frozen manifests
following repo process; meaningful accounts tests including transaction tests.

Livewire: server.ts, rabbit.ts, chat/events.ts, threadworks/events.ts and
dispatch/events.ts; shared auth/delivery helpers and focused integration tests.
Core service-token validators and session-introspection/revocation publication
are paired changes, not optional follow-ups after enforcement.

Frontend: packages/core/src/types/auth.ts, packages/api/src/clients/auth/api.ts,
apps/mixtape/src/lib/auth/AuthContext.tsx, components/auth/LoginPage.tsx, enrollment UI,
apps/mobile/src/screens/LoginScreen.tsx and only necessary native store/navigation
changes; existing shared authentication and socket integrations where required.
The shared API auth client is a shared surface: announce the change and get the
implementation scope approved before editing it. No unrelated API barrels.

No Contour schema is identified for this existing auth API in the inspected code.
If governing canon requires a Shape, change its Contour source first and pair any
generated copies; do not invent or edit a copy independently.

## Review decisions before coding

Under Decision Authority, production activation is higher risk: it changes
credentials and may revoke live sessions. Additive schema migrations are medium
risk; local planning is low risk. The old brief's overall medium label and
delete-device-rows rollback are insufficient for the expanded scope. Activation
needs its own CTO sign-off with backup/recovery and rollback readiness confirmed.

- Approve the cross-repository file scope and staged deployment/activation order.
- Messaging during assumption is required (CTO, 2026-11-30); review the paired
  Livewire/core scope and availability/latency trade-offs before implementation.
- Approve the encrypted django-otp device and hashed recovery-code adapters.
- Legacy target logout scope requires fresh count/evidence and separate CTO approval
  at rollout; no current permission to invalidate member sessions.

## Sources

Local: Blue's November 18 recon, zz/resume-decision-brief-2fa.md and the source
paths above. Earlier claims that mobile needs no change are superseded by the CTO's
confirmed privileged mobile use.

Library behavior: [django-otp authentication and admin integration](https://django-otp-official.readthedocs.io/en/stable/auth.html),
[django-otp device contracts](https://django-otp-official.readthedocs.io/en/stable/overview.html),
and [SimpleJWT blacklist behavior](https://django-rest-framework-simplejwt.readthedocs.io/en/stable/blacklist_app.html).
These establish integration primitives; project-specific session, epoch and rollout
policies above are proposed implementation decisions.
