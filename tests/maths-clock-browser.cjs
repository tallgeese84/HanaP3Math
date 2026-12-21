/* Exercise the actual timetable and saved drafts in a browser, with a virtual clock. */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const server=http.createServer((req,res)=>{
  const name=decodeURIComponent(req.url.split('?')[0]),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'})[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).on('error',()=>res.writeHead(404).end()).pipe(res);
 });
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
 try {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const page=await browser.newPage({timezoneId:'Asia/Singapore',viewport:{width:800,height:1080},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6500);
  await page.route('https://**',r=>r.abort());
  await page.addInitScript(()=>{localStorage.setItem('hq_tts','off');});
  await page.clock.install({time:new Date('2026-12-21T23:29:00+08:00')});
  await page.clock.pauseAt(new Date('2026-12-21T23:30:00+08:00'));
  const click=id=>page.locator('#'+id).click(),advance=ms=>page.clock.runFor(ms);
  const ready=()=>page.waitForFunction(()=>window.HanaStudio?.ready()&&window.HanaPlan);
  const ms=()=>page.evaluate(()=>{const r=HanaMathsClock.report();return r.days[r.day]?.ms||0;});
  const setHidden=hidden=>page.evaluate(hidden=>{
    Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  await page.goto('http://127.0.0.1:'+server.address().port+'/');await ready();
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await advance(8000);assert.equal(await ms(),0);
  assert.match(await page.locator('#mathsToday').innerText(),/20:00 left/);
  await click('startCourse');await advance(75000);
  assert.match(await page.locator('#mathsBar').innerText(),/18:45 left/);
  await click('mathsPause');await advance(65000);
  assert.equal(await ms(),75000,'break time excluded');
  await click('mathsResume');await advance(5000);
  await click('dockMap');await advance(6000);await page.locator('#mapDialog [data-close]').click();
  await setHidden(true);await advance(4000);await setHidden(false);
  assert.equal(await ms(),80000,'menus and background time excluded');
  await click('lessonNext');await click('lessonNext');
  const right=await page.evaluate(()=>{const l=HanaStudio.getSession().lesson,c=HanaLessons.get(l.skill,l.variant).check;return c.options.indexOf(c.answer);});
  await page.locator('#lessonChoices button').nth(right).click();await click('lessonNext');
  await advance(70000);await click('dockThink');await advance(22000);
  assert.match(await page.locator('#thinkTime').innerText(),/17:08 left/);
  await page.locator('#thinkDialog [data-close]').click();
  const ans=await page.evaluate(()=>HanaStudio.getSession().current.spec.ans);
  await page.locator('#typedAnswer').fill(String(ans));await page.locator('#answerForm button').click();
  await advance(8000);
  assert.equal(await ms(),180000,'lesson, quiet thinking, working and response all count');
  assert.equal(await page.evaluate(()=>HanaStudio.getLearning().events.at(-1).activeMs),92000,'answer-only metric is distinct');
  await click('nextQuestion');await advance(5000);
  const id=await page.evaluate(()=>HanaStudio.getSession().current.id);
  await page.context().setOffline(true);await page.reload();await ready();
  assert.equal(await ms(),185000,'saved while question is still open, offline');
  await advance(5000);await click('startCourse');
  assert.equal(await page.evaluate(()=>HanaStudio.getSession().current.id),id);
  await page.context().setOffline(false);
  await advance(1014000);assert.match(await page.locator('#mathsBar').innerText(),/0:01 left/);
  await advance(1000);assert.equal(await ms(),1200000);
  assert.match(await page.locator('#mathsPause').innerText(),/Finish for today/);
  assert.equal(await page.evaluate(()=>HanaStudio.getSession().current.done),false,'time never submits a question');
  assert.equal(await page.evaluate(()=>HanaStudio.getLearning().events.length),1);
  await page.setViewportSize({width:360,height:800});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click('mathsPause');assert.equal(await page.locator('#scr-home').isVisible(),true);
  assert.match(await page.locator('#startCourse').innerText(),/Continue to Chinese/);
  await click('startCourse');await page.locator('#hwClass[open]').waitFor();
  await advance(10000);assert.equal(await ms(),1200000,'Chinese does not add to Maths');
  await page.locator('#hwClass #leave').click();
  const snapshot=await page.evaluate(()=>HanaProgress.snapshot().mathsTime);
  assert.deepEqual(snapshot,{goalMinutes:20,day:'2026-12-21',days:{'2026-12-21':{ms:1200000}}});
  // Start the saved question before local midnight. Neither a navigation nor a reload is needed.
  await page.clock.pauseAt(new Date('2026-12-21T23:59:58+08:00'));
  await click('resumeSession');await advance(5000);
  assert.equal(await ms(),3000);
  assert.match(await page.locator('#mathsBar').innerText(),/19:57 left/);
  assert.equal(await page.evaluate(()=>HanaStudio.getSession().current.id),id);
  await click('dockHome');assert.doesNotMatch(await page.locator('#startCourse').innerText(),/Chinese/);
  await page.evaluate(()=>HanaPlan.openPaper(HanaPapers.build('cp1',HanaCurriculum.skills)));
  await advance(4000);assert.equal(await ms(),3000,'paper instructions do not count');
  await click('paperBegin');await advance(9000);await click('mathsPause');await advance(6000);
  await click('mathsHome');assert.equal(await ms(),12000);
  await click('startCourse');await advance(2000);
  assert.equal(await ms(),14000,'checkpoint resumes without crediting the break');
  assert.deepEqual(errors,[]);
  console.log('PASS: visible clock, lesson, quiet thinking, feedback, pause, background, saved offline draft, full 20 minutes, Chinese, midnight and checkpoint.');
 } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
