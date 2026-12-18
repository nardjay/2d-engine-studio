import { interpolate, formatNumber, toNumber } from './util.js';
import { shapeClipPath } from './hitboxes.js';
import { renderKind } from './render-kinds.js';

/** Builds the variable-resolution context shared by editor preview & runtime. */
export function createRenderContext(project, { values = null } = {}) {
  const byId = new Map(project.variables.map(v => [v.id, v]));
  const byName = new Map(project.variables.map(v => [v.name, v]));
  const assetsById = new Map((project.assets || []).map(asset => [asset.id, asset]));
  const assetsByName = new Map((project.assets || []).map(asset => [asset.name, asset]));

  const getVarById = id => {
    if (values && values.has(id)) return values.get(id);
    const v = byId.get(id);
    return v ? v.value : 0;
  };
  const getVarByName = name => {
    const v = byName.get(name);
    return v ? getVarById(v.id) : undefined;
  };
  const getAssetById = id => assetsById.get(id);
  const getAssetByName = name => assetsByName.get(name);
  return { project, getVarById, getVarByName, getAssetById, getAssetByName };
}

function applyBox(node, obj) {
  node.style.left = obj.x + 'px';
  node.style.top = obj.y + 'px';
  node.style.width = obj.w + 'px';
  node.style.height = obj.h + 'px';
  node.style.zIndex = String(1 + (obj.layer || 0));
}

/** Shared transform builder — supports the hidden 3D fields (z, rotX, rotY). */
export function objTransform(obj) {
  const z = obj.z || 0, rx = obj.rotX || 0, ry = obj.rotY || 0, r = obj.rotation || 0;
  if (!z && !rx && !ry && !r) return '';
  let t = '';
  if (z) t += `translateZ(${z}px) `;
  if (rx) t += `rotateX(${rx}deg) `;
  if (ry) t += `rotateY(${ry}deg) `;
  if (r) t += `rotate(${r}deg)`;
  return t.trim();
}

function applyVisual(node, obj) {
  if (obj.bg && obj.bg !== 'transparent') node.style.background = obj.bg;
  const bw = obj.borderWidth || 0;
  if (bw > 0) node.style.border = `${bw}px solid ${obj.borderColor || '#000'}`;
  if (obj.radius) node.style.borderRadius = obj.radius + 'px';
  node.style.opacity = String(obj.opacity ?? 1);
  if (obj.blend) node.style.mixBlendMode = obj.blend;
  if (obj.shadow) node.style.boxShadow = obj.shadow;
  if (obj.cursor) node.style.cursor = obj.cursor;
  node.style.transform = objTransform(obj);
  if (obj.z || obj.rotX || obj.rotY) node.style.transformStyle = 'preserve-3d';
  if (!obj.visible) node.style.visibility = 'hidden';
}

const FONT_FAMILIES = {
  arcade: '"Press Start 2P", monospace',
  rounded: '"Comic Sans MS", "Trebuchet MS", sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"Courier New", monospace',
  impact: 'Impact, Haettenschweiler, sans-serif',
  cursive: '"Segoe Script", "Brush Script MT", cursive',
};

function applyFont(label, obj) {
  label.style.fontWeight = obj.bold ? '700' : '';
  label.style.fontStyle = obj.italic ? 'italic' : '';
  if (obj.fontFamily && FONT_FAMILIES[obj.fontFamily]) label.style.fontFamily = FONT_FAMILIES[obj.fontFamily];
  const dec = [obj.underline && 'underline', obj.strike && 'line-through'].filter(Boolean).join(' ');
  if (dec) label.style.textDecoration = dec;
  if (obj.letterSpacing) label.style.letterSpacing = obj.letterSpacing + 'px';
  if (obj.lineSpacing) label.style.lineHeight = obj.lineSpacing;
  if (obj.strokeWidth) label.style.webkitTextStroke = `${obj.strokeWidth}px ${obj.strokeColor || '#000'}`;
  if (obj.shadow) label.style.textShadow = obj.shadowColor ? `2px 3px 0 ${obj.shadowColor}` : '2px 3px 6px rgba(0,0,0,.75)';
}

function justifyFor(align) {
  if (align === 'left') return 'flex-start';
  if (align === 'right') return 'flex-end';
  return 'center';
}

/** Image assets can decorate buttons & shapes too ("image label"), behind the text. */
function applyBgImage(node, obj, ctx) {
  if (!obj.assetId) return;
  const asset = ctx.getAssetById(obj.assetId);
  if (!asset || !asset.dataUrl) return;
  node.style.backgroundImage = `url("${asset.dataUrl}")`;
  node.style.backgroundSize = obj.fit || 'cover';
  node.style.backgroundPosition = 'center';
  node.style.backgroundRepeat = 'no-repeat';
}

/**
 * SECURITY: a video source is resolved against a strict allowlist — nothing
 * else reaches the DOM. Accepted: YouTube links (watch / youtu.be / shorts /
 * embed), Vimeo player URLs, uploaded video assets (name or id), https URLs
 * ending in a video extension, and data:video URLs. Everything else (http,
 * javascript:, unknown sites) is rejected — no iframe is created at all.
 */
function resolveVideo(raw, ctx) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const asset = ctx.getAssetById(s) || ctx.getAssetByName(s);
  if (asset && asset.kind === 'video') return { kind: 'file', src: asset.dataUrl };
  if (/^data:video\//i.test(s)) return { kind: 'file', src: s };
  let u;
  try { u = new URL(s, location.href); } catch { return { kind: 'bad', src: s }; }
  if (u.protocol !== 'https:') return { kind: 'bad', src: s };
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1).match(/^[\w-]{6,}/)?.[0];
    return id ? { kind: 'yt', src: 'https://www.youtube.com/embed/' + id + '?rel=0' } : { kind: 'bad', src: s };
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const id = u.searchParams.get('v') || u.pathname.match(/\/(?:embed|shorts|v)\/([\w-]{6,})/)?.[1];
    return id ? { kind: 'yt', src: 'https://www.youtube.com/embed/' + id + '?rel=0' } : { kind: 'bad', src: s };
  }
  if (host === 'player.vimeo.com' && /^\/video\/\d+$/.test(u.pathname)) return { kind: 'file', src: s, embed: true };
  if (/\.(mp4|webm|ogv?|m4v)(\?|#|$)/i.test(u.pathname)) return { kind: 'file', src: s };
  return { kind: 'bad', src: s };
}

function renderContent(node, obj, ctx, options = {}) {
  if (obj.type === 'upgrade') obj = Object.assign({}, obj, { type: 'button' }); // legacy alias
  switch (obj.type) {
    case 'button': {
      applyBgImage(node, obj, ctx);
      const label = document.createElement('span');
      label.className = 'up-label';
      label.style.fontSize = (obj.fontSize || 16) + 'px';
      label.style.color = obj.color || '#fff';
      label.style.textAlign = obj.align || 'center';
      applyFont(label, obj);
      label.textContent = interpolate(obj.text || '', ctx.getVarByName);
      node.appendChild(label);

      // Optional purchase mode: a cost variable turns any button into a buy/upgrade button.
      if (obj.costVariableId) {
        const have = toNumber(ctx.getVarById(obj.costVariableId), 0);
        const cost = toNumber(obj.costAmount, 0);
        const costLine = document.createElement('span');
        costLine.className = 'up-cost';
        costLine.style.color = obj.color || '#fff';
        costLine.textContent = `Cost: ${formatNumber(cost)} (${formatNumber(have)})`;
        node.append(costLine);
        if (have < cost) node.classList.add('rt-disabled');
      }
      break;
    }
    case 'text': {
      node.style.justifyContent = justifyFor(obj.align);
      node.style.fontSize = (obj.fontSize || 16) + 'px';
      node.style.color = obj.color || '#fff';
      node.style.textAlign = obj.align || 'left';
      applyFont(node, obj);
      node.textContent = interpolate(obj.text || '', ctx.getVarByName);
      break;
    }
    case 'image': {
      // Animated sprites: `frames` is a list of asset ids played in order, and
      // frameIndex picks the one drawn now (the runtime advances it).
      const frames = Array.isArray(obj.frames) ? obj.frames : [];
      const frameAsset = frames.length
        ? ctx.getAssetById(frames[Math.min(frames.length - 1, Math.max(0, Math.round(obj.frameIndex || 0)))])
        : null;
      const asset = frameAsset || ctx.getAssetById(obj.assetId);
      if (asset) {
        const img = document.createElement('img');
        img.src = asset.dataUrl;
        img.alt = asset.name;
        img.style.objectFit = obj.fit || 'contain';
        img.draggable = false;
        node.appendChild(img);
      } else {
        const placeholder = document.createElement('div');
        placeholder.className = 'img-missing';
        placeholder.textContent = 'No image';
        node.appendChild(placeholder);
      }
      break;
    }
    case 'tilemap': {
      node.style.overflow = 'hidden';
      const sheet = ctx.getAssetById(obj.tilesetId);
      const tw = Math.max(1, Math.round(obj.tileW || 32));
      const th = Math.max(1, Math.round(obj.tileH || 32));
      const cols = Math.max(1, Math.round(obj.cols || 1));
      const sheetCols = Math.max(1, Math.round(obj.sheetCols || 8));
      const tiles = Array.isArray(obj.tiles) ? obj.tiles : [];
      if (!sheet) {
        const ph = document.createElement('div');
        ph.className = 'img-missing';
        ph.textContent = 'No tileset';
        node.appendChild(ph);
        break;
      }
      node.style.imageRendering = 'pixelated';
      // One div per painted cell. Background-position picks the cell out of the
      // sheet, so no canvas, no image decoding and no sheet-size guesswork.
      const frag = document.createDocumentFragment();
      for (let i = 0; i < tiles.length; i++) {
        const raw = tiles[i];
        if (raw === '' || raw === null || raw === undefined) continue;
        const index = Math.max(0, Math.round(Number(raw)) || 0);
        const cell = document.createElement('div');
        cell.className = 'tilemap-cell';
        const cx = i % cols, cy = Math.floor(i / cols);
        cell.style.cssText = 'position:absolute;'
          + `left:${cx * tw}px;top:${cy * th}px;width:${tw}px;height:${th}px;`
          + `background-image:url("${sheet.dataUrl}");background-repeat:no-repeat;`
          + `background-position:${-((index % sheetCols) * tw)}px ${-(Math.floor(index / sheetCols) * th)}px;`
          + 'background-size:auto;';
        cell.dataset.tile = String(index);
        frag.appendChild(cell);
      }
      node.appendChild(frag);
      break;
    }
    case 'panel':
      break;
    case 'progressbar': {
      const current = toNumber(ctx.getVarById(obj.valueVarId), 0);
      const max = obj.maxVarId
        ? Math.max(1, toNumber(ctx.getVarById(obj.maxVarId), 1))
        : Math.max(1, toNumber(obj.maxValue, 100));
      const pct = Math.max(0, Math.min(100, (current / max) * 100));
      const fill = document.createElement('div');
      fill.className = 'pb-fill';
      fill.style.width = pct + '%';
      fill.style.background = obj.fillColor || '#4f8cff';
      node.appendChild(fill);
      break;
    }
    case 'counter': {
      const value = ctx.getVarById(obj.variableId);
      node.style.justifyContent = justifyFor(obj.align);
      node.style.fontSize = (obj.fontSize || 24) + 'px';
      node.style.color = obj.color || '#fff';
      node.style.textAlign = obj.align || 'left';
      applyFont(node, obj);
      const display = `${obj.prefix || ''}${formatNumber(value)}${obj.suffix || ''}`;
      // setText() on a counter replaces the entire readout (useful for "GAME OVER" messages)
      node.textContent = obj.text ? interpolate(obj.text, ctx.getVarByName) : display;
      break;
    }
    case 'shape': {
      applyBgImage(node, obj, ctx);
      // The outline lives in hitboxes.js so the painted shape and the collided
      // shape are always the same geometry.
      const clip = shapeClipPath(obj.kind);
      if (clip) node.style.clipPath = clip;
      if (obj.kind === 'ellipse') node.style.borderRadius = '50%';
      break;
    }
    case 'video': {
      node.style.overflow = 'hidden';
      const src = resolveVideo(obj.videoSrc || obj.url, ctx);
      if (src && (src.kind === 'yt' || src.embed)) {
        const frame = document.createElement('iframe');
        frame.src = src.src;
        frame.style.cssText = 'width:100%;height:100%;border:0;display:block;background:#000';
        frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share';
        // sandbox keeps the player out of the game page's reach while still
        // letting YouTube/Vimeo run their own scripts on their own origin
        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups');
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.allowFullscreen = true;
        frame.loading = 'lazy';
        // In the editor the iframe would swallow pointer events and you could
        // never drag the object — only the running game may interact.
        if (!options.interactive) frame.style.pointerEvents = 'none';
        node.appendChild(frame);
      } else if (src && src.kind === 'file') {
        const video = document.createElement('video');
        video.src = src.src;
        video.controls = true;
        if (obj.loop) video.loop = true;
        if (obj.muted) video.muted = true;
        if (obj.autoplay) { video.autoplay = true; video.muted = true; }
        video.playsInline = true;
        video.preload = 'metadata';
        video.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#000;display:block';
        if (!options.interactive) video.style.pointerEvents = 'none';
        node.appendChild(video);
      } else {
        const ph = document.createElement('span');
        ph.textContent = src && src.kind === 'bad'
          ? '🚫 blocked: use a YouTube/Vimeo link or an imported video asset'
          : '🎬 set a YouTube URL or pick a video asset';
        ph.style.cssText = 'font-size:11px;color:#8b93a7;padding:6px;text-align:center';
        node.appendChild(ph);
      }
      break;
    }
    case 'input': {
      node.style.justifyContent = 'center';
      const input = document.createElement('input');
      input.className = 'rt-input';
      input.type = 'text';
      input.placeholder = obj.placeholder || '';
      input.style.fontSize = (obj.fontSize || 14) + 'px';
      input.style.color = obj.color || '#fff';
      const bound = ctx.getVarById(obj.variableId);
      input.value = bound === undefined || bound === null ? '' : String(bound);
      if (!options.interactive) input.disabled = true;
      node.appendChild(input);
      break;
    }
    case 'slider': {
      node.style.justifyContent = 'center';
      const range = document.createElement('input');
      range.className = 'rt-range';
      range.type = 'range';
      range.min = String(obj.min ?? 0);
      range.max = String(obj.max ?? 100);
      range.step = String(obj.step ?? 1);
      range.value = String(toNumber(ctx.getVarById(obj.variableId), toNumber(obj.min, 0)));
      range.style.accentColor = obj.fillColor || '#4f8cff';
      if (!options.interactive) range.disabled = true;
      node.appendChild(range);
      break;
    }
    case 'toggle': {
      node.style.flexDirection = 'row';
      node.style.alignItems = 'center';
      node.style.gap = '8px';
      node.style.justifyContent = 'flex-start';
      const sw = document.createElement('span');
      // state comes from the bound variable when there is one; otherwise from the
      // toggle's own on/off flag — an unbound toggle must still work (audit v2.6)
      const bound = obj.variableId ? ctx.getVarById(obj.variableId) : undefined;
      const on = bound === undefined ? obj.on === true : (bound === true || (typeof bound === 'number' && bound !== 0));
      sw.className = 'rt-switch' + (on ? ' on' : '');
      sw.style.setProperty('--sw-on', obj.fillColor || '#4f8cff');
      const lab = document.createElement('span');
      lab.style.fontSize = (obj.fontSize || 14) + 'px';
      lab.style.color = obj.color || '#fff';
      lab.textContent = interpolate(obj.text || '', ctx.getVarByName);
      node.append(sw, lab);
      break;
    }
    case 'timer': {
      node.style.justifyContent = justifyFor(obj.align);
      node.style.fontSize = (obj.fontSize || 22) + 'px';
      node.style.color = obj.color || '#fff';
      const t = Math.max(0, Math.ceil(toNumber(obj.seconds, 0)));
      const mm = Math.floor(t / 60), ss = t % 60;
      const disp = document.createElement('span');
      disp.className = 'timer-text';
      disp.textContent = `${mm}:${String(ss).padStart(2, '0')}`;
      node.appendChild(disp);
      break;
    }
    case 'trigger': {
      // editor-only visual: dashed zone with target label (hidden at Play)
      node.style.borderStyle = 'dashed';
      node.style.display = 'flex';
      node.style.alignItems = 'center';
      node.style.justifyContent = 'center';
      node.style.color = '#b197fc';
      node.style.fontSize = '10px';
      node.textContent = obj.targetName ? '▸ ' + obj.targetName : 'trigger';
      break;
    }
    case 'emitter': {
      node.style.display = 'flex';
      node.style.alignItems = 'center';
      node.style.justifyContent = 'center';
      node.textContent = '✦';
      node.style.color = obj.colors ? String(obj.colors).split(',')[0].trim() : '#ffd76e';
      node.style.fontSize = Math.min(16, Math.max(10, toNumber(obj.size, 6) + 6)) + 'px';
      break;
    }
    default:
      // v3.14 object types live in object-kinds.js + render-kinds.js; anything
      // still unknown (a type from a newer file version) renders as an empty box
      // instead of throwing and taking the whole scene with it.
      renderKind(node, obj, ctx, options);
      break;
  }
}

export function buildObjectElement(obj, ctx, options = {}) {
  const node = document.createElement('div');
  const type = obj.type === 'upgrade' ? 'button' : obj.type; // legacy alias
  node.className = `ui-object ui-object-${type}`;
  node.dataset.objectId = obj.id;
  applyBox(node, obj);
  applyVisual(node, obj);
  if (options.forceVisible) node.style.visibility = 'visible';
  renderContent(node, obj, ctx, options);
  return node;
}