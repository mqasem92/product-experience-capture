/**
 * Local storage of recordings (IndexedDB, this extension only). Every record key starts with the recording id, so a
 * recording can be listed or discarded as a whole. Binary content is stored as Blobs, never Base64.
 *
 *   recordings  [rec]         { rec, title, name?, host, started, stopped, ms, saved?, without?, outdated?, interrupted?, full?, … }
 *   visits      [rec, id]     one snapshot event: state hash, action, timing
 *   states      [rec, sha]    gzip of a DOM tree
 *   resources   [rec, key]    one referenced file or stylesheet: { url (redacted), status, sha, mime, bytes, error }
 *   blobs       [rec, sha]    file bytes
 *   marks       [rec, id]     what the author pointed at: { visit, scope, target, note }
 */
const STORES = ['recordings', 'visits', 'states', 'resources', 'blobs', 'marks'];
let opening;

function open() {
  return (opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('pxc', 2);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; resolve(r.result); };
    r.onerror = () => { opening = null; reject(r.error); };
  }));
}
async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode), req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req && req.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}
const range = rec => IDBKeyRange.bound([rec], [rec, []]);

/** the computer has no room left */
export const isFull = e => !!e && e.name === 'QuotaExceededError';
export const put = (store, key, value) => tx(store, 'readwrite', s => s.put(value, key));
export const get = (store, key) => tx(store, 'readonly', s => s.get(key));
export const has = async (store, key) => (await tx(store, 'readonly', s => s.count(key))) > 0;
export const all = (store, rec) => tx(store, 'readonly', s => s.getAll(range(rec)));
export const list = store => tx(store, 'readonly', s => s.getAll());
export const remove = (store, key) => tx(store, 'readwrite', s => s.delete(key));
export const update = (store, key, fn) => open().then(db => new Promise((resolve, reject) => {
  const t = db.transaction(store, 'readwrite'), s = t.objectStore(store), r = s.get(key);
  let out; r.onsuccess = () => { out = fn(r.result); if (out !== undefined) s.put(out, key); };
  t.oncomplete = () => resolve(out); t.onerror = t.onabort = () => reject(t.error);
}));
export async function discard(rec) { for (const s of STORES) await tx(s, 'readwrite', o => o.delete(range(rec))); }
