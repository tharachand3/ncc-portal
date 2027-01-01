// The portal opened from its icon, as an installed app. There is no address bar and no Reload, so the app does those things itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { test, expect, box, heading, note, menu } from './portal.js';

/** Makes a page behave as in the installed app. An iPhone also has its share sheet. */
const installed = (page, { iphone = false } = {}) => page.addInitScript((isPhone) => {
  const real = matchMedia.bind(window);
  window.matchMedia = (q) => (q.includes('display-mode: standalone') ? { matches: true, addEventListener() {} } : real(q));
  if (!isPhone) return;
  Object.defineProperty(navigator, 'standalone', { value: true });
  window.shared = [];
  navigator.canShare = () => true;
  navigator.share = async ({ files }) => { window.shared.push(files.map((f) => [f.name, f.type, f.size])); };
}, iphone);
const line = (page) => page.locator('.offline:not([hidden])');
const ready = (page) => page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
/** A portal that can be stopped and started, with the ANO logged in. */
async function onCopy(as, copy, env = {}) {
  await copy.start({ SETUP_KEY: 'a-long-setup-key', ...env });
  const page = await as(null, { baseURL: copy.url });
  await installed(page);
  const res = await page.request.post('/setup', { headers: { origin: copy.url }, form: { key: 'a-long-setup-key', username: 'ano2027', next: 'chosen-by-sir-1', again: 'chosen-by-sir-1' } });
  expect(res.ok()).toBe(true);
  page.allow = [/ERR_CONNECTION_REFUSED|Connection refused/];
  return page;
}

test('nothing private is kept on the phone', async ({ sir }) => {
  await installed(sir);
  await sir.goto('/ano');
  await ready(sir);
  for (const url of ['/ano/cadets', '/ano/schedule', '/ano/register']) await sir.goto(url);
  expect(await sir.evaluate(() => caches.keys())).toEqual([]);
  expect(await sir.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('without internet a link does not take the page away, and a line says why', async ({ sir, shot }) => {
  await installed(sir);
  await sir.setViewportSize({ width: sir.viewportSize().width, height: 640 }); // a smaller phone
  await sir.goto('/ano/schedule');
  await ready(sir);
  await sir.context().setOffline(true);
  await expect(line(sir)).toContainText('No internet.');
  await menu(sir, 'Cadets');
  await expect(sir).toHaveURL(/schedule$/);
  await expect(line(sir), 'not hidden under the open menu').toBeInViewport({ ratio: 1 });
  await shot(sir, 'No internet in the app. The page stays and can be read');
  await sir.context().setOffline(false);
  await expect(line(sir)).toHaveCount(0);
});

test('the portal does not answer: a save keeps the page and all that was typed, and works later', async ({ as, copy, shot }) => {
  const page = await onCopy(as, copy);
  await page.goto('/ano/announcements/new');
  await box(page, 'Title').fill('Dress rehearsal');
  await box(page, 'Message').fill('At six');
  await copy.stop();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(line(page)).toContainText('Not saved. The portal cannot be reached.');
  await expect(box(page, 'Title')).toHaveValue('Dress rehearsal');
  await shot(page, 'The portal did not answer. What was typed is still there');
  await copy.start();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(note(page)).toBeVisible();
  await page.goto('/ano/announcements');
  await expect(page.getByText('Dress rehearsal')).toHaveCount(1);
});

test('the portal restarts while a page opens: the plain page looks again by itself', async ({ as, copy }) => {
  const page = await onCopy(as, copy);
  await page.goto('/ano/schedule');
  await ready(page);
  await page.reload();
  await copy.stop();
  await page.goto('/ano/cadets').catch(() => {});
  await heading(page, 'The portal cannot be reached'); // the phone has internet, so nothing tells the page that the portal is back
  await copy.start();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cadets', { timeout: 12000 });
});

test('coming back after a while shows the page of now, but what was begun is never taken away', async ({ sir }) => {
  await installed(sir);
  await sir.clock.install();
  const hide = (yes) => sir.evaluate((y) => { Object.defineProperty(document, 'hidden', { value: y, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, yes);
  const reloaded = async (minutes) => {
    await sir.evaluate(() => { window.same = true; });
    await hide(true);
    await sir.clock.fastForward(minutes * 60000);
    await hide(false);
    await sir.waitForTimeout(700);
    return sir.evaluate(() => window.same === undefined);
  };
  await sir.goto('/ano/schedule');
  expect(await reloaded(3), 'three minutes is not long').toBe(false);
  expect(await reloaded(12), 'twelve minutes').toBe(true);
  await sir.goto('/ano/announcements/new');
  await box(sir, 'Title').fill('Half');
  expect(await reloaded(60), 'half typed').toBe(false);
  await expect(box(sir, 'Title')).toHaveValue('Half');
  await sir.goto('/ano/schedule/plan');
  await sir.locator('[data-day]').last().click();
  expect(await reloaded(60), 'a day was tapped').toBe(false);
  for (const url of ['/ano/camps/new', '/ano/cadets/new', '/ano/ranks', '/ano/settings', '/ano/cadets/sheet', '/ano/register', '/password', '/ano/previous/add', '/ano/helpers']) {
    await sir.goto(url);
    expect(await reloaded(12), `${url}, with nothing typed`).toBe(true);
  }
});

test('an iPhone gives a file to its share sheet and stays on the page', async ({ sir, portal }) => {
  await installed(sir, { iphone: true });
  await sir.goto('/ano/schedule/calendar');
  await sir.getByRole('link', { name: 'Download PDF' }).click();
  await expect.poll(() => sir.evaluate(() => window.shared.length)).toBe(1);
  const [[[name, type, size]]] = await sir.evaluate(() => window.shared);
  expect(name).toMatch(/\.pdf$/);
  expect(type).toBe('application/pdf');
  expect(size).toBeGreaterThan(1000);
  await expect(sir).toHaveURL(/calendar$/);
  // The sheet opens only shortly after a tap. For a slow file the button is tapped again.
  await sir.evaluate(() => { const ok = navigator.share; let n = 0; navigator.share = async (x) => { if (!n++) throw new DOMException('late', 'NotAllowedError'); return ok(x); }; });
  await sir.getByRole('link', { name: 'Download Excel' }).click();
  await expect(line(sir)).toContainText('The file is ready. Tap the same button once more.');
  await sir.getByRole('link', { name: 'Download Excel' }).click();
  await expect.poll(() => sir.evaluate(() => window.shared.length)).toBe(2);
  portal.db.run('DELETE FROM sessions');
  await sir.getByRole('link', { name: 'Download PDF' }).click();
  await expect(sir).toHaveURL(/login/);
});

test('the page with the steps shows an install button when the phone offers it', async ({ as, shot }) => {
  const page = await as(null);
  await page.goto('/app');
  const offer = page.locator('[data-install]');
  await expect(offer).toBeHidden();
  await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.asked = true; }; dispatchEvent(e); });
  await expect(offer).toBeVisible();
  await shot(page, 'How to put the portal on a phone');
  await offer.getByRole('button').click();
  expect(await page.evaluate(() => window.asked)).toBe(true);
  await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
  await expect(offer).toContainText('Installed.');
});

test('a new version reaches an app that was left open, with the next tap', async ({ as, copy }) => {
  const page = await onCopy(as, copy);
  await page.goto('/ano/schedule');
  await ready(page);
  await expect(page.locator('.brand strong')).toHaveText('NCC Portal');
  // A release: the same records, with a changed page, style and script.
  const root = path.join(import.meta.dirname, '..');
  const next = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-next-'));
  for (const f of ['src', 'public', 'package.json']) fs.cpSync(path.join(root, f), path.join(next, f), { recursive: true });
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(next, 'node_modules'));
  const edit = (f, a, b) => { const file = path.join(next, f); const text = fs.readFileSync(file, 'utf8'); expect(text, f).toContain(a); fs.writeFileSync(file, text.replaceAll(a, b)); };
  edit('src/layout.js', '<strong>NCC Portal</strong>', '<strong>Version two</strong>');
  edit('public/style.css', '--canvas: #f5f5f7', '--canvas: #ff0000');
  await copy.stop();
  const two = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(next, 'src/server.js')], { env: { ...process.env, DATA_DIR: copy.dir, PORT: String(copy.port) }, stdio: 'pipe' });
  try {
    await new Promise((ok) => { two.stdout.on('data', (d) => { if (/localhost/.test(d)) ok(); }); });
    await menu(page, 'Cadets');
    await heading(page, 'Cadets');
    await expect(page.locator('.brand strong')).toHaveText('Version two');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 0, 0)');
  } finally { two.kill('SIGKILL'); fs.rmSync(next, { recursive: true, force: true }); }
});

test('with no contact set, Help still sends a test alert, and it reaches the log of the server', async ({ as, copy, shot }) => {
  const page = await onCopy(as, copy, { SUPPORT_NAME: '', SUPPORT_CONTACT: '' });
  await page.goto('/ano');
  await menu(page, 'Help');
  await expect(page.getByText('Tell the person who looks after the portal.')).toBeVisible();
  await expect(page.getByRole('link', { name: /^(Call|Write an email)$/ })).toHaveCount(0);
  const press = page.getByRole('button', { name: 'Send a test alert' });
  await shot(page, 'Help without a contact: the button for a test alert', { at: press });
  await press.click();
  await expect(note(page)).toContainText('Test alert sent, with the code');
  const line = JSON.parse(copy.log.split('\n').find((x) => x.includes('portal_error')));
  expect(line).toMatchObject({ level: 'error', test: true, kind: 'TestAlert', who: 'ano' });
  await expect(note(page)).toContainText(line.ref);
  await shot(page, 'The test alert was sent, with its code');
});
