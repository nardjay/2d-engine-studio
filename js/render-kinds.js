/**
 * render-kinds.js — drawing for the 30 object types defined in object-kinds.js.
 *
 * Everything here is plain DOM: the editor, Play mode and an exported game all
 * paint the same way, which is the engine's oldest rule. No canvas, no sprites.
 */
import { interpolate, formatNumber, toNumber } from './util.js';
import { icon } from './icons.js';
import { parseOptions } from './object-kinds.js';
import { formatClock, typewriterCount } from './runtime/zones.js';

const span = (className, text, styles = {}) => {
  const node = document.createElement('span');
  if (className) node.className = className;
  node.textContent = text;
  Object.assign(node.style, styles);
  return node;
};

const div = (className, styles = {}) => {
  const node = document.createElement('div');
  if (className) node.className = className;
  Object.assign(node.style, styles);
  return node;
};

/** Percentage 0–100 for a bound variable, clamped. */
function percentOf(obj, ctx) {
  const value = toNumber(ctx.getVarById(obj.variableId), 0);
  const max = Math.max(1, toNumber(obj.maxValue, 100));
  return Math.max(0, Math.min(100, (value / max) * 100));
}

/**
 * Paint one of the v3.14 object types into `node`.
 * Returns false when `obj.type` is not one of ours, so render.js can fall back.
 */
export function renderKind(node, obj, ctx, options = {}) {
  switch (obj.type) {
    /* ---------------- form widgets ---------------- */
    case 'dropdown': {
      const options_ = parseOptions(obj.options);
      const value = ctx.getVarById(obj.variableId);
      const chosen = options_[Number(value)] ?? null;
      const label = span('dk-drop-label', chosen ?? interpolate(obj.text || 'Choose…', ctx.getVarByName), {
        fontSize: (obj.fontSize || 14) + 'px', color: chosen ? (obj.color || '#e6ecf7') : 'rgba(230,236,247,.55)',
        flex: '1', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
      });
      const caret = span('dk-drop-caret', '', { width: '16px', height: '16px', display: 'flex', color: obj.color || '#e6ecf7', opacity: '0.8' });
      caret.innerHTML = icon('chevronDown', 16);
      node.setAttribute('data-role', 'dropdown');
      node.setAttribute('data-option-count', String(options_.length));
      node.append(label, caret);
      break;
    }
    case 'listbox':
    case 'radio': {
      const options_ = parseOptions(obj.options);
      const selected = Number(ctx.getVarById(obj.variableId));
      node.setAttribute('data-role', obj.type);
      node.setAttribute('data-option-count', String(options_.length));
      node.style.flexDirection = 'column';
      node.style.alignItems = 'stretch';
      node.style.justifyContent = 'flex-start';
      const rowH = Math.max(12, toNumber(obj.rowHeight, 28));
      for (let i = 0; i < options_.length; i++) {
        const isOn = selected === i;
        if (obj.type === 'radio') {
          const row = div('dk-radio-row', {
            height: rowH + 'px', display: 'flex', alignItems: 'center', gap: '8px',
            color: obj.color || '#e6ecf7', fontSize: (obj.fontSize || 13) + 'px',
          });
          const dot = div('dk-radio-dot', {
            width: '13px', height: '13px', borderRadius: '50%', flex: 'none',
            border: `2px solid ${isOn ? (obj.fillColor || '#4f8cff') : 'rgba(255,255,255,.35)'}`,
            background: isOn ? (obj.fillColor || '#4f8cff') : 'transparent',
            boxShadow: isOn ? `inset 0 0 0 3px ${obj.bg && obj.bg !== 'transparent' ? obj.bg : '#101622'}` : 'none',
          });
          row.dataset.index = String(i);
          row.append(dot, span('', options_[i]));
          node.appendChild(row);
        } else {
          const row = div('dk-list-row' + (isOn ? ' on' : ''), {
            height: rowH + 'px', display: 'flex', alignItems: 'center', padding: '0 10px',
            fontSize: (obj.fontSize || 13) + 'px', color: obj.color || '#cfd8e8',
            background: isOn ? (obj.fillColor || '#4f8cff') : 'transparent',
            color: isOn ? '#fff' : (obj.color || '#cfd8e8'),
            borderRadius: '4px',
          });
          row.dataset.index = String(i);
          row.textContent = options_[i];
          node.appendChild(row);
        }
      }
      break;
    }
    case 'checkbox': {
      const bound = obj.variableId ? ctx.getVarById(obj.variableId) : undefined;
      const on = bound === undefined ? obj.on === true : (bound === true || (typeof bound === 'number' && bound !== 0));
      node.style.flexDirection = 'row';
      node.style.alignItems = 'center';
      node.style.gap = '9px';
      node.style.justifyContent = 'flex-start';
      const box = div('dk-check', {
        width: '16px', height: '16px', borderRadius: '4px', flex: 'none',
        border: `2px solid ${on ? (obj.fillColor || '#4f8cff') : 'rgba(255,255,255,.4)'}`,
        background: on ? (obj.fillColor || '#4f8cff') : 'transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
      });
      if (on) box.innerHTML = icon('check', 11);
      node.setAttribute('data-checked', on ? '1' : '0');
      node.append(box, span('dk-check-label', interpolate(obj.text || '', ctx.getVarByName), {
        fontSize: (obj.fontSize || 14) + 'px', color: obj.color || '#e6ecf7',
      }));
      break;
    }
    case 'textarea': {
      const area = document.createElement('textarea');
      area.className = 'dk-textarea';
      area.placeholder = obj.placeholder || '';
      area.value = String(ctx.getVarById(obj.variableId) ?? '');
      area.style.cssText = `width:100%;height:100%;resize:none;border:0;outline:none;background:transparent;
        color:${obj.color || '#e6ecf7'};font:${obj.fontSize || 13}px/1.45 inherit;padding:6px 8px;box-sizing:border-box`;
      if (!options.interactive) area.readOnly = true;
      node.appendChild(area);
      break;
    }

    /* ---------------- readouts ---------------- */
    case 'progressring': {
      const pct = percentOf(obj, ctx);
      const thickness = Math.max(2, toNumber(obj.thickness, 10));
      node.style.background = `conic-gradient(${obj.fillColor || '#4f8cff'} ${pct * 3.6}deg, ${obj.trackColor || '#1c2433'} 0deg)`;
      node.setAttribute('data-pct', String(Math.round(pct)));
      const hole = div('dk-ring-hole', {
        position: 'absolute', inset: thickness + 'px', borderRadius: '50%',
        background: (obj.bg && obj.bg !== 'transparent') ? obj.bg : 'var(--ring-hole, #0b0f16)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: obj.color || '#e6ecf7', fontSize: (obj.fontSize || 18) + 'px', fontWeight: '600',
      });
      hole.textContent = obj.showText === false ? '' : Math.round(pct) + '%';
      node.style.position = 'relative';
      node.style.borderRadius = '50%';
      node.appendChild(hole);
      break;
    }
    case 'spinner': {
      const t = Math.max(1, toNumber(obj.thickness, 4));
      const ring = div('dk-spinner', {
        width: '100%', height: '100%', borderRadius: '50%',
        border: `${t}px solid ${obj.trackColor || 'rgba(255,255,255,.12)'}`,
        borderTopColor: obj.fillColor || '#4f8cff',
        animation: `dk-spin ${Math.max(0.1, 1 / Math.max(0.1, toNumber(obj.speed, 1)))}s linear infinite`,
      });
      node.appendChild(ring);
      break;
    }
    /* ---------------- animated text ---------------- */
    case 'clock': {
      node.style.justifyContent = 'center';
      const text = span('dk-clock-text', '', {
        fontSize: (obj.fontSize || 24) + 'px', color: obj.color || '#e6ecf7',
        fontWeight: '600', fontVariantNumeric: 'tabular-nums',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      });
      const start = obj.mode === 'countdown' ? toNumber(obj.seconds, 60) : 0;
      text.textContent = formatClock(start, obj.mode || 'mmss');
      node.setAttribute('data-mode', obj.mode || 'countup');
      node.appendChild(text);
      break;
    }
    case 'marquee': {
      node.style.overflow = 'hidden';
      node.style.justifyContent = 'flex-start';
      const label = interpolate(obj.text || '', ctx.getVarByName) || 'Marquee';
      const speed = Math.max(10, toNumber(obj.speed, 80));
      const duration = Math.max(2, (label.length * 9 + 160) / speed);
      const track = div('dk-marquee-track', {
        display: 'inline-flex', whiteSpace: 'nowrap', flex: 'none',
        fontSize: (obj.fontSize || 15) + 'px', color: obj.color || '#e6ecf7',
        animation: `dk-marquee ${duration}s linear infinite`,
        gap: '48px',
      });
      track.append(span('', label), span('', label));
      node.setAttribute('data-role', 'marquee');
      node.appendChild(track);
      break;
    }
    case 'typewriter': {
      node.style.justifyContent = 'flex-start';
      const full = interpolate(obj.text || '', ctx.getVarByName);
      const count = typewriterCount(full, 0, obj.charsPerSecond, obj.pause);
      const text = span('dk-tw-text', full.slice(0, count), {
        fontSize: (obj.fontSize || 15) + 'px', color: obj.color || '#e6ecf7',
        whiteSpace: 'pre-wrap', lineHeight: '1.4',
      });
      const caret = span('dk-tw-caret', '', {
        display: 'inline-block', width: '2px', height: `${Math.round((obj.fontSize || 15) * 1.15)}px`,
        background: obj.color || '#e6ecf7', marginLeft: '2px', animation: 'dk-blink 1s steps(1) infinite',
      });
      node.setAttribute('data-role', 'typewriter');
      node.setAttribute('data-full', full);
      node.append(text, caret);
      break;
    }
    case 'badge': {
      node.style.justifyContent = obj.align === 'left' ? 'flex-start' : obj.align === 'right' ? 'flex-end' : 'center';
      node.textContent = interpolate(obj.text || '', ctx.getVarByName);
      node.style.fontSize = (obj.fontSize || 12) + 'px';
      node.style.color = obj.color || '#fff';
      node.style.fontWeight = '700';
      node.style.letterSpacing = '0.4px';
      break;
    }
    case 'icon': {
      node.style.justifyContent = 'center';
      node.style.color = obj.color || '#e6ecf7';
      const px = Math.round(Math.min(toNumber(obj.w, 40), toNumber(obj.h, 40)) * Math.max(0.25, toNumber(obj.iconScale, 1)));
      node.innerHTML = icon(obj.iconName || 'play', Math.max(8, px));
      break;
    }

    /* ---------------- decoration ---------------- */
    case 'divider': {
      const t = Math.max(1, toNumber(obj.thickness, 2));
      const line = div('dk-divider', {
        width: '100%', height: '100%',
        borderTop: `${t}px ${obj.style || 'solid'} ${obj.lineColor || '#2a3243'}`,
      });
      if (obj.style === 'dotted' || obj.style === 'dashed') line.style.borderTop = `${t}px ${obj.style} ${obj.lineColor || '#2a3243'}`;
      node.appendChild(line);
      break;
    }
    case 'frame': {
      node.style.alignItems = 'stretch';
      node.style.justifyContent = 'flex-start';
      node.style.flexDirection = 'column';
      if (obj.showTitle !== false && obj.title) {
        const bar = div('dk-frame-title', {
          flex: 'none', padding: '5px 10px', borderBottom: `1px solid ${obj.borderColor || '#2a3243'}`,
          fontSize: (obj.fontSize || 12) + 'px', fontWeight: '700', letterSpacing: '0.5px',
          textTransform: 'uppercase', color: obj.color || '#8fa6c8',
          background: 'rgba(255,255,255,.03)',
        });
        bar.textContent = interpolate(obj.title, ctx.getVarByName);
        node.appendChild(bar);
      }
      break;
    }
    case 'gradient': {
      node.style.background = `linear-gradient(${toNumber(obj.angle, 135)}deg, ${obj.from || '#4f8cff'}, ${obj.to || '#ffd76e'})`;
      break;
    }
    case 'glow': {
      const color = obj.color || '#7ad0ff';
      const blur = Math.max(0, toNumber(obj.blur, 40));
      const spread = Math.max(0, toNumber(obj.spread, 6));
      node.style.boxShadow = obj.inner === false
        ? `0 0 ${blur}px ${spread}px ${color}`
        : `inset 0 0 ${blur}px ${spread}px ${color}`;
      break;
    }
    case 'light': {
      const intensity = Math.max(0, Math.min(1, toNumber(obj.intensity, 0.55)));
      const rgb = hexToRgb(obj.color || '#ffd76e');
      node.style.background = `radial-gradient(circle at 50% 50%, rgba(${rgb},${intensity}) 0%, rgba(${rgb},${(intensity * 0.45).toFixed(2)}) 45%, rgba(${rgb},0) 72%)`;
      node.style.mixBlendMode = obj.blend && obj.blend !== 'normal' ? obj.blend : 'screen';
      break;
    }
    case 'vignette': {
      const strength = Math.max(0, Math.min(1, toNumber(obj.strength, 0.7)));
      const rgb = hexToRgb(obj.color || '#000000');
      node.style.background = `radial-gradient(ellipse at center, rgba(${rgb},0) 40%, rgba(${rgb},${strength}) 100%)`;
      break;
    }
    case 'frosted': {
      node.style.backdropFilter = `blur(${Math.max(0, toNumber(obj.blur, 8))}px)`;
      node.style.webkitBackdropFilter = node.style.backdropFilter;
      node.style.background = obj.tint || obj.bg || 'rgba(12,16,24,.35)';
      break;
    }
    case 'gridoverlay': {
      const cell = Math.max(4, toNumber(obj.cell, 32));
      const lw = Math.max(1, toNumber(obj.lineWidth, 1));
      const color = obj.lineColor || 'rgba(255,255,255,.10)';
      node.style.backgroundImage = `linear-gradient(${color} ${lw}px, transparent ${lw}px), linear-gradient(90deg, ${color} ${lw}px, transparent ${lw}px)`;
      node.style.backgroundSize = `${cell}px ${cell}px, ${cell}px ${cell}px`;
      break;
    }
    case 'tooltip': {
      node.style.justifyContent = 'center';
      node.textContent = interpolate(obj.text || '', ctx.getVarByName);
      node.style.fontSize = (obj.fontSize || 12) + 'px';
      node.style.color = obj.color || '#cfd8e8';
      break;
    }

    /* ---------------- input controls ---------------- */
    case 'dial': {
      const value = toNumber(ctx.getVarById(obj.variableId), toNumber(obj.min, 0));
      const min = toNumber(obj.min, 0), max = Math.max(toNumber(obj.max, 100), min + 0.0001);
      const t = (value - min) / (max - min);
      const angle = -135 + 270 * Math.max(0, Math.min(1, t));
      node.style.position = 'relative';
      node.style.borderRadius = '50%';
      node.style.background = `conic-gradient(from 225deg, ${obj.fillColor || '#4f8cff'} ${Math.max(0, Math.min(1, t)) * 270}deg, ${obj.ringColor || '#243049'} 0deg 270deg, transparent 270deg)`;
      node.setAttribute('data-value', String(Math.round(value * 100) / 100));
      const hole = div('dk-dial-hole', {
        position: 'absolute', inset: '9%', borderRadius: '50%', background: '#0b0f16',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: (obj.fontSize || 15) + 'px', color: obj.color || '#e6ecf7', fontWeight: '600',
      });
      hole.textContent = formatNumber(value);
      const needle = div('dk-dial-needle', {
        position: 'absolute', left: '50%', top: '50%', width: '3px', height: '34%',
        background: obj.fillColor || '#4f8cff', borderRadius: '2px',
        transformOrigin: '50% 100%', transform: `translate(-50%,-100%) rotate(${angle}deg)`,
      });
      node.append(hole, needle);
      break;
    }
    case 'joystick': {
      const rx = toNumber(ctx.getVarById(obj.varXId), 0);
      const ry = toNumber(ctx.getVarById(obj.varYId), 0);
      const range = Math.max(0.1, toNumber(obj.range, 1));
      const cx = 50 + Math.max(-1, Math.min(1, rx / range)) * 32;
      const cy = 50 + Math.max(-1, Math.min(1, ry / range)) * 32;
      node.style.position = 'relative';
      node.style.borderRadius = '50%';
      node.style.background = obj.ringColor || '#243049';
      node.setAttribute('data-x', String(Math.round(rx * 100) / 100));
      node.setAttribute('data-y', String(Math.round(ry * 100) / 100));
      const stick = div('dk-stick', {
        position: 'absolute', width: '36%', height: '36%', borderRadius: '50%',
        left: `calc(${cx}% - 18%)`, top: `calc(${cy}% - 18%)`,
        background: obj.fillColor || '#4f8cff', boxShadow: '0 2px 8px rgba(0,0,0,.4)',
      });
      node.appendChild(stick);
      break;
    }

    /* ---------------- gameplay zones ---------------- */
    case 'windzone': {
      if (obj.showArrow === false) break;
      const fx = toNumber(obj.forceX, 0), fy = toNumber(obj.forceY, 0);
      const angle = Math.atan2(fy, fx) * 180 / Math.PI;
      const arrow = div('dk-wind-arrow', {
        position: 'absolute', left: '50%', top: '50%', width: '46%', height: '2px',
        background: 'rgba(122,208,255,.8)', transformOrigin: '0 50%',
        transform: `translate(-50%,-50%) rotate(${angle}deg)`,
      });
      node.appendChild(arrow);
      node.setAttribute('data-force', `${fx},${fy}`);
      break;
    }
    case 'conveyor': {
      if (obj.showStripes === false) break;
      node.style.overflow = 'hidden';
      const stripes = div('dk-conveyor-stripes', {
        position: 'absolute', inset: '0',
        backgroundImage: 'repeating-linear-gradient(115deg, rgba(255,255,255,.16) 0 10px, transparent 10px 22px)',
        animation: `dk-conveyor 1.2s linear infinite ${toNumber(obj.direction, 1) < 0 ? 'reverse' : 'normal'}`,
      });
      node.appendChild(stripes);
      break;
    }
    case 'ladder': {
      node.style.backgroundImage = 'repeating-linear-gradient(0deg, rgba(255,215,110,.45) 0 2px, transparent 2px 18px)';
      break;
    }
    case 'spring': {
      node.style.borderRadius = '6px 6px 3px 3px';
      const coil = div('dk-spring-coil', {
        position: 'absolute', left: '12%', right: '12%', bottom: '3px', height: '40%',
        backgroundImage: 'repeating-linear-gradient(90deg, rgba(0,0,0,.35) 0 3px, transparent 3px 8px)',
        borderRadius: '2px',
      });
      node.appendChild(coil);
      break;
    }
    case 'teleport': {
      node.style.borderRadius = '50%';
      node.style.background = 'radial-gradient(circle, rgba(177,151,252,.55) 0%, rgba(177,151,252,.12) 60%, transparent 75%)';
      node.style.borderColor = obj.borderColor || '#b197fc';
      break;
    }
    case 'hazard': {
      node.style.backgroundImage = 'repeating-linear-gradient(45deg, rgba(255,110,110,.35) 0 8px, rgba(255,110,110,.12) 8px 16px)';
      break;
    }
    case 'magnet': {
      node.style.background = 'radial-gradient(circle, rgba(155,232,155,.30) 0%, rgba(155,232,155,.10) 60%, rgba(155,232,155,.04) 100%)';
      node.style.borderStyle = 'dashed';
      break;
    }
    default:
      return false;
  }
  return true;
}

/** "#ffd76e" → "255,215,110" for rgba() gradients. Falls back to white. */
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return '255,255,255';
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
