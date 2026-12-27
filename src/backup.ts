import { normalizeDay, type Day } from './model';
import type { Store } from './store';
import { today } from './dates';

export const BACKUP_VERSION = 1;
export const REMIND_AFTER = 14 * 86_400_000;
const APP = 'daily-planner';

export interface Backup { app: typeof APP; version: number; exportedAt: string; signature: string | null; days: Day[] }

export async function createBackup(store: Store, now = new Date()): Promise<Backup> {
  return {
    app: APP, version: BACKUP_VERSION, exportedAt: now.toISOString(),
    signature: (await store.getSetting('signature')) ?? null,
    days: await store.allDays(),
  };
}
export const backupFileName = (now = new Date()) => `planner-backup-${today(now)}.json`;
export const isImageDataUrl = (v: unknown): v is string =>
  typeof v === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v);

/** Checks a backup completely before anything on the phone is touched. */
export function parseBackup(text: string): Backup {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(text); } catch { throw new Error('This file is not a planner backup.'); }
  if (raw?.app !== APP || !Array.isArray(raw.days) || typeof raw.version !== 'number')
    throw new Error('This file is not a planner backup.');
  if (raw.version > BACKUP_VERSION) throw new Error('This backup was made by a newer version. Open the app online once to update it, then try again.');
  // Later backup versions convert older files here, before the days are read.
  let days: Day[];
  try { days = raw.days.map(d => normalizeDay(d)); } catch { throw new Error('This backup is damaged: a day has no valid date.'); }
  if (raw.signature != null && !isImageDataUrl(raw.signature)) throw new Error('This backup is damaged: the signature is not an image.');
  return {
    app: APP, version: raw.version, days,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    signature: (raw.signature as string | null) ?? null,
  };
}
/** Replaces all days. A backup without a signature leaves the one on the phone alone. */
export async function restoreBackup(store: Store, b: Backup) {
  const at = Date.parse(b.exportedAt);
  await store.replaceAll(b.days, { signature: b.signature ?? undefined, lastBackupAt: Number.isNaN(at) ? undefined : at });
}

export async function backupIsDue(store: Store, now = Date.now()): Promise<boolean> {
  const [last, first, snooze] = await Promise.all([
    store.getSetting('lastBackupAt'), store.getSetting('firstEntryAt'), store.getSetting('snoozeUntil')]);
  const since = last ?? first;
  return since !== undefined && now - since >= REMIND_AFTER && now >= (snooze ?? 0);
}
