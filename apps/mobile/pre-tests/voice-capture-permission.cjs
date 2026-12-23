const assert = require('node:assert/strict');
const { ensureVoiceCapturePermission } = require('../plugins/withVoiceCapturePermission');
const mic = 'android.permission.RECORD_AUDIO';
for (const permissions of [[], [{ $: { 'android:name': mic, 'tools:node': 'remove' } }], [{ $: { 'android:name': mic } }]]) {
  const manifest = { manifest: { 'uses-permission': [
    { $: { 'android:name': 'android.permission.INTERNET' } }, ...permissions,
  ] } };
  ensureVoiceCapturePermission(manifest);
  const once = JSON.stringify(manifest);
  ensureVoiceCapturePermission(manifest);
  assert.equal(JSON.stringify(manifest), once);
  const entries = manifest.manifest['uses-permission'];
  assert.equal(entries.filter(row => row.$['android:name'] === mic).length, 1);
  assert(!entries.find(row => row.$['android:name'] === mic).$['tools:node']);
  assert(entries.some(row => row.$['android:name'] === 'android.permission.INTERNET'));
}
const previous = process.env.EXPO_PUBLIC_PILOT_COMMONS;
try {
  process.env.EXPO_PUBLIC_PILOT_COMMONS = 'true';
  const config = require('../app.config.js').expo;
  const picker = config.plugins.find(row => Array.isArray(row) && row[0] === 'expo-image-picker');
  assert(picker[1].microphonePermission !== false);
  assert(config.plugins.includes('./plugins/withVoiceCapturePermission'));
} finally {
  if (previous === undefined) delete process.env.EXPO_PUBLIC_PILOT_COMMONS;
  else process.env.EXPO_PUBLIC_PILOT_COMMONS = previous;
}
console.log('PASS: voice permission survives picker config and stale manifests, is idempotent, and preserves other permissions');
