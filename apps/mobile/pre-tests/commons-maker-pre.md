# Commons maker subset (P-M2)

Run from apps/mobile, using installed dependencies:

- `npx --no-install tsc --noEmit --incremental false --pretty false`
- `node pre-tests/commons-maker-client.cjs`
- `node pre-tests/commons-maker-ui.cjs`

The client test runs real photo/API/share services with inert native and HTTP adapters.
The UI test runs real React screens and navigator registration in Chromium with RN/native
adapters, plus the actual React Navigation router for stale/removed tab targets. It needs
existing root Playwright/Chromium. No server, live credentials, database or demo seed is
used by either test. These are state-flow checks, not native camera/share-sheet, visual,
physical-device, backend integration or live Instagram tests.

## CTO device walkthrough

For a USB-connected Android device, start with [the local build batches](commons-maker-android-usb.md).

1. Install the committed SDK 54 dependencies through the existing monorepo workflow.
   The development client must contain the added native modules. MaxR did not build a
   native binary or use a store/console; the CTO owns that device step.
2. Run with `EXPO_PUBLIC_PILOT_COMMONS=true` and the local core's existing
   `EXPO_PUBLIC_API_URL`. No environment/signing files were edited. Off/absent restores
   the preceding normal tab and root-route registrations; the old remembered tab is
   ignored in pilot mode. Pilot mode does not overwrite the normal last-tab preference.
3. Sign into the local demo shop owner's account after Gwen's demo seed is available.
   No seed was created here. Notebook is the sole tab. Tap Counter and choose the shop.
   Account/sign-out is available via the Notebook profile icon without legacy Tools.
4. Post a piece: enter a description, pick or take one photo, then Save as draft.
   Counter shows its description's first line and a confirmed session receipt. Create a
   second piece with Place now, or place the saved draft from Counter. Scheduling, the
   full Counter catalog and Today's 5 are explicitly marked coming soon. There is no
   synthetic catalog. Reopening the app loses these temporary receipts until P-M1b.
5. On photo denial/conversion/upload failure, check the error and retained form. Cancel
   selection and verify the existing selected photo remains. Attempt to leave an unsaved
   post: a discard confirmation appears. Back during an active request is prevented.
   If placement fails after saving, Retry place now reuses the confirmed draft ID.
6. Open Shopfront preview: confirm the public header, address/hours when returned,
   category filter, images, descriptions and returned prices. Empty/error/retry/loading
   states exist. It calls GET /api/commons/shopfronts/<slug>; no write or checkout action.
7. Set `EXPO_PUBLIC_COMMONS_SHOPFRONT_BASE_URL=https://www.crossroads.place/shops`
   for production, or `http://127.0.0.1:3010/shops` for local browser testing. The
   selected `/shops/<slug>` shopper route is public; P-C2 still has to build the page.
   On a phone use the laptop's reachable address, or USB `adb reverse` forwarding
   as described in the Android batches. Unforwarded loopback points to the phone.
   HTTP is accepted only when React Native's `__DEV__` is true;
   release builds require HTTPS. Credentials, query strings and fragments are rejected.
   Missing/invalid configuration gives an error. No environment file was edited.
   Share a placed piece. iOS uses native Share with the cached JPEG and link message;
   Android uses Expo Sharing for the photo and copies the link for pasting into the
   Instagram caption. The CTO accepted this two-step Android flow on 2026-12-22;
   actual attachment/link behavior still needs device verification. It does not call
   Instagram or prove a post was published. Return
   to Counter: the same piece remains and a small return/cancel note is shown.
8. Set the pilot switch off and confirm normal Notebook/Connect/Folio/Shuttle routes,
   existing dimmed tabs, profile/tools and last-tab behavior remain available. Try an
   old hidden route/notification target in pilot: it must not open legacy screens.

## Boundaries and follow-up

- Description only, no title field. Display uses its first line.
- One photo now. P-M1b supplies the gallery (up to ten, left/right slider), thumbnail,
  rescheduling and Counter-read contracts. A 400px thumbnail is produced locally for
  preview but not uploaded through an invented server field. Only the 2048px JPEG is
  uploaded. Small images are not enlarged; HEIC is decoded/re-encoded to JPEG or fails
  clearly. Only app-cache input copies and derivatives are deleted, never photo-library
  originals. Post derivatives are removed when the screen unmounts.
- Android's last processed sharing copy is retained until the next share to avoid
  deleting it before a recipient reads it; it is not an original. iOS/error copies are
  removed after completion. Native behavior still requires CTO acceptance.
- API authority remains on core. Only Groups returned with owner/admin membership are
  offered as shops. Creation sends sponsor_type=group and sponsor_id, publish=false.
  Place now reads the Leaf, publishes only if needed, then calls the real
  POST /api/writing/placements/create endpoint. No reschedule/reorder write is faked.
- A lost create response has no server idempotency contract; confirmed-draft retries
  are safe, but ambiguous creation needs the future Counter read to reconcile.
- Prices are read-only scalar offerings, with a price-editing placeholder until P-B2.
- P-T1 replaces the tokens in src/screens/commons/theme.ts. No HL visual look is claimed.
- The code was isolated on branch maxr/commons-pm2 in /private/tmp/mixtape-frontend-maxr.
  Integrated into local main as 43938c0f on 2026-12-22. The root yarn.lock has four minimal native
  dependency entries; Expo FileSystem was already locked and is now declared directly.
- Dependency downloads went to an isolated temporary prefix. TypeScript used existing
  installed workspace dependencies and isolated new modules via ignored symlinks. No
  full monorepo install, native rebuild, app-server start, server migration or push ran.
