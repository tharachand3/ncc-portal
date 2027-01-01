import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import JSZip from 'jszip';
import { db, dates, base, cadet, visitor, stop, PW } from './helper.js';
import { list, folder, problemWith } from '../src/backups.js';
import http from 'node:http';
import { restart } from '../src/routes/backups.js';

const started = new Set();
after(() => { stop(); for (const p of started) p.kill('SIGKILL'); }); // a failed test must not leave a program running
let restarts = 0;
restart.now = () => { restarts++; };
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 7)]);
const upload = (o, name, buf) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); f.append(name, new Blob([buf]), 'x.jpg'); return f; };
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const read = (file, sql) => { const c = new DatabaseSync(file, { readOnly: true }); const x = c.prepare(sql).all(); c.close(); return x; };

/** The real program in its own folder, as on the host. */
async function run(dir, env = {}) {
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', new URL('../src/server.js', import.meta.url).pathname],
    { env: { ...process.env, DATA_DIR: dir, PORT: '0', SETUP_KEY: '', RAILWAY_GIT_COMMIT_SHA: '', RAILWAY_ENVIRONMENT_ID: '', RAILWAY_VOLUME_MOUNT_PATH: '', ...env } });
  started.add(p);
  let out = '';
  p.stdout.on('data', (b) => { out += b; });
  p.stderr.on('data', (b) => { out += b; });
  const ended = new Promise((ok) => { p.on('exit', ok); });
  while (!/localhost:\d+/.test(out) && p.exitCode === null) await wait(20);
  let cookie = '';
  const at = () => `http://localhost:${out.match(/localhost:(\d+)/)[1]}`;
  const go = async (url, o = {}) => {
    const res = await fetch(at() + url, { redirect: 'manual', ...o, headers: { cookie, origin: at() } });
    for (const c of res.headers.getSetCookie()) if (c.startsWith('ncc_session=')) cookie = c.split(';')[0];
    return res;
  };
  return { go, post: (url, body) => go(url, { method: 'POST', body: body instanceof FormData ? body : new URLSearchParams(body) }), ended, stop: () => { p.kill('SIGTERM'); return ended; }, log: () => out };
}

test('a downloaded copy brings everything back on a brand new server', async () => {
  const sir = await visitor('sir');
  const c = cadet({ name: 'Kept Cadet' });
  await sir.post(`/ano/cadets/${c.id}/documents`, upload({ title: 'Medical' }, 'files', JPG));
  assert.match(await sir.text('/ano'), /Download a backup/);
  const res = await sir.get('/ano/backups/download');
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.doesNotMatch(await sir.text('/ano'), /Download a backup/);
  const zip = await JSZip.loadAsync(bytes);
  assert.ok(zip.file('ncc.db') && zip.file(/^files\//).length === 1);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-new-'));
  let fresh = await run(dir, { SETUP_KEY: 'key-for-the-new-one' });
  await fresh.post('/setup', { key: 'key-for-the-new-one', username: 'someone', next: 'only-for-a-while', again: 'only-for-a-while' });
  assert.equal((await fresh.post('/ano/backups/upload', upload({ password: 'wrong-password' }, 'file', bytes))).status, 400);
  assert.equal((await fresh.post('/ano/backups/upload', upload({ password: 'only-for-a-while' }, 'file', JPG))).status, 400);
  assert.equal((await fresh.post('/ano/backups/upload', upload({ password: 'only-for-a-while' }, 'file', bytes))).status, 200);
  assert.equal(await fresh.ended, 1); // it stops, and the host starts it again

  fresh = await run(dir);
  assert.equal((await fresh.post('/login', { username: 'someone', password: 'only-for-a-while' })).status, 401);
  assert.equal((await fresh.post('/login', { username: 'sir', password: PW })).status, 303);
  assert.match(await (await fresh.go('/ano/cadets')).text(), /Kept Cadet/);
  const doc = db.get('SELECT id FROM documents WHERE cadet_id = ?', c.id).id;
  assert.ok(Buffer.from(await (await fresh.go(`/ano/cadets/${c.id}/documents/${doc}`)).arrayBuffer()).equals(JPG));
  await fresh.stop();
});

test('going back to a copy undoes a mistake, and can itself be undone', async () => {
  const sir = await visitor('sir');
  const c = cadet({ name: 'Before Mistake' });
  await sir.post(`/ano/cadets/${c.id}/documents`, upload({ title: 'Consent' }, 'files', JPG));
  await sir.post('/ano/backups');
  const copy = list()[0];
  const doc = db.get('SELECT * FROM documents WHERE cadet_id = ?', c.id);
  await sir.post(`/ano/cadets/${c.id}/documents/${doc.id}/delete`);
  db.run("UPDATE cadets SET name = 'Wrong Name' WHERE id = ?", c.id);

  assert.match(await sir.text(`/ano/backups/${copy.id}/restore`), /Everything entered after that is taken away/);
  assert.equal((await sir.post(`/ano/backups/${copy.id}/restore`, { password: 'not-it-at-all' })).status, 400);
  assert.equal((await sir.post(`/ano/backups/${copy.id}/restore`, { password: PW })).status, 200);
  await wait(400);
  assert.equal(restarts, 1);
  // What the portal finds when it starts again: the old name, the deleted file, and nobody logged in.
  const next = path.join(process.env.DATA_DIR, 'ncc-next.db');
  assert.equal(read(next, `SELECT name FROM cadets WHERE id = ${c.id}`)[0].name, 'Before Mistake');
  assert.equal(read(next, 'SELECT COUNT(*) n FROM sessions')[0].n, 0);
  assert.ok(fs.existsSync(path.join(process.env.DATA_DIR, 'files', doc.stored)));
  const undo = list().find((b) => b.kind === 'restore');
  assert.equal(read(path.join(folder(undo), 'ncc.db'), `SELECT name FROM cadets WHERE id = ${c.id}`)[0].name, 'Wrong Name');
  fs.rmSync(next);
});

test('an update copies the records first and keeps them, and so does going back to the older version', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-update-'));
  const kinds = () => fs.readdirSync(path.join(dir, 'backups')).map((x) => x.split('-').at(-1));
  let p = await run(dir, { SETUP_KEY: 'key-for-an-update', RAILWAY_GIT_COMMIT_SHA: 'one' });
  await p.post('/setup', { key: 'key-for-an-update', username: 'ano', next: 'sir-password-1', again: 'sir-password-1' });
  await p.post('/ano/cadets/sheet', { batch: 2026, name_SD0: 'Stays Here' });
  await p.stop();
  for (const [version, copies] of [['two', 1], ['two', 1], ['one', 2]]) { // an update, a plain restart, and going back
    p = await run(dir, { RAILWAY_GIT_COMMIT_SHA: version });
    assert.equal((await p.post('/login', { username: 'ano', password: 'sir-password-1' })).status, 303);
    assert.match(await (await p.go('/ano/cadets')).text(), /Stays Here/);
    await p.stop();
    assert.equal(kinds().filter((k) => k === 'update').length, copies, version);
  }
  assert.equal(kinds().filter((k) => k === 'daily').length, 1); // one a day, however often it starts
});

test('downloading an old copy does not count as this week’s backup', async () => {
  const sir = await visitor('sir');
  db.setMeta('downloaded_on', dates.addDays(dates.today(), -20));
  await sir.post('/ano/backups');
  const made = list()[0];
  // The name of a copy holds the day in London time. From midnight to 5:30 in the morning that is the day before.
  const old = made.id.replace(/^\d{4}-\d\d-\d\d/, dates.addDays(made.id.slice(0, 10), -12));
  fs.renameSync(folder(made), path.join(path.dirname(folder(made)), old));
  await (await sir.get(`/ano/backups/${old}/download`)).arrayBuffer();
  assert.match(await sir.text('/ano'), /The last one is 12 days old/);
  await (await sir.get('/ano/backups/download')).arrayBuffer();
  assert.doesNotMatch(await sir.text('/ano'), /Download a backup/);
});
test('a copy that is still being downloaded is not cleared away by newer ones', async () => {
  const sir = await visitor('sir');
  const c = cadet();
  for (let i = 0; i < 3; i++) await sir.post(`/ano/cadets/${c.id}/documents`, upload({ title: `Big ${i}` }, 'files', Buffer.concat([JPG, Buffer.alloc(9 * 1024 * 1024, i)])));
  const slow = await sir.get('/ano/backups/download'); // the answer has begun, but most of it is not read yet
  for (let i = 0; i < 3; i++) await (await sir.get('/ano/backups/download')).arrayBuffer();
  const zip = await JSZip.loadAsync(Buffer.from(await slow.arrayBuffer()));
  assert.ok(zip.file('ncc.db'));
  await (await sir.get('/ano/backups/download')).arrayBuffer();
  assert.ok(list().filter((b) => b.kind === 'download').length <= 3);
});
test('going back to a copy also finishes when the phone loses the network half way', async () => {
  const sir = await visitor('sir');
  await sir.post('/ano/backups');
  const copy = list()[0];
  const before = restarts;
  const login = sir.login.headers.getSetCookie().findLast((x) => x.startsWith('ncc_session=')).split(';')[0];
  const body = new URLSearchParams({ password: PW }).toString();
  await new Promise((ok) => {
    const req = http.request(`${base}/ano/backups/${copy.id}/restore`, { method: 'POST', headers: { cookie: login, origin: base, 'content-type': 'application/x-www-form-urlencoded', 'content-length': body.length } });
    req.on('error', () => {});
    req.on('close', ok);
    req.end(body);
    setTimeout(() => req.destroy(), 30); // gone while the password is still being checked
  });
  await wait(3600);
  const next = path.join(process.env.DATA_DIR, 'ncc-next.db');
  assert.ok(fs.existsSync(next));
  fs.rmSync(next);
  assert.equal(restarts - before, 1, 'a copy that is ready is put in place at once, not at some later start');
});

test('a damaged, foreign or newer copy is refused, and cadets never see backups', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-bad-'));
  const file = path.join(dir, 'ncc.db');
  fs.writeFileSync(file, 'not a database at all, only some text that is long enough to look at');
  assert.match(problemWith(file), /not a copy/);
  fs.copyFileSync(path.join(folder(list()[0]), 'ncc.db'), file);
  assert.equal(problemWith(file), null);
  const c = new DatabaseSync(file);
  c.exec('PRAGMA user_version = 99');
  c.close();
  assert.match(problemWith(file), /newer version/);
  const newer = await run(dir);
  assert.equal(await newer.ended, 1);
  assert.match(newer.log(), /newer version/);

  const v = await visitor(cadet().reg_no);
  for (const u of ['/ano/backups', '/ano/backups/download', `/ano/backups/${list()[0].id}/download`]) assert.equal((await v.get(u)).headers.get('location'), '/', u);
  assert.equal((await (await visitor('sir')).get('/ano/backups/..%2F..%2Fncc.db/download')).status, 404);
});
