/* Daily Maths time is independent of session length, answers and mastery.
 * Union visible work intervals so reloads, two tabs and older syncs cannot
 * multiply or erase credit. Only day totals go into the learning review. */
(() => {
'use strict';
const GOAL = 20 * 60000, KEY = 'hq_maths_clock_v1';
function day(at) {
  const d = new Date(at);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}
function append(ranges, from, to) {
  const last = ranges.at(-1);
  if (last && last[1] >= from) last[1] = Math.max(last[1], to);
  else ranges.push([from, to]);
}
function merge(a, b) {
  const days = {};
  for (const key of [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])]
    .filter(k => /^\d{4}-\d\d-\d\d$/.test(k)).sort().slice(-35)) {
    const ranges = [];
    const parts = [a?.[key], b?.[key]].filter(Array.isArray).flat()
      .filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isSafeInteger)
        && p[0] > 0 && p[1] > p[0] && p[1]-p[0] <= 26*3600000);
    for (const [from,to] of parts.sort((x,y) => x[0]-y[0])) append(ranges, from, to);
    if (ranges.length) days[key] = ranges;
  }
  return days;
}
function credit(days, from, to) {
  // Timer callbacks can straddle midnight. Use the device's calendar, even
  // on a 23- or 25-hour day, and never count time spent asleep or a clock jump.
  if (to <= from || to-from > 15000) return 0;
  const add = (key, start, end) => {
    if (start >= end) return;
    const ranges = days[key] ||= [];
    if (ranges.length && start < ranges.at(-1)[0]) days[key] = merge({[key]:ranges}, {[key]:[[start,end]]})[key];
    else append(ranges, start, end);
  };
  const today = day(to), start = new Date(to).setHours(0,0,0,0);
  if (from < start) add(day(from), from, start);
  add(today, Math.max(from, start), to);
  return to-from;
}
const total = ranges => (ranges || []).reduce((n,[a,b]) => n + b-a, 0);
function format(ms) {
  const seconds = Math.ceil(Math.max(0,ms)/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {day, credit, total, merge, format};
  return;
}

const $ = id => document.getElementById(id);
function read() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
let days = merge(read()), last = Date.now(), date = day(last);
let activity = null, item = null, counting = false, away = false, dirty = false;
let completed = total(days[date]) >= GOAL;
const done = () => total(days[day(Date.now())]) >= GOAL;
function save() {
  try {
    localStorage.setItem(KEY,JSON.stringify(days));
    $('mathsSaveWarning').hidden = true;
  } catch { $('mathsSaveWarning').hidden = false; }
}
function report() {
  return {goalMinutes:GOAL/60000, day:day(Date.now()),
    days:Object.fromEntries(Object.entries(days).map(([k,r]) => [k,{ms:total(r)}]))};
}
function paint(ms) {
  const left = format(GOAL-ms), met = ms >= GOAL;
  const label = met ? '20 min done' : left+' left';
  for (const el of document.querySelectorAll('[data-maths-left]')) {
    if (el.textContent !== label) el.textContent = label;
  }
  for (const el of document.querySelectorAll('[data-maths-time]')) {
    el.classList.toggle('met',met);
    el.style.setProperty('--maths-fill',Math.min(100,100*ms/GOAL)+'%');
  }
  $('mathsBar').hidden = !activity;
  $('thinkTime').hidden = !activity;
  $('mathsPause').textContent = met ? 'Finish for today' : 'Pause';
  $('mathsBarTitle').textContent = met ? 'Maths complete!' : 'Maths today';
  $('mathsSummaryTitle').textContent = met ? 'Maths complete!' : 'Maths today';
  $('summaryAgain').textContent = met ? 'Extra Maths' : 'Keep going →';
  $('summaryAgain').classList.toggle('primary',!met);
  $('summaryChinese').hidden = !met || !!window.FamilyChinese?.completed();
  if (activity === 'paper' && $('paperTime')) $('paperTime').textContent = Math.floor(item.elapsedMs/60000)+' min';
}
function update(next = activity, nextItem = item) {
  const now = Date.now(), today = day(now), rolled = today !== date, wasCounting = counting;
  if (counting) {
    const delta = credit(days,last,now);
    if (delta) {
      if (activity === 'question' && item) item.activeMs = (item.activeMs || 0)+delta;
      if (activity === 'paper') item.elapsedMs = (item.elapsedMs || 0)+delta;
      dirty = true;
    }
  }
  last = now;
  activity = next;
  item = nextItem;
  date = today;
  if (rolled) days = merge(days);
  // Quiet reading, audio, feedback and the Think pad all count without taps.
  counting = !!activity && !away && !document.hidden && $('parentPanel').style.display !== 'flex'
    && !document.querySelector('dialog[open]:not(#thinkDialog)');
  const ms = total(days[date]), changed = completed !== (ms >= GOAL);
  completed = ms >= GOAL;
  if (dirty && wasCounting) save();
  paint(ms);
  if (rolled || changed) {
    window.FamilyChinese?.repaint();
    window.HanaPlan?.renderHome();
  }
  // Reuse the normal, debounced family sync on breaks and milestones only.
  if (dirty && (!counting || changed || rolled)) {
    dirty = false;
    window.dispatchEvent(new Event('hana:learning-changed'));
    if (!document.hidden && typeof schedulePush === 'function') schedulePush();
  }
}
function accept(remote) {
  if (!remote) return;
  days = merge(days,remote);
  save();
  update();
}
const refresh = () => update();
window.HanaMathsClock = {set:update,refresh,done,report,merge,accept,cloud:()=>days};
function init() {
  const pause = $('mathsBreak');
  $('mathsPause').onclick = () => {
    refresh();
    if (done()) { $('dockHome').click(); return; }
    stopAllAudio();
    pause.showModal();
    refresh();
  };
  $('mathsResume').onclick = () => pause.close();
  $('mathsHome').onclick = () => { pause.close(); $('dockHome').click(); };
  const observer = new MutationObserver(refresh);
  observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
  observer.observe($('parentPanel'),{attributes:true,attributeFilter:['style']});
  document.addEventListener('visibilitychange',refresh,true);
  window.addEventListener('pagehide',()=>{away=true;refresh();});
  window.addEventListener('pageshow',()=>{away=false;days=merge(days,read());refresh();});
  window.addEventListener('storage',e=>{
    if (e.key !== KEY || !e.newValue) return;
    days=merge(days,read());
    refresh();
    window.HanaPlan?.renderHome();
  });
  document.addEventListener('huawen:return',refresh);
  refresh();
  setInterval(()=>{if (activity || date !== day(Date.now())) refresh();},1000);
}
document.addEventListener('DOMContentLoaded',init);
})();
