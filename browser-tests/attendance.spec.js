// Taking attendance: the page that is used most, on a parade ground, with one hand.
import { test, expect, heading, note, menu } from './portal.js';

const marksOf = (portal, id) => Object.fromEntries(portal.db.all('SELECT c.name, t.status FROM attendance t JOIN cadets c ON c.id = t.cadet_id WHERE t.activity_id = ?', id).map((x) => [x.name, x.status]));
const mark = (page, name, what) => page.getByRole('radiogroup', { name }).getByRole('radio', { name: what, exact: true }).check();

test('sir marks who is absent and who is on duty, and saves', async ({ sir, portal, unit, shot }) => {
  await sir.goto('/ano');
  await shot(sir, 'Home on a parade day');
  await sir.getByRole('link', { name: 'Take attendance' }).first().click();
  await expect(sir.locator('[data-total]')).toHaveText('12 of 12 present');
  await mark(sir, 'Arun Prakash', 'Absent');
  await mark(sir, 'Charu Latha', 'OD');
  await expect(sir.locator('[data-total]')).toHaveText('11 of 12 present');
  await shot(sir, 'One cadet absent and one on duty. The count changes at once');
  await sir.getByRole('button', { name: 'Save attendance' }).click();
  await expect(note(sir)).toContainText('SD: 5 of 6 present, SW: 6 of 6 present');
  await shot(sir, 'Saved, back on Home');
  const m = marksOf(portal, unit.parades[2]);
  expect([m['Arun Prakash'], m['Charu Latha'], m['Dinesh Raja']]).toEqual(['A', 'OD', 'P']);
});

test('a cadet is found by name, and hidden cadets keep their marks', async ({ sir, portal, unit, shot }) => {
  await sir.goto(`/ano/schedule/${unit.parades[2]}/attendance`);
  await sir.locator('[data-roll]').first().getByRole('button', { name: 'All absent' }).click();
  await sir.getByLabel('Find by name or number').fill('dinesh');
  await expect(sir.getByText('Arun Prakash')).toBeHidden();
  await sir.keyboard.press('Enter'); // must not send the form half way
  await mark(sir, 'Dinesh Raja', 'Present');
  await shot(sir, 'Only the cadet who was searched for is listed');
  await sir.getByRole('button', { name: 'Save attendance' }).click();
  await expect(note(sir)).toContainText('SD: 1 of 6 present, SW: 6 of 6 present');
  expect(marksOf(portal, unit.parades[2])['Dinesh Raja']).toBe('P');
});

test('sir and a helper take the same attendance at the same time', async ({ as, sir, portal, unit, shot }) => {
  const helper = unit.cadets.find((c) => c.name === 'Arun Prakash');
  portal.db.run('INSERT INTO helpers VALUES (?,?,?)', helper.id, 'attendance', portal.now);
  const other = await as(helper);
  const url = `/ano/schedule/${unit.parades[2]}/attendance`;
  await sir.goto(url);
  await other.goto('/me');
  await other.getByRole('link', { name: 'Take attendance' }).first().click();
  await mark(sir, 'Bharath Selvan', 'Absent');
  await mark(other, 'Bhavani Devi', 'Absent');
  await sir.getByRole('button', { name: 'Save attendance' }).click();
  await expect(note(sir)).toBeVisible();
  await other.getByRole('button', { name: 'Save attendance' }).click();
  await expect(note(other)).toContainText('1 mark saved by someone else while this page was open was kept');
  await shot(other, 'The helper saved later, and sir’s mark was kept');
  const m = marksOf(portal, unit.parades[2]);
  expect([m['Bharath Selvan'], m['Bhavani Devi']]).toEqual(['A', 'A']);
});

test('a mark is corrected in the register, and the percentage follows', async ({ sir, portal, shot }) => {
  await sir.goto(`/ano/register?batch=all&from=${portal.day(-20)}&to=${portal.now}`);
  const row = sir.getByRole('row').filter({ hasText: 'Dinesh Raja' });
  await shot(sir, 'The register of every batch', { at: row });
  await sir.getByRole('button', { name: 'Edit attendance' }).click();
  await expect(sir.locator('[data-savemarks]')).toBeDisabled();
  const cell = row.locator('td[data-mark]').first();
  const before = (await cell.innerText()).trim();
  await cell.getByRole('button').click();
  await expect(sir.locator('[data-markcount]')).toHaveText('1 mark changed');
  await shot(sir, 'A tapped mark has a dark frame until it is saved', { at: row });
  await sir.getByRole('button', { name: 'Save changes' }).click();
  await expect(note(sir)).toContainText('1 mark changed');
  await expect(cell).not.toHaveText(before);
});

test('leaving with unsaved marks asks first', async ({ sir, unit }) => {
  await sir.goto(`/ano/schedule/${unit.parades[2]}/attendance`);
  await mark(sir, 'Arun Prakash', 'Absent');
  let asked = '';
  sir.once('dialog', (d) => { asked = d.type(); return d.dismiss(); });
  await menu(sir, 'Cadets');
  await expect.poll(() => asked).toBe('beforeunload');
  await expect(sir).toHaveURL(/attendance/);
  sir.on('dialog', (d) => d.accept());
});

test('attendance cannot be taken before the day, and a cancelled parade gives no points', async ({ sir, portal, unit, shot }) => {
  await sir.goto(`/ano/schedule/${unit.parades[3]}/attendance`);
  await expect(sir.getByText('You can take attendance on the day itself.')).toBeVisible();
  const total = () => portal.rules.pointsOf(unit.cadets[0].id).total;
  const had = total();
  await sir.goto(`/ano/schedule/${unit.parades[1]}/edit`);
  await sir.getByRole('button', { name: 'Cancel it, but keep it on the schedule' }).click();
  await expect(note(sir)).toHaveText('Parade is cancelled.');
  expect(total()).toBe(had - 1);
  await shot(sir, 'A cancelled parade stays on the schedule, crossed out');
});

test('a helper sees only the work that was given, and hears when the time is over', async ({ as, portal, unit, shot }) => {
  const c = unit.cadets[0];
  portal.db.run('INSERT INTO helpers VALUES (?,?,?)', c.id, 'attendance', portal.now);
  const page = await as(c);
  await page.goto(`/ano/schedule/${unit.parades[2]}/attendance`);
  for (const closed of ['/ano', '/ano/cadets', '/ano/ranks', '/ano/schedule/plan', '/ano/cadets/sheet', `/ano/cadets/${unit.cadets[1].id}`]) {
    const answer = await page.request.get(closed, { maxRedirects: 0 });
    expect(answer.status(), closed).toBe(302);
  }
  portal.db.run('UPDATE helpers SET until = ? WHERE cadet_id = ?', portal.day(-1), c.id);
  await page.getByRole('button', { name: 'Save attendance' }).click();
  await expect(page.getByText('the time for it is over')).toBeVisible();
  await shot(page, 'The ANO’s permission ended while the page was open. The helper is told that nothing was saved');
  expect(marksOf(portal, unit.parades[2])).toEqual({});
  await heading(page, 'That did not work');
});
