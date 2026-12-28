// The small PDF writer. A PDF reader is strict about positions in the file, so those are checked here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { tablePdf, wrap, canWrite } from '../src/pdf.js';

const make = (n, text = 'x') => tablePdf({ titles: ['Title (one)', 'Second'], head: ['A', 'B'], widths: [60, 120], rows: Array.from({ length: n }, (_, i) => [`row ${i + 1}`, { text, fill: 'FFFF99' }]), note: 'Note' }).toString('latin1');
const texts = (file) => [...file.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => [...inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1').matchAll(/Td \((.*)\) Tj/g)].map((t) => t[1]));

test('every object is where the file says it is', () => {
  const file = make(200);
  const start = Number(file.match(/startxref\n(\d+)/)[1]);
  assert.equal(file.slice(start, start + 4), 'xref');
  const at = [...file.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
  at.forEach((n, i) => assert.ok(file.startsWith(`${i + 1} 0 obj\n`, n), `object ${i + 1}`));
  assert.equal(file.match(/\/Size (\d+)/)[1], String(at.length + 1));
  for (const m of file.matchAll(/\/Length (\d+) [^\n]*\nstream\n/g)) assert.equal(file.slice(m.index + m[0].length + Number(m[1])).slice(0, 10), '\nendstream');
});
test('long tables go on over more pages, with the heading on each and no row lost', () => {
  const pages = texts(make(200));
  assert.ok(pages.length > 1);
  for (const p of pages) assert.ok(p.includes('A') && p.includes('B'));
  assert.deepEqual(pages.flat().filter((t) => t.startsWith('row ')), Array.from({ length: 200 }, (_, i) => `row ${i + 1}`));
  assert.ok(pages[0].includes('Title \\(one\\)') && !pages[1].includes('Second'));
  assert.ok(pages.at(-1).some((t) => t.endsWith(`Page ${pages.length} of ${pages.length}`)));
});
test('text is broken to fit, and letters the PDF cannot show are known', () => {
  assert.deepEqual(wrap('Independence Day', 56, 8), ['Independence', 'Day']);
  assert.ok(wrap('Pneumonoultramicroscopicsilicovolcanoconiosis', 50, 8).length > 3);
  assert.deepEqual(wrap('a\nb', 50, 8), ['a', 'b']);
  assert.deepEqual([canWrite('CATC – “Trichy”'), canWrite('முகாம்'), canWrite('शिविर')], [true, false, false]);
  assert.match(texts(make(1, 'முகாம் camp'))[0].join(), /\? camp/);
});
