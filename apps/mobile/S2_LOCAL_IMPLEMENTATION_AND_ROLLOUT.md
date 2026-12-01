---
title: "S2 privileged authentication: local implementation and CTO rollout review"
status: draft
class: build-plan
created: 2026-12-01
last_updated: 2026-12-01
---

# S2 privileged authentication: local implementation and CTO rollout review

Max implemented the local scope approved by the CTO on 2026-11-30 across core,
shared authentication, web/mobile and Livewire. This document accompanies the
implementation commits. Production activation remains a separate CTO decision.
The earlier `SUPERUSER_2FA_AND_ASSUME_PLAN.md` records the design and threat model.

## Behavior and boundaries

Privileged password login produces a short-lived durable challenge when enforcement
applies. Enrollment confirms an encrypted django-otp TOTP device before issuing
credentials; recovery codes are stored as salted hashes and consumed once.
Challenge/device changes use database transactions and row locks. Failed attempts
and account throttling persist across replacement challenges.

Verified JWTs, Django sessions and privileged OAuth code/access/refresh credentials
are bound to durable verified sessions and account epochs. Reset, replacement,
recovery regeneration and password reset invalidate the relevant authority. The
account save hook also invalidates authority when active/staff/superuser status
changes, so restoring a privilege cannot revive a prior session. Operator bulk
SQL or ORM updates must explicitly invoke the same invalidation; model save
signals do not run for bulk updates. The CTO recovery command returns an account
to restricted enrollment, without granting
password-only access. Explicit JWT consumers in chat, dispatch and feedback use
the same session/denylist authenticator as the default API.

Assumption requires a recent factor-verified superuser, excludes staff/superuser
targets and has an absolute deadline. Refresh cannot extend that deadline. Exit
requires the bound browser session and CSRF check, ends the assumption under lock
and restores the actor only after validation. Logout revokes the presented durable
session even with bearer credentials alone. Independent member sessions survive.
New runtime, MCP, push and bridge credentials, and privileged admin/OAuth browser
actions, are refused during assumption.

Livewire preserves the binding through websocket/service-token exchange and checks
durable state on inbound actions and outbound deliveries. Chat room access is
checked against target membership. Exclusive RabbitMQ fanout subscriptions notify
each process of assumption termination; authoritative HTTP checks remain required
when notifications are absent. Timers disconnect idle expired bound sockets.
Legacy service tokens are rejected when the security feature is active.

Web and mobile support authenticator setup, OTP/recovery login, restart/expiry and
one-time recovery-code display. Web exposes factor replacement and recovery-code
regeneration at `/app/security`, linked from the staff account menu. Shared client
identity changes serialize refresh/cookie writes, clear websocket-token caches,
disconnect/reconnect sockets and discard stale in-flight connection work. Web
assume/exit also clear React Query data.

Both core rollout flags default to false. Livewire's version-enforcement flag also
defaults to false. No runtime environment, signing configuration or production
state was changed. The implemented policy values (30-day verified session,
10-minute step-up, one-hour assumption, five-minute challenge) still require CTO
acceptance before activation. No blanket member logout or signing-key rotation
is authorized.

## Local evidence and remaining activation gates

The focused PostgreSQL suite covers password/challenge boundaries, encrypted seeds,
replay/throttling, recovery and replacement, privilege changes, session/CSRF binding,
logout/reset, OAuth bindings, service-token/room checks, credential-creation denial,
concurrent single-use verification and refresh blocked by exit. The additive
accounts migration was checked against the models without applying production
migrations.

Real Socket.IO connections exercise active messaging, room refusal, inbound and
outbound revocation with notifications omitted, core unavailability, empty-recipient
ack broadcasts, targeted disconnection, idle expiry/renewal and ordinary-member
behavior. Core HTTP is an inert state-controlled transport in these Node tests;
core signing and validation are tested separately against PostgreSQL.

Frontend `pre-tests/privileged-auth-client.cjs` exercises the real shared client
with inert transports. `pre-tests/privileged-auth-ui.cjs` renders the real web and
native login components with React in Chromium, using inert API calls and adapted
UI primitives. It covers member login, OTP/recovery retry, setup/code acknowledgement
and expiry. It does not prove native platform behavior. Web, mobile and Livewire
TypeScript checks are part of the local validation.

Before activation, obtain independent authentication review of the exact commits.
Still required: a physical native build/device check of HttpOnly refresh and Django
session/CSRF cookie persistence across login, restart, assumption, refresh and exit;
an integrated deployed-core/Livewire messaging check; actual multi-process RabbitMQ
delivery and broker-interruption checks; deployed OAuth HTTP grant/recovery checks;
and acceptable request latency/memory readings. A full application build and full
repository suites are not substitutes for those checks and were not claimed.

The core development environment uses OAuth toolkit 3.2.0 while production pins
2.4.0. Compatibility validation uses an isolated temporary 2.4.0 overlay; no
dependency upgrade is proposed. The 44 focused S2/refresh/dispatch checks pass
against both versions. Eight Socket.IO scenarios and eight Chromium component
flows pass, along with shared-client ordering/cache checks. TypeScript checks
pass for web, mobile and Livewire; the accounts schema check reports no drift.

A broader 62-test core run reports 14 old auth-fixture errors (Group fixtures omit
their required sponsor) and one inactive-feedback-beacon expectation failure.
Those same 15 failures reproduce with the original HEAD feedback implementation
in a read-only import overlay. They were not changed as part of S2. An initial
OAuth-version run incorrectly reused the 3.2 test schema with 2.4 and was discarded;
the successful 2.4 run uses its own matching database. The two synthetic fixture
users left by that failed teardown were removed with the CTO's command approval.

## CTO-operated rollout batches, after review and approval

These are reviewed units for the CTO to run personally, not an unattended deploy
script. Stop after each batch and inspect its result. Do not enable production
from this document alone.

1. **Readiness and recovery, higher-risk activation gate.** Confirm reviewed core,
   frontend/mobile and Livewire commit IDs, current deployed revisions, account
   counts and OAuth application/grant inventory. Confirm a fresh database backup
   and recovery access to its encryption key through the CTO's established process.
   Keep key values and recovery codes out of transcripts. Review the reset command,
   policy durations, native acceptance and independent review. Undo: nothing has
   changed yet; stop if recovery is uncertain.

2. **Compatibility deployment, migration is medium risk.** The CTO selects the
   reviewed revisions, installs the existing production requirements with the new
   pinned `django-otp==1.7.5`, and inspects the additive accounts migration. Keep
   `AUTH_SECURITY_ENABLED=false` and `PRIVILEGED_2FA_ENFORCED=false` initially on
   core, and Livewire security enforcement inactive. On the existing configured
   core checkout, the review commands are:

   ```bash
   cd ~/release/mixtape-release-core/app
   ../env/bin/python manage.py showmigrations accounts --plan
   ../env/bin/python manage.py migrate --plan
   ../env/bin/python manage.py check
   ```

   After inspecting that plan and approving this migration step, the CTO runs
   `../env/bin/python manage.py migrate accounts`, deploys compatible clients and
   Livewire, and checks existing member login/refresh/messaging. Use the established
   service restart procedure, with before/after health and memory readings.
   Undo before enrollment: return to the recorded previous application revisions;
   retain the additive tables. Do not reverse schema while any new process uses it.

3. **Coordinated security enablement, higher risk.** With the CTO's separate go,
   set core `AUTH_SECURITY_ENABLED=true`, keep `PRIVILEGED_2FA_ENFORCED=false`, and
   set Livewire `AUTH_SECURITY_ENABLED=true` through existing operator configuration.
   Restart the affected processes through the established procedure. The new
   websocket/service version boundary requires fresh exchanges. Privileged users
   must enroll before assumption is available; enrolling an account immediately
   enables factor enforcement for that account. Complete enrollment personally,
   save the displayed recovery codes privately, then verify web/mobile/admin and
   messaging as a target. Undo after enrollment is a recovery/isolation operation;
   simply disabling flags reopens password-only access and needs explicit sign-off.

4. **Legacy cleanup and enforcement, higher risk.** Inventory legacy assumption
   targets from retained audits and outstanding credentials. Their old tokens have
   no assumption marker; selective cleanup cannot be inferred from JWT contents.
   Present affected account counts and obtain separate CTO approval for the exact
   revocation scope. If audit coverage is incomplete, recommend a broader logout
   for review rather than doing it implicitly. Confirm access-token expiry and
   legacy derived-token rejection before accepting the cleanup. Then, with a
   separate go, enable `PRIVILEGED_2FA_ENFORCED=true` and prove that every privileged
   login surface requires the factor. Ordinary independent member sessions must
   remain valid except for any explicitly approved legacy cleanup scope.

5. **Recovery proof and acceptance.** The CTO can inspect the command's interface
   with `../env/bin/python manage.py help reset_two_factor`. A separately approved
   recovery trial uses `../env/bin/python manage.py reset_two_factor USERNAME --confirm`
   for the chosen privileged account; this revokes its existing sessions and factors
   and requires password plus fresh enrollment. It does not print replacement
   secrets. Verify re-enrollment and recovery before recording live acceptance.

If rollout fails after enrollment/enforcement, isolate the privileged surfaces,
retain the database/device records and investigate with the recovery path. A code
rollback to the old issuers or turning off enforcement can reopen the original
weakness; neither is an automatic undo. The CTO decides any maintenance window,
credential cleanup or restoration from backup.

## Reporting

Max reports scoped commits, exact checks and activation gates in one agent-inbox
entry after the CTO approves sending it. Puddlejump owns filing, shared logs,
status narrative and Resolutions. S2 is not marked deployed or accepted by this
local implementation.
