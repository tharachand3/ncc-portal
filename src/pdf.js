// A small PDF writer for one long table, so the calendar can be downloaded without another package.
// It knows A4 pages, lines, filled boxes and the two Helvetica fonts that every PDF reader has built in.
import { deflateSync } from 'node:zlib';

const [WIDTH, HEIGHT, MARGIN] = [595.28, 841.89, 40];
// Widths of the letters from space to ~ in thousandths of the font size, from Adobe's own font tables.
const PLAIN = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const QUOTES = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '\u00a0': ' ', '\t': ' ' };
const simple = (s) => String(s).replace(/[‘’“”–—…\u00a0\t]/g, (c) => QUOTES[c]);
/** Built-in fonts have only western letters. Use this to warn before a Tamil or Hindi title turns into question marks. */
export const canWrite = (s) => /^[\x20-\x7e\u00a1-\u00ff\n]*$/.test(simple(s));
const clean = (s) => simple(s).replace(/[^\x20-\x7e\u00a1-\u00ff\n]+/g, '?');
const widthOf = (s, size, bold) => [...s].reduce((n, c) => n + ((bold ? BOLD : PLAIN)[c.charCodeAt(0) - 32] ?? 556), 0) * size / 1000;

/** Break text into lines that fit. A single word that is too long is cut. */
export function wrap(text, width, size, bold = false) {
  const out = [];
  for (const part of clean(text).split('\n')) {
    let line = '';
    for (let word of part.split(/\s+/).filter(Boolean)) {
      if (line && widthOf(`${line} ${word}`, size, bold) <= width) { line += ` ${word}`; continue; }
      if (line) out.push(line);
      while (widthOf(word, size, bold) > width && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && widthOf(word.slice(0, n), size, bold) > width) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    if (line) out.push(line);
  }
  return out;
}

/**
 * One table over as many A4 pages as it needs. The heading row is repeated on every page, and a row is never split.
 * titles: lines in the box above the table. head: column names. widths: column widths in points.
 * rows: each a list of cells, a text or { text, fill } with fill as "rrggbb".
 */
export function tablePdf({ titles, head, widths, rows, note = '' }) {
  const pages = [];
  let ops;
  let y;
  const total = widths.reduce((a, b) => a + b, 0);
  const left = (WIDTH - total) / 2;
  const f = (n) => n.toFixed(2);
  const colour = (hex) => hex.match(/../g).map((x) => (parseInt(x, 16) / 255).toFixed(3)).join(' ');
  const write = (text, x, base, size, bold) => ops.push(`BT /F${bold ? 2 : 1} ${size} Tf ${f(x)} ${f(base)} Td (${text.replace(/[\\()]/g, '\\$&')}) Tj ET`);
  const box = (x, w, h, lines, { size, bold, fill }) => {
    if (fill) ops.push(`q ${colour(fill)} rg ${f(x)} ${f(y - h)} ${f(w)} ${f(h)} re f Q`);
    ops.push(`${f(x)} ${f(y - h)} ${f(w)} ${f(h)} re S`);
    const step = size * 1.2;
    const top = y - (h - lines.length * step) / 2;
    lines.forEach((line, i) => write(line, x + (w - widthOf(line, size, bold)) / 2, top - step * i - size * 0.95, size, bold));
  };
  const row = (cells, bold) => {
    const size = 8;
    const list = cells.map((c) => (typeof c === 'string' ? { text: c } : c)).map((c, i) => ({ ...c, lines: wrap(c.text, widths[i] - 6, size, bold) }));
    const h = Math.max(1, ...list.map((c) => c.lines.length)) * size * 1.2 + (bold ? 8 : 4.4);
    if (y - h < MARGIN) { newPage(); row(head, true); }
    let x = left;
    list.forEach((c, i) => { box(x, widths[i], h, c.lines, { size, bold, fill: c.fill }); x += widths[i]; });
    y -= h;
  };
  const newPage = () => { ops = ['0.6 w']; pages.push(ops); y = HEIGHT - MARGIN; };
  newPage();
  for (const [i, t] of titles.entries()) { const size = i ? 9 : 11; const lines = wrap(t, total - 8, size, true); const h = lines.length * size * 1.2 + 6; box(left, total, h, lines, { size, bold: true }); y -= h; }
  row(head, true);
  for (const r of rows) row(r, false);
  pages.forEach((p, i) => { ops = p; const t = clean(`${note}${note && '   '}Page ${i + 1} of ${pages.length}`); write(t, (WIDTH - widthOf(t, 7, false)) / 2, MARGIN - 16, 7, false); });

  const objects = ['<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
    ...['Helvetica', 'Helvetica-Bold'].map((n) => `<< /Type /Font /Subtype /Type1 /BaseFont /${n} /Encoding /WinAnsiEncoding >>`)];
  for (const [i, p] of pages.entries()) {
    const data = deflateSync(Buffer.from(p.join('\n'), 'latin1')).toString('latin1');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
      `<< /Length ${data.length} /Filter /FlateDecode >>\nstream\n${data}\nendstream`);
  }
  let file = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const at = objects.map((o, i) => { const start = file.length; file += `${i + 1} 0 obj\n${o}\nendobj\n`; return start; });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(file, 'latin1');
}
