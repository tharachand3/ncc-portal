// The ANO's own login name: who may have which one, and changing it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, cadet, visitor, stop, PW } from './helper.js';

after(stop);
const { usernameProblem } = await import('../src/auth.js');

test('a login name for the ANO never takes one that a cadet has or will get', () => {
  const c = cadet();
  assert.equal(usernameProblem('ano2026'), null);
  assert.match(usernameProblem(c.reg_no.toLowerCase()), /already used/);
  assert.match(usernameProblem('sir'), /already used/);
  assert.equal(usernameProblem('sir', db.get("SELECT id FROM users WHERE username = 'sir'").id), null, 'his own name is not in his way');
  assert.match(usernameProblem('ncc2026-050'), /kept for cadets/);
  assert.match(usernameProblem(null), /3 to 30/);
});

test('the ANO changes his username as often as he likes, and nothing else changes', async () => {
  const c = cadet();
  const v = await visitor('sir');
  for (const url of ['/ano/settings', '/password', '/ano/username']) assert.match(await v.text(url), /You log in as <strong>sir<\/strong>/, url);
  const before = db.get("SELECT id, password_hash FROM users WHERE role = 'ano'");
  let old = 'sir';
  for (const name of ['Capt.Rao', 'ano2026', 'sir']) {
    const res = await v.post('/ano/username', { username: name, password: PW });
    assert.equal(res.headers.get('location'), '/ano/settings', name);
    assert.equal((await v.get('/ano')).status, 200, 'he stays logged in');
    assert.equal((await visitor(name)).login.status, 303, `${name} works with the same password`);
    assert.equal((await visitor(old)).login.status, 401, `${old} does not work any more`);
    old = name;
  }
  assert.deepEqual(db.get("SELECT id, password_hash FROM users WHERE role = 'ano'"), before);
  assert.equal((await v.get(`/ano/cadets/${c.id}`)).status, 200);
});
test('a username that is taken or badly written is refused, and the page says why', async () => {
  const c = cadet();
  const v = await visitor('sir');
  const tries = [[c.reg_no, /already used/], ['ab', /3 to 30/], ['2026ano', /3 to 30/], ['has space', /3 to 30/], ['ncc2026-001', /kept for cadets/], ['SIR', /already your username/]];
  for (const [username, why] of tries) {
    const res = await v.post('/ano/username', { username, password: PW });
    assert.equal(res.status, 400, username);
    const page = await res.text();
    assert.match(page, why);
    assert.ok(page.includes(`value="${username}"`), 'what he typed is still in the box');
  }
  assert.equal((await visitor('sir')).login.status, 303);
});
test('it needs the password, with the same limit on wrong tries, and only the ANO can do it', async () => {
  const c = cadet();
  const k = await visitor(c.reg_no);
  assert.equal((await k.get('/ano/username')).headers.get('location'), '/');
  assert.equal((await k.post('/ano/username', { username: 'boss', password: PW })).headers.get('location'), '/');
  assert.equal((await (await visitor()).post('/ano/username', { username: 'boss', password: PW })).headers.get('location'), '/login');
  const v = await visitor('sir');
  for (let i = 0; i < 8; i++) assert.match(await (await v.post('/ano/username', { username: 'boss', password: 'wrong' })).text(), /Your password is not right/);
  assert.equal((await v.post('/ano/username', { username: 'boss', password: PW })).status, 429);
  assert.equal((await v.post('/password', { current: PW, next: 'another-password-1', again: 'another-password-1' })).status, 429, 'counted together with the password page');
  assert.equal(db.get("SELECT username FROM users WHERE role = 'ano'").username, 'sir');
});
