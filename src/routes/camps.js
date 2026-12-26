import { Router } from 'express';
import { all, get, run, tx, campChoices } from '../db.js';
import { html, raw } from '../html.js';
import { page, field, input, select, check, tag, empty, dayBlock, campWhen, plural, Oops } from '../layout.js';
import { str, need, int, date, ids, readBatches } from '../forms.js';
import { pointsFor, batches, num } from '../rules.js';
import { today, addDays, fDate, daysInclusive } from '../dates.js';

const r = Router();
export default r;

export const PIN_TEXT = { last: 'This is your last camp before the exam', should: 'You should attend this camp' };
const count = (sel, div) => `SUM(p.${sel} AND c.division = '${div}')`;
export const CAMP_LIST = `SELECT k.*, t.name type_name, SUM(p.pin IS NOT NULL AND p.answer IS NULL) waiting,
  ${count("answer = 'yes'", 'SD')} yes_sd, ${count("answer = 'yes'", 'SW')} yes_sw, ${count("selection = 'selected'", 'SD')} in_sd, ${count("selection = 'selected'", 'SW')} in_sw
  FROM camps k JOIN camp_types t ON t.id = k.type_id LEFT JOIN camp_replies p ON p.camp_id = k.id LEFT JOIN cadets c ON c.id = p.cadet_id`;
const left = (k) => { const n = daysInclusive(today(), k.reply_by) - 1; return n < 0 ? 'Replies closed' : n === 0 ? 'Reply by today' : `${plural(n, 'day')} left to reply`; };
/** Camps as rows: first day, name, places filled for SD and SW, and what is waiting. */
export const campRows = (camps) => html`<ul class="agenda camps">${camps.map((k) => html`<li class="${k.status === 'cancelled' ? 'off' : ''}">${dayBlock(k.start)}<div class="what"><strong><a href="/ano/camps/${k.id}">${k.name}</a></strong><span>${k.type_name}, ${plural(daysInclusive(k.start, k.end), 'day')}, until ${fDate(k.end)}</span></div>
  <div class="places">${[['SD', k.in_sd, k.seats_sd, k.yes_sd], ['SW', k.in_sw, k.seats_sw, k.yes_sw]].map(([d, n, of, yes]) => html`<span>${d} <strong>${n || 0}/${of}</strong><small>${yes || 0} willing</small></span>`)}</div>
  <div class="actions">${k.status !== 'open' ? tag(k.status === 'completed' ? 'Completed' : 'Cancelled', k.status === 'completed' ? 'good' : 'bad') : html`${tag(left(k), k.reply_by <= addDays(today(), 2) ? 'warn' : '')}${k.waiting > 0 && tag(`${k.waiting} pinned, no reply`, 'bad')}`}</div></li>`)}</ul>`;
/** How many current cadets have been to a camp, and who is left in each year. */
const attended = () => {
  const list = pointsFor({ activeOnly: true }).filter((c) => c.year <= 3);
  const not = list.filter((c) => c.noCamp);
  return list.length > 0 && html`<section class="tally" aria-label="Camps attended"><p class="sum"><strong>${list.length - not.length}</strong> of ${list.length} cadets have been to a camp</p>
  <p><strong>${not.length}</strong> not yet</p>${[1, 2, 3].map((y) => html`<p>Year ${y}: <strong>${not.filter((c) => c.year === y).length}</strong></p>`)}${not.length > 0 && html`<p class="rest"><a href="/ano/cadets?show=need">See who has not been</a></p>`}</section>`;
};
const find = (req) => {
  const k = get('SELECT k.*, t.name type_name, t.points FROM camps k JOIN camp_types t ON t.id = k.type_id WHERE k.id = ?', Number(req.params.id));
  if (!k) throw new Oops('That camp was not found.', 404);
  return k;
};
const open = (k) => { if (k.status !== 'open') throw new Oops('This camp is closed, so it cannot be changed.'); };

r.get('/', (req, res) => {
  const camps = all(`${CAMP_LIST} GROUP BY k.id ORDER BY k.status = 'open' DESC, k.start DESC`);
  res.send(page(req, {
    title: 'Camps', actions: html`<a class="btn primary" href="/ano/camps/new">Announce a camp</a>`,
    body: html`${attended()}${camps.length ? campRows(camps) : empty('No camps yet. Announce one to ask cadets for willingness.')}`,
  }));
});

const campForm = (k, button, back) => {
  const mine = (k.batches || '').split(',');
  return html`<form method="post" class="stack">${field('Camp name', input('name', k.name, 'required maxlength="100"'))}
  <div class="row">${field('Type', select('type_id', campChoices(k.type_id).map((t) => [t.id, `${t.name} (${t.points} points)`]), k.type_id))}${field('Place', input('place', k.place, 'maxlength="100"'))}</div>
  <div class="row">${field('First day', input('start', k.start, 'type="date" required'))}${field('Last day', input('end', k.end, 'type="date" required'))}${field('Reply by', input('reply_by', k.reply_by, 'type="date" required'))}</div>
  <div class="row">${field('Places for SD', input('seats_sd', k.seats_sd ?? 0, 'type="number" min="0" max="500" required'))}${field('Places for SW', input('seats_sw', k.seats_sw ?? 0, 'type="number" min="0" max="500" required'))}</div>
  <fieldset><legend>Who can attend?</legend><div class="row">${[...new Set([...batches(), ...mine.filter(Boolean).map(Number)])].map((b) => check('batches', b, `Batch ${b}`, mine.includes(String(b))))}</div><small>Leave every batch unticked to include all of them.</small></fieldset>
  ${field('Details for cadets', html`<textarea name="details" rows="4" maxlength="3000">${k.details}</textarea>`, 'For example, documents to bring and reporting time.')}
  <div class="actions"><button class="btn primary">${button}</button><a class="btn" href="${back}">Discard</a></div></form>`;
};
function readCamp(b, current) {
  const type = Number(b.type_id);
  if (!campChoices(current).some((t) => t.id === type)) throw new Oops('Choose a camp type.');
  const [s, e, by] = [date(b.start, 'The first day'), date(b.end, 'The last day'), date(b.reply_by, 'Reply by')];
  if (e < s) throw new Oops('The last day is before the first day.');
  if (by > s) throw new Oops('The reply date must be on or before the first day of the camp.');
  return [type, need(b.name, 'The camp name', 100), str(b.place, 100), s, e, by, int(b.seats_sd, 'Places for SD', 0, 500), int(b.seats_sw, 'Places for SW', 0, 500), readBatches(b), str(b.details, 3000)];
}
r.get('/new', (req, res) => res.send(page(req, { title: 'Announce a camp', body: campForm({}, 'Announce camp', '/ano/camps') })));
r.post('/new', (req, res) => {
  const id = run('INSERT INTO camps (type_id, name, place, start, end, reply_by, seats_sd, seats_sw, batches, details) VALUES (?,?,?,?,?,?,?,?,?,?)', ...readCamp(req.body)).lastInsertRowid;
  res.done(`/ano/camps/${id}`, 'Camp announced. Now pin the cadets who must attend.');
});
r.get('/:id/edit', (req, res) => { const k = find(req); open(k); res.send(page(req, { title: `Edit ${k.name}`, body: campForm(k, 'Save changes', `/ano/camps/${k.id}`) })); });
r.post('/:id/edit', (req, res) => {
  const k = find(req);
  open(k);
  run('UPDATE camps SET type_id=?, name=?, place=?, start=?, end=?, reply_by=?, seats_sd=?, seats_sw=?, batches=?, details=? WHERE id=?', ...readCamp(req.body, k.type_id), k.id);
  res.done(`/ano/camps/${k.id}`, 'Changes saved.');
});

/** Everyone who may attend, those with no camp yet first. */
function eligible(k) {
  const replies = new Map(all('SELECT * FROM camp_replies WHERE camp_id = ?', k.id).map((x) => [x.cadet_id, x]));
  const allowed = k.batches ? k.batches.split(',').map(Number) : null;
  return pointsFor().filter((c) => replies.has(c.id) || (c.active && c.year <= 3 && (!allowed || allowed.includes(c.batch))))
    .map((c) => Object.assign(c, { reply: replies.get(c.id) || {} }))
    .sort((a, b) => b.noCamp - a.noCamp || b.year - a.year || a.campCount - b.campCount || b.total - a.total);
}

r.get('/:id', (req, res) => {
  const k = find(req);
  const list = eligible(k);
  const isOpen = k.status === 'open';
  const seats = (div, n) => {
    const g = list.filter((c) => c.division === div);
    const sel = g.filter((c) => c.reply.selection === 'selected').length;
    return html`<div class="seat ${sel > n ? 'over' : ''}"><strong>${div}: ${sel} of ${n} places filled</strong>
      <span>${g.filter((c) => c.reply.answer === 'yes').length} willing, ${g.filter((c) => c.reply.selection === 'reserve').length} reserve${sel > n ? '. More are selected than there are places.' : ''}</span></div>`;
  };
  const waiting = list.filter((c) => c.reply.pin && !c.reply.answer);
  const row = (c) => {
    const p = c.reply;
    return html`<tr data-need="${c.noCamp ? 1 : 0}" data-answer="${p.answer || ''}" data-pin="${p.pin ? 1 : 0}">
    ${isOpen && html`<td><input type="checkbox" name="cadets" value="${c.id}" aria-label="Choose ${c.name}"></td>`}
    <td class="name"><a href="/ano/cadets/${c.id}">${c.name}</a><small>${num(c)}</small></td><td>${c.division}</td><td>Year ${c.year}</td>
    <td>${c.noCamp ? tag('No camp yet', 'warn') : c.campCount}</td><td class="n">${c.total}</td>
    <td>${p.pin && tag(p.pin === 'last' ? 'Last camp' : 'Should attend', 'pin')}</td>
    <td>${p.answer === 'yes' ? tag('Willing', 'good') : p.answer === 'no' ? tag('Not willing', 'bad') : p.pin ? tag('No reply', 'warn') : html`<span class="muted">No reply</span>`}${p.reason && html`<small>${p.reason}</small>`}</td>
    <td>${p.selection && tag(p.selection === 'selected' ? 'Selected' : 'Reserve', p.selection === 'selected' ? 'good' : '')}</td></tr>`;
  };
  const body = html`${campWhen(k)}
  ${k.details && html`<p class="pre">${k.details}</p>`}${!isOpen && html`<p>${tag(k.status === 'completed' ? 'Completed' : 'Cancelled', k.status === 'completed' ? 'good' : 'bad')}</p>`}
  <div class="seats">${seats('SD', k.seats_sd)}${seats('SW', k.seats_sw)}</div>
  ${isOpen && waiting.length > 0 && html`<p class="error">${waiting.length} pinned ${waiting.length === 1 ? 'cadet has' : 'cadets have'} not replied: ${waiting.map((c) => c.name).join(', ')}.</p>`}
  <form method="post" action="/ano/camps/${k.id}/mark">
  <div class="row filters js"><button type="button" class="btn small" data-pick="need">Tick all with no camp yet</button><button type="button" class="btn small" data-pick="yes">Tick all willing</button><button type="button" class="btn small" data-pick="none">Untick all</button>
  <input type="search" data-tablefilter="#eligible" placeholder="Find by name or number" aria-label="Find by name or number"></div>
  <div class="scroll"><table id="eligible"><thead><tr>${isOpen && html`<th><span class="sr">Choose</span></th>`}<th class="name">Name</th><th>Division</th><th>Year</th><th>Camps done</th><th class="n">Points</th><th>Pinned</th><th>Reply</th><th>Place</th></tr></thead><tbody>${list.map(row)}</tbody></table></div>
  ${isOpen && html`<div class="savebar tall"><span data-picked>Tick cadets, then choose</span>
    <input name="pin_note" maxlength="300" placeholder="Message for pinned cadets (optional)" aria-label="Message for pinned cadets">
    <div class="actions"><button class="btn primary" name="do" value="last">Pin as last camp</button><button class="btn" name="do" value="should">Pin as should attend</button><button class="btn" name="do" value="unpin">Remove pin</button>
    <button class="btn primary" name="do" value="selected">Select</button><button class="btn" name="do" value="reserve">Reserve</button><button class="btn" name="do" value="unselect">Clear place</button></div></div>`}</form>
  ${isOpen && html`<div class="after">${k.end <= today() ? html`<a class="btn primary" href="/ano/camps/${k.id}/complete">Record who attended</a>` : html`<span class="muted">After the camp ends you can record who attended here.</span>`}
    <form method="post" action="/ano/camps/${k.id}/cancel" data-confirm="Cancel ${k.name}? Cadets will see it as cancelled. This cannot be undone."><button class="btn danger">Cancel camp</button></form></div>`}`;
  res.send(page(req, { title: k.name, actions: isOpen && html`<a class="btn" href="/ano/camps/${k.id}/edit">Edit camp</a>`, body }));
});

r.post('/:id/mark', (req, res) => {
  const k = find(req);
  open(k);
  const may = new Set(eligible(k).map((c) => c.id));
  const chosen = ids(req.body.cadets).filter((c) => may.has(c));
  if (!chosen.length) throw new Oops('Tick at least one cadet first.');
  const act = req.body.do;
  const note = str(req.body.pin_note, 300);
  const sets = {
    last: ["pin = 'last', pin_note = ?", note], should: ["pin = 'should', pin_note = ?", note], unpin: ['pin = NULL, pin_note = ?', null],
    selected: ["selection = 'selected'"], reserve: ["selection = 'reserve'"], unselect: ['selection = NULL'],
  };
  if (!Object.hasOwn(sets, act)) throw new Oops('Choose what to do with the ticked cadets.');
  const [set, ...vals] = sets[act];
  tx(() => {
    for (const c of chosen) {
      run('INSERT OR IGNORE INTO camp_replies (camp_id, cadet_id) VALUES (?,?)', k.id, c);
      run(`UPDATE camp_replies SET ${set} WHERE camp_id = ? AND cadet_id = ?`, ...vals, k.id, c);
    }
  });
  const n = `${chosen.length} ${chosen.length === 1 ? 'cadet' : 'cadets'}`;
  res.done(`/ano/camps/${k.id}`, {
    last: `${n} pinned. They see "${PIN_TEXT.last}" on their home page.`, should: `${n} pinned. They see "${PIN_TEXT.should}" on their home page.`,
    unpin: `Pin removed for ${n}.`, selected: `${n} selected.`, reserve: `${n} placed in reserve.`, unselect: `Place cleared for ${n}.`,
  }[act]);
});
r.post('/:id/cancel', (req, res) => {
  const k = find(req);
  open(k);
  run("UPDATE camps SET status = 'cancelled' WHERE id = ?", k.id);
  res.done('/ano/camps', `${k.name} is cancelled.`);
});
const canComplete = (k) => { open(k); if (k.end > today()) throw new Oops('You can record who attended once the camp has ended.'); };
r.get('/:id/complete', (req, res) => {
  const k = find(req);
  canComplete(k);
  const list = eligible(k).sort((a, b) => (b.reply.selection === 'selected') - (a.reply.selection === 'selected'));
  res.send(page(req, {
    title: `Who attended ${k.name}?`,
    body: html`<p class="lead">Selected cadets are already ticked. Untick anyone who did not go, and tick anyone who joined later. Each gets ${k.points} points.</p>
    <form method="post" class="stack"><input type="search" data-filter="#went" placeholder="Find by name" aria-label="Find by name"><div class="picker" id="went">${list.map((c) => html`<label class="check"><input type="checkbox" name="cadets" value="${c.id}" ${c.reply.selection === 'selected' && raw('checked')}><span>${c.name} <small>${c.division}, ${c.batch}, ${num(c)}</small></span></label>`)}</div>
    <div class="actions"><button class="btn primary">Save and close camp</button><a class="btn" href="/ano/camps/${k.id}">Go back</a></div></form>`,
  }));
});
r.post('/:id/complete', (req, res) => {
  const k = find(req);
  canComplete(k);
  const may = new Set(eligible(k).map((c) => c.id));
  const went = ids(req.body.cadets).filter((c) => may.has(c));
  tx(() => {
    for (const c of went) run('INSERT INTO camp_records (cadet_id, type_id, camp_id, name, place, start, end) VALUES (?,?,?,?,?,?,?)', c, k.type_id, k.id, k.name, k.place, k.start, k.end);
    run("UPDATE camps SET status = 'completed' WHERE id = ?", k.id);
  });
  res.done(`/ano/camps/${k.id}`, `Camp closed. ${went.length} cadets now have it on their record.`);
});
