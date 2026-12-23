// A small template helper: every value is escaped unless it is already Html.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const render = (v) => {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Html) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return String(v).replace(/[&<>"']/g, (c) => MAP[c]);
};
export const html = (parts, ...vals) => new Html(parts.reduce((out, p, i) => out + render(vals[i - 1]) + p));
export const raw = (s) => new Html(s);
