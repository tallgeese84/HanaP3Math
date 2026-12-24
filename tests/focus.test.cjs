const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../focus.js'),L=require('../learning.js'),S=require('../slips.js');
const day=86400000,now=Date.parse('2026-06-08T04:00:00Z');
const time=min=>({day:'today',days:{today:{ms:min*60000}},goalMinutes:20});
const base={unit:'u2',queue:['p3-addsub','p3-wppartwhole','p3-addsub','p3-wpcompare','p3-patterns','p3-addsub','p3-place','p3-addsub','p3-addsub','p3-addsub'],reviews:['p3-patterns','p3-place'],wordProblems:['p3-wpcompare']};
const event=(skill,i,extra={})=>({skill,id:skill+i,at:now-day*3+i,tier:1,correct:true,independent:false,tries:2,...extra});
function history(){
 return {events:[event('p3-addsub',0),event('p3-wptimes',1),...[2,3].flatMap(i=>[event('p3-wppartwhole',i),event('p3-muldiv',i,{family:'equal-packs',question:'Some counters were left over.'})])]};
}
test('target familiar skills only, keeping course reviews, saved repairs and question quota',()=>{
 const state=history(),fp=F.plan(base,state,now);
 assert.equal(F.plan(base,{events:[]},now),null);
 assert.equal(F.plan(base,state,now+15*day),null);
 assert.equal(F.plan({...base,unit:'u8'},state,now),null);
 assert.equal(F.plan({...base,status:{repairs:[{skill:'p3-addsub'}]}},state,now),null);
 for(const i of [3,4,6])assert.equal(F.pick(fp,i,state,time(18)),null);
 const kinds=[];
 for(let i=0;i<base.queue.length;i++){
  const p=F.pick(fp,i,state,time(0));if(!p)continue;
  const spec=F.generate(p,1);
  state.events.push({...event(spec.skill,i+10),family:spec.family,form:spec.form,focusBlock:p.block,guided:p.guided});
  kinds.push(p.kind);
  if(i===9)assert.equal(p.guided,false);
 }
 assert.deepEqual(kinds,['exchange','exchange','multiply','divide','packs','parts','packs']);
});
test('use elapsed active time at boundaries and retire support after independent recovery',()=>{
 const s=history(),p=F.plan(base,s,now);
 for(const [min,block] of [[0,0],[5,1],[10,2],[17,3]])assert.equal(F.pick(p,0,s,time(min)).block,block);
 assert.equal(F.pick(p,0,s,time(20)),null);
 for(const guided of [true,false]){
  for(const skill of ['p3-muldiv','p3-wppartwhole'])for(let i=0;i<4;i++)s.events.push(event(skill,20+i,{form:'bridge-packs',family:'equal-packs',at:now-2*day+i*day/2,independent:true,tries:0,guided}));
  assert.equal(!!F.plan(base,s,now),guided);
 }
});
test('checked working is valid arithmetic and a revealed step must be entered before moving on',()=>{
 for(const kind of ['exchange','parts','packs','units','multiply','divide'])for(const tier of [1,2,3])for(const r of [0,.24,.5,.81,.9999]){
  const spec=F.generate({kind,guided:true},tier,()=>r),steps=S.steps(spec);
  assert.ok(Number.isInteger(spec.ans)&&spec.ans>0);
  const last=spec.steps.filter(t=>!t.startsWith('Check:')).at(-1).split(' = ')[0].split(': ').at(-1);
  assert.equal(S.evaluate(last),spec.ans);
  if(kind==='multiply'||kind==='divide')continue;
  assert.equal(steps.length,['units','exchange'].includes(kind)?2:1);
  const check={...S.start(spec),required:true};
  for(const [i,v] of steps.entries()){
   assert.equal(S.submit(check,spec,'99999').status,'wrong');
   assert.equal(S.submit(check,spec,'99998').status,'shown');
   assert.equal(S.prompt(check,spec).index,i);
   assert.equal(S.submit(check,spec,String(v.value)).status,'right');
  }
  assert.equal(S.prompt(check,spec),null);
  const e={independent:true,correct:true,stepCheck:S.evidence(check)};
  assert.equal(L.independent(e),false);
 }
});
