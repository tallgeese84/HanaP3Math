/* h28 through the real controls: repeated taps cost nothing, a near miss gets a
 * column check, a wrong plan gets a step check, and long-practised word
 * problems continue as daily practice while the next unit starts. Synthetic data only. */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),root=path.resolve(__dirname,'..');
(async()=>{
 const server=http.createServer((req,res)=>{
  const name=decodeURIComponent(req.url.split('?')[0]),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'})[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).on('error',()=>res.writeHead(404).end()).pipe(res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
 try{
  const context=await browser.newContext({viewport:{width:820,height:1180},timezoneId:'America/Chicago',reducedMotion:'reduce',hasTouch:true});
  await context.addInitScript(()=>{localStorage.setItem('hq_sound','off');localStorage.setItem('hq_tts','off');});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>HanaStudio?.ready());
  const lesson=async()=>{
   while(await page.locator('#scr-lesson').isVisible()){
    if(await page.locator('#lessonChoices button').count()&&await page.locator('#lessonNext').isDisabled()){
     const i=await page.evaluate(()=>{const l=HanaStudio.getSession().lesson,d=HanaLessons.get(l.skill,l.variant);return d.check.options.indexOf(d.check.answer);});
     await page.locator('#lessonChoices button').nth(i).click();
    }
    await page.locator('#lessonNext').click();
   }
  };
  const cur=()=>page.evaluate(()=>{const c=HanaStudio.getSession().current;return {tries:c.tries,done:c.done,attempts:(c.attempts||[]).map(a=>[a.display,a.feedback,a.method]),same:c.sameAnswer||0,step:c.stepCheck?{stage:c.stepCheck.stage,tries:c.stepCheck.tries,shown:c.stepCheck.shown}:null,entry:c.entry||''};});
  const speech=()=>page.locator('#quizSpeech').textContent();
  const type=async v=>{await page.locator('#typedAnswer').fill(String(v));await page.locator('#answerForm button').click();};
  // A fixed part-whole question, as Hana met it: 720 − 109 − 116 = 495.
  const setQuestion=()=>page.evaluate(()=>{
   const c=HanaStudio.getSession().current,q=HanaCurriculum.generate('p3-wppartwhole',1,()=>.5);
   const total=720,a=109,b=116;
   Object.assign(q,{qtext:`A stall had ${total} oranges. It sold ${a} oranges in the morning and ${b} oranges in the afternoon. How many oranges were left?`,phrase:'',ans:total-a-b,unit:'oranges',data:{type:'left',total,parts:[a,b]},steps:[`Sold altogether: ${a} + ${b} = ${a+b}.`,`Left: ${total} − ${a+b} = ${total-a-b}.`],signature:'h28-test',form:'h28-test'});
   c.spec={...c.spec,...q};c.entry='';c.attempts=[];c.tries=0;c.wordSupport=null;c.stepCheck=null;HanaStudio.renderCurrent();
  });
  await page.evaluate(()=>HanaStudio.start('focus','p3-wppartwhole'));await lesson();
  await page.locator('#useKeyboard').click().catch(()=>{});
  await setQuestion();

  // 1. A near miss names the column. It is one try, however often Check is tapped.
  await type(505);
  let c=await cur();assert.equal(c.tries,1);assert.deepEqual(c.attempts,[['505','calculation-slip','keyboard']]);
  assert.match(await speech(),/505 is very close, so your plan looks right\. Check the tens column again/);
  assert.doesNotMatch(await speech(),/whole|Label/i,'no model lesson for a near miss');
  assert.equal(await page.locator('#typedAnswer').inputValue(),'','the box is cleared after a miss');
  const kept=await speech();
  for(let i=0;i<6;i++)await page.locator('#answerForm button').click();           // rapid taps on an empty box
  c=await cur();assert.equal(c.tries,1);assert.equal(c.attempts.length,1);assert.equal(await speech(),kept,'feedback stays on screen');
  for(let i=0;i<4;i++)await type(505);                                             // the same wrong answer again
  c=await cur();assert.equal(c.tries,1,'a repeated answer is not another try');assert.equal(c.attempts.length,1);assert.equal(c.same,4);
  assert.match(await speech(),/already tried 505\. Change your working/);
  assert.equal(await page.locator('#revealButton').isVisible(),false,'repeats bring the reveal no closer');

  // 2. The step check finds where the slip is.
  assert.equal(await page.locator('#stepCheck').isVisible(),true);
  assert.match(await page.locator('#stepCheck label').textContent(),/Step 1 of 1 · Sold altogether = \?/);
  await page.locator('#stepInput').fill('215');await page.locator('#stepForm button').click();
  assert.match(await page.locator('#stepStatus').textContent(),/slip is in this step.*tens column/);
  assert.match(await page.locator('#stepCheck label').textContent(),/109 \+ 116 = \?/,'the calculation is shown after a missed step');
  await page.locator('#stepInput').fill('225');await page.locator('#stepForm button').click();
  assert.match(await page.locator('#stepStatus').textContent(),/✓ Sold altogether is right: 225\. Now use it to finish/);
  assert.equal(await page.locator('#stepForm').count(),0);
  // The state survives a reload.
  await page.reload();await page.waitForFunction(()=>HanaStudio?.ready());await page.locator('#resumeSession').click();
  c=await cur();assert.equal(c.tries,1);assert.equal(c.same,4);assert.deepEqual(c.step,{stage:1,tries:0,shown:false});
  await page.locator('#useKeyboard').click().catch(()=>{});
  await type(495);await page.waitForFunction(()=>HanaStudio.getSession().current.done);
  let e=await page.evaluate(()=>HanaStudio.getLearning().events.at(-1));
  assert.equal(e.independent,false);assert.equal(e.correct,true);assert.equal(e.tries,1);assert.equal(e.revealed,false);assert.equal(e.sameAnswer,4);
  assert.deepEqual(e.stepCheck.log.map(x=>[x.step,x.tries,x.correct,x.shown]),[[0,2,true,false]]);
  assert.equal(await page.evaluate(e=>HanaSlips.kind(e),e),'slip');

  // 3. A named misreading still gets its own message; a far miss opens the step check.
  await page.waitForFunction(()=>document.getElementById('catch').style.display!=='flex');
  await page.locator('#nextQuestion').click();await lesson();await setQuestion();
  await type(225);assert.match(await speech(),/total of the known parts/);
  await type(316);assert.match(await speech(),/one step at a time/);
  c=await cur();assert.equal(c.tries,2);assert.deepEqual(c.attempts.map(a=>a[1]),['whole-vs-part','check-steps']);
  assert.equal(await page.locator('#revealButton').isVisible(),true,'two different wrong answers still offer the solution');
  await page.locator('#stepInput').fill('300');await page.locator('#stepForm button').click();
  await page.locator('#stepInput').fill('301');await page.locator('#stepForm button').click();
  assert.match(await page.locator('#stepStatus').textContent(),/Here is that step: 109 \+ 116 = 225/);
  await type(495);await page.waitForFunction(()=>HanaStudio.getSession().current.done);
  e=await page.evaluate(()=>HanaStudio.getLearning().events.at(-1));assert.equal(e.stepCheck.shown,true);assert.equal(e.independent,false);
  await page.waitForFunction(()=>document.getElementById('catch').style.display!=='flex');

  // 4. Keypad: the same rule, and the entry box is empty for the next try.
  await page.locator('#nextQuestion').click();await lesson();await setQuestion();
  await page.locator('#useKeypad').click();
  const tap=async s=>{for(const ch of String(s))await page.locator('#kpad button',{hasText:new RegExp('^'+ch+'$')}).first().click();await page.locator('#kpad .kok').click();};
  await tap(505);c=await cur();assert.equal(c.tries,1);assert.equal(c.attempts[0][2],'pad');assert.equal(c.entry,'');
  for(let i=0;i<5;i++)await page.locator('#kpad .kok').click();
  c=await cur();assert.equal(c.tries,1);assert.match(await speech(),/tens column/);
  await tap(505);c=await cur();assert.equal(c.tries,1);assert.equal(c.same,1);
  await tap(495);await page.waitForFunction(()=>HanaStudio.getSession().current.done);
  await page.waitForFunction(()=>document.getElementById('catch').style.display!=='flex');
  await page.evaluate(()=>HanaStudio.pause());

  // 5. Keep moving: 30+ spread-out questions on both word-problem skills, still not ready.
  await page.evaluate(async()=>{
   const DAY=86400000,now=Date.now(),events=[];let n=0;
   const add=(skill,o)=>events.push({id:'k'+(n++),session:'k'+skill+o.day,skill,year:3,tier:o.tier||1,at:now-(8-o.day)*DAY+n*1000,independent:!!o.ok,correct:true,hints:0,tries:o.ok?0:1,revealed:false,course:true,answer:495,attempts:[{id:'a'+n,at:1,response:o.ok?495:505,display:String(o.ok?495:505),correct:!!o.ok,feedback:o.ok?null:'whole-vs-part'},...(o.ok?[]:[{id:'b'+n,at:2,response:495,display:'495',correct:true,feedback:null}])]});
   for(const id of ['p3-place','p3-patterns','p3-addsub'])for(let i=0;i<3;i++)add(id,{ok:true,tier:2,day:7});
   for(const id of ['p3-wppartwhole','p3-wpcompare'])for(let i=0;i<32;i++)add(id,{ok:i%3===0,day:i%6});
   await HanaStudio.mergeLearning({events,lessons:Object.fromEntries(['p3-place','p3-patterns','p3-addsub','p3-wppartwhole','p3-wpcompare'].map(id=>[id,{at:now-9*DAY,passed:true,tries:1}]))});
  });
  const st=await page.evaluate(()=>{const s=HanaPlan.status();return {current:s.current.id,carried:s.carried.map(x=>x.id),advice:s.advice};});
  assert.equal(st.current,'u3');assert.deepEqual(st.carried,['p3-wppartwhole','p3-wpcompare']);
  assert.ok(st.advice.some(a=>/Part-whole word problems.*daily practice while new topics start.*calculation slips with the right plan/.test(a)),st.advice.join(' | '));
  // The home card keeps the earned unit (h25); the session plan is what moves on.
  const queue=await page.evaluate(()=>HanaCourse.plan(HanaStudio.getLearning(),HanaCurriculum.skills).queue);
  assert.ok(queue.includes('p3-wppartwhole')&&queue.includes('p3-wpcompare'));const u3=await page.evaluate(()=>HanaCourse.UNITS[2].skills);assert.ok(queue.filter(id=>u3.includes(id)).length>=5);
  // The grown-up can turn it off, and the choice is saved.
  await page.evaluate(()=>window.grownupGate.unlock(3600000));await page.locator('#dockMore').click();await page.locator('#openProgress').click();
  await page.waitForSelector('#planPanel');await page.evaluate(()=>{document.querySelectorAll('#planPanel details').forEach(d=>d.open=true);});
  assert.equal(await page.locator('#planKeepMoving').isChecked(),true);
  assert.match(await page.locator('#planPanel').textContent(),/\+2 in daily practice/);
  await page.locator('#planKeepMoving').uncheck();await page.locator('#planSave').click();
  await page.waitForFunction(()=>HanaPlan.status().current.id==='u2');
  assert.deepEqual(await page.evaluate(()=>HanaPlan.status().carried),[]);
  await page.reload();await page.waitForFunction(()=>HanaStudio?.ready());
  assert.equal(await page.evaluate(()=>HanaCourse.settings(HanaStudio.getLearning()).keepMoving),false);
  assert.deepEqual(errors,[],'no script errors');
  console.log('PASS: repeated taps and repeated answers cost no try (keyboard and keypad), column feedback for near misses, named misreadings kept, step check with reload, evidence saved, keep moving with parent switch.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
