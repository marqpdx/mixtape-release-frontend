// Run from frontend root: node pre-tests/privileged-auth-client.cjs
// Inert fetch/socket transports exercise the real shared client; no services or secrets.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(relative, imports) {
  const filename = path.resolve(relative);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, name => {
    assert(name in imports, `Unexpected import ${name}`); return imports[name];
  });
  return module.exports;
}
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise, resolve}; };
(async () => {
  const original = global.fetch;
  const calls = [];
  let access = null;
  let outcome = 'challenge';
  let nextRefresh = null;
  let identity = 'actor';
  let paused = false;
  const completions = [];
  const api = load('packages/api/src/clients/auth/api.ts', {
    '@mixtape/auth/tokenStorage': { getAccessToken: () => access, setAccessToken: token => { access = token; }, clearAccessToken: () => { access = null; }, expireSession: () => { access = null; } },
    '@mixtape/auth/sessionLock': { acquireAuthCookieLock: async () => () => {} },
    '@mixtape/auth/rateLimiter': { checkRateLimit: () => ({isAllowed:true}), recordSuccess: () => {} },
    '@mixtape/api/lib/axiosInstance': { axiosInstance: { defaults: { headers: { common: {} } } } },
    '../../lib/socket': { pauseSocketForIdentityChange: () => { assert(!paused); paused = true; }, resumeSocketAfterIdentityChange: async () => { paused = false; } },
    '@mixtape/auth/wsToken': { clearWsTokenCache: () => {} },
  });
  global.fetch = async (url, options = {}) => {
    const route = new URL(url, 'http://synthetic.test').pathname;
    calls.push({ route, options });
    if (route.endsWith('/csrf/')) return Response.json({csrfToken:'synthetic-csrf'});
    if (route.endsWith('/logout')) return Response.json({success:true});
    if (route.endsWith('/token/refresh')) {
      if (nextRefresh) return nextRefresh.promise;
      return Response.json({success:true, access:`${identity}-refreshed`, access_expires:Date.now()/1000+300});
    }
    if (route.endsWith('/token/verify')) {
      const data = JSON.parse(options.body);
      if (data.code === 'bad') return Response.json({detail:'Invalid verification code.'}, {status:401});
      return Response.json({success:true, access:'verified', access_expires:Date.now()/1000+300, recovery_codes: outcome === 'enroll' ? ['synthetic-recovery'] : undefined});
    }
    if (route.endsWith('/token')) {
      if (outcome === 'challenge') return Response.json({success:false, otp_required:true, challenge:'synthetic-challenge', expires_at:Date.now()/1000+300, methods:['totp','recovery']});
      return Response.json({success:true, access:'member', access_expires:Date.now()/1000+300});
    }
    if (route.endsWith('/assume') || route.endsWith('/assume/exit')) {
      assert(paused, 'old socket disconnected before identity request');
      identity = route.endsWith('/exit') ? 'actor' : 'target';
      return Response.json({success:true, access:identity, access_expires:Date.now()/1000+300});
    }
    if (route.endsWith('/me')) return Response.json({username:access});
    throw new Error(`Unexpected route ${route}`);
  };
  try {
    const credentials = {identifier:'synthetic', password:'synthetic'};
    await assert.rejects(api.login(credentials), api.TwoFactorRequiredError);
    assert.equal(access, null);
    assert.equal(calls.filter(c=>c.route.endsWith('/me')).length, 0);
    const cleanupCount = calls.filter(c=>c.route.endsWith('/logout')).length;
    await assert.rejects(api.completeLoginChallenge('synthetic-challenge','bad'), /Invalid verification code/);
    assert.equal(access, null);
    const completed = await api.completeLoginChallenge('synthetic-challenge','synthetic-code','recovery');
    assert.equal(completed.user.username, 'verified');
    assert.equal(calls.filter(c=>c.route.endsWith('/logout')).length, cleanupCount, 'OTP retry must not repeat cookie cleanup');
    assert.equal(JSON.parse(calls.findLast(c=>c.route.endsWith('/token/verify')).options.body).method, 'recovery');
    outcome = 'enroll';
    assert.deepEqual((await api.completeLoginChallenge('setup','synthetic-code')).recoveryCodes, ['synthetic-recovery']);
    outcome = 'member';
    assert.equal((await api.login(credentials)).username, 'member');
    // A refresh already in flight completes before the switch request writes its cookie.
    nextRefresh = deferred();
    const refreshing = api.refreshAccessToken();
    const switching = api.assumeUser('target');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.filter(c=>c.route.endsWith('/assume')).length, 0);
    nextRefresh.resolve(Response.json({success:true,access:'old-refresh',access_expires:Date.now()/1000+300}));
    await refreshing;
    await switching;
    nextRefresh = null;
    assert.equal(access,'target');
    await api.exitAssumeUser();
    assert.equal(access,'actor');
    // Concurrent identity requests must run serially, including socket resumption.
    await Promise.all([api.assumeUser('target'),api.exitAssumeUser(),api.assumeUser('target'),api.exitAssumeUser()]);
    assert.equal(access,'actor');
    console.log('PASS: challenge boundary, recovery, retry, member compatibility, refresh/switch ordering');
    const pending = deferred();
    const ws = load('packages/auth/src/wsToken.ts', {
      '@mixtape/api/lib/axiosInstance': { axiosInstance: {post:()=>pending.promise} },
    });
    const old = ws.getLivewireAccessToken();
    ws.clearWsTokenCache();
    pending.resolve({data:{token:'old-identity',exp:Date.now()/1000+300}});
    assert.equal(await old,null,'in-flight websocket token must be discarded after identity changes');
    console.log('PASS: stale websocket-token generation discarded');
    const pendingSocketToken = deferred();
    let connections = 0;
    const realtime = load('packages/api/src/lib/socket.ts', {
      '@mixtape/auth/wsToken': { getLivewireAccessToken: () => pendingSocketToken.promise },
      'socket.io-client': { io: () => { connections += 1; throw new Error('Old identity connected'); } },
    });
    const connecting = realtime.initializeSocket();
    realtime.pauseSocketForIdentityChange();
    await realtime.resumeSocketAfterIdentityChange();
    pendingSocketToken.resolve('old-identity');
    assert.equal(await connecting, null);
    assert.equal(connections, 0);
    console.log('PASS: stale in-flight socket connection discarded');
  } finally { global.fetch = original; }
})().catch(error=>{console.error(error); process.exitCode=1;});
