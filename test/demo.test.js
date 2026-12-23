import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The same file that Vercel starts, so this also shows that the online demo comes up by itself.
process.env.DEMO_DIR = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-test-')), 'demo');
const { default: app } = await import('../api/index.js');
const { run } = await import('../src/db.js');
const server = app.listen(0);
await new Promise((ok) => { server.once('listening', ok); });
after(() => { server.closeAllConnections(); server.close(); });
const base = `http://localhost:${server.address().port}`;

const enter = async (as) => {
  const res = await fetch(`${base}/demo`, { method: 'POST', redirect: 'manual', headers: { origin: base }, body: new URLSearchParams({ as }) });
  const cookie = res.headers.getSetCookie().findLast((c) => c.startsWith('ncc_session='))?.split(';')[0];
  return { status: res.status, open: (url) => fetch(base + url, { headers: { cookie } }) };
};

test('a visitor can look around the demo without a password', async () => {
  const page = await (await fetch(`${base}/login`)).text();
  assert.match(page, /Open as the ANO/);
  assert.match(page, /Open as a cadet/);
  assert.match(page, /Not an official website/);
  assert.match(page, /only kept for a short time/);

  const ano = await enter('ano');
  assert.equal(ano.status, 303);
  assert.equal(new URL((await ano.open('/')).url).pathname, '/ano');
  assert.match(await (await ano.open('/ano/cadets')).text(), /DEMO\d{4}SD001/);

  const cadet = await enter('cadet');
  const home = await cadet.open('/');
  assert.equal(new URL(home.url).pathname, '/me');
  assert.match(await home.text(), /CATC Kumbakonam/); // the first cadet is pinned for a last camp, so there is something to see
  assert.equal(new URL((await cadet.open('/ano/cadets')).url).pathname, '/me');
});

test('a fresh copy of the online demo lets a visitor stay who is already inside', async () => {
  for (const [as, home] of [['ano', '/ano'], ['cadet', '/me']]) {
    const visitor = await enter(as);
    run('DELETE FROM sessions'); // a fresh copy has the same cadets, but knows no visitor yet
    assert.equal(new URL((await visitor.open('/')).url).pathname, home);
    assert.equal(new URL((await visitor.open('/')).url).pathname, home);
  }
});

test('demo mode does not work in a folder with real records', () => {
  const demo = (folder) => execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e',
    `import { DEMO } from ${JSON.stringify(new URL('../src/config.js', import.meta.url).href)}; console.log(DEMO);`],
  { env: { ...process.env, DEMO: '1', DATA_DIR: folder }, encoding: 'utf8' }).trim();
  const here = process.env.DATA_DIR; // made by the online demo above, so nothing new is created
  assert.equal(demo(here), 'true');
  assert.equal(demo(`${here}/files`), 'false');
});
