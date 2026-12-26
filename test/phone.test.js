// Small things that spoil a page on a phone. Each was seen on a 360 px wide screen once.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cadet, visitor, stop } from './helper.js';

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
