import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { TRUST_PROXY, HTTPS, DATA_DIR } from './config.js';
import { get } from './db.js';
import { loadUser } from './auth.js';
import { page, Oops } from './layout.js';
import { html } from './html.js';
import account from './routes/account.js';
import setup from './routes/setup.js';
import phone from './routes/phone.js';
import ano from './routes/ano.js';
import cadet from './routes/cadet.js';
import { dailyCopy } from './routes/backups.js';
import { savedOnce } from './saves.js';

const root = path.resolve(import.meta.dirname, '..');
export const app = express();
app.disable('x-powered-by');
if (TRUST_PROXY) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Robots-Tag': 'noindex, nofollow', // cadet records have no place in a search engine
  });
  if (HTTPS) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
// The host opens this to check that a new version works before people are sent to it.
app.get('/health', (_req, res) => {
  get('SELECT COUNT(*) n FROM settings');
  fs.accessSync(DATA_DIR, fs.constants.W_OK);
  res.set('Cache-Control', 'no-store').type('text').send('ok');
});
app.use('/static', express.static(path.join(root, 'public'), { maxAge: '1h' }));
app.use('/static/font', express.static(
  path.join(root, 'node_modules/@fontsource-variable/archivo/files'), { maxAge: '30d' }));

// It must sit at the top of the site, or it could only look after pages under /static.
app.get('/sw.js', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(root, 'public/sw.js'), { cacheControl: false }));
app.use(phone);

// Reject form posts that come from another website.
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  let host = null;
  try { host = new URL(req.headers.origin).host; } catch { /* missing or "null" */ }
  if (host !== req.headers.host) return res.status(403).type('text').send('This request did not come from the portal.');
  next();
});
app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use(express.urlencoded({ extended: false, limit: '1mb', parameterLimit: 20000 }));
app.use((_req, _res, next) => { dailyCopy(); next(); });
app.use(loadUser);
app.use((req, res, next) => {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)ncc_note=([^;]*)/);
  if (m && req.method === 'GET') {
    try { req.note = decodeURIComponent(m[1]); } catch { /* ignore a damaged cookie */ }
    res.clearCookie('ncc_note', { path: '/' });
  }
  /** Redirect and show a short confirmation on the next page. */
  res.done = (url, note) => {
    if (note) res.cookie('ncc_note', note, { httpOnly: true, sameSite: 'lax', secure: HTTPS, maxAge: 60000, path: '/' });
    res.redirect(303, url);
  };
  next();
});

app.use(savedOnce);

app.use('/setup', setup);
app.use(account);
app.use('/ano', ano);
app.use('/me', cadet);

/** The login ended while someone was typing. What they typed goes back with the page, so it can still be saved. Passwords do not. */
function saveAgain(req) {
  const typed = Object.entries(req.body || {}).flatMap(([k, v]) => [v].flat().map((x) => [k, x]));
  const back = typed.length > 0 && !('password' in req.body);
  return html`<ol class="steps"><li><a href="/login" target="_blank">Log in</a>. It opens in a new tab.</li><li>${back ? 'Come back to this page and press Save it now.' : 'Then open the page again and enter it once more.'}</li></ol>
  ${back && html`<form method="post" action="${req.originalUrl}">${typed.map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button class="btn primary">Save it now</button></form>`}`;
}
app.use((_req, _res, next) => next(new Oops('This page does not exist, or it was removed.', 404)));
app.use((err, req, res, _next) => {
  let status = err.status || 500;
  let msg = err instanceof Oops ? err.message : 'Something went wrong on the server. Nothing was saved. Try again.';
  if (err instanceof multer.MulterError) {
    status = 400;
    msg = err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large. Reduce its size and try again.'
      : 'Too many files at once. Upload fewer and try again.';
  }
  if (status === 413) msg = 'This is too much for one save, so nothing was saved. Go back, take half of it out and save it in two parts.';
  if (status >= 500) console.error(err);
  if (res.headersSent) return res.end();
  res.status(status).send(page(req, {
    title: status === 404 ? 'Page not found' : 'That did not work',
    body: html`<p class="lead">${msg}</p>${status === 401 && req.method === 'POST' ? saveAgain(req) : html`<p><a class="btn" href="/" data-back>Go back</a></p>`}`,
  }));
});
