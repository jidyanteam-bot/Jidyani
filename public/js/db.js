/* IndexedDB data layer — all data stays on the device */
const DB = (() => {
  const NAME = 'marketing_pro_db';
  const VERSION = 2;
  const STORES = {
    users: ['username', 'role'],
    coupons: ['code', 'marketerId', 'campaignId'],
    customers: ['marketerId', 'phone'],
    orders: ['marketerId', 'couponId', 'customerId', 'createdAt'],
    payouts: ['marketerId'],
    campaigns: [],
    products: ['supplierId'],
    stockMoves: ['productId'],
    meta: []
  };
  let db = null;

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const [store, indexes] of Object.entries(STORES)) {
          if (d.objectStoreNames.contains(store)) continue;
          const os = d.createObjectStore(store, { keyPath: 'id' });
          indexes.forEach(ix => os.createIndex(ix, ix, { unique: ix === 'username' || ix === 'code' }));
        }
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }
  function tx(store, mode = 'readonly') { return db.transaction(store, mode).objectStore(store); }
  const wrap = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  return {
    STORES: Object.keys(STORES),
    open,
    all: store => wrap(tx(store).getAll()),
    get: (store, id) => wrap(tx(store).get(id)),
    put: (store, obj) => wrap(tx(store, 'readwrite').put(obj)),
    del: (store, id) => wrap(tx(store, 'readwrite').delete(id)),
    clear: store => wrap(tx(store, 'readwrite').clear()),
    bulkPut(store, arr) {
      return new Promise((res, rej) => {
        const t = db.transaction(store, 'readwrite');
        const os = t.objectStore(store);
        arr.forEach(o => os.put(o));
        t.oncomplete = () => res();
        t.onerror = () => rej(t.error);
      });
    },
    async clearAll() { for (const s of Object.keys(STORES)) await this.clear(s); },
    async exportAll() {
      const out = { app: 'marketing-pro', version: VERSION, exportedAt: new Date().toISOString(), data: {} };
      for (const s of Object.keys(STORES)) out.data[s] = await this.all(s);
      return out;
    },
    async importAll(json) {
      if (!json || !json.data || json.app !== 'marketing-pro') throw new Error('invalid');
      await this.clearAll();
      for (const s of Object.keys(STORES)) if (Array.isArray(json.data[s])) await this.bulkPut(s, json.data[s]);
    }
  };
})();
