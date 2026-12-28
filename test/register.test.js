// The register for one batch, and for every current batch together.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { db, dates, cadet, visitor, stop } from './helper.js';

after(stop);
const now = dates.today();
const day = (n) => dates.addDays(now, n);
const parade = (d, batches = '') => Number(db.run("INSERT INTO activities (kind, title, date, start, end, units, batches, marked_at) VALUES ('parade','Parade',?,'16:00','18:00',1,?,'x')", d, batches).lastInsertRowid);
const mark = (a, c, s) => db.run('INSERT INTO attendance VALUES (?,?,?)', a, c.id, s);
const a = cadet({ name: 'Asha Old', batch: 2024, division: 'SW' });
const b = cadet({ name: 'Bala Mid', batch: 2025 });
const c = cadet({ name: 'Charu New', batch: 2026, division: 'SW' });
const gone = cadet({ name: 'Gone Away', batch: 2025 });
const [p1, p2] = [parade(day(-5)), parade(day(-3), '2025')];
for (const [who, s] of [[a, 'P'], [b, 'A'], [c, 'P'], [gone, 'P']]) mark(p1, who, s);
mark(p2, b, 'P');
db.run('UPDATE cadets SET active = 0 WHERE id = ?', gone.id);
const sir = await visitor('sir');
const q = `from=${day(-9)}&to=${now}`;
const open = async (url) => {
  const res = await sir.get(url);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await res.arrayBuffer()));
  return { name: res.headers.get('content-disposition'), rows: book.worksheets[0].getSheetValues().slice(1).map((r) => r.slice(1)) };
};

test('every current batch can be seen together, newest first, each under its heading', async () => {
  const page = await sir.text(`/ano/register?batch=all&${q}`);
  const order = ['Batch 2026, Senior Wing (SW), 1', 'Charu New', 'Batch 2025, Senior Division (SD), 1', 'Bala Mid', 'Batch 2024, Senior Wing (SW), 1', 'Asha Old'].map((x) => page.indexOf(x));
  assert.ok(order.every((x, i) => x > (order[i - 1] ?? 0)), order.join());
  assert.ok(!page.includes('Gone Away'), 'only current cadets');
  assert.match(page, /<option value="all" selected>All current batches<\/option>/);
  assert.match(page, /Bala Mid<\/a><strong class="low">50%/);
});
test('SD and SW can be chosen there too', async () => {
  const page = await sir.text(`/ano/register?batch=all&division=SW&${q}`);
  assert.ok(page.includes('Charu New') && page.includes('Asha Old') && !page.includes('Bala Mid'));
});
test('one Excel file holds every batch, and the file of one batch is as before', async () => {
  const every = await open(`/ano/register?batch=all&${q}&format=xlsx`);
  assert.match(every.name, /attendance-all-batches-/);
  assert.deepEqual(every.rows[0].slice(0, 5), ['Name', 'Regimental number', 'Batch', 'Division', 'Parade attendance %']);
  assert.deepEqual(every.rows.slice(1).map((r) => [r[0], r[2], r[3], r[4], r[5], r[6], r[7]]), [['Charu New', 2026, 'SW', 100, 'P', '', 1], ['Bala Mid', 2025, 'SD', 50, 'A', 'P', 1], ['Asha Old', 2024, 'SW', 100, 'P', '', 1]]);
  const one = await open(`/ano/register?batch=2025&${q}&format=xlsx`);
  assert.match(one.name, /attendance-2025-/);
  assert.deepEqual(one.rows[0].slice(0, 4), ['Name', 'Regimental number', 'Division', 'Parade attendance %']);
  assert.deepEqual(one.rows.slice(1).map((r) => r[0]), ['Bala Mid']);
});
test('a mark corrected in the view of all batches comes back to that view', async () => {
  const res = await sir.post('/ano/register', { batch: 'all', division: '', from: day(-9), to: now, [`m${p1}_${b.id}`]: 'P' });
  assert.match(res.headers.get('location'), /\/ano\/register\?batch=all&/);
  assert.match(await sir.text(`/ano/register?batch=all&${q}`), /Bala Mid<\/a><strong class="">100%/);
  assert.match(await sir.text('/ano/register'), /Batch 2026,/, 'the page still opens on the newest batch');
});
