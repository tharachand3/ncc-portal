// The top of every Home page: today's date, what is on, and the buttons for it.
import { all, get } from '../db.js';
import { html } from '../html.js';
import { who, slot, tag } from '../layout.js';
import { today, dayParts, fDay, fMonth, fSpan } from '../dates.js';

const STATUS = { P: ['You were present', 'good'], A: ['You were marked absent', 'bad'], OD: ['On duty (OD)', ''] };
export const statusTag = (s) => (STATUS[s] ? tag(...STATUS[s]) : '');

/** Everything on today, with how many came once attendance is saved. */
export const todaysItems = () => all(`SELECT a.*, (SELECT COUNT(*) FROM attendance t WHERE t.activity_id = a.id) marked,
  (SELECT COUNT(*) FROM attendance t WHERE t.activity_id = a.id AND t.status <> 'A') came FROM activities a WHERE a.date = ? ORDER BY a.start`, today());

export const markButton = (a) => html`<a class="btn ${a.marked_at ? '' : 'primary'}" href="/ano/schedule/${a.id}/attendance">${a.marked_at ? 'Edit attendance' : 'Take attendance'}</a>`;

/** `actions(item)` gives the buttons, `next` is the next thing on the schedule for a quiet day. */
export function dayPanel({ items, next, actions = () => '', quiet = '', side = '' }) {
  const now = today();
  const p = dayParts(now);
  return html`<section class="muster" aria-label="Today"><p class="date"><b>${p.day}</b><span>${p.n}</span><i>${fMonth(now)}</i></p>
  <div class="orders">${items.length ? items.map((a) => html`<div class="${a.cancelled ? 'off' : ''}">${slot(a)}<p class="what"><strong>${a.title}</strong><span>${a.venue ? `${a.venue}. ` : ''}${who(a)}</span>${a.notes && html`<span>${a.notes}</span>`}</p><div class="actions">${a.cancelled ? tag('Cancelled', 'bad') : ''}${actions(a)}</div></div>`)
    : html`<div><p class="none"><strong>No parade today</strong><span>${next ? `Next is ${next.title === 'Parade' ? 'a parade' : next.title} on ${fDay(next.date)}, ${fSpan(next.start, next.end)}.` : 'Nothing is on the schedule yet.'}</span></p>${quiet && html`<div class="actions">${quiet}</div>`}</div>`}</div>${side}</section>`;
}
export const nextItem = () => get('SELECT * FROM activities WHERE cancelled = 0 AND date > ? ORDER BY date, start LIMIT 1', today());
