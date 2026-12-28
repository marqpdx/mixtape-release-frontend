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
   price. Held/sold/unknown statuses have explicit labels. Nothing here takes a
   payment, reserves stock or creates an order.
6. Back returns through Shopfront to map. Open Eagle School's public Group home
   and return. Notebook stays intentional raw captures, not product listings.
7. After Android acceptance and remaining checkout work, install on the iPad and
   repeat the same flow against the current LAN API/media address. Android's USB
   loopback forwarding is not the iPad's network path.

## Checks

```bash
npx --no-install tsc --noEmit
node pre-tests/commons-shopper-client.cjs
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

## Next checkout contract

The public Shopfront's `offering` projection currently contains price, currency
and availability only. Guest checkout requires shop_slug and offering_slug plus
buyer details. Do not guess an offering slug from Leaf text or use private maker
reads. A public offering identity/read contract is needed before wiring checkout.
The existing fixture intentionally makes no Stripe/email/push calls; actual
payment tests require explicit isolated test-mode setup and the B3 handoff.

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
