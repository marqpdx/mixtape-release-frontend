const { AndroidConfig, withAndroidManifest } = require('@expo/config-plugins');
const META_NAME = 'com.google.android.geo.API_KEY';
function configureAndroidMap(manifest, key) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const metadata = application['meta-data'] ?? (application['meta-data'] = []);
  let entry = metadata.find(row => row.$?.['android:name'] === META_NAME);
  if (key) {
    if (!entry) { entry = { $: { 'android:name': META_NAME } }; metadata.push(entry); }
    entry.$['android:value'] = key;
    delete entry.$['android:resource'];
  }
  return Boolean(entry?.$?.['android:value'] || entry?.$?.['android:resource']);
}
module.exports = config => withAndroidManifest(config, mod => {
  configureAndroidMap(mod.modResults, process.env.GOOGLE_MAPS_ANDROID_API_KEY);
  return mod;
});
module.exports.configureAndroidMap = configureAndroidMap;
if (require.main === module) {
  (async () => {
    const filename = process.argv[2];
    if (!filename) throw new Error('Expected AndroidManifest.xml path');
    const manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(filename);
    const configured = configureAndroidMap(manifest, process.env.GOOGLE_MAPS_ANDROID_API_KEY);
    const enabled = process.env.EXPO_PUBLIC_PILOT_COMMONS === 'true' && process.env.EXPO_PUBLIC_COMMONS_MAP_PREVIEW === 'true'
      && process.env.EXPO_PUBLIC_ANDROID_MAPS_CONFIGURED === 'true';
    if (enabled && !configured) throw new Error('The Android map key is absent. Configure it before enabling the Android map.');
    if (process.env.GOOGLE_MAPS_ANDROID_API_KEY) await AndroidConfig.Manifest.writeAndroidManifestAsync(filename, manifest);
    console.log(`Android map key: ${configured ? 'present' : 'absent'}.`);
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}
