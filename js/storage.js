/**
 * Persistence for 2D Engine Studio projects, in three tiers.
 *
 * The tier is latched on first use and every read and write then goes to the
 * same place, so a project can never be written to one store and read back from
 * another, stale one.
 *
 *  1. **IndexedDB** — full durability.
 *  2. **localStorage** (`2dengine-studio:projects`, a JSON array) — used when
 *     IndexedDB cannot open (Firefox private mode, blocked third-party storage,
 *     no quota). Saves survive a page reload; in private windows they last until
 *     the session ends. When IndexedDB opens on a later visit, records saved to
 *     localStorage are recovered into it before anything else.
 *  3. **memory** — last resort when localStorage is also unavailable. Reads and
 *     writes stay consistent for the session, but nothing survives a reload;
 *     `isPersistent()` is false and `storageWarning()` tells the UI to say so.
 *
 * `putProject()` reports where the write landed: `true` (IndexedDB), `'local'`,
 * or `'memory'`; `false` means the project could not be serialised at all.
 */
const DB_NAME = '2dengine-studio';
const DB_VERSION = 1;
const STORE = 'projects';
const LS_KEY = '2dengine-studio:projects';

let dbPromise = null;
let tier = null;        // 'idb' | 'local' | 'memory' — latched on first use
let localMap = null;    // backing store for the localStorage tier
let fallbackReason = null;

/* ------------------------------------------------------------------ tiers */

function useLocal(reason) {
  if (tier !== 'local') {
    tier = 'local';
    fallbackReason = String(reason || 'IndexedDB unavailable');
    if (!localMap) {
      localMap = new Map();
      try {
        const raw = localStorage.getItem(LS_KEY);
        for (const rec of JSON.parse(raw || '[]')) if (rec && rec.id) localMap.set(rec.id, rec);
      } catch { /* corrupted or unreadable: start clean */ }
    }
    console.warn('[storage] using localStorage (IndexedDB unavailable):', fallbackReason);
  }
  return localMap;
}

function useMemory(reason) {
  if (tier !== 'memory') {
    tier = 'memory';
    fallbackReason = String(reason || 'browser storage unavailable');
    if (!localMap) localMap = new Map(); // memory tier reuses the map shape
    console.warn('[storage] using in-memory store (no browser storage):', fallbackReason);
  }
  return localMap;
}

function localWrite() {
  if (tier !== 'local') return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(Array.from(localMap.values())));
  } catch (error) {
    // quota exceeded or storage revoked mid-session: keep the session in memory
    useMemory(error && error.message);
  }
}

/** Try localStorage; return its map or null when that tier is unusable too. */
function tryLocal(reason) {
  try {
    localStorage.setItem(LS_KEY + ':probe', '1');
    localStorage.removeItem(LS_KEY + ':probe');
    return useLocal(reason);
  } catch (error) {
    useMemory(error && error.message);
    return null;
  }
}

function openDB() {
  if (tier === 'memory') return Promise.reject(new Error('in-memory mode: ' + fallbackReason));
  if (tier === 'local') return Promise.reject(new Error('localStorage mode: ' + fallbackReason));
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
    // The failure latches a fallback tier for the rest of the session: every
    // later read and write goes to the same place. dbPromise is cleared only so
    // a fresh page load starts with a clean attempt.
    tryLocal(error && error.message);
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

/**
 * Records saved to localStorage during a storage-blocked session are recovered
 * into IndexedDB the first time it opens again. Runs once per page load.
 */
let recoveryDone = false;
async function recoverFromLocal(db) {
  if (recoveryDone) return;
  recoveryDone = true;
  let records = [];
  try { records = JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return; }
  if (!records.length) return;
  try {
    await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      const store = t.objectStore(STORE);
      for (const rec of records) if (rec && rec.id) store.put(rec);
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
    localStorage.removeItem(LS_KEY);
    console.info(`[storage] recovered ${records.length} project(s) saved while browser storage was unavailable`);
  } catch { /* keep the localStorage copy; a later visit can try again */ }
}

/* ------------------------------------------------------------------- CRUD */

/** Read every project. A request error or a transaction abort both reject. */
export async function listProjects() {
  if (tier === 'memory' || tier === 'local') return Array.from((localMap || new Map()).values());
  try {
    const db = await openDB();
    await recoverFromLocal(db);
    return await new Promise((resolve, reject) => {
      let t;
      try { t = db.transaction(STORE, 'readonly'); } catch (error) { reject(error); return; }
      const req = t.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
      t.onabort = () => reject(t.error || new Error('IndexedDB read aborted'));
    });
  } catch (error) {
    return Array.from((localMap || useLocal(error && error.message)).values());
  }
}

export async function getProject(id) {
  if (tier === 'memory' || tier === 'local') return (localMap || new Map()).get(id) || null;
  try {
    const db = await openDB();
    await recoverFromLocal(db);
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readonly');
      const req = t.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
      t.onabort = () => reject(t.error || new Error('IndexedDB read aborted'));
    });
  } catch (error) {
    return (localMap || useLocal(error && error.message)).get(id) || null;
  }
}

/**
 * Persist a project. Returns where it landed: `true` (IndexedDB), `'local'`,
 * `'memory'`, or `false` when the project cannot be serialised at all.
 */
export async function putProject(project) {
  let record;
  try {
    record = JSON.parse(JSON.stringify(project)); // also drops functions/proxies
  } catch (error) {
    console.warn('[storage] project could not be serialised:', error && error.message);
    return false;
  }
  if (!record || typeof record !== 'object') return false;
  if (tier === 'memory') { localMap.set(record.id, record); return 'memory'; }
  if (tier === 'local') { localMap.set(record.id, record); localWrite(); return tier === 'local' ? 'local' : 'memory'; }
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
    // keep the write in the fallback tier so the session is not lost
    const map = localMap || tryLocal(error && error.message) || useMemory(error && error.message);
    map.set(record.id, record);
    if (tier === 'local') { localWrite(); return tier === 'local' ? 'local' : 'memory'; }
    return 'memory';
  }
}

export async function deleteProjectById(id) {
  if (tier === 'memory' || tier === 'local') {
    (localMap || new Map()).delete(id);
    if (tier === 'local') localWrite();
    return;
  }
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
    const map = localMap || tryLocal(error && error.message) || useMemory(error && error.message);
    map.delete(id);
    if (tier === 'local') localWrite();
  }
}

/** True when writes will survive a page reload. */
export function isPersistent() { return tier !== 'memory'; }

/** Why persistence is degraded, or null — for a "saves are not being kept" banner. */
export function storageWarning() {
  if (tier === 'memory') {
    return 'Saves are kept in memory only this session (' + fallbackReason + '). They disappear when this tab closes — export your project to keep it.';
  }
  if (tier === 'local') {
    return 'The browser database is unavailable (' + fallbackReason + '), so saves go to local storage. They survive reloads but may end with this session — export your project to keep it.';
  }
  return null;
}
