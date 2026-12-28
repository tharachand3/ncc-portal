// The calendar on Home, in Schedule and as a file.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import { db, dates, rules, cadet, visitor, stop } from './helper.js';
import { monthsBetween, monthEnd } from '../src/calendar.js';
import { period } from '../src/routes/calendar.js';

after(stop);
const now = dates.today();
const first = dates.addDays(monthEnd(`${now.slice(0, 7)}-01`), 1); // the first day of next month, so nothing here depends on today
const on = (n) => `${first.slice(0, 8)}${String(n).padStart(2, '0')}`;
const act = (kind, title, date, { start = '16:00', end = '18:00', units = 1, batches = '', division = '', cancelled = 0, selected = 0 } = {}) => Number(db.run('INSERT INTO activities (kind, title, date, start, end, units, batches, division, cancelled, selected_only) VALUES (?,?,?,?,?,?,?,?,?,?)', kind, title, date, start, end, units, batches, division, cancelled, selected).lastInsertRowid);
const camp = (name, a, b, batches = '', status = 'open') => Number(db.run('INSERT INTO camps (type_id, name, place, start, end, reply_by, batches, status) VALUES (1,?,?,?,?,?,?,?)', name, 'Trichy', a, b, a, batches, status).lastInsertRowid);
const batch = rules.joiningBatch();
const a = cadet({ name: 'Asha One', batch, division: 'SW' });
const b = cadet({ name: 'Bala Two', batch: batch - 1 });
const p1 = act('parade', 'Parade', on(4));
act('event', 'Tree Planting', on(4), { start: '07:00', end: '09:00' });
act('parade', 'Guard Practice', on(6), { start: '14:00', units: 2, batches: String(batch - 1) });
act('parade', 'Rained Off', on(7), { cancelled: 1 });
const chosen = act('event', 'Shooting', on(8), { selected: 1 });
db.run('INSERT INTO activity_cadets VALUES (?,?)', chosen, b.id);
const k = camp('CATC Trichy', on(10), on(12));
camp('Seniors Trek', on(20), on(21), String(batch - 1));
camp('Called Off', on(22), on(23), '', 'cancelled');
const sir = await visitor('sir');
const va = await visitor(a.reg_no);
const vb = await visitor(b.reg_no);

test('months are listed across the end of a year', () => {
  assert.deepEqual(monthsBetween('2026-11-01', '2027-02-28'), ['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01']);
  assert.equal(monthEnd('2028-02-01'), '2028-02-29');
});
test('the calendar opens on the next six months, and odd addresses are harmless', async () => {
  const p = period({});
  assert.equal(p.first, `${now.slice(0, 7)}-01`);
  assert.equal(monthsBetween(p.first, p.last).length, 6);
  assert.deepEqual([period({ show: 'year', year: '2026' })].map((x) => [x.first, x.last]), [['2026-07-01', '2027-06-30']]);
  for (const year of ['0000', '9999', '2099', '1e3', 'x', '-1']) assert.equal(period({ year }).show, 'next', year);
  for (const q of ['?show=constructor', '?year=0000&show=year', '?year=9999&show=first', '?show[]=x', '?year=2000&show=year', '?year=2098&show=second', '?format=exe']) assert.equal((await sir.get(`/ano/schedule/calendar${q}`)).status, 200, q);
});
test('the ANO sees parades, events and camps, each leading to its page', async () => {
  const page = await sir.text('/ano/schedule/calendar');
  assert.ok(page.includes(`aria-label="${dates.fDay(on(4))}: Tree Planting, 7 to 9 am; Parade, 4 to 6 pm"`), 'both things of one day');
  assert.ok(page.includes('<em>+1</em>'));
  assert.ok(page.includes(`href="/ano/schedule?month=${first.slice(0, 7)}#a${p1 + 1}"`) && page.includes(`href="/ano/camps/${k}"`));
  for (const t of ['Guard Practice', 'Shooting', 'Seniors Trek', '10 to 12</b>']) assert.ok(page.includes(t), t);
  assert.ok(!page.includes('Rained Off') && !page.includes('Called Off'));
  assert.ok(page.includes('3 parades</span>'), 'the month total counts 2 to 6 twice');
});
test('Home shows this month and the next to the ANO and to a cadet', async () => {
  for (const [v, url, base] of [[sir, '/ano', '/ano/schedule'], [va, '/me', '/me/schedule']]) {
    const page = await v.text(url);
    assert.ok(page.includes(`${dates.fMonth(first)}</a>`) && page.includes('CATC Trichy') && page.includes(`href="${base}/calendar"`), url);
  }
});
test('the schedule page shows the month as a calendar on a phone too, with its camps', async () => {
  const page = await sir.text(`/ano/schedule?month=${first.slice(0, 7)}`);
  assert.match(page, /<div class="small-only"><section class="mini month">/);
  assert.equal(page.split('class="cp" href="/ano/camps/').length - 1, 5, 'three days of one camp and two of the other');
});
test('a cadet sees only what is meant for them', async () => {
  const mine = await va.text('/me/schedule/calendar');
  assert.ok(mine.includes('CATC Trichy') && mine.includes('Tree Planting'));
  for (const t of ['Guard Practice', 'Shooting', 'Seniors Trek', '/ano/']) assert.ok(!mine.includes(t), t);
  const theirs = await vb.text('/me/schedule/calendar');
  for (const t of ['Guard Practice', 'Shooting', 'Seniors Trek']) assert.ok(theirs.includes(t), t);
  db.run("INSERT INTO camp_replies (camp_id, cadet_id, answer) VALUES (?,?,'no')", k, a.id);
  assert.ok(!(await va.text('/me/schedule/calendar')).includes('CATC Trichy'), 'they said no');
  db.run("UPDATE camp_replies SET selection = 'selected' WHERE camp_id = ? AND cadet_id = ?", k, a.id);
  assert.ok((await va.text('/me/schedule/calendar')).includes('CATC Trichy'), 'but were selected');
  assert.equal((await va.get('/ano/schedule/calendar')).status, 302);
});
test('a helper sees the names of camps without a link that would not open', async () => {
  db.run("INSERT INTO helpers (cadet_id, tasks, until) VALUES (?,'schedule',?)", b.id, now);
  const page = await vb.text('/ano/schedule/calendar');
  assert.ok(page.includes('CATC Trichy') && !page.includes('/ano/camps/'));
  db.run('DELETE FROM helpers');
});

const q = `?show=year&year=${first.slice(5, 7) >= '07' ? first.slice(0, 4) : Number(first.slice(0, 4)) - 1}`;
const dmy = (d) => d.split('-').reverse().join('-');
test('the PDF has a row for every day of the year, with the batches side by side', async () => {
  const res = await sir.get(`/ano/schedule/calendar${q}&format=pdf`);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.match(res.headers.get('content-disposition'), /ncc-calendar-\d{4}-07-to-\d{4}-06\.pdf/);
  const file = Buffer.from(await res.arrayBuffer()).toString('latin1');
  const text = [...file.matchAll(/stream\n([\s\S]*?)\nendstream/g)].flatMap((m) => [...inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1').matchAll(/Td \((.*)\) Tj/g)].map((t) => t[1].replace(/\\([()\\])/g, '$1')));
  assert.ok([365, 366].includes(text.filter((t) => /^\d\d-\d\d-\d{4}$/.test(t)).length));
  const row = text.slice(text.indexOf(dmy(on(6))), text.indexOf(dmy(on(7))));
  assert.deepEqual(row.slice(2), ['Guard Practice, 2 to 6 pm'], 'only in the column of the batch it is for');
  assert.ok(text.some((t) => t.startsWith(`${batch} batch`)) && text.some((t) => t.startsWith(`${batch - 1} batch`)));
});
test('the Excel file holds the same rows', async () => {
  const res = await sir.get(`/ano/schedule/calendar${q}&format=xlsx`);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await res.arrayBuffer()));
  const rows = book.worksheets[0].getSheetValues().slice(1).map((r) => r.slice(1));
  assert.deepEqual(rows[2].slice(0, 2), ['Date', 'Day']);
  assert.deepEqual(rows[2].slice(2).map((x) => x.slice(0, 10)), [`${batch - 1} batch`, `${batch} batch`]);
  const day = (n) => rows.find((r) => r[0] === dmy(on(n))).slice(2);
  assert.deepEqual(day(4), ['Tree Planting, 7 to 9 am\nParade 4 to 6 pm', 'Tree Planting, 7 to 9 am\nParade 4 to 6 pm']);
  assert.deepEqual(day(6), ['Guard Practice, 2 to 6 pm', '']);
  assert.deepEqual(day(8), ['Shooting, 4 to 6 pm (selected cadets)', '']);
  assert.deepEqual(day(20), ['Seniors Trek', '']);
});
test('a cadet can download their own calendar', async () => {
  const res = await va.get(`/me/schedule/calendar${q}&format=xlsx`);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await res.arrayBuffer()));
  const text = JSON.stringify(book.worksheets[0].getSheetValues());
  assert.ok(text.includes('Asha One') && text.includes('Tree Planting') && !text.includes('Guard Practice'));
});
