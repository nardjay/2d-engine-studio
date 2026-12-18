import { Dashboard } from './dashboard.js';
import { Editor } from './editor/editor.js';
import { getProject } from './storage.js';
import { normalizeProject } from './model.js';
import { GameRuntime } from './runtime/runtime.js';
import { toast } from './ui.js';

/** Example names are file names: lowercase, digits and dashes only. */
const EXAMPLE_SLUG = /^[a-z0-9][a-z0-9-]{0,40}$/;

/**
 * fetch() that works the same in a browser, under a base URL (GitHub Pages
 * subpaths) and in the jsdom check tools, where the global fetch has no base.
 */
function fetchText(url, options) {
  const absolute = new URL(url, document.baseURI).href;
  return (typeof window !== 'undefined' && window.fetch ? window.fetch : fetch)(absolute, options);
}

class App {
  constructor() {
    this.purgeLegacyStorage();
    this.dashboardEl = document.getElementById('dashboard');
    this.editorEl = document.getElementById('editor');
    this.dashboard = new Dashboard(this.dashboardEl, this);
    this.editor = new Editor(this.editorEl, this);
    window.__app = this; // debug handle for automation
  }

  // One-time cleanup: the app was internally named "clicker-studio" during
  // development. Remove those old records so renamed keys start fresh and no
  // stale dev data lingers in anyone's browser.
  purgeLegacyStorage() {
    try { indexedDB.deleteDatabase('clicker-studio'); } catch { /* fine */ }
    try {
      for (const k of Object.keys(localStorage)) {
        if (k === 'clicker-studio' || k.startsWith('clicker-studio:')) localStorage.removeItem(k);
      }
    } catch { /* fine */ }
  }

  /**
   * `?example=sky-hop` opens a showcase game from `examples/` — the gallery's
   * "one click" path. `&play=1` drops straight into Play, and `&embed=1` mounts
   * only the runtime, which is what the gallery's live preview iframe uses.
   */
  async openExample(slug, params) {
    if (!EXAMPLE_SLUG.test(String(slug || ''))) {
      toast('That example name is not valid.', 'warn');
      return false;
    }
    let raw;
    try {
      const response = await fetchText(`examples/${slug}.json`, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      raw = await response.json();
    } catch (error) {
      // github.io serves the repo root, so a missing file is almost always a typo
      toast(`Could not load the "${slug}" example (${error && error.message ? error.message : error}).`, 'error', 5000);
      console.warn('[2dengine-studio] example load failed:', error);
      return false;
    }
    const project = normalizeProject(raw);
    project.id = `proj_example_${slug}`; // stable id: re-opening refreshes the same copy
    project.name = project.name || slug;
    if (params.get('embed') === '1') {
      this.embed(project);
      return true;
    }
    this.openEditor(project);
    if (params.get('play') === '1') this.editor.play(false);
    return true;
  }

  /**
   * Bare runtime, no editor chrome — what the gallery's preview iframe loads.
   * The editor's Play button mounts this same class, so the preview is the real
   * thing, not a video.
   */
  embed(project) {
    document.body.classList.add('embed-mode');
    this.dashboard.hide();
    this.editor.close();
    const host = document.getElementById('editor');
    host.classList.remove('hidden');
    host.textContent = '';
    host.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#0a0d14';
    this.embedded = new GameRuntime(project);
    this.embedded.mount(host);
    // fit the stage to whatever box the iframe got; no scrolling, no clipping
    this.fitEmbedded = () => {
      if (!this.embedded || !this.embedded.stage) return;
      const w = window.innerWidth || project.settings.width;
      const h = window.innerHeight || project.settings.height;
      const scale = Math.max(0.2, Math.min(w / project.settings.width, h / project.settings.height, 1));
      this.embedded.stage.style.transformOrigin = 'center';
      this.embedded.stage.style.transform = `scale(${scale})`;
    };
    window.addEventListener('resize', this.fitEmbedded);
    this.fitEmbedded();
  }

  async start() {
    let params;
    try { params = new URLSearchParams(window.location.search); } catch { params = new URLSearchParams(''); }
    if (params.get('example') && await this.openExample(params.get('example'), params)) return;
    // Session restore: if the user refreshes inside the editor, reopen that project
    let lastId = null;
    try { lastId = localStorage.getItem('2dengine-studio:lastProject'); } catch { /* storage is optional */ }
    // "undefined"/"null" strings are what older builds stored when the id was
    // written before normalisation had generated one — treat them as no id.
    if (lastId && lastId !== 'undefined' && lastId !== 'null') {
      try {
        const record = await getProject(lastId);
        if (record) {
          this.dashboard.hide();
          this.editor.open(normalizeProject(record));
          return;
        }
      } catch { /* fall through to dashboard */ }
      try { localStorage.removeItem('2dengine-studio:lastProject'); } catch { /* storage is optional */ }
    }
    await this.dashboard.show();
  }

  openEditor(project) {
    // Normalise first: the session-restore key must name a real project id.
    // Older builds stored project.id before normalisation generated one, which
    // wrote the literal string "undefined" and silently killed session restore.
    const normalized = normalizeProject(project);
    try {
      if (normalized.id) localStorage.setItem('2dengine-studio:lastProject', normalized.id);
    } catch { /* full storage is non-fatal */ }
    this.dashboard.hide();
    this.editor.open(normalized);
  }

  showDashboard() {
    try { localStorage.removeItem('2dengine-studio:lastProject'); } catch { /* non-fatal */ }
    this.editor.close();
    this.dashboard.show();
  }
}

const app = new App();
/** The splash lives in index.html; remove it even if that page's inline
    supervisor never ran (belt and braces — a splash that hides a working app is
    just another blank page). */
function finishBoot() {
  window.__bootOk?.();
  document.getElementById('boot-splash')?.remove();
}
app.start()
  .then(finishBoot)
  .catch(error => {
    console.error('[2dengine-studio] startup failed', error);
    // A blank page is never an acceptable failure report — index.html renders it.
    document.getElementById('boot-splash')?.remove();
    window.__bootFail?.('The studio failed to start', String((error && error.message) || error));
    if (!window.__bootFail) document.body.insertAdjacentHTML('afterbegin',
      '<div class="boot-error"><h2>The studio failed to start</h2><p class="boot-detail">'
      + String((error && error.message) || error).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))
      + '</p></div>');
  });

// Surface unexpected errors in the console without killing the app.
window.addEventListener('error', e => console.error('[2dengine-studio]', e.error || e.message));
window.addEventListener('unhandledrejection', e => console.error('[2dengine-studio] unhandled', e.reason));

// ── The Rumor (easter egg) ─────────────────────────────────────────────
// Konami code anywhere in the app unlocks the 3D showcase. The engine's
// rotX/rotY/z object properties are the real feature; this is the reward.
(() => {
  const CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let idx = 0;
  window.addEventListener('keydown', e => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    idx = key === CODE[idx] ? idx + 1 : (key === CODE[0] ? 1 : 0);
    if (idx === CODE.length) { idx = 0; showSecret3D(); }
  });
  function showSecret3D() {
    if (document.getElementById('secret3d-overlay')) return;
    try { localStorage.setItem('2dengine-studio:secret3d', 'unlocked'); } catch { /* private mode */ }
    const faces = [
      ['2D', 'translateZ(90px)'], ['ENGINE', 'rotateY(180deg) translateZ(90px)'],
      ['3D', 'rotateY(90deg) translateZ(90px)'], ['STUDIO', 'rotateY(-90deg) translateZ(90px)'],
      ['rotX', 'rotateX(90deg) translateZ(90px)'], ['rotY', 'rotateX(-90deg) translateZ(90px)'],
    ];
    const wrap = document.createElement('div');
    wrap.id = 'secret3d-overlay';
    const scene = document.createElement('div');
    scene.className = 'secret3d-scene';
    const cube = document.createElement('div');
    cube.className = 'secret3d-cube';
    for (const [label, transform] of faces) {
      const f = document.createElement('div');
      f.className = 'secret3d-face';
      f.style.transform = transform;
      f.textContent = label;
      cube.append(f);
    }
    scene.append(cube);
    const title = document.createElement('div');
    title.className = 'secret3d-title';
    title.textContent = '🧊 SECRET 3D MODE — you found the rumor';
    const sub = document.createElement('div');
    sub.className = 'secret3d-sub';
    sub.innerHTML = 'This cube is pure CSS 3D — and so is every object in the engine.<br>' +
      'Open the Inspector on any object and set <b>rotX</b>, <b>rotY</b> or <b>z</b> to spin it in real space.<br>' +
      'The Handbook has the full story: docs → Electives → The Rumor.';
    const btn = document.createElement('button');
    btn.className = 'secret3d-close';
    btn.textContent = 'Back to class';
    btn.addEventListener('click', () => wrap.remove());
    wrap.append(scene, title, sub, btn);
    document.body.append(wrap);
    // little confetti of spinning mini-cubes
    for (let i = 0; i < 12; i++) {
      const spark = document.createElement('div');
      spark.className = 'secret3d-spark';
      spark.textContent = ['✦', '✧', '◆'][i % 3];
      spark.style.left = (8 + Math.random() * 84) + '%';
      spark.style.animationDelay = (Math.random() * 2) + 's';
      spark.style.animationDuration = (2.5 + Math.random() * 2.5) + 's';
      wrap.append(spark);
    }
  }
})();