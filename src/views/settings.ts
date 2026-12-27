import { backupFileName, createBackup, parseBackup, restoreBackup, type Backup } from '../backup';
import { ask, bar, h } from '../dom';
import { isHomeScreenApp, offline } from '../offline';
import type { Store } from '../store';

const niceDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const count = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** Opens the iOS share sheet with the backup file. Returns false if it was cancelled. */
export async function shareBackup(store: Store): Promise<boolean> {
  const json = JSON.stringify(await createBackup(store));
  const name = backupFileName();
  const file = ['application/json', 'text/plain'].map(type => new File([json], name, { type }))
    .find(f => navigator.canShare?.({ files: [f] }));
  if (file) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return false;
      if ((err as Error).name !== 'NotAllowedError') throw err;
      // Safari wants a fresh tap if preparing the file took too long.
      if (!await ask('Your backup is ready.', 'Share it')) return false;
      try { await navigator.share({ files: [file] }); } catch (e) { if ((e as Error).name === 'AbortError') return false; throw e; }
    }
  } else {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  await store.setSetting('lastBackupAt', Date.now());
  return true;
}

/** Shrinks the picked picture and turns it into a data URL kept in IndexedDB. */
async function readSignature(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

export async function settingsView(store: Store, close: () => void, refresh: () => void): Promise<HTMLElement> {
  const [signature, last, days, persisted] = await Promise.all([
    store.getSetting('signature'), store.getSetting('lastBackupAt'), store.allDays(),
    navigator.storage?.persisted?.().catch(() => false) ?? false]);

  const status = h('p', { cls: 'status', role: 'status' });
  const attempt = (work: () => Promise<void>) => async () => {
    status.textContent = '';
    try { await work(); } catch (err) { status.textContent = (err as Error).message || 'Something went wrong. Nothing was changed.'; }
  };
  const picker = (accept: string, use: (f: File) => Promise<void>) => {
    const input = h('input', { type: 'file', accept, hidden: true });
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      if (f) void attempt(() => use(f))().then(() => { input.value = ''; });
    });
    return input;
  };
  const sigInput = picker('image/*', async f => {
    let data: string;
    try { data = await readSignature(f); } catch { throw new Error('That picture could not be opened. Try a PNG or JPEG.'); }
    await store.setSetting('signature', data);
    refresh();
  });
  const importInput = picker('.json,application/json', async f => {
    const b: Backup = parseBackup(await f.text());
    const made = Date.parse(b.exportedAt);
    const from = Number.isNaN(made) ? '' : ` from ${niceDate(made)}`;
    const now = (await store.allDays()).length;
    const sig = b.signature && signature ? ' Your signature will be replaced too.' : '';
    if (!await ask(`This backup${from} has ${count(b.days.length)} of entries. Importing it replaces everything in the planner now (${count(now)}).${sig} This can't be undone.`, 'Replace')) return;
    await restoreBackup(store, b);
    refresh();
  });

  return h('div', { cls: 'settings' },
    h('header', { cls: 'cal-head' }, h('h1', {}, 'Settings'), h('button', { cls: 'year-link', onclick: close }, 'Done')),
    status,
    bar('BACKUP'),
    h('p', {}, last ? `Last backup: ${niceDate(last)}.` : 'No backup yet.', ` ${count(days.length)} with entries.`),
    h('div', { cls: 'actions' },
      h('button', { cls: 'btn primary', onclick: attempt(async () => { if (await shareBackup(store)) refresh(); }) }, 'Export backup'),
      h('button', { cls: 'btn', onclick: () => importInput.click() }, 'Import backup'), importInput),
    h('p', { cls: 'hint' }, 'In the share sheet, choose Save to Files. Deleting the app deletes its entries, and only a backup can bring them back.'),
    bar('SIGNATURE'),
    signature ? h('img', { cls: 'signature-preview', src: signature, alt: 'My signature' }) : h('p', {}, 'No signature yet.'),
    h('div', { cls: 'actions' },
      h('button', { cls: 'btn', onclick: () => sigInput.click() }, signature ? 'Change picture' : 'Choose picture'), sigInput,
      signature && h('button', { cls: 'btn', onclick: attempt(async () => {
        if (await ask('Remove your signature from this phone?', 'Remove')) { await store.setSetting('signature', undefined); refresh(); }
      }) }, 'Remove')),
    h('p', { cls: 'hint' }, 'Kept only on this phone and in your backups. It is never uploaded.'),
    bar('OFFLINE'),
    h('p', { cls: 'offline-status' }, offline.status === 'ready' ? 'Ready: the planner opens without a connection.'
      : offline.status === 'preparing' ? 'Being saved for offline use. Keep the planner open and stay online.'
      : `Not ready yet. ${offline.reason}`),
    h('p', { cls: 'hint' }, isHomeScreenApp() ? 'You are in the Home Screen app.' : 'You are in the browser, not the Home Screen app. Write only in the Home Screen app.'),
    bar('STORAGE'),
    h('p', {}, persisted ? 'Protected: iOS will not clear your entries to free up space.' : 'Saved on this phone. iOS has not confirmed protected storage, so keep regular backups.'));
}
