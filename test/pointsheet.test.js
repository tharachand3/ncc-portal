// Points and ranks: one batch as before, and every current batch or one division for looking.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { db, dates, rules, cadet, visitor, stop } from './helper.js';

after(stop);
const now = dates.today();
const a = cadet({ name: 'Asha Old', batch: 2024, division: 'SW' });
const b = cadet({ name: 'Bala Mid', batch: 2025 });
const c = cadet({ name: 'Charu Mid', batch: 2025, division: 'SW' });
const gone = cadet({ name: 'Gone Away', batch: 2025 });
for (const [who, n] of [[a, 5], [b, 9], [c, 7], [gone, 99]]) db.run('INSERT INTO earlier_totals VALUES (?,1,?,0)', who.id, n);
db.run('UPDATE cadets SET active = 0 WHERE id = ?', gone.id);
const sir = await visitor('sir');
const names = (page) => [...page.matchAll(/<td class="name">([^<]+)<\/td>/g)].map((m) => m[1]);
const sums = (page) => [...page.matchAll(/<td class="n sum">(\d+)<\/td>/g)].map((m) => Number(m[1]));
const open = async (url) => {
  const res = await sir.get(url);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await res.arrayBuffer()));
  return { name: res.headers.get('content-disposition'), rows: book.worksheets[0].getSheetValues().slice(1).map((r) => r.slice(1)) };
};

test('all current batches are sorted by points together', async () => {
  const page = await sir.text('/ano/ranks?batch=all');
  assert.deepEqual(names(page), ['Bala Mid', 'Charu Mid', 'Asha Old']);
  assert.deepEqual(sums(page), [9, 7, 5]);
  assert.match(page, /<span class="small-only">CDT, SD, batch 2025<\/span>/);
  assert.ok(!page.includes('Issue ranks</button>') && page.includes('To issue ranks, choose one batch'));
});
test('SD or SW can be chosen, for all batches or one', async () => {
  assert.deepEqual(names(await sir.text('/ano/ranks?batch=all&division=SW')), ['Charu Mid', 'Asha Old']);
  const one = await sir.text('/ano/ranks?batch=2025&division=SD');
  assert.deepEqual(names(one), ['Bala Mid']);
  assert.ok(!one.includes('Issue ranks</button>'), 'ranks go to a whole batch, never to half of it');
});
test('the page of one batch still issues ranks as before', async () => {
  const page = await sir.text('/ano/ranks?batch=2025');
  assert.deepEqual(names(page), ['Bala Mid', 'Charu Mid']);
  assert.ok(page.includes('<th>New rank</th>') && page.includes('Issue ranks</button>') && !page.includes('<th>Batch</th>'));
  assert.equal((await sir.post('/ano/ranks', { batch: 'all', as_of: now, [`r${b.id}`]: 'SGT' })).status, 400, 'never for all batches at once');
  assert.equal((await sir.post('/ano/ranks', { batch: 2025, as_of: now, [`r${b.id}`]: 'SGT', [`r${c.id}`]: '' })).status, 303);
  assert.equal(rules.cadetById(b.id).rank, 'SGT');
  assert.deepEqual(Object.keys(JSON.parse(db.get('SELECT rows FROM rank_lists').rows).rows[0]).includes('batch'), false, 'the saved copy keeps its shape');
});
test('the Excel files say what they hold', async () => {
  const every = await open('/ano/ranks?batch=all&format=xlsx');
  assert.match(every.name, /points-all-current-batches-/);
  assert.equal(every.rows[1][0], 'POINTS - ALL CURRENT BATCHES');
  assert.deepEqual(every.rows[2].slice(3, 6), ['Cadet name', 'Batch', 'Division']);
  assert.equal(every.rows[2].at(-1), 'Total points');
  assert.deepEqual(every.rows.slice(3, 6).map((r) => [r[3], r[4], r[5], r.at(-1)]), [['Bala Mid', 2025, 'SD', 9], ['Charu Mid', 2025, 'SW', 7], ['Asha Old', 2024, 'SW', 5]]);
  const one = await open('/ano/ranks?batch=2025&format=xlsx');
  assert.match(one.name, /rank-list-2025-/);
  assert.equal(one.rows[1][0], 'ISSUE OF RANK - 2025 BATCH');
  assert.equal(one.rows[2].at(-1), 'New rank');
});
