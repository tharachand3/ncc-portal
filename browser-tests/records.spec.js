// What the ANO keeps about each cadet, rank lists, old batches, settings and the handover.
import fs from 'node:fs';
import JSZip from 'jszip';
import { test, expect, box, heading, note, menu, sure } from './portal.js';

test('sir fills in a cadet’s details, a past camp, an achievement and a certificate', async ({ sir, unit, shot }) => {
  const c = unit.cadets[0];
  await sir.goto(`/ano/cadets/${c.id}`);
  await sir.getByRole('link', { name: 'Edit details' }).click();
  await box(sir, 'Date of birth').fill('5 aug 2006');
  await box(sir, 'Blood group').fill('O+');
  await box(sir, 'Phone', true).fill('98765 43210');
  await box(sir, 'Private notes').fill('Made up for this test');
  await sir.getByRole('button', { name: 'Save' }).first().click();
  await expect(note(sir)).toBeVisible();
  await expect(sir.getByText('5 Aug 2006')).toBeVisible();
  await sir.getByText('Add a past camp').click();
  await box(sir, 'Camp name').fill('CATC Thanjavur');
  await box(sir, 'First day').fill('3/6/2026');
  await box(sir, 'Last day').fill('12/6/2026');
  await sir.getByRole('button', { name: /Add camp/ }).click();
  await expect(note(sir)).toHaveText('Camp added.');
  await sir.getByText('Add an achievement').click();
  await sir.locator('input[name=title]').first().fill('Best cadet');
  await sir.getByRole('button', { name: /Add achievement|^Add$/ }).first().click();
  await expect(sir.getByText('Best cadet', { exact: true })).toBeVisible();
  await sir.getByRole('combobox', { name: 'Certificate' }).selectOption({ label: 'B certificate' });
  await sir.getByRole('button', { name: 'Save certificate' }).click();
  await expect(note(sir)).toBeVisible();
  await shot(sir, 'A cadet’s page with a camp, an achievement and a certificate', { full: true });
});

test('documents: several at once, a wrong one, and all of them as one file', async ({ sir, unit, shot }) => {
  await sir.goto(`/ano/cadets/${unit.cadets[0].id}`);
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const send = async (name, ...files) => { await sir.getByRole('combobox', { name: 'Document name' }).fill(name); await sir.locator('input[type=file]').last().setInputFiles(files); await sir.getByRole('button', { name: 'Upload', exact: true }).click(); };
  await send('Aadhaar', { name: 'programme.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ this is a programme') });
  await expect(sir.locator('main')).toContainText('programme.exe is not a PDF, photo, Word or Excel file.');
  await shot(sir, 'A programme is refused');
  await sir.goto(`/ano/cadets/${unit.cadets[0].id}`);
  await send('Bank passbook', { name: 'page 1.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: 'பக்கம் 2.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(note(sir)).toBeVisible();
  await expect(sir.getByText('Bank passbook').first()).toBeVisible();
  await shot(sir, 'Two pages of a passbook are kept', { at: sir.getByText('Bank passbook').first() });
  const [file] = await Promise.all([sir.waitForEvent('download'), sir.getByRole('link', { name: /Download all/ }).click()]);
  const zip = await JSZip.loadAsync(fs.readFileSync(await file.path()));
  expect(Object.values(zip.files).filter((f) => !f.dir)).toHaveLength(2);
});

test('ranks are issued from the points, and the list stays as it was', async ({ sir, portal, unit, shot }) => {
  await sir.goto('/ano/ranks');
  const [first] = [sir.getByRole('row').filter({ hasText: 'Gokul Nathan' })];
  await first.getByRole('combobox').selectOption('LCPL');
  await shot(sir, 'Ranks are chosen beside the points', { at: first });
  const asked = await sure(sir, () => sir.getByRole('button', { name: 'Issue ranks' }).click());
  expect(asked).toContain('this list is saved as a permanent copy');
  await expect(note(sir)).toHaveText('Ranks issued and list saved.');
  await shot(sir, 'The issued list, to print');
  const c = unit.cadets.find((x) => x.name === 'Gokul Nathan');
  expect(portal.db.get('SELECT rank FROM cadets WHERE id = ?', c.id).rank).toBe('LCPL');
});

test('the third years complete, get their certificates, and can be brought back', async ({ sir, portal, shot }) => {
  const batch = portal.join - 2;
  await sir.goto('/ano');
  await menu(sir, 'Previous cadets');
  await sir.goto(`/ano/previous/complete?batch=${batch}`);
  await shot(sir, 'Everyone in the batch, before it is completed', { full: true });
  const asked = await sure(sir, () => sir.getByRole('button', { name: `Complete batch ${batch}` }).click());
  expect(asked).toContain('Nothing is deleted, and you can undo this.');
  await expect(note(sir)).toContainText('4 cadets moved to Previous cadets.');
  await sir.goto(`/ano/previous/certificates?batch=${batch}`);
  await sir.getByRole('button', { name: 'Tick all', exact: true }).click();
  const all = sir.locator('[data-quick]');
  await all.getByRole('combobox').first().selectOption({ index: 1 });
  await all.getByRole('button', { name: 'Set for ticked' }).first().click();
  await expect(sir.locator('[data-ticked]')).toContainText('Set for 4.');
  await shot(sir, 'One choice is set for four cadets at once');
  await sir.getByRole('button', { name: 'Save certificates' }).click();
  await expect(note(sir)).toContainText('4 certificates saved.');
  await shot(sir, 'The batch among the previous cadets');
  await sure(sir, () => sir.getByRole('button', { name: /Make batch .* current again/ }).click());
  await expect(note(sir)).toContainText(`4 cadets of batch ${batch} are current again.`);
});

test('an old batch from paper is added as previous cadets', async ({ sir, portal, shot }) => {
  await sir.goto('/ano/previous/add');
  await sir.getByLabel('Batch year').fill(String(portal.join - 5));
  await sir.locator('[name^=name_]').first().fill('Old Cadet One');
  await sir.keyboard.press('Enter');
  await sir.keyboard.type('Old Cadet Two');
  await shot(sir, 'Names of a batch that passed out years ago');
  await sir.getByRole('button', { name: 'Add to Previous cadets' }).click();
  await expect(note(sir)).toContainText('2 previous cadets added.');
});

test('points are changed in Settings, and every total follows', async ({ sir, portal, unit, shot }) => {
  const total = () => portal.rules.pointsOf(unit.cadets[0].id).total;
  expect(total()).toBe(2);
  await sir.goto('/ano/settings');
  await sir.getByLabel('Points for one parade').fill('3');
  await sir.getByRole('button', { name: 'Add new points' }).click();
  await sir.keyboard.type('Blood donation');
  await sir.getByRole('button', { name: 'Save settings' }).click();
  await shot(sir, 'A new kind of points without a number');
  await sir.goto('/ano/settings');
  await sir.getByLabel('Points for one parade').fill('3');
  await sir.getByRole('button', { name: 'Save settings' }).click();
  await expect(note(sir)).toContainText('Settings saved.');
  expect(total()).toBe(6);
});

test('the portal is handed over: the old login works until the new ANO chooses a password', async ({ as, sir, portal, shot }) => {
  await sir.goto('/ano/handover');
  await box(sir, 'Username for the new ANO').fill('ano2030');
  await box(sir, 'Your own password').fill(portal.PW);
  await sir.getByRole('button', { name: 'Make the new login' }).click();
  await expect(sir.locator('code').first()).toBeVisible();
  await shot(sir, 'The login for the new ANO. It is made up and ended with the test');
  const temp = await sir.locator('code').first().innerText();
  const next = await as(null);
  await next.goto('/login');
  await box(next, 'Username').fill('ano2030');
  await box(next, 'Password', true).fill(temp);
  await next.getByRole('button', { name: 'Log in' }).click();
  await sir.goto('/ano');
  await heading(sir, 'Home'); // still works
  await box(next, 'Temporary password').fill(temp);
  await box(next, 'New password', true).fill('chosen-by-the-new-ano');
  await box(next, 'New password again').fill('chosen-by-the-new-ano');
  await next.getByRole('button', { name: 'Save password' }).click();
  await heading(next, 'Home');
  await sir.goto('/ano');
  await expect(sir).toHaveURL(/login/);
  // Put the first ANO back for the tests after this one.
  portal.db.run("DELETE FROM users WHERE role = 'ano'");
  portal.db.run("INSERT INTO users (username, password_hash, role, must_change) VALUES ('sir', ?, 'ano', 0)", await portal.auth.hashPassword(portal.PW));
});

test('a senior cadet gets work for a day, and it is taken back', async ({ as, sir, unit, shot }) => {
  const c = unit.cadets[0];
  await sir.goto('/ano');
  await menu(sir, 'Helpers');
  await sir.getByRole('searchbox').fill('arun');
  await sir.getByText('Arun Prakash').click();
  await sir.getByText('Take attendance', { exact: true }).click();
  await sir.getByRole('button', { name: 'Give this work' }).click();
  await expect(note(sir)).toBeVisible();
  await shot(sir, 'Arun Prakash may take attendance today');
  const helper = await as(c);
  await helper.goto('/me');
  await menu(helper, 'Parades and attendance');
  await helper.getByRole('link', { name: 'Take attendance' }).first().click();
  await helper.getByRole('button', { name: 'Save attendance' }).click();
  await expect(note(helper)).toBeVisible();
  await sir.reload();
  await expect(sir.getByText(/Arun Prakash/).last()).toBeVisible();
  await shot(sir, 'What the helper did is listed', { full: true });
  await sure(sir, () => sir.getByRole('button', { name: /Stop|Take back|End/ }).first().click());
  await expect(note(sir)).toBeVisible();
  await helper.goto('/ano/schedule');
  await expect(helper).toHaveURL(/\/me$/);
});
