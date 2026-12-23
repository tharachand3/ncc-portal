// Hand the portal over when the college appoints a new ANO. The records belong to the unit, not to a login.
import { Router } from 'express';
import { get, run, tx } from '../db.js';
import { html } from '../html.js';
import { page, field, Oops } from '../layout.js';
import { str } from '../forms.js';
import { checkPassword, hashPassword, tempPassword, limiter } from '../auth.js';

const r = Router();
export default r;
const waiting = () => get("SELECT id, username FROM users WHERE role = 'ano' AND replaces = 1 AND must_change = 1");

r.get('/', (req, res) => {
  const w = waiting();
  res.send(page(req, {
    title: 'Hand over to a new ANO', at: '/ano/settings',
    body: html`<p class="lead">Use this when another officer takes charge. Every cadet, old batch, document and rank list stays exactly as it is.</p>
    <ol class="steps"><li>Make a login for the new ANO here and give them the temporary password.</li><li>They log in and choose their own password.</li><li>At that moment your login closes. Until then you can keep working or cancel.</li></ol>
    ${w && html`<div class="tip"><span>Waiting for <strong>${w.username}</strong> to log in for the first time.</span><form method="post" action="/ano/handover/cancel"><button class="btn small">Cancel the handover</button></form></div>`}
    <form method="post" class="stack narrow" autocomplete="off">
    ${field('Username for the new ANO', html`<input name="username" required minlength="3" maxlength="30" autocapitalize="none" autocomplete="off">`, 'Letters and numbers, for example ano2027.')}
    ${field('Your own password', html`<input name="password" type="password" required autocomplete="current-password">`, 'To confirm that it is you.')}
    <div class="actions"><button class="btn primary">Make the new login</button><a class="btn" href="/ano/settings">Go back</a></div></form>`,
  }));
});
r.post('/', async (req, res) => {
  const name = str(req.body.username, 31).toLowerCase();
  const key = `pw|${req.user.id}`;
  if (limiter.blocked(key)) throw new Oops('Too many wrong tries. Wait 15 minutes, then try again.', 429);
  limiter.fail(key);
  if (!(await checkPassword(str(req.body.password, 201), req.user.password_hash))) throw new Oops('Your password is not right. Nothing was changed.');
  limiter.clear(key);
  if (!/^[a-z][a-z0-9._-]{2,29}$/.test(name)) throw new Oops('The username needs 3 to 30 letters or numbers, and starts with a letter.');
  const password = tempPassword();
  const hash = await hashPassword(password);
  tx(() => {
    run("DELETE FROM users WHERE role = 'ano' AND replaces = 1 AND must_change = 1 AND id <> ?", req.user.id);
    if (get('SELECT 1 FROM users WHERE username = ?', name) || get('SELECT 1 FROM cadets WHERE reg_no = ? OR temp_id = ?', name, name)) throw new Oops('That username is already used. Choose another.');
    run("INSERT INTO users (username, password_hash, role, replaces) VALUES (?,?,'ano',1)", name, hash);
  });
  res.send(page(req, {
    title: 'Login for the new ANO', at: '/ano/settings',
    actions: html`<button type="button" class="btn primary js" data-print>Print</button>`,
    body: html`<p class="error">Copy this now. The password is not shown again. Give it only to the new ANO.</p>
    <table><thead><tr><th>Username</th><th>Temporary password</th></tr></thead><tbody><tr><td>${name}</td><td><code>${password}</code></td></tr></tbody></table>
    <p>Your own login closes when they log in and choose their password.</p><p class="no-print"><a class="btn" href="/ano">Go to Home</a></p>`,
  }));
});
r.post('/cancel', (req, res) => {
  run("DELETE FROM users WHERE role = 'ano' AND replaces = 1 AND must_change = 1 AND id <> ?", req.user.id);
  res.done('/ano/handover', 'Handover cancelled. Only your login works.');
});
