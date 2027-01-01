// Reads dates the way people type them. Used by the browser and by the tests.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');
const make = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const monthOf = (w) => {
  const i = w && w.length >= 3 ? MONTHS.indexOf(w.slice(0, 3)) : -1;
  return i >= 0 && ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'][i].startsWith(w.replace(/^sept$/, 'sep')) ? i + 1 : null;
};
const clean = (s) => s.toLowerCase().replace(/\b(mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?|sun)(day)?\b\.?,?/g, ' ').replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
const fullYear = (y) => (y === undefined ? null : y.length === 2 ? 2000 + Number(y) : Number(y));

/** "8 aug", "Aug 8", "8/8", "8.8.26", "0808", "8 aug 2026" become { d, m, y }. m and y may be null. */
function parts(text) {
  const s = clean(text);
  let k;
  if ((k = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return { d: +k[3], m: +k[2], y: +k[1] };
  if ((k = s.match(/^(\d{1,2})\s*[/. -]\s*(\d{1,2})(?:\s*[/. -]\s*(\d{4}|\d{2}))?$/))) return { d: +k[1], m: +k[2], y: fullYear(k[3]) };
  if ((k = s.match(/^(\d{2})(\d{2})(\d{4}|\d{2})?$/))) return { d: +k[1], m: +k[2], y: fullYear(k[3]) };
  if ((k = s.match(/^(\d{1,2})[ -]*([a-z]+)\.?(?:[ ,'-]*(\d{4}|\d{2}))?$/)) && monthOf(k[2])) return { d: +k[1], m: monthOf(k[2]), y: fullYear(k[3]) };
  if ((k = s.match(/^([a-z]+)\.?[ -]*(\d{1,2})(?:[ ,']+(\d{4}|\d{2}))?$/)) && monthOf(k[1])) return { d: +k[2], m: monthOf(k[1]), y: fullYear(k[3]) };
  if ((k = s.match(/^(\d{1,2})$/))) return { d: +k[1], m: null, y: null };
  return null;
}

/** One date. With no year, takes the one nearest to today. Returns yyyy-mm-dd or null. */
export function readDate(text, today, needYear = false) {
  const s = clean(text);
  const [ty, tm] = today.split('-').map(Number);
  const near = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
  if (s === 'today') return today;
  if (s === 'tomorrow') return near(1);
  if (s === 'yesterday') return near(-1);
  const p = parts(text);
  if (!p) return null;
  if (p.y) return make(p.y, p.m, p.d);
  if (needYear) return null;
  if (!p.m) return make(ty, tm, p.d);
  return [ty - 1, ty, ty + 1].map((y) => make(y, p.m, p.d)).filter(Boolean)
    .sort((a, b) => Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)))[0] || null;
}

const DAY = 86400000;
const isoOf = (ms) => new Date(ms).toISOString().slice(0, 10);
/** The first day from `start` on that matches, going forward or back, for at most a year. A day alone, like "19", takes the nearest month that way. */
function nearest(p, start, way) {
  for (let i = 0; i <= 366; i++) {
    const iso = isoOf(Date.parse(start) + way * i * DAY);
    const [, m, d] = iso.split('-').map(Number);
    if (d === p.d && (!p.m || p.m === m)) return iso;
  }
  return null;
}
/**
 * A date for a camp. A camp lies ahead, so with no year "18 aug" is the coming August, not the one that has passed.
 * `box` is start, end or reply. The last day is read from the first day on, and the reply date back from it.
 */
export function readCampDay(box, text, today, start = '') {
  const p = parts(text);
  if (!p) return readDate(text, today); // today, tomorrow
  if (p.y) return make(p.y, p.m, p.d);
  // A camp that began in the last few weeks can still be written down.
  if (box === 'start' || !start) return nearest(p, box === 'reply' ? today : isoOf(Date.parse(today) - 30 * DAY), 1);
  const way = box === 'end' ? 1 : -1;
  const day = nearest(p, start, way);
  // "19 jan" for a camp that begins on 21 jan is a slip, not the January a year later. The page then says what is wrong with it.
  return day && Math.abs(Date.parse(day) - Date.parse(start)) > 183 * DAY ? nearest(p, start, -way) : day;
}
/** Both days of a camp typed together: "10 to 19 jan", "28 dec - 6 jan", "10/1 to 19/1/2027". Returns [first, last] or null. */
export function readCampDays(text, today) {
  const s = clean(text);
  const halves = / to /.test(s) ? s.split(' to ') : s.split(/ *- */);
  if (halves.length !== 2) return null;
  const [a, b] = halves.map(parts);
  if (!a || !b) return null;
  a.m ||= b.m; b.m ||= a.m;
  if (!a.m) return null;
  const last = b.y && make(b.y, b.m, b.d);
  const first = a.y ? make(a.y, a.m, a.d) : last ? nearest(a, last, -1) : readCampDay('start', `${a.d}/${a.m}`, today);
  const end = b.y ? last : first && nearest(b, first, 1);
  // More than two months is a slip, such as "19 to 10 jan".
  return first && end && end >= first && Date.parse(end) - Date.parse(first) <= 62 * DAY ? [first, end] : null;
}

const TIMES = { 2: '14:00', 4: '16:00' };
/**
 * Parade dates for one semester, like "8 aug, 12 aug 2-6, 15 to 20 aug, 22".
 * A day with no month uses the month before it. sem = { year, from, to } in month numbers.
 * Returns { days: [{ date, start }], problems: [text], bad: [what could not be read] }; start is null when no time was typed.
 */
export function readParades(text, sem, month = null) {
  const days = [];
  const problems = [];
  const bad = [];
  for (const raw of text.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    let s = clean(raw);
    let start = null;
    const t = s.match(/^(.*\S)\s+([24])(?:\s*pm)?\s*(?:-|to)\s*6(?:\s*pm)?$/);
    if (t && !/(-|to)$/.test(t[1])) { s = t[1]; start = TIMES[t[2]]; }
    const r = s.match(/^(\d{1,2})\s*([a-z]*)\s*(?:-|to)\s*(\d{1,2})\s*([a-z]*)$/);
    let a; let b;
    if (r && (!r[2] || monthOf(r[2])) && (!r[4] || monthOf(r[4]))) {
      const m2 = monthOf(r[4]) || monthOf(r[2]) || month;
      a = { d: +r[1], m: monthOf(r[2]) || m2 };
      b = { d: +r[3], m: m2 };
    } else {
      a = parts(s);
      if (a) a.m ||= month;
      b = a;
    }
    if (!a || !a.m || !b.m) { bad.push(raw); problems.push(`"${raw}" is not a date I can read. Try 8 aug or 8/8.`); continue; }
    if (a.y && a.y !== sem.year) { bad.push(raw); problems.push(`"${raw}" is in another year.`); continue; }
    if ([a, b].some((x) => x.m < sem.from || x.m > sem.to)) { bad.push(raw); problems.push(`"${raw}" is outside this semester. Use the buttons above to change semester.`); continue; }
    const [x, y] = [make(sem.year, a.m, a.d), make(sem.year, b.m, b.d)];
    if (!x || !y || y < x) { bad.push(raw); problems.push(`"${raw}" is not a real date.`); continue; }
    for (let i = Date.parse(x); i <= Date.parse(y); i += 86400000) days.push({ date: new Date(i).toISOString().slice(0, 10), start });
    month = b.m;
  }
  return { days, problems, bad, month };
}
export const pretty = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
