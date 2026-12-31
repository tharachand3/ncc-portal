// Small bugs found by asking "what if": two parades on a day, a wrong address, a cadet who has left, a short year.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { db, dates, cadet, visitor, filled, stop } from './helper.js';

after(stop);
const sir = await visitor('sir');
const parade = (d, start, units, batches = '') => Number(db.run("INSERT INTO activities (kind, title, date, start, end, units, batches) VALUES ('parade','Parade',?,?,'18:00',?,?)", d, start, units, batches).lastInsertRowid);

test('the planner counts every parade of a day, not only the last one', async () => {
  const [a] = [parade('2031-08-08', '14:00', 2, '2024'), parade('2031-08-08', '16:00', 1, '2025')];
  const page = await sir.text('/ano/schedule/plan?sem=2031-7');
  assert.match(page, /August 2031 <span data-had="3">3 parades/);
  assert.match(page, /data-already="3"/);
  assert.match(page, new RegExp(`month=2031-08#a${a}" aria-label="[^"]*2 parades on the schedule">8<i>2-6</i><em>\\+1</em>`));
});
test('editing an event or an announcement keeps the cadets who have left since', async () => {
  const [a, b, c] = [cadet({ name: 'Stays' }), cadet({ name: 'Has Left' }), cadet({ name: 'Is New' })];
  const event = Number(db.run("INSERT INTO activities (kind, title, date, start, end, selected_only) VALUES ('event','Rally','2026-01-05','08:00','10:00',1)").lastInsertRowid);
  const news = Number(db.run("INSERT INTO announcements (title, body, selected_only, created_at) VALUES ('Dress','White',1,'2026-01-05')").lastInsertRowid);
  for (const x of [a, b]) {
    db.run('INSERT INTO activity_cadets VALUES (?,?)', event, x.id);
    db.run('INSERT INTO announcement_cadets VALUES (?,?)', news, x.id);
  }
  db.run('UPDATE cadets SET active = 0 WHERE id = ?', b.id);
  const lists = () => [['activity_cadets', 'activity_id', event], ['announcement_cadets', 'announcement_id', news]].map(([t, k, id]) => db.all(`SELECT cadet_id id FROM ${t} WHERE ${k} = ? ORDER BY cadet_id`, id).map((x) => x.id));
  const pages = [`/ano/schedule/${event}/edit`, `/ano/announcements/${news}/edit`];
  for (const url of pages) {
    const page = await sir.text(url);
    assert.ok(!page.includes('Has Left'), 'the page lists current cadets only');
    assert.equal((await sir.post(url, filled(page, 'Save changes'))).status, 303);
  }
  assert.deepEqual(lists(), [[a.id, b.id], [a.id, b.id]]);
  for (const url of pages) await sir.post(url, filled(await sir.text(url), 'Save changes', { cadets: [b.id, c.id] }));
  assert.deepEqual(lists(), [[b.id, c.id], [b.id, c.id]], 'only what was changed on the page is changed');
});
test('letters in place of a number in the address open no one', async () => {
  cadet();
  for (const id of ['abc', '0', '-1', '99999']) assert.equal((await sir.get(`/ano/cadets/${id}`)).status, 404, id);
  const now = db.get('SELECT COUNT(*) n FROM cadets WHERE active = 1').n;
  assert.equal((await sir.post('/ano/cadets/abc/end', { why: 'left', on: dates.today() })).status, 404);
  assert.equal(db.get('SELECT COUNT(*) n FROM cadets WHERE active = 1').n, now);
});
test('an SD number is refused for an SW cadet in every form', async () => {
  const c = cadet({ name: 'Wing', division: 'SW', reg_no: 'TN2024SWIA0901' });
  for (const [url, name] of [['/ano/cadets/new', 'Another'], [`/ano/cadets/${c.id}/edit`, 'Wing']]) {
    const res = await sir.post(url, { name, division: 'SW', batch: 2024, reg_no: 'TN2024SDIA0902' });
    assert.equal(res.status, 400, url);
    assert.match(await res.text(), /TN2024SDIA0902 is an SD number, but this cadet is in SW/);
  }
  assert.equal(db.get('SELECT reg_no FROM cadets WHERE id = ?', c.id).reg_no, 'TN2024SWIA0901');
});
test('a year typed with two digits is this century, and an impossible year is refused', async () => {
  const id = parade('2026-08-08', '16:00', 1);
  const save = (date) => sir.post(`/ano/schedule/${id}/edit`, { title: 'Parade', kind: 'parade', date, start: '16:00', end: '18:00', units: 1, selected_only: 0, division: '' });
  const saved = () => db.get('SELECT date FROM activities WHERE id = ?', id).date;
  await save('0026-08-15');
  assert.equal(saved(), '2026-08-15');
  for (const d of ['0226-08-15', '9999-08-15', '2026-02-30']) assert.equal((await save(d)).status, 400, d);
  assert.equal(saved(), '2026-08-15');
  assert.equal(dates.fullDate('0098-03-04'), '1998-03-04', 'a date of birth');
  assert.match(await sir.text('/ano/schedule/new?from=0026-08-15'), /name="days" value="2026-08-15"/);
});
test('grey text is dark enough to read, also where the background has a tint', () => {
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const soft = rgb(css.match(/--soft: (#\w{6})/)[1]);
  // The darkest places small grey text sits on: the number beside a heading and the login page, both over the red corner.
  for (const back of ['#e3d4d7', '#efd1d7']) assert.ok((light(rgb(back)) + 0.05) / (light(soft) + 0.05) >= 4.5, back);
});
test('dropping a cadet from the names sheet keeps a certificate already recorded', async () => {
  const c = cadet({ name: 'Has Certificate' });
  await sir.post(`/ano/cadets/${c.id}/certificate`, { certificate: 'B certificate' });
  const page = await sir.text('/ano/cadets/sheet?batch=2024');
  const at = page.match(/name="name_(SD\d+)" value="Has Certificate"/)[1];
  await sir.post('/ano/cadets/sheet', filled(page, 'Save names', { [`drop_${at}`]: '1' }));
  const row = db.get('SELECT active, certificate FROM cadets WHERE id = ?', c.id);
  assert.deepEqual([row.active, row.certificate], [0, 'B certificate']);
});
test('a big old batch can be typed in one go', async () => {
  const names = Object.fromEntries(['SD', 'SW'].flatMap((d) => Array.from({ length: 190 }, (_, i) => [`name_${d}${i}`, `${d} Old ${i}`])));
  const page = await sir.text('/ano/previous/add');
  const boxes = [...new Set([...page.matchAll(/name="([a-z_0-9]+)_SD0"/g)].map((m) => m[1]))];
  const all = {};
  for (const d of ['SD', 'SW']) for (let i = 0; i < 190; i++) for (const b of boxes) all[`${b}_${d}${i}`] = '';
  const res = await sir.post('/ano/previous/add', { ...all, ...names, batch: 2019, all: 'C certificate', on: '' });
  assert.equal(res.status, 303);
  assert.equal(db.get('SELECT COUNT(*) n FROM cadets WHERE batch = 2019').n, 380);
});
test('dates and years that cannot be true are refused', async () => {
  const add = (more) => sir.post('/ano/cadets/new', { name: 'Slip Of Finger', division: 'SD', batch: 2024, ...more });
  const year = Number(dates.today().slice(0, 4));
  for (const more of [{ dob: dates.addDays(dates.today(), 1) }, { dob: `${year}-08-05` }, { batch: 2062 }]) assert.equal((await add(more)).status, 400, JSON.stringify(more));
  assert.equal((await add({ dob: '2006-08-05' })).status, 303);
  const c = cadet();
  assert.equal((await sir.post(`/ano/cadets/${c.id}/achievements`, { title: 'Best cadet', year: year + 1 })).status, 400);
  await sir.post('/ano/schedule/plan', { p: '0031-09-02|16:00', title: 'Parade', selected_only: 0, division: '' });
  assert.equal(db.get("SELECT 1 FROM activities WHERE date LIKE '00%'"), undefined);
});
test('giving a helper new work says plainly what they can do from now on', async () => {
  const c = cadet({ name: 'Helping Hand' });
  await sir.post('/ano/helpers', { cadet: c.id, tasks: ['attendance'], days: 29 });
  const page = await sir.next(await sir.post('/ano/helpers', { cadet: c.id, tasks: ['names'], days: 0 }));
  assert.match(page, /Helping Hand can now fill the names sheet, until [^.]+\. This takes the place of what they had before: take attendance, until/);
});
test('a camp is not closed by mistake with no one ticked', async () => {
  const id = Number(db.run("INSERT INTO camps (type_id, name, start, end, reply_by) VALUES (1,'CATC','2026-01-10','2026-01-19','2026-01-05')").lastInsertRowid);
  assert.equal((await sir.post(`/ano/camps/${id}/complete`, {})).status, 400);
  assert.equal(db.get('SELECT status FROM camps WHERE id = ?', id).status, 'open');
});
