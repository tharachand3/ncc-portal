import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { TRUST_PROXY, HTTPS, DATA_DIR } from './config.js';
import { get, run as lookRun } from './db.js';
import { loadUser } from './auth.js';
import { page, Oops } from './layout.js';
import { html } from './html.js';
import account, * as look from './routes/account.js';
import setup, { view as lookSetup } from './routes/setup.js';
import ano from './routes/ano.js';
import cadet from './routes/cadet.js';
import { dailyCopy, restoring as lookRestoring } from './routes/backups.js';

const root = path.resolve(import.meta.dirname, '..');
export const app = express();
app.disable('x-powered-by');
if (TRUST_PROXY) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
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

// Reject form posts that come from another website.
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  let host = null;
  try { host = new URL(req.headers.origin).host; } catch { /* missing or "null" */ }
  if (host !== req.headers.host) return res.status(403).type('text').send('This request did not come from the portal.');
  next();
});
app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use(express.urlencoded({ extended: false, limit: '300kb', parameterLimit: 5000 }));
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

// ---- For looking at pages in a 390 px phone frame. Never merged. ----
const own = { 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:" };
app.get('/phone', (req, res) => res.set(own).send(`<!doctype html><meta charset="utf-8"><title>phone</title><body style="margin:0;background:#888;display:flex;gap:12px;align-items:flex-start;font:14px sans-serif"
 data-w="${Number(req.query.w) || 390}" data-u="${[req.query.u || '/'].flat().map((u) => String(u).replace(/["<>]/g, '')).join('|')}" data-click="${String(req.query.click || '').replace(/["<>]/g, '')}" data-old="${req.query.old ? 1 : ''}" data-side="${Number(req.query.side) || ''}" data-print="${req.query.print ? 1 : ''}" data-as="${req.query.as === 'cadet' ? 'cadet' : req.query.as ? 'ano' : ''}"><script src="/static/look-phone.js?${Date.now()}"></script>`));
app.get('/sweep', (req, res) => res.set(own).send(`<!doctype html><meta charset="utf-8"><title>sweep</title><body data-w="${Number(req.query.w) || 390}" data-as="${req.query.as === 'cadet' ? 'cadet' : 'ano'}"><pre id="out">working</pre><script src="/static/look-sweep.js?${Date.now()}"></script>`));
// ?empty=1 shows a page as it is on an empty portal. The records are emptied only while this one page is made, then put back.
app.use((req, res, next) => {
  if (req.query.empty !== '1' || req.method !== 'GET') return next();
  lookRun('BEGIN');
  for (const t of ['camp_replies', 'camp_records', 'camps', 'announcement_cadets', 'announcements', 'helper_log', 'helpers', 'attendance', 'activity_cadets', 'activities', 'rank_lists', 'documents', 'photos', 'achievements', 'cadet_extras', 'earlier_totals']) lookRun(`DELETE FROM ${t}`);
  lookRun("DELETE FROM users WHERE role = 'cadet'"); lookRun('DELETE FROM cadets');
  let open = true; const back = () => { if (open) { open = false; lookRun('ROLLBACK'); } };
  const send = res.send.bind(res); res.send = (x) => { back(); return send(x); };
  const go = res.redirect.bind(res); res.redirect = (...x) => { back(); return go(...x); };
  try { next(); } finally { back(); }
});
app.get('/look/:what', (req, res) => {
  const anon = { ...req, user: null, originalUrl: '/login', note: null };
  const first = { ...req, user: { id: 1, role: 'cadet', must_change: 1, tasks: [] }, originalUrl: '/password', note: null };
  const views = {
    'login-error': () => look.loginPage(anon, 'That login and password do not match.', 'ano2026'),
    'login-locked': () => look.loginPage(anon, 'Too many wrong tries. Wait 15 minutes, then try again.', 'ano2026'),
    'first-password': () => look.pwPage(first), 'first-password-error': () => look.pwPage(first, 'The two new passwords are different.'),
    setup: () => lookSetup(anon), 'setup-error': () => lookSetup(anon, 'The setup key is not right.', 'ano2026'),
    restoring: () => lookRestoring(anon),
  };
  res.send(views[req.params.what]());
});
app.use('/setup', setup);
app.use(account);
app.use('/ano', ano);
app.use('/me', cadet);

app.use((_req, _res, next) => next(new Oops('This page does not exist, or it was removed.', 404)));
app.use((err, req, res, _next) => {
  let status = err.status || 500;
  let msg = err instanceof Oops ? err.message : 'Something went wrong on the server. Nothing was saved. Try again.';
  if (err instanceof multer.MulterError) {
    status = 400;
    msg = err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large. Reduce its size and try again.'
      : 'Too many files at once. Upload fewer and try again.';
  }
  if (status >= 500) console.error(err);
  if (res.headersSent) return res.end();
  res.status(status).send(page(req, {
    title: status === 404 ? 'Page not found' : 'That did not work',
    body: html`<p class="lead">${msg}</p><p><a class="btn" href="/" data-back>Go back</a></p>`,
  }));
});
