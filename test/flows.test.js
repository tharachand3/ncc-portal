import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { db, dates, rules, cadet, visitor, stop } from './helper.js';

after(stop);
const now = dates.today();
const day = (n) => dates.addDays(now, n);
const sir = await visitor('sir');
const y = Number(now.slice(0, 4)) - (Number(now.slice(5, 7)) >= 6 ? 0 : 1);
const camp = async (over = {}) => {
  const res = await sir.post('/ano/camps/new', { type_id: 1, name: 'Final CATC', place: 'K', start: day(10), end: day(19), reply_by: day(5), seats_sd: 1, seats_sw: 1, details: '', ...over });
  assert.equal(res.status, 303);
  return Number(res.headers.get('location').split('/').pop());
};

test('schedule several days with different times, then take attendance', async () => {
  const [a, b, w] = [cadet({ batch: y }), cadet({ batch: y }), cadet({ batch: y, division: 'SW' })];
  const res = await sir.post('/ano/schedule', { kind: 'parade', title: 'Parade', days: [day(-2), day(-1), day(3)], selected_only: 0, division: '',
    [`start_${day(-2)}`]: '16:00', [`end_${day(-2)}`]: '18:00', [`start_${day(-1)}`]: '14:00', [`end_${day(-1)}`]: '18:00', [`start_${day(3)}`]: '16:00', [`end_${day(3)}`]: '18:00' });
  assert.equal(res.status, 303);
  const acts = db.all('SELECT * FROM activities ORDER BY date');
  assert.deepEqual(acts.map((x) => x.units), [1, 2, 1]);
  await sir.post(`/ano/schedule/${acts[1].id}/attendance`, { [`c${a.id}`]: 'P', [`c${b.id}`]: 'A', [`c${w.id}`]: 'OD' });
  assert.deepEqual([a, b, w].map((c) => rules.pointsOf(c.id).total), [2, 0, 0]);
  await sir.post(`/ano/schedule/${acts[1].id}/attendance`, { [`c${a.id}`]: 'P', [`c${b.id}`]: 'P', [`c${w.id}`]: 'OD' });
  assert.equal(rules.pointsOf(b.id).total, 2);
  assert.equal((await sir.post(`/ano/schedule/${acts[2].id}/attendance`, { [`c${a.id}`]: 'P' })).status, 400);
  assert.equal((await sir.post(`/ano/schedule/${acts[1].id}/delete`)).status, 400);
  await sir.post(`/ano/schedule/${acts[1].id}/cancel`);
  assert.equal(rules.pointsOf(a.id).total, 0);
  for (const u of ['/ano', '/ano/schedule', `/ano/schedule/new?from=${now}&to=${day(7)}`, '/ano/schedule/plan', '/ano/schedule/plan?sem=2027-7', '/ano/helpers', '/ano/cadets/sheet', '/ano/cadets?show=awaited', `/ano/schedule/${acts[0].id}/edit`, `/ano/schedule/${acts[0].id}/attendance`, '/ano/register', '/ano/register?format=xlsx', '/ano/settings', '/ano/cadets?show=low', '/ano/cadets/new', '/ano/cadets/import', `/ano/cadets/${a.id}/edit`, '/ano/camps/new', '/ano/announcements/new']) {
    assert.equal((await sir.get(u)).status, 200, u);
  }
});
test('a duty for selected cadets is seen only by them', async () => {
  const [a, b] = [cadet({ batch: y }), cadet({ batch: y })];
  await sir.post('/ano/schedule', { kind: 'event', title: 'Special rally', days: day(1), [`start_${day(1)}`]: '08:00', [`end_${day(1)}`]: '12:00', selected_only: 1, cadets: a.id });
  await sir.post('/ano/announcements/new', { title: 'Secret notice', body: 'x', selected_only: 1, cadets: a.id });
  const [va, vb] = await Promise.all([visitor(a.reg_no), visitor(b.reg_no)]);
  const [ha, hb] = await Promise.all([va.text('/me'), vb.text('/me')]);
  assert.ok(ha.includes('Special rally') && ha.includes('Secret notice'));
  assert.ok(!hb.includes('Special rally') && !hb.includes('Secret notice'));
});
test('pin for a last camp, reply, select, and record who attended', async () => {
  const [a, b] = [cadet({ batch: y - 2 }), cadet({ batch: y - 2 })];
  const id = await camp();
  await sir.post(`/ano/camps/${id}/mark`, { cadets: a.id, do: 'last', pin_note: 'Please come' });
  const [va, vb] = await Promise.all([visitor(a.reg_no), visitor(b.reg_no)]);
  const [ha, hb] = await Promise.all([va.text('/me'), vb.text('/me')]);
  assert.ok(ha.includes('This is your last camp before the exam') && ha.includes('Please come'));
  assert.ok(!hb.includes('This is your last camp'));
  assert.ok((await sir.text(`/ano/camps/${id}`)).includes('1 pinned cadet has not replied'));
  assert.equal((await va.post(`/me/camps/${id}`, { answer: 'no', reason: '' })).status, 400);
  assert.equal((await va.post(`/me/camps/${id}`, { answer: 'yes' })).status, 303);
  assert.equal((await vb.post(`/me/camps/${id}`, { answer: 'no', reason: '' })).status, 303);
  await sir.post(`/ano/camps/${id}/mark`, { cadets: a.id, do: 'selected' });
  assert.equal((await va.post(`/me/camps/${id}`, { answer: 'no', reason: 'x' })).status, 400);
  assert.equal((await sir.post(`/ano/camps/${id}/complete`, { cadets: a.id })).status, 400);
  db.run('UPDATE camps SET start = ?, end = ?, reply_by = ? WHERE id = ?', day(-12), day(-3), day(-13), id);
  assert.equal((await sir.post(`/ano/camps/${id}/complete`, { cadets: a.id })).status, 303);
  const p = rules.pointsOf(a.id);
  assert.deepEqual([p.campPoints, p.noCamp], [10, false]);
  assert.equal(rules.pointsOf(b.id).noCamp, true);
  assert.equal((await sir.post(`/ano/camps/${id}/complete`, { cadets: a.id })).status, 400);
  for (const u of ['/me', '/me/schedule', '/me/attendance', '/me/camps', '/me/profile']) assert.equal((await va.get(u)).status, 200, u);
});
test('replies close after the date and other batches are not asked', async () => {
  const [a, b] = [cadet({ batch: y }), cadet({ batch: y - 1 })];
  const id = await camp({ batches: y, name: 'First years' });
  const [va, vb] = await Promise.all([visitor(a.reg_no), visitor(b.reg_no)]);
  assert.equal((await vb.post(`/me/camps/${id}`, { answer: 'yes' })).status, 404);
  db.run('UPDATE camps SET reply_by = ? WHERE id = ?', day(-1), id);
  assert.equal((await va.post(`/me/camps/${id}`, { answer: 'yes' })).status, 400);
});
test('issued rank lists stay the same after the rules change', async () => {
  const c = cadet({ batch: 2011 });
  db.run('INSERT INTO earlier_totals VALUES (?,1,30,5)', c.id);
  const res = await sir.post('/ano/ranks', { batch: 2011, as_of: now, [`r${c.id}`]: 'LCPL' });
  const url = res.headers.get('location');
  assert.equal(db.get('SELECT rank FROM cadets WHERE id = ?', c.id).rank, 'LCPL');
  const before = await sir.text(url);
  const s = Object.fromEntries(Object.entries(db.settings()).map(([k, v]) => [k, String(v)]));
  const types = Object.fromEntries(db.campTypes().flatMap((t) => [[`camp_name${t.id}`, t.name], [`camp_points${t.id}`, t.points]]));
  assert.equal((await sir.post('/ano/settings', { ...s, ...types, parade_points: 2 })).status, 303);
  assert.equal(rules.pointsOf(c.id).total, 65);
  assert.ok((await sir.text(url)).includes('<td class="n">35</td>') && before.includes('<td class="n">35</td>'));
  await sir.post('/ano/settings', { ...s, ...types });
  for (const u of [`${url}?format=xlsx`, '/ano/ranks?batch=2011&format=xlsx']) {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await (await sir.get(u)).arrayBuffer());
    assert.equal(book.worksheets[0].getRow(4).getCell(2).value, c.reg_no);
  }
});
test('Excel import reads the template, reports problems, and imports all or nothing', async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await (await sir.get('/ano/cadets/template.xlsx')).arrayBuffer());
  const ws = book.worksheets[0];
  const col = {};
  ws.getRow(1).eachCell((c, i) => { col[c.value] = i; });
  const put = (n, o) => { for (const [k, v] of Object.entries(o)) ws.getRow(n).getCell(col[k]).value = v; };
  put(2, { 'Regimental Number': 'TN2025SWIA9001', 'Cadet Name': 'Import One', 'Date of birth': '05/08/2006', 'Parades year 1': 30, 'Events year 1': 7 });
  put(3, { 'Regimental Number': 'NOPE', 'Cadet Name': 'Import Two' });
  const send = async () => { const f = new FormData(); f.append('file', new Blob([await book.xlsx.writeBuffer()]), 'c.xlsx'); return sir.post('/ano/cadets/import', f); };
  const bad = await send();
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /Row 3/);
  assert.equal(db.get("SELECT 1 FROM cadets WHERE name = 'Import One'"), undefined);
  put(3, { 'Regimental Number': 'TN2025SDIA9002' });
  const ok = await send();
  assert.equal(ok.status, 303);
  const temp = (await sir.next(ok)).match(/<code>([^<]+)<\/code>/)[1];
  const c = db.get("SELECT * FROM cadets WHERE name = 'Import One'");
  assert.deepEqual([c.division, c.batch, c.dob, rules.pointsOf(c.id).total], ['SW', 2025, '2006-08-05', 37]);
  assert.equal((await visitor(c.reg_no, temp)).login.status, 303);
});
