// Inert transports; exercises actual API/media/scheduling modules without credentials.
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,imports){const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(m,m.exports,name=>{assert(name in imports,name);return imports[name];});return m.exports;}
(async()=>{
 // Verify the installed query library's cache lifecycle used by the editor guard.
 const {QueryClient,QueryObserver}=require('@tanstack/react-query');
 const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
 const key=['commons','piece','maker','shop','piece'];client.setQueryData(key,{body_text:'Cached old bowl'});
 let finishRead;const read=new Promise(resolve=>finishRead=resolve);
 const observer=new QueryObserver(client,{queryKey:key,queryFn:()=>read,refetchOnMount:'always'});
 assert.equal(observer.getCurrentResult().data.body_text,'Cached old bowl');
 assert.equal(observer.getCurrentResult().isFetchedAfterMount,false);
 const unsubscribe=observer.subscribe(()=>{});
 finishRead({body_text:'Latest saved bowl'});await observer.refetch({cancelRefetch:false});
 assert.equal(observer.getCurrentResult().isFetchedAfterMount,true);
 assert.equal(observer.getCurrentResult().data.body_text,'Latest saved bowl');
 unsubscribe();client.clear();
 console.log('PASS: actual query cache distinguishes cached content from a completed fresh mount read');
 const config={apiUrl:'http://127.0.0.1:8010'};
 const media=load('src/services/commons/media.ts',{'../../config/env':{config}});
 assert.equal(media.mediaUrl('/demo_seed_media/piece.jpg'),'http://127.0.0.1:8010/demo_seed_media/piece.jpg');
 assert.equal(media.mediaUrl('https://cdn.example.test/image.jpg'),'https://cdn.example.test/image.jpg');
 for(const invalid of ['file:///private/image.jpg','javascript:alert(1)','https://user:password@example.test/x'])assert.equal(media.mediaUrl(invalid),null);
 const normalized=media.normalizeLeaf({id:'a',image_file:'/media/full.jpg',images:[{image_file:'file-id',image_url:'/media/full.jpg',thumbnail_url:'/media/thumb.jpg'}]});
 assert.equal(normalized.images[0].thumbnail_url,'http://127.0.0.1:8010/media/thumb.jpg');assert.equal(normalized.images[0].image_file,'file-id');
 config.apiUrl='https://api.crossroads.place';assert.equal(media.mediaUrl('/media/full.jpg'),'https://api.crossroads.place/media/full.jpg');
 config.apiUrl='http://127.0.0.1:8010';
 const time=load('src/services/commons/schedule.ts',{});
 assert.equal(time.localTime(time.localSchedule('2099-01-05 14:30')),'2099-01-05 14:30');
 for(const invalid of ['2099-02-29 14:30','2099-01-05 25:30','2099-13-01 14:30','2020-01-01 14:30','2099-01-05T14:30'])assert.throws(()=>time.localSchedule(invalid));
 console.log('PASS: relative demo/full/thumbnail media URLs resolve against the selected API; valid local times round-trip, invalid/past times refused');
 const requests=[];let pending=[],failThumb=true,storedWhen=null;
 const draft=()=>({id:'a',state:'draft',body_text:'Bowl',image_file:'/media/full.jpg',images:[],placements:pending});
 const axios={
  get:async(url,options)=>{
   requests.push({method:'GET',url,options});
   if(url.includes('/catalog'))return {data:{count:2,next:options?.params?.page===1?'https://foreign.invalid/path?page=2':null,results:options?.params?.page===1?[{...draft(),id:'unrelated'}]:[draft()]}};
   return {data:draft()};
  },
  post:async(url,data)=>{
   requests.push({method:'POST',url,data});
   if(url.endsWith('upload-image')){
    const file=data.parts[0][1];
    if(file.name==='piece-thumbnail.jpg'&&failThumb)throw Error('Upload interrupted');
    return {data:{id:file.name==='piece.jpg'?'full-file':'thumb-file'}};
   }
   if(url.endsWith('/placements/create')){
    pending=[{id:'pending',status:'scheduled',scheduled_for:data.scheduled_for,appeared_at:null}];
    throw Error('Response lost after commit');
   }
   return {data:draft()};
  },
  patch:async(url,data)=>{requests.push({method:'PATCH',url,data});storedWhen=data.scheduled_for;return {data:{...pending[0],scheduled_for:storedWhen}};},
 };
 const api=load('src/services/commons/commonsApi.ts',{'./publicApi':{},'./media':media,'@mixtape/api/lib/axiosInstance':{axiosInstance:axios},'@mixtape/api/clients/group/groupApi':{fetchUserGroups:async()=>[{id:'s',user_roles:['steward'],slug:'shop',title:'Shop'},{id:'no',user_roles:['member']}]}});
 assert.equal((await api.fetchMakerShops()).length,1);
 assert.equal(api.nextCatalogPage('https://foreign.invalid/x?page=2'),2);assert.equal(api.nextCatalogPage('?page=0'),undefined);assert.equal(api.nextCatalogPage(null),undefined);
 const shop={id:'s',slug:'shop slug',title:'Shop'},when='2099-01-05T18:00:00Z';
 await assert.rejects(api.schedulePiece('a',shop,when),/Response lost/);
 assert.equal(requests.filter(r=>r.method==='POST'&&r.url.endsWith('/placements/create')).length,1);
 const confirmed=await api.schedulePiece('a',shop,when);assert.equal(confirmed.id,'pending');
 assert.equal(requests.filter(r=>r.method==='POST'&&r.url.endsWith('/placements/create')).length,1,'lost schedule response reconciles instead of duplicating');
 await api.schedulePiece('a',shop,'2099-01-06T18:00:00Z');assert.equal(storedWhen,'2099-01-06T18:00:00Z');
 assert(requests.filter(r=>r.method==='GET').every(r=>r.url.startsWith('/api/')),'never follows foreign next URLs');
 pending.push({id:'second',status:'scheduled',scheduled_for:when,appeared_at:null});await assert.rejects(api.schedulePiece('a',shop,when),/multiple pending/);
 const receipt={},photo={uri:'file:///cache/full.jpg',thumbnailUri:'file:///cache/thumb.jpg'};
 const original=global.FormData;global.FormData=class{constructor(){this.parts=[];}append(...args){this.parts.push(args);}};
 try{
  await assert.rejects(api.uploadPhoto(photo,receipt),/Upload interrupted/);failThumb=false;
  const result=await api.uploadPhoto(photo,receipt);
  assert.deepEqual(result,{image_file:'full-file',thumbnail_file:'thumb-file'});
  assert.equal(requests.filter(r=>r.method==='POST'&&r.url.endsWith('upload-image')&&r.data.parts[0][1].name==='piece.jpg').length,1);
 }finally{global.FormData=original;}
 console.log('PASS: paginated private catalog, steward access, safe pagination, rescheduling, lost schedule-response reconciliation and interrupted thumbnail-upload retry');
})().catch(error=>{console.error(error);process.exitCode=1;});
