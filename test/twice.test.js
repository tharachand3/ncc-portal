// On a slow network a button gets pressed twice, or a page is loaded again. That must not save the same thing twice.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { db, dates, base, cadet, visitor, filled, PW, stop } from './helper.js';

after(stop);
const now = dates.today();
const sir = await visitor('sir');
const count = (table) => db.get(`SELECT COUNT(*) n FROM ${table}`).n;
const c = cadet({ name: 'Asha', reg_no: 'TN2024SDIA0500' });

test('every form that adds something adds it once, however often it is pressed', async () => {
  const camp = { name: 'CATC', type_id: 1, start: '2031-01-10', end: '2031-01-19', reply_by: '2031-01-05', seats_sd: 2 };
  const forms = [
    ['activities', '/ano/schedule/new?kind=event&from=2031-02-01', '/ano/schedule', 'Add to schedule', { title: 'Rally' }],
    ['announcements', '/ano/announcements/new', '/ano/announcements/new', 'Publish', { title: 'Dress', body: 'White' }],
    ['camps', '/ano/camps/new', '/ano/camps/new', 'Announce camp', camp],
    ['achievements', `/ano/cadets/${c.id}`, `/ano/cadets/${c.id}/achievements`, 'Add achievement', { title: 'Best cadet' }],
    ['cadet_extras', `/ano/cadets/${c.id}`, `/ano/cadets/${c.id}/extras`, 'placeholder="For example, Job"', { label: 'Job', value: 'TCS' }],
    ['camp_records', `/ano/cadets/${c.id}`, `/ano/cadets/${c.id}/camps`, 'Add camp', { name: 'CATC', start: '2025-01-01', end: '2025-01-10' }],
    ['rank_lists', '/ano/ranks?batch=2024', '/ano/ranks', 'Issue ranks', {}],
    ['cadets', '/ano/cadets/new', '/ano/cadets/new', 'Add cadet', { name: 'Bala', batch: 2024 }],
  ];
  for (const [table, page, to, button, typed] of forms) {
    const before = count(table);
    const sent = filled(await sir.text(page), button, typed);
    const [a, b] = await Promise.all([sir.post(to, sent), sir.post(to, sent)]);
    assert.deepEqual([a.status, b.status], [303, 303], table);
    assert.equal(a.headers.get('location'), b.headers.get('location'), table);
    assert.equal(count(table), before + 1, table);
    if (typed.title) { // going back, changing something and saving again is a new one
      await sir.post(to, { ...sent, title: 'Another' });
      assert.equal(count(table), before + 2, table);
    }
  }
});
test('a second press makes the browser drop the first one half way, and still only one is saved', async () => {
  /** Sends a form, and drops the connection after `ms` without waiting for the answer. */
  const press = (to, data, ms) => new Promise((ok) => {
    const body = new URLSearchParams(data).toString();
    const req = http.request(base + to, { method: 'POST', headers: { cookie: sir.cookie(), origin: base, 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body) } }, (res) => { res.resume(); ok(res.statusCode); });
    req.on('error', () => ok('dropped'));
    req.end(body);
    if (ms) setTimeout(() => req.destroy(new Error('dropped')), ms);
  });
  const before = count('cadets');
  const sent = filled(await sir.text('/ano/cadets/new'), 'Add cadet', { name: 'Tapped Twice', batch: 2024 });
  assert.equal(await press('/ano/cadets/new', sent, 15), 'dropped');
  assert.equal(await press('/ano/cadets/new', sent), 303);
  assert.equal(count('cadets'), before + 1);
  // The first one was refused after it was dropped: the second must not wait for ever.
  const wrong = { ...sent, name: 'Tapped twice' };
  assert.equal(await press('/ano/cadets/new', wrong, 2), 'dropped');
  assert.equal(await press('/ano/cadets/new', wrong), 400);
});
test('a refused form can be corrected and sent again', async () => {
  const sent = filled(await sir.text('/ano/announcements/new'), 'Publish', { title: 'Later', body: '' });
  assert.equal((await sir.post('/ano/announcements/new', sent)).status, 400);
  assert.equal((await sir.post('/ano/announcements/new', sent)).status, 400);
  assert.equal((await sir.post('/ano/announcements/new', { ...sent, body: 'Now' })).status, 303);
});
test('the page with new passwords can be loaded again, and is not lost by a second press', async () => {
  for (const name of ['No Login One', 'No Login Two']) db.run("INSERT INTO cadets (temp_id, name, division, batch) VALUES (?,?,'SW',2024)", `NCC2024-9${name.length}${name.at(-1)}`, name);
  const sent = filled(await sir.text('/ano/cadets'), 'Make their logins');
  const [a, b] = await Promise.all([sir.post('/ano/cadets/logins', sent), sir.post('/ano/cadets/logins', sent)]);
  assert.deepEqual([a.status, b.status], [303, 303]);
  assert.equal(a.headers.get('location'), b.headers.get('location'));
  const page = await sir.text(b.headers.get('location'));
  assert.equal(page.match(/<code>/g).length, 2);
  assert.equal(await sir.text(b.headers.get('location')), page, 'loaded again');
  assert.doesNotMatch(await (await visitor(c.reg_no)).text(b.headers.get('location')), /<code>/, 'only the ANO sees it');
  const [, username] = page.match(/Username<\/small>([^<]+)/);
  const [, password] = page.match(/<code>([^<]+)/);
  assert.equal((await visitor(username, password)).login.status, 303);
});
test('a cadet who gets a login or a number while logins are being made for all', async () => {
  const add = (name, n) => Number(db.run("INSERT INTO cadets (temp_id, name, division, batch) VALUES (?,?,'SD',2024)", `NCC2024-8${n}`, name).lastInsertRowid);
  const [one, two, three] = [add('Gets One Login', 1), add('Gets A Number', 2), add('Waits', 3)];
  const all = sir.post('/ano/cadets/logins');
  await new Promise((ok) => { setTimeout(ok, 20); });
  db.run("INSERT INTO users (username, password_hash, role, cadet_id) VALUES ('NCC2024-81','x','cadet',?)", one);
  db.run("UPDATE cadets SET reg_no = 'TN2024SDIA0882' WHERE id = ?", two);
  const page = await sir.next(await all);
  assert.equal(page.match(/<code>/g)?.length, 2);
  assert.deepEqual([two, three].map((id) => db.get('SELECT username FROM users WHERE cadet_id = ?', id)?.username), ['TN2024SDIA0882', 'NCC2024-83']);
});
test('the same Excel file imported twice does not make every cadet twice', async () => {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet('Cadets');
  ws.addRows([['Cadet Name', 'Division', 'Batch'], ['Deepa', 'SW', 2025], ['Elango', 'SD', 2025]]);
  const bytes = await book.xlsx.writeBuffer();
  const send = () => { const f = new FormData(); f.append('file', new Blob([bytes]), 'names.xlsx'); return sir.post('/ano/cadets/import', f); };
  assert.equal((await send()).status, 303);
  const res = await send();
  assert.equal(res.status, 400);
  assert.match(await res.text(), /Row 2: Deepa is already in batch 2025/);
  assert.equal(db.get('SELECT COUNT(*) n FROM cadets WHERE batch = 2025').n, 2);
  assert.equal((await sir.post('/ano/cadets/new', { name: 'deepa', division: 'SW', batch: 2025 })).status, 400);
  assert.equal((await sir.post('/ano/cadets/new', { name: 'Deepa', division: 'SW', batch: 2025, course: 'ECE' })).status, 303);
});
test('a save after the login has ended says so and can be sent again', async () => {
  const id = Number(db.run("INSERT INTO activities (kind, title, date, start, end) VALUES ('parade','Parade',?,'16:00','18:00')", now).lastInsertRowid);
  const v = await visitor('sir');
  const url = `/ano/schedule/${id}/attendance`;
  const sent = filled(await v.text(url), 'Save attendance', { [`c${c.id}`]: 'A' });
  db.run('DELETE FROM sessions');
  const res = await v.post(url, sent);
  const page = await res.text();
  assert.equal(res.status, 401);
  assert.match(page, /Your login has ended, so this is not saved yet/);
  // The login is on this same page, because an installed app has no second tab to log in on.
  assert.doesNotMatch(page, /target="_blank"/);
  const wrong = await v.post('/login', filled(page, 'type="password"', { username: 'sir', password: 'not-the-password' }));
  assert.equal(wrong.status, 401);
  const again = await v.post('/login', filled(await wrong.text(), 'type="password"', { username: 'sir', password: PW }));
  assert.equal(again.status, 200);
  const back = await again.text();
  assert.match(back, /not saved yet/);
  assert.deepEqual(filled(back, 'Save it now'), sent);
  assert.ok(back.includes(`action="${url}"`));
  assert.equal((await v.post(url, filled(back, 'Save it now'))).status, 303);
  assert.equal(db.get('SELECT status FROM attendance WHERE activity_id = ? AND cadet_id = ?', id, c.id).status, 'A');
  // Only a page of this portal can be the place to save to.
  for (const to of ['https://example.com/x', '//example.com', '/logout']) {
    const res = await (await visitor()).post('/login', { username: 'sir', password: PW, to, typed: '[["a","b"]]' });
    assert.equal(res.headers.get('location'), '/', to);
  }
  // A password typed in a form never goes back to the page.
  const other = await visitor();
  assert.doesNotMatch(await (await other.post('/ano/handover', { username: 'newano', password: 'my-own-password' })).text(), /my-own-password/);
});
test('a helper whose time is over is told that nothing was saved', async () => {
  const v = await visitor(c.reg_no);
  const res = await v.post('/ano/schedule/1/cancel', {});
  assert.equal(res.status, 403);
  assert.match(await res.text(), /Nothing was saved/);
});
