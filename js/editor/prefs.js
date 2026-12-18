/**
 * prefs.js — editor preferences, stored once per browser (not per project).
 *
 * These are the "how do I like working" settings: how often it autosaves, how far
 * a duplicate is offset, whether deleting asks first. They are deliberately NOT in
 * `project.settings` — that object travels into the exported game, and a preference
 * about the editor must never change the game a player runs.
 *
 * Every entry declares its own default and parser, so a hand-edited or stale
 * localStorage value cannot put the editor in a state the UI cannot show.
 */
const STORE_KEY = '2dengine-studio:prefs';

/** name → { def, min?, max?, kind: 'number'|'bool' } */
export const PREF_DEFS = {
  autosaveSeconds: { kind: 'number', def: 4, min: 2, max: 120, label: 'Autosave every', unit: 's' },
  undoDepth: { kind: 'number', def: 60, min: 10, max: 500, label: 'Undo steps kept' },
  zoomStep: { kind: 'number', def: 25, min: 5, max: 200, label: 'Zoom step', unit: '%' },
  defaultZoom: { kind: 'number', def: 0, min: 0, max: 800, label: 'Zoom on open', unit: '% (0 = fit)' },
  duplicateOffset: { kind: 'number', def: 20, min: 0, max: 400, label: 'Duplicate/paste offset', unit: 'px' },
  confirmDelete: { kind: 'bool', def: true, label: 'Ask before deleting objects' },
  hitboxesOnOpen: { kind: 'bool', def: false, label: 'Show hitboxes when a project opens' },
  wheelZoom: { kind: 'bool', def: true, label: 'Mouse wheel zooms the canvas' },
  // v3.15: Play-mode helpers used to be on with no way to turn them off. They are
  // preferences (not project settings) because they are about *editing*, and a
  // preference must never change the game a player gets.
  liveHud: { kind: 'bool', def: true, label: 'Play: show the live HUD (fps, objects, time)' },
  debugPanel: { kind: 'bool', def: true, label: 'Play: show the Debug panel (breakpoints, watch, signals)' },
  playFeedback: { kind: 'bool', def: true, label: 'Play: log clicks and fired events to the console' },
  errorBar: { kind: 'bool', def: true, label: 'Play: show script errors in an on-screen bar' },
  hitboxesInPlay: { kind: 'bool', def: false, label: 'Play: start with hitboxes visible' },
};

let cache = null;

const clampPref = (name, value) => {
  const def = PREF_DEFS[name];
  if (!def) return value;
  if (def.kind === 'bool') return value === true || value === 'true';
  const n = Number(value);
  if (!Number.isFinite(n)) return def.def;
  return Math.min(def.max ?? n, Math.max(def.min ?? n, n));
};

function readStore() {
  if (cache) return cache;
  cache = {};
  for (const [name, def] of Object.entries(PREF_DEFS)) cache[name] = def.def;
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    for (const [name, value] of Object.entries(raw || {})) {
      if (name in PREF_DEFS) cache[name] = clampPref(name, value);
    }
  } catch { /* a corrupt or blocked localStorage just means defaults */ }
  return cache;
}

/** Current value of one preference. */
export function getPref(name) {
  const store = readStore();
  return name in store ? store[name] : PREF_DEFS[name]?.def;
}

/** Write one preference (clamped) and persist. Returns the stored value. */
export function setPref(name, value) {
  if (!(name in PREF_DEFS)) return value;
  const store = readStore();
  store[name] = clampPref(name, value);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* storage is optional */ }
  return store[name];
}

/** Every preference, defaults filled in — what the settings dialog renders. */
export function allPrefs() {
  return { ...readStore() };
}

/** Back to defaults (used by the Reset button in the settings dialog). */
export function resetPrefs() {
  cache = {};
  for (const [name, def] of Object.entries(PREF_DEFS)) cache[name] = def.def;
  try { localStorage.removeItem(STORE_KEY); } catch { /* fine */ }
  return allPrefs();
}

/** Test hook: forget the cache so a fresh read hits localStorage again. */
export function _forgetPrefsCache() {
  cache = null;
}
