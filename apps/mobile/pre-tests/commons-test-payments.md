# Local Commons test payments — CTO-run steps

Where: local Mac. As: Mark's normal terminal user. Risk: 🟡 local demo and Stripe
test data only. Keep Crossroads and Metro running. Do not run against a hosted or
production API. The agent has not run these steps or created Stripe resources.

The Note20 debug binary already includes Stripe. Purchasing is restricted to
local API addresses and explicit test mode. The demo currently has no payment
keys, guest-email hash key or shop payment profile. No reseed or migration is needed.

## 1. Choose the Stripe test environment

1. Open the [Stripe Dashboard](https://dashboard.stripe.com/). Click the account
   picker → **Switch to sandbox** → **Create sandbox** (or open an existing
   sandbox reserved for this demo).
2. Name it **Crossroads Commons Demo**. For a blank environment, turn off
   **Copy live account to sandbox** before creating it. Confirm the Dashboard's
   sandbox banner is visible. This is separate from our local demo database.
3. Within that sandbox, open [API keys](https://dashboard.stripe.com/apikeys).
   Keep the sandbox selected. Copy its **Publishable key** (`pk_test_…`) and
   reveal/copy its **Secret key** (`sk_test_…`). These must belong to the same
   platform sandbox. The app never receives the secret key.
4. Keep both keys locally for the silent prompts in step 2 below. Do not paste
   them into chat, source code or a committed file. If the keys start with
   `pk_live_`/`sk_live_`, stop and switch back to the sandbox.
5. In that same environment, create or select a **connected test account** and
   finish test onboarding so charges are enabled. This is the fake shop's account,
   separate from the platform account whose keys you copied. Use fake test details,
   not the real shop's financial details. If Connect is not configured in the blank
   sandbox, finish that setup before linking an account; do not choose a live account.

Official steps: [manage sandboxes](https://docs.stripe.com/sandboxes/dashboard/manage),
[API keys](https://docs.stripe.com/keys), [Connect testing](https://docs.stripe.com/connect/testing).

Keep the account identifier locally for step 3. No key, webhook signing secret or
account identifier needs to be pasted into chat. Do not reuse production env files.

## 2. Load credentials in the API terminal

Where: local Mac, `mixtape-release-core`. As: Mark. Stop only the current port-8010
runserver with Ctrl-C. Start a Bash subshell (`bash`) so these inputs use Bash's
silent-read syntax, then paste this batch. It does not write credential files.

```bash
read -r -s -p 'Stripe test secret key: ' STRIPE_SECRET_KEY
printf '\n'
read -r -s -p 'Matching test publishable key: ' STRIPE_PUBLISHABLE_KEY
printf '\n'
case "$STRIPE_SECRET_KEY" in sk_test_*|rk_test_*) ;; *) echo 'Test secret required'; exit 1 ;; esac
case "$STRIPE_PUBLISHABLE_KEY" in pk_test_*) ;; *) echo 'Test publishable key required'; exit 1 ;; esac
export STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY
export BAZAAR_EMAIL_HASH_KEY="$(openssl rand -hex 32)"
read -r -p 'Connected test account identifier: ' COMMONS_DEMO_STRIPE_ACCOUNT
export COMMONS_DEMO_STRIPE_ACCOUNT
```

Keep this subshell open while testing. Retain the hash key in this terminal for
this demo session; generating a different one changes how guest emails match.

## 3. Link that test account to the demo shop

Where: same local core terminal/subshell. As: Mark. This batch reuses the seed's
existing loopback/demo-storage guard, reads the Stripe account using test keys,
and creates or updates only the fake vintage shop's payment profile. It refuses
to replace a different linked account. It does not create Stripe accounts or seed data.

```bash
env/bin/python app/manage.py shell --settings=mixtape.settings.demo_seed_commons <<'PY'
import os
from django.conf import settings
from django.contrib.contenttypes.models import ContentType
from django.db import transaction
from commons.management.commands.demo_seed_commons import require_local
from groups.models import Group
from bazaar.models import VendorPaymentProfile
from bazaar.payments.stripe_service import StripeService

require_local()
assert settings.STRIPE_SECRET_KEY.startswith(('sk_test_', 'rk_test_')), 'Test secret required'
assert settings.STRIPE_PUBLISHABLE_KEY.startswith('pk_test_'), 'Test publishable key required'
identifier = os.environ.get('COMMONS_DEMO_STRIPE_ACCOUNT', '')
assert identifier.startswith('acct_'), 'Connected test account required'
try:
    account = StripeService._get_stripe().Account.retrieve(identifier)
except Exception:
    raise SystemExit('Test-account lookup failed. Check the selected sandbox and key permissions.') from None
assert account.get('charges_enabled'), 'Complete connected test-account onboarding first'
shop = Group.objects.get(slug='demo-seed-commons-vintage', deleted_at__isnull=True)
ct = ContentType.objects.get_for_model(Group)
with transaction.atomic():
    profile, created = VendorPaymentProfile.objects.get_or_create(
        sponsor_content_type=ct, sponsor_object_id=shop.pk,
        defaults={'stripe_account_id': identifier})
    assert profile.stripe_account_id == identifier, 'A different account is already linked; stop and review'
    for field in ('charges_enabled', 'payouts_enabled', 'details_submitted'):
        setattr(profile, field, bool(account.get(field)))
    profile.send_stripe_receipts = False
    profile.save()
print('Demo test-payment profile ready. Stripe receipts disabled; local Django mail remains console-only.')
PY
```

## 4. Forward Connect events and restart the demo API

Where: a second local terminal. As: Mark. Use the official Stripe CLI, signed in
to the same sandbox/platform as the keys above. If it is not installed/configured,
stop here and follow [Stripe CLI setup](https://docs.stripe.com/stripe-cli).
Start the listener yourself:

```bash
stripe listen --forward-connect-to http://127.0.0.1:8010/api/bazaar/payments/webhook/connect
```

In the API subshell from step 2, enter the listener's signing secret silently,
then restart the API. Leave the listener running during payment tests.

```bash
read -r -s -p 'Local Connect listener signing secret: ' STRIPE_CONNECT_WEBHOOK_SECRET
printf '\n'
export STRIPE_CONNECT_WEBHOOK_SECRET
env/bin/python app/manage.py runserver 0.0.0.0:8010 --settings=mixtape.settings.demo_seed_commons
```

The API still uses the same local demo database and image directory. Django mail
is console-only, with no production workers or broker. Guest email return-page
delivery is outside this first device test; the app checks the order directly.
For a deliberate hold-expiry check, a separate CTO-run terminal can release expired
holds once with the existing `bazaar.tasks.release_expired_holds` task; no worker
or beat service is started by these instructions. Review that step before use.

## 5. Check Android

Follow `commons-shopper-pre.md` → Local native test purchase. Start with a priced
available piece, then buyer details, cancel/resume, a successful test card and
API-confirmed order. Test declines and authentication next. Use only
[Stripe's documented test scenarios](https://docs.stripe.com/testing).

## Undo / pause

Stop the API and listener with Ctrl-C, exit the credential subshell, and restart
the ordinary explicit demo API from your normal terminal. Keys existed only in
the subshell's environment. No env files, live DB or production Stash were changed.
Keep the demo profile/order history for inspection; there is no destructive cleanup
batch. Stripe test objects remain in the chosen sandbox. The local profile can
remain inactive without keys; disabling/removing it later is a separate reviewed step.

The running test service can be left as-is while checks continue; when finished,
the CTO can stop only `gwen-bazaar-pb1-postgres`. Keep the API/site/Metro running.
