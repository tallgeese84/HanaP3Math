'use strict';
// h28: calculation slips versus modelling errors. Synthetic data only.
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../curriculum.js');require('../problems.js');require('../exam-style.js');
const K=require('../coach.js'),S=require('../slips.js'),L=require('../learning.js'),W=require('../word-support.js'),Course=require('../course.js'),R=require('../learning-review.js');
function random(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};}
const DAY=86400000,T0=Date.parse('2026-10-05T15:00:00Z');
let n=0;
// Build one saved answer. `first` is the first submitted answer; a wrong
// first answer followed by the right one is a second try.
function ev(skill,o={}){
 const answer=o.answer??495,first=o.first??answer,right=first===answer,tries=o.tries??(right?0:1),revealed=!!o.revealed;
 const attempts=o.attempts===null?undefined:[{id:'a'+n,at:1,response:first,display:String(first),correct:right,feedback:right?null:o.tag??K.feedback({skill,kind:'key',ans:answer,steps:o.steps},first).tag},...(!right&&!revealed?[{id:'b'+n,at:2,response:answer,display:String(answer),correct:true,feedback:null}]:[])];
 return {id:'e'+(n++),skill,year:3,tier:o.tier??1,at:o.at??T0+n*1000,independent:right&&!o.hints,correct:!revealed,revealed,tries,hints:o.hints||0,answer,attempts,...(o.extra||{})};
}

test('near misses name the column; far misses and small answers are not called slips',()=>{
 // Pairs are (submitted, expected) from the patterns seen in real practice.
 assert.deepEqual(S.near(505,495),{tag:'calculation-slip',kind:'regroup',places:[1]});
 assert.deepEqual(S.near(339,329).places,[1]);assert.deepEqual(S.near(115,105).places,[1]);
 assert.deepEqual(S.near(460,560).places,[2]);assert.deepEqual(S.near(1423,1434).places,[0,1]);
 assert.deepEqual(S.near(454,459),{tag:'calculation-slip',kind:'digit',places:[0]});
 assert.equal(S.near(254,245).kind,'swap');
 assert.equal(S.near(5050,505).tag,'extra-digit');assert.equal(S.near(97,397).tag,'missing-digit');assert.equal(S.near(20,201).tag,'missing-digit');
 for(const [r,a] of [[316,213],[1752,1260],[385,480],[293,257],[495,495],[44,45],[8,7],[1619,1337],[-5,495],[NaN,495]])assert.equal(S.near(r,a),null,`${r} vs ${a}`);
 assert.equal(S.near(1.35,1.25,{dec:true}).tag,'calculation-slip');
 assert.match(S.message(S.near(505,495),'505'),/505 is very close.*tens column.*regroup/);
 assert.match(S.message(S.near(1423,1434),'1423'),/ones and tens columns/);
 assert.match(S.message(S.near(1335,1235),'$13.35',{money:true}),/each column/);
});

test('feedback: a named misreading first, then a slip, then a step-by-step check; never a model lesson for a near miss',()=>{
 let slips=0,steps=0;
 for(let seed=1;seed<=300;seed++)for(const id of ['p3-wppartwhole','p3-wpcompare','p3-wpmoney','p3-addsub'])for(let tier=1;tier<=3;tier++){
  const q=C.generate(id,tier,random(seed*31+tier));if(q.kind!=='key'||q.dec)continue;
  const named=new Set((q.misconceptions||[]).map(m=>m.value));
  for(const delta of [10,-10,100]){
   const v=q.ans+delta;if(v<=0||named.has(v)||q.ans<100||String(v).length!==String(q.ans).length)continue;
   const d=q.data||{},parts=d.parts||[];
   if(id==='p3-wppartwhole'&&parts.length>=2&&[parts[0]+parts[1],d.total-parts[0],d.total-parts[1],d.total+parts[0]+parts[1]].includes(v))continue;
   const f=K.feedback(q,v);assert.equal(f.tag,'calculation-slip',`${q.qtext} → ${v}`);assert.match(f.message,/very close/);slips++;
  }
  const far=K.feedback(q,q.ans+37+seed%5*3);
  if(S.steps(q).length&&!named.has(q.ans+37+seed%5*3)&&far.tag!=='whole-vs-part'&&far.tag!=='missing-known-part'){assert.ok(['check-steps','calculation-slip'].includes(far.tag),far.tag+' '+q.qtext);steps++;}
 }
 assert.ok(slips>2000&&steps>500);
 const q=C.generate('p3-wppartwhole',1,random(5)),[a,b]=q.data.parts;
 assert.equal(K.feedback(q,a+b).tag,'whole-vs-part');assert.equal(K.feedback(q,q.data.total-a).tag,'missing-known-part');
 const chain=K.transfer(C,'p3-wpcompare',2,random(3));assert.equal(chain.family,'comparison-chain');
 assert.equal(K.feedback(chain,2*chain.data.first+chain.data.gap).tag,'comparison-direction');
});

test('worked steps: every generated question yields only verified intermediate results, never the answer',()=>{
 let questions=0,withSteps=0;const labels=new Set();
 for(const s of C.skills.filter(s=>!s.manual))for(let tier=1;tier<=3;tier++)for(let seed=1;seed<=150;seed++)for(const q of [C.generate(s.id,tier,random(seed*13+tier)),K.transfer(C,s.id,tier,random(seed*7+tier))]){
  if(!q)continue;questions++;const list=S.steps(q);if(list.length)withSteps++;
  assert.ok(list.length<=3);
  const answer=q.money?q.ans/100:q.ans;
  for(const step of list){
   assert.ok(Number.isFinite(step.value)&&step.value>=0,q.qtext);assert.ok(Math.abs(step.value-answer)>1e-9,'a step never asks for the final answer: '+q.qtext);
   if(/[+−×÷]/.test(step.expr))assert.ok(Math.abs(S.evaluate(step.expr)-step.value)<1e-6,`${step.expr} = ${step.value} in ${q.qtext}`);
   else assert.ok(step.label,'a conversion step needs a label');
   assert.ok(!/[;=]/.test(step.expr),step.expr);assert.ok(!/^check/i.test(step.label));
   labels.add(step.label);
  }
  if(q.kind!=='key')assert.equal(list.length,0);
 }
 assert.ok(questions>35000&&withSteps>8000);
 const pw=C.generate('p3-wppartwhole',1,random(9)),[a,b]=pw.data.parts;
 assert.deepEqual(S.steps(pw).map(s=>s.value),[a+b]);assert.ok(S.steps(pw)[0].label.length>3);
 const chain=K.transfer(C,'p3-wpcompare',2,random(3));assert.deepEqual(S.steps(chain).map(s=>[s.label,s.value]),[['Girls',chain.data.first-chain.data.gap]]);
 const app=K.transfer(C,'p3-wppartwhole',1,random(11));assert.equal(S.steps(app).length,1);assert.equal(S.steps(app)[0].value,app.data.parts[0]+app.data.parts[1]);
 assert.deepEqual(S.steps({kind:'key',ans:5,steps:['35 ÷ 8 = 4 R 3.','One more van: 4 + 1 = 5.']}),[]);
 assert.deepEqual(S.steps({kind:'key',ans:5,steps:['x'],sourceId:'imported'}),[]);
 assert.ok(Number.isNaN(S.evaluate('alert(1)'))&&Number.isNaN(S.evaluate('2 +'))&&S.evaluate('2 × (3 + 4) − 6 ÷ 3')===12);
});

test('step check: sub-goal first, then the calculation, then the worked step; evidence keeps only the outcome',()=>{
 const q={kind:'key',ans:495,qtext:'A stall had 720 oranges. It sold 109 in the morning and 116 in the afternoon. How many were left?',steps:['Sold altogether: 109 + 116 = 225.','Left: 720 − 225 = 495.']};
 const s=S.start(q);assert.deepEqual(S.prompt(s,q),{index:0,count:1,text:'Sold altogether = ?',money:false,dec:false,unit:''});
 assert.equal(S.submit(s,q,'abc').status,'format');assert.equal(s.tries,0);
 const miss=S.submit(s,q,'215',10);assert.equal(miss.status,'wrong');assert.match(miss.message,/slip is in this step.*tens column/);
 assert.equal(S.prompt(s,q).text,'Sold altogether: 109 + 116 = ?');
 const hit=S.submit(s,q,'225',20);assert.equal(hit.status,'right');assert.match(hit.message,/Now use it to finish/);assert.equal(S.prompt(s,q),null);
 assert.deepEqual(S.evidence(s),{version:1,used:true,shown:false,stage:1,log:[{step:0,tries:2,correct:true,shown:false,at:20}]});
 const t=S.start(q);S.submit(t,q,'300');const shown=S.submit(t,q,'301');assert.equal(shown.status,'shown');assert.match(shown.message,/109 \+ 116 = 225/);assert.equal(S.evidence(t).shown,true);
 assert.equal(S.start({kind:'key',ans:7,steps:['56 ÷ 8 = 7.']}),null);assert.equal(S.evidence(S.start(q)),null,'an unused check leaves no record');
 const money={kind:'key',money:true,ans:785,qtext:'A file costs $7.35 and a pen costs $4.80. Change from $20?',steps:['Total: $7.35 + $4.80 = $12.15.','Change: $20.00 − $12.15 = $7.85.']},m=S.start(money);
 assert.equal(S.prompt(m,money).money,true);assert.equal(S.submit(m,money,'12.5.1').status,'format');assert.equal(S.submit(m,money,'12.15').status,'right');
});

test('answers are classified from what was first submitted',()=>{
 assert.equal(S.kind(ev('p3-wppartwhole')),'clean');
 assert.equal(S.kind(ev('p3-wppartwhole',{first:505})),'slip');
 assert.equal(S.kind(ev('p3-wppartwhole',{first:505,tag:'whole-vs-part'})),'slip','older builds tagged every miss whole-vs-part');
 assert.equal(S.kind(ev('p3-wpcompare',{first:900,tag:'comparison-direction'})),'model');
 assert.equal(S.kind(ev('p3-wppartwhole',{first:316})),'other');assert.equal(S.kind(ev('p3-wppartwhole',{attempts:null})),'unknown');
 assert.equal(S.selfCorrected(ev('p3-wppartwhole',{first:505})),true);
 for(const extra of [{hints:1},{lessonHelp:true},{repeated:true},{confidence:'guess'},{wordSupport:{used:true}},{stepCheck:{used:true,shown:true}},{manual:true}])assert.equal(S.selfCorrected(ev('p3-wppartwhole',{first:505,extra})),false,JSON.stringify(extra));
 assert.equal(S.selfCorrected(ev('p3-wppartwhole',{first:505,tries:2})),false);assert.equal(S.selfCorrected(ev('p3-wppartwhole',{first:505,revealed:true})),false);
 assert.equal(S.slipOnly(ev('p3-wppartwhole',{first:505,revealed:true})),true);assert.equal(S.selfCorrected(ev('p3-wppartwhole',{first:316})),false);
 assert.equal(L.independent(ev('p3-wppartwhole',{first:505})),false,'a corrected slip is still not an independent answer');
 const mix=S.mix([ev('x'),ev('x',{first:505}),ev('x',{first:485}),ev('x',{first:316}),ev('x',{first:900,tag:'comparison-direction'})]);
 assert.deepEqual(mix,{slip:2,model:1,other:1,total:4});
});

test('a self-corrected slip keeps a run of good modelling; a model error still resets it',()=>{
 const run=list=>L.evidence({events:list},'p3-wppartwhole',T0+30*DAY);
 const good=()=>ev('p3-wppartwhole'),slip=()=>ev('p3-wppartwhole',{first:505}),model=()=>ev('p3-wppartwhole',{first:316});
 assert.equal(run([good(),good(),good()]).tier,2);
 assert.equal(run([good(),slip(),good(),slip(),good()]).tier,2,'slips fixed on the next try do not block the next level');
 assert.equal(run([good(),model(),good(),good()]).tier,1);
 assert.equal(run([slip(),slip(),slip(),slip()]).tier,1,'slips alone never earn a level');
 assert.equal(run([good(),good(),good(),ev('p3-wppartwhole',{tier:2,first:505}),ev('p3-wppartwhole',{tier:2,first:485})]).tier,2,'and never cost one');
 assert.equal(run([good(),good(),good(),ev('p3-wppartwhole',{tier:2,first:505,revealed:true})]).tier,1,'a revealed answer still steps down');
 // Re-teaching is for doubt about the idea, not for arithmetic.
 assert.equal(run([good(),slip(),slip()]).reteach,false);assert.equal(run([good(),ev('p3-wppartwhole',{first:505,revealed:true})]).reteach,false);
 assert.equal(run([good(),model(),model()]).reteach,true);assert.equal(run([good(),ev('p3-wppartwhole',{first:316,revealed:true})]).reteach,true);
 assert.equal(run([good(),ev('p3-wppartwhole',{first:505,extra:{hints:1}}),ev('p3-wppartwhole',{first:505,extra:{hints:1}})]).reteach,true,'hinted answers still count as needing help');
 // Readiness and earned progress keep their original rule.
 const state=L.captureCourseEarned({events:[good(),slip(),good(),slip(),good(),slip()]});assert.equal(state.courseEarned['p3-wppartwhole'],undefined);
});

test('model prompts follow trouble with the model and fade; slips do not ask for them',()=>{
 const spec={skill:'p3-wppartwhole',data:{type:'left',total:650,parts:[120,150]}};
 const good=()=>ev('p3-wppartwhole'),slip=()=>ev('p3-wppartwhole',{first:505}),model=()=>ev('p3-wppartwhole',{first:316}),prompted=first=>ev('p3-wppartwhole',{first:first??495,extra:{wordSupport:{used:true}}});
 const choose=list=>W.choose({events:list},spec,{kind:'course',phase:'practice'});
 assert.equal(choose([good(),slip(),slip(),slip(),slip(),slip()]),null,'only calculation slips');
 assert.ok(choose([good(),model(),good(),model()]),'two model errors ask for the prompts');
 assert.equal(choose([good(),model(),good(),model(),prompted()]),null,'never two prompted questions in a row');
 // Alternate prompting used to hold independent answers at half, so it never faded.
 assert.equal(choose([model(),model(),prompted(),good(),prompted(),good()]),null,'two good unprompted answers end the prompts');
 assert.ok(choose([model(),model(),prompted(),good(),prompted(),model()]),'and a further model error keeps them');
 assert.equal(choose([model(),model(),prompted(),slip(),prompted(),good()]),null,'a slip with the right plan counts as good modelling');
});

function practise(state,id,{count=30,days=5,first=316,start=T0}={}){
 const events=[...(state.events||[])];
 for(let i=0;i<count;i++)events.push(ev(id,{first:i%3?first:495,at:start+(i%days)*DAY+i*60000,extra:{course:true,session:'s'+id+(i%days)}}));
 return L.merge(state,{events,lessons:{[id]:{at:start,passed:true,tries:1}}});
}
function ready(state,ids,at=T0){
 let events=[...(state.events||[])];for(const id of ids)for(let i=0;i<3;i++)events.push({...ev(id,{tier:2,at:at+i*1000}),independent:true});
 return L.merge(state,{events,lessons:Object.fromEntries(ids.map(id=>[id,{at,passed:true,tries:1}]))});
}
test('keep moving: a long-practised skill stops blocking new topics, stays in every session and is never counted ready',()=>{
 const now=T0+40*DAY;
 let s=ready({},['p3-place','p3-patterns','p3-addsub']);
 s=practise(s,'p3-wppartwhole',{first:505});s=practise(s,'p3-wpcompare',{first:316});
 const st=Course.status(s,C.skills,now);
 assert.deepEqual(st.carried.map(x=>x.id),['p3-wppartwhole','p3-wpcompare']);assert.equal(st.current.id,'u3');
 const u2=st.units.find(u=>u.id==='u2');assert.equal(u2.ready,1);assert.equal(u2.done,false);assert.equal(u2.carried,2);
 const blocked=Course.status(Course.setSettings(s,{keepMoving:false},now),C.skills,now);
 assert.equal(blocked.current.id,'u2');assert.deepEqual(blocked.carried,[]);assert.equal(blocked.progress,st.progress,'carrying adds no progress');
 assert.equal(Course.settings(Course.setSettings(s,{perWeek:6},now)).keepMoving,true,'other settings keep the choice');
 const p=Course.plan(s,C.skills,now);
 assert.equal(p.unit,'u3');assert.equal(C.skills.find(k=>k.id===p.focus).year,3);assert.ok(Course.UNITS[2].skills.includes(p.focus));
 assert.ok(p.queue.includes('p3-wppartwhole')&&p.queue.includes('p3-wpcompare'),'carried skills are practised every session');
 assert.equal(p.queue.length,10);assert.ok(p.queue.every(id=>C.skills.find(k=>k.id===id).year===3));
 assert.ok(p.queue.filter(id=>id===p.focus).length>=4,'most of the session is the new topic');
 // Advice names the kind of mistake.
 assert.ok(st.advice.some(a=>/Part-whole word problems: 30 practice questions.*daily practice.*calculation slips with the right plan/.test(a)),st.advice.join(' | '));
 assert.ok(st.advice.some(a=>/More than & fewer than.*daily practice/.test(a)));
 // Not enough practice, or practice squeezed into few days, does not carry.
 const few=Course.status(practise(ready({},['p3-place','p3-patterns','p3-addsub']),'p3-wppartwhole',{count:29}),C.skills,now);assert.equal(few.current.id,'u2');assert.deepEqual(few.carried,[]);
 const cram=Course.status(practise(ready({},['p3-place','p3-patterns','p3-addsub']),'p3-wppartwhole',{count:40,days:4}),C.skills,now);assert.equal(cram.current.id,'u2');
 // At most three skills are carried: a fourth holds the course there.
 let many=ready({},['p3-place','p3-patterns','p3-addsub','p3-tables']);for(const id of ['p3-wppartwhole','p3-wpcompare','p3-muldiv','p3-remainder'])many=practise(many,id);
 const cap=Course.status(many,C.skills,now);assert.equal(cap.current.id,'u3');assert.deepEqual(cap.carried.map(x=>x.id),['p3-wppartwhole','p3-wpcompare']);
 // A carried skill that becomes ready leaves the list.
 const done=Course.status(ready(s,['p3-wppartwhole'],now-1000),C.skills,now);assert.deepEqual(done.carried.map(x=>x.id),['p3-wpcompare']);
 // The private review names carried skills and each skill's recent mistakes.
 const review=R.build(s,C.skills,{now,timeZone:'UTC'});
 assert.equal(review.appVersion,'h28');assert.deepEqual(review.learning.course.carried,['p3-wppartwhole','p3-wpcompare']);
 assert.deepEqual(review.skills.find(k=>k.id==='p3-wppartwhole').mistakes,{slip:12,model:0,other:0,total:12});
});

test('saved answers keep the step outcome and input method, nothing else new',()=>{
 const e={...ev('p3-wppartwhole',{first:505}),stepCheck:{version:1,used:true,shown:false,stage:1,log:[{step:0,tries:2,correct:true,shown:false,at:5,secret:'x'}],working:'private'},sameAnswer:3};
 e.attempts[0].method='keyboard';e.attempts[0].private='x';
 const out=R.build({events:[e]},C.skills,{now:T0+DAY,timeZone:'UTC'}).learning.events[0];
 assert.deepEqual(out.stepCheck,{version:1,used:true,shown:false,log:[{step:0,tries:2,correct:true,shown:false,at:5}]});
 assert.equal(out.sameAnswer,3);assert.equal(out.attempts[0].method,'keyboard');assert.ok(!JSON.stringify(out).includes('private'));
});

test('everyday stories vary, comparisons mix both directions and money never goes negative',()=>{
 const forms=new Set(),dir={more:0,fewer:0};
 for(let seed=1;seed<=400;seed++){
  const pw=C.generate('p3-wppartwhole',1,random(seed));forms.add(K.form(pw));
  assert.equal(pw.ans,pw.data.total-pw.data.parts[0]-pw.data.parts[1]);assert.ok(pw.vis.includes('<svg'));assert.ok(W.outline(pw),'model prompts still fit every story');
  const cmp=C.generate('p3-wpcompare',1,random(seed)),d=cmp.data;dir[d.fewer?'fewer':'more']++;
  assert.equal(cmp.ans,d.fewer?2*d.x-d.d:2*d.x+d.d);assert.match(cmp.qtext,d.fewer?/ fewer /:/ more /);
  if(d.x!==2*d.d)assert.equal(K.feedback(cmp,d.fewer?2*d.x+d.d:2*d.x-d.d).tag,'comparison-direction');
  assert.equal(K.feedback(cmp,d.fewer?d.x-d.d:d.x+d.d).tag,'unfinished');
  for(let tier=1;tier<=3;tier++){const q=C.generate('p4-wpbeforeafter',tier,random(seed*3+tier));assert.ok(!/\$-|−\s*\$?-/.test(q.qtext+q.fact),q.fact);}
 }
 assert.ok(forms.size>=4,'at least four part-whole stories at level 1');assert.ok(dir.more>120&&dir.fewer>100);
});
