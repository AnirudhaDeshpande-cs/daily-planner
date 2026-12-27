import { expect, test } from '@playwright/test';
import { addTask, block, button, task } from './helpers';

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2027-01-01T05:30:00-05:00')); await page.goto('./'); });
/** Quarter-hour rows a box covers, counted from 6 AM */
const rows = (el: ReturnType<typeof block>) => el.evaluate(b => {
  const top = b.closest('.grid-hours')!.getBoundingClientRect().top, r = b.getBoundingClientRect();
  return [Math.round((r.top - top) / 21), Math.round((r.bottom - top) / 21)];
});

test('a timed task is boxed on the schedule and follows its edits', async ({ page }) => {
  await addTask(page, 'Call with Adam', { pri: 'A1', start: '09:00', end: '10:30' });
  expect(await rows(block(page, 'Call with Adam'))).toEqual([12, 18]);
  await task(page, 'Call with Adam').tap();
  await page.getByLabel('Start').fill('19:00');
  await expect(page.getByLabel('End')).toHaveValue('20:30'); // keeps its length
  await button(page, '2 hr').tap();
  await button(page, 'Personal').tap();
  await button(page, 'Done').tap();
  expect(await rows(block(page, 'Call with Adam'))).toEqual([52, 60]);
  await expect(page.locator('.block.personal')).toHaveCount(1);
  await page.waitForTimeout(600);
  await page.reload();
  expect(await rows(block(page, 'Call with Adam'))).toEqual([52, 60]);
  await button(page, 'Page').tap();
  await expect(page.locator('.paper')).toContainText('A1  Call with Adam');
  await button(page, 'Write').tap();
  await task(page, 'Call with Adam').tap();
  await button(page, 'Delete task').tap();
  await button(page, 'Delete').tap();
  await expect(page.locator('.block')).toHaveCount(0);
  await expect(task(page, 'Call with Adam')).toHaveCount(0);
});

test('tapping an empty time adds a task or a note there', async ({ page }) => {
  await page.getByRole('tab', { name: 'Schedule' }).tap();
  await page.waitForTimeout(700);
  const at = async (hour: number, y: number) => { const b = (await page.locator(`.hr[data-hour="${hour}"]`).boundingBox())!; await page.touchscreen.tap(250, b.y + y); };
  await at(8, 50);
  await expect(page.getByLabel('Start')).toHaveValue('08:30');
  await button(page, 'Write a note here instead').tap();
  await page.locator('textarea.note').fill('Post letters');
  await page.locator('textarea.note').press('Enter');
  await expect(page.locator('button.note')).toHaveText('Post letters');
  await expect(page.locator('.block')).toHaveCount(0);
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator('button.note')).toHaveText('Post letters');
});

test('entries from the first design still show, and lists sort by priority and stop at 13', async ({ page }) => {
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const req = indexedDB.open('daily-planner');
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('days', 'readwrite');
      tx.objectStore('days').put({ date: '2027-01-01', updatedAt: 1, notes: '', review: [], waiting: [], schedule: { '0915': 'Old note' }, personal: [],
        business: [{ pri: 'B1', task: 'Second', start: '9:00', end: '10:00' }, { pri: 'A1', task: 'First', start: '7:00 PM', end: '8:00' },
          ...Array.from({ length: 11 }, (_, i) => ({ pri: 'C' + (i + 1), task: 'Row ' + (i + 1), start: '', end: '' }))] });
      tx.oncomplete = () => { req.result.close(); done(); };
    };
  }));
  await page.reload();
  await expect(page.locator('.plan .task .pri').first()).toHaveText('A1');
  expect((await page.locator('.plan .tasks').first().locator('.pri').allTextContents()).slice(0, 4)).toEqual(['A1', 'B1', 'C1', 'C2']);
  expect(await rows(block(page, 'First'))).toEqual([52, 56]);
  await expect(page.locator('button.note')).toHaveText('Old note');
  await expect(button(page, 'Add a business task')).toHaveCount(0);
  await addTask(page, 'Fourteenth'); // goes to the list that has room
  await expect(page.locator('.plan .tasks').nth(1)).toContainText('Fourteenth');
});

test('priorities go up to 13, one for every line, and sort in number order', async ({ page }) => {
  await addTask(page, 'Last', { pri: 'A13' });
  await addTask(page, 'Fifth', { pri: 'A5' });
  await expect(page.locator('.plan .tasks').first().locator('.pri')).toHaveText(['A5', 'A13', '+']);
  await task(page, 'Last').tap();
  await expect(button(page, 'Number 13')).toHaveAttribute('aria-pressed', 'true');
});

test('pulling the task sheet down puts it away and keeps the task', async ({ page }) => {
  await button(page, 'New task').tap();
  await page.getByLabel('Task', { exact: true }).fill('Kept');
  await page.locator('.sheet-head').evaluate(el => {
    for (const [type, y] of [['touchstart', 10], ['touchmove', 150], ['touchend', 150]] as const) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'touches', { value: [{ clientX: 100, clientY: y }] });
      el.dispatchEvent(e);
    }
  });
  await expect(page.locator('.task-sheet')).toHaveCount(0);
  await expect(task(page, 'Kept')).toBeVisible();
});

test('a note inside a box is never covered by its title or time', async ({ page }) => {
  await page.setViewportSize({ width: 734, height: 343 });
  await button(page, 'OK').click();
  await addTask(page, 'Call with Adam about the long contract renewal', { pri: 'A1', start: '09:00', end: '10:00' });
  await page.waitForTimeout(600); // autosave
  for (const minute of ['15', '30']) {
    await page.evaluate(m => new Promise<void>(done => {
      const req = indexedDB.open('daily-planner');
      req.onsuccess = () => {
        const tx = req.result.transaction('days', 'readwrite'), days = tx.objectStore('days'), get = days.get('2027-01-01');
        get.onsuccess = () => days.put({ ...get.result, schedule: { ['09' + m]: 'Budget' } });
        tx.oncomplete = () => { req.result.close(); done(); };
      };
    }), minute);
    await page.reload();
    const note = (await page.locator('button.note').boundingBox())!;
    for (const part of await page.locator('.block > *:visible').all()) {
      const b = (await part.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(note.y + 3);
    }
  }
});

test('choosing a letter fills in the next number for that list', async ({ page }) => {
  const add = async (name: string, letter: string, ...then: string[]) => {
    await button(page, 'New task').tap();
    await page.getByLabel('Task', { exact: true }).fill(name);
    await button(page, `Priority ${letter}`).tap();
    for (const b of then) await button(page, b).tap();
    await button(page, 'Done').tap();
  };
  const pris = (i: number) => page.locator('.plan .tasks').nth(i).locator('.pri');
  await add('One', 'A');
  await add('Two', 'A');
  await add('Three', 'A', 'Number 3'); // tapping the number it already chose keeps it
  await add('Four', 'B');
  await add('Five', 'A', 'Personal'); // each list counts on its own
  await add('Six', 'A', 'Number 7');
  await expect(pris(0)).toHaveText(['A1', 'A2', 'A3', 'A7', 'B1', '+']);
  await expect(pris(1)).toHaveText(['A1', '+']);
  // Changing letter and back returns the task's own number
  await task(page, 'One').tap();
  await button(page, 'Priority B').tap();
  await expect(button(page, 'Number 2')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Priority A').tap();
  await expect(button(page, 'Number 1')).toHaveAttribute('aria-pressed', 'true');
  // Moving to a list where the number is taken gives it the next one
  await button(page, 'Personal').tap();
  await button(page, 'Done').tap();
  await expect(pris(1)).toHaveText(['A1', 'A2', '+']);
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
