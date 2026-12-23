const { AndroidConfig, withAndroidManifest } = require('@expo/config-plugins');

const RECORD_AUDIO = 'android.permission.RECORD_AUDIO';
function ensureVoiceCapturePermission(androidManifest) {
  const manifest = androidManifest.manifest;
  const permissions = manifest['uses-permission'] ?? (manifest['uses-permission'] = []);
  const matches = permissions.filter(permission => permission.$?.['android:name'] === RECORD_AUDIO);
  if (!matches.length) permissions.push({ $: { 'android:name': RECORD_AUDIO } });
  // A previous picker configuration marked this app-wide permission for removal.
  for (const permission of matches) {
    if (permission.$['tools:node'] === 'remove') delete permission.$['tools:node'];
  }
  return androidManifest;
}

module.exports = config => withAndroidManifest(config, config => {
  config.modResults = ensureVoiceCapturePermission(config.modResults);
  return config;
});
module.exports.ensureVoiceCapturePermission = ensureVoiceCapturePermission;

// The install script also repairs existing generated projects without a clean
// prebuild, preserving native customizations and signing configuration.
if (require.main === module) {
  (async () => {
    const filename = process.argv[2];
    if (!filename) throw new Error('Expected AndroidManifest.xml path');
    const manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(filename);
    ensureVoiceCapturePermission(manifest);
    await AndroidConfig.Manifest.writeAndroidManifestAsync(filename, manifest);
    console.log('Android voice capture: RECORD_AUDIO declared.');
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}
