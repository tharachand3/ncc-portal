// How much of the portal's browser scripts the tests ran. First: COVERAGE=report/coverage npx playwright test, then: node coverage.js
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(import.meta.dirname, 'report/coverage');
const files = new Map(); // name -> { source, ran: one mark for every letter }
const broken = (source, functions) => functions.some((f) => f.ranges.some((r) => r.endOffset > source.length)); // a copy that a test changed on purpose
for (const f of fs.readdirSync(dir)) {
  for (const { file, functions } of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) {
    const all = files.get(file) || files.set(file, { source: fs.readFileSync(path.join(import.meta.dirname, '../public', file), 'utf8'), ran: null }).get(file);
    const { source } = all;
    all.ran ||= new Uint8Array(source.length);
    if (broken(source, functions)) continue;
    const now = new Uint8Array(source.length);
    // From the outside in: a smaller range says more about its letters than the one around it.
    for (const r of functions.flatMap((x) => x.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset)) now.fill(r.count ? 1 : 0, r.startOffset, r.endOffset);
    now.forEach((x, i) => { if (x) all.ran[i] = 1; });
  }
}
const out = {};
for (const [file, { source, ran }] of [...files].sort()) {
  let at = 0; let lines = 0; let covered = 0; const missed = [];
  source.split('\n').forEach((line, n) => {
    const code = line.trim() && !/^\s*(\/\/|\/?\*)/.test(line) && !/^[\s})\];,]*$/.test(line);
    if (code) { lines++; if (ran.subarray(at, at + line.length).some(Boolean)) covered++; else missed.push(n + 1); }
    at += line.length + 1;
  });
  out[file] = { percent: Math.round((covered / lines) * 1000) / 10, lines, missed };
  console.log(`${file.padEnd(18)} ${String(out[file].percent).padStart(5)} % of ${lines} lines${missed.length ? `, not run: ${missed.join(', ')}` : ''}`);
}
fs.writeFileSync(path.join(import.meta.dirname, 'report/coverage.json'), JSON.stringify(out));
