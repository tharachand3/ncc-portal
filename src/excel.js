import ExcelJS from 'exceljs';
import { Oops } from './layout.js';

export async function sendBook(res, book, name) {
  res.attachment(name).type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(Buffer.from(await book.xlsx.writeBuffer()));
}

const text = (v) => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') return text(v.richText ? v.richText.map((t) => t.text).join('') : v.text ?? v.result);
  return String(v).trim();
};
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** 05/08/2006 and 5-8-2006 are read as day, month, year. */
const isoDate = (s) => {
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s;
};

/** Read the first sheet. columns is [[key, heading], ...]; order in the file does not matter.
 * A column can have other headings too: [key, heading, [others]]. Columns nobody asked for come back in `extras`. */
export async function readRows(buffer, columns) {
  const book = new ExcelJS.Workbook();
  try { await book.xlsx.load(buffer); } catch { throw new Oops('That file could not be read. Save it again as .xlsx and retry.'); }
  const ws = book.worksheets[0];
  if (!ws) throw new Oops('That Excel file has no sheets.');
  const at = {};
  const more = [];
  ws.getRow(1).eachCell((cell, n) => {
    const col = columns.find(([, h, others = []]) => [h, ...others].some((x) => norm(x) === norm(text(cell.value))));
    const heading = text(cell.value).slice(0, 60);
    if (col && !at[col[0]]) at[col[0]] = n;
    else if (heading && !/^(s|sl|serial)?(no|number)?$/.test(norm(heading)) && more.length < 30) more.push([heading, n]);
  });
  if (!at.name) throw new Oops('The heading "Cadet Name" must be in the first row.');
  const out = [];
  ws.eachRow((r, row) => {
    if (row === 1 || out.length > 500) return;
    const data = Object.fromEntries(Object.entries(at).map(([k, n]) => [k, text(r.getCell(n).value)]));
    if (!Object.values(data).some(Boolean)) return;
    if (data.dob) data.dob = isoDate(data.dob);
    const extras = more.map(([h, n]) => [h, text(r.getCell(n).value).slice(0, 300)]).filter(([, v]) => v);
    out.push({ row, data, extras });
  });
  return out;
}
