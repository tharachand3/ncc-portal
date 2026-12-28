// Attendance ahead: the sums, who they are for, and that looking never changes a mark.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, dates, cadet, visitor, stop } from './helper.js';
import { outlook, percentOf, lookAhead } from '../src/forecast.js';

after(stop);
const now = dates.today();
const day = (n) => dates.addDays(now, n);

test('the fewest parades to attend is right, checked against trying every number', () => {
  for (let held = 0; held <= 24; held += 3) for (let attended = 0; attended <= held; attended++) for (let coming = 0; coming <= 12; coming += 2) for (const onDuty of [0, Math.min(2, coming)]) for (const min of [50, 75, 100]) {
    const o = outlook({ held, attended, coming, onDuty }, min);
    const free = coming - onDuty;
    const ok = Array.from({ length: free + 1 }, (_, x) => x).filter((x) => !(held + coming) || percentOf(attended + onDuty + x, held + coming) >= min);
    const say = JSON.stringify({ held, attended, coming, onDuty, min, o });
    assert.equal(o.must, ok.length ? ok[0] : null, say);
    if (o.must !== null) assert.equal(o.spare, free - o.must, say);
    else if (o.more) {
      assert.ok(percentOf(attended + coming + o.more, held + coming + o.more) >= min, say);
      assert.ok(percentOf(attended + coming + o.more - 1, held + coming + o.more - 1) < min, `one fewer is not enough ${say}`);
    }
  }
});
test('one parade missed can never become 100%', () => assert.deepEqual(outlook({ held: 4, attended: 3, coming: 2 }, 100), { best: 83, worst: 50, must: null, spare: 0, more: null }));

const parade = (d, { units = 1, batches = '', division = '', cancelled = 0, marked = null, kind = 'parade' } = {}) => Number(db.run('INSERT INTO activities (kind, title, date, start, end, units, batches, division, cancelled, marked_at) VALUES (?,?,?,?,?,?,?,?,?,?)', kind, 'Parade', d, '14:00', '18:00', units, batches, division, cancelled, marked).lastInsertRowid);
const a = cadet({ name: 'Asha Sw', batch: 2025, division: 'SW' });
const b = cadet({ name: 'Bala Sd', batch: 2025 });
const c = cadet({ name: 'Charu Old', batch: 2024 });
const past = [parade(day(-9), { units: 2, marked: 'x' }), parade(day(-6), { units: 2, marked: 'x' })];
for (const [who, marks] of [[a, 'PP'], [b, 'PA'], [c, 'AA']]) past.forEach((id, i) => db.run('INSERT INTO attendance VALUES (?,?,?)', id, who.id, marks[i]));
parade(day(2), { units: 2 }); parade(day(2), { units: 1 }); // two on one day, both count
parade(day(4), { batches: '2025', division: 'SW' });
parade(day(5), { cancelled: 1 }); parade(day(5), { kind: 'event' }); parade(day(-2)); parade(day(60));
const find = (list, who) => list.find((x) => x.id === who.id);

test('only parades that are planned, for that cadet and in time are counted', () => {
  const list = lookAhead({ to: day(30) });
  assert.deepEqual([a, b, c].map((x) => find(list, x).coming), [4, 3, 3]);
  assert.deepEqual([a, b, c].map((x) => [find(list, x).percent, find(list, x).best]), [[100, 100], [50, 71], [0, 43]]);
  assert.equal(find(list, a).must, 2);
  assert.deepEqual([find(list, b).must, find(list, b).more], [null, 1]);
  assert.equal(find(lookAhead({ to: day(30), extra: 1 }), b).must, 4, 'one more parade makes it possible');
  assert.deepEqual(lookAhead({ to: day(30), batch: 2025, division: 'SW' }).map((x) => x.id), [a.id]);
});
test('parades during a camp a cadet is selected for count as attended', () => {
  const k = db.run("INSERT INTO camps (type_id, name, start, end, reply_by) VALUES (1,'CATC',?,?,?)", day(1), day(3), now).lastInsertRowid;
  db.run("INSERT INTO camp_replies (camp_id, cadet_id, selection) VALUES (?,?,'selected')", k, a.id);
  const x = find(lookAhead({ to: day(30) }), a);
  assert.deepEqual([x.onDuty, x.must, x.worst], [3, 0, 88]);
  db.run('DELETE FROM camps WHERE id = ?', k);
});
test('the page shows it to the ANO only, and saves nothing', async () => {
  const before = JSON.stringify([db.all('SELECT * FROM attendance'), db.all('SELECT * FROM activities')]);
  const sir = await visitor('sir');
  const url = `/ano/register/ahead?to=${day(30)}`;
  const page = await sir.text(url);
  assert.match(page, /Asha Sw<\/a><small>SW, 2025<\/small><\/td><td class="n " data-label="Now">100%<\/td><td class="n " data-label="If they attend all">100%<\/td><td><span class="tag good">Must attend 2 of 4<\/span>/);
  assert.match(page, /Bala Sd.*?<span class="tag bad">Needs 1 more parade<\/span>/s);
  assert.ok(page.indexOf('Charu Old') < page.indexOf('Bala Sd') && page.indexOf('Bala Sd') < page.indexOf('Asha Sw'), 'the most serious comes first');
  assert.ok(page.includes('1 earlier parade without attendance is not counted'));
  assert.ok((await sir.text('/ano/register')).includes('/ano/register/ahead?batch='));
  for (const q of ['?to=9999-12-31', '?to=0000-01-01', '?extra=-5', '?extra=1e9', '?batch=x&division=y']) assert.equal((await sir.get(`/ano/register/ahead${q}`)).status, 200, q);
  assert.equal((await sir.post('/ano/register/ahead', {})).status, 404);
  assert.equal((await (await visitor(a.reg_no)).get(url)).status, 302);
  assert.equal(JSON.stringify([db.all('SELECT * FROM attendance'), db.all('SELECT * FROM activities')]), before);
});
