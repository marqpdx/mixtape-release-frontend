// Run from apps/mobile: node pre-tests/commons-maker-client.cjs
// Native transports are inert. No services, credentials, device or network.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
function load(file,imports,development=false){const module={exports:{}};const code=ts.transpileModule(fs.readFileSync(path.resolve(file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;new Function('module','exports','require','__DEV__',code)(module,module.exports,name=>{assert(name in imports,'Unexpected '+name);return imports[name];},development);return module.exports;}
(async()=>{
 const calls=[],deleted=[];let denied=false,cancel=false,broken=false;
 const photos=load('src/services/commons/photos.ts',{
  'expo-image-picker':{requestCameraPermissionsAsync:async()=>({granted:!denied}),launchCameraAsync:async()=>({canceled:cancel,assets:[{uri:'file:///cache/original.heic',width:4000,height:3000}]}),launchImageLibraryAsync:async()=>({canceled:cancel,assets:[{uri:'ph://library-original',width:300,height:500}]})},
  'expo-image-manipulator':{SaveFormat:{JPEG:'jpeg'},manipulateAsync:async(uri,actions,options)=>{calls.push({uri,actions,options});if(broken)throw Error('decode');const edge=actions[0].resize;return {uri:'file:///cache/derivative-'+calls.length+'.jpg',width:edge.width??Math.round(300*edge.height/500),height:edge.height??Math.round(3000*edge.width/4000)};}},
  'expo-file-system/legacy':{cacheDirectory:'file:///cache/',deleteAsync:async uri=>deleted.push(uri)},
 });
 const p=await photos.pickPiecePhoto('camera');
 assert.deepEqual(calls[0].actions,[{resize:{width:2048}}]);assert.deepEqual(calls[1].actions,[{resize:{width:400}}]);assert.equal(calls[0].options.format,'jpeg');
 assert(deleted.includes('file:///cache/original.heic'));assert.equal(p.thumbnailUri,'file:///cache/derivative-2.jpg');
 await photos.discardPhoto(p);assert(deleted.includes(p.uri)&&deleted.includes(p.thumbnailUri));
 await photos.pickPiecePhoto('library');assert.deepEqual(calls[2].actions,[{resize:{height:500}}]);assert.deepEqual(calls[3].actions,[{resize:{height:400}}]);assert(!deleted.includes('ph://library-original'));
 denied=true;await assert.rejects(photos.pickPiecePhoto('camera'),/Camera access/);denied=false;
 cancel=true;assert.equal(await photos.pickPiecePhoto('camera'),null);cancel=false;
 broken=true;await assert.rejects(photos.pickPiecePhoto('camera'),/converted to JPEG/);assert(deleted.includes('file:///cache/original.heic'));
 console.log('PASS: resize/thumbnail/JPEG, no upscaling, permission/cancel/decode handling, originals not uploaded and cache-only cleanup');
 const requests=[];let published=false;
 const leaf={id:'piece-1',body_text:'A piece\nDescription',published_at:null};
 const api=load('src/services/commons/commonsApi.ts',{
  './media':{normalizeLeaf:x=>x,normalizeShopfront:x=>x},
  './publicApi':{publicCommonsGet:async(url,params)=>{requests.push({method:'PUBLIC_GET',url,params});return{header:{name:'Shop'},placements:[]};}},
  '@mixtape/api/lib/axiosInstance':{axiosInstance:{get:async url=>{requests.push({method:'GET',url});return {data:url.includes('/leaves/')?{...leaf,published_at:published?'now':null}:{header:{name:'Shop'},placements:[]}};},post:async(url,data)=>{requests.push({method:'POST',url,data});if(url.endsWith('/publish')){published=true;return{data:{...leaf,published_at:'now'}};}if(url.endsWith('/placements/create'))return{data:[{id:'appearance',status:'active',leaf:{...leaf,published_at:'now'}}]};if(url.endsWith('upload-image'))return{data:{id:'image-1'}};return{data:leaf};}}},
  '@mixtape/api/clients/group/groupApi':{fetchUserGroups:async()=>[{id:'s',title:'Shop',slug:'shop',user_roles:['owner']},{id:'not-admin',user_roles:['member']}]},
 });
 assert.equal((await api.fetchMakerShops()).length,1);
 await api.createPieceDraft('shop-id','A piece\nDescription',[{image_file:'image-1',thumbnail_file:'thumb-1'}]);
 assert.deepEqual(requests[0].data,{sponsor_type:'group',sponsor_id:'shop-id',body_text:'A piece\nDescription',images:[{image_file:'image-1',thumbnail_file:'thumb-1'}],kind:'image',publish:false});
 await api.placePieceNow('piece-1','shop-id');assert(requests.some(r=>r.url==='/api/writing/placements/create'&&r.data.targets[0].id==='shop-id'));
 const count=requests.filter(r=>r.url.endsWith('/publish')).length;await api.placePieceNow('piece-1','shop-id');assert.equal(requests.filter(r=>r.url.endsWith('/publish')).length,count,'retry reads published state and avoids publishing again');
 await api.fetchShopfront('shop slug','furniture');assert.equal(requests.at(-1).url,'/api/commons/shopfronts/shop%20slug');
 const originalForm=global.FormData;global.FormData=class{constructor(){this.parts=[];}append(...args){this.parts.push(args);}};
 try{await api.uploadPhoto({uri:'file:///cache/2048.jpg',thumbnailUri:'file:///cache/400.jpg'});const forms=requests.slice(-2).map(row=>row.data);assert.equal(forms[0].parts.length,1);assert.deepEqual(forms[0].parts[0][1],{uri:'file:///cache/2048.jpg',name:'piece.jpg',type:'image/jpeg'});assert.deepEqual(forms[1].parts[0][1],{uri:'file:///cache/400.jpg',name:'piece-thumbnail.jpg',type:'image/jpeg'});}finally{global.FormData=originalForm;}
 console.log('PASS: authorized shop selection, Group draft payload, correct placement route, retry and preview; only processed JPEG uploaded');
 const nativeCalls=[];const config={commonsShopfrontBaseUrl:'https://shops.example.test/shopfronts'};const Platform={OS:'ios'};
 const sharing=load('src/services/commons/sharePiece.ts',{
  '../../config/env':{config},'react-native':{Platform,Share:{dismissedAction:'dismissed',share:async data=>{nativeCalls.push(data);return{action:'dismissed'};}}},
  'expo-sharing':{isAvailableAsync:async()=>true,shareAsync:async(...args)=>nativeCalls.push(args)},
  'expo-file-system/legacy':{cacheDirectory:'file:///cache/',downloadAsync:async(url,uri)=>({uri,status:200}),deleteAsync:async uri=>nativeCalls.push({removed:uri})},
  '@react-native-clipboard/clipboard':{default:{setString:text=>nativeCalls.push({clipboard:text})}},
 });
 assert.equal(await sharing.sharePlacedPhoto('https://photos.test/2048.jpg','shop'),'dismissed');assert.equal(nativeCalls[0].message,'https://shops.example.test/shopfronts/shop');assert(nativeCalls[0].url.startsWith('file:///cache/'));
 const removedBeforeAndroid=nativeCalls.filter(row=>row.removed).length;
 Platform.OS='android';await sharing.sharePlacedPhoto('https://photos.test/2048.jpg','shop');assert(nativeCalls.some(row=>row.clipboard==='https://shops.example.test/shopfronts/shop'));assert(nativeCalls.some(row=>Array.isArray(row)&&row[1].mimeType==='image/jpeg'));
 assert.equal(nativeCalls.filter(row=>row.removed).length,removedBeforeAndroid,'Android keeps the processed copy until the next foreground share so the recipient can read it');
 await sharing.sharePlacedPhoto('https://photos.test/2048.jpg','shop');
 assert.equal(nativeCalls.filter(row=>row.removed).length,removedBeforeAndroid+1,'the next share discards the preceding processed copy');
 config.commonsShopfrontBaseUrl='';await assert.rejects(sharing.sharePlacedPhoto('unused','shop'),/not configured/);
 config.commonsShopfrontBaseUrl='https://example.test/path?secret=bad';assert.throws(()=>sharing.shopfrontLink('shop'),/plain HTTPS/);
 console.log('PASS: iOS image+message/cancel, Android photo+copied link, missing-link feedback and temporary-file cleanup');
 const linkImports={
  '../../config/env':{config},'react-native':{},'expo-sharing':{},
  'expo-file-system/legacy':{},'@react-native-clipboard/clipboard':{},
 };
 const developmentSharing=load('src/services/commons/sharePiece.ts',linkImports,true);
 for(const prefix of ['http://127.0.0.1:3010/shops','http://localhost:3010/shops','http://192.168.1.20:3010/shops']) {
  config.commonsShopfrontBaseUrl=prefix;
  assert.equal(developmentSharing.shopfrontLink('shop slug'),prefix+'/shop%20slug');
  assert.throws(()=>sharing.shopfrontLink('shop'),/HTTP is allowed only in development/);
 }
 config.commonsShopfrontBaseUrl='https://www.crossroads.place/shops/';
 assert.equal(sharing.shopfrontLink('shop'),'https://www.crossroads.place/shops/shop');
 assert.equal(developmentSharing.shopfrontLink('shop'),'https://www.crossroads.place/shops/shop');
 for(const prefix of ['ftp://127.0.0.1/shops','javascript:alert(1)','http://user:pass@127.0.0.1:3010/shops','http://127.0.0.1:3010/shops?x=1','http://127.0.0.1:3010/shops#fragment']) {
  config.commonsShopfrontBaseUrl=prefix;
  assert.throws(()=>developmentSharing.shopfrontLink('shop'),/plain HTTPS/);
  assert.throws(()=>sharing.shopfrontLink('shop'),/plain HTTPS/);
 }
 console.log('PASS: local HTTP links allowed only in development; release HTTPS, slug encoding and URL restrictions preserved');
 const types=load('src/services/commons/types.ts',{});assert.equal(types.pieceLabel(' First line\nsecond line '),'First line');assert.equal(types.priceLabel({price:1200,currency:'USD'}),'$12.00');assert.equal(types.priceLabel({price:1200,currency:'JPY'}),'¥1,200');
 console.log('PASS: description first-line label and currency minor units');
 const configPath=require.resolve('../app.config.js'),previous=process.env.EXPO_PUBLIC_PILOT_COMMONS;
 try {
  process.env.EXPO_PUBLIC_PILOT_COMMONS='false';delete require.cache[configPath];const off=require(configPath);
  process.env.EXPO_PUBLIC_PILOT_COMMONS='true';delete require.cache[configPath];const on=require(configPath);
  const imagePlugin=row=>Array.isArray(row)&&row[0]==='expo-image-picker';
  assert(!off.expo.plugins.some(imagePlugin));assert(on.expo.plugins.some(imagePlugin));
 } finally {if(previous===undefined)delete process.env.EXPO_PUBLIC_PILOT_COMMONS;else process.env.EXPO_PUBLIC_PILOT_COMMONS=previous;delete require.cache[configPath];}
 console.log('PASS: image permission plugin is gated by the pilot flag');
})().catch(e=>{console.error(e);process.exitCode=1;});
