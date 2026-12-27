import { expect, test } from '@playwright/test';
import { addTask, block, button, task } from './helpers';

test('wide screens show plan, schedule and journal together, and rotating keeps it working', async ({ page }) => {
  await page.goto('./');
  await button(page, 'OK').click(); // the offline notice, which moves the page
  await addTask(page, 'Before turning', { start: '09:00', end: '10:00' });
  const [plan, sched, journal] = await page.evaluate(() => ['.plan', '.schedule', '.journal'].map(s => document.querySelector(s)!.getBoundingClientRect().toJSON()));
  expect(plan.right).toBeLessThanOrEqual(sched.left);
  expect(sched.right).toBeLessThanOrEqual(journal.left);
  expect(journal.right).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(page.locator('.tabs')).toBeHidden();
  await expect(block(page, 'Before turning')).toBeVisible();
  await page.setViewportSize({ width: 393, height: 660 });
  await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
  await expect(task(page, 'Before turning')).toBeInViewport();
});
