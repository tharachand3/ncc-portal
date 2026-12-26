// The ANO changes the name he logs in with, as often as he likes. Everything is tied to the login itself, not to its name.
import { Router } from 'express';
import { run } from '../db.js';
import { html } from '../html.js';
import { page, field, Oops } from '../layout.js';
import { str } from '../forms.js';
import { checkPassword, limiter, readUsername, usernameProblem } from '../auth.js';

const r = Router();
export default r;

const view = (req, error, typed = '') => page(req, {
  title: 'Change username', at: '/ano/settings',
  body: html`<p class="lead">You log in as <strong>${req.user.username}</strong> now. Your password and all records stay as they are.</p>
  ${error && html`<p class="error" role="alert">${error}</p>`}
  <form method="post" class="stack narrow">
  ${field('New username', html`<input name="username" value="${typed}" required minlength="3" maxlength="30" autocapitalize="none" autocomplete="username" spellcheck="false">`, 'Letters and numbers, for example ano2026.')}
  ${field('Your own password', html`<input name="password" type="password" required autocomplete="current-password">`, 'To confirm that it is you.')}
  <div class="actions"><button class="btn primary">Save username</button><a class="btn" href="/ano/settings">Go back</a></div></form>`,
});
r.get('/', (req, res) => res.send(view(req)));
r.post('/', async (req, res) => {
  const { user } = req;
  const typed = str(req.body.username, 60);
  const key = `pw|${user.id}`; // the same count as for changing the password, so this page gives no extra guesses
  if (limiter.blocked(key)) throw new Oops('Too many wrong tries. Wait 15 minutes, then try again.', 429);
  limiter.fail(key);
  if (!(await checkPassword(str(req.body.password, 201), user.password_hash))) return res.status(400).send(view(req, 'Your password is not right. Nothing was changed.', typed));
  limiter.clear(key);
  const name = readUsername(typed);
  const problem = usernameProblem(name, user.id) || (name === user.username ? 'This is already your username.' : null);
  if (problem) return res.status(400).send(view(req, problem, typed));
  run('UPDATE users SET username = ? WHERE id = ?', name, user.id);
  res.done('/ano/settings', `Username changed. From now on, log in as ${name} with the same password.`);
});
