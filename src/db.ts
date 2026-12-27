export const DB_NAME = 'daily-planner';
export type Migration = (db: IDBDatabase, tx: IDBTransaction) => void;

/**
 * One entry per database version, in order. NEVER edit or remove one that has shipped:
 * add a new one at the end. A phone on any older version runs just the steps it is missing,
 * and if a step throws, the browser rolls the whole upgrade back and the old data is kept.
 */
export const MIGRATIONS: Migration[] = [
  // v1: one record per day, plus key/value settings (signature, backup dates)
  db => {
    db.createObjectStore('days', { keyPath: 'date' });
    db.createObjectStore('settings', { keyPath: 'key' });
  },
];

export class Database {
  private conn: Promise<IDBDatabase> | null = null;
  constructor(private name = DB_NAME, private migrations = MIGRATIONS) {}

  private open(): Promise<IDBDatabase> {
    return this.conn ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.name, this.migrations.length);
      req.onupgradeneeded = e => {
        for (let v = e.oldVersion; v < this.migrations.length; v++) this.migrations[v](req.result, req.transaction!);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); this.conn = null; };
        db.onclose = () => { this.conn = null; };
        resolve(db);
      };
      req.onerror = () => { this.conn = null; reject(req.error); };
    });
  }

  /** Runs `work` in one transaction and resolves once it is committed: all of it is saved, or none. */
  async run<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
    try {
      return await this.attempt(mode, work);
    } catch (err) {
      // iOS can drop the connection while the app is in the background: reconnect and try once more.
      if (!['InvalidStateError', 'UnknownError', 'AbortError'].includes((err as Error)?.name)) throw err;
      this.close();
      return this.attempt(mode, work);
    }
  }
  private async attempt<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['days', 'settings'], mode, { durability: 'strict' });
      let req: IDBRequest<T> | void;
      tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
      tx.onabort = tx.onerror = () => reject(tx.error ?? new DOMException('Transaction failed', 'AbortError'));
      req = work(tx);
    });
  }
  close() { this.conn?.then(db => db.close(), () => {}); this.conn = null; }
}
