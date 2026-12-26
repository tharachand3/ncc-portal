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
