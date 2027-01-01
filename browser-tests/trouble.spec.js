// When something goes wrong: no internet, an ended login, a double press, a page left open, a fault in the portal itself.
import { test, expect, box, heading, note, menu, sure } from './portal.js';

const write = async (page, title, text = 'At six\nin the ground') => { await box(page, 'Title').fill(title); await box(page, 'Message').fill(text); };

test('the login ends while sir is typing: he logs in on the same page, and nothing is lost', async ({ sir, portal, shot }) => {
  await sir.goto('/ano/announcements/new');
  await write(sir, 'Dress rehearsal', 'One\nTwo "quoted" <b>தமிழ்</b>');
  portal.db.run('DELETE FROM sessions');
  await sir.getByRole('button', { name: 'Publish' }).click();
  await expect(sir.getByText('Your login has ended')).toBeVisible();
  await shot(sir, 'The login ended after the text was typed. It is kept');
  await box(sir, 'Username').fill('sir');
  await box(sir, 'Password', true).fill('a-wrong-password');
  await sir.getByRole('button', { name: 'Log in' }).click();
  await expect(sir.getByRole('alert')).toContainText('do not match');
  await box(sir, 'Password', true).fill(portal.PW);
  await sir.getByRole('button', { name: 'Log in' }).click();
  await shot(sir, 'Logged in again. One press saves what was typed before');
  await sir.getByRole('button', { name: 'Save it now' }).click();
  await expect(note(sir)).toBeVisible();
  expect(portal.db.get('SELECT title, body FROM announcements')).toMatchObject({ title: 'Dress rehearsal', body: 'One\nTwo "quoted" <b>தமிழ்</b>' });
});

test('without internet a plain page says so, and the portal comes back by itself', async ({ sir, shot }) => {
  await sir.goto('/ano');
  await sir.evaluate(() => navigator.serviceWorker.ready);
  await sir.reload();
  await sir.context().setOffline(true);
  await sir.goto('/ano/cadets').catch(() => {});
  await heading(sir, 'The portal cannot be reached');
  await shot(sir, 'No internet. The page says what to check, in place of a blank screen');
  await sir.context().setOffline(false);
  await heading(sir, 'Cadets'); // no tap needed
});

test('the internet goes while saving in a browser: the browser sends it once more, and it is saved once', async ({ sir, portal, browserName }) => {
  await sir.goto('/ano/announcements/new');
  await write(sir, 'On the ground');
  await sir.context().setOffline(true);
  await sir.getByRole('button', { name: 'Publish' }).click({ noWaitAfter: true });
  await sir.waitForTimeout(500);
  expect(portal.db.all('SELECT * FROM announcements')).toHaveLength(0);
  await sir.context().setOffline(false);
  if (browserName === 'webkit') { // Safari does not send it again by itself
    await sir.goto('/ano/announcements/new');
    await write(sir, 'On the ground');
    await sir.getByRole('button', { name: 'Publish' }).click();
  } else await sir.reload(); // a phone asks first, then sends what was typed
  await expect(note(sir)).toBeVisible();
  expect(portal.db.all('SELECT * FROM announcements')).toHaveLength(1);
});

test('a button pressed twice on a slow network saves once', async ({ as, portal }) => {
  const sir = await as('sir', { serviceWorkers: 'block' });
  await sir.route('**/ano/announcements/new', async (r) => { if (r.request().method() === 'POST') await new Promise((ok) => { setTimeout(ok, 1200); }); await r.continue().catch(() => {}); });
  await sir.goto('/ano/announcements/new');
  await write(sir, 'Only once');
  const button = sir.getByRole('button', { name: 'Publish' });
  await button.click({ noWaitAfter: true });
  await sir.waitForTimeout(300);
  await button.click({ noWaitAfter: true, timeout: 800 }).catch(() => {});
  await expect(note(sir)).toBeVisible();
  expect(portal.db.all('SELECT * FROM announcements')).toHaveLength(1);
});

test('a page that breaks shows a code and whom to tell, and the log says where, without a name', { annotation: { type: 'breaks' } }, async ({ sir, portal, shot }) => {
  sir.allow = [/500/];
  portal.db.run('ALTER TABLE announcements RENAME TO announcements_gone');
  try {
    await sir.goto('/ano/announcements');
    await heading(sir, 'Something went wrong');
    const [line] = portal.faults;
    await expect(sir.locator('main')).toContainText(line.ref);
    await expect(sir.locator('main')).toContainText('Test Helper');
    await shot(sir, 'The portal itself is broken here, on purpose. The page gives a code, and the person to tell');
    expect(line).toMatchObject({ level: 'error', event: 'portal_error', side: 'server', page: 'GET /ano/announcements', status: 500, who: 'ano' });
    expect(JSON.stringify(line)).not.toMatch(/Arun|Abinaya|TN20|"sir"/);
    test.info().annotations.push({ type: 'log line', description: line.message });
  } finally { portal.db.run('ALTER TABLE announcements_gone RENAME TO announcements'); }
});

test('a script that breaks in the browser is reported too, and the page says so', { annotation: { type: 'breaks' } }, async ({ as, portal, shot }) => {
  const sir = await as('sir', { serviceWorkers: 'block' });
  sir.allow = [/TypeError/];
  await sir.route('**/static/app.js*', async (r) => { const real = await r.fetch(); await r.fulfill({ response: real, body: `${await real.text()}\nnull.broken;` }); });
  await sir.goto('/ano/cadets');
  const banner = sir.locator('[data-broken]');
  await expect(banner).toContainText('Something on this page did not work.');
  const [line] = portal.faults;
  expect(line).toMatchObject({ level: 'error', side: 'browser', kind: 'TypeError', who: 'ano' });
  await expect(banner).toContainText(line.ref);
  await shot(sir, 'One of the portal’s scripts is broken here, on purpose');
  await banner.getByRole('link', { name: 'Help' }).click();
  await heading(sir, 'Help');
  await expect(sir.locator('main')).toContainText(line.ref);
  await shot(sir, 'The Help page repeats the code, with a phone number and an email to tap');
});

test('sir sends a test alert from the Help page', { annotation: { type: 'breaks' } }, async ({ sir, portal, shot }) => {
  await sir.goto('/ano');
  await menu(sir, 'Help');
  await sir.getByRole('button', { name: 'Send a test alert' }).click();
  await expect(note(sir)).toContainText('Test alert sent, with the code');
  await shot(sir, 'A test alert was sent');
  expect(portal.faults).toHaveLength(1);
  expect(portal.faults[0]).toMatchObject({ test: true, kind: 'TestAlert' });
});

test('after logging out, Back does not show a page with names', async ({ sir, shot }) => {
  await sir.goto('/ano/cadets');
  await expect(sir.getByText('Arun Prakash')).toBeVisible();
  const button = sir.locator('.menu-btn');
  if (await button.isVisible()) await button.click();
  await sir.getByRole('button', { name: 'Log out' }).click();
  await expect(sir).toHaveURL(/login/);
  await shot(sir, 'The login page after logging out');
  await sir.goBack();
  await expect(sir.getByText('Arun Prakash')).toHaveCount(0);
  await expect(sir).toHaveURL(/login/);
});

test('eight wrong passwords close the login for a while, for that name only', async ({ as, portal, unit, shot }) => {
  const c = unit.cadets[4];
  const page = await as(null);
  const attempt = async (who, password) => { await page.goto('/login'); await box(page, 'Username').fill(who); await box(page, 'Password', true).fill(password); await page.getByRole('button', { name: 'Log in' }).click(); };
  let tries = 0;
  do { await attempt(c.reg_no, 'guess-number-one'); tries++; } while (tries < 12 && !(await page.getByText('Too many wrong tries').count()));
  expect(tries).toBeLessThan(12);
  await attempt(c.reg_no, portal.PW);
  await expect(page.getByText('Too many wrong tries')).toBeVisible();
  await shot(page, 'After too many guesses even the right password has to wait');
  await attempt(unit.cadets[5].reg_no, portal.PW);
  await heading(page, unit.cadets[5].name);
});

test('a parade was deleted on another phone while its page was open', async ({ sir, as, portal, unit, shot }) => {
  const other = await as('sir');
  const id = unit.parades[3];
  await sir.goto(`/ano/schedule/${id}/edit`);
  await other.goto(`/ano/schedule/${id}/edit`);
  other.on('dialog', (d) => d.accept());
  await other.getByRole('button', { name: 'Delete' }).click();
  await expect(note(other)).toBeVisible();
  await box(sir, 'Place').fill('Somewhere else');
  await sir.getByRole('button', { name: 'Save changes' }).click();
  await expect(sir.getByText('That parade or event was not found. It may have been deleted.')).toBeVisible();
  await shot(sir, 'It says why it cannot be saved');
  expect(portal.db.get('SELECT 1 FROM activities WHERE id = ?', id)).toBeUndefined();
});

test('two phones change the same cadet: both changes are kept', async ({ sir, as, portal, unit }) => {
  const other = await as('sir');
  const c = unit.cadets[0];
  for (const p of [sir, other]) await p.goto(`/ano/cadets/${c.id}/edit`);
  await box(sir, 'Blood group').fill('O+');
  await box(other, 'Department').fill('Civil');
  for (const p of [sir, other]) { await p.getByRole('button', { name: 'Save' }).first().click(); await expect(note(p)).toBeVisible(); }
  expect(portal.db.get('SELECT blood_group, course FROM cadets WHERE id = ?', c.id)).toMatchObject({ blood_group: 'O+', course: 'Civil' });
});

test('everything important also works with JavaScript switched off', async ({ as, portal, unit, shot }) => {
  const sir = await as('sir', { javaScriptEnabled: false });
  await sir.goto(`/ano/schedule/${unit.parades[2]}/attendance`);
  await sir.getByRole('radiogroup', { name: 'Arun Prakash' }).getByRole('radio', { name: 'Absent' }).check();
  await sir.getByRole('button', { name: 'Save attendance' }).click();
  await expect(note(sir)).toContainText('SD: 5 of 6 present');
  await sir.goto('/ano/announcements/new');
  await write(sir, 'Without scripts');
  await sir.getByRole('button', { name: 'Publish' }).click();
  await expect(note(sir)).toBeVisible();
  await sir.goto('/ano/schedule/new?kind=parade');
  await sir.locator('input[name=from]').fill(portal.day(4));
  await sir.getByRole('button', { name: 'Choose times' }).click();
  await sir.getByRole('button', { name: 'Add to schedule' }).click();
  await expect(note(sir)).toContainText('Parade added');
  await shot(sir, 'The schedule in a browser without JavaScript');
  await sir.goto('/ano/announcements');
  await sir.getByRole('button', { name: 'Delete' }).first().click();
  await heading(sir, 'Are you sure?');
  await expect(sir.getByRole('button', { name: 'Yes, go ahead' }), 'not below an open menu').toBeInViewport();
  expect(portal.db.all('SELECT * FROM announcements')).toHaveLength(1);
  await shot(sir, 'Without scripts, a page asks before something is deleted');
  await sir.getByRole('button', { name: 'Yes, go ahead' }).click();
  await expect(note(sir)).toBeVisible();
  expect(portal.db.all('SELECT * FROM announcements')).toHaveLength(0);
});

test('on a weak network one script does not arrive: the menu, the questions and the dates still work', async ({ as, portal, unit, shot }) => {
  const sir = await as('sir', { serviceWorkers: 'block' });
  await sir.route('**/static/typed-dates.js*', (r) => r.abort());
  await sir.goto('/ano/camps/new');
  await expect(sir.locator('input[name=start]')).toBeVisible(); // the calendar of the browser, in place of the box to type in
  await expect(sir.locator('.datebox')).toHaveCount(0);
  await menu(sir, 'Announcements');
  await heading(sir, 'Announcements');
  await sir.goto(`/ano/schedule/${unit.parades[3]}/edit`);
  const asked = await sure(sir, () => sir.getByRole('button', { name: 'Delete' }).click());
  expect(asked, 'deleting asks first').toMatch(/Delete/);
  await expect(note(sir)).toBeVisible();
  await sir.goto('/ano/schedule/plan');
  await expect(sir.locator('[data-typedhelp]')).toHaveText('This page did not arrive completely. Open it again to plan parades.');
  await shot(sir, 'The planner says that a part of it is missing');
});

test('the script of a page comes late, while someone types the password: no letter is lost', async ({ as }) => {
  const page = await as(null, { serviceWorkers: 'block' });
  let arrive;
  const late = new Promise((ok) => { arrive = ok; });
  await page.route('**/static/app.js*', async (r) => { await late; await r.continue(); });
  await page.goto('/login', { waitUntil: 'commit' });
  const password = page.locator('input[name=password]');
  await password.click();
  await page.keyboard.type('half-');
  arrive();
  await expect(page.getByRole('button', { name: 'Show password' })).toBeVisible();
  await page.keyboard.type('typed');
  await expect(password).toBeFocused();
  await expect(password).toHaveValue('half-typed');
});

test('the whole menu can be reached on a small phone and on one held sideways', async ({ as, shot }) => {
  for (const viewport of [{ width: 320, height: 480 }, { width: 740, height: 360 }]) {
    const sir = await as('sir', { viewport });
    await sir.goto('/ano');
    await sir.locator('.menu-btn').click();
    const last = sir.getByRole('button', { name: 'Log out' });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await sir.evaluate(() => scrollY), 'the menu moves, not the page under it').toBe(0);
    await shot(sir, `The end of the menu on a screen of ${viewport.width} by ${viewport.height}`);
  }
});
