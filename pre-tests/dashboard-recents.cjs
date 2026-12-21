// Run from frontend root: node pre-tests/dashboard-recents.cjs
// Existing TypeScript, Playwright and installed Chromium required. No services/env/secrets.
// All requests are intercepted. Real tracker, hooks and GroupsTable; inert UI/API adapters.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.join(process.cwd(),'package.json'));
const ts=req('typescript'),{chromium,expect}=req('@playwright/test'),sources={};
for(const [key,pkg,file] of [
 ['react','react','react.development.js'],['react/jsx-runtime','react','react-jsx-runtime.development.js'],
 ['react-dom','react-dom','react-dom.development.js'],['react-dom/client','react-dom','react-dom-client.development.js'],
 ['scheduler','scheduler','scheduler.development.js'],
])sources[key]=fs.readFileSync(path.join(path.dirname(req.resolve(pkg+'/package.json')),'cjs',file),'utf8');
for(const [key,file] of Object.entries({
 '@mixtape/core/lib/groupVisitTracker':'packages/core/src/lib/groupVisitTracker.ts',
 '@/hooks/useGroupVisitTimes':'apps/mixtape/src/hooks/useGroupVisitTimes.ts',
 GroupsTable:'apps/mixtape/src/components/groups/GroupsTable.tsx',
}))sources[key]=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const bootstrap=`
const sources=${JSON.stringify(sources)},modules={};
function require(name){if(modules[name])return modules[name].exports;if(!sources[name])throw Error('Unexpected '+name);const m={exports:{}};modules[name]=m;new Function('module','exports','require','process',sources[name])(m,m.exports,require,{env:{NODE_ENV:'development'}});return m.exports;}
const React=require('react'),el=React.createElement,{createRoot}=require('react-dom/client');
window.account='alice'; window.tracker=require('@mixtape/core/lib/groupVisitTracker');
modules['@/lib/auth/AuthContext']={exports:{useAuth:()=>({user:window.account?{id:window.account}:null})}};
const primitive=tag=>props=>el(tag,{onClick:props.onClick,className:props.className},props.children);
const box=primitive('div'),button=primitive('button');
modules['@chakra-ui/react']={exports:{Text:box,HStack:box,Box:box,Avatar:{Root:box,Image:box,Fallback:box},Button:button,VStack:box,IconButton:button,Menu:{Root:box,Trigger:box,Positioner:box,Content:box,Item:button},Portal:box,AvatarGroup:box,CollapsibleRoot:box,CollapsibleTrigger:button,CollapsibleContent:box}};
modules['next/navigation']={exports:{useRouter:()=>({push(){}})}};
modules['@components/icons/IconMap']={exports:{Icons:{}}};
modules['@mixtape/core/types/emblemTypes']={exports:{getBestEmblemUrl:()=>null}};
modules['@mixtape/api/hooks/activity/useActivity']={exports:{useGroupPulse:()=>({pulseData:{}})}};
modules['react-icons/lu']={exports:{LuLayoutList:()=>null,LuFolderTree:()=>null,LuChevronDown:()=>null,LuChevronUp:()=>null}};
modules['@tabler/icons-react']={exports:{IconChevronDown:()=>null}};
modules['@components/common/UniversalDataTable']={exports:{default:props=>{window.preserveOrder=props.preserveOrder;return el('ol',null,props.data.map(g=>el('li',{key:g.slug},g.title)));}}};
window.groups=[{id:'c',slug:'c',title:'Cedar',created_at:'2026-12-20',updated_at:'2099-01-01'},{id:'a',slug:'a',title:'Aspen',created_at:'2026-01-01',updated_at:'2099-01-01'},{id:'b',slug:'b',title:'Birch',created_at:'2026-02-01',updated_at:'2020-01-01'}];
window.record=(slug,account,time)=>{const now=Date.now;Date.now=()=>time;try{window.tracker.recordGroupVisit(slug,account);}finally{Date.now=now;}};
const mounted=createRoot(document.getElementById('root'));
function Recorder({slug}){require('@/hooks/useGroupVisitTimes').useRecordGroupVisit(slug);return el('p',null,'Recording');}
window.renderTable=()=>mounted.render(el(require('GroupsTable').default,{key:window.account,groups:window.groups,recentFirst:true}));
window.renderRecorder=slug=>mounted.render(el(Recorder,{slug}));
`;
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext();
  await context.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  const page=await context.newPage(),other=await context.newPage(),errors=[];
  for(const tab of [page,other]){tab.on('pageerror',e=>errors.push(e.message));await tab.goto('https://recents.test');await tab.addScriptTag({content:bootstrap});}
  await page.evaluate(()=>{
   window.record('a','alice',Date.now()-86400000*2);window.record('b','alice',Date.now()-86400000);
   localStorage.setItem('mx:group-visits',JSON.stringify({c:Date.now()}));
   localStorage.setItem('groups_sort_key','created');
   const input=window.groups.map(g=>g.slug).join();
   window.sorted=window.tracker.sortGroupsByRecentVisit(window.groups,window.tracker.getGroupVisitTimes('alice')).map(g=>g.slug);
   if(input!==window.groups.map(g=>g.slug).join())throw Error('mutated API data');
   window.renderTable();
  });
  assert.deepEqual(await page.evaluate(()=>window.sorted),['b','a','c']);
  const rows=page.locator('li');
  await expect(rows).toHaveText(['Birch','Aspen','Cedar']);
  assert.equal(await page.evaluate(()=>window.preserveOrder),true);
  await page.getByRole('button',{name:'Alphabetical',exact:true}).click();
  await expect(rows).toHaveText(['Aspen','Birch','Cedar']);
  await page.getByRole('button',{name:'Create Date',exact:true}).click();
  await expect(rows).toHaveText(['Cedar','Birch','Aspen']);
  await page.getByRole('button',{name:'Recently Used',exact:true}).click();
  console.log('PASS: recent-first ignores group updated_at and old global sort, preserves API data/order and explicit sort choices');
  await other.evaluate(()=>window.record('c','alice',Date.now()));
  await expect(rows).toHaveText(['Cedar','Birch','Aspen']);
  await page.evaluate(()=>window.record('a','alice',Date.now()));
  await expect(rows).toHaveText(['Aspen','Cedar','Birch']);
  console.log('PASS: history updates the mounted list in the same tab and across tabs');
  await page.evaluate(()=>{window.account='bob';window.renderTable();});
  await expect(rows).toHaveText(['Aspen','Birch','Cedar']);
  await page.evaluate(()=>window.record('b','bob',Date.now()));
  await expect(rows).toHaveText(['Birch','Aspen','Cedar']);
  await page.evaluate(()=>{window.account=null;window.renderTable();});
  await expect(rows).toHaveText(['Aspen','Birch','Cedar']);
  console.log('PASS: accounts and signed-out views cannot inherit another account or legacy shared history');
  await page.evaluate(()=>{window.account='writer';window.renderRecorder('draft-room');});
  await expect(page.getByText('Recording')).toBeVisible();
  const before=await page.evaluate(()=>window.tracker.getGroupVisitTimes('writer')['draft-room']);
  await page.waitForTimeout(1100);
  await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'a'})));
  const after=await page.evaluate(()=>window.tracker.getGroupVisitTimes('writer')['draft-room']);
  assert(after>before,'working in a long-open tab must refresh recency');
  await page.waitForTimeout(1100);
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('pointerdown'));});
  assert.equal(await page.evaluate(()=>window.tracker.getGroupVisitTimes('writer')['draft-room']),after);
  console.log('PASS: foreground interactions refresh long-open groups; background tabs stay idle');
  await page.evaluate(()=>{
   localStorage.setItem('mx:group-visits:v2:corrupt:future',String(Date.now()+999999));
   localStorage.setItem('mx:group-visits:v2:corrupt:invalid','NaN');
   localStorage.setItem('mx:group-visits:v2:corrupt:%ZZ','1');
   if(Object.keys(window.tracker.getGroupVisitTimes('corrupt')).length)throw Error('invalid history accepted');
   const original=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error('blocked');};
   window.tracker.recordGroupVisit('blocked','writer');Storage.prototype.setItem=original;
  });
  assert.deepEqual(errors,[]);
  console.log('PASS: malformed/future history and unavailable storage are safe');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
