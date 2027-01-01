// Reading and checking form values.
import { Oops } from './layout.js';
import { isDate, isTime, fullDate, daysInclusive } from './dates.js';

/** A text box without the spaces around it. An emoji that the limit would cut in half is left out whole. */
export const str = (v, max = 200) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max).replace(/[\ud800-\udbff]$/, '') : '');
/** Can anyone see it? Text copied from a chat can be only marks without a width. */
export const visible = (s) => /[\p{L}\p{N}\p{P}\p{S}]/u.test(s);
export const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
export const ids = (v) => [...new Set(arr(v).map(Number).filter(Number.isInteger))];
export function need(v, label, max) {
  const s = str(v, max);
  if (!visible(s)) throw new Oops(`${label} is missing. Fill it in and save again.`);
  return s;
}
export function int(v, label, min, max) {
  const n = Number(v);
  if (str(v) === '' || !Number.isInteger(n) || n < min || n > max) throw new Oops(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
}
export function date(v, label) {
  const day = fullDate(v);
  if (!isDate(day)) throw new Oops(`${label} needs a valid date.`);
  return day;
}
export function times(start, end) {
  if (!isTime(start) || !isTime(end)) throw new Oops('Enter both a start and an end time.');
  if (end <= start) throw new Oops('The end time must be after the start time.');
  return [start, end];
}
export function oneOf(v, list, label) {
  if (!list.includes(v)) throw new Oops(`Choose a valid ${label}.`);
  return v;
}
export function readAudience(b) {
  const selected = b.selected_only === '1';
  const cadets = selected ? ids(b.cadets) : [];
  if (selected && !cadets.length) throw new Oops('Choose at least one cadet, or pick whole batches.');
  return {
    selected: selected ? 1 : 0, cadets,
    batches: selected ? '' : ids(b.batches).join(','),
    division: selected ? '' : oneOf(b.division ?? '', ['', 'SD', 'SW'], 'division'),
  };
}
export const readBatches = (b) => ids(b.batches).join(',');
/** The first and the last day of a camp. Nobody holds a camp of more than two months, so that is a slip in the year or the month. */
export function campDays(b) {
  const [s, e] = [date(b.start, 'The first day'), date(b.end, 'The last day')];
  if (e < s) throw new Oops('The last day is before the first day.');
  if (daysInclusive(s, e) > 62) throw new Oops(`This camp would last ${daysInclusive(s, e)} days. Check the last day.`);
  return [s, e];
}
