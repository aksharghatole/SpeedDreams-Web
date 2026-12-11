const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {PNG}=require('pngjs');
(async()=>{
 const root=process.env.SD_SMOKE_URL||'http://127.0.0.1:8765/';
 const browser=await chromium.launch({channel:'chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1100,height:750}});
 const network=[],errors=[],external=[];
 fs.mkdirSync(process.env.SD_EVIDENCE,{recursive:true});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>network.push({url:r.url(),status:r.status()}));
 await page.route('**/*',r=>{if(r.request().url().startsWith(root))return r.continue();external.push(r.request().url());return r.abort();});
 let state;
 try{
  await page.goto(root);await page.getByRole('button',{name:'Start test'}).click();
  await page.waitForFunction(()=>['main returned','failed'].includes(window.sdSmoke?.phase),{},{timeout:180000});
  state=await page.evaluate(()=>window.sdSmoke);
  assert.equal(state.phase,'main returned',JSON.stringify(state.errors));
  assert.ok(state.packs.includes('start')&&state.packs.some(k=>k.startsWith('car-'))&&state.packs.some(k=>k.startsWith('track-')));
  assert.ok(network.some(r=>r.url.endsWith('/speeddreams.wasm')&&r.status===200));
  const canvas=page.locator('canvas');
  let colorCount=0;
  for(let i=0;i<12;i++){
   await page.waitForTimeout(2000);
   const png=PNG.sync.read(await canvas.screenshot());
   const colors=new Set();
   for(let j=0;j<png.data.length;j+=64)colors.add((png.data[j]>>4)<<8|(png.data[j+1]>>4)<<4|(png.data[j+2]>>4));
   colorCount=colors.size;
   if(colorCount>25)break;
  }
  console.log('Canvas colors',colorCount,'packs',state.packs.length,'files',state.files);
  assert.ok(colorCount>25,'No nonblank rendered game canvas');
  assert.deepEqual(errors,[],'Uncaught JS errors');
  assert.deepEqual(external,[],'Unexpected external network requests');
  // Exercise the real WASM user filesystem across a full page reload.
  await page.evaluate(async()=>{
   const fs=window.Module.FS;
   fs.writeFile('/user/openarcade-persistence-probe.txt','save-roundtrip-v1');
   await window.sdSaveUser();
  });
  await page.reload();
  await page.getByRole('button',{name:'Start test'}).click();
  await page.waitForFunction(()=>['main returned','failed'].includes(window.sdSmoke?.phase),{},{timeout:180000});
  assert.equal(await page.evaluate(()=>window.sdSmoke.phase),'main returned');
  assert.equal(await page.evaluate(()=>window.Module.FS.readFile('/user/openarcade-persistence-probe.txt',{encoding:'utf8'})),'save-roundtrip-v1');
  await page.evaluate(async()=>{
   window.Module.FS.unlink('/user/openarcade-persistence-probe.txt');
   await window.sdSaveUser();
  });
  assert.deepEqual(errors,[],'Unhandled errors during reload');
  assert.deepEqual(external,[],'Unexpected external requests during reload');
  console.log('Private startup and user-file reload roundtrip passed; native race progress not verified.');
 }finally{
  state=await page.evaluate(()=>window.sdSmoke).catch(()=>state);
  console.log('Smoke state:',JSON.stringify(state));console.log('Page errors:',JSON.stringify(errors));
  await page.screenshot({path:process.env.SD_EVIDENCE+'/page.png'}).catch(()=>{});
  fs.writeFileSync(process.env.SD_EVIDENCE+'/report.json',JSON.stringify({state,network,errors,external},null,2));
  await browser.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
