// The first ANO login on a new server, and a way back in if the ANO forgets the password.
// Whoever looks after the server sets SETUP_KEY on the host's own page. Only someone who knows that key can use this
// page, so a stranger who finds the address first cannot take the ANO's login. Each key works once.
import { Router } from 'express';
import { get, run, tx, getMeta, setMeta } from '../db.js';
import { html } from '../html.js';
import { page, field, Oops } from '../layout.js';
import { str } from '../forms.js';
import { SETUP_KEY, DEMO } from '../config.js';
import { checkPassword, hashPassword, setPassword, passwordProblem, readUsername, startSession, endSession, limiter } from '../auth.js';

const r = Router();
export default r;
const LONG_ENOUGH = 12;
const wasUsed = async (key) => { const old = getMeta('setup_key_used'); return Boolean(old) && checkPassword(key, old); };
let used = !SETUP_KEY || await wasUsed(SETUP_KEY);
/** Open only while there is a long key that has not been used. */
export const setupOpen = () => !DEMO && !used && SETUP_KEY.length >= LONG_ENOUGH;
/** The ANO in charge. During a handover there can be a second login that is still waiting. */
const ano = () => get("SELECT id, username FROM users WHERE role = 'ano' ORDER BY must_change, id");

export const view = (req, error, username = '') => {
  const old = DEMO ? null : ano();
  return page(req, {
    title: old ? 'New password for the ANO' : 'Set up the ANO’s login',
    body: html`<p class="lead">${old ? 'For an ANO who cannot log in any more. The username and every record stay as they are.' : 'This portal is new and empty. The ANO chooses a username and a password here, once.'}</p>
    ${error && html`<p class="error" role="alert">${error}</p>`}
    <form method="post" action="/setup" class="stack narrow">
    ${field('Setup key', html`<input name="key" type="password" autocomplete="off" required>`, 'The person who looks after the server has it.')}
    ${!old && field('Username', html`<input name="username" value="${username}" required minlength="3" maxlength="30" autocapitalize="none" autocomplete="username">`, 'Letters and numbers, for example ano2026.')}
    ${field('New password', html`<input name="next" type="password" minlength="10" autocomplete="new-password" required>`, 'At least 10 characters. Nobody else should know it.')}
    ${field('New password again', html`<input name="again" type="password" minlength="10" autocomplete="new-password" required>`)}
    <button class="btn primary">${old ? 'Save password' : 'Make the login'}</button></form>`,
  });
};
r.use((_req, _res, next) => next(setupOpen() ? undefined : new Oops('Setup is closed. Log in as usual, or ask the person who looks after the server.', 404)));
r.get('/', (req, res) => res.send(view(req)));
r.post('/', async (req, res) => {
  const { key, next, again, username } = Object.fromEntries(['key', 'next', 'again', 'username'].map((k) => [k, str(req.body[k], 201)]));
  const who = `setup|${req.ip}`;
  if (limiter.blocked(who)) throw new Oops('Too many wrong tries. Wait 15 minutes, then try again.', 429);
  limiter.fail(who);
  if (!(await checkPassword(key, await hashed))) return res.status(401).send(view(req, 'The setup key is not right.', username));
  limiter.clear(who);
  const old = ano();
  const name = old ? old.username : readUsername(username);
  const error = !name ? 'The username needs 3 to 30 letters or numbers, and starts with a letter.'
    : passwordProblem(next) || (next !== again ? 'The two passwords are different.' : null) || (next === key ? 'Do not use the setup key as the password.' : null);
  if (error) return res.status(400).send(view(req, error, username));
  const hash = await hashPassword(next);
  if (!setupOpen()) throw new Oops('Setup is closed. It was finished a moment ago.', 404); // two people at the same time
  used = true;
  let id = old?.id;
  tx(() => {
    if (old) setPassword(old.id, hash, false);
    else id = Number(run("INSERT INTO users (username, password_hash, role, must_change) VALUES (?,?,'ano',0)", name, hash).lastInsertRowid);
    setMeta('setup_key_used', usedHash);
  });
  endSession(req, res);
  startSession(res, id);
  res.done('/', old ? `Password saved. Your username is ${name}.` : `Welcome. Your username is ${name}.`);
});
// Compared the slow way, like a password, so guesses are slow and the key itself is never stored.
let usedHash = '';
const hashed = hashPassword(SETUP_KEY).then((h) => { usedHash = h; return h; });
