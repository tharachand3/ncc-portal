// What a cadet can see and do, and what stays closed.
import { test, expect, box, heading, note, menu, sure } from './portal.js';

const went = (portal, c, name = 'CATC Trichy') => Number(portal.db.run("INSERT INTO camp_records (cadet_id, type_id, name, place, start, end) VALUES (?,1,?,'Trichy',?,?)", c.id, name, portal.day(-60), portal.day(-51)).lastInsertRowid);

test('a cadet sees points, attendance, camps and the schedule', async ({ as, portal, unit, shot }) => {
  const c = unit.cadets[0];
  went(portal, c);
  const page = await as(c);
  await page.goto('/login'); // already logged in
  await heading(page, 'Arun Prakash');
  await expect(page.locator('main')).toContainText('12'); // 2 parades and a camp of 10 points
  await shot(page, 'A cadet’s Home page', { full: true });
  for (const name of ['Schedule', 'Attendance', 'Camps', 'My details']) {
    await menu(page, name);
    await heading(page, name === 'Attendance' ? /ttendance/ : name);
    await shot(page, `${name}, as a cadet sees it`);
  }
});

test('camp photos: a wrong file is refused, a real one is shown, opened and deleted', async ({ as, portal, unit, shot }) => {
  const c = unit.cadets[0];
  went(portal, c);
  const page = await as(c);
  await page.goto('/me/camps');
  const camera = await as(null, { viewport: { width: 2400, height: 1600 }, isMobile: false, deviceScaleFactor: 1 });
  await camera.goto('/login');
  const photo = await camera.screenshot({ type: 'jpeg', quality: 60 }); // as large as a camera makes it
  const send = async (...files) => { await page.getByText('Add photos').click(); await page.locator('input[type=file]').setInputFiles(files); await page.getByRole('button', { name: 'Upload photos' }).click(); };
  await send({ name: 'not-a-photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is text') });
  await heading(page, 'That did not work');
  await expect(page.locator('main')).toContainText('not-a-photo.jpg');
  await shot(page, 'A file that only calls itself a photo is refused by name');
  await page.goto('/me/camps');
  await send({ name: 'at camp.jpg', mimeType: 'image/jpeg', buffer: photo }, { name: 'தமிழ் படம்.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(note(page)).toHaveText('2 photos uploaded.');
  const pictures = page.locator('main img');
  await expect(pictures).toHaveCount(2);
  await expect.poll(() => pictures.first().evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  await shot(page, 'Two photos are on the camp');
  await page.goto(await pictures.first().getAttribute('src')); // tapped, a photo opens by itself and fits the screen
  await expect.poll(() => page.evaluate(() => document.images[0].getBoundingClientRect().width <= visualViewport.width + 1)).toBe(true);
  await page.goBack();
  const other = await as(unit.cadets[1]);
  const address = new URL(await pictures.first().getAttribute('src'), page.url()).pathname;
  expect((await other.request.get(address)).status(), 'another cadet cannot open the photo').toBe(404);
  await sure(page, () => page.getByRole('button', { name: 'Delete' }).first().click());
  await expect(note(page)).toHaveText('Photo deleted.');
  await expect(pictures).toHaveCount(1);
});

test('a cadet cannot open any page of the ANO, nor another cadet’s files', async ({ as, unit }) => {
  const page = await as(unit.cadets[0]);
  const id = unit.cadets[1].id;
  for (const url of ['/ano', '/ano/cadets', `/ano/cadets/${id}`, `/ano/cadets/${id}/edit`, '/ano/cadets/sheet', '/ano/register', '/ano/ranks', '/ano/camps', '/ano/settings', '/ano/backups', '/ano/backups/now', '/ano/helpers', '/ano/handover', '/ano/previous', '/ano/announcements']) {
    const res = await page.request.get(url, { maxRedirects: 0 });
    expect(res.status(), url).toBe(302);
    expect(res.headers().location, url).toBe('/');
  }
});

test('the password: wrong ones are explained, the new one works, and the other phone is logged out', async ({ as, portal, unit, shot }) => {
  const c = unit.cadets[2];
  const [page, other] = [await as(c), await as(c)];
  await page.goto('/me');
  await menu(page, 'Change password');
  const change = async (now, next, again = next) => { await box(page, 'Current password').fill(now); await box(page, 'New password', true).fill(next); await box(page, 'New password again').fill(again); await page.getByRole('button', { name: 'Save password' }).click(); };
  await change('wrong-password', 'a-new-password');
  await expect(page.getByRole('alert')).toContainText('not right');
  await change(portal.PW, 'a-new-password', 'another-password');
  await expect(page.getByRole('alert')).toHaveText('The two new passwords are different.');
  await shot(page, 'Two different new passwords');
  await box(page, 'Current password').fill(portal.PW);
  await page.getByRole('button', { name: 'Show current password' }).click();
  await expect(box(page, 'Current password')).toHaveAttribute('type', 'text');
  await change(portal.PW, 'a-new-password');
  await expect(note(page)).toHaveText('Password saved.');
  await shot(page, 'The new password is saved, and the page says so');
  await other.goto('/me');
  await expect(other).toHaveURL(/login/);
  await box(other, 'Username').fill(c.reg_no);
  await box(other, 'Password', true).fill('a-new-password');
  await other.getByRole('button', { name: 'Log in' }).click();
  await heading(other, c.name);
});
