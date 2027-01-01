// Notes which parts of the portal's own browser scripts the tests run, to measure how much of them is tested.
// The test browser forgets this when the next page opens, so it is asked ten times a second, and once more at the end.
// Used only when COVERAGE is set, and only in Chromium, as no other browser can tell.
import fs from 'node:fs';
import path from 'node:path';

export async function watch(page, dir, name) {
  const cdp = await page.context().newCDPSession(page);
  const notes = [];
  const note = async () => {
    const { result } = await cdp.send('Profiler.takePreciseCoverage').catch(() => ({ result: [] }));
    for (const x of result) {
      const file = x.url.match(/\/static\/([\w-]+\.js)/)?.[1];
      if (file && x.functions.some((f) => f.ranges[0].count)) notes.push({ file, functions: x.functions.map((f) => ({ ranges: f.ranges })) });
    }
  };
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const timer = setInterval(note, 100);
  return async () => {
    clearInterval(timer);
    if (!page.isClosed()) await note();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(notes));
  };
}
