/**
 * Standalone HTML export: bundles the project JSON + a minified runtime
 * (render.js + runtime.js + model/util deps as ES modules via importmap is not
 * possible offline, so we inline the actual source files fetched at export time).
 */
/**
 * The cache-buster index.html uses, so an export bundles the same engine revision
 * the studio is running. Without it a stale cached module could be inlined.
 */
async function engineVersion() {
  try {
    const res = await fetch('index.html', { cache: 'no-store' });
    if (!res.ok) return '';
    const match = (await res.text()).match(/js\/main\.js\?v=(\d+)/);
    return match ? match[1] : '';
  } catch {
    return '';
  }
}

async function fetchEngineSources() {
  // Order matters: these are concatenated into one classic script, so a module
  // must appear before its importer. runtime.js is the orchestrator and goes last.
  const files = {
    dom: 'js/dom.js',
    util: 'js/util.js',
    hitbox: 'js/hitboxes.js',
    icons: 'js/icons.js',
    objectKinds: 'js/object-kinds.js',
    zones: 'js/runtime/zones.js',
    renderKinds: 'js/render-kinds.js',
    render: 'js/render.js',
    model: 'js/model.js',
    constants: 'js/runtime/constants.js',
    physics: 'js/runtime/physics.js',
    collision: 'js/runtime/collision.js',
    camera: 'js/runtime/camera.js',
    timers: 'js/runtime/timers.js',
    animation: 'js/runtime/animation.js',
    particles: 'js/runtime/particles.js',
    debugger: 'js/runtime/debugger.js',
    api: 'js/runtime/api.js',
    signals: 'js/runtime/signals.js',
    luac: 'js/runtime/luac.js',
    runtime: 'js/runtime/runtime.js',
  };
  const out = {};
  const version = await engineVersion();
  for (const [k, path] of Object.entries(files)) {
    const res = await fetch(version ? `${path}?v=${version}` : path, { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not read ' + path + ' (' + res.status + ')');
    out[k] = stripModuleSyntax(await res.text());
  }
  return out;
}

/**
 * Turn an ES module into a classic script: drop the imports, drop re-exports,
 * drop the `export` keyword, keep everything else byte-for-byte.
 *
 * This is a line scanner rather than a bag of regexes because the regexes were
 * wrong in ways that produced broken exports: a multi-line `import {` survived, and
 * `export { a, b };` became a bare `{ a, b };` (a syntax error). Comments are left
 * alone on purpose — stripping `/* … *\/` with a regex could eat a template literal
 * that happens to start a line with those characters.
 */
function stripModuleSyntax(src) {
  const lines = src.split('\n');
  const out = [];
  let inImport = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (inImport) {
      if (/^(?:\}|[\w*{}\s,]+\}?)\s*from\s*['"][^'"]+['"]\s*;?$/.test(trimmed) || /^['"][^'"]+['"]\s*;?$/.test(trimmed)) {
        inImport = false;
      }
      continue;
    }
    if (/^import\s+['"]/.test(trimmed)) continue;                 // side-effect import
    if (/^import\s/.test(trimmed)) {
      if (!/from\s*['"][^'"]+['"]\s*;?$/.test(trimmed) && !/^import\s*\(/.test(trimmed)) inImport = true;
      continue;
    }
    if (/^export\s*\{/.test(trimmed) || /^export\s*\*/.test(trimmed)) continue; // re-exports
    if (/^export\s+default\s+/.test(trimmed)) { out.push(line.replace(/^(\s*)export\s+default\s+/, '$1')); continue; }
    if (/^export\s+/.test(trimmed)) { out.push(line.replace(/^(\s*)export\s+/, '$1')); continue; }
    out.push(line);
  }
  return out.join('\n').replace(/^[ \t]+$/gm, '').replace(/\n{3,}/g, '\n');
}


export async function exportProjectHTML(project) {
  const sources = await fetchEngineSources();
  const data = JSON.stringify(stripForExport(project)).replace(/</g, '\\u003c');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHTML(project.name)}</title>
<style>
${EXPORT_CSS}
</style>
</head>
<body>
<div id="game-root"></div>
<div id="tap-to-start">▶ ${escapeHTML(project.name)} — click to start</div>
<script>
"use strict";
/* ============ inlined engine (2D Engine Studio export) ============ */
${sources.dom}
${sources.util}
${sources.hitbox}
${sources.icons}
${sources.objectKinds}
${sources.zones}
${sources.renderKinds}
${sources.render}
${sources.model}
${sources.constants}
${sources.physics}
${sources.collision}
${sources.camera}
${sources.timers}
${sources.animation}
${sources.particles}
${sources.debugger}
${sources.signals}
${sources.api}

${sources.luac}
${sources.runtime}
/* ============ game data ============ */
const PROJECT = ${data};
/* ============ boot ============ */
(function boot() {
  const overlay = document.getElementById('tap-to-start');
  const root = document.getElementById('game-root');
  function start() {
    overlay.remove();
    const normalized = normalizeProject(PROJECT);
    const runtime = new GameRuntime(normalized, {
      onError: err => console.error('[game]', err.message || err),
      onScene: fit,
    });
    let currentWidth = normalized.settings.width;
    let currentHeight = normalized.settings.height;
    function fit() {
      const start = normalized.settings.startScene || (normalized.scenes?.[0]?.name) || 'main';
      const scene = (normalized.scenes || []).find(s => s.name === (runtime._scene || start)) ||
        (normalized.scenes || []).find(s => s.name.toLowerCase() === String(runtime._scene || start).toLowerCase());
      currentWidth = scene?.width || normalized.settings.width;
      currentHeight = scene?.height || normalized.settings.height;
      const scale = Math.min(1, (window.innerWidth - 16) / currentWidth, (window.innerHeight - 16) / currentHeight);
      root.style.transform = 'scale(' + scale + ')';
      root.style.width = currentWidth + 'px';
      root.style.height = currentHeight + 'px';
    }
    window.addEventListener('resize', fit);
    fit();
    runtime.mount(root);
  }
  overlay.addEventListener('click', start, { once: true });
  overlay.addEventListener('touchstart', start, { once: true });
})();
</script>
</body>
</html>
`;
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const slug = (project.name || '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase();
  a.download = (slug || 'game') + '.html'; // a fully-stripped name must not become ".html"
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function stripForExport(project) {
  const clone = JSON.parse(JSON.stringify(project));
  clone.objects = (clone.objects || []).filter(o => o.type !== 'folder'); // editor-only
  for (const o of clone.objects || []) {
    for (const s of o.codeScripts || []) { delete s._broken; }
  }
  return clone;
}

function escapeHTML(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const EXPORT_CSS = `
  html,body{margin:0;height:100%;background:#0b0e14;display:flex;align-items:center;justify-content:center;overflow:hidden;
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
  #game-root{transform-origin:center center}
  #tap-to-start{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#dde4f0;
    font-size:20px;background:#0b0e14;cursor:pointer}
  .rt-stage{position:relative;overflow:hidden}
  /* v3.14 object animations — same keyframes as css/styles.css, inlined so an
     exported game animates with no network and no extra JS per frame */
  @keyframes dk-spin{to{transform:rotate(360deg)}}
  @keyframes dk-conveyor{from{background-position:0 0}to{background-position:22px 0}}
  @keyframes dk-marquee{from{transform:translateX(0)}to{transform:translateX(calc(-50% - 24px))}}
  @keyframes dk-blink{50%{opacity:0}}
  .rt-clickable{cursor:pointer}
  .ui-object{position:absolute;box-sizing:border-box;user-select:none}
  .ui-object-button{display:flex;align-items:center;justify-content:center;text-align:center;border-radius:8px;
    border:1px solid #3a4a66;background:#2b3b5e;color:#fff;font-weight:600;padding:6px;transition:transform .06s}
  .ui-object-button.pressed{transform:scale(.96)}
  .ui-object-text{display:flex;align-items:center;color:#fff;padding:2px 4px;word-break:break-word}
  .ui-object-image{background-size:cover;background-position:center;border-radius:4px}
  .ui-object-panel{background:#1c2433;border:1px solid #33405a;border-radius:6px}
  .ui-object-shape{border-radius:0;display:block}
  .ui-object-upgrade{display:flex;align-items:center;justify-content:center;text-align:center;border-radius:8px;
    border:1px solid #3a4a66;background:#2b3b5e;color:#fff;font-weight:600;padding:6px;transition:transform .06s}
  .ui-object-tilemap{overflow:hidden;image-rendering:pixelated}
  .ui-object-video{background:#000;border-radius:4px;overflow:hidden}
  .ui-object-video video,.ui-object-video iframe{width:100%;height:100%;border:0;display:block}
  .tilemap-cell{pointer-events:none}
  .ui-object-progressbar{background:#1c2433;border:1px solid #33405a;border-radius:6px;overflow:hidden}
  .ui-object-progressbar .pb-fill{height:100%;background:#4f8cff;transition:width .15s}
  .ui-object-counter{display:flex;align-items:center;color:#fff;font-variant-numeric:tabular-nums;padding:2px 4px}
  .ui-object-timer{display:flex;align-items:center;justify-content:center;color:#fff;font-variant-numeric:tabular-nums;
    background:#1c2433;border:1px solid #33405a;border-radius:6px}
  .ui-object-image img{width:100%;height:100%;display:block}
  .img-missing{display:flex;align-items:center;justify-content:center;width:100%;height:100%;
    border:1px dashed #39445a;color:#5b657a;font-size:11px}
  .ui-object-input,.ui-object-slider,.ui-object-toggle,.ui-object-timer{display:flex;align-items:center;padding:0 10px;user-select:none}
  .rt-disabled{filter:grayscale(.6) brightness(.72);cursor:not-allowed}
  .up-label{font-weight:600}
  .up-cost{font-size:.75em;opacity:.85;margin-top:2px}
  .rt-input{flex:1;min-width:0;background:transparent;border:none;outline:none;color:inherit;padding:0}
  .rt-input::placeholder{color:#5b657a;opacity:.8}
  .rt-range{flex:1;min-width:0;height:20px}
  .rt-switch{flex:none;width:34px;height:19px;border-radius:10px;background:#39445a;position:relative;transition:background .15s}
  .rt-switch::after{content:"";position:absolute;top:2.5px;left:2.5px;width:14px;height:14px;border-radius:50%;background:#cfd8ea;transition:transform .15s}
  .rt-switch.on{background:var(--sw-on,#4f8cff)}
  .rt-switch.on::after{transform:translateX(15px)}
`;
