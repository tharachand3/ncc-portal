// Two people at the same time: a save must never undo what someone else saved while the page was open.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, dates, cadet, visitor, filled, stop } from './helper.js';

after(stop);
const now = dates.today();
const parade = (d = now) => Number(db.run("INSERT INTO activities (kind, title, date, start, end, units) VALUES ('parade','Parade',?,'16:00','18:00',1)", d).lastInsertRowid);
const marks = (id) => Object.fromEntries(db.all('SELECT cadet_id, status FROM attendance WHERE activity_id = ?', id).map((x) => [x.cadet_id, x.status]));

const [asha, bala, charu] = ['Asha', 'Bala', 'Charu'].map((name, i) => cadet({ name, division: i === 2 ? 'SW' : 'SD' }));
const sir = await visitor('sir');
const other = await visitor('sir');

test('two people take the same attendance, one for SD and one for SW', async () => {
  const id = parade();
  const url = `/ano/schedule/${id}/attendance`;
  const [first, second] = [await sir.text(url), await other.text(url)];
  await sir.post(url, filled(first, 'Save attendance', { [`c${asha.id}`]: 'A' }));
  const res = await other.post(url, filled(second, 'Save attendance', { [`c${charu.id}`]: 'A' }));
  assert.deepEqual(marks(id), { [asha.id]: 'A', [bala.id]: 'P', [charu.id]: 'A' });
  assert.match(decodeURIComponent(res.headers.get('set-cookie')), /SD: 1 of 2 present, SW: 0 of 1 present\. 1 mark saved by someone else while this page was open was kept/);
});
test('a correction from an older page changes only the mark that was touched', async () => {
  const id = parade();
  const url = `/ano/schedule/${id}/attendance`;
  await sir.post(url, filled(await sir.text(url), 'Save attendance'));
  const [first, second] = [await sir.text(url), await other.text(url)];
  await sir.post(url, filled(first, 'Save attendance', { [`c${asha.id}`]: 'OD' }));
  await other.post(url, filled(second, 'Save attendance', { [`c${bala.id}`]: 'A' }));
  assert.deepEqual(marks(id), { [asha.id]: 'OD', [bala.id]: 'A', [charu.id]: 'P' });
  // The one who touches the same cadet later has the last word.
  await other.post(url, filled(second, 'Save attendance', { [`c${asha.id}`]: 'A' }));
  assert.equal(marks(id)[asha.id], 'A');
});
test('going back after saving to correct a mark works, also when it was the default', async () => {
  const id = parade();
  const url = `/ano/schedule/${id}/attendance`;
  const page = filled(await sir.text(url), 'Save attendance');
  await sir.post(url, { ...page, [`c${asha.id}`]: 'A' });
  assert.equal(marks(id)[asha.id], 'A');
  await sir.post(url, page); // the same page, still open: Asha was there after all
  assert.equal(marks(id)[asha.id], 'P');
});

const open2 = async (url) => [await sir.text(url), await other.text(url)];
const row = (table, id) => db.get(`SELECT * FROM ${table} WHERE id = ?`, id);

test('two people edit the same event, each a different part of it', async () => {
  const id = parade('2031-03-01');
  const url = `/ano/schedule/${id}/edit`;
  const [first, second] = await open2(url);
  await sir.post(url, filled(first, 'Save changes', { venue: 'Main ground', selected_only: '1', cadets: [asha.id] }));
  await other.post(url, filled(second, 'Save changes', { notes: 'White dress' }));
  const a = row('activities', id);
  assert.deepEqual([a.venue, a.notes, a.selected_only], ['Main ground', 'White dress', 1]);
  assert.deepEqual(db.all('SELECT cadet_id id FROM activity_cadets WHERE activity_id = ?', id).map((x) => x.id), [asha.id]);
  // Both add a cadet from the same page.
  const [third, fourth] = await open2(url);
  await sir.post(url, filled(third, 'Save changes', { cadets: [asha.id, bala.id] }));
  await other.post(url, filled(fourth, 'Save changes', { cadets: [asha.id, charu.id] }));
  assert.equal(db.all('SELECT * FROM activity_cadets WHERE activity_id = ?', id).length, 3);
});
test('two people edit the same camp or announcement', async () => {
  const camp = Number(db.run("INSERT INTO camps (type_id, name, place, start, end, reply_by, seats_sd) VALUES (1,'CATC','Thanjavur','2031-01-10','2031-01-19','2031-01-05',4)").lastInsertRowid);
  const news = Number(db.run("INSERT INTO announcements (title, body, created_at) VALUES ('Dress','White','2026-01-05')").lastInsertRowid);
  let [first, second] = await open2(`/ano/camps/${camp}/edit`);
  await sir.post(`/ano/camps/${camp}/edit`, filled(first, 'Save changes', { place: 'Trichy' }));
  await other.post(`/ano/camps/${camp}/edit`, filled(second, 'Save changes', { seats_sd: 6 }));
  assert.deepEqual([row('camps', camp).place, row('camps', camp).seats_sd], ['Trichy', 6]);
  [first, second] = await open2(`/ano/announcements/${news}/edit`);
  await sir.post(`/ano/announcements/${news}/edit`, filled(first, 'Save changes', { pinned: '1' }));
  await other.post(`/ano/announcements/${news}/edit`, filled(second, 'Save changes', { body: 'Khaki' }));
  assert.deepEqual([row('announcements', news).pinned, row('announcements', news).body], [1, 'Khaki']);
});
test('ranks issued while a cadet is being edited stay, and so does an edit made while ranks are being chosen', async () => {
  const url = `/ano/cadets/${asha.id}/edit`;
  const edit = await sir.text(url);
  const ranks = await other.text('/ano/ranks?batch=2024');
  await other.post('/ano/ranks', filled(ranks, 'Issue ranks', { [`r${asha.id}`]: 'SGT' }));
  await sir.post(url, filled(edit, 'Save changes', { phone: '90000 00001' }));
  assert.deepEqual([row('cadets', asha.id).rank, row('cadets', asha.id).phone], ['SGT', '90000 00001']);
  const again = await other.text('/ano/ranks?batch=2024');
  await sir.post(`/ano/cadets/${bala.id}/edit`, filled(await sir.text(`/ano/cadets/${bala.id}/edit`), 'Save changes', { rank: 'CPL' }));
  await other.post('/ano/ranks', filled(again, 'Issue ranks', { [`r${charu.id}`]: 'LCPL' }));
  assert.deepEqual([asha, bala, charu].map((c) => row('cadets', c.id).rank), ['SGT', 'CPL', 'LCPL']);
});
test('two people fill the same names sheet', async () => {
  const url = '/ano/cadets/sheet?batch=2024';
  const [first, second] = await open2(url);
  const at = (page, name) => page.match(new RegExp(`name="name_(S[DW]\\d+)" value="${name}"`))[1];
  const extra = cadet({ name: 'Leaves Soon' });
  const third = await other.text(url);
  await sir.post('/ano/cadets/sheet', filled(first, 'Save names', { [`course_${at(first, 'Asha')}`]: 'CSE', [`name_${at(first, 'Bala')}`]: 'Bala K' }));
  await other.post('/ano/cadets/sheet', filled(second, 'Save names', { [`reg_no_${at(second, 'Asha')}`]: 'TN2024SDIA0777', [`section_${at(second, 'Bala')}`]: 'B' }));
  const [a, b] = [row('cadets', asha.id), row('cadets', bala.id)];
  assert.deepEqual([a.course, a.reg_no, b.name, b.section], ['CSE', 'TN2024SDIA0777', 'Bala K', 'B']);
  // Someone on the list left while the page was open. The rest is still saved.
  db.run('UPDATE cadets SET active = 0 WHERE id = ?', extra.id);
  const res = await other.post('/ano/cadets/sheet', filled(third, 'Save names', { [`course_${at(third, 'Charu')}`]: 'ECE' }));
  assert.equal(res.status, 303);
  assert.deepEqual([row('cadets', charu.id).course, row('cadets', asha.id).course, row('cadets', extra.id).active], ['ECE', 'CSE', 0]);
});
test('settings saved from an older page keep what was added or changed meanwhile', async () => {
  const [first, second] = await open2('/ano/settings');
  await sir.post('/ano/settings', filled(first, 'Save settings', { min_attendance: 80, kind_name_new: 'Blood donation', kind_points_new: 3, camp_points1: 11 }));
  const res = await other.post('/ano/settings', filled(second, 'Save settings', { classes_per_semester: 24 }));
  assert.equal(res.status, 303);
  const s = db.settings();
  assert.deepEqual([s.min_attendance, s.classes_per_semester, db.pointKinds()[0]?.name, row('camp_types', 1).points], [80, 24, 'Blood donation', 11]);
});
test('certificates and paper totals from an older page change only what was touched', async () => {
  const past = [cadet({ name: 'Old One', batch: 2020, reg_no: 'TN2020SDIA0001' }), cadet({ name: 'Old Two', batch: 2020, reg_no: 'TN2020SDIA0002' })];
  for (const c of past) db.run("UPDATE cadets SET active = 0, left_why = 'completed' WHERE id = ?", c.id);
  let [first, second] = await open2('/ano/previous/certificates?batch=2020');
  await sir.post('/ano/previous/certificates', filled(first, 'Save certificates', { [`k${past[0].id}`]: 'B certificate' }));
  await other.post('/ano/previous/certificates', filled(second, 'Save certificates', { [`k${past[1].id}`]: 'No certificate' }));
  assert.deepEqual(past.map((c) => row('cadets', c.id).certificate), ['B certificate', 'No certificate']);
  [first, second] = await open2(`/ano/cadets/${bala.id}`);
  await sir.post(`/ano/cadets/${bala.id}/earlier`, filled(first, 'Save totals', { p1: 30 }));
  await other.post(`/ano/cadets/${bala.id}/earlier`, filled(second, 'Save totals', { e2: 4 }));
  assert.deepEqual(db.all('SELECT parades, events FROM earlier_totals WHERE cadet_id = ? ORDER BY year', bala.id).map((x) => [x.parades, x.events]), [[30, 0], [0, 4], [0, 0]]);
});
test('two people cancel the same parade, and it stays cancelled', async () => {
  const id = parade();
  const [first, second] = await open2(`/ano/schedule/${id}/edit`);
  const press = (v, page) => v.post(`/ano/schedule/${id}/cancel`, filled(page, 'Cancel it'));
  await press(sir, first);
  await press(other, second);
  assert.equal(row('activities', id).cancelled, 1);
  await sir.post(`/ano/schedule/${id}/cancel`, filled(await sir.text(`/ano/schedule/${id}/edit`), 'Put it back'));
  assert.equal(row('activities', id).cancelled, 0);
});
