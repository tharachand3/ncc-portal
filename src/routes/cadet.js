// Everything here uses req.user.cadet_id, never an id from the address bar.
import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { html } from '../html.js';
import { page, tag, empty, ribbons, agenda, campWhen, plural, Oops } from '../layout.js';
import { only } from '../auth.js';
import { str, oneOf } from '../forms.js';
import { today, addDays, fDate, fRange, daysInclusive } from '../dates.js';
import { pointsOf, ACTIVITY_FOR, NOTICE_FOR, trainingYear } from '../rules.js';
import { achievements } from '../past.js';
import { dayPanel, todaysItems, markButton, statusTag } from './home.js';
import { records, keyFigures, pointsTable, history, historyTable, detailsList } from './cadets.js';
import { monthView } from './schedule.js';
import { calendarPage } from './calendar.js';
import { homeCalendar, linksFor } from '../calendar.js';
import { PIN_TEXT } from './camps.js';
import { uploadPhotos, sniff, store, removeFiles, openFile, cleanName } from '../files.js';
import { once, savedOnce } from '../saves.js';

const r = Router();
export default r;
r.use(only('cadet'));
r.use((req, _res, next) => { req.me = pointsOf(req.user.cadet_id); next(); });

const myItems = (id, from, to) => all(`SELECT a.* FROM activities a JOIN cadets c ON c.id = ? WHERE a.date BETWEEN ? AND ? AND ${ACTIVITY_FOR} ORDER BY a.date, a.start`, id, from, to);
/** Camps open to this cadet, or where they are already pinned, answered or selected. */
const myCamps = (c) => all(`SELECT k.*, t.name type_name, t.points, p.pin, p.pin_note, p.answer, p.reason, p.selection FROM camps k
  JOIN camp_types t ON t.id = k.type_id LEFT JOIN camp_replies p ON p.camp_id = k.id AND p.cadet_id = ?
  WHERE k.status <> 'completed' AND k.end >= ? AND (p.cadet_id IS NOT NULL OR (? <= 3 AND (k.batches = '' OR instr(',' || k.batches || ',', ',' || CAST(? AS INTEGER) || ',') > 0)))
  ORDER BY (p.pin IS NULL), k.reply_by`, c.id, today(), trainingYear(c.batch), c.batch);
const links = linksFor('/me/schedule', (k) => (k.id && k.end >= today() ? `/me/camps#camp${k.id}` : '/me/camps'));
const canAnswer = (k) => k.status === 'open' && k.reply_by >= today() && k.selection !== 'selected';

function campCard(k) {
  const urgent = k.pin && !k.answer && canAnswer(k);
  return html`<article class="camp ${urgent ? 'urgent' : ''}" id="camp${k.id}">${k.pin && k.status === 'open' && html`<p class="pinline">${PIN_TEXT[k.pin]}</p>`}
  <h3>${k.name}</h3>${campWhen(k)}<p>Places: ${k.seats_sd} SD, ${k.seats_sw} SW.</p>
  ${k.pin_note && html`<p class="pre"><strong>From the ANO:</strong> ${k.pin_note}</p>`}${k.details && html`<p class="pre">${k.details}</p>`}
  <p class="status">${k.status === 'cancelled' ? tag('Camp cancelled', 'bad') : k.selection === 'selected' ? tag('You are selected', 'good') : html`${k.selection === 'reserve' && tag('You are in reserve')} ${k.answer === 'yes' ? tag('You said willing', 'good') : k.answer === 'no' ? tag('You said not willing', 'bad') : ''}`}</p>
  ${canAnswer(k) ? html`<form method="post" action="/me/camps/${k.id}" class="answer"><p><strong>Can you attend? Reply by ${fDate(k.reply_by)}.</strong></p>
    <input name="reason" value="${k.reason}" maxlength="300" placeholder="Reason, if you cannot attend" aria-label="Reason, if you cannot attend">
    <div class="actions"><button class="btn primary" name="answer" value="yes">Willing</button><button class="btn" name="answer" value="no">Not willing</button></div></form>`
    : k.status === 'open' && !k.answer && !k.selection ? html`<p class="muted">Replies closed on ${fDate(k.reply_by)}. Speak to the ANO.</p>` : k.selection === 'selected' ? html`<p class="muted">If something has changed, speak to the ANO.</p>` : ''}</article>`;
}

const awardList = (c) => { const list = achievements(c.id); return (list.length > 0 || c.certificate) && html`<h2>Certificate and achievements</h2><ul class="lines">${c.certificate && html`<li><div><strong>${c.certificate}</strong></div></li>`}${list.map((a) => html`<li><div><strong>${a.title}</strong>${a.year && html`<span>${a.year}</span>`}</div></li>`)}</ul>`; };
r.get('/', (req, res) => {
  const c = req.me;
  const recs = records(c.id);
  const urgent = myCamps(c).filter((k) => k.pin && k.status === 'open');
  const mine = myItems(c.id, today(), addDays(today(), 14));
  const next = mine.filter((a) => a.date > today()).slice(0, 6);
  // A helper who takes attendance sees everything on today, with the button for it.
  const marks = req.user.tasks.includes('attendance');
  const ownIds = new Set(mine.map((a) => a.id));
  const items = todaysItems().filter((a) => marks || ownIds.has(a.id));
  const own = new Map(all('SELECT t.activity_id, t.status FROM attendance t JOIN activities a ON a.id = t.activity_id WHERE t.cadet_id = ? AND a.date = ?', c.id, today()).map((x) => [x.activity_id, x.status]));
  const actions = (a) => html`${!a.cancelled && statusTag(own.get(a.id))}${marks && !a.cancelled && markButton(a)}`;
  const news = all(`SELECT a.* FROM announcements a JOIN cadets c ON c.id = ? WHERE ${NOTICE_FOR} ORDER BY a.pinned DESC, a.created_at DESC, a.id DESC LIMIT 20`, c.id);
  res.send(page(req, {
    title: c.name,
    body: html`<p class="lead">${c.rank}, ${c.division}, batch ${c.batch}</p>${dayPanel({ items, next: next.find((a) => !a.cancelled), actions })}${urgent.length > 0 && html`<h2 class="sr">Camps that wait for your answer</h2>${urgent.map(campCard)}`}
    ${homeCalendar('/me/schedule', links, c)}
    ${keyFigures(c)}<section class="mine"><div><h2>Camps attended</h2>${ribbons(recs)}${c.noCamp && html`<p>${tag('You have not been to a camp yet', 'warn')}</p>`}</div></section>
    <div class="cols"><section><h2>Coming up</h2>${next.length ? html`${agenda(next)}` : empty('Nothing in the next two weeks.')}</section>
    <section><h2>Announcements</h2>${news.length ? html`<ul class="lines">${news.map((a) => html`<li><div><strong>${a.title}</strong><span>${fDate(a.created_at)}</span><p class="pre">${a.body}</p></div></li>`)}</ul>` : empty('No announcements yet.')}</section></div>`,
  }));
});
r.get('/schedule', (req, res) => res.send(page(req, {
  title: 'Schedule',
  body: monthView(req, (f, t) => myItems(req.me.id, f, t).map((a) => ({ ...a, actions: '' })), '/me/schedule', (a) => `#a${a.id}`, links, req.me),
})));
r.get('/schedule/calendar', (req, res) => calendarPage(req, res, { base: '/me/schedule', to: links, cadet: req.me }));
r.get('/attendance', (req, res) => {
  const c = req.me;
  res.send(page(req, {
    title: 'Attendance and points',
    body: html`${keyFigures(c)}${c.held > 0 && html`<p class="lead">Present for ${c.attended} of ${c.held} parades.</p>`}${pointsTable(c)}
    <h2>Every parade and event</h2>${historyTable(history(c.id))}<p class="muted">Something wrong? Speak to the ANO, who can correct it.</p>`,
  }));
});
r.get('/camps', (req, res) => {
  const camps = myCamps(req.me);
  const recs = records(req.me.id);
  const photos = all('SELECT p.* FROM photos p JOIN camp_records r ON r.id = p.record_id WHERE r.cadet_id = ? ORDER BY p.id', req.me.id);
  res.send(page(req, {
    title: 'Camps',
    body: html`<h2>Coming camps</h2>${camps.length ? camps.map(campCard) : empty('No camp is open for you now.')}
    <h2>Camps you attended</h2>${ribbons(recs)}
    ${recs.map((k) => { const ps = photos.filter((p) => p.record_id === k.id); return html`<section class="album"><h3>${k.name}</h3><p>${k.type_name}, ${plural(k.points, 'point')}. ${fRange(k.start, k.end)}, ${plural(daysInclusive(k.start, k.end), 'day')}${k.place && `, ${k.place}`}.</p>
      ${ps.length > 0 && html`<ul class="photos">${ps.map((p) => html`<li><a href="/me/photos/${p.id}" data-file><img src="/me/photos/${p.id}" alt="${p.caption || `Photo from ${k.name}`}" loading="lazy"></a><form method="post" action="/me/photos/${p.id}/delete" data-confirm="Delete this photo? This cannot be undone."><button class="linkish">Delete</button></form></li>`)}</ul>`}
      <details><summary>Add photos</summary><form method="post" action="/me/camps/${k.id}/photos" enctype="multipart/form-data" class="stack narrow">${once()}<label class="field"><span>Photos</span><input type="file" name="files" accept="image/jpeg,image/png,image/webp" multiple required><small>Only you can see these. Up to 6 at a time, 8 MB each, 20 per camp.</small></label>
      <button class="btn">Upload photos</button></form></details></section>`; })}`,
  }));
});
r.post('/camps/:id', (req, res) => {
  const k = myCamps(req.me).find((x) => x.id === Number(req.params.id));
  if (!k) throw new Oops('That camp is not open for you.', 404);
  if (!canAnswer(k)) throw new Oops('Replies for this camp are closed. Speak to the ANO.');
  const answer = oneOf(req.body.answer, ['yes', 'no'], 'answer');
  const reason = answer === 'no' ? str(req.body.reason, 300) : '';
  if (answer === 'no' && k.pin && !reason) throw new Oops('The ANO has asked you to attend this camp. Give a reason if you are not willing.');
  run(`INSERT INTO camp_replies (camp_id, cadet_id, answer, reason, answered_at) VALUES (?,?,?,?,?)
    ON CONFLICT DO UPDATE SET answer = excluded.answer, reason = excluded.reason, answered_at = excluded.answered_at`, k.id, req.me.id, answer, reason, new Date().toISOString());
  res.done('/me/camps', answer === 'yes' ? 'Saved: you are willing. The ANO makes the final selection.' : 'Saved: you are not willing.');
});
r.post('/camps/:rec/photos', uploadPhotos, savedOnce, (req, res) => {
  const rec = get('SELECT id FROM camp_records WHERE id = ? AND cadet_id = ?', Number(req.params.rec), req.me.id);
  if (!rec) throw new Oops('That camp was not found.', 404);
  if (!req.files?.length) throw new Oops('Choose at least one photo.');
  if (get('SELECT COUNT(*) n FROM photos WHERE record_id = ?', rec.id).n + req.files.length > 20) throw new Oops('You can keep 20 photos for each camp. Delete some first.');
  for (const f of req.files) if (!/^image\//.test(sniff(f.buffer))) throw new Oops(`${cleanName(f.originalname)} is not a JPEG, PNG or WebP photo.`);
  const saved = [];
  try {
    tx(() => { for (const f of req.files) { saved.push(store(f.buffer)); run('INSERT INTO photos (record_id, stored, mime) VALUES (?,?,?)', rec.id, saved.at(-1), sniff(f.buffer)); } });
  } catch (e) { removeFiles(saved); throw e; }
  res.done('/me/camps', saved.length === 1 ? 'Photo uploaded.' : `${saved.length} photos uploaded.`);
});
const myPhoto = (req) => {
  const p = get('SELECT p.* FROM photos p JOIN camp_records r ON r.id = p.record_id WHERE p.id = ? AND r.cadet_id = ?', Number(req.params.id), req.me.id);
  if (!p) throw new Oops('That photo was not found.', 404);
  return p;
};
r.get('/photos/:id', (req, res) => {
  const p = myPhoto(req);
  res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'"); // or the browser may not fit a photo to the screen
  res.type(p.mime).sendFile(openFile(p.stored), { dotfiles: 'allow', cacheControl: false });
});
r.post('/photos/:id/delete', (req, res) => { const p = myPhoto(req); run('DELETE FROM photos WHERE id = ?', p.id); removeFiles([p.stored]); res.done('/me/camps', 'Photo deleted.'); });
r.get('/profile', (req, res) => res.send(page(req, { title: 'My details', body: html`${detailsList(req.me, false)}${awardList(req.me)}<p class="muted">Something wrong? Speak to the ANO, who can correct it.</p>` })));
