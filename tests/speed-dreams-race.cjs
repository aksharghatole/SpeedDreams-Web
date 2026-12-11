const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {PNG}=require('pngjs');
(async()=>{
 const root=process.env.SD_SMOKE_URL||'http://127.0.0.1:8765/';
 const evidence=process.env.SD_EVIDENCE+'/race';
 fs.mkdirSync(evidence,{recursive:true});
 const browser=await chromium.launch({channel:'chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1100,height:750}});
 const logs=[],errors=[],external=[],network=[];
 page.on('console',m=>logs.push(m.text()));
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>network.push({url:r.url(),status:r.status()}));
 await page.route('**/*',r=>{if(r.request().url().startsWith(root))return r.continue();external.push(r.request().url());return r.abort();});
 const canvas=page.locator('#canvas');
 const capture=async name=>{
  const png=await canvas.screenshot({path:evidence+'/'+name+'.png',timeout:30000});
  const img=PNG.sync.read(png),buckets=new Set();
  for(let i=0;i<img.data.length;i+=64)buckets.add((img.data[i]>>4)<<8|(img.data[i+1]>>4)<<4|(img.data[i+2]>>4));
  return {img,colors:buckets.size};
 };
 try{
  await page.goto(root+'?mode=race');await page.getByRole('button',{name:'Start test'}).click();
  await page.waitForFunction(()=>['main returned','failed'].includes(window.sdSmoke?.phase),{},{timeout:180000});
  const state=await page.evaluate(()=>window.sdSmoke);
  assert.equal(state.phase,'main returned',JSON.stringify(state.errors));
  const until=Date.now()+90000;
  while(Date.now()<until){
   if(errors.length)throw Error(errors.join('; '));
   if(logs.some(s=>/No such race type|No competitor in this race|Race engine error/.test(s)))throw Error('Native race setup failed');
   if(logs.some(s=>/now in RACE state/.test(s)))break;
   await page.waitForTimeout(500);
  }
  assert.ok(logs.some(s=>/now in RACE state/.test(s)),'Native engine never entered active RACE state');
  assert.ok(logs.some(s=>/Starting .*session at .*Brno/i.test(s)),'Expected seeded Brno session');
  await canvas.focus();
  // Upstream racerunningmenus.cpp binds Return to RmReadyToRace
  // during PRE_RACE_PAUSE. Explicitly leave the initial paused state.
  await page.keyboard.press('Enter');
  await page.waitForTimeout(6000);
  const resumeDeadline=Date.now()+30000;
  while(Date.now()<resumeDeadline){
   const stop=logs.findLastIndex(s=>s.includes('Stopping race engine.'));
   const resumed=logs.findLastIndex(s=>s.includes('Starting race engine.'));
   if(resumed>stop)break;
   await page.waitForTimeout(500);
  }
  const stop=logs.findLastIndex(s=>s.includes('Stopping race engine.'));
  assert.ok(logs.findLastIndex(s=>s.includes('Starting race engine.'))>stop,'Race engine did not resume after Return');
  const before=await capture('before-input');
  assert.ok(before.colors>25,'Blank race frame');
  await page.keyboard.down('ArrowUp');
  try{await page.waitForTimeout(8000);await page.keyboard.down('ArrowLeft');try{await page.waitForTimeout(800);}finally{await page.keyboard.up('ArrowLeft');}}
  finally{await page.keyboard.up('ArrowUp');}
  // Exercise actual browser pointer capture and key release on the new controls.
  await page.evaluate(()=>{
   window.touchKeys=[];
   for(const type of ['keydown','keyup'])document.querySelector('#canvas').addEventListener(type,e=>window.touchKeys.push([type,e.key]));
  });
  const accel=page.getByRole('button',{name:'Accelerate',exact:true});
  await accel.scrollIntoViewIfNeeded();
  const bounds=await accel.boundingBox();
  assert.ok(bounds,'Acceleration control missing');
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await page.mouse.down();
  try{await page.waitForTimeout(1000);}finally{await page.mouse.up();}
  assert.deepEqual(await page.evaluate(()=>window.touchKeys),[['keydown','ArrowUp'],['keyup','ArrowUp']]);
  const after=await capture('after-input');
  assert.ok(after.colors>25,'Blank frame after keyboard input');
  assert.equal(before.img.width,after.img.width);assert.equal(before.img.height,after.img.height);
  // Compare central view as well as HUD, not just encoded PNG bytes.
  let changed=0,total=0;
  for(let y=Math.floor(before.img.height*.2);y<before.img.height*.8;y+=4)
   for(let x=Math.floor(before.img.width*.2);x<before.img.width*.8;x+=4){
    const i=(y*before.img.width+x)*4;total++;
    if(Math.abs(before.img.data[i]-after.img.data[i])+Math.abs(before.img.data[i+1]-after.img.data[i+1])+Math.abs(before.img.data[i+2]-after.img.data[i+2])>24)changed++;
   }
  const ratio=changed/total;console.log('Race view changed fraction:',ratio);
  assert.ok(ratio>.01,'Race view did not change during input interval');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const final=await page.evaluate(()=>window.sdSmoke);
  assert.equal(final.phase,'main returned',JSON.stringify(final.errors));
  console.log('Active Brno race and evolving rendered frames verified. Keyboard delivered; vehicle telemetry, lap completion and save persistence not verified.');
 }finally{
  await page.screenshot({path:evidence+'/page.png'}).catch(()=>{});
  fs.writeFileSync(evidence+'/report.json',JSON.stringify({logs,errors,external,network},null,2));
  console.log('Race log tail:',JSON.stringify(logs.slice(-80)));
  await browser.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
