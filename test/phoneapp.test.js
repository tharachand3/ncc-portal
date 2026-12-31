// The portal as an app on a phone: what a phone needs before it offers to install it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { base, visitor, stop } from './helper.js';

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
