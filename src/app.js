import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { TRUST_PROXY, HTTPS, DATA_DIR } from './config.js';
import { get } from './db.js';
import { loadUser } from './auth.js';
import { page, Oops, askFirst } from './layout.js';
import { html } from './html.js';
import account, { loginAgain } from './routes/account.js';
import setup from './routes/setup.js';
import phone, { installPage } from './routes/phone.js';
import ano from './routes/ano.js';
import cadet from './routes/cadet.js';
import { dailyCopy } from './routes/backups.js';
import help, { refBox, whom } from './routes/help.js';
import { logError, pageName, roleOf } from './errors.js';
import { savedOnce } from './saves.js';

const root = path.resolve(import.meta.dirname, '..');
/** A browser drops a cookie of more than 4096 letters without a word, and one Tamil letter takes nine. */
const fits = (note) => {
  let text = note.toWellFormed();
  while (encodeURIComponent(text).length > 3000) text = text.slice(0, Math.floor(text.length * 0.9)).toWellFormed();
  return text.length === note.length ? text : `${text}...`;
};
export const app = express();
app.disable('x-powered-by');
if (TRUST_PROXY) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', // the portal needs none of them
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
app.use((req, _res, next) => { req.body ??= {}; next(); }); // robots post without a form
app.use((_req, _res, next) => { dailyCopy(); next(); });
app.use(loadUser);
app.use((req, res, next) => {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)ncc_note=([^;]*)/);
  if (m && req.method === 'GET') {
    try { req.note = decodeURIComponent(m[1]); } catch { /* ignore a damaged cookie */ }
  }
  // Kept until a page shows it. A page that only sends the browser on, or a picture, must not use it up.
  req.takeNote = () => { if (req.note) res.clearCookie('ncc_note', { path: '/' }); return req.note; };
  /** Redirect and show a short confirmation on the next page. */
  res.done = (url, note) => {
    if (note) res.cookie('ncc_note', fits(note), { httpOnly: true, sameSite: 'lax', secure: HTTPS, maxAge: 60000, path: '/' });
    res.redirect(303, url);
  };
  next();
});

app.use(askFirst);
app.use(savedOnce);

app.get('/app', installPage);
app.use('/help', help);
app.use('/setup', setup);
app.use(account);
app.use('/ano', ano);
app.use('/me', cadet);

app.use((_req, _res, next) => next(new Oops('This page does not exist, or it was removed.', 404)));
app.use((err, req, res, _next) => {
  let status = err.status || 500;
  let msg = err instanceof Oops ? err.message : status < 500 ? 'This address is not complete or has a mistake in it. Go back and try again.'
    : req.method === 'GET' ? 'This page could not be shown. Try once more in a minute.' : 'Something broke, and what you entered was most likely not saved. Open that page again and look before you enter it once more.';
  if (err instanceof multer.MulterError) {
    status = 400;
    msg = err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large. Reduce its size and try again.'
      : 'Too many files at once. Upload fewer and try again.';
  }
  if (status === 413) msg = 'This is too much for one save, so nothing was saved. Go back, take half of it out and save it in two parts.';
  const ref = status >= 500 && logError(err, { page: pageName(req.method, req.originalUrl), status, who: roleOf(req.user) });
  if (res.headersSent) return res.end();
  res.status(status);
  try {
    res.send(page(req, {
      title: status === 404 ? 'Page not found' : ref ? 'Something went wrong' : 'That did not work',
      body: html`<p class="lead">${msg}</p>${ref && html`${refBox(ref)}<p>If it happens again:</p>${whom(req, ref)}`}
      ${status === 401 && req.method === 'POST' ? loginAgain(req) : html`<p><a class="btn" href="/" data-back>Go back</a></p>`}`,
    }));
  } catch (e) { // not even this page can be made
    logError(e, { page: 'the page for faults', status });
    res.type('text').send(`The portal is not working just now. Try again in a few minutes. Code: ${ref || status}`);
  }
});
