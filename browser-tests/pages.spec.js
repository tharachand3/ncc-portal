// Every page, filled with the most awkward names, at four screen widths: nothing may be wider than the screen, unreadable, or nameless
// for people who listen to the page. Runs once, as it sets the sizes itself.
import { AxeBuilder } from '@axe-core/playwright';
import { test, expect, fits } from './portal.js';

const ODD = ['W'.repeat(80), 'வெங்கடேஸ்வரன் சுப்பிரமணியம் மு. க.', 'عبد الرحمن بن محمد', '<script>alert(1)</script>', '🎖️🎖️ Naïve O’Brien-Smith'];
const LINK = `https://example.org/${'a-very-long-address-'.repeat(6)}`;

/** A unit whose every text is as long or as odd as the boxes allow. */
function awkward(portal) {
  const { db, day, now, join } = portal;
  const list = [];
  for (const batch of [join - 4, join - 2, join - 1, join]) ODD.forEach((name, i) => list.push(portal.cadet({ name: `${name}${batch}`.slice(0, 100), division: i % 2 ? 'SW' : 'SD', batch, reg_no: `TN${batch}${i % 2 ? 'SW' : 'SD'}IA${700 + i}`, temp_id: `NCC${batch}-${700 + i}` })));
  db.run("UPDATE cadets SET active = 0, left_why = 'completed', left_on = ?, certificate = 'C certificate, grade A' WHERE batch = ?", day(-200), join - 4);
  const [c] = list.filter((x) => x.batch === join);
  db.run('UPDATE cadets SET course = ?, section = ?, email = ?, address = ?, notes = ?, phone = ? WHERE id = ?', 'C'.repeat(60), 'S'.repeat(40), `${'e'.repeat(60)}@example.org`, LINK, LINK, '9'.repeat(20), c.id);
  const add = (date, over) => portal.addParade(date, over);
  const held = [add(day(-3)), add(day(-2), { kind: 'event', title: 'T'.repeat(100) }), add(now)];
  add(day(4), { kind: 'event', title: LINK.slice(0, 100) });
  for (const id of held.slice(0, 2)) { for (const x of list.filter((y) => y.batch !== join - 4)) db.run('INSERT INTO attendance VALUES (?,?,?)', id, x.id, 'P'); db.run('UPDATE activities SET marked_at = ? WHERE id = ?', now, id); }
  const camp = (start, end, reply) => Number(db.run('INSERT INTO camps (type_id, name, place, start, end, reply_by, details) VALUES (1,?,?,?,?,?,?)', 'N'.repeat(100), 'P'.repeat(100), day(start), day(end), day(reply), `${LINK}\n\n${'word '.repeat(80)}`).lastInsertRowid);
  const [open, over] = [camp(10, 19, 5), camp(-20, -11, -25)];
  db.run("INSERT INTO camp_replies (camp_id, cadet_id, pin, answer, reason) VALUES (?,?,'should','no',?)", open, c.id, 'R'.repeat(200));
  db.run("INSERT INTO camp_records (cadet_id, type_id, name, place, start, end) VALUES (?,1,?,?,?,?)", c.id, 'N'.repeat(100), 'P'.repeat(100), day(-20), day(-11));
  db.run('INSERT INTO achievements (cadet_id, title, year) VALUES (?,?,2026)', c.id, 'A'.repeat(100));
  db.run('INSERT INTO cadet_extras (cadet_id, label, value) VALUES (?,?,?)', c.id, 'L'.repeat(40), LINK);
  db.run('INSERT INTO announcements (title, body, pinned, created_at) VALUES (?,?,1,?)', 'T'.repeat(100), LINK, now);
  db.run('INSERT INTO helpers VALUES (?,?,?)', c.id, 'attendance,schedule,names', now);
  return { c, held, open, over };
}
const ANO = ({ c, held, open, over }, { join }) => ['/ano', '/ano/schedule', '/ano/schedule/calendar', '/ano/schedule/plan', '/ano/schedule/new', '/ano/schedule/new?kind=event', `/ano/schedule/${held[1]}/edit`, `/ano/schedule/${held[2]}/attendance`,
  '/ano/cadets', '/ano/cadets/new', '/ano/cadets/sheet', '/ano/cadets/import', `/ano/cadets/${c.id}`, `/ano/cadets/${c.id}/edit`, '/ano/previous', `/ano/previous?batch=${join - 4}`, '/ano/previous/add', `/ano/previous/complete?batch=${join - 2}`, `/ano/previous/certificates?batch=${join - 4}`,
  '/ano/camps', '/ano/camps/new', `/ano/camps/${open}`, `/ano/camps/${open}/edit`, `/ano/camps/${over}/complete`, '/ano/announcements', '/ano/announcements/new', '/ano/register?batch=all', '/ano/register/ahead', '/ano/ranks', '/ano/helpers', '/ano/settings', '/ano/username', '/ano/backups', '/ano/handover', '/help', '/app', '/password', '/ano/nothing-here'];
const OWN = ['/me', '/me/schedule', '/me/schedule/calendar', '/me/attendance', '/me/camps', '/me/profile', '/ano/schedule', '/ano/cadets/sheet', '/help'];

/** Runs in the page: values that slipped into it where a word or nothing was meant, such as "undefined" or a lone 0 inside a tag. */
function strays() {
  const value = /^(\d+|null|undefined|nan|true|false|\[object.*)$/i;
  const inTags = [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((a) => value.test(a.name)).map((a) => `${e.tagName} has a stray ${a.name}`));
  return [...inTags, ...(document.body.innerText.match(/\b(undefined|NaN|null)\b|\[object \w+\]/g) ?? [])];
}
/** Opens every page of a list at one width and collects what is wrong with each. */
async function walk(page, urls, width, listen) {
  const wrong = [];
  for (const url of urls) {
    const res = await page.goto(url);
    if (res.status() >= 500 || (res.status() === 404 && !url.includes('nothing'))) wrong.push(`${url}: ${res.status()}`);
    await fits(page).catch((e) => wrong.push(`${url} at ${width}: ${e.message.split('\n').slice(0, 12).join(' ')}`));
    wrong.push(...(await page.evaluate(strays)).map((x) => `${url}: ${x}`));
    if (!listen) continue;
    // A day in the calendar shows "4-6" and is read out in full. That is meant.
    const { violations } = await new AxeBuilder({ page }).disableRules(['label-content-name-mismatch']).analyze();
    for (const v of violations) wrong.push(`${url} at ${width}: ${v.id}, ${v.nodes.length}x, ${v.nodes[0].target} (${v.help})`);
  }
  return wrong;
}
for (const [width, listen] of [[320, false], [390, true], [768, false], [1280, true]]) {
  test(`every page fits a screen ${width} wide${listen ? ', can be read, and has a name for everything' : ''}`, async ({ as, portal, unit }) => {
    test.setTimeout(120000);
    const made = awkward(portal);
    const look = { viewport: { width, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' };
    const [sir, own, none] = [await as('sir', look), await as(made.c, look), await as(null, look)];
    const found = await Promise.all([walk(sir, ANO(made, portal), width, listen), walk(own, OWN, width, listen), walk(none, ['/login', '/app', '/help'], width, listen)]);
    expect(found.flat()).toEqual([]);
    expect(unit.cadets).toHaveLength(12);
  });
}

test('search engines are told to keep every public address out', async ({ as }) => {
  const page = await as(null);
  for (const url of ['/', '/login', '/app', '/help', '/setup', '/nothing-here', '/robots.txt', '/health', '/manifest.webmanifest', '/static/app.js', '/static/icon.svg', '/ano', '/me']) {
    const res = await page.request.get(url, { maxRedirects: 0 });
    expect(res.headers()['x-robots-tag'], url).toBe('noindex, nofollow');
  }
});
