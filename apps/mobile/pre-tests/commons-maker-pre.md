# Commons maker (P-M2)

Run from apps/mobile with installed dependencies:

```bash
npx --no-install tsc --noEmit --incremental false --pretty false
node pre-tests/commons-maker-client.cjs
node pre-tests/commons-maker-catalog.cjs
node pre-tests/commons-maker-ui.cjs
```

Tests exercise actual photo/API/share services, React screens and navigation with
inert native/auth/HTTP adapters. Chromium checks catalog/filter/edit/reorder flows,
rescheduling, partial saves and the normal/pilot navigation boundary. No credentials
or database are needed. They do not prove native camera, Instagram or phone layout.
With the local demo server already running, optionally run:

```bash
MAXR_LOCAL_DEMO_CHECK=1 node pre-tests/commons-maker-ui.cjs
```

That extra check reads the public vintage Shopfront and loads its actual local
JPEGs through the normalized URLs in the real gallery component. It does not log
in, write data or start a server. The default test remains entirely inert.

## CTO device walkthrough

Use [the USB setup](commons-maker-android-usb.md). The normal release install is
production; local testing requires the debug build plus the explicit local Metro
command. No environment files need changing.

1. Sign out of the production account in the development app, then sign into
   `demo_seed_commons_vintage_owner` with the password you previously set locally.
   Notebook contains only intentional raw captures. Demo products live in Counter.
2. Open Counter, choose Moss & Moth Vintage. Drafts, Scheduled and Placed read the
   persistent Group catalog. Select Placed to see existing photos. Use Load more
   if offered; close/reopen Counter and confirm the same saved pieces remain.
3. Open Shopfront preview. Confirm photos, address/hours, descriptions and returned
   prices. Swipe left/right or use Previous/Next photo for galleries. A failed
   photo shows Photo unavailable and Retry photos. Relative local media URLs must
   use port 8010 through USB forwarding.
4. Post a piece: enter a description, add photos one at a time (up to ten), reorder
   or remove them. The first line names the piece; there is no separate title.
   Each new photo uploads a device-sized 2048px JPEG and separate 400px thumbnail;
   small photos are not enlarged. Originals are never uploaded or deleted from
   the library. Save as draft; confirm it appears under Drafts after reopening.
5. Edit an existing piece: change description, reorder/remove/add photos, save.
   Save, leave, and edit the same piece again: the latest saved description and gallery
   must return. A loading/failed latest read must never open an old cached form.
   Existing private gallery entries keep their sharing flags. The first shared
   image is the public cover. Price setting remains a marked later feature.
6. Place a draft now, then find it under Placed. If placement fails after the Leaf
   saves, retry without uploading or creating a second confirmed draft. A lost
   initial create response still has no server idempotency key: inspect Counter
   before creating the piece again.
7. Schedule a draft with a future device-local time, `YYYY-MM-DD HH:mm`. Find it
   under Scheduled, edit it and save a new time. Invalid/past times are refused.
   If there is more than one pending appearance, choose the one to move. Already
   appeared rows cannot be rescheduled. Due publication requires core's existing
   scheduler/beat; the phone does not run it or fake publication.
8. Open Today’s 5. Select up to five drafts/scheduled pieces, reorder them and set
   increasing future times. Save selected times. Confirmed rows leave the selection;
   on partial failure only unconfirmed selections remain for retry. Before creating
   a schedule, the client re-reads catalog to reconcile an already committed response
   or move an existing pending appearance. This is not a server transaction across
   all five pieces; concurrent schedules from other actors are still a backend race.
   Follower limits are information, not a limit on the Maker's total posting.
9. On camera denial/conversion/upload failure, check the form remains. Back during
   a request is prevented; leaving unsaved work prompts for confirmation. A failed
   thumbnail upload reuses the successfully uploaded full-size image on retry.
10. Share a placed piece. Android hands off the photo and copies the Shopfront
    link for pasting; iOS uses photo plus message. Return/cancel leaves the piece
    intact. Actual Instagram behavior still needs device acceptance. Public link:
    `https://www.crossroads.place/shops/<slug>`; local testing:
    `http://127.0.0.1:3010/shops/<slug>`. P-C2 must still build the shopper page.
11. Restore everyday production use with `./run_android_release_install.sh` without
    flags. Confirm real production Seeds, normal Notebook/Connect/Folio/Shuttle,
    voice recording and launch with Metro stopped/USB disconnected. This restore
    was accepted on the Note20 on 2026-12-24 before returning to local testing.

## Boundaries

- Owner/admin/steward shops use existing authenticated APIs; no backend/schema edit.
- Counter query keys include account and shop. Re-entering refetches the catalog;
  writes invalidate catalog and public preview. No session receipts drive the list.
- Gallery rendering loads the current slide only to avoid decoding all full-size
  images at once. Counter uses thumbnails; preview uses full processed images.
- Android keeps the last processed sharing copy until the next share so the
  recipient can read it. No Instagram API or publication claim.
- P-T1 replaces the small theme token file later; this is structure, not HL's look.
- No push, deployment or store build. CTO runs server and device steps personally.
