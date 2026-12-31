import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { db, dates, rules, cadet, visitor, stop, PW } from './helper.js';

after(stop);
const now = dates.today();
const sir = await visitor('sir');
const old = rules.joiningBatch() - 2;
const [a, b, c] = ['Asha First', 'Bose Second', 'Chitra Third'].map((name) => cadet({ name, batch: old }));
const other = cadet({ name: 'Young One', batch: old + 1 });
const parade = Number(db.run("INSERT INTO activities (kind, title, date, start, end, marked_at) VALUES ('parade', 'Parade', ?, '16:00', '18:00', 'x')", dates.addDays(now, -1)).lastInsertRowid);
for (const x of [a, b, c, other]) db.run('INSERT INTO attendance VALUES (?,?,?)', parade, x.id, 'P');
db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,1,'CATC','2025-01-01','2025-01-10')", a.id);
const save = (more) => {
  const f = { ...Object.fromEntries(Object.entries(db.settings()).map(([k, v]) => [k, String(v)])), ...more };
  for (const t of db.campChoices()) { f[`camp_name${t.id}`] = t.name; f[`camp_points${t.id}`] ??= t.points; }
  return sir.post('/ano/settings', f);
};

test('completing a batch keeps every record, closes logins and fixes the points', async () => {
  const v = await visitor(a.reg_no);
  assert.equal((await v.get('/me')).status, 200);
  await sir.post('/ano/helpers', { cadet: a.id, tasks: ['attendance'], days: 6 });
  assert.match(await sir.text(`/ano/previous/complete?batch=${old}`), /Asha First/);
  const form = { batch: old, on: now, [`o${a.id}`]: 'completed', [`k${a.id}`]: 'C certificate, grade A', [`o${b.id}`]: 'left', [`k${b.id}`]: '', [`o${c.id}`]: 'stay', [`k${c.id}`]: '' };
  const { [`o${c.id}`]: _, ...missing } = form;
  assert.equal((await sir.post('/ano/previous/complete', missing)).status, 400);
  assert.equal((await sir.post('/ano/previous/complete', { ...form, on: dates.addDays(now, 1) })).status, 400);
  assert.equal(rules.cadetById(a.id).active, 1, 'a refused form changes nothing');
  assert.equal((await sir.post('/ano/previous/complete', form)).status, 303);
  assert.deepEqual([a, b, c].map((x) => { const y = rules.cadetById(x.id); return [y.active, y.left_why]; }), [[0, 'completed'], [0, 'left'], [1, null]]);
  assert.equal((await v.get('/me')).status, 302, 'an open session ends');
  assert.equal((await visitor(a.reg_no)).login.status, 401);
  assert.equal(db.get('SELECT 1 FROM helpers WHERE cadet_id = ?', a.id), undefined);

  assert.equal(rules.pointsOf(a.id).total, 11);
  await save({ parade_points: 5, camp_points1: 50 });
  assert.equal(rules.pointsOf(a.id).total, 11, 'later rules do not change a previous cadet');
  assert.equal(rules.pointsOf(other.id).total, 5);
  assert.match(await sir.text(`/ano/cadets/${a.id}`), /<th colspan="4">Total<\/th><td class="n">11</);
  await save({ parade_points: 1, camp_points1: 10 });
});

test('previous cadets can be found and filtered, and are gone from current lists', async () => {
  const has = async (url, name) => (await sir.text(url)).includes(name);
  await sir.post(`/ano/cadets/${a.id}/achievements`, { title: 'Best cadet', year: '2026' });
  assert.ok(!(await has('/ano/cadets', 'Asha First')));
  const table = async (q) => { const t = await sir.text(`/ano/previous?${q}`); return ['Asha First', 'Bose Second'].filter((n) => new RegExp(`${n}</a> <small`).test(t)); };
  assert.deepEqual(await table(''), ['Asha First', 'Bose Second']);
  assert.deepEqual(await table(`batch=${old}&why=left`), ['Bose Second']);
  assert.deepEqual(await table('cert=C+certificate%2C+grade+A'), ['Asha First']);
  assert.deepEqual(await table('division=SW'), []);
  assert.ok(await has('/ano/previous', 'Best cadet (2026)'));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await (await sir.get('/ano/previous?why=completed&format=xlsx')).arrayBuffer());
  assert.equal(wb.worksheets[0].rowCount, 2);
  assert.deepEqual([2, 6, 9, 11, 12].map((n) => wb.worksheets[0].getRow(2).getCell(n).value), ['Asha First', 'C certificate, grade A', 11, 'CATC', 'Best cadet (2026)']);
});

test('a finished batch still has its register and points sheet, and is not offered for new work', async () => {
  await sir.post(`/ano/cadets/${c.id}/end`, { why: 'completed', on: now });
  assert.ok(rules.isPast(old));
  for (const u of [`/ano/register?batch=${old}`, `/ano/ranks?batch=${old}`]) {
    const t = await sir.text(u);
    assert.ok(t.includes('Asha First') && t.includes('Chitra Third') && !t.includes('Bose Second'), u);
    assert.ok(!t.includes('data-editmarks') && !t.includes('Issue ranks</button>'), u);
  }
  assert.equal((await sir.get(`/ano/ranks?batch=${old}&format=xlsx`)).status, 200);
  assert.equal((await sir.post('/ano/ranks', { batch: old, as_of: now })).status, 400);
  assert.ok(!(await sir.text('/ano/schedule/plan')).includes(`Batch ${old}<`));
  // Editing an old item that was for that batch keeps it for that batch.
  const id = Number(db.run("INSERT INTO activities (kind, title, date, start, end, batches) VALUES ('event', 'Old', ?, '09:00', '10:00', ?)", now, String(old)).lastInsertRowid);
  assert.match(await sir.text(`/ano/schedule/${id}/edit`), new RegExp(`name="batches" value="${old}" checked`));
});

test('certificates that come later are saved for the whole batch at once', async () => {
  const url = `/ano/previous/certificates?batch=${old}`;
  const t = await sir.text(url);
  assert.ok(t.includes('Tick all') && t.includes('Chitra Third') && !t.includes('Bose Second'));
  assert.equal((await sir.post('/ano/previous/certificates', { batch: old, [`k${c.id}`]: 'Gold' })).status, 400);
  assert.equal((await sir.post('/ano/previous/certificates', { batch: old, [`k${a.id}`]: 'C certificate, grade A', [`k${c.id}`]: 'B certificate', [`k${b.id}`]: 'B certificate', [`k${other.id}`]: 'B certificate' })).status, 303);
  assert.deepEqual([a, b, c, other].map((x) => rules.cadetById(x.id).certificate), ['C certificate, grade A', null, 'B certificate', null]);
  assert.equal((await sir.get('/ano/previous/certificates?batch=1999')).status, 404);
});

test('completing by mistake can be undone', async () => {
  assert.equal((await sir.post('/ano/previous/undo', { batch: old })).status, 303);
  assert.deepEqual([a, b, c].map((x) => rules.cadetById(x.id).active), [1, 0, 1]);
  assert.equal((await visitor(a.reg_no)).login.status, 303);
  assert.equal(rules.cadetById(a.id).certificate, 'C certificate, grade A');
  await sir.post(`/ano/cadets/${b.id}/return`);
  assert.equal(rules.cadetById(b.id).active, 1);
  assert.equal((await visitor(a.reg_no)).login.status, 303);
});

test('batches from before the portal can be brought in from Excel without logins', async () => {
  const upload = async (rows) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('x');
    ws.addRow(['Cadet Name', 'Division', 'Batch', 'Rank', 'Certificate', 'Achievements', 'Parades year 1']);
    rows.forEach((x) => ws.addRow(x));
    const f = new FormData();
    f.append('past', '1');
    f.append('on', '');
    f.append('file', new Blob([await wb.xlsx.writeBuffer()]), 'old.xlsx');
    return sir.post('/ano/cadets/import', f);
  };
  assert.match(await sir.text('/ano/cadets/import?past=1'), /name="past" value="1"/);
  assert.equal((await upload([['Bad Cert', 'SD', 2019, 'CDT', 'Gold', '', 1]])).status, 400);
  assert.equal((await upload([['Old Hand', 'SW', 2019, 'SUO', 'C grade B', 'Best cadet; RDC Delhi', 30], ['Older Hand', 'SD', 2018, '', 'B', '', '']])).status, 303);
  const x = db.get("SELECT * FROM cadets WHERE name = 'Old Hand'");
  assert.deepEqual([x.active, x.left_why, x.left_on, x.certificate, x.rank], [0, 'completed', null, 'C certificate, grade B', 'SUO']);
  assert.equal(db.get('SELECT 1 FROM users WHERE cadet_id = ?', x.id), undefined);
  assert.equal(db.get('SELECT COUNT(*) n FROM achievements WHERE cadet_id = ?', x.id).n, 2);
  assert.equal(rules.pointsOf(x.id).total, 30);
  assert.equal((await sir.get(`/ano/cadets/${x.id}`)).status, 200);
  assert.equal(db.get("SELECT certificate c FROM cadets WHERE name = 'Older Hand'").c, 'B certificate');
});

test('an old batch can be typed with only names, one certificate for all, and extra details', async () => {
  const add = (f) => sir.post('/ano/previous/add', { all: 'C certificate', on: '', division: '', ...f });
  assert.match(await sir.text('/ano/previous/add'), /<option value="C certificate" selected>/);
  assert.equal((await add({ batch: old + 1, name_SD0: 'Too New' })).status, 400);
  assert.equal((await add({ batch: 2017 })).status, 400, 'a name is needed');
  const res = await add({ batch: 2017, name_SD0: 'Plain Name', name_SD1: '', rank_SD1: 'SGT', label0: '', name_SW0: 'No Label', x0_SW0: 'Army' });
  const text = await res.text();
  assert.equal(res.status, 400);
  assert.ok(text.includes('SD, row 2: The name is missing.') && text.includes('Extra detail 1') && text.includes('value="Plain Name"'));
  assert.equal(db.get('SELECT 1 FROM cadets WHERE batch = 2017'), undefined);

  assert.equal((await add({ batch: 2017, name_SD0: 'Plain Name', name_SD1: 'Full Details', rank_SD1: 'suo', certificate_SD1: 'C grade A', camps_SD1: 'CATC, RDC', awards_SD1: 'Best cadet; Gold medal', label0: 'Job', x0_SD1: 'Army officer', name_SW0: 'Wing Name' })).status, 303);
  const [plain, full, wing] = ['Plain Name', 'Full Details', 'Wing Name'].map((n) => db.get('SELECT * FROM cadets WHERE name = ?', n));
  assert.deepEqual([plain.active, plain.left_why, plain.certificate, plain.rank], [0, 'completed', 'C certificate', 'CDT']);
  assert.deepEqual([full.certificate, full.rank, wing.division, wing.certificate], ['C certificate, grade A', 'SUO', 'SW', 'C certificate']);
  assert.deepEqual(db.all('SELECT label, value FROM cadet_extras WHERE cadet_id = ? ORDER BY id', full.id).map((x) => [x.label, x.value]), [['Camps attended', 'CATC, RDC'], ['Job', 'Army officer']]);
  const list = await sir.text('/ano/previous?batch=2017');
  assert.ok(list.includes('CATC, RDC') && /<strong>1<\/strong> been to a camp/.test(list));
  assert.equal((await add({ batch: 2017, name_SD0: 'plain name' })).status, 400, 'the same person is not added twice');

  assert.match(await sir.text(`/ano/cadets/${full.id}`), /Army officer/);
  await sir.post(`/ano/cadets/${plain.id}/extras`, { label: 'Job', value: 'Teacher' });
  const x = db.get('SELECT * FROM cadet_extras WHERE cadet_id = ?', plain.id);
  assert.equal(x.value, 'Teacher');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await (await sir.get('/ano/previous?batch=2017&format=xlsx')).arrayBuffer());
  assert.equal(wb.worksheets[0].getRow(1).getCell(16).value, 'Job');
  await sir.post(`/ano/cadets/${plain.id}/extras/${x.id}/delete`);
  assert.equal(db.get('SELECT 1 FROM cadet_extras WHERE id = ?', x.id), undefined);
});

test('an old Excel file needs only names, and unknown columns are kept', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('x');
  ws.addRow(['S. No.', 'Name', 'Division', 'Camps', 'Present job']);
  ws.addRow([1, 'Sheet One', 'SD', 'CATC', 'Police']);
  ws.addRow([2, 'Sheet Two', 'SW']);
  const f = new FormData();
  for (const [k, v] of Object.entries({ past: '1', on: '', all: 'C certificate', batch: '2016' })) f.append(k, v);
  f.append('file', new Blob([await wb.xlsx.writeBuffer()]), 'old.xlsx');
  assert.equal((await sir.post('/ano/cadets/import', f)).status, 303);
  const one = db.get("SELECT * FROM cadets WHERE name = 'Sheet One'");
  assert.deepEqual([one.batch, one.certificate, one.active], [2016, 'C certificate', 0]);
  assert.deepEqual(db.all('SELECT label, value FROM cadet_extras WHERE cadet_id = ? ORDER BY id', one.id).map((x) => [x.label, x.value]), [['Camps attended', 'CATC'], ['Present job', 'Police']]);
  assert.equal((await sir.get('/ano/cadets/template-old.xlsx')).status, 200);
});

test('cadets and helpers cannot reach previous cadets or the handover', async () => {
  const v = await visitor(other.reg_no);
  await sir.post('/ano/helpers', { cadet: other.id, tasks: ['attendance', 'names', 'schedule'], days: 0 });
  for (const u of ['/ano/previous', '/ano/previous/add', '/ano/cadets/template-old.xlsx', '/ano/previous/complete', '/ano/handover']) assert.equal((await v.get(u)).status, 302, u);
  await v.post('/ano/previous/complete', { batch: old, on: now, [`o${a.id}`]: 'completed', [`o${b.id}`]: 'completed', [`o${c.id}`]: 'completed' });
  await v.post(`/ano/cadets/${a.id}/end`, { why: 'left', on: now });
  assert.equal(rules.cadetById(a.id).active, 1);
});

test('a new ANO takes over and the earlier login closes only when they start', async () => {
  const before = db.get('SELECT COUNT(*) n FROM cadets').n;
  assert.equal((await sir.post('/ano/handover', { username: 'newano', password: 'wrong-password' })).status, 400);
  assert.equal((await sir.post('/ano/handover', { username: a.reg_no, password: PW })).status, 400);
  const temp = /<code>([^<]+)/.exec(await sir.next(await sir.post('/ano/handover', { username: 'newano', password: PW })))[1];
  assert.equal((await sir.get('/ano')).status, 200);
  assert.match(await sir.text('/ano/handover'), /Waiting for <strong>newano/);
  await sir.post('/ano/handover/cancel');
  assert.equal((await visitor('newano', temp)).login.status, 401);

  const temp2 = /<code>([^<]+)/.exec(await sir.next(await sir.post('/ano/handover', { username: 'newano', password: PW })))[1];
  const next = await visitor('newano', temp2);
  assert.equal((await next.get('/ano')).headers.get('location'), '/password');
  assert.equal((await sir.get('/ano')).status, 200, 'the earlier ANO still works until then');
  await next.post('/password', { current: temp2, next: 'my-own-password', again: 'my-own-password' });
  assert.equal((await next.get('/ano/previous')).status, 200);
  assert.equal((await sir.get('/ano')).status, 302);
  assert.equal((await visitor('sir')).login.status, 401);
  assert.equal(db.get('SELECT COUNT(*) n FROM cadets').n, before);
  // An ordinary password change later closes nobody.
  await next.post('/password', { current: 'my-own-password', next: 'my-second-password', again: 'my-second-password' });
  assert.deepEqual(db.all("SELECT username, replaces FROM users WHERE role = 'ano'").map((u) => ({ ...u })), [{ username: 'newano', replaces: 0 }]);
});
