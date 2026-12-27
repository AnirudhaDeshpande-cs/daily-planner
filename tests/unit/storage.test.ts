import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { backupIsDue, createBackup, parseBackup, restoreBackup } from '../../src/backup';
import { Database, MIGRATIONS, type Migration } from '../../src/db';
import { emptyDay, formatTime, normalizeDay } from '../../src/model';
import { Store } from '../../src/store';

const memory = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
});
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
beforeEach(() => { globalThis.indexedDB = new IDBFactory(); memory.clear(); });

function fullDay(date: string) {
  const d = emptyDay(date);
  d.business[0] = { pri: 'A1', task: 'Ship it — “naïve” 🚀', start: '9:00', end: '10:30' };
  d.personal[12].task = 'Last line';
  d.review[4] = 'Done';
  d.schedule['0615'] = 'Run';
  d.schedule['2345'] = 'Sleep';
  d.notes = 'Line one\n\nLine three';
  d.waiting[2] = 'Parcel';
  return d;
}
const plain = (d: object) => ({ ...d, updatedAt: 0 });

describe('saving', () => {
  it('reloads exactly what was written', async () => {
    const a = new Store();
    a.edit(fullDay('2028-02-29'));
    await a.flush();
    const b = new Store(); // a fresh start of the app
    expect(plain(await b.getDay('2028-02-29'))).toEqual(plain(fullDay('2028-02-29')));
    expect(await b.datesWithEntries('2028-02-01', '2028-02-29')).toEqual(new Set(['2028-02-29']));
  });
  it('saves on its own shortly after an edit', async () => {
    const a = new Store();
    a.edit(fullDay('2027-01-01'));
    await vi.waitFor(async () => expect((await new Store().getDay('2027-01-01')).notes).toContain('Line one'));
  });
  it('drops a day whose entries were all cleared', async () => {
    const a = new Store();
    a.edit(fullDay('2027-01-01')); await a.flush();
    a.edit(emptyDay('2027-01-01')); await a.flush();
    expect(await a.allDays()).toEqual([]);
  });
  it('keeps edits made while a save is running', async () => {
    const a = new Store(), d = emptyDay('2027-01-01');
    d.notes = 'first'; a.edit(d);
    const saving = a.flush();
    d.notes = 'second'; a.edit(d);
    await saving; await a.flush();
    expect((await new Store().getDay('2027-01-01')).notes).toBe('second');
  });
  it('recovers edits when the app is killed before the database write', async () => {
    const a = new Store();
    vi.spyOn(a.db, 'run').mockRejectedValue(new Error('killed'));
    a.edit(fullDay('2027-01-01'));
    a.background();
    const b = new Store();
    await b.recover();
    expect((await b.getDay('2027-01-01')).waiting[2]).toBe('Parcel');
    expect(memory.size).toBe(0);
  });
  it('never lets an old safety copy replace newer entries', async () => {
    const a = new Store(), d = emptyDay('2027-01-01');
    d.notes = 'newer'; a.edit(d); await a.flush();
    memory.set('daily-planner:pending', JSON.stringify([{ ...d, notes: 'older', updatedAt: 5 }]));
    const b = new Store(); await b.recover();
    expect((await b.getDay('2027-01-01')).notes).toBe('newer');
  });
  it('reports a failed save and keeps the entry', async () => {
    const a = new Store(), seen: unknown[] = [];
    a.onSaveState = e => seen.push(e);
    const spy = vi.spyOn(a.db, 'run').mockRejectedValue(new Error('disk full'));
    a.edit(fullDay('2027-01-01'));
    await expect(a.flush()).rejects.toThrow('disk full');
    spy.mockRestore();
    await a.flush();
    expect(seen).toEqual([expect.any(Error), null]);
    expect((await new Store().getDay('2027-01-01')).review[4]).toBe('Done');
  });
});

describe('migrations', () => {
  it('keeps every entry when a later version upgrades the database', async () => {
    const v1 = new Store(new Database('m', MIGRATIONS));
    v1.edit(fullDay('2027-01-01')); await v1.flush(); await v1.setSetting('signature', PNG);
    v1.db.close();
    const added: Migration = db => { db.createObjectStore('extra'); };
    const v2 = new Store(new Database('m', [...MIGRATIONS, added]));
    expect(plain(await v2.getDay('2027-01-01'))).toEqual(plain(fullDay('2027-01-01')));
    expect(await v2.getSetting('signature')).toBe(PNG);
  });
  it('rolls back and keeps the data if an upgrade fails', async () => {
    const v1 = new Store(new Database('m', MIGRATIONS));
    v1.edit(fullDay('2027-01-01')); await v1.flush(); v1.db.close();
    const broken = new Database('m', [...MIGRATIONS, (_, tx) => { tx.objectStore('days').clear(); throw new Error('bug'); }]);
    await expect(broken.run('readonly', tx => tx.objectStore('days').getAll())).rejects.toBeTruthy();
    expect((await new Store(new Database('m', MIGRATIONS)).getDay('2027-01-01')).notes).toContain('Line one');
  });
  it('fills in fields that older records lack', () => {
    const d = normalizeDay({ date: '2027-01-01', business: [{ task: 'x' }] });
    expect(d.business).toHaveLength(13);
    expect(d.business[0]).toEqual({ pri: '', task: 'x', start: '', end: '' });
    expect([d.review.length, d.waiting.length, d.notes]).toEqual([5, 3, '']);
  });
});

describe('backup', () => {
  it('round-trips every entry and the signature to a new phone', async () => {
    const a = new Store();
    a.edit(fullDay('2027-01-01')); a.edit(fullDay('2028-02-29'));
    await a.setSetting('signature', PNG);
    const json = JSON.stringify(await createBackup(a));
    const before = await a.allDays();
    globalThis.indexedDB = new IDBFactory();
    const b = new Store();
    await restoreBackup(b, parseBackup(json));
    expect(await b.allDays()).toEqual(before);
    expect(await b.getSetting('signature')).toBe(PNG);
  });
  it('replaces what was there', async () => {
    const a = new Store();
    a.edit(fullDay('2027-01-01'));
    const backup = await createBackup(a);
    a.edit(fullDay('2027-05-05'));
    await restoreBackup(a, backup);
    expect((await a.allDays()).map(d => d.date)).toEqual(['2027-01-01']);
  });
  it.each([
    ['not json', 'hello'], ['another app', '{"app":"x","version":1,"days":[]}'], ['null', 'null'],
    ['a newer version', '{"app":"daily-planner","version":99,"days":[]}'],
    ['a bad date', '{"app":"daily-planner","version":1,"days":[{"date":"2027-02-30"}]}'],
    ['a bad signature', '{"app":"daily-planner","version":1,"days":[],"signature":"https://example.com/x.png"}'],
  ])('refuses %s', (_, text) => { expect(() => parseBackup(text)).toThrow(); });
  it('reminds after 14 days, but not before, when snoozed, or with nothing written', async () => {
    const DAY = 86_400_000, s = new Store();
    expect(await backupIsDue(s, 100 * DAY)).toBe(false);
    await s.setSetting('firstEntryAt', DAY);
    expect([await backupIsDue(s, 14 * DAY), await backupIsDue(s, 15 * DAY)]).toEqual([false, true]);
    await s.setSetting('snoozeUntil', 18 * DAY);
    expect(await backupIsDue(s, 16 * DAY)).toBe(false);
    await s.setSetting('lastBackupAt', 20 * DAY);
    expect([await backupIsDue(s, 33 * DAY), await backupIsDue(s, 34 * DAY)]).toEqual([false, true]);
  });
});

it('tidies clock times and leaves anything else alone', () => {
  expect(['930', '1030', '9', '14', '9:5', '9.45', '2575', 'noon', ''].map(formatTime)).toEqual(['9:30', '10:30', '9:00', '14:00', '9:5', '9:45', '2575', 'noon', '']);
});
