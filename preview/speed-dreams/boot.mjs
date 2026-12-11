import {unzipSync} from './fflate.mjs';
const status=document.querySelector('#status'),canvas=document.querySelector('#canvas'),start=document.querySelector('#start');
const state=window.sdSmoke={phase:'idle',packs:[],files:0,logs:[],errors:[]};
function phase(value){state.phase=value;status.textContent=value;}
function log(value){const s=String(value);state.logs.push(s);if(state.logs.length>300)state.logs.shift();console.log('[sd]',s);}
function fail(error){state.errors.push(String(error));phase('failed');console.error(error);}
async function get(url){const u=new URL(url,location.href);if(u.origin!==location.origin)throw Error('Nonlocal asset');const r=await fetch(u);if(!r.ok)throw Error('HTTP '+r.status+' '+u.pathname);return r;}
// Private persistence candidate: store only the user tree, never game assets.
const saveKey='speed-dreams-user-v1';
function database(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(saveKey,1);
  request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}
async function snapshotIO(mode,value){
 const db=await database();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('snapshots',mode),store=tx.objectStore('snapshots');
  const req=mode==='readonly'?store.get('user'):store.put(value,'user');
  tx.oncomplete=()=>resolve(req.result);
  tx.onabort=tx.onerror=()=>reject(tx.error||req.error);
 });}finally{db.close();}
}
function collectUser(fs){
 const files=[];let size=0;
 function walk(dir){
  for(const name of fs.readdir(dir)){
   if(name==='.'||name==='..')continue;
   const path=dir+'/'+name,stat=fs.lstat(path);
   if(fs.isDir(stat.mode))walk(path);
   else if(fs.isFile(stat.mode)){
    size+=stat.size;
    if(size>32*1024*1024||files.length>=10000)throw Error('User snapshot exceeds limits');
    files.push([path,fs.readFile(path)]);
   }
  }
 }
 walk('/user');return files;
}
async function restoreUser(fs){
 const files=await snapshotIO('readonly');
 if(!files)return;
 if(!Array.isArray(files)||files.length>10000)throw Error('Invalid user snapshot');
 let size=0;
 for(const [path,bytes] of files){
  if(typeof path!=='string'||!path.startsWith('/user/')||path.split('/').slice(2).some(p=>!p||p==='.'||p==='..'||p.includes('\\'))||!(bytes instanceof Uint8Array))throw Error('Invalid saved file');
  size+=bytes.byteLength;if(size>32*1024*1024)throw Error('User snapshot exceeds limits');
 }
 for(const [path,bytes] of files){fs.mkdirTree(path.slice(0,path.lastIndexOf('/')));fs.writeFile(path,bytes);}
}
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
     await restoreUser(window.Module.FS);
     // Serialize saves so a slower earlier write cannot replace a newer snapshot.
     let pending=Promise.resolve();
     window.sdSaveUser=()=>{
      const files=collectUser(window.Module.FS);
      const next=pending.catch(()=>{}).then(()=>snapshotIO('readwrite',files));
      pending=next;return next;
     };
     const save=document.createElement('button');
     save.type='button';save.textContent='Save progress';
     const feedback=document.createElement('span');
     feedback.setAttribute('role','status');feedback.style.marginInlineStart='0.75rem';
     start.after(save,feedback);
     const persist=async()=>{
      try{await window.sdSaveUser();feedback.textContent='User files saved';}
      catch(e){feedback.textContent='Save failed: '+String(e);console.warn(e);}
     };
     save.addEventListener('click',async()=>{save.disabled=true;try{await persist();}finally{save.disabled=false;canvas.focus();}});
     // Best-effort background saves; explicit save is the reliable completion signal.
     setInterval(()=>{if(state.phase==='main returned')void persist();},60000);
     document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.phase==='main returned')void persist();});
     window.Module.wgDataReady=()=>state.packs.length===Object.keys(report.packs).length?1:0;
     phase('starting native main');canvas.focus();
     const args=['--datadir','/data','--libdir','/lib','--localdir','/user','--bindir','/bin'];
     // Private CI only: the upstream documented direct race option uses the existing Brno seed.
     if(new URLSearchParams(location.search).get('mode')==='race')args.push('--startrace','quickrace');
     window.Module.callMain(args);
     if(state.phase!=='failed'){phase('main returned');document.querySelector('#touch').hidden=false;}
    }catch(e){fail(e);}
   }};
  const script=document.createElement('script');script.src='./speeddreams.js';script.onerror=()=>fail('Runtime JS not loaded');document.head.append(script);
 }catch(e){fail(e);}
});

const held=new Map();
const codes={ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Enter:13};
function sendKey(key,down){
 const event=new KeyboardEvent(down?'keydown':'keyup',{key,code:key,bubbles:true,cancelable:true,keyCode:codes[key],which:codes[key]});
 canvas.dispatchEvent(event);
}
function release(id){
 const key=held.get(id);if(!key)return;
 held.delete(id);if(![...held.values()].includes(key))sendKey(key,false);
}
for(const button of document.querySelectorAll('#touch button')){
 button.addEventListener('pointerdown',e=>{
  e.preventDefault();canvas.focus();button.setPointerCapture(e.pointerId);
  const key=button.dataset.key;
  if(![...held.values()].includes(key))sendKey(key,true);
  held.set(e.pointerId,key);
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,e=>release(e.pointerId));
}
function releaseAll(){for(const id of [...held.keys()])release(id);}
window.addEventListener('blur',releaseAll);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseAll();});
