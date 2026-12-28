// Public browsing only; no login, writes, storage or payment setup.
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const config={apiUrl:'http://127.0.0.1:8010'};
let placements=[],fail=false,calls=[];
const imports={'../../config/env':{config},'./commonsApi':{fetchShopfront:async slug=>{calls.push(slug);if(fail)throw Error('Shop unavailable');return{header:{name:'Public shop'},placements};}}};
const m={exports:{}};
new Function('module','exports','require',ts.transpileModule(fs.readFileSync('src/services/commons/shopper.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(m,m.exports,n=>{assert(n in imports,'Unexpected transport '+n);return imports[n];});
const {fetchPublicPiece,shopperKeys,availabilityLabel}=m.exports;
(async()=>{
 placements=[{id:'active',status:'active',leaf:{id:'piece',body_text:'Public piece',offering:{price:5300,currency:'USD',availability:'available'}}},{id:'scheduled',status:'scheduled',leaf:{id:'private-draft'}}];
 let data=await fetchPublicPiece('demo-shop','piece');assert.equal(data.placement.id,'active');assert.deepEqual(calls,['demo-shop']);
 await assert.rejects(fetchPublicPiece('demo-shop','private-draft'),/no longer on this Shopfront/);
 placements=placements.filter(p=>p.id!=='active');await assert.rejects(fetchPublicPiece('demo-shop','piece'),/no longer on this Shopfront/);
 fail=true;await assert.rejects(fetchPublicPiece('demo-shop','piece'),/Shop unavailable/);
 assert.deepEqual(shopperKeys.piece('demo-shop','piece'),['commons','public-piece','http://127.0.0.1:8010','demo-shop','piece']);
 const old=shopperKeys.piece('demo-shop','piece');config.apiUrl='https://demo-api.example.test';assert.notDeepEqual(old,shopperKeys.piece('demo-shop','piece'));
 for(const [availability,label]of [['available','Available'],['unlimited','Available'],['on_hold','On hold'],['sold','Sold'],['new_server_state','Availability not confirmed']])assert.equal(availabilityLabel({availability}),label);
 assert.equal(availabilityLabel(null),'Not offered for sale');
 console.log('PASS: fresh public-only piece lookup, shop/leaf/environment-scoped cache, withdrawn or non-active piece refusal, honest sale states and read failures');
})().catch(e=>{console.error(e);process.exitCode=1;});
