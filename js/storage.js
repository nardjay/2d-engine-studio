/**
 * IndexedDB persistence for 2D Engine Studio projects.
 *
 * Two failure modes are handled explicitly, because both used to lose work:
 *
 *  1. **IndexedDB never opens** (strict private mode, blocked storage, no quota).
 *     The module then switches to an in-memory map *and stays there* — every
 *     read and write goes to the same place, so a project can never be written to
 *     memory and then read back from a stale IndexedDB copy.
 *  2. **A transaction aborts** (quota exceeded, eviction mid-write). `onabort` now
 *     rejects like `onerror` does; before, the promise just never settled and the
 *     autosave loop hung.
 *
 * `isPersistent()` tells the UI whether anything will survive a reload.
 */
const DB_NAME = '2dengine-studio';
const DB_VERSION = 1;
const STORE = 'projects';

let dbPromise = null;
let memory = null;          // set once, then used exclusively
let fallbackReason = null;

function useMemory(reason) {
  if (!memory) {
    memory = new Map();
    fallbackReason = String(reason || 'IndexedDB unavailable');
    console.warn('[storage] IndexedDB unavailable, using in-memory store:', fallbackReason);
  }
  return memory;
}

function openDB() {
  if (memory) return Promise.reject(new Error('in-memory mode: ' + fallbackReason));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB not supported')); return; }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab upgrading the schema must not block forever on our handle.
      db.onversionchange = () => { try { db.close(); } catch { /* already closed */ } dbPromise = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB blocked by another tab'));
  }).catch(error => {
    // useMemory() latches the WHOLE session into memory mode, so this reject is
    // final for the tab: every later read and write goes to the same map, and
    // clearing dbPromise cannot bring IndexedDB back for this session (openDB
    // rejects immediately once memory is set). It is cleared only so a fresh
    // page load starts with a clean attempt.
    useMemory(error && error.message);
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

/**
 * Read every project. A request error or a transaction abort both reject, so the
 * caller falls back instead of waiting for a promise that never settles.
 */
export async function listProjects() {
  if (memory) return Array.from(memory.values());
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      let t;
      try { t = db.transaction(STORE, 'readonly'); } catch (error) { reject(error); return; }
      const req = t.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
      t.onabort = () => reject(t.error || new Error('IndexedDB read aborted'));
    });
  } catch (error) {
    return Array.from(useMemory(error && error.message).values());
  }
}

export async function getProject(id) {
  if (memory) return memory.get(id) || null;
  try {
    const db = await openDB();
    const rows = await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readonly');
      const req = t.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
      t.onabort = () => reject(t.error || new Error('IndexedDB read aborted'));
    });
    return rows;
  } catch (error) {
    return useMemory(error && error.message).get(id) || null;
  }
}

export async function putProject(project) {
  let record;
  try {
    record = JSON.parse(JSON.stringify(project)); // also drops functions/proxies
  } catch (error) {
    console.warn('[storage] project could not be serialised:', error && error.message);
    return false;
  }
  if (!record || typeof record !== 'object') return false;
  if (memory) { memory.set(record.id, record); return false; }
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      let t;
      try { t = db.transaction(STORE, 'readwrite'); } catch (error) { reject(error); return; }
      t.objectStore(STORE).put(record);
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error || new Error('IndexedDB write failed'));
      t.onabort = () => reject(t.error || new Error('IndexedDB write aborted'));
    });
    return true;
  } catch (error) {
    // keep the write in memory so the session is not lost, and say so once
    useMemory(error && error.message).set(record.id, record);
    return false;
  }
}

export async function deleteProjectById(id) {
  if (memory) { memory.delete(id); return; }
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      let t;
      try { t = db.transaction(STORE, 'readwrite'); } catch (error) { reject(error); return; }
      t.objectStore(STORE).delete(id);
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error || new Error('IndexedDB delete failed'));
      t.onabort = () => reject(t.error || new Error('IndexedDB delete aborted'));
    });
  } catch (error) {
    useMemory(error && error.message).delete(id);
  }
}

/** True when writes will survive a reload. */
export function isPersistent() { return !memory; }

/** Why persistence is off, or null — for a "saves are not being kept" banner. */
export function storageWarning() {
  return memory ? 'Saves are kept in memory only this session (' + fallbackReason + '). Export your project to keep it.' : null;
}
