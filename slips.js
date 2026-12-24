/* Calculation slips versus modelling errors, and step-by-step working checks.
 * A slip is a wrong answer whose plan was probably right: one column is off
 * (a missed regroup, a wrong fact or swapped digits). The app answers a slip
 * with "check this column", not with a lesson about the model.
 * Pure functions: no DOM, storage, network or learner identity. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.HanaSlips=factory();})(typeof globalThis==='undefined'?this:globalThis,function(){
'use strict';
const PLACES=['ones','tens','hundreds','thousands','ten thousands','hundred thousands'];
// Tags that say nothing about the model. Any other tag names a specific
// misunderstanding and is treated as a modelling error.
const GENERIC=new Set(['calculation-slip','extra-digit','missing-digit','check-steps','check-method','whole-vs-part','fraction-check','measure-choice','time-units','read-data','format','same-answer']);
const digits=n=>String(n).split('').reverse().map(Number);
const whole=(v,scale)=>{const n=Math.round(Number(v)*scale);return Number.isFinite(n)&&Math.abs(Number(v)*scale-n)<1e-6?n:NaN;};
// Compare a response with the expected answer. Returns null when the two are
// equal, not comparable or too far apart to call a slip. Answers below 100 are
// never classified: with small numbers a near miss is usually a different idea.
function near(response,answer,{dec=false}={}){
 const scale=dec?1000:1,r=whole(response,scale),a=whole(answer,scale);
 if(!Number.isFinite(r)||!Number.isFinite(a)||r<0||a<100||r===a)return null;
 const rs=String(r),as=String(a);
 if(rs.length===as.length+1&&rs.startsWith(as))return {tag:'extra-digit',kind:'typing',places:[]};
 if(as.length===rs.length+1&&rs.length>=2&&(as.startsWith(rs)||as.endsWith(rs)))return {tag:'missing-digit',kind:'typing',places:[]};
 if(rs.length!==as.length)return null;
 const rd=digits(r),ad=digits(a),differ=rd.map((d,i)=>d!==ad[i]?i:-1).filter(i=>i>=0);
 if(differ.length===2&&differ[1]===differ[0]+1&&rd[differ[0]]===ad[differ[1]]&&rd[differ[1]]===ad[differ[0]])return {tag:'calculation-slip',kind:'swap',places:differ};
 const d=Math.abs(r-a),top=as.length;
 // One or two regrouping slips move the answer by ±10^p (±10^q).
 for(let p=0;p<top;p++){
  if(d===10**p||d===2*10**p)return {tag:'calculation-slip',kind:'regroup',places:[p]};
  for(let q=0;q<p;q++)if(d===10**p+10**q||d===10**p-10**q)return {tag:'calculation-slip',kind:'regroup',places:[q,p]};
 }
 if(differ.length===1)return {tag:'calculation-slip',kind:'digit',places:differ};
 return null;
}
const placeNames=places=>places.map(p=>PLACES[p]).filter(Boolean);
function columns(slip,{money=false,dec=false}={}){
 if(!slip||money||dec||!slip.places.length)return 'each column';
 const n=placeNames(slip.places);return n.length===2?`the ${n[0]} and ${n[1]} columns`:`the ${n[0]} column`;
}
function message(slip,shown,opt={}){
 if(!slip)return '';
 if(slip.tag==='extra-digit')return `${shown} has one digit too many. Check what you typed.`;
 if(slip.tag==='missing-digit')return `${shown} looks like it is missing a digit. Check what you typed.`;
 if(slip.kind==='swap')return `${shown} is very close. Two digits look swapped. Check ${columns(slip,opt)}.`;
 return `${shown} is very close, so your plan looks right. Check ${columns(slip,opt)} again${slip.kind==='regroup'?'. Did you regroup?':'.'}`;
}
const first=e=>Array.isArray(e?.attempts)?e.attempts[0]:null;
// clean: right first time · slip: plan right, calculation off · model: a named
// misunderstanding · other: wrong for a reason the numbers do not show.
function kind(e){
 const a=first(e);if(!e||e.manual||!a)return 'unknown';
 if(a.correct)return 'clean';
 if(['calculation-slip','extra-digit','missing-digit'].includes(a.feedback))return 'slip';
 if(a.feedback&&!GENERIC.has(a.feedback))return 'model';
 return near(a.response,e.answer,{dec:typeof e.answer==='number'&&!Number.isInteger(e.answer)})?'slip':'other';
}
// She found and fixed her own slip on the next try, with no hint, reveal,
// lesson, prompt or worked step. Not an independent answer, and not a sign
// that the idea needs re-teaching either.
const unaided=e=>!e.hints&&!e.lessonHelp&&!e.repeated&&e.confidence!=='guess'&&!e.wordSupport?.used&&!e.stepCheck?.used&&!e.stepCheck?.shown&&!e.guided;
function selfCorrected(e){return !!e&&kind(e)==='slip'&&e.correct!==false&&!e.revealed&&!e.manual&&e.tries===1&&unaided(e);}
// The plan was right and no teaching help was used, however the question
// ended. The model does not need re-teaching after one of these.
function slipOnly(e){return !!e&&kind(e)==='slip'&&!e.manual&&unaided(e);}
const modelOk=e=>{const k=kind(e);return k==='clean'||k==='slip';};
// Recent mistakes on one skill, for the parent view and the nightly review.
function mix(events,limit=12){
 const out={slip:0,model:0,other:0,total:0};
 for(const e of (events||[]).filter(e=>e&&!e.manual&&first(e)&&!first(e).correct).slice(-limit)){const k=kind(e);if(k in out)out[k]++;out.total++;}
 return out;
}

/* ---------- worked steps ---------- */
const NUMBER=/^(\$)?(\d[\d  ]*(?:\.\d+)?)(?:\s*(cm²|m²|cm|ml|kg|km|m|g|ℓ|min))?$/;
const num=s=>Number(String(s).replace(/[  \s]/g,''));
// Tiny arithmetic evaluator for "12 × (3 + 4)" style expressions; anything
// else returns NaN, so a step is only verified when it is plain arithmetic.
function evaluate(text){
 const t=String(text).replace(/\$/g,'').replace(/[  ]/g,'').replace(/−/g,'-').replace(/×/g,'*').replace(/÷/g,'/').replace(/\s+/g,'');
 if(!t||!/^[\d.()+\-*/]+$/.test(t))return NaN;
 let i=0;
 const atom=()=>{if(t[i]==='('){i++;const v=sum();if(t[i]!==')')return NaN;i++;return v;}const m=/^\d+(?:\.\d+)?/.exec(t.slice(i));if(!m)return NaN;i+=m[0].length;return Number(m[0]);};
 const product=()=>{let v=atom();while(t[i]==='*'||t[i]==='/'){const op=t[i++],w=atom();v=op==='*'?v*w:v/w;}return v;};
 const sum=()=>{let v=product();while(t[i]==='+'||t[i]==='-'){const op=t[i++],w=product();v=op==='+'?v+w:v-w;}return v;};
 const v=sum();return i===t.length?v:NaN;
}
// Intermediate results a child should be able to state before the final
// answer. Parsed from the question's own worked steps, so every generated
// question gets a check without separate authoring. The final answer and
// values simply restated from the question are never asked.
function steps(spec){
 if(!spec||spec.kind!=='key'||spec.sourceId||!Array.isArray(spec.steps))return [];
 const given=new Set((String(spec.qtext||'').match(/\d[\d  ]*(?:\.\d+)?/g)||[]).map(num));
 const answer=spec.money?Number(spec.ans)/100:Number(spec.ans),out=[];
 for(const raw of spec.steps){
  const s=String(raw).trim().replace(/\.$/,''),at=s.lastIndexOf('=');if(at<0)continue;
  const m=NUMBER.exec(s.slice(at+1).trim());if(!m)continue;
  const lhs=s.slice(0,at).trim(),cut=lhs.indexOf(': '),value=num(m[2]);
  // Several results in one sentence, or a closing check, are not single steps.
  if(!Number.isFinite(value)||lhs.includes(';')||/^check\b/i.test(lhs))continue;
  let label=cut>0?lhs.slice(0,cut).trim():'',expr=cut>0?lhs.slice(cut+2).trim():lhs;
  if(/[+−×÷]/.test(expr)&&!Number.isFinite(evaluate(expr))){
   // "1 unit = 96 ÷ 4" or "At the end each has 640 ÷ 2": split words from the sum.
   const eq=expr.lastIndexOf('='),digit=expr.search(/[\d$(]/);
   const tail=eq>=0?expr.slice(eq+1).trim():digit>0?expr.slice(digit).trim():'',head=eq>=0?expr.slice(0,eq).trim():digit>0?expr.slice(0,digit).trim():'';
   if(!Number.isFinite(evaluate(tail)))continue;
   label=label||head;expr=tail;
  }
  const operator=/[+−×÷]/.test(expr);
  if(operator?Math.abs(evaluate(expr)-value)>1e-6:(!label||given.has(value)||/\b(units?|parts?)$/.test(expr)))continue;
  if(Math.abs(value-answer)<1e-9)continue;
  out.push({label,expr,value,money:!!m[1],dec:!m[1]&&m[2].includes('.'),unit:m[3]||''});
 }
 return out.slice(0,3);
}
const show=step=>(step.money?'$'+step.value.toFixed(2):String(step.value))+(step.unit?' '+step.unit:'');
function start(spec){return steps(spec).length?{version:1,stage:0,tries:0,shown:false,log:[]}:null;}
function prompt(state,spec){
 const list=steps(spec),step=list[state?.stage];if(!step)return null;
 // First ask for the sub-goal alone; show the calculation after a miss.
 const bare=state.tries===0&&step.label;
 return {index:state.stage,count:list.length,text:bare?`${step.label} = ?`:`${step.label?step.label+': ':''}${step.expr} = ?`,money:step.money,dec:step.dec,unit:step.unit};
}
function submit(state,spec,text,at=Date.now()){
 const list=steps(spec),step=list[state?.stage];if(!step)return {status:'done',message:''};
 const t=String(text??'').trim().replace(/^\$/,'');
 if(!(step.money?/^\d+(?:\.\d{1,2})?$/:step.dec?/^\d+(?:\.\d{1,3})?$/:/^\d+$/).test(t))return {status:'format',message:step.money?'Type the amount in dollars and cents.':'Type a number for this step.'};
 const value=Number(t),correct=Math.abs(value-step.value)<1e-9,last=state.stage+1>=list.length;
 state.tries++;
 if(correct){
  state.log.push({step:state.stage,tries:state.tries,correct:true,shown:false,at});state.stage++;state.tries=0;
  return {status:'right',message:`✓ ${step.label||'That step'} is right: ${show(step)}. ${last?'Now use it to finish the question.':'Next step.'}`};
 }
 if(state.tries>=2&&state.required){
  if(state.tries===2)state.log.push({step:state.stage,tries:2,correct:false,shown:true,at});
  state.shown=true;
  return {status:'shown',message:`Here is that step: ${step.expr} = ${show(step)}. Type the result to use it.`};
 }
 if(state.tries>=2){
  state.log.push({step:state.stage,tries:state.tries,correct:false,shown:true,at});state.stage++;state.tries=0;state.shown=true;
  return {status:'shown',message:`Here is that step: ${step.expr} = ${show(step)}. Compare it with your working. ${last?'Now finish the question.':'Next step.'}`};
 }
 const scale=step.money?100:1,slip=near(Math.round(value*scale),Math.round(step.value*scale),{dec:step.dec});
 return {status:'wrong',message:slip?`The slip is in this step. ${message(slip,t,{money:step.money,dec:step.dec})}`:'This step is not right yet. Here is the calculation to try.'};
}
// What is saved with the answer: which step slipped, never the working itself.
function evidence(state){
 if(!state||!Array.isArray(state.log)||!state.log.length&&!state.tries)return null;
 return {version:1,used:true,shown:!!state.shown,stage:Math.max(0,Math.min(3,state.stage|0)),log:state.log.slice(0,6).filter(x=>x&&Number.isInteger(x.step)&&Number.isInteger(x.tries)).map(x=>({step:x.step,tries:Math.min(9,x.tries),correct:!!x.correct,shown:!!x.shown,at:Number.isFinite(x.at)?x.at:0}))};
}
return {PLACES,near,columns,message,kind,selfCorrected,slipOnly,modelOk,mix,evaluate,steps,start,prompt,submit,evidence};
});
