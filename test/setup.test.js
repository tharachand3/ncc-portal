import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const KEY = 'a-long-setup-key';
process.env.SETUP_KEY = KEY;
const { db, visitor, stop } = await import('./helper.js');
after(stop);
const send = (v, over = {}) => v.post('/setup', { key: KEY, username: 'Ano2026', next: 'chosen-by-sir-1', again: 'chosen-by-sir-1', ...over });
/** Starts a second copy on the same records, as the host does after a change, and tells whether setup is open there. */
const openWith = (key) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e',
  `const { setupOpen } = await import(${JSON.stringify(new URL('../src/routes/setup.js', import.meta.url).href)}); console.log(setupOpen()); process.exit(0);`],
{ env: { ...process.env, SETUP_KEY: key }, encoding: 'utf8' }).stdout.trim();

test('only someone with the setup key can make the first ANO login, and only once', async () => {
  db.run("DELETE FROM users WHERE role = 'ano'");
  const stranger = await visitor();
  assert.match(await stranger.text('/login'), /No one has a login yet/);
  assert.equal((await send(stranger, { key: 'a-wrong-key-here' })).status, 401);
  assert.equal((await send(stranger, { key: '' })).status, 401);
  assert.equal(db.get("SELECT COUNT(*) n FROM users WHERE role = 'ano'").n, 0);

  const sir = await visitor();
  for (const bad of [{ username: '1x' }, { next: 'short', again: 'short' }, { again: 'something-else-1' }, { next: KEY, again: KEY }]) assert.equal((await send(sir, bad)).status, 400);
  assert.equal((await send(sir)).status, 303);
  assert.equal((await sir.get('/ano')).status, 200); // straight in, with no temporary password
  assert.equal((await visitor('ano2026', 'chosen-by-sir-1')).login.headers.get('location'), '/');

  assert.equal((await stranger.get('/setup')).status, 404);
  assert.equal((await send(stranger, { username: 'intruder' })).status, 404);
  assert.equal(db.get("SELECT COUNT(*) n FROM users WHERE role = 'ano'").n, 1);
  assert.ok(!JSON.stringify(db.all('SELECT * FROM meta')).includes(KEY)); // the key itself is not kept
  assert.equal(openWith(KEY), 'false'); // still used after a restart
});
test('a new setup key lets the ANO choose a new password, a short one does nothing', () => {
  assert.equal(openWith('another-long-key'), 'true');
  assert.equal(openWith('short'), 'false');
  assert.equal(openWith(''), 'false');
});
test('guesses at the setup key are slowed down, and a forgotten password can be replaced', async () => {
  // A second copy with a new key, as after the owner changes the key on the host's page.
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `
    const { app } = await import(${JSON.stringify(new URL('../src/app.js', import.meta.url).href)});
    const server = app.listen(0, async () => {
      const base = 'http://localhost:' + server.address().port;
      const send = async (o) => (await fetch(base + '/setup', { method: 'POST', redirect: 'manual', headers: { origin: base }, body: new URLSearchParams(o) })).status;
      const next = { next: 'sir-forgot-it-1', again: 'sir-forgot-it-1' };
      const page = await (await fetch(base + '/setup')).text();
      const seen = [page.includes('name="username"'), await send({ key: 'another-long-key', ...next })];
      console.log(JSON.stringify(seen));
      process.exit(0);
    });`], { env: { ...process.env, SETUP_KEY: 'another-long-key' }, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(run.stdout), [false, 303]); // no username is asked, because it stays the same
  assert.equal((await visitor('ano2026', 'chosen-by-sir-1')).login.status, 401);
  assert.equal((await visitor('ano2026', 'sir-forgot-it-1')).login.status, 303);

  const guess = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `
    const { app } = await import(${JSON.stringify(new URL('../src/app.js', import.meta.url).href)});
    const server = app.listen(0, async () => {
      const base = 'http://localhost:' + server.address().port;
      const seen = [];
      for (let i = 0; i < 9; i++) seen.push((await fetch(base + '/setup', { method: 'POST', headers: { origin: base }, body: new URLSearchParams({ key: 'guess-number-' + i }) })).status);
      console.log(JSON.stringify(seen));
      process.exit(0);
    });`], { env: { ...process.env, SETUP_KEY: 'a-third-long-key' }, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(guess.stdout), [...Array(8).fill(401), 429]);
});
