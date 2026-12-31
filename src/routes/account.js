import { Router } from 'express';
import { get, run, tx } from '../db.js';
import { html } from '../html.js';
import { page, field, Oops } from '../layout.js';
import { login, startSession, endSession, limiter, checkPassword, hashPassword, setPassword, passwordProblem, hasAno } from '../auth.js';
import { str } from '../forms.js';
import { DEMO } from '../config.js';
import { setupOpen } from './setup.js';

const r = Router();
export default r;

r.get('/', (req, res) => {
  if (!req.user) return res.redirect('/login');
  if (req.user.must_change) return res.redirect('/password');
  res.redirect(req.user.role === 'ano' ? '/ano' : '/me');
});

/** The login ended while someone was typing. They log in on that same page, because an installed app has no second tab, and what
 *  they typed goes along, so it can still be saved. Passwords do not. `later` is where to save it and what it is. */
const loginBoxes = (username = '', later = null) => html`<form method="post" action="/login" class="stack narrow">
  ${later && html`<input type="hidden" name="to" value="${later.to}"><input type="hidden" name="typed" value="${JSON.stringify(later.typed)}">`}
  ${field('Username', html`<input name="username" value="${username}" autocomplete="username" autocapitalize="characters" required autofocus>`, 'Cadets: your regimental number, or the temporary ID from the ANO, like NCC2026-014. ANO: the username you chose.')}
  ${field('Password', html`<input name="password" type="password" autocomplete="current-password" required>`)}
  <button class="btn primary">Log in</button></form>`;
export function loginAgain(req) {
  const typed = Object.entries(req.body || {}).flatMap(([k, v]) => [v].flat().map((x) => [k, x]));
  if (!typed.length || 'password' in req.body) return html`<p>Log in, then open the page again and enter it once more.</p>${loginBoxes()}`;
  return html`<p>Log in here. What you entered is kept, and you can save it after that.</p>${loginBoxes('', { to: req.originalUrl, typed })}`;
}
/** Reads that back. It passed through the browser, so it is only taken if it leads to a page of the ANO or of a cadet. */
function readLater({ to, typed }) {
  if (typeof to !== 'string' || !/^\/(ano|me)\//.test(to)) return null;
  try {
    const list = JSON.parse(typed);
    return Array.isArray(list) && list.every((x) => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'string')) ? { to, typed: list } : null;
  } catch { return null; }
}
const loginPage = (req, error, username = '', later = null) => page(req, {
  title: 'Log in',
  body: html`${DEMO && html`<form method="post" action="/demo"><p>Look around without a password:</p>
  <div class="row"><button class="btn primary" name="as" value="ano">Open as the ANO</button>
  <button class="btn primary" name="as" value="cadet">Open as a cadet</button></div>
  <p class="muted">Try anything you like. Your changes are only kept for a short time.</p></form>
  <h2>Or with a password</h2>`}
 ${!DEMO && !hasAno() && html`<p class="tip"><span>This portal is new. No one has a login yet.</span>${setupOpen() ? html`<a class="btn small" href="/setup">Set up the ANO’s login</a>` : html`<span>The person who looks after the server has to set the setup key first.</span>`}</p>`}
  ${error && html`<p class="error" role="alert">${error}</p>`}
  ${later && html`<p>What you entered is not saved yet. Log in to save it.</p>`}
  ${loginBoxes(username, later)}
  <p class="muted">Forgot your password? Ask the ANO to give you a new one.</p>
  <p class="get-app"><a href="/app">Put the portal on your phone</a></p>
  ${!DEMO && html`<p class="muted">For this unit's ANO and cadets. Not yet an official website of SASTRA or the NCC.</p>`}`,
});
r.get('/login', (req, res) => (req.user ? res.redirect('/') : res.send(loginPage(req))));
r.post('/login', async (req, res) => {
  const username = str(req.body.username, 60);
  const later = readLater(req.body);
  const key = `${req.ip}|${username.toLowerCase()}`;
  if (limiter.blocked(key)) return res.status(429).send(loginPage(req, 'Too many wrong tries. Wait 15 minutes, then try again.', username, later));
  limiter.fail(key); // counted first, so many tries at once cannot slip through
  const u = await login(username, str(req.body.password, 200));
  if (!u) return res.status(401).send(loginPage(req, 'That login and password do not match.', username, later));
  limiter.clear(key);
  endSession(req, res);
  startSession(res, u.id);
  if (!later || u.must_change) return res.redirect(303, '/');
  res.send(page(req, {
    title: 'You are logged in',
    body: html`<p class="lead">What you entered is not saved yet.</p>
    <form method="post" action="${later.to}">${later.typed.map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button class="btn primary">Save it now</button></form>`,
  }));
});
if (DEMO) r.post('/demo', (req, res) => {
  const u = req.body.as === 'cadet'
    ? get('SELECT u.id FROM users u JOIN cadets c ON c.id = u.cadet_id WHERE c.active = 1 ORDER BY c.batch, c.id')
    : get("SELECT id FROM users WHERE role = 'ano' ORDER BY id");
  if (!u) throw new Oops('Somebody has just removed this login. Try the other one.');
  endSession(req, res);
  startSession(res, u.id);
  res.redirect(303, '/');
});
r.post('/logout', (req, res) => { endSession(req, res); res.redirect(303, '/login'); });

const pwPage = (req, error) => page(req, {
  title: req.user.must_change ? 'Choose your own password' : 'Change password',
  body: html`${error && html`<p class="error" role="alert">${error}</p>`}
  <form method="post" action="/password" class="stack narrow">
  ${field(req.user.must_change ? 'Temporary password' : 'Current password', html`<input name="current" type="password" autocomplete="current-password" required>`)}
  ${field('New password', html`<input name="next" type="password" minlength="10" autocomplete="new-password" required>`, 'At least 10 characters.')}
  ${field('New password again', html`<input name="again" type="password" minlength="10" autocomplete="new-password" required>`)}
  <button class="btn primary">Save password</button></form>
  ${Boolean(req.user.must_change) && html`<form method="post" action="/logout"><button class="linkish">Log out</button></form>`}
  ${req.user.role === 'ano' && !req.user.must_change && html`<p>You log in as <strong>${req.user.username}</strong>. <a href="/ano/username">Change username</a></p>`}`,
});
r.use('/password', (req, res, next) => (req.user ? next() : res.redirect('/login')));
r.get('/password', (req, res) => res.send(pwPage(req)));
r.post('/password', async (req, res) => {
  const { user } = req;
  const [current, next, again] = [req.body.current, req.body.next, req.body.again].map((v) => str(v, 201));
  const key = `pw|${user.id}`;
  if (limiter.blocked(key)) throw new Oops('Too many wrong tries. Wait 15 minutes, then try again.', 429);
  limiter.fail(key);
  let error = null;
  if (!(await checkPassword(current, user.password_hash))) error = 'The current password is not right.';
  else {
    limiter.clear(key);
    error = passwordProblem(next) || (next !== again ? 'The two new passwords are different.' : null)
      || (next === current ? 'Choose a password that is different from the current one.' : null);
  }
  if (error) return res.status(400).send(pwPage(req, error));
  const hash = await hashPassword(next);
  tx(() => {
    setPassword(user.id, hash, false);
    if (user.role === 'ano' && user.replaces) { // a handover is finished: only the new ANO's login stays
      run("DELETE FROM users WHERE role = 'ano' AND id <> ?", user.id);
      run('UPDATE users SET replaces = 0 WHERE id = ?', user.id);
    }
  });
  startSession(res, user.id);
  res.done('/', 'Password saved.');
});
