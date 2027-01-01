// What robots, broken networks and unusual typing send. None of it may look like a fault of the portal, and nothing may be lost silently.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, dates, rules, base, cadet, visitor, filled, stop, PW } from './helper.js';

after(stop);
const now = dates.today();
const sir = await visitor('sir');
const c = cadet({ name: 'Asha', batch: rules.joiningBatch() }); // in training whatever the year
const own = await visitor(c.reg_no);
const rec = Number(db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,1,'CATC','2025-01-01','2025-01-10')", c.id).lastInsertRowid);
const send = (v, url, body, headers = {}) => fetch(base + url, { method: 'POST', redirect: 'manual', body, headers: { cookie: v.cookie(), origin: base, ...headers } });

test('a post without a form is refused politely on every page that takes one', async () => {
  const anyone = await visitor();
  for (const [v, url] of [[anyone, '/login'], [sir, '/password'], [sir, '/ano/schedule'], [sir, '/ano/schedule/plan'], [sir, '/ano/cadets/new'], [sir, '/ano/cadets/sheet'], [sir, '/ano/camps/new'],
    [sir, '/ano/announcements/new'], [sir, '/ano/helpers'], [sir, '/ano/settings'], [sir, '/ano/previous/add'], [sir, '/ano/username'], [sir, '/ano/handover']]) {
    for (const [body, type] of [[undefined, {}], ['{"a":1}', { 'content-type': 'application/json' }], ['{', { 'content-type': 'application/json' }]]) {
      const res = await send(v, url, body, type);
      assert.ok(res.status < 500, `${url} gave ${res.status}`);
    }
  }
});
test('an upload that breaks off half way says so, and keeps nothing', async () => {
  const part = (box) => `--zz\r\nContent-Disposition: form-data; name="${box}"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\nabc`;
  for (const [v, url, box] of [[sir, `/ano/cadets/${c.id}/documents`, 'files'], [sir, '/ano/cadets/import', 'file'], [sir, '/ano/backups/upload', 'file'], [own, `/me/camps/${rec}/photos`, 'files']]) {
    for (const type of ['multipart/form-data; boundary=zz', 'multipart/form-data']) {
      const res = await send(v, url, part(box), { 'content-type': type });
      assert.equal(res.status, 400, `${url} with ${type}`);
      assert.match(await res.text(), /did not arrive completely, so nothing was uploaded/);
    }
  }
  assert.equal(db.get('SELECT COUNT(*) n FROM documents').n + db.get('SELECT COUNT(*) n FROM photos').n, 0);
});
test('a damaged hidden box in a form is ignored', async () => {
  const id = Number(db.run("INSERT INTO announcements (title, body, created_at) VALUES ('Dress','White',?)", now).lastInsertRowid);
  const url = `/ano/announcements/${id}/edit`;
  for (const was of ['null', '5', '"x"', '[]', '{']) {
    const res = await sir.post(url, { ...filled(await sir.text(url), 'Save changes'), was, title: `Dress ${was.length}` });
    assert.equal(res.status, 303, was);
  }
  assert.equal(db.get('SELECT title FROM announcements WHERE id = ?', id).title, 'Dress 1');
});
test('a long title that is cut in the middle of an emoji is saved and confirmed', async () => {
  const res = await sir.post('/ano/schedule', { kind: 'event', title: `${'x'.repeat(99)}😀`, days: now, [`start_${now}`]: '08:00', [`end_${now}`]: '10:00', selected_only: 0, division: '' });
  assert.equal(res.status, 303);
  assert.equal(db.get('SELECT title FROM activities ORDER BY id DESC').title, 'x'.repeat(99));
  assert.match(await sir.next(res), /added on/);
});
test('a name that nobody can see is a missing name', async () => {
  const before = db.get('SELECT COUNT(*) n FROM cadets').n;
  for (const name of ['\u200b', '\u200b \u2060', '\u00a0', '\u0007']) {
    const res = await sir.post('/ano/cadets/new', { name, division: 'SD', batch: 2024 });
    assert.equal(res.status, 400, JSON.stringify(name));
    assert.match(await res.text(), /The name is missing/);
    assert.equal((await sir.post('/ano/cadets/sheet', { batch: 2024, name_SD0: name, course_SD0: 'CSE' })).status, 400);
  }
  assert.equal(db.get('SELECT COUNT(*) n FROM cadets').n, before);
  // Letters that need a joiner, as some Indian scripts do, stay as they were typed.
  assert.equal((await sir.post('/ano/cadets/new', { name: 'ശ്രീ\u200dജ', division: 'SW', batch: 2024 })).status, 303);
  assert.ok(db.get('SELECT 1 FROM cadets WHERE name = ?', 'ശ്രീ\u200dജ'));
});
test('more names than one sheet can take are refused, not dropped', async () => {
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`name_SD${i}`, `Person ${i}`]));
  const before = db.get('SELECT COUNT(*) n FROM cadets').n;
  for (const [url, top, more] of [['/ano/cadets/sheet', 400, { batch: 2025 }], ['/ano/previous/add', 300, { batch: 2015, all: '' }]]) {
    const res = await sir.post(url, { ...more, ...many(top + 1) });
    assert.equal(res.status, 400, url);
    assert.match(await res.text(), new RegExp(`at most ${top} names`));
  }
  assert.equal(db.get('SELECT COUNT(*) n FROM cadets').n, before);
  assert.equal((await sir.post('/ano/cadets/sheet', { batch: 2025, ...many(400) })).status, 303);
  assert.equal(db.get('SELECT COUNT(*) n FROM cadets').n, before + 400);
});
test('one cadet is written as one cadet', async () => {
  db.run('DELETE FROM cadets WHERE id <> ?', c.id);
  db.run('DELETE FROM users WHERE cadet_id = ?', c.id);
  const page = await sir.text('/ano/cadets');
  assert.match(page, /1 cadet has no login yet/);
  assert.match(page, /Make a login for 1 cadet\?/);
  assert.match(page, /1 cadet in total/);
  const camp = Number(db.run("INSERT INTO camps (type_id, name, start, end, reply_by) VALUES (1,'Cadre',?,?,?)", dates.addDays(now, -5), dates.addDays(now, -1), dates.addDays(now, -6)).lastInsertRowid);
  assert.match(await sir.next(await sir.post(`/ano/camps/${camp}/complete`, { cadets: c.id })), /Camp closed\. 1 cadet now has it on their record/);
});
test('a very long confirmation still reaches the next page', async () => {
  // A browser throws away a cookie of more than 4096 letters, and one Tamil letter takes nine of them.
  const names = Array.from({ length: 8 }, (_, i) => `${'இரத்ததானம்'.repeat(7)}${i}`);
  const res = await sir.post('/ano/settings', filled(await sir.text('/ano/settings'), 'Save settings', { kind_name_new: names, kind_points_new: names.map(() => '5') }));
  const cookie = res.headers.getSetCookie().find((x) => x.startsWith('ncc_note='));
  assert.ok(cookie.length < 4000, `${cookie.length} letters`);
  assert.match(await sir.next(res), /Settings saved\./);
});
test('an address that cannot be read says so', async () => {
  const res = await sir.get('/ano/cadets/%E0%A4%A');
  assert.equal(res.status, 400);
  const page = await res.text();
  assert.match(page, /This address is not complete or has a mistake in it/);
  assert.doesNotMatch(page, /Something went wrong/);
});
test('a confirmation is not lost when the next page only sends the browser on', async () => {
  const who = cadet({ name: 'New Password' });
  const v = await visitor(who.reg_no);
  let res = await v.post('/password', { current: PW, next: 'my-own-password', again: 'my-own-password' });
  const jar = new Map();
  const keep = () => res.headers.getSetCookie().forEach((x) => { const [, k, value] = x.match(/^([^=]+)=([^;]*)/); if (value) jar.set(k, value); else jar.delete(k); });
  keep();
  while (res.status >= 300 && res.status < 400) {
    res = await fetch(new URL(res.headers.get('location'), base), { redirect: 'manual', headers: { cookie: [...jar].map((x) => x.join('=')).join('; ') } });
    keep();
  }
  assert.match(await res.text(), /class="note no-print" role="status">Password saved\./);
  assert.ok(!jar.has('ncc_note'), 'it is shown once');
});
test('a form never shows the value of a box as a stray word in the page', async () => {
  const id = Number(db.run("INSERT INTO activities (date, kind, title, start, end, selected_only) VALUES (?,'parade','Parade','16:00','18:00',0)", now).lastInsertRowid);
  const page = await (await sir.get(`/ano/schedule/${id}/edit`)).text();
  assert.match(page, /name="selected_only" value="0" checked>/);
  assert.match(page, /name="selected_only" value="1" *>/);
});
test('a delete asks first even when the script of the page did not arrive', async () => {
  const id = Number(db.run('INSERT INTO announcements (title, body, created_at) VALUES (?,?,?)', `Sir's "first" <b>notice</b>`, 'Hi', now).lastInsertRowid);
  const url = `/ano/announcements/${id}/delete`;
  const there = () => db.get('SELECT COUNT(*) n FROM announcements WHERE id = ?', id).n;
  const form = filled(await (await sir.get('/ano/announcements')).text(), url, {}, true);
  assert.equal(form.ask, `Delete Sir's "first" <b>notice</b>? This cannot be undone.`);
  const asked = await sir.post(url, { ...form, more: ['1', '2'] });
  const page = await asked.text();
  assert.equal(asked.status, 200);
  assert.match(page, /Are you sure\?/);
  assert.match(page, /Delete Sir&#39;s &quot;first&quot; &lt;b&gt;notice/);
  assert.equal(there(), 1, 'nothing is deleted before the answer');
  const yes = filled(page, url, {}, true);
  assert.deepEqual(yes, { more: ['1', '2'] }, 'the rest of the form is kept, and it is not asked twice');
  assert.equal((await sir.post(url, yes)).status, 303);
  assert.equal(there(), 0);
});
