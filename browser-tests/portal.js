// What every browser test starts from: its own portal on a throwaway folder, a small made-up unit, and a page that is watched.
import { test as plain, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watch } from './seen.js';

export { expect };
export const CONTACT = { SUPPORT_NAME: 'Test Helper', SUPPORT_CONTACT: '+91 90000 00000, help@example.org' };
/** Every name in these tests is made up. */
export const PEOPLE = {
  SD: ['Arun Prakash', 'Bharath Selvan', 'Dinesh Raja', 'Ezhil Vendan', 'Gokul Nathan', 'Hari Haran'],
  SW: ['Abinaya Sri', 'Bhavani Devi', 'Charu Latha', 'Deepa Lakshmi', 'Elakkiya Mani', 'Gayathri Ram'],
};

/** The portal itself runs inside the test, so a test can look into its records. */
async function startPortal() {
  Object.assign(process.env, CONTACT);
  const portal = await import('../test/helper.js');
  const { db, dates, rules } = portal;
  const faults = [];
  const say = console.error;
  console.error = (x) => { if (String(x).includes('portal_error')) faults.push(JSON.parse(x)); else say(x); };
  const tables = db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT IN ('settings', 'meta', 'camp_types', 'users')").map((t) => t.name);
  const join = rules.joiningBatch();

  /** Empty the records and put in the same small unit again: three batches, four weeks of parades behind and ahead. */
  function fresh({ empty = false } = {}) {
    db.tx(() => {
      db.run('DELETE FROM sessions');
      db.run("DELETE FROM users WHERE role = 'cadet' OR username <> 'sir'");
      for (const t of [...tables].reverse()) db.run(`DELETE FROM ${t}`);
      db.run('DELETE FROM point_kinds');
      db.run('DELETE FROM camp_types WHERE id > 4');
      db.run('INSERT OR REPLACE INTO meta VALUES (?,?)', 'downloaded_on', dates.today());
      for (const [k, v] of Object.entries({ parade_points: 1, event_points: 1, year_start_month: 6, min_attendance: 75, classes_per_semester: 20 })) db.run('UPDATE settings SET value = ? WHERE key = ?', String(v), k);
    });
    faults.length = 0;
    const unit = { cadets: [], parades: [] };
    if (empty) return unit;
    for (const [b, batch] of [join - 2, join - 1, join].entries()) {
      for (const division of ['SD', 'SW']) {
        PEOPLE[division].slice(b * 2, b * 2 + 2).forEach((name, i) => unit.cadets.push(portal.cadet({ name, division, batch, reg_no: `TN${batch}${division}IA${String(100 + b * 10 + i)}`, temp_id: `NCC${batch}-${division === 'SD' ? 10 + i : 20 + i}` })));
      }
    }
    const now = dates.today();
    for (const n of [-14, -7, 0, 7]) unit.parades.push(addParade(dates.addDays(now, n)));
    for (const id of unit.parades.slice(0, 2)) {
      unit.cadets.forEach((c, i) => db.run('INSERT INTO attendance VALUES (?,?,?)', id, c.id, i % 4 === 3 ? 'A' : 'P'));
      db.run('UPDATE activities SET marked_at = ? WHERE id = ?', now, id);
    }
    return unit;
  }
  const addParade = (date, over = {}) => Number(db.run('INSERT INTO activities (kind, title, date, start, end, units, venue) VALUES (?,?,?,?,?,?,?)', over.kind || 'parade', over.title || 'Parade', date, over.start || '16:00', '18:00', over.units || 1, 'Main ground').lastInsertRowid);
  return { ...portal, now: dates.today(), day: (n) => dates.addDays(dates.today(), n), join, fresh, addParade, faults };
}

/** Things a browser says that are not a fault of the portal. */
const HARMLESS = [/Transition was (skipped|aborted)/, /AbortError: Skipping view transition/, /WebKit encountered an internal error/, /Failed to load resource: the server responded with a status of (4\d\d|503)/, /net::ERR_INTERNET_DISCONNECTED/, /ERR_FAILED/];

export const test = plain.extend({
  portal: [async ({}, use) => { const p = await startPortal(); await use(p); p.stop(); }, { scope: 'worker' }],
  baseURL: async ({ portal }, use) => use(portal.base),
  /** The made-up unit, new for every test. */
  unit: async ({ portal }, use) => use(portal.fresh()),
  /** Opens a page for someone: 'sir', a cadet, or nobody. Each has a browser of their own, as on different phones. */
  as: async ({ portal, browser, unit, contextOptions, isMobile, viewport }, use, info) => {
    const open = [];
    const as = async (who, options = {}) => {
      const context = await browser.newContext({ ...contextOptions, ...info.project.use, baseURL: portal.base, acceptDownloads: true, ...options });
      if (who) {
        const [name, value] = (await portal.visitor(who.reg_no || who.temp_id || who)).cookie().split('=');
        await context.addCookies([{ name, value, url: portal.base }]);
      }
      const page = await context.newPage();
      page.problems = [];
      page.pictures = 0;
      const { screenshot } = page;
      page.screenshot = (o) => { page.pictures++; return screenshot.call(page, o); };
      page.on('pageerror', (e) => page.problems.push(`${e.name}: ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text()); });
      if (process.env.COVERAGE && info.project.name !== 'iphone' && options.javaScriptEnabled !== false) page.seen = await watch(page, process.env.COVERAGE, `${info.testId}-${info.project.name}-${open.length}`);
      open.push(page);
      return page;
    };
    await use(as);
    for (const page of open) {
      await page.seen?.();
      // In Safari's engine Playwright puts a style into the page for a moment for every picture. The portal refuses it, as it should.
      page.problems = page.problems.filter((x) => !(info.project.name === 'iphone' && /^Refused to apply a stylesheet/.test(x) && page.pictures-- > 0));
      const problems = page.problems.filter((x) => !HARMLESS.some((h) => h.test(x)) && !(page.allow || []).some((a) => a.test(x)));
      expect.soft(problems, 'the browser reported no fault').toEqual([]);
      await page.context().close();
    }
    if (!info.annotations.some((a) => a.type === 'breaks')) expect.soft(portal.faults, 'the portal logged no fault').toEqual([]);
  },
  /** A real copy of the portal, started the way the host starts it. It can be stopped and started again on the same records. */
  copy: async ({}, use) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-copy-'));
    const c = { dir, port: 0, log: '', process: null };
    c.start = (env = {}) => new Promise((ok, no) => {
      const from = c.log.length;
      c.process = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(import.meta.dirname, '../src/server.js')], { env: { ...process.env, DEMO: '', DATA_DIR: dir, PORT: String(c.port), ...env } });
      const see = (b) => { c.log += b; const m = c.log.slice(from).match(/localhost:(\d+)/); if (m) { c.port = Number(m[1]); c.url = `http://localhost:${c.port}`; ok(c); } };
      c.process.stdout.on('data', see);
      c.process.stderr.on('data', see);
      c.process.on('exit', (code) => { c.ended = code ?? 'killed'; no(new Error(`The portal stopped: ${c.log}`)); });
      c.ended = null;
    });
    c.stop = () => new Promise((ok) => { if (c.ended !== null) return ok(); c.process.on('exit', ok); c.process.kill('SIGKILL'); });
    await use(c);
    if (c.process) await c.stop();
  },
  sir: async ({ as }, use) => use(await as('sir')),
  /** A picture for the report, with a line that says what it shows. Nothing on it may be wider than the screen. */
  shot: async ({}, use, info) => {
    let n = 0;
    await use(async (page, caption, { full = false, at } = {}) => {
      if (at) await at.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(350); // pages rise in briefly
      await fits(page);
      const file = info.outputPath(`${String(++n).padStart(2, '0')}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 72, fullPage: full, scale: 'css' });
      await info.attach(caption, { path: file, contentType: 'image/jpeg' });
    });
  },
});
/** The page itself must never move sideways on a phone. */
export async function fits(page) {
  const wide = await page.evaluate(() => {
    const room = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= room + 1) return null;
    return [...document.querySelectorAll('main *, header *')].filter((e) => e.getBoundingClientRect().right > room + 1 && !e.closest('.scroll')).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${e.className}: ${e.textContent.trim().slice(0, 60)}`);
  });
  expect(wide, `nothing is wider than the screen on ${page.url()}`).toBeNull();
}
/** Opens the menu first where it is folded away, then follows a link in it. */
export async function menu(page, name) {
  await page.waitForLoadState(); // the button is there once the script has run
  const button = page.locator('.menu-btn');
  if (await button.isVisible() && await button.getAttribute('aria-expanded') !== 'true') await button.click();
  await page.locator('#nav').getByRole('link', { name, exact: true }).click();
}
/** Presses something that asks "are you sure", and says yes. Returns the question. */
export async function sure(page, press) {
  const asked = [];
  const yes = (d) => { asked.push(d.message()); return d.accept(); };
  page.on('dialog', yes);
  await press();
  page.off('dialog', yes);
  return asked.join();
}
/** A box to type in, by the words above it. For a date that is the portal's own box, not the one of the browser that stands there until the script has run. */
export const box = (page, name, exact = false) => page.getByRole('textbox', { name, exact }).and(page.locator(':not([type=date])'));
export const heading = (page, name) => expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
export const note = (page) => page.locator('.note');
