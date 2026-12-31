import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { html } from '../html.js';
import { page, field, input, check, tag, empty, who, audience, Oops } from '../layout.js';
import { need, readAudience, editCadets } from '../forms.js';
import { batches } from '../rules.js';
import { today, fDate } from '../dates.js';

const r = Router();
export default r;
const find = (req) => {
  const a = get('SELECT * FROM announcements WHERE id = ?', Number(req.params.id));
  if (!a) throw new Oops('That announcement was not found.', 404);
  return a;
};
const form = (a, picked, button) => html`<form method="post" class="stack">${field('Title', input('title', a.title, 'required maxlength="120"'))}
  ${field('Message', html`<textarea name="body" rows="6" required maxlength="5000">${a.body}</textarea>`)}
  ${audience(a, batches(), picked)}${check('pinned', '1', 'Keep at the top of the list', a.pinned)}
  <div class="actions"><button class="btn primary">${button}</button><a class="btn" href="/ano/announcements">Discard</a></div></form>`;

r.get('/', (req, res) => {
  const list = all('SELECT * FROM announcements ORDER BY pinned DESC, created_at DESC, id DESC');
  res.send(page(req, {
    title: 'Announcements', actions: html`<a class="btn primary" href="/ano/announcements/new">Write announcement</a>`,
    body: list.length ? html`<ul class="lines">${list.map((a) => html`<li><div><strong>${a.title}</strong><span>${fDate(a.created_at)}. ${who(a)}</span><p class="pre">${a.body}</p></div>
      <div class="actions">${a.pinned ? tag('At the top', 'pin') : ''}<a class="btn small" href="/ano/announcements/${a.id}/edit">Edit</a><form method="post" action="/ano/announcements/${a.id}/delete" data-confirm="Delete ${a.title}? This cannot be undone."><button class="btn small danger">Delete</button></form></div></li>`)}</ul>`
      : empty('No announcements yet. For a camp, use the Camps page so cadets can reply.'),
  }));
});
r.get('/new', (req, res) => res.send(page(req, { title: 'Write announcement', body: form({}, new Set(), 'Publish') })));
const cadetsOf = (id) => all('SELECT j.cadet_id id, c.active FROM announcement_cadets j JOIN cadets c ON c.id = j.cadet_id WHERE j.announcement_id = ?', id);
const save = (id, b) => tx(() => {
  const had = cadetsOf(id);
  const aud = readAudience(b, editCadets(b, had.map((x) => x.id), had.filter((x) => x.active).map((x) => x.id)));
  const v = [need(b.title, 'The title', 120), need(b.body, 'The message', 5000), b.pinned === '1' ? 1 : 0, aud.batches, aud.division, aud.selected];
  let key = id;
  if (id) run('UPDATE announcements SET title=?, body=?, pinned=?, batches=?, division=?, selected_only=? WHERE id=?', ...v, id);
  else key = run('INSERT INTO announcements (title, body, pinned, batches, division, selected_only, created_at) VALUES (?,?,?,?,?,?,?)', ...v, today()).lastInsertRowid;
  run('DELETE FROM announcement_cadets WHERE announcement_id = ?', key);
  for (const c of aud.cadets) if (get('SELECT 1 FROM cadets WHERE id = ?', c)) run('INSERT INTO announcement_cadets VALUES (?,?)', key, c);
});
r.post('/new', (req, res) => { save(null, req.body); res.done('/ano/announcements', 'Announcement published.'); });
r.get('/:id/edit', (req, res) => {
  const a = find(req);
  res.send(page(req, { title: 'Edit announcement', body: form(a, new Set(cadetsOf(a.id).map((x) => x.id)), 'Save changes') }));
});
r.post('/:id/edit', (req, res) => { save(find(req).id, req.body); res.done('/ano/announcements', 'Changes saved.'); });
r.post('/:id/delete', (req, res) => { const a = find(req); run('DELETE FROM announcements WHERE id = ?', a.id); res.done('/ano/announcements', `${a.title} deleted.`); });
