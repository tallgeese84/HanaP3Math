const test = require('node:test');
const assert = require('node:assert/strict');
const {day,credit,total,merge,format} = require('../maths-clock.js');

test('daily work splits at local midnight, including a short or long DST day', () => {
  const original = process.env.TZ;
  try {
    for (const [zone,iso] of [['Asia/Singapore','2026-12-21T16:00:00Z'],
      ['America/Chicago','2026-03-09T05:00:00Z'],['America/Chicago','2026-11-02T06:00:00Z']]) {
      process.env.TZ = zone;
      const at = Date.parse(iso), days = {};
      assert.notEqual(day(at-1),day(at));
      credit(days,at-1350,at+650);
      assert.equal(total(days[day(at-1)]),1350);
      assert.equal(total(days[day(at)]),650);
      assert.equal(format(1200000-total(days[day(at)])),'20:00');
    }
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
});
test('replayed backups and overlapping tabs never inflate, shorten or replace work', () => {
  const d = '2026-12-21', t = new Date(2026,11,21,11).getTime();
  const a = {[d]:[[t,t+120000],[t+240000,t+300000]]};
  const b = {[d]:[[t+60000,t+180000],[t+400000,t+460000]]};
  const both = merge(a,b);
  assert.equal(total(both[d]),300000);
  assert.deepEqual(merge(b,a),both);
  assert.deepEqual(merge(both,a),both);
  assert.deepEqual(merge(both,both),both);
  assert.equal(total(a[d]),180000,'merge does not mutate a pending backup');
  assert.deepEqual(merge(both,{[d]:[null,[0,Infinity],[t+9000,t],'text'],bogus:[[1,4]]}),both);
});
test('suspension and wall clock changes cannot award a session', () => {
  const days={}, t=Date.now();
  credit(days,t,t+1200000);
  credit(days,t,t-1200000);
  assert.deepEqual(days,{});
  assert.equal(format(1),'0:01');
  assert.equal(format(-1),'0:00');
});
