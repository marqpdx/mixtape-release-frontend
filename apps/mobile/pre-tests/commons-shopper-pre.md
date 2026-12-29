# Commons shopper — Android first

Prerequisites: existing demo DB/media, API explicitly using
`--settings=mixtape.settings.demo_seed_commons`, Crossroads public website, and
Metro with the local pilot/map flags. Keep these CTO-run services running.
See `commons-map-device.md` for LAN/USB commands. Public browsing needs no sign-in.
This piece-detail slice changes JavaScript only; the installed MapLibre development
binary can load it through Metro without another native rebuild.

## CTO Android check

1. Reload the development app. Explore Portland → select Moss & Moth Vintage →
   Open Shopfront. Cards show a cover, price when returned, and availability.
2. Tap View piece. Check the full description, price, availability, shop address
   and hours. The detail re-reads the public Shopfront, not a cached/private Leaf.
3. Swipe through the actual demo gallery, then use Next photo/Previous photo.
   Check its photo count, disabled ends and Retry photos on an image failure.
4. Refresh availability. Return to the Shopfront, choose another piece, then
   reopen the first; each detail must remain scoped to the selected shop/piece.
5. Inspect an unpriced piece: it says Not offered for sale, without a fabricated
   price. Held/sold/unknown statuses have explicit labels. Only available pieces
   with a public offering slug and pickup option show the local test-buy action.
6. Back returns through Shopfront to map. Open Eagle School's public Group home
   and return. Notebook stays intentional raw captures, not product listings.
7. After Android acceptance and remaining checkout work, install on the iPad and
   repeat the same flow against the current LAN API/media address. Android's USB
   loopback forwarding is not the iPad's network path.

## Checks

```bash
npx --no-install tsc --noEmit
node pre-tests/commons-shopper-client.cjs
node pre-tests/commons-checkout-client.cjs
node pre-tests/commons-maker-ui.cjs
```

The service test checks fresh public placement reads, refusal of non-active or
withdrawn pieces, environment/shop/piece cache separation and honest availability.
The browser harness checks actual route registration, screen states, navigation,
gallery paging and refusal to show stale cached details before a latest read or
following a failed refresh. Native imagery/layout remain physical-device checks.
Optional read-only photo check with the CTO's demo API already running:

```bash
MAXR_LOCAL_DEMO_CHECK=1 node pre-tests/commons-maker-ui.cjs
```

## Local native test purchase

This adds Stripe SDK 0.50.3 (Expo 54's pinned version), so install the new debug
binary before testing payment UI. No Apple/Google Pay capability or merchant ID
changes. Production Notebook routes do not load or initialize Stripe.

Core adds `slug` and `fulfilment_options` to the existing narrow public offering
projection; no authenticated maker/list endpoint is used for purchases. Guest POST
accepts `fulfilment_method: pickup` and `payment_mode: test`, returns the hold's
expiry, and rejects missing/live payment keys before creating an order or intent.
The laptop demo profile requires test keys even if the caller omits payment_mode.
No schema migration or fixture reset is required.

1. Open a priced available piece → Buy for pickup (test). The route carries only
   shop/Leaf identity. Confirm the fresh price, name/email fields and pickup details.
2. Before test setup, Continue shows a clear configuration error and creates no
   order/hold. This is the expected local state until the CTO configures test keys,
   guest-email hashing and a connected test account for the demo shop. Secrets are
   never pasted into chat or logs; the agent has not inspected their values.
3. With isolated Stripe test mode and Connect webhook forwarding configured by the
   CTO, use Stripe's documented test card 4242 4242 4242 4242, future expiry and any
   CVC. Confirm the payment sheet is for the selected shop and exact order amount.
4. Close the sheet: the order remains on hold, timer continues, and Resume uses
   the same order/intent. Do not expect immediate stock release on sheet cancel.
5. Use Stripe's declined-card and authentication-required test scenarios. Refresh
   status after failure; backend cancellation must precede a new checkout. No new
   order is created by Resume. Double-tap Continue must create only one request.
6. Successful PaymentSheet dismissal says payment submitted; only the API's
   confirmed/fulfilling/delivered/completed status shows Order confirmed. A missing
   webhook must remain pending, never fabricate success. Recheck piece availability.
7. Hold expiry disables Resume. The backend expiry task must cancel the order
   before Check availability for a new purchase appears. Refresh status if the task
   is not running; do not start workers implicitly.
8. Two shoppers racing for a one-off piece: only one gets a hold; the other gets
   an on-hold or sold message. An interrupted POST is ambiguous: no automatic retry
   or second order. Check with the shop before retrying.

Order capability/client secret remain in memory (no route params, AsyncStorage or
logs). Returning within the running app resumes the same checkout. Process death
loses this temporary recovery state; email return-link persistence and full native
order history are not implemented in this first slice. Avoid restarting the app
mid-checkout. No order/Stripe writes are made by the automated browser/client tests.

API paths deliberately have no trailing slash: POST `/api/bazaar/checkout` and
GET `/api/bazaar/checkout/<order_id>?t=…`. The API owns stock, holds, prices and
confirmation; the device timer and sheet result are never authoritative.

Official references: [Stripe SDK](https://github.com/stripe/stripe-react-native/tree/v0.50.3),
[Expo integration](https://docs.expo.dev/versions/latest/sdk/stripe/), and
[Stripe test scenarios](https://docs.stripe.com/testing). Expo's current docs may
show a newer SDK version; the installed Expo 54 bundledNativeModules pins 0.50.3.

## Proposed hosted demo — separate from production data and Stash

A hosted demo can share the existing machine if measured resources permit, while
running as a separate environment. Proposed names are `demo.crossroads.place` and
`demo-api.crossroads.place`; neither has been registered or deployed here.

- Separate API process/settings with DEBUG disabled, its own allowed hosts and
  origin-scoped CORS/CSRF, distinct signing secrets and host-only demo cookies.
  Do not deploy the laptop-only demo_seed_commons profile or reuse production env files.
- Separate PostgreSQL database and database role. The role has access only to demo
  data; no production database credential is available to the demo process.
- Dedicated filesystem volume outside production Stash, or a separate media
  bucket with credentials restricted to it. No production media mounts/keys.
- Fake fixture accounts/content only; no production DB or Stash copy. Fixture
  loading/reset must refuse any non-demo database/media target.
- No production worker/broker, mail, push or Livewire credentials. Mail is captured
  locally or disabled. Delayed jobs, if exercised, use their own broker/queues.
- Payments disabled by default. Any future checkout demo uses isolated Stripe
  test-mode configuration and separately reviewed webhook routes, never live money.
- Public screens retain anonymous browsing. Maker writes require demo accounts;
  use a clear demo label. Separate mobile demo identity is recommended so the
  production Notebook app can coexist and keeps its own login and endpoints.

This is an architecture proposal, not deployment authorization. Before deployment:
core's owner supplies the safe hosted-demo settings/fixture path, then the CTO
reviews and personally runs a small deployment/undo batch. Undo stops the demo
process/routes and removes only explicitly named demo resources; production stays
outside its credentials and paths.
