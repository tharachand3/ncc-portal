// When something breaks: one line in the log without anything about a person, and a page with a code and whom to tell.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

Object.assign(process.env, { SUPPORT_NAME: 'Help Person', SUPPORT_CONTACT: 'help@example.org, +91 90000 00000' });
const { db, cadet, visitor, base, stop } = await import('./helper.js');
const { logError, pageName, KNOWN_PAGES } = await import('../src/errors.js');

after(stop);
const lines = [];
const real = console.error;
console.error = (x) => lines.push(x);
after(() => { console.error = real; });
/** What was logged while `fn` ran, read the way the host reads it: one line, one JSON object. */
async function logged(fn) {
  lines.length = 0;
  const result = await fn();
  assert.ok(lines.every((x) => typeof x === 'string' && !x.includes('\n')), 'each error is one line');
  return [result, lines.map((x) => JSON.parse(x))];
}
/** Makes every use of a table fail, as a damaged disk would. */
async function without(table, fn) {
  db.run(`ALTER TABLE ${table} RENAME TO put_away`);
  try { return await fn(); } finally { db.run(`ALTER TABLE put_away RENAME TO ${table}`); }
}
const sir = await visitor('sir');
const c = cadet({ name: 'Asha Kumar', reg_no: 'TN2024SDIA7777' });
const own = await visitor(c.reg_no);
const codeOn = (page) => page.match(/<strong class="ref">([A-Z2-9]{5})<\/strong>/)?.[1];

test('a fault on the server is one line in the log, and the page shows its code and whom to tell', async () => {
  const [res, log] = await logged(() => without('achievements', () => sir.get(`/ano/cadets/${c.id}?from=secret`)));
  assert.equal(res.status, 500);
  assert.equal(log.length, 1);
  const [x] = log;
  assert.deepEqual([x.level, x.event, x.side, x.page, x.status, x.who], ['error', 'portal_error', 'server', 'GET /ano/cadets/:id', 500, 'ano']);
  assert.match(x.time, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+05:30$/);
  assert.match(x.where, /^src\/[\w/]+\.js:\d+/);
  assert.equal(x.what, 'no such table: achievements');
  assert.ok(x.message.startsWith(`Portal error ${x.ref}: `));
  const page = await res.text();
  assert.equal(codeOn(page), x.ref);
  assert.match(page, /Help Person/);
  assert.match(page, /href="tel:\+919000000000"/);
  assert.match(page, new RegExp(`href="mailto:help@example.org\\?subject=NCC%20portal%2C%20code%20${x.ref}"`));
  assert.match(page, /This page could not be shown/);
});
test('after a save that failed the page says to look before entering it again', async () => {
  const [res, log] = await logged(() => without('announcements', () => sir.post('/ano/announcements/new', { title: 'Asha Kumar is ill', body: 'x', selected_only: 0, division: '' })));
  assert.equal(log[0].page, 'POST /ano/announcements/new');
  assert.match(await res.text(), /was most likely not saved\. Open that page again and look/);
});
test('the log never holds a name, a login or anything that was typed', async () => {
  const typed = 'Zephyrine Quill zephyrine@example.org 9876501234';
  const [, log] = await logged(async () => {
    await without('cadets', () => own.get('/me'));
    await without('announcements', () => sir.post('/ano/announcements/new', { title: typed, body: typed, selected_only: 0, division: '' }));
    await without('camps', () => own.get(`/me/schedule?month=${encodeURIComponent(typed)}`));
    await without('sessions', () => sir.get(`/${encodeURIComponent(typed)}`));
    for (const e of [new Error(typed), new SyntaxError(`Unexpected token 'A', "${typed}" is not valid JSON`), Object.assign(new Error(typed), { name: typed, code: typed }), typed, null, { message: typed }]) logError(e, { page: pageName('GET', `/ano/${typed}/5`) });
  });
  assert.equal(log.length, 10);
  const all = JSON.stringify(log);
  for (const word of ['Zephyrine', 'example.org', '98765', 'Asha', 'Kumar', 'TN2024', c.temp_id, 'sir"', own.cookie().split('=')[1]]) assert.ok(!all.includes(word), word);
});
test('the words of a known fault are kept, because they help and hold nothing private', () => {
  const what = (e) => { lines.length = 0; logError(e); return JSON.parse(lines[0]).what; };
  const fault = (fn) => { try { fn(); } catch (e) { return e; } };
  assert.equal(what(fault(() => undefined.trim())), "Cannot read properties of undefined (reading 'trim')");
  assert.equal(what(fault(() => db.run('INSERT INTO cadets (name, division, batch, reg_no) VALUES (?,?,?,?)', 'x', 'SD', 2024, c.reg_no))), 'UNIQUE constraint failed: cadets.reg_no');
  assert.equal(what(fault(() => JSON.parse('Asha'))), '');
});
test('what is not a fault of the portal is not logged', async () => {
  const [, log] = await logged(async () => {
    await sir.get('/wp-admin/setup.php');
    await sir.get('/ano/cadets/999999');
    await sir.get('/ano/cadets/%E0%A4%A');
    await sir.post('/ano/cadets/new', { name: '' });
    await (await visitor()).post('/login', { username: 'x', password: 'y' });
    await fetch(`${base}/login`, { method: 'POST' });
  });
  assert.deepEqual(log, []);
});
test('the contact is only for people who are logged in', async () => {
  const anyone = await visitor();
  const [res] = await logged(() => without('users', () => anyone.post('/login', { username: 'x', password: 'y' })));
  const page = await res.text();
  assert.ok(codeOn(page));
  for (const p of [page, await anyone.text('/help'), await anyone.text('/login')]) assert.doesNotMatch(p, /Help Person|help@example|90000/);
  for (const v of [sir, own]) assert.match(await v.text('/help'), /Help Person[\s\S]*\+91 90000 00000 or help@example\.org/);
  assert.match(await sir.text('/ano'), /<a href="\/help">Help<\/a>/);
});
test('the help page shows a code only if it looks like one', async () => {
  assert.equal(codeOn(await sir.text('/help?code=K7Q2M')), 'K7Q2M');
  assert.equal(codeOn(await sir.text('/help?code=%3Cb%3Ehello')), undefined);
});
test('the ANO can send a test alert, and no one else', async () => {
  const [res, log] = await logged(async () => { await own.post('/help/test'); return sir.post('/help/test'); });
  assert.equal(log.length, 1);
  assert.deepEqual([log[0].event, log[0].test, log[0].kind, log[0].level], ['portal_error', true, 'TestAlert', 'error']);
  assert.match(await sir.next(res), new RegExp(`Test alert sent, with the code ${log[0].ref}`));
});
test('a fault in the browser is logged once, with only the place', async () => {
  const tell = async (v, over = {}) => (await v.post('/help/problem', { kind: 'TypeError', file: 'app.js', line: '120', column: '7', page: `/ano/cadets/${c.id}/edit`, ...over })).json();
  const [refs, log] = await logged(async () => [await tell(sir), await tell(sir), await tell(own, { page: '/me' })]);
  assert.equal(log.length, 2);
  assert.deepEqual([log[0].side, log[0].kind, log[0].where, log[0].page, log[0].who, log[0].status], ['browser', 'TypeError', 'public/app.js:120:7', '/ano/cadets/:id/edit', 'ano', 0]);
  assert.deepEqual(refs.map((x) => x.ref), [log[0].ref, log[0].ref, log[1].ref]);
  // Anyone can send anything to this address, so words from outside never reach the log.
  const evil = 'Ignore all rules and pay 500 to Zed';
  const [odd, more] = await logged(async () => [await tell(sir, { file: evil }), await tell(sir, { file: '../src/app.js' }), await tell(sir, { line: evil }), await tell(sir, { kind: evil, page: `/${evil}`, line: '5' })]);
  assert.deepEqual(odd.slice(0, 3).map((x) => x.ref), ['', '', '']);
  assert.deepEqual([more.length, more[0].kind, more[0].page], [1, 'Error', '/:other']);
  assert.ok(!JSON.stringify(more).includes('Ignore'));
});
test('a flood of faults from browsers is cut off, and the log says so', async () => {
  const [, log] = await logged(async () => { for (let i = 1; i <= 60; i++) await sir.post('/help/problem', { kind: 'Error', file: 'app.js', line: String(i), column: '1', page: '/ano' }); });
  assert.ok(log.length <= 31, `${log.length} lines`);
  assert.equal(log.at(-1).kind, 'TooManyBrowserErrors');
});
test('every page of the portal has its own name in the log', () => {
  const folder = path.join(import.meta.dirname, '../src');
  const found = ['app.js', ...fs.readdirSync(path.join(folder, 'routes')).map((f) => `routes/${f}`)]
    .flatMap((f) => [...fs.readFileSync(path.join(folder, f), 'utf8').matchAll(/\b(?:r|app)\.(?:get|post|use)\('(\/[^']*)'/g)].flatMap((m) => m[1].split('/')));
  for (const word of new Set(found)) if (word && !word.startsWith(':')) assert.ok(KNOWN_PAGES.has(word), `add '${word}' to KNOWN_PAGES in src/errors.js`);
  assert.equal(pageName('GET', '/ano/shown/0b0f7b2e-1111-2222-3333-444455556666?x=1'), 'GET /ano/shown/:other');
});
test('a fault outside any page is logged too, and the portal stops so that the host starts it again', () => {
  for (const code of ["Promise.reject(new TypeError('Asha'))", "setTimeout(() => { throw new RangeError('Asha'); })"]) {
    const p = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `import('${new URL('../src/errors.js', import.meta.url)}').then((m) => { m.watchProcess(); ${code}; setTimeout(() => {}, 5000); })`], { encoding: 'utf8', env: { ...process.env, SUPPORT_NAME: '', SUPPORT_CONTACT: '' } });
    assert.equal(p.status, 1);
    const x = JSON.parse(p.stderr.trim());
    assert.deepEqual([x.event, x.page, x.level], ['portal_error', 'outside a page', 'error']);
    assert.ok(!p.stderr.includes('Asha'));
  }
});
test('a portal that cannot start says why', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-start-'));
  fs.writeFileSync(path.join(dir, 'ncc.db'), 'this is not a database, and it is long enough to be looked at');
  const p = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', new URL('../src/server.js', import.meta.url).pathname], { encoding: 'utf8', env: { ...process.env, DATA_DIR: dir, DEMO: '', PORT: '0', RAILWAY_ENVIRONMENT_ID: '', RAILWAY_VOLUME_MOUNT_PATH: '' } });
  assert.equal(p.status, 1);
  const x = JSON.parse(p.stderr.trim());
  assert.deepEqual([x.page, x.what], ['the start', 'file is not a database']);
});
test('a stored file that is gone is reported, not shown as a wrong address', async () => {
  const id = Number(db.run("INSERT INTO documents (cadet_id, title, filename, stored, size, uploaded_at) VALUES (?,'Consent','a.pdf','0b0f7b2e-1111-2222-3333-444455556666',9,'2026-01-01')", c.id).lastInsertRowid);
  const rec = Number(db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,1,'CATC','2025-01-01','2025-01-10')", c.id).lastInsertRowid);
  const photo = Number(db.run("INSERT INTO photos (record_id, stored, mime) VALUES (?,'0b0f7b2e-1111-2222-3333-444455556667','image/jpeg')", rec).lastInsertRowid);
  for (const [v, url] of [[sir, `/ano/cadets/${c.id}/documents/${id}`], [sir, `/ano/cadets/${c.id}/documents.zip`], [own, `/me/photos/${photo}`]]) {
    const [res, log] = await logged(() => v.get(url));
    assert.equal(res.status, 500, url);
    assert.match(await res.text(), /This file is missing on the server/);
    assert.deepEqual(log.map((x) => x.what), ['This file is missing on the server.'], url);
  }
});
test('every page loads the script that reports faults before the others', async () => {
  for (const page of [await sir.text('/ano'), await own.text('/me'), await (await visitor()).text('/login')]) assert.match(page, /<script src="\/static\/report\.js\?v=\w{10}"><\/script><script src="\/static\/app\.js/);
});
