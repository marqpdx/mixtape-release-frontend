// Runs the real install script in an isolated fixture with inert Gradle/ADB.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maxr-release-target-'));
const android = path.join(root, 'android');
for (const dir of ['sdk', 'bin', 'node_modules/@react-native-clipboard/clipboard',
  'android/app/build/outputs/apk/release', 'android/app/build/outputs/apk/debug', 'android/app/src/main']) {
  fs.mkdirSync(path.join(root, dir), { recursive: true });
}
fs.copyFileSync(path.resolve('run_android_release_install.sh'), path.join(root, 'install.sh'));
fs.symlinkSync(path.resolve('plugins'), path.join(root, 'plugins'), 'dir');
const manifestPath = path.join(android, 'app/src/main/AndroidManifest.xml');
fs.writeFileSync(manifestPath, '<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools"><uses-permission android:name="android.permission.RECORD_AUDIO" tools:node="remove"/><application android:name=".MainApplication"/></manifest>');
for (const mode of ['release', 'debug']) fs.writeFileSync(path.join(android, `app/build/outputs/apk/${mode}/app-${mode}.apk`), 'fixture');
fs.writeFileSync(path.join(root, 'bin/adb'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(path.join(android, 'gradlew'), `#!/usr/bin/env node
const fs=require('node:fs');
const keys=['NODE_ENV','EXPO_NO_DOTENV','EXPO_INCLUDE_DEV_CLIENT','EXPO_PUBLIC_INCLUDE_DEV_CLIENT','EXPO_PUBLIC_PILOT_COMMONS','EXPO_PUBLIC_COMMONS_MAP_PREVIEW','EXPO_PUBLIC_APP_ENV','EXPO_PUBLIC_API_URL','EXPO_PUBLIC_LIVEWIRE_URL'];
fs.appendFileSync(process.env.FIXTURE_LOG,JSON.stringify({args:process.argv.slice(2),env:Object.fromEntries(keys.map(k=>[k,process.env[k]]))})+'\\n');
`, { mode: 0o755 });
function run(debug) {
  const log = path.join(root, debug ? 'debug.jsonl' : 'release.jsonl');
  const result = spawnSync('bash', [path.join(root, 'install.sh'), ...(debug ? ['--debug'] : []), '--device', 'fixture-device'], {
    encoding: 'utf8', env: { ...process.env, ANDROID_HOME: path.join(root, 'sdk'),
      PATH: path.join(root, 'bin') + path.delimiter + process.env.PATH, FIXTURE_LOG: log,
      EXPO_NO_DOTENV: '1', EXPO_INCLUDE_DEV_CLIENT: 'true', EXPO_PUBLIC_INCLUDE_DEV_CLIENT: 'true',
      GOOGLE_MAPS_ANDROID_API_KEY: '', EXPO_PUBLIC_ANDROID_MAPS_CONFIGURED: 'false',
      EXPO_PUBLIC_COMMONS_MAP_PREVIEW: 'true', EXPO_PUBLIC_PILOT_COMMONS: 'true', EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_API_URL: 'http://127.0.0.1:8010', EXPO_PUBLIC_LIVEWIRE_URL: 'http://127.0.0.1:5001' },
  });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse);
}
const release = run(false);
assert(!fs.readFileSync(manifestPath, 'utf8').includes('tools:node="remove"'), 'release repairs the stale microphone removal directive');
assert.deepEqual(release.map(row => row.args), [[':app:createBundleReleaseJsAndAssets', '--rerun-tasks'], ['assembleRelease']]);
for (const { env } of release) {
  assert.equal(env.NODE_ENV, 'production');
  assert.equal(env.EXPO_NO_DOTENV, '1');
  assert.equal(env.EXPO_INCLUDE_DEV_CLIENT, 'false');
  assert.equal(env.EXPO_PUBLIC_INCLUDE_DEV_CLIENT, 'false');
  assert.equal(env.EXPO_PUBLIC_PILOT_COMMONS, 'false');
  assert.equal(env.EXPO_PUBLIC_COMMONS_MAP_PREVIEW, 'false');
  assert.equal(env.EXPO_PUBLIC_APP_ENV, 'production');
  assert.equal(env.EXPO_PUBLIC_API_URL, 'https://api.crossroads.place');
  assert.equal(env.EXPO_PUBLIC_LIVEWIRE_URL, 'https://chat.crossroads.place');
}
const debug = run(true);
assert.deepEqual(debug.map(row => row.args), [['assembleDebug']]);
assert.equal(debug[0].env.EXPO_PUBLIC_PILOT_COMMONS, 'true');
assert.equal(debug[0].env.EXPO_PUBLIC_API_URL, 'http://127.0.0.1:8010');
console.log('PASS: release overrides local/pilot settings and rebuilds bundled JS; debug preserves explicit local settings');
