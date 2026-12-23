// Run from apps/mobile. Uses real Expo config, without reading any .env values.
const assert = require('node:assert/strict');
const path = require('node:path');
const file = require.resolve('../metro.config.js');
const previous = process.env.EXPO_NO_DOTENV;
function blocked(config, filename) {
  const rules = config.resolver.blockList;
  return (Array.isArray(rules) ? rules : rules ? [rules] : []).some(rule => rule.test(filename));
}
try {
  delete process.env.EXPO_NO_DOTENV;
  delete require.cache[file];
  const normal = require(file);
  process.env.EXPO_NO_DOTENV = '1';
  delete require.cache[file];
  const shellOnly = require(file);
  for (const suffix of ['', '.local', '.development', '.development.local', '.production', '.production.local']) {
    for (const root of [path.resolve('.'), 'C:\\workspace\\mobile']) {
      const filename = root + (root.startsWith('C:') ? '\\' : '/') + '.env' + suffix;
      assert.equal(blocked(normal, filename), false, 'normal launches retain dotenv support');
      assert.equal(blocked(shellOnly, filename), true, 'shell-only launches exclude dotenv modules');
    }
  }
  assert.equal(blocked(shellOnly, path.resolve('src/config/env.ts')), false);
  assert.equal(blocked(shellOnly, path.resolve('src/components/Environment.tsx')), false);
  for (const rule of Array.isArray(normal.resolver.blockList) ? normal.resolver.blockList : [normal.resolver.blockList]) {
    if (rule) assert(shellOnly.resolver.blockList.includes(rule) || shellOnly.resolver.blockList.some(r => r.toString() === rule.toString()));
  }
  console.log('PASS: explicit shell-only Metro launches exclude dotenv modules; normal resolution and existing exclusions preserved');
} finally {
  if (previous === undefined) delete process.env.EXPO_NO_DOTENV;
  else process.env.EXPO_NO_DOTENV = previous;
  delete require.cache[file];
}
