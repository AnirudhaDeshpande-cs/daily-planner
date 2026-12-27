import { Database } from './db';
import type { ISODate } from './dates';
import { emptyDay, isEmptyDay, normalizeDay, type Day } from './model';

const RESCUE_KEY = 'daily-planner:pending';
const SAVE_DELAY = 300;

export interface Settings {
  signature: string;      // data: URL, only ever stored on this device and in backups
  lastBackupAt: number;
  firstEntryAt: number;
  snoozeUntil: number;
}

/** Holds edits in memory for a moment, then writes them to IndexedDB. */
export class Store {
  private pending = new Map<ISODate, Day>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writing: Promise<void> = Promise.resolve();
  onSaveState: (error: Error | null) => void = () => {};

  constructor(readonly db = new Database()) {}

  async getDay(date: ISODate): Promise<Day> {
    const waiting = this.pending.get(date);
    if (waiting) return structuredClone(waiting);
    const raw = await this.db.run('readonly', tx => tx.objectStore('days').get(date));
    return raw ? normalizeDay(raw, date) : emptyDay(date);
  }
  async allDays(): Promise<Day[]> {
    await this.flush();
    const raw = await this.db.run<unknown[]>('readonly', tx => tx.objectStore('days').getAll());
    return raw.map(r => normalizeDay(r));
  }
  /** Dates in the range that have entries. */
  async datesWithEntries(from: ISODate, to: ISODate): Promise<Set<ISODate>> {
    await this.flush();
    const keys = await this.db.run('readonly', tx => tx.objectStore('days').getAllKeys(IDBKeyRange.bound(from, to)));
    return new Set(keys as ISODate[]);
  }

  /** Call on every edit. */
  edit(day: Day) {
    this.pending.set(day.date, { ...structuredClone(day), updatedAt: Date.now() });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush().catch(() => {}), SAVE_DELAY);
  }

  flush(): Promise<void> {
    clearTimeout(this.timer);
    const next = this.writing.catch(() => {}).then(() => this.write());
    this.writing = next;
    return next;
  }
  private async write() {
    if (!this.pending.size) return;
    const batch = [...this.pending.values()];
    try {
      await this.db.run('readwrite', tx => {
        const days = tx.objectStore('days');
        for (const d of batch) isEmptyDay(d) ? days.delete(d.date) : days.put(d);
      });
    } catch (err) {
      this.onSaveState(err as Error);
      this.rescue();
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.flush().catch(() => {}), 5000);
      throw err;
    }
    // Keep anything that was edited again while this batch was being written.
    for (const d of batch) if (this.pending.get(d.date) === d) this.pending.delete(d.date);
    if (!this.pending.size) try { localStorage.removeItem(RESCUE_KEY); } catch { /* unavailable */ }
    this.onSaveState(null);
  }

  /** Synchronous safety copy, for when iOS freezes or kills the app before IndexedDB finishes. */
  private rescue() {
    if (!this.pending.size) return;
    try { localStorage.setItem(RESCUE_KEY, JSON.stringify([...this.pending.values()])); } catch { /* full or unavailable */ }
  }
  /** Call when the app goes to the background. */
  background() {
    this.rescue();
    void this.flush().catch(() => {});
  }
  /** Call at startup: brings back edits that never reached IndexedDB. */
  async recover() {
    let saved: Day[] = [];
    try { saved = (JSON.parse(localStorage.getItem(RESCUE_KEY) ?? '[]') as unknown[]).map(r => normalizeDay(r)); } catch { return; }
    for (const d of saved) {
      const current = await this.getDay(d.date);
      if (d.updatedAt > current.updatedAt) this.pending.set(d.date, d);
    }
    if (this.pending.size) await this.flush();
    else try { localStorage.removeItem(RESCUE_KEY); } catch { /* unavailable */ }
  }

  async getSetting<K extends keyof Settings>(key: K): Promise<Settings[K] | undefined> {
    const r = await this.db.run<{ value: Settings[K] } | undefined>('readonly', tx => tx.objectStore('settings').get(key));
    return r?.value;
  }
  async setSetting<K extends keyof Settings>(key: K, value: Settings[K] | undefined) {
    await this.db.run('readwrite', tx => {
      const s = tx.objectStore('settings');
      value === undefined ? s.delete(key) : s.put({ key, value });
    });
  }

  /** Replaces every day in one transaction, so a failed import leaves the old data untouched. */
  async replaceAll(days: Day[], settings: Partial<Settings>) {
    await this.flush();
    await this.db.run('readwrite', tx => {
      const ds = tx.objectStore('days'), ss = tx.objectStore('settings');
      ds.clear();
      for (const d of days) if (!isEmptyDay(d)) ds.put(d);
      for (const [key, value] of Object.entries(settings)) if (value !== undefined) ss.put({ key, value });
    });
  }
}
