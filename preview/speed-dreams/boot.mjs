import {unzipSync} from './fflate.mjs';
const status=document.querySelector('#status'),canvas=document.querySelector('#canvas'),start=document.querySelector('#start');
const state=window.sdSmoke={phase:'idle',packs:[],files:0,logs:[],errors:[]};
function phase(value){state.phase=value;status.textContent=value;}
function log(value){const s=String(value);state.logs.push(s);if(state.logs.length>300)state.logs.shift();console.log('[sd]',s);}
function fail(error){state.errors.push(String(error));phase('failed');console.error(error);}
async function get(url){const u=new URL(url,location.href);if(u.origin!==location.origin)throw Error('Nonlocal asset');const r=await fetch(u);if(!r.ok)throw Error('HTTP '+r.status+' '+u.pathname);return r;}
async function preload(module,report){
 const fs=module.FS;
 fs.mkdirTree('/data');fs.mkdirTree('/lib');fs.mkdirTree('/user');fs.mkdirTree('/bin');
 const entries=Object.entries(report.packs);
 // Start contains the menus and metadata; full test loads each pack locally.
 const ordered=[...entries.filter(([k])=>k==='start'),...entries.filter(([k])=>k!=='start')];
 for(const [key,info] of ordered){
  phase('loading '+key);
  if(!/^[a-z0-9-]+-[0-9a-f]{12}\.zip$/.test(info.file))throw Error('Invalid pack path');
  const zip=new Uint8Array(await (await get('./packs/'+info.file)).arrayBuffer());
  if(zip.byteLength!==info.bytes)throw Error('Pack size mismatch: '+key);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',zip)),x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==info.sha256)throw Error('Pack hash mismatch: '+key);
  const files=unzipSync(zip);
  for(const [name,bytes] of Object.entries(files)){
   const parts=name.split('/');
   if(parts.some(p=>!p||p==='.'||p==='..'||p.includes('\\'))||!['data','lib','seed'].includes(parts[0]))throw Error('Unsafe pack member: '+name);
   if(parts[0]==='seed')parts[0]='user';
   const target='/'+parts.join('/');
   fs.mkdirTree(target.slice(0,target.lastIndexOf('/'))||'/');
   fs.writeFile(target,bytes);
   state.files++;
  }
  state.packs.push(key);
 }
 if(!fs.analyzePath('/data/user-files').exists||!fs.analyzePath('/user/config/raceman/quickrace.xml').exists)throw Error('Required game data missing');
}
start.addEventListener('click',async()=>{
 start.disabled=true;
 try{
  phase('loading manifest');const report=await (await get('./report.json')).json();
  phase('initializing wasm');
  const module=window.Module={canvas,noInitialRun:true,locateFile:path=>new URL(path,location.href).href,print:log,printErr:log,onAbort:fail,
   onRuntimeInitialized:async()=>{
    try{
     await preload(window.Module,report);
     window.Module.wgDataReady=()=>state.packs.length===Object.keys(report.packs).length?1:0;
     phase('starting native main');canvas.focus();
     const args=['--datadir','/data','--libdir','/lib','--localdir','/user','--bindir','/bin'];
     // Private CI only: the upstream documented direct race option uses the existing Brno seed.
     if(new URLSearchParams(location.search).get('mode')==='race')args.push('--startrace','quickrace');
     window.Module.callMain(args);
     if(state.phase!=='failed')phase('main returned');
    }catch(e){fail(e);}
   }};
  const script=document.createElement('script');script.src='./speeddreams.js';script.onerror=()=>fail('Runtime JS not loaded');document.head.append(script);
 }catch(e){fail(e);}
});
