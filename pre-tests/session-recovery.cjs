// Run from frontend root: node pre-tests/session-recovery.cjs
// Requires existing TypeScript, Playwright and installed Chromium. No services/env/secrets.
// Real tabs, cookies, clients, React provider/layout/table; all HTTP is intercepted.
// UI primitives/realtime are inert: this verifies state flows, not visual styling.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const root = process.cwd();
const localRequire = createRequire(path.join(root, 'package.json'));
const ts = localRequire('typescript');
const { chromium, expect } = localRequire('@playwright/test');
const sources = {};
for (const [name, file] of Object.entries({
  '@/lib/auth/AuthContext': 'apps/mixtape/src/lib/auth/AuthContext.tsx',
  'AuthenticatedLayout': 'apps/mixtape/src/app/(authenticated)/layout.tsx',
  'UniversalDataTable': 'apps/mixtape/src/components/common/UniversalDataTable.tsx',
  '@mixtape/auth/tokenStorage': 'packages/auth/src/tokenStorage.ts',
  '@mixtape/auth/sessionLock': 'packages/auth/src/sessionLock.ts',
  '@mixtape/auth/rateLimiter': 'packages/auth/src/rateLimiter.ts',
  '@mixtape/api/clients/auth/api': 'packages/api/src/clients/auth/api.ts',
  '@mixtape/api/lib/axiosInstance': 'packages/api/src/lib/axiosInstance.ts',
})) {
  if (!fs.existsSync(file)) continue;
  sources[name] = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
}
for (const [name, pkg, filename] of [
 ['react','react','react.development.js'],
 ['react/jsx-runtime','react','react-jsx-runtime.development.js'],
 ['react-dom','react-dom','react-dom.development.js'],
 ['react-dom/client','react-dom','react-dom-client.development.js'],
 ['scheduler','scheduler','scheduler.development.js'],
]) sources[name] = fs.readFileSync(path.join(path.dirname(localRequire.resolve(pkg+'/package.json')),'cjs',filename),'utf8');
sources.axios = fs.readFileSync(path.join(path.dirname(localRequire.resolve('axios/package.json')), 'dist/axios.js'), 'utf8');
const bootstrap = `
const sources = ${JSON.stringify(sources)}, modules = {};
modules['../../lib/socket'] = {exports:{pauseSocketForIdentityChange(){},async resumeSocketAfterIdentityChange(){}}};
modules['@mixtape/auth/wsToken'] = {exports:{clearWsTokenCache(){}}};
function require(name) {
 if (name === '../clients/auth/api') name = '@mixtape/api/clients/auth/api';
 if (modules[name]) return modules[name].exports;
 if (!sources[name]) throw new Error('Unexpected module ' + name);
 const module = {exports:{}}; modules[name] = module;
 new Function('module','exports','require','process',sources[name])(module,module.exports,require,{env:{NEXT_PUBLIC_ROOT_API_URL:'https://auth.test',NODE_ENV:'development'}});
 return module.exports;
}
window.tokens = require('@mixtape/auth/tokenStorage');
window.api = require('@mixtape/api/clients/auth/api');
window.http = require('@mixtape/api/lib/axiosInstance').axiosInstance;
`;
const uiBootstrap = `
const React = require('react'), el = React.createElement;
const {createRoot} = require('react-dom/client');
window.navigation = []; window.queryClears = 0; window.editorMounts = 0;
const router = {push:path=>window.navigation.push(path),replace:path=>window.navigation.push(path)};
const search = new URLSearchParams();
modules['next/navigation'] = {exports:{useRouter:()=>router,usePathname:()=>'/groups/test',useSearchParams:()=>search}};
const queryClient = {clear:()=>{window.queryClears++;},async cancelQueries(){}};
modules['@tanstack/react-query'] = {exports:{useQueryClient:()=>queryClient}};
modules['@mixtape/auth/usePermissions'] = {exports:{usePermissions:()=>({isAdmin:false})}};
modules['@components/ui/color-mode'] = {exports:{useColorModeValue:value=>value}};
const primitive = tag => props => {
 const out={}; for(const key of ['className','role','onClick','onChange','value','aria-label'])if(props[key]!==undefined)out[key]=props[key];
 return el(tag,out,props.children);
};
modules['@chakra-ui/react'] = {exports:{Box:primitive('div'),Text:primitive('p'),Button:primitive('button'),HStack:primitive('div'),VStack:primitive('div'),Heading:primitive('h2'),Spinner:()=>null}};
modules['@tabler/icons-react'] = {exports:{IconEdit:()=>null,IconEye:()=>null,IconPlus:()=>null}};
modules['@tanstack/react-table'] = {exports:{createColumnHelper:()=>({display:x=>x}),useReactTable:()=>({}),getCoreRowModel:()=>null,getSortedRowModel:()=>null}};
for(const name of ['@components/layout/Footer','@components/layout/UnifiedNavbar'])modules[name]={exports:{default:()=>null}};
for(const [name,member] of [
 ['@/components/help/HelpProvider','HelpProvider'],
 ['@/contexts/ChatUnreadContext','ChatUnreadProvider'],
 ['@/components/MediaCapture/MediaCaptureContext','MediaCaptureProvider'],
])modules[name]={exports:{[member]:props=>props.children}};
for(const [name,member] of [
 ['@/components/help/HelpDrawer','HelpDrawer'],
 ['@/components/chat/ChatRealtimeWire','ChatRealtimeWire'],
 ['@/components/activity/ActivityRealtimeWire','ActivityRealtimeWire'],
 ['@/components/MediaCapture/RecordingFloatingControl','RecordingFloatingControl'],
])modules[name]={exports:{[member]:()=>null}};
modules['@mixtape/api/lib/socket']={exports:{async initializeSocket(){return {connected:true,id:'synthetic'};}}};
function Editor(){React.useEffect(()=>{window.editorMounts++;},[]);return el('textarea',{'aria-label':'Unsaved draft',defaultValue:'Keep this writing'});}
function Probe(){const state=require('@/lib/auth/AuthContext').useAuth();window.authState=state;return el('output',{'aria-label':'Identity'},state.user?.username||state.authError||'signed out');}
window.mountAuth=()=>{
 const Provider=require('@/lib/auth/AuthContext').AuthProvider;
 const Layout=require('AuthenticatedLayout').default;
 createRoot(document.getElementById('root')).render(el(Provider,null,el(Probe),el(Layout,null,el(Editor))));
};
window.mountTable=state=>{
 const Table=require('UniversalDataTable').default;
 window.tableRoot ||= createRoot(document.getElementById('root'));
 window.tableRoot.render(el(Table,{data:[],title:'Drafts',emptyStateMessage:'No drafts found',emptyStateSubtitle:'Create a draft',isLoading:state==='loading',error:state==='error'?'Please retry':null}));
};
`;
(async () => {
 const browser = await chromium.launch({headless:true});
 try {
  const context = await browser.newContext();
  let current = 'refresh-0', rotations = 0, rejected = 0, logouts = 0;
  let mode = 'ok';
  const resourceHeaders = [];
  await context.route('**/*', async route => {
   const request = route.request(), url = new URL(request.url());
   if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:'<div id="root"></div>'});
   if (url.pathname.endsWith('/csrf/')) return route.fulfill({json:{csrfToken:'synthetic'}});
   if (url.pathname.endsWith('/token/refresh')) {
    const presented = request.headers().cookie?.match(/refresh_token=([^;]+)/)?.[1];
    await new Promise(resolve => setTimeout(resolve, 30));
    if (mode === 'offline') return route.abort('internetdisconnected');
    if (mode === 'unavailable') return route.fulfill({status:503,json:{detail:'Unavailable'}});
    if (mode === 'revoked' || presented !== current) {
     rejected += 1;
     return route.fulfill({status:401,json:{success:false,code:'invalid_refresh_token'}});
    }
    current = 'refresh-' + (++rotations);
    return route.fulfill({headers:{'Set-Cookie': 'refresh_token='+current+'; Path=/; HttpOnly; Secure; SameSite=Lax'},json:{success:true,access:'access-'+rotations,access_expires:Date.now()/1000+300}});
   }
   if (url.pathname.endsWith('/logout')) {
    logouts += 1;
    return route.fulfill({headers:{'Set-Cookie':'refresh_token=; Max-Age=0; Path=/; HttpOnly; Secure'},json:{success:true}});
   }
   if (url.pathname.endsWith('/me')) return route.fulfill({json:{id:'member',username:'member',email:'synthetic@example.test'}});
   if (url.pathname.endsWith('/forbidden')) return route.fulfill({status:403,json:{detail:'Permission denied'}});
   if (url.pathname.endsWith('/delayed') && request.headers().authorization === 'Bearer access-before-refresh') {
    await new Promise(resolve=>setTimeout(resolve,100));
    return route.fulfill({status:401,json:{detail:'Old access token'}});
   }
   resourceHeaders.push(request.headers().authorization || null);
   if (!request.headers().authorization) return route.fulfill({status:401,json:{detail:'Authentication required'}});
   return route.fulfill({json:[{id:'draft-1'}]});
  });
  await context.addCookies([{name:'refresh_token',value:current,domain:'auth.test',path:'/',httpOnly:true,secure:true}]);
  const tabs = await Promise.all([context.newPage(),context.newPage()]);
  for (const tab of tabs) {
   await tab.goto('https://auth.test/');
   await tab.addScriptTag({content:bootstrap});
   await tab.evaluate(() => window.tokens.setAccessToken('overnight-expired',Date.now()-1000));
  }
  const results = await Promise.all(tabs.map(tab => tab.evaluate(() => window.api.refreshAccessToken())));
  assert(results.every(Boolean), 'both tabs must recover using the shared rotating cookie; got '+JSON.stringify(results));
  assert.equal(rejected,0,'cross-tab refresh must not replay a blacklisted cookie');
  assert.equal(logouts,0,'session recovery must not log out the other tab');
  assert((await context.cookies()).some(cookie=>cookie.name==='refresh_token'&&cookie.value===current));
  console.log('PASS: two browser tabs serialize refresh rotation without losing the shared cookie');
  await tabs[0].evaluate(() => window.tokens.setAccessToken('expired',Date.now()-1000));
  const drafts = await tabs[0].evaluate(async () => (await window.http.get('/api/writing/drafts')).data);
  assert.equal(drafts[0].id,'draft-1');
  assert(resourceHeaders.every(Boolean),'recover before sending an anonymous protected request');
  console.log('PASS: expired access recovers before a protected drafts request');
  const beforeSingleFlight = rotations;
  await tabs[0].evaluate(()=>Promise.all(Array.from({length:10},()=>window.api.refreshAccessToken())));
  assert.equal(rotations,beforeSingleFlight+1,'same-tab refreshes must share a single request');
  const beforeLate401 = rotations;
  await tabs[0].evaluate(async()=>{
   window.tokens.setAccessToken('access-before-refresh',Date.now()+300000);
   await Promise.all([window.http.get('/api/writing/delayed'),window.api.refreshAccessToken()]);
  });
  assert.equal(rotations,beforeLate401+1,'a late 401 must reuse an already recovered token');
  const beforeForbidden = rotations;
  await tabs[0].evaluate(()=>window.http.get('/api/writing/forbidden').catch(()=>{}));
  assert.equal(rotations,beforeForbidden,'an ordinary permission denial must not refresh or end the session');
  console.log('PASS: same-tab single flight, delayed 401 reuse and ordinary permission denials');

  for (const failure of ['offline','unavailable']) {
   mode = failure;
   await tabs[0].evaluate(() => window.tokens.setAccessToken('expired',Date.now()-1000));
   const result = await tabs[0].evaluate(async () => {
    let expired = false;
    const stop = window.tokens.onSessionExpired(() => { expired = true; });
    try { await window.http.get('/api/writing/drafts'); return {resolved:true}; }
    catch { return {expired, established:window.tokens.hasAuthenticatedSession()}; }
    finally { stop(); }
   });
   assert.deepEqual(result,{expired:false,established:true});
   assert.equal(logouts,0,'transient failure must preserve the durable session');
  }
  mode = 'ok';
  assert.equal(await tabs[0].evaluate(async () => (await window.http.get('/api/writing/drafts')).data[0].id),'draft-1');
  console.log('PASS: offline and 503 failures preserve the session and allow recovery');
  mode = 'revoked';
  const ended = await tabs[0].evaluate(async () => {
   let expired = false;
   window.tokens.onSessionExpired(() => {expired=true;});
   window.tokens.setAccessToken('expired',Date.now()-1000);
   await window.api.refreshAccessToken();
   return {expired,established:window.tokens.hasAuthenticatedSession(),access:window.tokens.getAccessToken()};
  });
  assert.deepEqual(ended,{expired:true,established:false,access:null});
  console.log('PASS: confirmed rejection reports session expiry to the UI');
  mode = 'ok';
  await context.addCookies([{name:'refresh_token',value:current,domain:'auth.test',path:'/',httpOnly:true,secure:true}]);
  const ui = await context.newPage(), errors=[];
  ui.on('pageerror',error=>errors.push(error.message));
  await ui.goto('https://auth.test/');
  await ui.addScriptTag({content:bootstrap+uiBootstrap});
  await ui.evaluate(()=>window.mountAuth());
  await expect(ui.getByLabel('Unsaved draft')).toBeVisible();
  await ui.getByLabel('Unsaved draft').fill('Still writing after sleep');
  await ui.evaluate(()=>{window.tokens.setAccessToken('expired',Date.now()-1000);window.dispatchEvent(new Event('focus'));});
  await expect.poll(()=>ui.evaluate(()=>window.tokens.getAccessToken())).toBeTruthy();
  await expect(ui.getByLabel('Unsaved draft')).toHaveValue('Still writing after sleep');
  assert.equal(await ui.evaluate(()=>window.editorMounts),1,'background recovery must not unmount the editor');
  mode = 'offline';
  await ui.evaluate(()=>{window.tokens.setAccessToken('expired',Date.now()-1000);window.dispatchEvent(new Event('focus'));});
  await expect.poll(()=>ui.evaluate(()=>window.authState.authError)).toBeTruthy();
  await expect(ui.getByLabel('Unsaved draft')).toHaveValue('Still writing after sleep');
  assert.equal(await ui.evaluate(()=>window.navigation.length),0,'offline must not redirect to login');
  mode = 'ok';
  await ui.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect.poll(()=>ui.evaluate(()=>window.authState.authError)).toBeNull();
  assert.equal(await ui.evaluate(()=>window.editorMounts),1);
  console.log('PASS: focus/online recovery preserves the mounted editor and unsaved writing');
  mode = 'revoked';
  await ui.evaluate(async()=>{window.tokens.setAccessToken('expired',Date.now()-1000);await window.http.get('/api/writing/drafts').catch(()=>{});});
  await expect.poll(()=>ui.evaluate(()=>window.navigation.at(-1))).toBe('/login?redirect=%2Fgroups%2Ftest');
  await expect(ui.getByLabel('Unsaved draft')).toHaveCount(0);
  assert(await ui.evaluate(()=>window.queryClears>0),'private query data must be cleared when the session ends');
  console.log('PASS: expired session redirects through the real layout without reloading');
  mode = 'offline';
  const retry = await context.newPage();
  retry.on('pageerror',error=>errors.push(error.message));
  await retry.goto('https://auth.test/');
  await retry.addScriptTag({content:bootstrap+uiBootstrap});
  await retry.evaluate(()=>window.mountAuth());
  await expect(retry.getByRole('button',{name:'Try again'})).toBeVisible();
  assert.equal(await retry.evaluate(()=>window.navigation.length),0);
  mode = 'ok';
  await context.addCookies([{name:'refresh_token',value:current,domain:'auth.test',path:'/',httpOnly:true,secure:true}]);
  await retry.getByRole('button',{name:'Try again'}).click();
  await expect(retry.getByLabel('Unsaved draft')).toBeVisible();
  console.log('PASS: a transient startup failure offers retry instead of logging out');
  const table = await context.newPage();
  table.on('pageerror',error=>errors.push(error.message));
  await table.goto('https://auth.test/');
  await table.addScriptTag({content:bootstrap+uiBootstrap});
  await table.evaluate(()=>window.mountTable('loading'));
  await expect(table.getByRole('status')).toContainText('Loading...');
  await expect(table.getByText('No drafts found')).toHaveCount(0);
  await table.evaluate(()=>window.mountTable('error'));
  await expect(table.getByRole('alert')).toContainText('Please retry');
  await expect(table.getByText('No drafts found')).toHaveCount(0);
  await table.evaluate(()=>window.mountTable('empty'));
  await expect(table.getByText('No drafts found')).toBeVisible();
  assert.deepEqual(errors,[],'React flows must not produce browser errors');
  console.log('PASS: the real table renders distinct loading, failure and empty states');

 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
