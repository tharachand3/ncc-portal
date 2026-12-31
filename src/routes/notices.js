import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { html } from '../html.js';
import { page, field, input, check, tag, empty, who, audience, audienceBoxes, Oops } from '../layout.js';
import { need, readAudience } from '../forms.js';
import { batches } from '../rules.js';
import { today, fDate } from '../dates.js';
import { once, opened, untouched } from '../saves.js';

const r = Router();
export default r;
const find = (req) => {
  const a = get('SELECT * FROM announcements WHERE id = ?', Number(req.params.id));
  if (!a) throw new Oops('That announcement was not found.', 404);
  return a;
};
const cadetsOf = (id) => all('SELECT cadet_id id FROM announcement_cadets WHERE announcement_id = ? ORDER BY cadet_id', id).map((x) => x.id);
const boxes = (a) => ({ title: a.title, body: a.body, pinned: a.pinned ? 1 : '', ...audienceBoxes(a, cadetsOf(a.id)) });
const form = (a, button) => html`<form method="post" class="stack">${a.id ? opened(boxes(a)) : once()}${field('Title', input('title', a.title, 'required maxlength="120"'))}
  ${field('Message', html`<textarea name="body" rows="6" required maxlength="5000">${a.body}</textarea>`)}
  ${audience(a, batches(), new Set(a.id ? cadetsOf(a.id) : []))}${check('pinned', '1', 'Keep at the top of the list', a.pinned)}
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
r.get('/new', (req, res) => res.send(page(req, { title: 'Write announcement', body: form({}, 'Publish') })));
const save = (id, b) => tx(() => {
  const aud = readAudience(b);
  const v = [need(b.title, 'The title', 120), need(b.body, 'The message', 5000), b.pinned === '1' ? 1 : 0, aud.batches, aud.division, aud.selected];
  let key = id;
  if (id) run('UPDATE announcements SET title=?, body=?, pinned=?, batches=?, division=?, selected_only=? WHERE id=?', ...v, id);
  else key = run('INSERT INTO announcements (title, body, pinned, batches, division, selected_only, created_at) VALUES (?,?,?,?,?,?,?)', ...v, today()).lastInsertRowid;
  run('DELETE FROM announcement_cadets WHERE announcement_id = ?', key);
  for (const c of aud.cadets) if (get('SELECT 1 FROM cadets WHERE id = ?', c)) run('INSERT INTO announcement_cadets VALUES (?,?)', key, c);
});
r.post('/new', (req, res) => { save(null, req.body); res.done('/ano/announcements', 'Announcement published.'); });
r.get('/:id/edit', (req, res) => {
  res.send(page(req, { title: 'Edit announcement', body: form(find(req), 'Save changes') }));
});
r.post('/:id/edit', (req, res) => { const a = find(req); save(a.id, untouched(req.body, boxes(a))); res.done('/ano/announcements', 'Changes saved.'); });
r.post('/:id/delete', (req, res) => { const a = find(req); run('DELETE FROM announcements WHERE id = ?', a.id); res.done('/ano/announcements', `${a.title} deleted.`); });
