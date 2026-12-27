import { expect, type Page } from '@playwright/test';
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const field = (page: Page) => page.getByLabel('Task', { exact: true });
export const task = (page: Page, text: string) => page.locator('.plan .task', { hasText: text });
export const block = (page: Page, text: string) => page.locator('.block', { hasText: text });
export async function addTask(page: Page, text: string, o: { list?: string; pri?: string; start?: string; end?: string } = {}) {
  await button(page, 'New task').click();
  await field(page).fill(text);
  if (o.list) await button(page, o.list).click();
  if (o.pri) { await button(page, `Priority ${o.pri[0]}`).click(); await button(page, `Number ${o.pri.slice(1)}`).click(); }
  if (o.start) await page.getByLabel('Start').fill(o.start);
  if (o.end) await page.getByLabel('End').fill(o.end);
  await button(page, 'Done').click();
  await expect(page.locator('.task-sheet')).toHaveCount(0);
}
