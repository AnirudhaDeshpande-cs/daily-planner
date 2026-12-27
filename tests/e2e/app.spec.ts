import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addTask, block, button, field, task } from './helpers';
import { devices, expect, test, webkit, type Page } from '@playwright/test';

const JAN1 = new Date('2027-01-01T09:30:00-05:00');
const go = async (page: Page, at = JAN1) => { await page.clock.setFixedTime(at); await page.goto('./'); await expect(page.locator('.day h1')).toBeVisible(); };
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap();
const saved = (page: Page) => page.waitForTimeout(600);

test('no errors, and nothing is requested from another site', async ({ page }) => {
  const bad: string[] = [];
  page.on('console', m => { if (m.type() === 'error') bad.push(m.text()); });
  page.on('pageerror', e => bad.push(e.message));
  page.on('request', r => { if (!/^(http:\/\/localhost:4173\/daily-planner\/|data:|blob:)/.test(r.url())) bad.push(r.url()); });
  await go(page);
  for (const v of ['Page', 'Month', 'Year', 'Settings', 'Today']) await tap(page, v);
  await saved(page);
  expect(bad).toEqual([]);
});

test('opens on today with the right header and line', async ({ page }) => {
  await go(page);
  await expect(page.locator('.day h1')).toHaveText('Jan 1st');
  await expect(page.locator('.small-date')).toHaveText('01/01/2027');
  await expect(page.locator('.week [aria-current]')).toHaveAttribute('data-date', '2027-01-01');
  await expect(page.locator('blockquote p')).toHaveText("Don't count the days, make the days count.");
  await expect(page.locator('blockquote footer')).toHaveText('— Muhammad Ali');
  await expect(page.locator('.hr')).toHaveCount(18);
  await expect(page.locator('input[type=checkbox]')).toHaveCount(0);
});

test('entries survive a reload, and the month shows a dot', async ({ page }) => {
  await go(page);
  await addTask(page, 'Call the bank', { pri: 'A1', start: '09:30', end: '10:15' });
  await page.getByRole('tab', { name: 'Journal' }).tap();
  await page.getByLabel('Notes, journal, ideas').fill('First\nSecond');
  await saved(page);
  await page.reload();
  await expect(task(page, 'Call the bank')).toContainText('A1Call the bank9:30 AM10:15 AM');
  await expect(page.getByLabel('Notes, journal, ideas')).toHaveValue('First\nSecond');
  await tap(page, 'Month');
  await expect(page.locator('.dot')).toHaveCount(1);
  await expect(page.locator('[data-date="2027-01-01"] .dot')).toBeVisible();
});

test('typing then changing day at once loses nothing', async ({ page }) => {
  await go(page);
  await page.getByLabel('Accomplished 2').fill('Quick');
  await page.locator('.week [data-date="2027-01-02"]').tap();
  await expect(page.locator('.day h1')).toHaveText('Jan 2nd');
  await expect(page.getByLabel('Accomplished 2')).toHaveValue('');
  await page.locator('.week [data-date="2027-01-01"]').tap();
  await expect(page.getByLabel('Accomplished 2')).toHaveValue('Quick');
});

test('Return moves to the next line, and long tasks wrap', async ({ page }) => {
  await go(page);
  await addTask(page, 'A task that is much longer than a single line on this phone and keeps going');
  expect((await task(page, 'much longer').boundingBox())!.height).toBeGreaterThan(55); // one line is 54
  await page.getByLabel('Accomplished 1').press('Enter');
  await expect(page.getByLabel('Accomplished 2')).toBeFocused();
});

test('month and year calendars navigate', async ({ page }) => {
  await go(page, new Date('2028-02-10T12:00:00-05:00'));
  await tap(page, 'Month');
  await expect(page.locator('.cell')).toHaveCount(42);
  await page.locator('[data-date="2028-02-29"]').tap();
  await expect(page.locator('.small-date')).toHaveText('29/02/2028');
  await tap(page, 'Year');
  await tap(page, 'Next year');
  await expect(page.locator('.year h1')).toHaveText('2029');
  await page.getByRole('button', { name: 'June 2029' }).tap();
  await expect(page.locator('.month h1')).toHaveText('June');
  await tap(page, 'Today');
  await expect(page.locator('.small-date')).toHaveText('10/02/2028');
});

test('swiping changes page and the choice sticks across days', async ({ page }) => {
  await go(page);
  await page.locator('.pager').evaluate(p => p.scrollTo({ left: p.clientWidth * 2, behavior: 'instant' }));
  await expect(page.getByRole('tab', { name: 'Journal' })).toHaveAttribute('aria-selected', 'true');
  await page.locator('.week [data-date="2027-01-02"]').tap();
  await expect(page.locator('.day h1')).toHaveText('Jan 2nd');
  await expect(page.getByRole('tab', { name: 'Journal' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('blockquote')).toBeInViewport();
});

test('inputs are 16px or more and targets are about 44px', async ({ page }) => {
  await go(page);
  await addTask(page, 'x', { start: '09:00' });
  await task(page, 'x').tap();
  const small = await page.evaluate(() => [
    ...[...document.querySelectorAll('input, textarea')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16 || e.getBoundingClientRect().height < 44),
    ...[...document.querySelectorAll('button')].filter(e => e.offsetParent && !e.closest('.layer')).filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 40; }),
  ].map(e => e.outerHTML.slice(0, 90)));
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('the keyboard never covers the line being typed', async ({ page }) => {
  await go(page);
  // A simulated iOS keyboard: it shrinks the visual viewport and leaves the page size alone.
  const keyboard = (height: number) => page.evaluate(h => {
    Object.defineProperty(visualViewport!, 'height', { configurable: true, get: () => innerHeight - h });
    visualViewport!.dispatchEvent(new Event('resize'));
  }, height);
  const limit = await page.evaluate(() => innerHeight - 336);
  await button(page, 'New task').tap();
  await keyboard(336);
  const sheet = (await page.locator('.task-sheet').boundingBox())!;
  expect(sheet.y).toBeGreaterThanOrEqual(0);
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(limit + 1);
  await expect(field(page)).toBeInViewport();
  await tap(page, 'Done');
  await keyboard(0);
  for (const label of ['Accomplished 1', 'Accomplished 5']) {
    await page.getByLabel(label).focus();
    await keyboard(336);
    const b = (await page.getByLabel(label).boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(limit);
    await keyboard(0);
  }
  await page.getByRole('tab', { name: 'Journal' }).tap();
  const notes = page.getByLabel('Notes, journal, ideas');
  await notes.focus();
  await keyboard(336);
  await notes.fill(Array.from({ length: 40 }, (_, i) => `Line ${i + 1}`).join('\n'));
  await page.keyboard.type(' end');
  const caret = await notes.evaluate((n: HTMLTextAreaElement) => n.getBoundingClientRect().bottom);
  expect(caret).toBeLessThanOrEqual(limit);
  expect(caret).toBeGreaterThan(40);
  await notes.blur();
  await keyboard(0);
  await expect(page.getByRole('button', { name: 'Today' })).toBeVisible();
});

test('page view shows entries and long notes carry on', async ({ page }) => {
  await go(page);
  await addTask(page, 'Printed task', { pri: 'A1', start: '09:00', end: '10:00' });
  await page.getByRole('tab', { name: 'Journal' }).tap();
  await page.getByLabel('Notes, journal, ideas').fill(Array.from({ length: 60 }, (_, i) => `Note ${i + 1}`).join('\n'));
  await tap(page, 'Page');
  await expect(page.locator('.paper svg')).toHaveCount(3);
  await expect(page.locator('.paper')).toContainText('Printed task');
  await expect(page.locator('.paper')).toContainText('Note 60');
  await tap(page, 'Write');
  await expect(task(page, 'Printed task')).toBeVisible();
});

test('pinch and double-tap zoom the page', async ({ page }) => {
  await go(page);
  await tap(page, 'Page');
  const width = () => page.locator('.paper').evaluate(p => p.getBoundingClientRect().width / p.parentElement!.clientWidth);
  await page.locator('.page-view').evaluate(v => {
    const fire = (type: string, pts: number[][]) => {
      const touches = pts.map(([x, y], i) => ({ identifier: i, clientX: x, clientY: y, target: v }));
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { touches, changedTouches: touches });
      v.dispatchEvent(e);
    };
    fire('touchstart', [[150, 300], [250, 300]]);
    fire('touchmove', [[100, 300], [300, 300]]);
    fire('touchmove', [[50, 300], [350, 300]]);
    fire('touchend', []);
  });
  expect(await width()).toBeCloseTo(3, 1);
  const doubleTap = async () => { for (let i = 0; i < 2; i++) await page.touchscreen.tap(200, 300); };
  await doubleTap();
  expect(await width()).toBeCloseTo(1, 1);
  await page.waitForTimeout(400);
  await doubleTap();
  expect(await width()).toBeCloseTo(2.5, 1);
});

test('signature and backup: pick, export, import with confirmation', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: ShareData) => {
      (window as any).shared = { name: d.files![0].name, text: await d.files![0].text() };
    } });
  });
  await go(page);
  await page.getByLabel('Waiting on 1').fill('Keep me');
  await tap(page, 'Settings');
  // Any picture works; the app icon stands in for a signature.
  await page.locator('input[accept="image/*"]').setInputFiles('public/icons/icon-192.png');
  await expect(page.locator('.signature-preview')).toBeVisible();
  await tap(page, 'Export backup');
  await expect(page.getByText('Last backup: 1 Jan 2027.')).toBeVisible();
  const shared = await page.evaluate(() => (window as any).shared as { name: string; text: string });
  expect(shared.name).toBe('planner-backup-2027-01-01.json');
  expect(JSON.parse(shared.text).signature).toContain('data:image/png');

  await tap(page, 'Today');
  await expect(page.locator('.day .signature')).toBeVisible();
  await page.getByLabel('Waiting on 1').fill('Changed');
  await saved(page);
  const file = { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(shared.text) };
  await tap(page, 'Settings');
  await page.locator('input[accept*=json]').setInputFiles(file);
  await tap(page, 'Cancel');
  await tap(page, 'Today');
  await expect(page.getByLabel('Waiting on 1')).toHaveValue('Changed');
  await tap(page, 'Settings');
  await page.locator('input[accept*=json]').setInputFiles(file);
  await tap(page, 'Replace');
  await expect(page.locator('dialog')).toHaveCount(0);
  await tap(page, 'Today');
  await expect(page.getByLabel('Waiting on 1')).toHaveValue('Keep me');
  await tap(page, 'Settings');
  await page.locator('input[accept*=json]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') });
  await expect(page.locator('.status')).toHaveText('This file is not a planner backup.');
});

test('reminds gently 14 days after the first entry', async ({ page }) => {
  await go(page);
  await addTask(page, 'x');
  await saved(page);
  await page.clock.setFixedTime(new Date(JAN1.getTime() + 15 * 86_400_000));
  await page.reload();
  await expect(page.getByText("You haven't backed up in the last 14 days.")).toBeVisible();
  await tap(page, 'Later');
  await page.reload();
  await expect(page.locator('.day h1')).toHaveText('Jan 16th');
  await expect(page.getByText("You haven't backed up")).toBeHidden();
});

test('works with the server gone, including a cold start', async ({}, info) => {
  const port = 4300 + info.workerIndex, url = `http://localhost:${port}/daily-planner/`;
  const server = spawn('node', ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: 'pipe' });
  await new Promise(r => server.stdout.once('data', r));
  const dir = mkdtempSync(join(tmpdir(), 'planner-'));
  const { defaultBrowserType: _, ...phone } = devices['iPhone 15'];
  const launch = () => webkit.launchPersistentContext(dir, { ...phone, executablePath: process.env.PLAYWRIGHT_WEBKIT_PATH || undefined });
  try {
    let ctx = await launch();
    let page = await ctx.newPage();
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    const files = JSON.parse(/const FILES = (\[.*?\]);/.exec(readFileSync('dist/sw.js', 'utf8'))![1]) as string[];
    expect(await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).length)).toBe(files.length);
    await addTask(page, 'Written online');
    await saved(page);

    await new Promise(r => { server.once('exit', r); server.kill(); }); // no network at all from here on
    await page.reload();
    await expect(task(page, 'Written online')).toBeVisible();
    await addTask(page, 'Written offline', { start: '14:00' });
    await saved(page);
    await ctx.close();

    ctx = await launch(); // cold start
    page = await ctx.newPage();
    const failed: string[] = [];
    page.on('requestfailed', r => failed.push(r.url()));
    await page.goto(url);
    await expect(task(page, 'Written offline')).toBeVisible();
    await expect(block(page, 'Written offline')).toHaveCount(1);
    await tap(page, 'Page');
    await expect(page.locator('.paper')).toContainText('Written offline');
    for (const v of ['Month', 'Year', 'Settings']) await tap(page, v);
    await expect(page.locator('.settings h1')).toHaveText('Settings');
    expect(failed).toEqual([]);
    await ctx.close();
  } finally { server.kill(); }
});
