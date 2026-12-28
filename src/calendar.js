// The calendar: parades, events and camps on their days. Home, Schedule, the full calendar and its downloads all use this.
import { all } from './db.js';
import { html } from './html.js';
import { tone, plural } from './layout.js';
import { today, addDays, weekday, daysInclusive, dayParts, fDay, fMonth, fSpan } from './dates.js';
import { ACTIVITY_FOR, trainingYear } from './rules.js';

/** What is on between two days. With a cadet, only what is meant for that cadet. Anything cancelled is left out. */
export function dated(from, to, cadet = null) {
  if (!cadet) {
    return {
      acts: all('SELECT * FROM activities WHERE cancelled = 0 AND date BETWEEN ? AND ? ORDER BY date, start', from, to),
      camps: all("SELECT * FROM camps WHERE status <> 'cancelled' AND start <= ? AND end >= ? ORDER BY start, id", to, from),
    };
  }
  return {
    acts: all(`SELECT a.* FROM activities a JOIN cadets c ON c.id = ? WHERE a.cancelled = 0 AND a.date BETWEEN ? AND ? AND ${ACTIVITY_FOR} ORDER BY a.date, a.start`, cadet.id, from, to),
    // Camps they went to, and open ones they may still attend. A camp they said no to is not theirs any more.
    camps: [...all('SELECT NULL id, name, place, start, end FROM camp_records WHERE cadet_id = ? AND start <= ? AND end >= ?', cadet.id, to, from),
      ...all(`SELECT k.* FROM camps k LEFT JOIN camp_replies p ON p.camp_id = k.id AND p.cadet_id = ?
        WHERE k.status = 'open' AND k.start <= ? AND k.end >= ? AND (p.selection = 'selected' OR (COALESCE(p.answer, '') <> 'no'
          AND (p.cadet_id IS NOT NULL OR (? <= 3 AND (k.batches = '' OR instr(',' || k.batches || ',', ',' || CAST(? AS INTEGER) || ',') > 0)))))`, cadet.id, to, from, trainingYear(cadet.batch), cadet.batch)]
      .sort((a, b) => a.start.localeCompare(b.start)),
  };
}
export const campsOnDay = (camps, d) => camps.filter((k) => k.start <= d && k.end >= d);

/** The months from one day to another, each as its first day. */
export function monthsBetween(first, last) {
  const n = (Number(last.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(last.slice(5, 7)) - Number(first.slice(5, 7)) + 1;
  return Array.from({ length: n }, (_, i) => { const m = Number(first.slice(5, 7)) - 1 + i; return `${Number(first.slice(0, 4)) + Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}-01`; });
}
export const monthEnd = (first) => addDays(`${addDays(first, 32).slice(0, 7)}-01`, -1);

/** "4-6", or only "4:30" when the hours are not whole, to fit in a small box. */
const hours = (a) => {
  const [s, e] = [a.start, a.end].map((t) => `${Number(t.slice(0, 2)) % 12 || 12}${t.endsWith(':00') ? '' : t.slice(2)}`);
  return `${s}-${e}`.length > 5 ? s : `${s}-${e}`;
};
/** Where a day, a camp and a month's heading lead. `camp` gives nothing for someone who cannot open the camp's page. */
export const linksFor = (base, camp = () => null) => ({ month: (m) => `${base}?month=${m}`, act: (a) => `${base}?month=${a.date.slice(0, 7)}#a${a.id}`, camp });

/** One month as a small calendar, with its events and camps in words below. */
export function monthCard(first, { acts, camps }, to) {
  const last = monthEnd(first);
  const inMonth = acts.filter((a) => a.date >= first && a.date <= last);
  const campsNow = camps.filter((k) => k.start <= last && k.end >= first);
  const byDay = Map.groupBy(inMonth, (a) => a.date);
  const total = inMonth.reduce((n, a) => n + (a.kind === 'parade' ? a.units : 0), 0);
  const days = Array.from({ length: daysInclusive(first, last) }, (_, i) => addDays(first, i));
  const cell = (d, i) => {
    const on = byDay.get(d) || [];
    const away = campsOnDay(campsNow, d);
    const cls = `${i ? '' : `s${(weekday(first) + 6) % 7}`} ${d === today() ? 'now' : ''}`;
    if (!on.length && !away.length) return html`<span class="${cls}">${Number(d.slice(8))}<i></i></span>`;
    const text = `${fDay(d)}: ${[...on.map((a) => `${a.title}, ${fSpan(a.start, a.end)}`), ...away.map((k) => `${k.name} (camp)`)].join('; ')}`;
    const inside = html`${Number(d.slice(8))}<i>${on.length ? hours(on[0]) : 'Camp'}</i>${on.length > 1 && html`<em>+${on.length - 1}</em>`}`;
    const look = `has ${on.length ? tone(on[0]) : 'cp'} ${away.length ? 'camping' : ''} ${cls}`;
    const href = on.length ? to.act(on[0]) : to.camp(away[0]);
    return href ? html`<a class="${look}" href="${href}" aria-label="${text}" title="${text}">${inside}</a>` : html`<span class="${look}" role="img" aria-label="${text}" title="${text}">${inside}</span>`;
  };
  const when = (a, b) => { const [x, y] = [a, b].map(dayParts); return a === b ? `${x.n}` : x.month === y.month ? `${x.n} to ${y.n}` : `${x.n} ${x.month} to ${y.n} ${y.month}`; };
  const named = (href, name) => (href ? html`<a href="${href}">${name}</a>` : html`<strong>${name}</strong>`);
  // Ordinary parades are clear from the boxes. Events, camps and parades with a name of their own are written out.
  const notes = [...campsNow.map((k) => ({ at: k.start, cls: 'cp', when: when(k.start, k.end), what: named(to.camp(k), k.name), more: k.place })),
    ...inMonth.filter((a) => a.kind === 'event' || a.title !== 'Parade').map((a) => ({ at: a.date, cls: tone(a), when: when(a.date, a.date), what: named(to.act(a), a.title), more: fSpan(a.start, a.end) }))]
    .sort((a, b) => a.at.localeCompare(b.at));
  return html`<section class="mini month"><h3><a href="${to.month(first.slice(0, 7))}">${fMonth(first)}</a> <span>${total ? plural(total, 'parade') : ''}</span></h3>
  <div class="days7">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => html`<b aria-hidden="true">${x}</b>`)}${days.map(cell)}</div>
  ${notes.length > 0 && html`<ul class="notes">${notes.map((n) => html`<li class="${n.cls}"><b>${n.when}</b> ${n.what}${n.more && html` <small>${n.more}</small>`}</li>`)}</ul>`}</section>`;
}
export const legend = html`<p class="legend"><span class="one">1 parade</span><span class="two">2 parades</span><span class="ev">Event or duty</span><span class="cp">Camp</span></p>`;

/** This month and the next for the Home pages, with the way to the full calendar. */
export function homeCalendar(base, to, cadet = null) {
  const first = `${today().slice(0, 7)}-01`;
  const next = addDays(monthEnd(first), 1);
  const data = dated(first, monthEnd(next), cadet);
  return html`<section class="homecal"><div class="rowhead"><h2>Calendar</h2><a class="btn small" href="${base}/calendar">Full calendar and download</a></div>
  <div class="minis">${monthCard(first, data, to)}${monthCard(next, data, to)}</div>${legend}</section>`;
}
