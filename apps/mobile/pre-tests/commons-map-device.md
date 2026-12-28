# Commons map first slice — local demo

P-C1 visual preview: one vintage Shopfront plus Eagle School, which the CTO created
in the existing demo database. The Group has no fixed address. Its marker uses the
Elk Rock Island area anchor and says approximate; no Group/Place/address is written.
The marker opens the Group's public home, not its member workspace.

Map preview is gated by both EXPO_PUBLIC_PILOT_COMMONS=true and
EXPO_PUBLIC_COMMONS_MAP_PREVIEW=true. Ordinary production navigation is unchanged.
Anonymous map/Shopfront requests omit retained login tokens and cookies.

## Sources and checks

- MapLibre React Native 11.5.2: Expo >=54, React Native >=0.80, new architecture.
  Compatible with this app's Expo 54 / RN 0.81.5; archive SHA512 verified against npm.
  Both platforms use MapLibre with OSM raster tiles for the local preview, no Google key.
- Elk Rock visual anchor: https://www.openstreetmap.org/?mlat=45.4359072&mlon=-122.6484555
  (Nominatim island centroid, checked 2026-12-27). This is not the Group's address.
- Native map library: https://maplibre.org/maplibre-react-native/docs/setup/expo/
- Interactive preview tile policy: https://operations.osmfoundation.org/policies/tiles/
  Visible attribution stays above the selection card. Requests identify Crossroads,
  use native HTTP caching and make no offline/prefetch downloads. Production tile
  hosting remains open; this is not a production service availability commitment.

From apps/mobile:

```bash
npx --no-install tsc --noEmit
node pre-tests/commons-map-client.cjs
node pre-tests/commons-map-native-config.cjs
node pre-tests/commons-maker-client.cjs
node pre-tests/commons-maker-catalog.cjs
node pre-tests/commons-maker-ui.cjs
node pre-tests/voice-capture-permission.cjs
node pre-tests/android-release-target.cjs
```

Browser checks use inert native maps; they prove state/navigation, not tiles or
physical-device visuals. With core already running, this optional check reads the
actual two public destinations and makes no writes:

```bash
MAXR_LOCAL_MAP_CHECK=1 node pre-tests/commons-map-client.cjs
```

## CTO-run servers, shared by iPad and phone

The iPad cannot use the Mac's loopback address over a normal USB build connection.
Use the same local network for the devices and Mac. Discover the address again
after changing networks; do not reuse an address from an earlier session. In each
terminal below, set `MAP_HOST` before its command. No environment file needs editing.

```bash
MAP_HOST=$(ipconfig getifaddr en0)
```

If Wi-Fi uses another interface, use that interface’s address instead. Local demo
services remain CTO-run steps; no servers or devices are needed just to compile.

In mixtape-release-core, stop the existing localhost-only server, then run:

```bash
env/bin/python app/manage.py runserver 0.0.0.0:8010 --settings=mixtape.settings.demo_seed_commons
```

This uses the existing guarded local demo settings/database and serves demo media.
It neither reseeds nor resets data. Undo: Ctrl-C and restart on 127.0.0.1:8010.

The supplied Group workspace is at port 3011 under /app/groups/eagle-school.
Public Group homes belong to the Crossroads website on port 3010. In apps/crossroads:

```bash
env NEXT_PUBLIC_ROOT_API_URL=http://${MAP_HOST}:8010 npx --no-install next dev --hostname 0.0.0.0 --port 3010
```

Open the current Mac LAN address on port 3010 at `/groups/eagle-school`. Do not substitute the authenticated
workspace URL. Undo: Ctrl-C; no source or database changes.

In apps/mobile, start Metro explicitly (stop an old instance first):

```bash
env EXPO_NO_DOTENV=1 EXPO_INCLUDE_DEV_CLIENT=true EXPO_PUBLIC_INCLUDE_DEV_CLIENT=true EXPO_PUBLIC_APP_ENV=development EXPO_PUBLIC_PILOT_COMMONS=true EXPO_PUBLIC_COMMONS_MAP_PREVIEW=true EXPO_PUBLIC_COMMONS_MAP_SHOP_SLUG=demo-seed-commons-vintage EXPO_PUBLIC_COMMONS_MAP_GROUP_SLUG=eagle-school EXPO_PUBLIC_COMMONS_PUBLIC_WEB_BASE_URL=http://${MAP_HOST}:3010 EXPO_PUBLIC_API_URL=http://${MAP_HOST}:8010 EXPO_PUBLIC_COMMONS_SHOPFRONT_BASE_URL=http://${MAP_HOST}:3010/shops npx --no-install expo start --dev-client --lan --clear
```

The API must run with `--settings=mixtape.settings.demo_seed_commons`, not just
`runserver 0.0.0.0:8010`. Demo photos live in the dedicated filesystem and should
return `/demo_seed_media/` paths served by the same API. If the response instead
contains S3 links on port 9000, correct the API settings and restart it; starting
SeaweedFS or forwarding its port does not recover filesystem-owned demo photos.
Do not rewrite signed image URLs or reseed/reset the DB to fix this mismatch.

The old EXPO_PUBLIC_ANDROID_MAPS_CONFIGURED flag is no longer needed.
For an Android USB-only check, run `adb reverse tcp:8081 tcp:8081`,
`adb reverse tcp:8010 tcp:8010`, and `adb reverse tcp:3010 tcp:3010`.
The correctly configured demo API serves photos through the 8010 forward too.
Use MAP_HOST=127.0.0.1 for the mobile command, change --lan to --localhost,
and press `a`. The website's own API URL must remain reachable from the Mac.
Reapply forwards after disconnecting USB/restarting ADB. iPad still uses LAN.
The flags belong to the Metro command: passing them only to Gradle does not
configure the JavaScript Metro serves. Check logs for the local API base.
Add EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION=false to suppress demo token registration
and EXPO_PUBLIC_LIVEWIRE_URL=http://${MAP_HOST}:5001 to avoid the production chat default.

## Native builds

The map adds a native module, so an old development binary needs rebuilding.
Do not use a clean prebuild: preserve the existing native projects and signing.
The existing iOS project is Mixtape; its development bundle ID differs from the
store config. Keep that project’s existing identity/team. No certificate, account,
Apple/Google console or provisioning changes are authorized by these batches.

For iOS, from apps/mobile:

```bash
env EXPO_NO_DOTENV=1 EXPO_INCLUDE_DEV_CLIENT=true EXPO_PUBLIC_PILOT_COMMONS=true EXPO_PUBLIC_COMMONS_MAP_PREVIEW=true IOS_PUSH_NOTIFICATIONS_ENABLED=false pod install --project-directory=ios --no-repo-update
```

With a preserved native iOS project, add `$MLRN.post_install(installer)` immediately
inside the Podfile's `post_install do |installer|` block before running pod install.
The MapLibre Expo config plugin maintains the same hook for future prebuilds.
Do not use a clean prebuild to apply it.

The Expo config declares local-network usage. When preserving an older generated
Info.plist which lacks it, add NSLocalNetworkUsageDescription with the description
from app.config.js before the development build. This is an Info.plist permission
description, not an entitlement/signing change.

Once Xcode recognizes the trusted, unlocked iPad (Developer Mode enabled if asked):

```bash
env EXPO_NO_DOTENV=1 EXPO_INCLUDE_DEV_CLIENT=true EXPO_PUBLIC_PILOT_COMMONS=true EXPO_PUBLIC_COMMONS_MAP_PREVIEW=true IOS_PUSH_NOTIFICATIONS_ENABLED=false npx --no-install expo run:ios --device --no-install --no-bundler
```

Select the physical iPad. Metro stays a CTO-run step. On a signing/provisioning error,
stop and let the CTO resolve it in Xcode; do not change team/bundle ID or unregister
anything. Simulator checks can use an available iPad simulator instead.

For Android, authorize the USB-debugging prompt. No Google Maps credential or
console setup is needed. The existing install script builds the MapLibre dependency:

```bash
env EXPO_NO_DOTENV=1 EXPO_INCLUDE_DEV_CLIENT=true EXPO_PUBLIC_INCLUDE_DEV_CLIENT=true EXPO_PUBLIC_PILOT_COMMONS=true EXPO_PUBLIC_COMMONS_MAP_PREVIEW=true ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a bash run_android_release_install.sh --debug
```

## Acceptance

1. Open the local development client. Map is available without sign-in. It frames
   the two destinations; no location/GPS permission is requested.
2. Select the shop: real public address, image, Open Shopfront. Browse its gallery.
3. Select Eagle School: approximate area/no fixed address, Open Group home launches
   the public Crossroads page. No checkout or fake address.
4. Check phone and iPad: OSM streets/labels, visible markers, scrollable card, usable
   touch targets, Show all places and visible © OpenStreetMap contributors attribution
   above the card. Test imagery/page/network failures and return from the browser.
   MapLibre uses HTTP caching; inspect actual OSM requests for the Crossroads
   User-Agent and caching before accepting the native tile integration. No offline
   download or headless pan/zoom checks against the public OSM tile service.
5. Signed-in pilot users can reach Notebook and Counter; ordinary mode retains the
   normal app. Empty/partial public data gives explicit retry, not invented entries.
6. Restore everyday Android production with ./run_android_release_install.sh with
   no flags. Pilot and map preview turn off; check real Seeds and voice recording.

Production discovery still needs a public bounded marker endpoint. No map endpoint,
Group, Place, Seed, commerce data, production deployment or checkout was changed here.

## Prepared artifacts (2026-12-27)

The earlier iPad Debug device target compiled successfully with the former Maps pod.
That build predates this MapLibre change; it must be rebuilt before iPad acceptance.
The first link encountered a stale React Native prebuilt framework; selecting the
SDK’s existing Debug archive repaired generated Pods cache without changing source
or signing. Android compilation and platform JavaScript bundle checks are recorded
in MaxR’s unit report. These are preparation checks, not device visual acceptance.

Debug binaries still need the CTO-run Metro server when installed. JavaScript bundle
validation artifacts under `/private/tmp/maxr-map-bundles/` use loopback demo URLs
and are not an installable standalone device preview. Regenerate with the current
desk network address before making any standalone demo build. No production app
was replaced while devices were disconnected.
