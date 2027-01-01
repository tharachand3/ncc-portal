// The ANO's page for copies of the records: download one, or go back to one.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import JSZip from 'jszip';
import { get, getMeta, setMeta, backup } from '../db.js';
import { html } from '../html.js';
import { page, field, empty, plural, Oops } from '../layout.js';
import { str } from '../forms.js';
import { checkPassword, limiter } from '../auth.js';
import { today, fDate, fTime, daysInclusive } from '../dates.js';
import { TIME_ZONE, DATA_DIR, DEMO } from '../config.js';
import { uploadBackup, room } from '../files.js';
import { logError } from '../errors.js';
import { list, find, folder, problemWith, stage, inUse } from '../backups.js';

const r = Router();
export default r;
const KINDS = { daily: 'Made by itself', update: 'Before an update of the portal', restore: 'Before going back to an earlier copy', download: 'Made for a download', asked: 'Made by you' };
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });
const when = (d) => `${fDate(day.format(d))}, ${fTime(clock.format(d))}`;
const mb = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${Math.round(n / 1048576)} MB`);

/** One copy a day, made when the portal is first opened that day. */
let checked = '';
export function dailyCopy() {
  const now = today();
  if (checked === now || DEMO) return;
  checked = now;
  if (!get('SELECT 1 FROM cadets') || list().some((b) => b.kind === 'daily' && day.format(b.at) === now)) return;
  try { backup('daily'); } catch (e) { logError(e, { page: 'the daily copy' }); }
}
/** Days since the ANO last saved a copy outside the server, or null if never. */
export const daysSinceDownload = () => { const d = getMeta('downloaded_on'); return d && daysInclusive(d, today()) - 1; };

r.get('/', (req, res) => {
  const copies = list();
  const days = daysSinceDownload();
  const { free, all } = room();
  res.send(page(req, {
    title: 'Backups', at: '/ano/settings',
    actions: html`<a class="btn primary" href="/ano/backups/download" data-file>Download a copy now</a>`,
    body: html`<p class="lead">The portal keeps a copy of all records every day it is used. Download one every week too, and keep it on your own phone or computer. If the server itself is ever lost, only the downloaded copy is left.</p>
    <p class="tip"><span>${days === null ? 'No copy has been downloaded yet.' : `Last download: ${days === 0 ? 'today' : `${plural(days, 'day')} ago`}.`}</span><span>It holds private records of cadets. Do not send it to a group.</span></p>
    <h2>Copies on the server</h2>
    ${copies.length ? html`<ul class="lines">${copies.map((b) => html`<li><div><strong>${when(b.at)}</strong><span>${KINDS[b.kind]}</span></div>
      <div class="actions"><a class="btn small" href="/ano/backups/${b.id}/download" data-file>Download</a><a class="btn small" href="/ano/backups/${b.id}/restore">Go back to this</a></div></li>`)}</ul>` : empty('None yet. The first one is made the day after names are added, or when you press the button.')}
    <form method="post" action="/ano/backups"><button class="btn">Make a copy now</button></form>
    <details><summary>Put back a downloaded copy</summary><form method="post" action="/ano/backups/upload" enctype="multipart/form-data" class="stack narrow">
      <p class="muted">Use this only if the records here are wrong or gone. The present records are copied first.</p>
      ${field('Downloaded copy (.zip)', html`<input type="file" name="file" accept=".zip,application/zip" required>`, 'Up to 100 MB.')}
      ${field('Your own password', html`<input name="password" type="password" required autocomplete="current-password">`, 'To confirm that it is you.')}<button class="btn danger">Put this copy back</button></form></details>
    <p class="muted">Storage on the server: ${mb(all - free)} used of ${mb(all)}.</p>`,
  }));
});
r.post('/', (_req, res) => { backup('asked'); res.done('/ano/backups', 'Copy made.'); });

const pick = (req) => { const b = find(req.params.id); if (!b) throw new Oops('That copy is no longer on the server.', 404); return b; };
const ABOUT = `A copy of the NCC portal's records.

It holds private details of cadets. Keep it safe and do not share it.
To use it, open the portal as the ANO: Settings, Backups, Put back a downloaded copy.
ncc.db is the database (SQLite). files/ holds uploaded documents and photos.
`;
async function send(res, b) {
  const zip = new JSZip();
  zip.file('READ ME.txt', ABOUT);
  // Files are opened one at a time while the zip is being sent, so a large copy does not fill the memory.
  const add = (name, file) => zip.file(name, Readable.from((async function* read() { yield* fs.createReadStream(file); })(), { objectMode: false }));
  const dir = folder(b);
  add('ncc.db', path.join(dir, 'ncc.db'));
  for (const f of fs.readdirSync(path.join(dir, 'files'))) add(`files/${f}`, path.join(dir, 'files', f));
  res.attachment(`ncc-portal-backup-${day.format(b.at)}.zip`).type('zip');
  zip.generateNodeStream({ streamFiles: true, compression: 'STORE' }).on('error', (e) => { logError(e, { page: 'a backup download' }); res.destroy(); }).pipe(res);
  inUse.add(b.id);
  res.on('close', () => inUse.delete(b.id));
  // What counts is the day the copy was made. An old copy downloaded today does not save this week's records.
  const made = day.format(b.at);
  res.on('finish', () => { if (!(getMeta('downloaded_on') >= made)) setMeta('downloaded_on', made); });
}
r.get('/download', (_req, res) => send(res, backup('download')));
r.get('/:id/download', (req, res) => send(res, pick(req)));

/** The host starts the portal again after this, and the chosen copy is then put in place. Tests replace it. */
export const restart = { now: () => process.exit(1) };
async function sure(req) {
  if (DEMO) throw new Oops('This does not work in the demo.');
  const key = `pw|${req.user.id}`;
  if (limiter.blocked(key)) throw new Oops('Too many wrong tries. Wait 15 minutes, then try again.', 429);
  limiter.fail(key);
  if (!(await checkPassword(str(req.body.password, 201), req.user.password_hash))) throw new Oops('Your password is not right. Nothing was changed.');
  limiter.clear(key);
}
function goBack(req, res, dir) {
  const problem = problemWith(path.join(dir, 'ncc.db'));
  if (problem) throw new Oops(`${problem} Nothing was changed.`);
  backup('restore');
  stage(dir);
  // The copy is ready, so the portal has to start again now, also when the phone has lost the network and never gets this
  // page. Left waiting, the copy would be put in place at some later start and take away everything entered until then.
  const late = setTimeout(() => restart.now(), 3000);
  res.on('finish', () => { clearTimeout(late); setTimeout(() => restart.now(), 200); });
  res.set('Connection', 'close').send(page({ ...req, user: null, originalUrl: req.originalUrl }, {
    title: 'Putting the copy back',
    body: html`<p class="lead">The portal is starting again with the records of that day. This takes about a minute.</p><p>Then everyone logs in again, with the username and password they had on that day.</p><p><a class="btn primary" href="/login">Go to login</a></p>`,
  }));
}
r.get('/:id/restore', (req, res) => {
  const b = pick(req);
  res.send(page(req, {
    title: 'Go back to an earlier copy', at: '/ano/settings',
    body: html`<p class="lead">All records go back to how they were on <strong>${when(b.at)}</strong>.</p>
    <p class="error">Everything entered after that is taken away: attendance, names, camps, documents, new usernames and new passwords.</p>
    <p>The present records are copied first, so you can undo this from the same page.</p>
    <form method="post" class="stack narrow">${field('Your own password', html`<input name="password" type="password" required autocomplete="current-password">`, 'To confirm that it is you.')}
    <div class="actions"><button class="btn danger">Go back to this copy</button><a class="btn" href="/ano/backups">Keep everything as it is</a></div></form>`,
  }));
});
r.post('/:id/restore', async (req, res) => { const b = pick(req); await sure(req); goBack(req, res, folder(b)); });
r.post('/upload', uploadBackup, async (req, res) => {
  await sure(req);
  let zip;
  try { zip = await JSZip.loadAsync(req.file.buffer); } catch { throw new Oops('Choose the .zip file that you downloaded from this page.'); }
  if (!zip.file('ncc.db')) throw new Oops('This is not a copy of the portal’s records. Nothing was changed.');
  const dir = fs.mkdtempSync(path.join(DATA_DIR, 'upload-'));
  try {
    fs.mkdirSync(path.join(dir, 'files'));
    fs.writeFileSync(path.join(dir, 'ncc.db'), await zip.file('ncc.db').async('nodebuffer'));
    for (const f of zip.file(/^files\/[0-9a-f-]{36}$/)) fs.writeFileSync(path.join(dir, f.name), await f.async('nodebuffer'));
    goBack(req, res, dir);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
