// Saves on the device: IndexedDB, the browser's own database. The season itself under its slot, and every game's box
// score on its own (so the season stays small to load). Nothing leaves the device. If the browser has no storage
// (a private window), the game still plays; it just cannot be continued later.
import type { BoxScore } from './box';
import type { Season } from './types';

const DB = 'simcfb', VERSION = 1;
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('saves')) d.createObjectStore('saves'); if (!d.objectStoreNames.contains('boxes')) d.createObjectStore('boxes'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode), req = fn(t.objectStore(store));
    t.oncomplete = () => res(req ? req.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
}
export async function saveSeason(s: Season) { s.saved = Date.now(); try { await tx('saves', 'readwrite', (st) => st.put(JSON.parse(JSON.stringify(s)), s.slot)); askPersist(); } catch (e) { console.warn('save failed', e); } }
export async function loadSeason(slot = 'season-1'): Promise<Season | null> { try { return ((await tx<Season>('saves', 'readonly', (st) => st.get(slot))) as Season) || null; } catch { return null; } }
export async function deleteSeason(slot = 'season-1') {
  try {
    await tx('saves', 'readwrite', (st) => st.delete(slot));
    await tx('boxes', 'readwrite', (st) => st.delete(IDBKeyRange.bound(slot + ':', slot + ':￿')));
  } catch { /* nothing to delete */ }
}
export async function saveBoxes(slot: string, boxes: BoxScore[]) {
  if (!boxes.length) return;
  try { await tx('boxes', 'readwrite', (st) => { for (const b of boxes) st.put(b, slot + ':' + b.id); }); } catch (e) { console.warn('box save failed', e); }
}
export async function loadBox(slot: string, id: string): Promise<BoxScore | null> { try { return ((await tx<BoxScore>('boxes', 'readonly', (st) => st.get(slot + ':' + id))) as BoxScore) || null; } catch { return null; } }
export async function loadBoxes(slot: string): Promise<BoxScore[]> {
  try { return ((await tx<BoxScore[]>('boxes', 'readonly', (st) => st.getAll(IDBKeyRange.bound(slot + ':', slot + ':￿')))) as BoxScore[]) || []; } catch { return []; }
}
/** Asks the browser to keep this site's storage (not wipe it when space runs low). Installed apps get it anyway. */
let asked = false;
function askPersist() { if (asked) return; asked = true; try { navigator.storage?.persist?.(); } catch { /* not offered */ } }
