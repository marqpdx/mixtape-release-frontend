# Commons maker: Android over USB

CTO-reviewed local development setup, 2026-12-22. Run these batches personally;
they install dependencies, regenerate Android configuration, build/install the
development app and start Metro. No store build, push or deployment is involved.
The existing app package is com.mixtape.mobile. A signature conflict should be
reported rather than resolved by uninstalling and losing device data.

## 0. Local demo data and API

Metro's address selects the JavaScript server, not the API/database. Never infer
local API selection from the dev-client localhost label. On 2026-12-23 the running
Metro bundle still selected https://api.crossroads.place despite a local native
build. The explicit Metro command below prevents that environment mismatch.

Gwen's P-F1 seed is implemented. Using an already migrated local database, the CTO
runs these from mixtape-release-core (not apps/mobile):

```bash
env/bin/python app/manage.py demo_seed_commons --settings=mixtape.settings.demo_seed_commons
env/bin/python app/manage.py changepassword demo_seed_commons_vintage_owner --settings=mixtape.settings.demo_seed_commons
env/bin/python app/manage.py runserver 127.0.0.1:8010 --settings=mixtape.settings.demo_seed_commons
```

Set the demo owner's password interactively; no password belongs in these notes.
This profile guards against nonlocal/production databases and serves generated
demo media. Stop on a guard or migration error rather than overriding it. The seed
is idempotent; do not use purge/reset for setup. It creates two made-up shops and
30 pieces. Source: Gwen's agents/gwen/reports/2026-12-22-commons-demo-seed.md.

## 1. Dependencies

From the frontend repository root:

```bash
yarn install --frozen-lockfile
```

Stop if installation fails or requests lockfile changes. The mobile package must
resolve expo-image-picker, expo-image-manipulator and expo-sharing before building.
The laptop has Java 17, Android Studio and the Android SDK. Its connected Samsung
device was authorized in ADB and reported Android 13. Native debug build/install succeeded on the Note20 during the earlier setup;
production Notebook and microphone were accepted on 2026-12-24.

## 2. Local config and USB forwarding

From apps/mobile, in one terminal, with the phone connected and unlocked:

```bash
export EXPO_NO_DOTENV=1
export EXPO_INCLUDE_DEV_CLIENT=true
export EXPO_PUBLIC_APP_ENV=development
export EXPO_PUBLIC_PILOT_COMMONS=true
export EXPO_PUBLIC_API_URL=http://127.0.0.1:8010
export EXPO_PUBLIC_LIVEWIRE_URL=http://127.0.0.1:5001
export EXPO_PUBLIC_COMMONS_SHOPFRONT_BASE_URL=http://127.0.0.1:3010/shops
adb -d reverse tcp:8081 tcp:8081
adb -d reverse tcp:8010 tcp:8010
adb -d reverse tcp:3010 tcp:3010
```

This maps the phone's loopback ports to the laptop for Metro, core and the shopper
page. It does not start core, seed data or create the P-C2 shopper page. Core is
assumed to be on 8010; adjust both API URL and forwarding if your local port differs.
The pilot does not open messaging; the local Livewire URL avoids a production
fallback but does not start or forward that service. No environment files change.

## 3. Native rebuild and install

In the same terminal:

```bash
npx --no-install expo prebuild --platform android --no-install
npx --no-install expo run:android --device
```

Select the USB-connected Samsung device. The pilot flag is present at prebuild so
the camera permission plugin is included. No --clean is used. Review generated
changes before proceeding if native customizations need preservation. Expo builds
and installs a debug development client and starts Metro. If Metro does not start,
run `npx --no-install expo start --dev-client --localhost` with the same exports.

## 4. Explicit local Metro launch

If Metro is already running, stop it with Ctrl-C in its terminal first. From
apps/mobile, this command carries all local settings directly into Metro without
depending on exports used in a separate build terminal:

```bash
env EXPO_NO_DOTENV=1 EXPO_INCLUDE_DEV_CLIENT=true EXPO_PUBLIC_APP_ENV=development EXPO_PUBLIC_PILOT_COMMONS=true EXPO_PUBLIC_API_URL=http://127.0.0.1:8010 EXPO_PUBLIC_LIVEWIRE_URL=http://127.0.0.1:5001 EXPO_PUBLIC_COMMONS_SHOPFRONT_BASE_URL=http://127.0.0.1:3010/shops npx --no-install expo start --dev-client --localhost --clear
```

Fully reload the app and sign into demo_seed_commons_vintage_owner using the local
password set above. A native rebuild is not needed merely to change these JS
settings. Notebook still contains Seeds; tap Counter to open the maker flow and
choose Moss & Moth Vintage. Shopfront preview reads the existing demo pieces.
Counter now reads the persistent P-M1b catalog. Select Drafts, Scheduled or Placed;
Placed and Shopfront preview show the demo photos. The client resolves relative
media URLs against the local API. Do not expect demo products in Notebook.

Follow commons-maker-pre.md from sign-in onward after local demo data is ready.
The Counter still requires a maker account; the public shopper page has no auth
gate. HTTP sharing links work only in development. Confirm Android photo sharing,
the copied Shopfront link and return to Counter; no publication is inferred.

## Stop and undo local forwarding

Stop Metro with Ctrl-C. In the same terminal:

```bash
adb -d reverse --remove tcp:8081
adb -d reverse --remove tcp:8010
adb -d reverse --remove tcp:3010
```

Close that terminal to discard its exports. The development app stays installed;
returning to a previous app binary requires reinstalling that binary. Do not run
git reset/restore/clean to undo generated files in the shared checkout.


## 5. Return to the prepared demo after a production restore

The local demo has already been migrated, seeded and cleared of synthetic Seeds.
Do not reseed/reset or change its password just to reconnect. If core has stopped,
the CTO restarts it from mixtape-release-core:

```bash
env/bin/python app/manage.py runserver 127.0.0.1:8010 --settings=mixtape.settings.demo_seed_commons
```

Connect the Note20. From apps/mobile, the CTO runs:

```bash
adb -d reverse tcp:8081 tcp:8081
adb -d reverse tcp:8010 tcp:8010
adb -d reverse tcp:3010 tcp:3010
env EXPO_NO_DOTENV=1 EXPO_INCLUDE_DEV_CLIENT=true EXPO_PUBLIC_PILOT_COMMONS=true EXPO_PUBLIC_APP_ENV=development EXPO_PUBLIC_API_URL=http://127.0.0.1:8010 EXPO_PUBLIC_COMMONS_SHOPFRONT_BASE_URL=http://127.0.0.1:3010/shops ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a bash run_android_release_install.sh --debug
```

Start Metro using section 4's explicit local command. Open the development app,
fully reload, sign out of the production session and sign into the existing demo
owner account. Inspect Counter -> Placed and Shopfront preview. This installs over
the same package and retains app data; never uninstall to resolve a signature error.

Undo the local test install by running `./run_android_release_install.sh` without
flags, then sign back into the production account. The script forces production
API/chat, pilot=false and a standalone JS bundle regardless of local shell exports.
No database reset or environment-file change is part of either direction.
