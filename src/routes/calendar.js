// The full calendar, on the screen and as a file laid out like the college's academic calendar: one row for each day.
import ExcelJS from 'exceljs';
import { all } from '../db.js';
import { html, raw } from '../html.js';
import { page, plural } from '../layout.js';
import { batches, trainingYear } from '../rules.js';
import { today, addDays, weekday, daysInclusive, fDate, fMonth, fSpan, dayParts } from '../dates.js';
import { dated, campsOnDay, monthCard, monthsBetween, monthEnd, legend } from '../calendar.js';
import { sendBook } from '../excel.js';
import { tablePdf, canWrite } from '../pdf.js';

const UNIT = 'NCC, SASTRA - SRC Campus';
const YEARS = ['', 'I year', 'II year', 'III year'];
const [SATURDAY, SUNDAY, EVENT, CAMP] = ['FFFF99', 'D9D9D9', 'F3EEDD', 'E0ECE4'];
/** The college year here runs from July to June, like the college's own calendar. */
const yearNow = () => { const [y, m] = today().split('-').map(Number); return m >= 7 ? y : y - 1; };

/** Which months to show: the next six, one semester or the whole year. Years outside 2000 to 2098 fall back to this one. */
export function period(query) {
  const y = /^20\d\d$/.test(query.year || '') && query.year < '2099' ? Number(query.year) : yearNow();
  const spans = {
    next: [`${today().slice(0, 7)}-01`, null, 'Next 6 months'],
    first: [`${y}-07-01`, `${y}-12-31`, `July to December ${y}`],
    second: [`${y + 1}-01-01`, `${y + 1}-06-30`, `January to June ${y + 1}`],
    year: [`${y}-07-01`, `${y + 1}-06-30`, `Full year ${y}-${String(y + 1).slice(2)}`],
  };
  spans.next[1] = monthEnd(`${addDays(spans.next[0], 5 * 31).slice(0, 7)}-01`);
  const show = Object.hasOwn(spans, query.show || '') ? query.show : y === yearNow() ? 'next' : 'year';
  const tabs = Object.entries(spans).filter(([k]) => k !== 'next' || y === yearNow()).map(([k, s]) => ({ key: k, name: s[2] }));
  const [first, last] = spans[show];
  return { y, show, first, last, tabs };
}

const words = (a) => `${a.title}${a.title === 'Parade' ? '' : ','} ${fSpan(a.start, a.end)}${a.selected_only ? ' (selected cadets)' : a.division ? ` (${a.division})` : ''}`;
/** The columns after Date and Day: one for each batch, or a single one for a cadet. Each has a name and `on(item)`. */
function columns({ first, acts, camps, cadet }) {
  if (cadet) return [{ name: 'Parades, events and camps', on: () => true }];
  const some = (x) => (x.batches || '').split(',').filter(Boolean).map(Number);
  const picked = new Map(acts.filter((a) => a.selected_only).map((a) => [a.id, new Set(all('SELECT DISTINCT c.batch FROM activity_cadets j JOIN cadets c ON c.id = j.cadet_id WHERE j.activity_id = ?', a.id).map((r) => r.batch))]));
  // A batch that has left still gets its column when something was meant for it.
  const list = [...new Set([...batches(), ...[...acts, ...camps].flatMap(some), ...[...picked.values()].flatMap((s) => [...s])])].sort((a, b) => a - b);
  if (!list.length) return [{ name: 'Parades, events and camps', on: () => true }];
  return list.map((b) => {
    const year = first >= `${b}-06` ? YEARS[trainingYear(b, first)] : '';
    return { name: `${b} batch${year ? ` (${year})` : ''}`, on: (x) => (x.selected_only ? picked.get(x.id).has(b) : !some(x).length || some(x).includes(b)) };
  });
}
/** Every day as a row: the date, the day, then what is on for each column. */
function dayRows(p, data, cols) {
  const byDay = Map.groupBy(data.acts, (a) => a.date);
  return Array.from({ length: daysInclusive(p.first, p.last) }, (_, i) => addDays(p.first, i)).map((d) => {
    const camps = campsOnDay(data.camps, d);
    return { d, wd: weekday(d), cells: cols.map((c) => {
      const acts = (byDay.get(d) || []).filter(c.on);
      const away = camps.filter(c.on);
      return { text: [...away.map((k) => k.name), ...acts.map(words)].join('\n'), fill: away.length ? CAMP : acts.some((a) => a.kind === 'event') ? EVENT : null };
    }) };
  });
}
const dmy = (d) => d.split('-').reverse().join('-');
const weekend = (wd) => (wd === 6 ? SATURDAY : wd === 0 ? SUNDAY : null);

async function asExcel(res, name, { titles, cols, rows, note }) {
  const book = new ExcelJS.Workbook();
  const top = titles.length + 1;
  const ws = book.addWorksheet('Calendar', { views: [{ state: 'frozen', ySplit: top }], pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: `${top}:${top}` } });
  const n = cols.length + 2;
  titles.forEach((t, i) => { ws.addRow([t]); ws.mergeCells(i + 1, 1, i + 1, n); });
  ws.addRow(['Date', 'Day', ...cols.map((c) => c.name)]);
  for (const r of rows) ws.addRow([dmy(r.d), dayParts(r.d).day, ...r.cells.map((c) => c.text)]);
  const thin = Object.fromEntries(['top', 'left', 'bottom', 'right'].map((k) => [k, { style: 'thin' }]));
  const paint = (cell, hex) => { if (hex) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${hex}` } }; };
  ws.eachRow((row, i) => {
    for (let c = 1; c <= n; c++) Object.assign(row.getCell(c), { border: thin, font: { bold: i <= top, size: i === 1 ? 13 : 11 }, alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } });
    const r = rows[i - top - 1];
    if (!r) return;
    paint(row.getCell(2), weekend(r.wd));
    r.cells.forEach((c, k) => paint(row.getCell(k + 3), c.fill));
    const lines = Math.max(1, ...r.cells.map((c) => c.text.split('\n').reduce((t, x) => t + Math.max(1, Math.ceil(x.length / 26)), 0)));
    row.height = 15 * lines + 1;
  });
  [13, 7, ...cols.map(() => 28)].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.addRow([note]);
  await sendBook(res, book, `${name}.xlsx`);
}
function asPdf(res, name, { titles, cols, rows, note }) {
  const each = Math.min(150, (515 - 98) / cols.length);
  res.attachment(`${name}.pdf`).type('application/pdf').send(tablePdf({
    titles, note, head: ['Date', 'Day', ...cols.map((c) => c.name)], widths: [62, 36, ...cols.map(() => (cols.length === 1 ? 260 : each))],
    rows: rows.map((r) => [dmy(r.d), { text: dayParts(r.d).day, fill: weekend(r.wd) }, ...r.cells]),
  }));
}

/** `base` is the schedule page it belongs to, `to` where its days lead, `cadet` whose calendar it is, or null for everyone's. */
export async function calendarPage(req, res, { base, to, cadet = null }) {
  const p = period(req.query);
  const data = dated(p.first, p.last, cadet);
  if (['pdf', 'xlsx'].includes(req.query.format)) {
    const cols = columns({ ...p, ...data, cadet });
    const file = {
      titles: [UNIT, `${cadet ? `Calendar of ${cadet.name}, ` : 'Calendar, '}${fMonth(p.first)} to ${fMonth(p.last)}`],
      cols, rows: dayRows(p, data, cols), note: `As on ${fDate(today())}. Dates can change.`,
    };
    return (req.query.format === 'pdf' ? asPdf : asExcel)(res, `ncc-calendar-${p.first.slice(0, 7)}-to-${p.last.slice(0, 7)}`, file);
  }
  const q = (show, y = p.y) => `?show=${show}&year=${y}`;
  const parades = data.acts.filter((a) => a.kind === 'parade').reduce((n, a) => n + a.units, 0);
  const events = data.acts.filter((a) => a.kind === 'event').length;
  const foreign = [...data.acts.map((a) => a.title), ...data.camps.map((k) => k.name)].some((t) => !canWrite(t));
  res.send(page(req, {
    title: 'Calendar',
    actions: html`<a class="btn primary" href="${q(p.show)}&format=pdf" data-file>Download PDF</a><a class="btn" href="${q(p.show)}&format=xlsx" data-file>Download Excel</a>`,
    body: html`${viewTabs(base, 'calendar')}
    <nav class="tabs" aria-label="Which months">${p.tabs.map((t) => html`<a href="${q(t.key)}" ${t.key === p.show && raw('aria-current="page"')}>${t.name}</a>`)}</nav>
    <p>${plural(parades, 'parade')}, ${events} ${events === 1 ? 'event or duty' : 'events and duties'} and ${plural(data.camps.length, 'camp')}. Tap a day to open it.</p>${legend}
    ${foreign && html`<p class="muted">The PDF can only show English letters. For titles in Tamil or Hindi, download the Excel file.</p>`}
    <h2 class="sr">Months</h2><div class="minis">${monthsBetween(p.first, p.last).map((m) => monthCard(m, data, to))}</div>
    <p class="after">${p.y > 2000 && html`<a class="btn small" href="${q('year', p.y - 1)}">Year ${p.y - 1}-${String(p.y).slice(2)}</a>`}${p.y < 2098 && html`<a class="btn small" href="${q('year', p.y + 1)}">Year ${p.y + 1}-${String(p.y + 2).slice(2)}</a>`}</p>`,
  }));
}
/** The two ways to see the schedule: one month as a list, or many months at once. */
export const viewTabs = (base, at) => html`<nav class="tabs" aria-label="Ways to see the schedule">${[['month', base, 'One month'], ['calendar', `${base}/calendar`, 'Full calendar']].map(([k, href, t]) => html`<a href="${href}" ${k === at && raw('aria-current="page"')}>${t}</a>`)}</nav>`;
