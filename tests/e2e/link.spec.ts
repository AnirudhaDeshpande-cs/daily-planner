import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2027-01-01T05:30:00-05:00')); await page.goto('./'); });
const slot = (n: string) => `[data-slot="${n}"]`;

test('a timed task appears on the schedule and follows its edits', async ({ page }) => {
  await page.getByLabel('9:00 AM', { exact: true }).fill('My own note');
  await page.getByLabel('Business 1 priority').fill('A1');
  await page.getByLabel('Business 1 task').fill('Call with Adam');
  await page.getByLabel('Business 1 start time').fill('1000');
  await page.getByLabel('Business 1 end time').fill('1130');
  await expect(page.locator(`${slot('1000')} .link`)).toContainText('A1  Call with Adam');
  // One box, from the top of the 10:00 row to the bottom of the 11:15 row
  const edges = async () => {
    const [box, a, z] = await page.evaluate(q => q.map(s => document.querySelector(s)!.getBoundingClientRect().toJSON()), ['.box', slot('1000'), slot('1115')]);
    return Math.max(Math.abs(box.y - a.y), Math.abs(box.y + box.height - z.y - z.height));
  };
  await expect(page.locator('.box')).toHaveCount(1);
  await expect.poll(edges).toBeLessThan(4);
  await page.getByLabel('10:30 AM', { exact: true }).fill('A long note written inside the box, which makes this row taller than it was before');
  await expect.poll(edges).toBeLessThan(4);
  await page.getByLabel('10:30 AM', { exact: true }).fill('');
  await page.getByLabel('Business 1 start time').fill('900');
  await expect(page.locator('.link')).toHaveCount(1);
  await expect(page.locator(`${slot('0900')} .link`)).toBeVisible();
  await expect(page.getByLabel('9:00 AM', { exact: true })).toHaveValue('My own note');
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator(`${slot('0900')} .link`)).toContainText('A1  Call with Adam');
  await page.getByRole('button', { name: 'Page', exact: true }).tap();
  await expect(page.locator('.paper')).toContainText('A1  Call with Adam  ·  My own note');
  await page.getByRole('button', { name: 'Write', exact: true }).tap();
  await page.getByLabel('Business 1 start time').fill('');
  await expect(page.locator('.link, .box')).toHaveCount(0);
  await expect(page.getByLabel('10:00 AM', { exact: true })).toHaveCount(1);
});

test('PM button moves a task to the evening, and is remembered', async ({ page }) => {
  await page.getByLabel('Personal 1 task').fill('Dinner');
  const start = page.getByLabel('Personal 1 start time');
  await start.tap();
  await start.fill('7');
  await page.getByRole('button', { name: 'PM', exact: true }).tap();
  await expect(start).toBeFocused();
  await page.getByLabel('Personal 1 end time').fill('830');
  await page.getByLabel('Personal 1 end time').blur();
  await expect(start).toHaveValue('7:00');
  await expect(page.locator(`${slot('1900')} .link`)).toContainText('Dinner');
  await expect(page.locator('.box')).toHaveCount(1);
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator(`${slot('1900')} .link`)).toContainText('Dinner');
  await page.getByRole('tab', { name: 'Schedule' }).tap();
  await page.locator('.link').tap();
  await expect(page.getByLabel('Personal 1 task')).toBeFocused();
  await expect(page.getByLabel('Personal 1 task')).toBeInViewport();
});

test('says when it is ready offline, and repairs files iOS has cleared', async ({ page }) => {
  await expect(page.getByText('Ready offline in this browser.')).toBeVisible();
  await page.getByRole('button', { name: 'OK', exact: true }).tap();
  const count = () => page.evaluate(async () => (await (await caches.open((await caches.keys()).at(-1)!)).keys()).length);
  const all = await count();
  await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
  await page.reload();
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  await expect(page.getByText('Ready: the planner opens without a connection.')).toBeVisible();
  expect(await count()).toBe(all);
});

test('says so when the offline download fails, and recovers', async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const real = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    let n = 0;
    navigator.serviceWorker.register = (...a) => (n++ ? real(...a) : Promise.reject(new Error('No connection.')));
  });
  await page.goto('http://localhost:4173/daily-planner/');
  await expect(page.getByText('Not ready for offline use yet. No connection.')).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Ready offline in this browser.')).toBeVisible();
  await ctx.close();
});
