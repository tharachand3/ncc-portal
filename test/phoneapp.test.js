// The portal as an app on a phone: what a phone needs before it offers to install it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { db, base, cadet, visitor, filled, stop } from './helper.js';

after(stop);
const size = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)]; // where a PNG keeps its width and height

test('a phone finds everything it needs to install the portal', async () => {
  const page = await (await visitor()).text('/login');
  const at = page.match(/<link rel="manifest" href="([^"]+)">/)?.[1];
  assert.ok(at, 'no manifest on the page');
  const res = await fetch(base + at);
  assert.match(res.headers.get('content-type'), /^application\/manifest\+json/);
  const app = await res.json();
  assert.equal(app.name, 'NCC Portal');
  assert.ok(app.short_name.length <= 12, 'a longer name is cut under the icon');
  assert.deepEqual([app.id, app.start_url, app.scope, app.display], ['/', '/', '/', 'standalone']);
  for (const icon of app.icons) {
    const file = await fetch(new URL(icon.src, base + at));
    assert.equal(file.headers.get('content-type'), 'image/png', icon.src);
    assert.equal(size(Buffer.from(await file.arrayBuffer())).join('x'), icon.sizes, icon.src);
  }
  const has = (sizes, purpose) => app.icons.some((i) => i.sizes === sizes && i.purpose === purpose);
  assert.ok(has('192x192', 'any') && has('512x512', 'any'), 'Android needs both sizes');
  assert.ok(has('512x512', 'maskable'), 'without it Android puts the icon on a white plate');
});

test('an iPhone finds its own icon', async () => {
  const page = await (await visitor()).text('/login');
  const at = page.match(/<link rel="apple-touch-icon" href="([^"]+)">/)?.[1];
  assert.ok(at, 'no icon for iPhones');
  assert.deepEqual(size(Buffer.from(await (await fetch(base + at)).arrayBuffer())), [180, 180]);
});

test('every link that gives a file says so, because an iPhone shows a file in an installed app with no way back', async () => {
  const c = cadet();
  db.run("INSERT INTO documents (cadet_id, title, filename, stored, size, uploaded_at) VALUES (?,'Marks','marks.pdf','x',1,'2026-01-01')", c.id);
  db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,1,'CATC','2025-01-01','2025-01-10')", c.id);
  db.run("INSERT INTO photos (record_id, stored, mime) VALUES ((SELECT MAX(id) FROM camp_records),'x','image/png')");
  const sir = await visitor('sir');
  await sir.post('/ano/backups');
  const pages = [...['/ano/schedule/calendar', '/ano/ranks?batch=2024', '/ano/register?batch=2024', `/ano/cadets/${c.id}`, '/ano/backups'].map((x) => [sir, x]),
    ...['/me/schedule/calendar', '/me/camps'].map((x) => [null, x])];
  const me = await visitor(c.reg_no);
  let seen = 0;
  for (const [who, url] of pages) {
    for (const [link, to] of (await (who || me).text(url)).matchAll(/<a [^>]*href="([^"]*)"[^>]*>/g)) {
      if (!/format=|\.zip|\/download$|\/documents\/|\/photos\//.test(to)) continue;
      seen++;
      assert.match(link, / data-file[ >]/, `${url}: ${to}`);
    }
  }
  assert.ok(seen >= 9, `only ${seen} files found`);
});

test('a page opened again later may load itself again, but never the answer to a save or a page of new passwords', async () => {
  const sir = await visitor('sir');
  assert.match(await sir.text('/ano'), /<body [^>]*data-again/);
  assert.doesNotMatch(await (await sir.post('/ano/announcements/new', { title: '' })).text(), /data-again/);
  const page = await sir.next(await sir.post('/ano/cadets/new', filled(await sir.text('/ano/cadets/new'), 'Add cadet', { name: 'New One', batch: 2024 })));
  assert.match(page, /Temporary password/);
  assert.doesNotMatch(page, /data-again/);
});

test('the page with the steps opens without a login, and is easy to find until the portal is installed', async () => {
  const nobody = await visitor();
  const page = await nobody.text('/app');
  assert.match(page, /<h1>Put the portal on your phone<\/h1>/);
  for (const words of [/Android/, /Chrome/, /iPhone/, /Safari/, /Add to Home Screen/, /Open as Web App/, /Log out/]) assert.match(page, words);
  assert.ok(page.includes(`${new URL(base).host}/app`), 'the address to open is written out');
  assert.match(await nobody.text('/login'), /class="[^"]*get-app[^"]*"[^>]*>[\s\S]*?href="\/app"/);
  for (const [who, home] of [['sir', '/ano'], [cadet().reg_no, '/me']]) assert.match(await (await visitor(who)).text(home), /<a class="get-app" href="\/app"/);
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(display-mode: standalone\) \{[^}]*\.get-app[^}]*display: none/);
});
