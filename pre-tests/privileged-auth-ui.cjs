// Run from frontend root: node pre-tests/privileged-auth-ui.cjs
// Real React components in Chromium with inert auth transports and UI primitives.
// RN primitives are adapted to DOM for state-flow checks; this does NOT prove
// native cookie persistence, keyboard/layout behavior or physical-device acceptance.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { chromium, expect } = require('@playwright/test');
const root = process.cwd();
const sources = {};
for (const [key, pkg, filename] of [
  ['react','react','react.development.js'],
  ['react/jsx-runtime','react','react-jsx-runtime.development.js'],
  ['react-dom','react-dom','react-dom.development.js'],
  ['react-dom/client','react-dom','react-dom-client.development.js'],
  ['scheduler','scheduler','scheduler.development.js'],
]) sources[key] = fs.readFileSync(path.join(path.dirname(require.resolve(`${pkg}/package.json`)), 'cjs', filename),'utf8');
for (const [key, relative] of [
  ['WebLogin','apps/mixtape/src/components/auth/LoginPage.tsx'],
  ['NativeLogin','apps/mobile/src/screens/LoginScreen.tsx'],
]) sources[key] = ts.transpileModule(fs.readFileSync(path.join(root,relative),'utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX},
}).outputText;
const bootstrap = `
const sources=${JSON.stringify(sources)}, modules={};
function require(name){
  if(modules[name]) return modules[name].exports;
  if(!sources[name]) throw new Error('Unexpected module '+name);
  const module={exports:{}}; modules[name]=module;
  new Function('module','exports','require','process',sources[name])(module,module.exports,require,{env:{NODE_ENV:'development'}});
  return module.exports;
}
const React=require('react');
const {createRoot}=require('react-dom/client');
const el=React.createElement;
window.calls=[]; window.users=[]; window.nav=[]; window.notices=[]; window.scenario='login';
const user={username:'synthetic',is_superuser:true};
class TwoFactorRequiredError extends Error { constructor(challenge){super('factor');this.challenge=challenge;} }
const challenge=()=>({success:false,otp_required:true,enrollment_required:window.scenario==='enroll',challenge:'synthetic',expires_at:Date.now()/1000+(window.scenario==='expiry'?.4:300),methods:['totp','recovery']});
const login=async()=>{ window.calls.push('password'); if(window.scenario==='member')return user; throw new TwoFactorRequiredError(challenge()); };
const complete=async(raw,code,method)=>{window.calls.push(method||'totp');if(code==='bad')throw new Error('Invalid code');return {user,recoveryCodes:window.scenario==='enroll'?['synthetic-recovery-1','synthetic-recovery-2']:undefined};};
const api={login,TwoFactorRequiredError,completeLoginChallenge:complete,beginTwoFactorEnrollment:async()=>({challenge:'synthetic',manual_key:'SYNTHETIC-ONLY',expires_at:Date.now()/1000+300})};
modules['@mixtape/api/clients/auth/api']={exports:api};
modules['@/lib/auth/AuthContext']={exports:{safeRedirect:(value)=>value,useAuth:()=>({login,verifyLogin:complete})}};
modules['next/navigation']={exports:{useRouter:()=>({push:(value)=>window.nav.push(value)}),useSearchParams:()=>new URLSearchParams('redirect=/requested')}};
modules['@mixtape/core/lib/toaster']={exports:{toaster:{success:()=>{},error:notice=>window.notices.push(notice)}}};
modules['@mixtape/auth/tokenStorage']={exports:{getAccessToken:()=>null,getTokenExpiry:()=>null}};
modules['@mixtape/api/clients/group/groupApi']={exports:{fetchUserGroups:async()=>[]}};
modules['@components/ui/color-mode']={exports:{useColorModeValue:(value)=>{React.useState(value);return value;}}};
modules['@tabler/icons-react']={exports:{IconEye:()=>null,IconEyeOff:()=>null}};
const primitive=(tag)=>(props)=>{
 const out={}; for(const key of ['className','type','name','value','onChange','onClick','placeholder','required','autoComplete','autoFocus','aria-label','data-testid','role','href']) if(props[key]!==undefined)out[key]=props[key];
 if(props.loading||props.disabled)out.disabled=true;
 return el(props.as||tag,out,props.children);
};
const chakra={}; for(const name of ['Box','Center','Container','Stack','InputGroup'])chakra[name]=primitive('div');
Object.assign(chakra,{Button:primitive('button'),IconButton:primitive('button'),Heading:primitive('h1'),Input:primitive('input'),Link:primitive('a'),Text:primitive('p')});
modules['@chakra-ui/react']={exports:chakra};
modules['framer-motion']={exports:{motion:{div:primitive('div')}}};
modules['react-native']={exports:{View:primitive('div'),Text:primitive('p'),TouchableOpacity:props=>el('button',{onClick:props.onPress,disabled:props.disabled,'aria-label':props.accessibilityLabel},props.children),TextInput:React.forwardRef((props,ref)=>el('input',{ref,value:props.value,placeholder:props.placeholder,'aria-label':props.accessibilityLabel,type:props.secureTextEntry?'password':'text',onChange:event=>props.onChangeText(event.target.value),disabled:props.editable===false})),StyleSheet:{create:value=>value},ActivityIndicator:()=>null,KeyboardAvoidingView:primitive('div'),Keyboard:{dismiss:()=>{}},Platform:{OS:'ios'}}};
modules['expo-status-bar']={exports:{StatusBar:()=>null}};
modules['@react-native-async-storage/async-storage']={exports:{__esModule:true,default:{getItem:async()=>null,setItem:async()=>{}}}};
modules['../stores/authStore']={exports:{useAuthStore:selector=>selector({setUser:user=>window.users.push(user)})}};
const mounted=createRoot(document.getElementById('root'));
window.mount=(kind,scenario)=>{ window.scenario=scenario; const Component=require(kind==='web'?'WebLogin':'NativeLogin').default; mounted.render(el(Component,{key:kind+scenario,onLoginSuccess:()=>window.nav.push('native-success')}));};
`;
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  for(const kind of ['web','native']){
   for(const scenario of ['login','enroll','expiry','member']){
    const page=await browser.newPage(); const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.setContent('<div id="root"></div>'); await page.addScriptTag({content:bootstrap});
    await page.evaluate(({kind,scenario})=>window.mount(kind,scenario),{kind,scenario});
    const identifier=kind==='web'?page.getByLabel('Username or Email'):page.getByPlaceholder('Email or username');
    const password=kind==='web'?page.getByLabel('Password',{exact:true}):page.getByPlaceholder('Password');
    await identifier.fill('synthetic');await password.fill('synthetic');
    await page.getByRole('button',{name:kind==='web'?'Sign In':'Sign in',exact:true}).click();
    if(scenario==='member'){
      await expect.poll(()=>page.evaluate(()=>window.nav.length)).toBe(1);
    }else if(scenario==='expiry'){
      await expect(identifier).toBeVisible();
      await expect.poll(()=>page.evaluate(()=>window.notices.length||document.body.textContent.includes('Sign-in expired'))).toBeTruthy();
    }else{
      const otp=page.getByLabel('Authenticator code',{exact:true});await expect(otp).toBeVisible();
      await expect.poll(()=>page.evaluate(()=>window.nav.length)).toBe(0);
      if(scenario==='enroll')await expect(page.getByText('SYNTHETIC-ONLY',{exact:true})).toBeVisible();
      else {
        await otp.fill('bad');await page.getByRole('button',{name:kind==='web'?'Verify and sign in':'Sign in',exact:true}).click();
        await expect.poll(()=>page.evaluate(()=>window.calls.length)).toBe(2);
        await expect.poll(()=>page.evaluate(()=>window.nav.length)).toBe(0);
        await page.getByRole('button',{name:'Use a recovery code'}).click();
      }
      const input=scenario==='enroll'?otp:page.getByLabel('Recovery code',{exact:true});
      await input.fill('synthetic-code');await page.getByRole('button',{name:kind==='web'?'Verify and sign in':'Sign in',exact:true}).click();
      if(scenario==='enroll'){
        await expect(page.getByText(/synthetic-recovery-1/)).toBeVisible();
        await expect.poll(()=>page.evaluate(()=>window.nav.length)).toBe(0);
        await page.getByRole('button',{name:'I saved these codes'}).click();
      }
      await expect.poll(()=>page.evaluate(()=>window.nav.length)).toBe(1);
      const calls=await page.evaluate(()=>window.calls);if(scenario==='login'&&calls.at(-1)!=='recovery')throw new Error('Recovery method lost');
    }
    if(errors.length)throw new Error(errors.join('\n'));
    console.log('PASS:',kind,scenario);await page.close();
   }
  }
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
