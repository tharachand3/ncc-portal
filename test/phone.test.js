// Small things that spoil a page on a phone. Each was seen on a 360 px wide screen once.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { base, cadet, visitor, stop } from './helper.js';

after(stop);
const words = (page) => page.replace(/<[^>]*>/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);

test('changing a password shows the form and nothing stray', async () => {
  const c = cadet();
  for (const who of ['sir', c.reg_no]) {
    const page = await (await (await visitor(who)).get('/password')).text();
    assert.match(page, /<h1>Change password<\/h1>/);
    assert.ok(!words(page).includes('0'), 'a lone 0 on the page');
  }
});

const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
test('names in a list to choose from never lie on top of each other', () => {
  // Without this the rows of the list are squeezed to one line each, while a long name needs two.
  assert.match(css, /\.picker \{[^}]*grid-auto-rows: max-content/);
});

test('a rank is chosen beside the name and points of the cadet', async () => {
  const c = cadet({ name: 'Bhuvaneshwari Ramanathan', batch: 2031 });
  const page = await (await visitor('sir')).text('/ano/ranks?batch=2031');
  const row = page.match(new RegExp(`<tr>(?:(?!</tr>).)*name="r${c.id}"(?:(?!</tr>).)*</tr>`, 's'))[0];
  assert.match(row, new RegExp(`<td class="no">${c.reg_no}</td>`));
  assert.match(row, /<td class="name">Bhuvaneshwari Ramanathan<\/td>/);
  assert.match(row, /<td class="n sum">0<\/td><td class="new"><select/);
  // On a phone only these are shown, so the name must be one of them.
  assert.match(css, /\.sheet td:is\([^)]*\.name[^)]*\.new\) \{ display: block/);
});

test('wide tables move sideways under the name of the cadet', async () => {
  const c = cadet({ batch: 2030 });
  const v = await visitor('sir');
  const link = `<td class="name"><a href="/ano/cadets/${c.id}">`;
  for (const url of ['/ano/cadets?batch=2030', '/ano/previous/complete?batch=2030']) assert.ok((await v.text(url)).includes(link), url);
  assert.match(css, /table:not\(\.sheet\) \.name \{ position: sticky; left: 0/);
});

test('the page of new logins says where to log in, and what is what on a phone', async () => {
  const v = await visitor('sir');
  const page = await (await v.post('/ano/cadets/new', { name: 'New One', division: 'SD', batch: 2029, rank: 'CDT' })).text();
  assert.ok(page.includes(`Cadets log in at <strong>${new URL(base).host}</strong>`));
  assert.match(page, /<small class="small-only">Username<\/small>NCC2029-001<\/td>/);
  assert.match(page, /<small class="small-only">Temporary password<\/small><code>[a-z0-9-]+<\/code>/);
});
