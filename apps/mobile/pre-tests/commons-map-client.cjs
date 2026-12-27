// Actual public transport and map projection; no credentials, services or DB writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,imports,dev=true){const m={exports:{}};new Function('module','exports','require','__DEV__',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(m,m.exports,n=>{assert(n in imports,n);return imports[n];},dev);return m.exports;}
const checksDone=(async()=>{
 const config={apiUrl:'http://127.0.0.1:8010',commonsMapShopSlug:'demo-vintage',commonsMapGroupSlug:'existing-group',commonsPublicWebBaseUrl:'http://127.0.0.1:3010'};
 const transport=load('src/services/commons/publicApi.ts',{'../../config/env':{config}});
 const original=global.fetch,calls=[];let status=200;
 global.fetch=async(url,options)=>{calls.push({url,options});return{ok:status===200,status,json:async()=>({public:true})};};
 try{
  await transport.publicCommonsGet('/api/commons/shopfronts/demo-vintage',{category:'coats & jackets'});
  assert.equal(calls[0].url,'http://127.0.0.1:8010/api/commons/shopfronts/demo-vintage?category=coats+%26+jackets');
  assert.equal(calls[0].options.credentials,'omit');assert(!('Authorization' in calls[0].options.headers));
  status=404;await assert.rejects(transport.publicCommonsGet('/missing'),/not available/);
 }finally{global.fetch=original;}
 let shopFails=false,groupFails=false,badPoint=false;
 const shop=()=>({header:{slug:'demo-vintage',name:'Demo vintage',tagline:'Vintage finds',banner_url:null},place:{latitude:badPoint?null:45.512,longitude:-122.647,address:'Demo street'},placements:[{leaf:{image_file:'http://127.0.0.1:8010/demo.jpg'}}]});
 const imports={
  '../../config/env':{config},'./media':{mediaUrl:x=>x},
  './commonsApi':{fetchShopfront:async slug=>{assert.equal(slug,'demo-vintage');if(shopFails)throw Error('Shop unavailable');return shop();},makerError:e=>e.message},
  './publicApi':{publicCommonsGet:async path=>{assert.equal(path,'/api/public/groups/existing-group');if(groupFails)throw Error('Group unavailable');return{id:'real-group-id',slug:'existing-group',title:'Existing Portland Group',quick_intro:'Portland community',profile_image_url:null,background_image_url:null};}},
 };
 const map=load('src/services/commons/map.ts',imports),data=await map.fetchCommonsMap();
 assert.equal(data.entries.length,2);assert.deepEqual(data.errors,[]);
 const [s,g]=data.entries;assert.equal(s.kind,'shop');assert.deepEqual(s.point,{latitude:45.512,longitude:-122.647});
 assert.equal(g.title,'Existing Portland Group');assert.equal(g.approximate,true);assert(!('address' in g));assert.deepEqual(g.point,map.ELK_ROCK_ANCHOR);
 assert.equal(g.publicUrl,'http://127.0.0.1:3010/groups/existing-group');
 assert.notDeepEqual(s.point,g.point);
 shopFails=true;assert.equal((await map.fetchCommonsMap()).entries[0].kind,'group');shopFails=false;
 groupFails=true;assert.equal((await map.fetchCommonsMap()).entries[0].kind,'shop');groupFails=false;
 badPoint=true;assert.equal((await map.fetchCommonsMap()).entries.length,1);badPoint=false;
 config.commonsMapGroupSlug='';const missing=await map.fetchCommonsMap();assert.equal(missing.entries.length,1);assert.equal(missing.errors.length,1);
 for(const point of [{latitude:91,longitude:0},{latitude:0,longitude:181},{latitude:NaN,longitude:0},{latitude:null,longitude:0}])assert.equal(map.validPoint(point),false);
 assert.throws(()=>map.groupPublicHome('../private'),/invalid/);
 config.commonsPublicWebBaseUrl='https://www.crossroads.place';assert.equal(map.groupPublicHome('group_slug'),'https://www.crossroads.place/groups/group_slug');
 const release=load('src/services/commons/map.ts',imports,false);config.commonsPublicWebBaseUrl='http://127.0.0.1:3010';assert.throws(()=>release.groupPublicHome('group'),/configured/);
 for(const base of ['https://user:password@example.test','https://example.test/path','javascript:alert(1)','https://example.test?token=bad']){config.commonsPublicWebBaseUrl=base;assert.throws(()=>map.groupPublicHome('group'));}
 console.log('PASS: anonymous public reads, encoded filters, real shop location, approximate Group anchor/home, partial failures, invalid locations and public-link restrictions');
})().catch(e=>{console.error(e);process.exitCode=1;});

if(process.env.MAXR_LOCAL_MAP_CHECK==='1') checksDone.then(async()=>{
 if(process.exitCode)return;
 const config={apiUrl:'http://127.0.0.1:8010',commonsMapShopSlug:'demo-seed-commons-vintage',commonsMapGroupSlug:'eagle-school',commonsPublicWebBaseUrl:'http://127.0.0.1:3010'};
 const media=load('src/services/commons/media.ts',{'../../config/env':{config}});
 const publicApi=load('src/services/commons/publicApi.ts',{'../../config/env':{config}});
 const api=load('src/services/commons/commonsApi.ts',{'./media':media,'./publicApi':publicApi,'@mixtape/api/lib/axiosInstance':{axiosInstance:{}},'@mixtape/api/clients/group/groupApi':{}});
 const map=load('src/services/commons/map.ts',{'../../config/env':{config},'./media':media,'./publicApi':publicApi,'./commonsApi':api});
 const result=await map.fetchCommonsMap();
 assert.deepEqual(result.errors,[]);assert.equal(result.entries.length,2);assert.equal(result.entries[1].title,'Eagle School');
 assert.equal(result.entries[1].approximate,true);assert.equal(result.entries[1].publicUrl,'http://127.0.0.1:3010/groups/eagle-school');
 fs.writeFileSync('/private/tmp/maxr-live-map-preview.json',JSON.stringify(result));
 console.log('PASS: actual local demo Shopfront and Eagle School project into two map destinations (public API reads only)');
}).catch(e=>{console.error(e);process.exitCode=1;});
