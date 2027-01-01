import { Router } from 'express';
import { all, get, run, tx, settings, pointKinds } from '../db.js';
import { html, raw } from '../html.js';
import { page, field, input, select, empty, who, audience, audienceBoxes, agenda, dayBlock, slot, stripes, tone, plural, Oops } from '../layout.js';
import { str, need, int, date, times, readAudience, arr } from '../forms.js';
import { today, addDays, daysInclusive, weekday, fDay, fDate, fMonth, fSpan, classesFor, isDate, isMonth, fullDate } from '../dates.js';
import { batches, audienceCadets, campsOn } from '../rules.js';
import { may } from '../auth.js';
import plan, { semester } from './plan.js';
import { dated, campsOnDay, monthCard, legend, linksFor } from '../calendar.js';
import { calendarPage, viewTabs } from './calendar.js';
import { once, opened, untouched } from '../saves.js';

const r = Router();
export default r;
r.use('/plan', may('schedule'), plan);
const add = may('schedule');
const mark = may('attendance');

const find = (req) => {
  const a = get('SELECT * FROM activities WHERE id = ?', Number(req.params.id));
  if (!a) throw new Oops('That parade or event was not found. It may have been deleted.', 404);
  return a;
};
const month = (a) => `/ano/schedule?month=${a.date.slice(0, 7)}`;
/** What an event can be: the usual event, or one of the points the ANO created. */
const eventKinds = (current) => [['event', `Event or duty (${plural(settings().event_points, 'point')})`],
  ...pointKinds().filter((k) => k.active || k.id === current).map((k) => [k.id, `${k.name} (${plural(k.points, 'point')})`])];
const readKind = (v, current) => {
  if (v === 'parade' || v === 'event') return [v, null];
  const k = pointKinds().find((x) => String(x.id) === v && (x.active || x.id === current));
  if (!k) throw new Oops('Choose what this is from the list.');
  return ['event', k.id];
};
const setCadets = (id, list) => {
  run('DELETE FROM activity_cadets WHERE activity_id = ?', id);
  for (const c of list) if (get('SELECT 1 FROM cadets WHERE id = ?', c)) run('INSERT INTO activity_cadets VALUES (?,?)', id, c);
};

const cadetsOf = (id) => all('SELECT cadet_id id FROM activity_cadets WHERE activity_id = ? ORDER BY cadet_id', id).map((x) => x.id);
/** What the boxes of the Edit page hold. */
const boxes = (a) => ({ title: a.title, kind: a.point_id || a.kind, date: a.date, start: a.start, end: a.end, units: a.units, venue: a.venue, notes: a.notes, ...audienceBoxes(a, cadetsOf(a.id)) });
/** The month grid and list, shared with the cadet's schedule page. `cadet` is whose page it is, `to` where the small calendar leads. */
export function monthView(req, items, base, link, to, cadet = null) {
  const m = isMonth(req.query.month) ? req.query.month : today().slice(0, 7);
  const first = `${m}-01`;
  const next = addDays(first, 32).slice(0, 7);
  const last = addDays(`${next}-01`, -1);
  const list = items(first, last);
  // Whole weeks, Monday to Sunday. The number of days is worked out first, so this can never run without end.
  const lead = (weekday(first) + 6) % 7;
  const cells = Array.from({ length: Math.ceil((lead + daysInclusive(first, last)) / 7) * 7 }, (_, i) => addDays(first, i - lead));
  const on = list.filter((x) => !x.cancelled);
  const parades = on.filter((x) => x.kind === 'parade');
  const events = on.length - parades.length;
  const sum = (l) => l.reduce((n, x) => n + x.units, 0);
  // Days grouped by time, so the month's total can be checked at a glance.
  const groups = [...Map.groupBy(parades, (x) => `${fSpan(x.start, x.end)}|${x.units}`)].map(([k, l]) => ({ time: k.split('|')[0], a: l[0], days: l.length, total: sum(l) })).sort((x, y) => y.days - x.days);
  const s = semester(`${m.slice(0, 4)}-${Number(m.slice(5)) >= 7 ? 7 : 1}`);
  const data = dated(first, last, cadet);
  const inSem = sum(items(s.first, s.last).filter((x) => x.kind === 'parade' && !x.cancelled));
  return html`${viewTabs(base, 'month')}<div class="monthbar"><a class="btn" href="${base}?month=${addDays(first, -1).slice(0, 7)}" aria-label="Previous month">Previous</a>
  <h2>${fMonth(first)}</h2><a class="btn" href="${base}?month=${next}" aria-label="Next month">Next</a>${m !== today().slice(0, 7) && html`<a class="btn quiet" href="${base}">This month</a>`}</div>
  <section class="tally" aria-label="Parades this month"><p class="sum"><strong>${plural(sum(parades), 'parade')}</strong> in ${fMonth(first).split(' ')[0]}</p>
    ${groups.map((g) => html`<p class="${tone(g.a)}">${stripes(g.a.units)}${g.time}<span>${plural(g.days, 'day')} × ${g.a.units} = <strong>${g.total}</strong></span></p>`)}
    <p><strong>${events}</strong> ${events === 1 ? 'event or duty' : 'events and duties'}</p><p class="rest"><strong>${inSem}</strong> parades, ${s.name}</p></section>
  <div class="small-only">${monthCard(first, data, to)}${legend}</div>
  <div class="cal" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => html`<b>${d}</b>`)}
  ${cells.map((d) => html`<div class="${d.slice(0, 7) === m ? '' : 'out'} ${d === today() ? 'now' : ''}"><i>${Number(d.slice(8))}</i>
    ${list.filter((x) => x.date === d).map((x) => html`<a tabindex="-1" class="${tone(x)} ${x.cancelled ? 'off' : ''}" href="${link(x)}"><strong>${fSpan(x.start, x.end).replace(/ pm$/, '')}</strong>${x.kind === 'parade' ? stripes(x.units) : ''}${(x.kind === 'event' || x.title !== 'Parade') && html`<span>${x.title}</span>`}</a>`)}
    ${campsOnDay(data.camps, d).map((k) => { const href = to.camp(k); return href ? html`<a tabindex="-1" class="cp" href="${href}"><span>${k.name}</span></a>` : html`<em class="cp">${k.name}</em>`; })}</div>`)}</div>
  ${list.length ? agenda(list, (x) => x.actions) : empty('Nothing is scheduled this month.')}`;
}

r.get('/', may('schedule', 'attendance'), (req, res) => {
  const can = (t) => req.user.role === 'ano' || req.user.tasks.includes(t);
  const items = (from, to) => all(`SELECT a.*, (SELECT COUNT(*) FROM attendance t WHERE t.activity_id = a.id) marked,
    (SELECT COUNT(*) FROM attendance t WHERE t.activity_id = a.id AND t.status <> 'A') came FROM activities a WHERE date BETWEEN ? AND ? ORDER BY date, start`, from, to).map((a) => ({
    ...a,
    actions: html`${a.marked > 0 && html`<span class="came"><strong>${a.came}</strong> of ${a.marked} came</span>`}
      ${!a.cancelled && a.date <= today() && can('attendance') && html`<a class="btn small ${a.marked_at ? '' : 'primary'}" href="/ano/schedule/${a.id}/attendance">${a.marked_at ? 'Edit attendance' : 'Take attendance'}</a>`}
      ${can('schedule') && html`<a class="btn small" href="/ano/schedule/${a.id}/edit">Edit</a>`}`,
  }));
  res.send(page(req, {
    title: 'Schedule',
    actions: can('schedule') && html`<a class="btn primary" href="/ano/schedule/plan">Plan parades</a><a class="btn" href="/ano/schedule/new?kind=event">Add event or duty</a>`,
    body: monthView(req, items, '/ano/schedule', (a) => (can('schedule') ? `/ano/schedule/${a.id}/edit` : `#a${a.id}`), links(req)),
  }));
});
/** Only the ANO can open a camp's page. A helper sees its name. */
const links = (req) => linksFor('/ano/schedule', (k) => (req.user.role === 'ano' ? `/ano/camps/${k.id}` : null));
r.get('/calendar', may('schedule', 'attendance'), (req, res) => calendarPage(req, res, { base: '/ano/schedule', to: links(req) }));

r.get('/new', add, (req, res) => {
  const kind = req.query.kind === 'event' ? 'event' : 'parade';
  const [from, to] = [req.query.from, req.query.to].map(fullDate);
  const event = kind === 'event';
  const title = event ? 'Add event or duty' : 'Add parades';
  if (!isDate(from)) {
    return res.send(page(req, {
      title,
      body: html`<p class="lead">${event ? 'For rallies, Vijay Diwas and other duties. You can add these at any time.' : html`For parades at unusual times. For 4 to 6 or 2 to 6, <a href="/ano/schedule/plan">planning the semester</a> is quicker.`}</p>
      <form class="stack narrow"><input type="hidden" name="kind" value="${kind}">
      ${field('First day', input('from', today(), 'type="date" required'))}
      ${field('Last day', input('to', '', 'type="date"'), 'Leave empty for a single day.')}
      <button class="btn primary">Choose times</button></form>`,
    }));
  }
  const last = isDate(to) ? to : from;
  const n = daysInclusive(from, last);
  if (n < 1) throw new Oops('The last day is before the first day.');
  if (n > 62) throw new Oops('Choose at most 62 days at a time.');
  const days = Array.from({ length: n }, (_, i) => addDays(from, i));
  res.send(page(req, {
    title,
    body: html`<form method="post" action="/ano/schedule" class="stack">${once()}${!event && html`<input type="hidden" name="kind" value="parade">`}
    <div class="row">${event && field('Points as', select('kind', eventKinds()), req.user.role === 'ano' && html`<a href="/ano/settings">Create a new kind of points</a>`)}${field('Title', input('title', event ? '' : 'Parade', 'required maxlength="100"'))}${field('Place', input('venue', '', 'maxlength="100"'))}</div>
    <fieldset><legend>Days and times</legend><p class="muted">Untick any day you want to skip.</p>
    <table class="days stackable"><thead><tr><th>Day</th><th>Start</th><th>End</th><th class="js">Quick set</th></tr></thead><tbody>
    ${days.map((d) => html`<tr><td><label class="check"><input type="checkbox" name="days" value="${d}" ${(n === 1 || weekday(d) !== 0) && raw('checked')}><span>${fDay(d)}</span></label></td>
    <td>${input(`start_${d}`, '16:00', `type="time" aria-label="Start time"`)}</td><td>${input(`end_${d}`, '18:00', `type="time" aria-label="End time"`)}</td>
    <td class="js"><button type="button" class="btn small" data-times="16:00,18:00">4 to 6</button> <button type="button" class="btn small" data-times="14:00,18:00">2 to 6</button></td></tr>`)}</tbody></table>
    ${!event && html`<small>Every 2 hours counts as one parade, so 2 to 6 is 2 parades. You can change the count later by editing.</small>`}</fieldset>
    ${audience({}, batches())}
    ${field('Notes for cadets', html`<textarea name="notes" rows="2" maxlength="1000"></textarea>`, 'For example, dress or what to bring.')}
    <div class="actions"><button class="btn primary">Add to schedule</button><a class="btn" href="/ano/schedule">Discard</a></div></form>`,
  }));
});

r.post('/', add, (req, res) => {
  const b = req.body;
  const [kind, point] = readKind(b.kind);
  const title = need(b.title, 'The title', 100);
  const aud = readAudience(b);
  const days = [...new Set(arr(b.days))].slice(0, 62);
  if (!days.length) throw new Oops('Tick at least one day.');
  tx(() => {
    for (const d of days) {
      const on = date(d, 'Each day');
      const [s, e] = times(b[`start_${d}`], b[`end_${d}`]);
      const id = run(`INSERT INTO activities (kind, point_id, title, date, start, end, units, venue, notes, batches, division, selected_only)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, kind, point, title, on, s, e, kind === 'parade' ? classesFor(s, e) : 1,
      str(b.venue, 100), str(b.notes, 1000), aud.batches, aud.division, aud.selected).lastInsertRowid;
      setCadets(id, aud.cadets);
    }
  });
  res.done(`/ano/schedule?month=${days.sort()[0].slice(0, 7)}`, days.length === 1 ? `${title} added on ${fDay(days[0])}.` : `${title} added on ${days.length} days.`);
});

r.get('/:id/edit', add, (req, res) => {
  const a = find(req);
  const picked = new Set(cadetsOf(a.id));
  res.send(page(req, {
    title: `Edit ${a.kind === 'parade' ? 'parade' : 'event'}`,
    body: html`${a.cancelled ? html`<p class="error">This is cancelled. Cadets see it crossed out and it gives no points.</p>` : ''}
    <form method="post" class="stack">${opened(boxes(a))}<div class="row">${field('Title', input('title', a.title, 'required maxlength="100"'))}
    ${field('Points as', select('kind', [['parade', `Parade (${plural(settings().parade_points, 'point')})`], ...eventKinds(a.point_id)], a.point_id || a.kind))}</div>
    <div class="row">${field('Date', input('date', a.date, 'type="date" required'))}${field('Start', input('start', a.start, 'type="time" required'))}
    ${field('End', input('end', a.end, 'type="time" required'))}${field('Counts as', input('units', a.units, 'type="number" min="1" max="10" required'), 'Number of parades (2 to 6 is 2), or times counted for an event.')}</div>
    ${field('Place', input('venue', a.venue, 'maxlength="100"'))}${audience(a, batches(), picked)}
    ${field('Notes for cadets', html`<textarea name="notes" rows="2" maxlength="1000">${a.notes}</textarea>`)}
    <div class="actions"><button class="btn primary">Save changes</button><a class="btn" href="${month(a)}">Discard</a></div></form>
    <div class="after"><form method="post" action="/ano/schedule/${a.id}/cancel"><input type="hidden" name="to" value="${a.cancelled ? 0 : 1}"><button class="btn">${a.cancelled ? 'Put it back on the schedule' : 'Cancel it, but keep it on the schedule'}</button></form>
    ${!a.marked_at && html`<form method="post" action="/ano/schedule/${a.id}/delete" data-confirm="Delete ${a.title} on ${fDate(a.date)}? This cannot be undone."><button class="btn danger">Delete</button></form>`}</div>`,
  }));
});
r.post('/:id/edit', add, (req, res) => {
  const a = find(req);
  const b = untouched(req.body, boxes(a));
  const aud = readAudience(b);
  const d = date(b.date, 'The date');
  if (a.marked_at && d > today()) throw new Oops('Attendance is already taken, so the date cannot be in the future.');
  const [s, e] = times(b.start, b.end);
  const [kind, point] = readKind(b.kind, a.point_id);
  tx(() => {
    run(`UPDATE activities SET kind=?, point_id=?, title=?, date=?, start=?, end=?, units=?, venue=?, notes=?, batches=?, division=?, selected_only=? WHERE id=?`,
      kind, point, need(b.title, 'The title', 100), d, s, e, int(b.units, 'Counts as', 1, 10),
      str(b.venue, 100), str(b.notes, 1000), aud.batches, aud.division, aud.selected, a.id);
    setCadets(a.id, aud.cadets);
  });
  res.done(`/ano/schedule?month=${d.slice(0, 7)}`, 'Changes saved.');
});
r.post('/:id/cancel', add, (req, res) => {
  const a = find(req);
  // The button says what it does. Turning it over instead would put a parade back when two people cancel it.
  const to = ['0', '1'].includes(req.body.to) ? Number(req.body.to) : 1 - a.cancelled;
  run('UPDATE activities SET cancelled = ? WHERE id = ?', to, a.id);
  res.done(req.body.home && req.user.role === 'ano' ? '/ano' : month(a), !to ? `${a.title} is back on the schedule.` : `${a.title} is cancelled.`);
});
r.post('/:id/delete', add, (req, res) => {
  const a = find(req);
  if (a.marked_at) throw new Oops('Attendance is already taken for this. Cancel it instead, so the record is kept.');
  run('DELETE FROM activities WHERE id = ?', a.id);
  res.done(month(a), `${a.title} deleted.`);
});

const MARKS = [['P', 'Present'], ['A', 'Absent'], ['OD', 'OD']];
/** The mark a cadet has on the page before anyone touches it. */
const shownMark = (a, c, away) => c.status || (a.marked_at ? '' : away.has(c.id) ? 'OD' : 'P');
r.get('/:id/attendance', mark, (req, res) => {
  const a = find(req);
  const future = a.date > today();
  const list = audienceCadets(a.id);
  const away = campsOn(a.date);
  const group = (div, name) => {
    const g = list.filter((c) => c.division === div);
    return g.length > 0 && html`<section class="roll" data-roll><div class="rollhead"><h2>${name}</h2><span data-count></span>
    <button type="button" class="btn small js" data-all="P">All present</button><button type="button" class="btn small js" data-all="A">All absent</button></div>
    <ol>${g.map((c) => html`<li data-name="${`${c.name} ${c.reg_no || ''}`.toLowerCase()}"><div><strong>${c.name}</strong><span>${c.rank}, ${c.reg_no || `batch ${c.batch}${c.course ? `, ${c.course}` : ''}`}</span>${away.has(c.id) && html`<span class="away">At ${away.get(c.id)}</span>`}</div>
    <div class="marks" role="radiogroup" aria-label="${c.name}">${MARKS.map(([v, t]) => html`<label class="m${v}"><input type="radio" name="c${c.id}" value="${v}" ${shownMark(a, c, away) === v && raw('checked')}><span>${t}</span></label>`)}</div></li>`)}</ol></section>`;
  };
  res.send(page(req, {
    title: a.title === 'Parade' ? 'Attendance' : `Attendance: ${a.title}`,
    body: html`<div class="when">${dayBlock(a.date)}${slot(a)}<span>${who(a)}${a.venue && html`<br>${a.venue}`}</span></div>
    ${a.cancelled ? html`<p class="error">This is cancelled, so it gives no points.</p>` : ''}
    ${future ? empty('You can take attendance on the day itself.') : !list.length ? empty('No cadets match who this is for. Edit it to change that.')
      : html`<p>${a.marked_at ? 'Already saved. Change what is wrong and save again.' : 'Everyone starts as present, and cadets at a camp start as OD (on duty). OD gives no parade points, because they get the points of their camp. Change only the others, then save.'}</p>
      <input class="find" type="search" data-rollfilter placeholder="Find by name or number" aria-label="Find by name or number">
      <form method="post">${opened(Object.fromEntries(list.map((c) => [`c${c.id}`, shownMark(a, c, away)])))}<div class="rolls">${group('SD', 'Senior Division')}${group('SW', 'Senior Wing')}</div>
      <div class="savebar"><span data-total>${plural(list.length, 'cadet')}</span><button class="btn primary">Save attendance</button></div></form>`}`,
  }));
});
r.post('/:id/attendance', mark, (req, res) => {
  const a = find(req);
  if (a.date > today()) throw new Oops('You can take attendance on the day itself.');
  const list = audienceCadets(a.id);
  const n = { SD: [0, 0], SW: [0, 0] };
  // Two people can take it together, one for SD and one for SW. A mark that nobody touched here stays as the other saved it.
  const b = untouched(req.body, Object.fromEntries(list.filter((c) => c.status).map((c) => [`c${c.id}`, c.status])));
  let saved = 0;
  let kept = 0;
  tx(() => {
    for (const c of list) {
      const v = b[`c${c.id}`];
      if (!['P', 'A', 'OD'].includes(v)) continue;
      if (v !== req.body[`c${c.id}`]) kept++;
      run('INSERT INTO attendance VALUES (?,?,?) ON CONFLICT DO UPDATE SET status = excluded.status', a.id, c.id, v);
      saved++;
      n[c.division][1]++;
      if (v !== 'A') n[c.division][0]++;
    }
    if (!saved) throw new Oops('No attendance was received. Open the page again and save.');
    run('UPDATE activities SET marked_at = ? WHERE id = ?', new Date().toISOString(), a.id);
  });
  // Today's attendance is taken from Home, so go back there.
  const home = req.user.role === 'ano' ? '/ano' : '/me';
  res.done(a.date === today() ? home : month(a), `Attendance saved for ${a.title}, ${fDay(a.date)}. ${Object.entries(n).filter(([, x]) => x[1]).map(([d, x]) => `${d}: ${x[0]} of ${x[1]} present`).join(', ')}.${kept ? ` ${plural(kept, 'mark')} saved by someone else while this page was open ${kept === 1 ? 'was' : 'were'} kept.` : ''}`);
});
