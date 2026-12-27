import { expect, test } from '@playwright/test';

test('wide screens show the two-page spread, and rotating keeps it working', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'OK', exact: true }).click(); // the offline notice, which moves the page
  const box = async (s: string) => (await page.locator(s).boundingBox())!;
  const [plan, sched, journal] = [await box('.plan .body'), await box('.schedule .body'), await box('.journal .body')];
  expect(plan.x + plan.width).toBeLessThanOrEqual(sched.x);
  expect(sched.x + sched.width).toBeLessThanOrEqual(journal.x);
  expect(Math.abs(plan.y - sched.y)).toBeLessThan(2);
  expect((await box('.plan h1')).height).toBeLessThan(40);
  await expect(page.locator('.tabs')).toBeHidden();
  const over = await page.evaluate(() => [...document.querySelectorAll('.day *')].filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && getComputedStyle(e).display !== 'inline').map(e => e.className + ':' + e.textContent));
  expect(over).toEqual([]);
  await page.getByLabel('Business 1 task').fill('Before turning');
  await page.setViewportSize({ width: 393, height: 660 });
  await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Business 1 task')).toHaveValue('Before turning');
  await expect(page.locator('.plan h1')).toBeInViewport();
});

test('a long task makes its row taller instead of covering the next one', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Business 1 task').fill('A very long task that keeps going and going '.repeat(5));
  await page.getByLabel('Accomplished 1').fill('A long thing that got done today after all '.repeat(6));
  for (const [a, b] of [['Business 1 task', 'Business 2 task'], ['Accomplished 1', 'Accomplished 2']]) {
    const one = (await page.getByLabel(a).boundingBox())!, two = (await page.getByLabel(b).boundingBox())!;
    expect(one.y + one.height).toBeLessThanOrEqual(two.y + 1);
  }
});
