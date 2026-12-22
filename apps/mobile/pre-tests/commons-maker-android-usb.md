# Commons maker: Android over USB

CTO-reviewed local development setup, 2026-12-22. Run these batches personally;
they install dependencies, regenerate Android configuration, build/install the
development app and start Metro. No store build, push or deployment is involved.
The existing app package is com.mixtape.mobile. A signature conflict should be
reported rather than resolved by uninstalling and losing device data.

## 1. Dependencies

From the frontend repository root:

```bash
yarn install --frozen-lockfile
```

Stop if installation fails or requests lockfile changes. The mobile package must
resolve expo-image-picker, expo-image-manipulator and expo-sharing before building.
The laptop has Java 17, Android Studio and the Android SDK. Its connected Samsung
device was authorized in ADB and reported Android 13. Native build readiness has
not been verified by an actual Gradle build.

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
