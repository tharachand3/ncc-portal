import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, dates, rules, cadet, visitor, stop } from './helper.js';
import { readDate, readParades } from '../public/typed-dates.js';

after(stop);
const now = dates.today();
const day = (n) => dates.addDays(now, n);
const sir = await visitor('sir');
const batch = rules.joiningBatch();
const sheet = (rows, who = sir) => {
  const f = { batch };
  for (const [d, list] of Object.entries(rows)) list.forEach((x, i) => { for (const k of ['id', 'name', 'course', 'section', 'reg_no', 'drop']) if (k !== 'drop' || x.drop) f[`${k}_${d}${i}`] = x[k] ?? ''; });
  return who.post('/ano/cadets/sheet', f);
};

test('dates are read the way people type them', () => {
  const t = '2026-12-22';
  for (const s of ['8 aug', '8 August', 'aug 8', '8/8', '08-08', '8.8.26', '0808', 'Sat, 8 Aug 2026', '8th aug', '2026-08-08', '8aug']) assert.equal(readDate(s, t), '2026-08-08', s);
  assert.equal(readDate('12 jan', t), '2027-01-12');
  assert.equal(readDate('5 aug', t, true), null);
  assert.equal(readDate('5/8/2006', t, true), '2006-08-05');
  for (const s of ['31 feb', 'hello', '8 xyz', '99/99', '8 marble']) assert.equal(readDate(s, t), null, s);
});
test('a semester of parades can be typed in one line', () => {
  const sem = { year: 2026, from: 7, to: 12 };
  const r = readParades('8 aug, 12 aug 2-6, 15 to 17 aug, 22, 23 2-6, 30 aug - 1 sep 4-6', sem);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.days.map((d) => `${d.date.slice(5)} ${d.start || ''}`.trim()), ['08-08', '08-12 14:00', '08-15', '08-16', '08-17', '08-22', '08-23 14:00', '08-30 16:00', '08-31 16:00', '09-01 16:00']);
  assert.deepEqual(readParades('2-6 aug', sem).days.length, 5);
  assert.equal(readParades('2-6 aug 2-6', sem).days[0].start, '14:00');
  for (const bad of ['8 feb', '32 aug', '5', 'x']) assert.equal(readParades(bad, sem).problems.length, 1, bad);
});
test('names sheet: add without numbers, replace a dropout, then add numbers', async () => {
  assert.equal((await sheet({ SD: [{ name: 'Arun K', course: 'CSE' }, { name: 'Bala S', course: 'ECE', section: 'B' }], SW: [{ name: 'Devi R' }, {}] })).status, 303);
  const list = () => db.all('SELECT * FROM cadets WHERE batch = ? AND active = 1 ORDER BY id', batch);
  let [a, b, d] = list();
  assert.deepEqual([a.reg_no, a.division, b.section, d.division], [null, 'SD', 'B', 'SW']);
  assert.match(a.temp_id, new RegExp(`^NCC${batch}-\\d{3}$`));
  await sheet({ SD: [{ ...a, drop: 1 }, b, { name: 'Chandru M' }], SW: [d] });
  assert.deepEqual(list().map((c) => c.name), ['Bala S', 'Devi R', 'Chandru M']);

  const made = await (await sir.post('/ano/cadets/logins')).text();
  const temp = made.match(/Bala S<\/td><td><small[^>]*>Username<\/small>([^<]+)<\/td><td><small[^>]*>Temporary password<\/small><code>([^<]+)/);
  assert.equal(temp[1], b.temp_id);
  const c = list()[2];
  const wrong = await sheet({ SD: [{ ...b, reg_no: `TN${batch}SWIA0001` }, { ...c, reg_no: `TN${batch}SDIA0002`, name: 'Changed' }], SW: [d] });
  assert.equal(wrong.status, 400);
  assert.match(await wrong.text(), /SD, row 1: .*SW number/);
  assert.equal(rules.cadetById(c.id).name, 'Chandru M');
  const [r1, r2] = [`TN${batch}SDIA0001`, `TN${batch}SDIA0002`];
  assert.equal((await sheet({ SD: [{ ...b, reg_no: r1.toLowerCase() }, { ...c, reg_no: r2 }], SW: [d] })).status, 303);
  assert.equal((await sheet({ SD: [{ ...b, reg_no: r2 }, { ...c, reg_no: r1 }], SW: [d] })).status, 303, 'numbers can be swapped');
  assert.equal(rules.cadetById(b.id).reg_no, r2);
  assert.equal((await visitor(b.temp_id, temp[2])).login.status, 303, 'old temporary ID still works');
  assert.equal((await visitor(r2, temp[2])).login.status, 303, 'new number works');
  assert.equal((await sheet({ SD: [{ name: 'bala s', course: 'ECE' }], SW: [] })).status, 400, 'the same person is not added twice');
  for (const u of ['/ano/ranks', '/ano/register', '/ano/cadets', `/ano/cadets/${d.id}`, '/ano']) assert.equal((await sir.get(u)).status, 200, u);
});
test('planner saves many days at once and skips days already there', async () => {
  const send = (p) => sir.post('/ano/schedule/plan', { p, title: 'Parade', selected_only: 0, division: '' });
  await send([`${day(2)}|16:00`, `${day(3)}|14:00`]);
  await send([`${day(3)}|14:00`, `${day(4)}|16:00`]);
  assert.deepEqual(db.all('SELECT date, units FROM activities ORDER BY date').map((a) => [a.date, a.units]), [[day(2), 1], [day(3), 2], [day(4), 1]]);
  assert.equal((await send(['rubbish|16:00'])).status, 400);
});
test('a cadet selected for a camp starts as OD on those days', async () => {
  const c = cadet({ name: 'Camp Goer' });
  const id = db.run("INSERT INTO activities (kind, title, date, start, end) VALUES ('parade','P',?,'16:00','18:00')", now).lastInsertRowid;
  const k = db.run("INSERT INTO camps (type_id, name, start, end, reply_by) VALUES (1,'CATC Trichy',?,?,?)", day(-2), day(2), day(-3)).lastInsertRowid;
  db.run("INSERT INTO camp_replies (camp_id, cadet_id, selection) VALUES (?,?,'selected')", k, c.id);
  const page = await sir.text(`/ano/schedule/${id}/attendance`);
  assert.match(page, new RegExp(`name="c${c.id}" value="OD" checked`));
  assert.ok(page.includes('At CATC Trichy'));
});
test('a helper can do only the work given, only until the date, and it is listed', async () => {
  const c = cadet({ name: 'Cuo One' });
  const v = await visitor(c.reg_no);
  const act = db.get('SELECT id FROM activities WHERE date = ?', now).id;
  const pages = { schedule: '/ano/schedule/plan', attendance: `/ano/schedule/${act}/attendance`, names: '/ano/cadets/sheet' };
  const can = async () => { const o = {}; for (const [k, u] of Object.entries(pages)) o[k] = (await v.get(u)).status === 200; return o; };
  assert.deepEqual(await can(), { schedule: false, attendance: false, names: false });
  await sir.post('/ano/helpers', { cadet: c.id, tasks: ['schedule'], days: 6 });
  assert.deepEqual(await can(), { schedule: true, attendance: false, names: false });
  assert.equal((await v.get(`/ano/schedule/${act}/Attendance/`)).status, 302);
  assert.equal((await v.post(pages.attendance, { [`c${c.id}`]: 'P' })).headers.get('location'), '/');
  assert.equal(db.get('SELECT 1 FROM attendance WHERE activity_id = ?', act), undefined);
  await v.post('/ano/schedule/plan', { p: `${day(9)}|16:00`, title: 'By helper', selected_only: 0, division: '' });
  assert.ok((await sir.text('/ano/helpers')).includes('Cuo One: 1 parade added.'));
  await sir.post('/ano/helpers', { cadet: c.id, tasks: ['attendance', 'names'], days: 0 });
  assert.deepEqual(await can(), { schedule: false, attendance: true, names: true });
  for (const u of ['/ano', '/ano/cadets', `/ano/cadets/${c.id}`, '/ano/helpers', '/ano/settings', '/ano/ranks', '/ano/register', '/ano/cadets/template.xlsx', '/ano/camps', '/ano/announcements']) assert.equal((await v.get(u)).status, 302, u);
  assert.equal((await v.post('/ano/helpers', { cadet: c.id, tasks: 'schedule', days: 29 })).headers.get('location'), '/');
  const row = db.get('SELECT * FROM cadets WHERE batch = ? AND active = 1 AND division = ?', batch, 'SD');
  await sheet({ SD: [{ ...row, drop: 1 }], SW: [] }, v);
  assert.equal(rules.cadetById(row.id).active, 1, 'only the ANO can drop a cadet');
  db.run('UPDATE helpers SET until = ? WHERE cadet_id = ?', day(-1), c.id);
  assert.deepEqual(await can(), { schedule: false, attendance: false, names: false });
});

test('the register shows percentages, and marks can be corrected there by the ANO only', async () => {
  const c = cadet({ name: 'Reg Ister' });
  const id = Number(db.run("INSERT INTO activities (kind, title, date, start, end, units, marked_at) VALUES ('parade', 'Parade', ?, '14:00', '18:00', 2, 'x')", day(-1)).lastInsertRowid);
  db.run('INSERT INTO attendance VALUES (?,?,?)', id, c.id, 'A');
  const q = `batch=${c.batch}&division=&from=${day(-3)}&to=${now}`;
  assert.match(await sir.text(`/ano/register?${q}`), /Reg Ister<\/a><strong class="low">0%/);
  const key = `m${id}_${c.id}`;
  const status = () => db.get('SELECT status s FROM attendance WHERE activity_id = ? AND cadet_id = ?', id, c.id).s;
  const res = await sir.post('/ano/register', { batch: c.batch, division: '', from: day(-3), to: now, [key]: 'P' });
  assert.equal(res.status, 303);
  assert.equal(status(), 'P');
  assert.match(await sir.text(`/ano/register?${q}`), /Reg Ister<\/a><strong class="">100%/);
  await sir.post('/ano/register', { [key]: 'X' });
  await (await visitor(c.reg_no)).post('/ano/register', { [key]: 'A' });
  assert.equal(status(), 'P');
  // A cadet added after the day was marked has nothing chosen, so saving again does not mark them present.
  const late = cadet({ name: 'Came Later' });
  const roll = await sir.text(`/ano/schedule/${id}/attendance`);
  assert.ok(roll.includes('Came Later') && !new RegExp(`name="c${late.id}" value="\\w+" checked`).test(roll));
});

test('a helper can be given 1, 2 or 3 days', async () => {
  const c = cadet({ name: 'Short Help' });
  for (const n of [0, 1, 2]) {
    await sir.post('/ano/helpers', { cadet: c.id, tasks: ['names'], days: n });
    assert.equal(db.get('SELECT until FROM helpers WHERE cadet_id = ?', c.id).until, day(n));
  }
  await sir.post('/ano/helpers', { cadet: c.id, tasks: ['names'], days: 5 });
  assert.equal(db.get('SELECT until FROM helpers WHERE cadet_id = ?', c.id).until, day(2));
});

test('the ANO can create named points, use them for an event, and retire them without losing points', async () => {
  const c = cadet({ name: 'Blood Donor', batch: 2024 });
  const save = (more) => {
    const f = { ...Object.fromEntries(Object.entries(db.settings()).map(([k, v]) => [k, String(v)])), ...more };
    for (const t of db.campTypes()) { f[`camp_name${t.id}`] = t.name; f[`camp_points${t.id}`] = t.points; }
    for (const k of db.pointKinds()) { f[`kind_name${k.id}`] ??= k.name; f[`kind_points${k.id}`] ??= k.points; }
    return sir.post('/ano/settings', f);
  };
  assert.equal((await save({ kind_name_new: ['Blood donation', 'Tree planting', ''], kind_points_new: ['3', '2', ''] })).status, 303);
  const [blood, tree] = db.pointKinds();
  assert.deepEqual([blood.name, blood.points, tree.name], ['Blood donation', 3, 'Tree planting']);
  await save({ kind_name_new: 'blood donation', kind_points_new: '9' });
  await save({ kind_name_new: 'No points given', kind_points_new: '' });
  assert.equal(db.pointKinds().length, 2);

  assert.match(await sir.text(`/ano/schedule/new?kind=event&from=${now}`), /Blood donation \(3 points\)/);
  const event = { kind: blood.id, title: 'Donation drive', days: now, [`start_${now}`]: '09:00', [`end_${now}`]: '12:00', selected_only: 1, cadets: c.id, division: '' };
  assert.equal((await sir.post('/ano/schedule', event)).status, 303);
  assert.equal((await sir.post('/ano/schedule', { ...event, kind: 999 })).status, 400);
  const a = db.get("SELECT * FROM activities WHERE title = 'Donation drive'");
  assert.deepEqual([a.kind, a.point_id], ['event', blood.id]);
  await sir.post(`/ano/schedule/${a.id}/attendance`, { [`c${c.id}`]: 'P' });
  assert.deepEqual([rules.pointsOf(c.id).total, rules.pointsOf(c.id).extraPoints], [3, 3]);
  assert.ok((await sir.text('/ano/ranks?batch=2024')).includes('Blood donation (3 pts)'));
  assert.match(await sir.text(`/ano/cadets/${c.id}`), /<th>Blood donation<\/th>/);
  assert.match(await sir.text('/ano/schedule'), /Blood donation/);

  await save({ [`kind_points${blood.id}`]: '5' });
  assert.equal(rules.pointsOf(c.id).total, 5);
  await save({ kind_remove: [String(blood.id), String(tree.id)] });
  assert.deepEqual(db.pointKinds().map((k) => [k.name, k.active]), [['Blood donation', 0]]);
  assert.equal(rules.pointsOf(c.id).total, 5);
  // An old event keeps its points when only its title is edited.
  assert.equal((await sir.post(`/ano/schedule/${a.id}/edit`, { kind: blood.id, title: 'Blood camp', date: now, start: '09:00', end: '12:00', units: 1, selected_only: 1, cadets: c.id, division: '' })).status, 303);
  assert.equal(rules.pointsOf(c.id).total, 5);
  for (const u of ['/ano/settings', '/ano/camps', '/ano', '/ano/cadets?show=need', '/ano/register']) assert.equal((await sir.get(u)).status, 200, u);
});

test('a camp type can be removed: an unused one goes, a used one keeps its points', async () => {
  const c = cadet({ name: 'Old Camper' });
  const add = (n) => Number(db.run('INSERT INTO camp_types (name, points) VALUES (?, 15)', n).lastInsertRowid);
  const [usedType, freeType] = [add('Used type'), add('Free type')];
  db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,?,'x','2025-01-01','2025-01-05')", c.id, usedType);
  const f = Object.fromEntries(Object.entries(db.settings()).map(([k, v]) => [k, String(v)]));
  for (const t of db.campChoices()) { f[`camp_name${t.id}`] = t.name; f[`camp_points${t.id}`] = t.points; }
  assert.equal((await sir.post('/ano/settings', { ...f, camp_remove: db.campChoices().map((t) => t.id) })).status, 400, 'one type must stay');
  assert.equal((await sir.post('/ano/settings', { ...f, camp_remove: [usedType, freeType] })).status, 303);
  assert.ok(!db.campTypes().some((t) => t.id === freeType) && !db.campChoices().some((t) => t.id === usedType));
  assert.equal(rules.pointsOf(c.id).campPoints, 15);
  assert.ok(!(await sir.text('/ano/camps/new')).includes('Used type'));
  assert.ok((await sir.text(`/ano/ranks?batch=${c.batch}`)).includes('Used type (15 pts)'));
});

test('the register can show the semester,the full year, an earlier year and all years', async () => {
  const c = cadet({ name: 'Long Record', batch: batch - 1 });
  const m = String(db.settings().year_start_month).padStart(2, '0');
  for (const d of [`${batch - 1}-${m}-20`, `${batch}-${m}-01`]) {
    const id = db.run("INSERT INTO activities (kind, title, date, start, end, marked_at) VALUES ('parade', 'Parade', ?, '16:00', '18:00', 'x')", d).lastInsertRowid;
    db.run('INSERT INTO attendance VALUES (?,?,?)', id, c.id, 'P');
  }
  const first = await sir.text(`/ano/register?batch=${batch - 1}`);
  const links = Object.fromEntries([...first.matchAll(/<a href="(\?batch=[^"]+)"[^>]*>([^<]+)<\/a>/g)].map((x) => [x[2], x[1].replaceAll('&amp;', '&')]));
  assert.deepEqual(Object.keys(links), ['Last 60 days', 'This semester', 'This full year', 'Year 1', 'All years']);
  const total = async (t) => { const p = await sir.text(`/ano/register${links[t]}`); assert.match(p, new RegExp(`aria-current="page">${t}<`)); return Number(/Long Record<[\s\S]*?<strong>(\d+)<\/strong> of/.exec(p)[1]); };
  assert.deepEqual([await total('This full year'), await total('Year 1'), await total('All years')], [1, 1, 2]);
});
