---
title: "S2 privileged authentication: independent review brief"
status: draft
class: review-brief
created: 2026-12-01
last_updated: 2026-12-01
---

# S2 independent authentication review

Prepared by Max (Codex, GPT-6), 2026-12-01, at the CTO's request. Reviewer:
**unassigned**. Review outcome: **pending**. S2 is locally implemented; production
deployment, activation and acceptance remain open. Max authored the implementation
and startup follow-up, so his preparation and self-review do not close this gate.

## Review request and exact revisions

Independently assess whether privileged sign-in requires the intended factor and
whether temporary assumption stays bounded across HTTP, refresh, Django sessions,
OAuth and realtime messaging. Find bypasses, race conditions and missing consumers;
challenge the implementation's claimed coverage. Report source findings separately
from device, deployment and policy questions.

| Repository | Exact revision | Scope |
|---|---|---|
| mixtape-release-core | `1d4234be9a2c468831bbb9346475aa708d44ec4c` | TOTP/recovery, durable authority, assumption, validators, migration; 38 paths |
| mixtape-release-frontend | `2e52f8ff2ee04b07d3861bc8fbc43e19cd4ae856` | Shared authentication, web/mobile flows and identity transitions; 12 paths |
| mixtape-release-livewire | `2909a8a8392da18fb3141da6e64847d5b40aa09d` | Durable realtime guards and revocation; eight paths |
| mixtape-release-livewire | `efbd58aaa60db1d9aee337e85f4201c6a083d5d2` | Startup configuration fix and regression; two paths |

Review both Livewire commits together. The startup fix changes when configuration
is read; reviewing only `2909a8a` omits a known enforcement defect and its correction.
The core final revision includes the additive accounts migration; intermediate
core commit `57168330` is superseded.

Use immutable revisions, because shared checkout HEADs can contain other work.
From each corresponding repository, these read-only commands establish scope:

```bash
# core
git diff --stat 1d4234be^ 1d4234be
git diff 1d4234be^ 1d4234be
# frontend
git diff --stat 2e52f8ff^ 2e52f8ff
git diff 2e52f8ff^ 2e52f8ff
# Livewire, including startup correction
git diff --stat 2909a8a^ efbd58a
git diff 2909a8a^ efbd58a
```

Read surrounding code at those revisions and trace unchanged callers as needed;
the changed-file list alone cannot establish coverage. Record any later revision
used for a check. A fix after review needs its own identified revision and recheck.

## Required security properties and reading map

Paths below are relative to their named repository. These are review questions,
not conclusions that the implementation has already been independently verified.

| Area | Required property / adversarial question | Starting points |
|---|---|---|
| Password and factor boundary | When policy applies, password success produces only a bounded challenge. Can any API, admin, browsable-login or OAuth path issue usable privileged credentials before verification? | core `app/accounts/api/{jwt_views,serializers,auth_urls}.py`, `security.py`, `security_views.py`, `security_sessions.py`, `security_oauth.py`; `app/mixtape/urls.py` |
| Enrollment, replacement and recovery | Confirm a device before activation; encrypt seeds, hash recovery values, reject plaintext bypasses and replay. Can parallel requests reuse a code/challenge, switch purpose, bypass account throttling with a new challenge, or replace a factor without the required authority? Check expiry, attempts, transactions and lock ordering. | core `app/accounts/{security,security_models,fields}.py`, `security_views.py`, migration `0002_encryptedtotpdevice_hashedrecoverydevice_and_more.py` |
| Durable authority | Validate subject, epoch, originating verified session, expiry and revocation. Can reset, logout, password/status change or privilege removal/restoration leave usable JWT, refresh, Django or OAuth authority? Missing state and validation errors must deny access. | core `app/accounts/{security,security_sessions,security_oauth,security_signals}.py`, `api/authentication.py`, `api/password_reset_views.py`, `apps.py`, `models.py` |
| Assumption and restoration | Require a recent factor-verified superuser; reject privileged targets. Refresh cannot extend the absolute deadline. Can copied credentials, another browser, missing CSRF, concurrent refresh/exit or target promotion restore the actor or preserve assumed access? Exit/logout must preserve the member's independent session. | core `app/accounts/assumption_views.py`, `security.py`, `api/jwt_views.py`, `security_signals.py` |
| Alternate consumers and credential creation | Trace explicit JWT authenticators and all token/session issuers, including unchanged callers. Can an assumed identity mint an independent runtime, MCP, push, bridge or OAuth credential that outlives assumption? | core `app/{chat,dispatch,feedback}/api/views.py`, `app/livewire/{auth.py,api/views.py}`, `app/tenant_runtime/api/{mcp_token_views,person_views}.py`, `app/bridge/api/views.py`, `app/users/api/views.py`, `app/accounts/api/{views,permissions}.py` |
| Messaging authority | Bind websocket and service tokens to the same session/actor/target. Can inbound actions, direct messages, room broadcasts or acknowledgement deliveries bypass durable checks? Reject wrong room membership and fail closed when core is unavailable. | core `app/accounts/realtime_security.py`, `app/livewire/{auth.py,api/views.py,api/urls.py}`; Livewire `authSessions.ts`, `chat/events.ts`, `dispatch/events.ts`, `server.ts` |
| Realtime expiry and startup | Check idle expiry, renewal and per-process revocation fanout. Missed broker notices must not authorize new activity. Can imports before dotenv loading freeze an inactive flag or wrong core URL? Inspect reconnect/subscriber failure paths and deployment configuration ordering. | Livewire `authSessions.ts`, `rabbit.ts`, `server.ts`, `tests/{authSessions,authConfig}.test.ts` |
| Client identity transitions | Serialize refresh/login/logout/assume/exit and cookie writes. Can stale responses or in-flight socket work resurrect the former identity or its caches? Clear relevant query data and reconnect with fresh authority. | frontend `packages/api/src/clients/auth/api.ts`, `packages/api/src/lib/socket.ts`, `packages/auth/src/wsToken.ts`, `apps/mixtape/src/lib/auth/AuthContext.tsx` |
| Challenge UI and sensitive responses | Only final success stores identity or navigates. Verify expiry/restart, OTP/recovery retry and code acknowledgement. Check no-store headers and refresh-cookie boundaries; inspect URLs/logging/error paths for enrollment or credential disclosure. | frontend `apps/mixtape/src/components/auth/LoginPage.tsx`, `apps/mobile/src/screens/LoginScreen.tsx`, `apps/mixtape/src/app/(authenticated)/security/page.tsx`, `packages/core/src/types/auth.ts`; core response builders |

Assumption termination stops future authority checks; already-authorized in-flight
requests are not retroactively undone. The reviewer should identify any gaps
between that boundary and actual delivery/side-effect timing.

Account status invalidation uses model-save hooks. Bulk SQL/ORM updates bypass
those hooks and must explicitly invoke invalidation. Assess whether this operator
constraint is adequate and whether existing bulk writers violate it.

## Recorded local evidence

The following results were reported in the committed implementation reports.
Preparing this brief did not rerun tests or independently reproduce those results.

| Evidence | Reported result | Limit |
|---|---|---|
| PostgreSQL S2/refresh/dispatch checks | 44 focused tests passed separately with development OAuth toolkit 3.2.0 and production-pinned 2.4.0, including concurrency | Local test databases; no deployed OAuth HTTP acceptance |
| Socket.IO implementation checks | Eight real-connection scenarios passed (nine TAP tests with parent) | Core HTTP was an inert state-controlled transport; no actual multi-process broker proof |
| Livewire startup follow-up | Regression failed on original source, passed with fix; combined suites passed 11 scenarios (12 TAP tests with parent) | Synthetic configuration/fetch; no real dotenv/core/broker |
| Shared frontend client checks | Challenge handling, refresh/identity ordering and stale socket/cache checks passed | Inert transports |
| Chromium component checks | Eight web/native login, recovery, enrollment, expiry and member flows passed | Native primitives adapted to DOM; no physical native platform proof or full security-page coverage claim |
| Static/schema checks | Web/mobile/Livewire TypeScript passed; accounts migration reported no model drift; scoped whitespace checks passed | No full application build or full-suite pass claimed |

Test entry points: core `app/accounts/tests/test_security.py` plus existing
refresh/dispatch tests; Livewire `tests/authSessions.test.ts` and
`tests/authConfig.test.ts`; frontend `pre-tests/privileged-auth-client.cjs` and
`pre-tests/privileged-auth-ui.cjs`. Assess assertions and omissions before relying
on test counts. The DOM harness does not establish native cookie behavior.

The broader 62-test core run had 14 legacy Group fixtures missing their required
sponsor and one inactive-feedback expectation failure. The same 15 failures were
reported with the original feedback module through a read-only overlay. Review
that attribution if relying on the broader run; it was not a passing suite.

The first OAuth 2.4 attempt reused a 3.2 schema and was discarded. Valid recorded
2.4 evidence used a separate matching `max_s2_oauth24_test` database. Do not reuse
the 3.2 database or downgrade a shared environment. Scratch at
`/private/tmp/max-auth-impl` and `/private/tmp/max-s2-startup-review` is historical
supporting material, not canonical tooling; do not rerun installers blindly.
The existing core test wrapper may echo a password variable: inspect a safe
execution path before running it and keep credentials out of output.

## Gates that remain after source review

1. **Physical native device:** demonstrate HttpOnly refresh and Django session/CSRF
   cookie persistence and scope through sign-in, app restart, assumption, refresh,
   exit and logout. Record device/OS/build and exact server/client revisions.
2. **Integrated messaging:** exercise real core and Livewire as the assumed member;
   test expiry, copied credentials, exit/logout/reset, inbound and outbound traffic,
   and independent member sessions. Use actual multi-process RabbitMQ delivery,
   broker interruption and core unavailability; record failure behavior.
3. **OAuth and recovery:** prove the deployed-version HTTP authorization/grant,
   access and refresh boundaries, admin/browsable login and approved recovery trial.
   Local validator tests do not establish the complete deployed flow.
4. **Capacity:** measure representative request latency, resident memory and swap
   before/after, including durable checks and messaging. CTO must accept results;
   no quantitative performance threshold has been approved in this brief.
5. **Policy and rollout:** CTO accepts or revises the implemented 30-day verified
   session, ten-minute step-up, one-hour assumption and five-minute challenge
   durations; confirms backup/key recovery readiness and exact legacy cleanup scope.

Core `AUTH_SECURITY_ENABLED` and `PRIVILEGED_2FA_ENFORCED`, and Livewire security
enforcement, default false in the implementation. This is source evidence, not a
fresh runtime configuration read. Review disabled, enabled-before-enrollment and
enrolled/enforced behavior as separate states. Enrollment itself enables the
account's factor requirement. Disabling flags after enrollment or rolling back
issuers can reopen password-only access and is not an automatic recovery step.

Legacy assumption JWTs lack an assumption marker. Audit completeness and affected
account counts must inform a separately approved cleanup scope. No blanket member
logout or signing-key rotation is approved by this review request.

## Reviewer deliverable and authority

Return a dated report with reviewer identity, exact revisions, inspected surfaces,
checks actually run and their environment. For each finding give severity, file
and symbol, concrete trigger, expected/observed behavior, security impact, safe
reproduction and required correction. Mark untested properties explicitly. Keep
real seeds, codes, cookies, tokens, passwords and keys out of the report.

End with a source-review disposition: **blocked by findings**, **review incomplete**,
or **no blocking source findings identified within the stated scope**. List any
accepted limitations and the person authorizing each exception; the reviewer must
not invent CTO acceptance. A source-review disposition does not close the separate
device, integration, recovery, capacity or activation gates above.

The CTO selects the independent reviewer. This brief does not dispatch another
agent or authorize code changes, tests, installs, production actions or credential
operations. Follow the reviewer's applicable repository rules for execution.
All server steps remain CTO-operated. The secrets locker and key-database files
remain off limits. Puddlejump owns shared logs, status filing and Resolutions.

## Supporting records

- [Local implementation and CTO rollout/recovery batches](S2_LOCAL_IMPLEMENTATION_AND_ROLLOUT.md)
- [Earlier design and threat model](SUPERUSER_2FA_AND_ASSUME_PLAN.md) — historical
  proposal; resolve discrepancies against the pinned implementation and record them.
- Puddlejump `agent-inbox/2026-12-01-max-s2-local-implementation.md` (commit
  `7cdc7300`): full changed-file lists, verification and open gates.
- Puddlejump `agent-inbox/2026-12-01-max-s2-livewire-startup-fix.md` (commit
  `06ff5426`): startup defect, regression and corrected Livewire review scope.
- Puddlejump `zz/active-memory/2026-12-01-1710-laptop.md`: resume state and programme
  boundaries. Review later filing/Resolutions before relying on shared status.
