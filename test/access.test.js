import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, cadet, visitor, stop, base, PW } from './helper.js';

after(stop);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
const form = (o, name, buf) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); f.append('files', new Blob([buf]), name); return f; };

test('pages need a login, and cadets cannot open or use ANO pages', async () => {
  const c = cadet();
  const anon = await visitor();
  for (const u of ['/ano', '/me', '/ano/cadets/1', '/password']) assert.equal((await anon.get(u)).headers.get('location'), '/login');
  const v = await visitor(c.reg_no);
  for (const u of ['/ano', '/ano/cadets', `/ano/cadets/${c.id}`, `/ano/cadets/${c.id}/documents.zip`, '/ano/ranks', '/ano/register', '/ano/settings', '/ano/schedule']) {
    assert.equal((await v.get(u)).headers.get('location'), '/', u);
  }
  await v.post(`/ano/cadets/${c.id}/earlier`, { p1: 99, e1: 0, p2: 0, e2: 0, p3: 0, e3: 0 });
  assert.equal(db.get('SELECT COUNT(*) n FROM earlier_totals').n, 0);
  assert.equal((await (await visitor('sir')).get('/me')).headers.get('location'), '/');
});
test('posts from another website are refused', async () => {
  const v = await visitor('sir');
  assert.equal((await v.post('/logout', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/login`, { method: 'POST' })).status, 403);
  assert.equal((await v.get('/ano')).status, 200);
});
test('guessing is slowed down and a left cadet cannot log in', async () => {
  const c = cadet();
  for (let i = 0; i < 8; i++) assert.equal((await visitor(c.reg_no, 'wrong')).login.status, 401);
  assert.equal((await visitor(c.reg_no)).login.status, 429);
  const d = cadet();
  const v = await visitor(d.reg_no);
  assert.equal((await v.get('/me')).status, 200);
  db.run('UPDATE cadets SET active = 0 WHERE id = ?', d.id);
  assert.equal((await v.get('/me')).status, 302);
  assert.equal((await visitor(d.reg_no)).login.status, 401);
});
test('a temporary password must be changed before anything else', async () => {
  const c = cadet();
  db.run('UPDATE users SET must_change = 1 WHERE cadet_id = ?', c.id);
  const v = await visitor(c.reg_no);
  assert.equal((await v.get('/me')).headers.get('location'), '/password');
  assert.equal((await v.post('/password', { current: PW, next: 'short', again: 'short' })).status, 400);
  assert.equal((await v.post('/password', { current: PW, next: 'a-brand-new-one', again: 'a-brand-new-one' })).status, 303);
  assert.equal((await v.get('/me')).status, 200);
});
test('photos are private to one cadet, documents to the ANO', async () => {
  const [a, b] = [cadet(), cadet()];
  const rec = Number(db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,1,'CATC','2025-01-01','2025-01-10')", a.id).lastInsertRowid);
  const [va, vb, sir] = await Promise.all([visitor(a.reg_no), visitor(b.reg_no), visitor('sir')]);
  assert.equal((await va.post(`/me/camps/${rec}/photos`, form({}, 'x.jpg', Buffer.from('<script>alert(1)</script>')))).status, 400);
  assert.equal((await va.post(`/me/camps/${rec}/photos`, form({}, 'x.jpg', JPG))).status, 303);
  assert.equal((await vb.post(`/me/camps/${rec}/photos`, form({}, 'x.jpg', JPG))).status, 404);
  const p = db.get('SELECT * FROM photos').id;
  const own = await va.get(`/me/photos/${p}`);
  assert.deepEqual([own.status, own.headers.get('content-type')], [200, 'image/jpeg']);
  assert.equal((await vb.get(`/me/photos/${p}`)).status, 404);
  assert.equal((await vb.post(`/me/photos/${p}/delete`)).status, 404);
  assert.equal((await sir.get(`/me/photos/${p}`)).status, 302);

  assert.equal((await sir.post(`/ano/cadets/${a.id}/documents`, form({ title: 'Bad' }, 'a.exe', JPG))).status, 400);
  assert.equal((await sir.post(`/ano/cadets/${a.id}/documents`, form({ title: 'Medical' }, 'a.jpg', JPG))).status, 303);
  const d = db.get('SELECT * FROM documents').id;
  const got = await sir.get(`/ano/cadets/${a.id}/documents/${d}`);
  assert.equal(got.status, 200);
  assert.match(got.headers.get('content-disposition'), /^attachment/);
  assert.ok(Buffer.from(await got.arrayBuffer()).equals(JPG));
  assert.equal((await sir.get(`/ano/cadets/${b.id}/documents/${d}`)).status, 404);
  assert.equal((await sir.get(`/ano/cadets/${a.id}/documents.zip`)).status, 200);
  assert.equal((await va.get(`/ano/cadets/${a.id}/documents/${d}`)).status, 302);
});
test('text typed by people is shown as text, not run as code', async () => {
  const c = cadet({ name: '<img src=x onerror=alert(1)>' });
  const sir = await visitor('sir');
  const page = await sir.text(`/ano/cadets/${c.id}`);
  assert.ok(!page.includes('<img src=x') && page.includes('&lt;img src=x'));
});
test('the real portal has no way in without a password', async () => {
  const v = await visitor();
  assert.doesNotMatch(await v.text('/login'), /Open as/);
  assert.match(await v.text('/login'), /Not yet an official website/); // remove this line and the text once the college approves
  assert.equal((await v.post('/demo', { as: 'ano' })).status, 404);
  assert.equal(new URL((await v.get('/ano')).headers.get('location'), base).pathname, '/login');
  // The demo also trusts a login that names its user. The real portal must not.
  const named = await fetch(`${base}/ano`, { redirect: 'manual', headers: { cookie: 'ncc_session=1-made-up' } });
  assert.equal(named.headers.get('location'), '/login');
});
test('the host can check the portal, and search engines are kept away', async () => {
  const v = await visitor();
  const h = await v.get('/health');
  assert.deepEqual([h.status, await h.text()], [200, 'ok']);
  assert.match((await v.get('/login')).headers.get('x-robots-tag'), /noindex/);
});
test('a page may not use the camera, the microphone or the place of the phone', async () => {
  const { headers } = await (await visitor()).get('/login');
  for (const what of ['camera', 'microphone', 'geolocation', 'payment']) assert.match(headers.get('permissions-policy') ?? '', new RegExp(`\\b${what}=\\(\\)`));
  assert.equal(headers.get('cross-origin-opener-policy'), 'same-origin');
});
