/* Same IndexedDB database, version and stores as v1 — existing data opens as is. */
type Store = 'users' | 'products' | 'days' | 'months' | 'log' | 'meta' | 'trash';
let db: IDBDatabase, lost = false;
const p = <T,>(req: IDBRequest<T>) => new Promise<T>((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const DB = {
  open: () => new Promise<void>((res, rej) => {
    const r = indexedDB.open('ccsd_stock', 2);
    r.onupgradeneeded = () => {
      const d = r.result, mk = (n: Store, o: IDBObjectStoreParameters) => d.objectStoreNames.contains(n) ? null : d.createObjectStore(n, o);
      mk('users', { keyPath: 'username' }); mk('products', { keyPath: 'code' }); mk('days', { keyPath: 'date' }); mk('months', { keyPath: 'month' });
      mk('log', { keyPath: 'id', autoIncrement: true })?.createIndex('ts', 'ts');
      mk('meta', { keyPath: 'key' }); mk('trash', { keyPath: 'id' });
    };
    r.onsuccess = () => { db = r.result; db.onclose = () => { lost = true; }; db.onversionchange = () => { db.close(); lost = true; }; lost = false; res(); };
    r.onerror = () => rej(r.error);
  }),
  /** The system can close the connection (memory pressure, storage error). */
  lost: () => lost,
  get: <T,>(s: Store, k: IDBValidKey): Promise<T | undefined> => p(db.transaction(s).objectStore(s).get(k)),
  all: <T,>(s: Store): Promise<T[]> => p(db.transaction(s).objectStore(s).getAll()),
  put: (s: Store, v: unknown) => DB.putAll(s, [v]),
  /** All-or-nothing write; resolves only once the transaction is on disk. */
  putAll: (s: Store, vs: unknown[]) => new Promise<void>((res, rej) => {
    if (!vs.length) return res();
    const t = db.transaction(s, 'readwrite'), o = t.objectStore(s);
    for (const v of vs) o.put(v);
    t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }),
  delAll: (s: Store, ks: IDBValidKey[]) => new Promise<void>((res, rej) => {
    if (!ks.length) return res();
    const t = db.transaction(s, 'readwrite'), o = t.objectStore(s);
    for (const k of ks) o.delete(k);
    t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }),
  del: (s: Store, k: IDBValidKey) => DB.delAll(s, [k]),
  meta: async <T,>(k: string): Promise<T | undefined> => (await DB.get<{ v: T }>('meta', k))?.v,
  setMeta: (k: string, v: unknown) => DB.put('meta', { key: k, v }),
};
