/* Short intervention for familiar P3 topics. The clock changes the NEXT
 * question only. No timers on answers and no new questions on the course. */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const L=node?require('./learning.js'):root.HanaLearning;
const skills={exchange:'p3-addsub',multiply:'p3-muldiv',divide:'p3-muldiv',packs:'p3-muldiv',parts:'p3-wppartwhole',units:'p3-wptimes'};
const labels=['Exchange a ten','Multiply and divide','Work out the story','Try it on your own'];
const family=k=>k==='packs'?'equal-packs':'bridge-'+k;
const today=t=>new Date(t).toDateString();
const match=(e,k)=>e.family===family(k)&&(k!=='packs'||e.form==='bridge-packs'||/left over/i.test(e.question));
function plan(base,state,now=Date.now()){
 if(!['u2','u3'].includes(base.unit))return null;
 const recent=state.events.filter(e=>!e.manual&&e.at>=now-14*86400000&&e.at<=now);
 const seen=id=>state.events.some(e=>e.skill===id&&!e.manual);
 if(![skills.exchange,skills.packs,skills.parts].every(seen))return null;
 // Don't use guided successes or retries as independent recovery. Fade on
 // changed, unaided examples; old difficulty also ages out of the window.
 function struggling(k){
  const trials=recent.filter(e=>!e.guided&&(match(e,k)||(k==='parts'&&e.skill===skills.parts))).slice(-6);
  const wins=trials.slice(-4).filter(L.independent);
  if(wins.length>=3&&new Set(wins.map(e=>today(e.at))).size>=2)return false;
  return trials.filter(e=>!L.independent(e)).length>=2;
 }
 const stories=['packs','parts'].filter(struggling);
 if(!stories.length)return null;
 if(seen(skills.units)&&recent.filter(e=>e.skill===skills.units&&!e.guided).at(-1)?.independent===false)stories.push('units');
 const keep=new Set([...(base.reviews||[]),...(base.wordProblems||[]),...(base.status?.repairs||[]).map(r=>r.skill),...(base.carried||[])]);
 // Extra reviews of familiar skills do not unlock a later unit. Never
 // displace a scheduled review, checkpoint repair or unrelated priority.
 const slots=[];
 base.queue.forEach((id,i)=>{
  if(!keep.has(id)&&Object.values(skills).includes(id))slots.push(i);
 });
 if(slots.length<4)return null;
 const count=base.nightlySlots?.length||0;
 const targets=[...new Set([...(base.nightlySkills||[]),...(base.nightlySlots||[]).map(i=>base.queue[i])])];
 return {slots,stories,targets,count};
}
function pick(plan,index,state,clock){
 const slot=plan?.slots.indexOf(index)??-1;
 if(slot<0)return null;
 const ms=clock.days[clock.day]?.ms||0;
 if(ms>=clock.goalMinutes*60000)return null;
 const left=plan.slots.length-slot,stories=plan.stories;
 // Move on early after a short set, reserving a changed example even for
 // a quick learner. Later sessions use the time already spent today.
 const warmup=plan.slots.length>=7?2:1;
 const block=ms>=17*60000||left===1?3:
  ms>=10*60000||slot>=warmup+2?2:
  ms>=5*60000||slot>=warmup?1:0;
 const attempts=k=>state.events.filter(e=>match(e,k));
 const last=k=>attempts(k).at(-1);
 // Start with the unfinished story type practised least recently in this
 // intervention. Return first to an assisted or missed example in the check.
 const order=stories.slice().sort((a,b)=>{
  const score=k=>block!==3?0:last(k)?.guided?0:last(k)&&L.independent(last(k))?2:1;
  const when=k=>last(k)?.focusBlock!=null?last(k).at:0;
  return score(a)-score(b)||when(a)-when(b);
 });
 const kind=block===0?'exchange':block===1?((last('multiply')?.at||0)>(last('divide')?.at||0)?'divide':'multiply'):order[0];
 const prev=last(kind);
 const guided=(block===0||block===2)&&(!prev||!L.independent(prev)&&!prev.guided);
 return {kind,skill:skills[kind],block,guided,label:labels[block]};
}
function generate(p,tier,random=Math.random){
 const int=(a,b)=>a+Math.floor(random()*(b-a+1));
 const {kind,skill}=p;
 // These are foundation or two-step problems, never tier 3 transfer credit.
 tier=Math.min(2,tier);
 const large=tier===2,story=['parts','packs','units'].includes(kind);
 let qtext,ans,help,steps,data={},misconceptions=[];
 switch(kind){
 case 'exchange':{
  const h=int(1,large?8:4),t=int(3,9),u=int(0,6),v=int(u+1,9),b=int(1,t-1);
  const x=h*100+t*10+u,y=(large?int(0,h-1)*100:0)+b*10+v;
  ans=x-y;qtext=`What is ${x} − ${y}?`;
  help='Exchange one ten for ten ones. How many tens are still there?';
  steps=[`Ones after exchanging one ten: ${u} + 10 = ${u+10}.`,`Tens left after the exchange: ${t} − 1 = ${t-1}.`,`${x} − ${y} = ${ans}.`];
  misconceptions=[{value:ans+10,tag:'calculation-slip',message:'You exchanged one ten. Cross it off in the tens column before subtracting.'}];
  break;
 }
 case 'multiply':case 'divide':{
  const n=int(large?11:3,large?32:9),m=int(3,9),total=n*m,mul=kind==='multiply';
  const expr=mul?`${n} × ${m}`:`${total} ÷ ${m}`;
  ans=mul?total:n;qtext=expr+' = ?';
  help=mul?'Split the first number into two parts you know.':`Which number times ${m} makes ${total}?`;
  steps=[`${expr} = ${ans}.`,mul?`Check: ${total} ÷ ${m} = ${n}.`:`Check: ${n} × ${m} = ${total}.`];
  break;
 }
 case 'packs':{
  const n=int(3,9),spare=int(1,n-1),per=int(large?13:4,large?59:12),packed=n*per,total=packed+spare;
  const [item,box]=random()<.5?['pencils','box']:['beads','bag'];
  qtext=`There are ${total} ${item}. ${spare} are left over after the rest are shared equally among ${n} ${box==='box'?'boxes':'bags'}. How many ${item} are in each ${box}?`;
  ans=per;help='Leave the spare items out before sharing equally.';
  steps=[`Number packed altogether: ${total} − ${spare} = ${packed}.`,`In each ${box}: ${packed} ÷ ${n} = ${ans}.`];
  misconceptions=[{value:packed,tag:'one-group',message:'That is all the packed items. How many belong in just one group?'}];
  break;
 }
 case 'parts':{
  const part=()=>int(large?105:12,large?320:46),a=part(),b=part(),candidate=part()+10,left=candidate===a+b?candidate+1:candidate,total=a+b+left;
  qtext=`A shop had ${total} buns. It sold ${a} before lunch and ${b} after lunch. How many buns were left?`;
  ans=left;data={whole:total,parts:[a,b],findWhole:false};
  help='Combine both sales first. The buns sold and the buns left make the whole.';
  steps=[`Buns sold altogether: ${a} + ${b} = ${a+b}.`,`Buns left: ${total} − ${a+b} = ${left}.`];
  break;
 }
 case 'units':{
  const times=large?3:2,one=int(large?101:8,large?480:32),total=one*(times+1);
  qtext=`Mei has ${times} times as many stickers as Sam. Together they have ${total} stickers. How many stickers does Mei have?`;
  ans=one*times;help='Sam has one unit. Count all the units, then check whose amount you need.';
  steps=[`Units in both shares: 1 + ${times} = ${times+1}.`,`Stickers in one unit: ${total} ÷ ${times+1} = ${one}.`,`Mei’s stickers: ${one} × ${times} = ${ans}.`];
  misconceptions=[{value:one,tag:'one-unit',message:'That is Sam’s share. How many of those shares does Mei have?'}];
  break;
 }
 default:throw Error('Unknown focus question');
 }
 return {skill,year:3,tier,kind:'key',topic:story?'Word problems':'Operations',title:story?'What do you need to find?':'Work it out',qtext,ans,help,steps,fact:steps.join(' '),phrase:qtext.replace('×','times').replace('÷','divided by').replace('−','minus').replace('= ?','equals what?'),signature:skill+'|'+qtext+'|'+ans,wordProblem:story,form:'bridge-'+kind,family:family(kind),data,misconceptions,focusBlock:p.block,guided:p.guided};
}
const api={plan,pick,generate,labels};
if(node)module.exports=api;else root.HanaFocus=api;
})(typeof globalThis==='undefined'?this:globalThis);
