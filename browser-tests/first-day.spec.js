// The first day on a new, empty portal: from the setup key to the first cadet who logs in, on a copy started as the host starts it.
import { test, expect, box, heading, note, menu, sure } from './portal.js';

const KEY = 'a-long-setup-key';
const PASSWORD = 'chosen-by-sir-1';

test('sir sets up his login, adds names, plans parades, takes attendance and gives the first login', async ({ as, copy, shot, portal }) => {
  test.setTimeout(90000);
  await copy.start({ SETUP_KEY: KEY });
  const page = await as(null, { baseURL: copy.url });
  await page.goto('/login');
  await expect(page.getByText('This portal is new')).toBeVisible();
  await shot(page, 'A new portal says that nobody has a login yet');

  await page.getByRole('link', { name: 'Set up the ANO’s login' }).click();
  await box(page, 'Setup key').fill('a-wrong-key-123');
  await box(page, 'Username').fill('ano2027');
  await box(page, 'New password', true).fill(PASSWORD);
  await box(page, 'New password again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Make the login' }).click();
  await expect(page.getByRole('alert')).toHaveText('The setup key is not right.');
  await shot(page, 'A wrong setup key is refused');
  await box(page, 'Setup key').fill(KEY);
  await box(page, 'New password', true).fill(PASSWORD);
  await box(page, 'New password again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Make the login' }).click();
  await expect(note(page)).toContainText('Welcome. Your username is ano2027.');
  await expect(page.getByRole('heading', { name: 'Start here' })).toBeVisible();
  await shot(page, 'The first Home page shows three steps to begin with');

  await page.getByRole('link', { name: 'Add the names' }).click();
  for (const name of ['Arun Prakash', 'Bharath Selvan']) { await page.keyboard.press('Tab'); await page.locator(`[name=name_SD${name[0] === 'A' ? 0 : 1}]`).fill(name); }
  await page.locator('[name=name_SW0]').fill('Abinaya Sri');
  await page.getByRole('button', { name: 'Save names' }).click();
  await expect(note(page)).toContainText('3 added');
  await shot(page, 'Three names are saved without regimental numbers');

  const [, m, d] = portal.now.split('-').map(Number);
  await page.goto('/ano/schedule/plan');
  await page.locator('#typed').fill(`${d}/${m} 2-6`);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-plancount]')).toContainText('1 new day adds 2 parades');
  await page.getByRole('button', { name: 'Save parades' }).click();
  await expect(note(page)).toHaveText('1 parade added.');
  await menu(page, 'Home');
  await page.getByRole('link', { name: 'Take attendance' }).first().click();
  await page.getByRole('radiogroup', { name: 'Bharath Selvan' }).getByRole('radio', { name: 'Absent' }).check();
  await page.getByRole('button', { name: 'Save attendance' }).click();
  await expect(note(page)).toContainText('SD: 1 of 2 present, SW: 1 of 1 present');
  await expect(page.locator('.came')).toHaveText('2 of 3 came');
  await shot(page, 'The first attendance is saved and Home shows who came');

  await menu(page, 'Cadets');
  const question = await sure(page, () => page.getByRole('button', { name: 'Make their logins' }).click());
  expect(question).toContain('Make logins for 3 cadets?');
  await heading(page, '3 new logins');
  const row = page.getByRole('row').filter({ hasText: 'Abinaya Sri' });
  const first = { username: (await row.locator('td').nth(1).innerText()).replace(/Username\s*/, '').trim(), password: await row.locator('code').innerText() };
  await shot(page, 'The page to print with the first logins. These passwords are made up and ended with the test');
  await page.reload();
  await heading(page, '3 new logins'); // not lost when the phone loads the page again

  const cadet = await as(null, { baseURL: copy.url });
  await cadet.goto('/login');
  await box(cadet, 'Username').fill(` ${first.username.toLowerCase()} `); // a space and small letters, as phones add them
  await box(cadet, 'Password', true).fill(first.password);
  await cadet.getByRole('button', { name: 'Log in' }).click();
  await heading(cadet, 'Choose your own password');
  await box(cadet, 'Temporary password').fill(first.password);
  await box(cadet, 'New password', true).fill('my-own-password');
  await box(cadet, 'New password again').fill('my-own-password');
  await cadet.getByRole('button', { name: 'Save password' }).click();
  await heading(cadet, 'Abinaya Sri');
  await expect(cadet.getByText('You were present')).toBeVisible();
  await shot(cadet, 'The cadet has chosen a password and sees only their own page');

  // The host starts a new version: everyone stays logged in and nothing is lost.
  await copy.stop();
  await copy.start({ SETUP_KEY: KEY });
  await cadet.reload();
  await heading(cadet, 'Abinaya Sri');
  await page.goto('/setup');
  await expect(page.getByText('Setup is closed')).toBeVisible();
  page.allow = [/404/];
  expect(copy.log).not.toContain('portal_error');
});

test('sir downloads a backup, and goes back to an earlier copy after a mistake', async ({ as, copy, shot }) => {
  test.setTimeout(90000);
  await copy.start({ SETUP_KEY: KEY });
  const page = await as(null, { baseURL: copy.url });
  await page.goto('/setup');
  for (const [label, text] of [['Setup key', KEY], ['Username', 'ano2027'], ['New password', PASSWORD], ['New password again', PASSWORD]]) await box(page, label, label !== 'Username').fill(text);
  await page.getByRole('button', { name: 'Make the login' }).click();
  await expect(page).not.toHaveURL(/setup/);
  await page.goto('/ano/cadets/sheet');
  await page.locator('[name=name_SD0]').fill('Arun Prakash');
  await page.getByRole('button', { name: 'Save names' }).click();
  await expect(note(page)).toBeVisible();
  await page.goto('/ano/backups');
  await page.getByRole('button', { name: 'Make a copy now' }).click();
  await expect(note(page)).toHaveText('Copy made.');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download a copy now' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^ncc-portal-backup-.*\.zip$/);
  expect(await file.failure()).toBeNull();
  const kept = await file.path();
  await page.reload();
  await expect(page.getByText('Last download: today.')).toBeVisible();
  await shot(page, 'The Backups page after a download');

  await page.goto('/ano/cadets/sheet');
  await page.locator('[name=name_SD0]').fill('Wrong Name');
  await page.getByRole('button', { name: 'Save names' }).click();
  await expect(note(page)).toBeVisible();
  await page.goto('/ano/backups');
  await page.getByText('Put back a downloaded copy').click();
  await page.locator('input[type=file]').setInputFiles({ name: 'photo.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip') });
  await box(page, 'Your own password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Put this copy back' }).click();
  await expect(page.getByText('Choose the .zip file that you downloaded from this page.')).toBeVisible();
  await shot(page, 'A wrong file is refused, and nothing changes');
  await page.goto('/ano/backups');
  await page.getByText('Put back a downloaded copy').click();
  await page.locator('input[type=file]').setInputFiles(kept);
  await box(page, 'Your own password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Put this copy back' }).click();
  await heading(page, 'Putting the copy back');
  await shot(page, 'The portal starts again with the records of that day');
  await expect.poll(() => copy.ended, { timeout: 10000 }).toBe(1); // the host starts it again, here the test does
  await copy.start();
  await page.goto('/login');
  await box(page, 'Username').fill('ano2027');
  await box(page, 'Password', true).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).not.toHaveURL(/login/);
  await page.goto('/ano/cadets');
  await expect(page.getByRole('link', { name: 'Arun Prakash' })).toBeVisible();
  await expect(page.getByText('Wrong Name')).toHaveCount(0);
  page.allow = [/400/];
});
