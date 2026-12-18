const P = {
  plus: `<path d="M12 5v14M5 12h14"/>`,
  minus: `<path d="M5 12h14"/>`,
  save: `<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>`,
  undo: `<path d="M3 7v6h6"/><path d="M3.5 13a9 9 0 1 0 2.1-9.4L3 7"/>`,
  redo: `<path d="M21 7v6h-6"/><path d="M20.5 13a9 9 0 1 1-2.1-9.4L21 7"/>`,
  play: `<path d="M6 4l14 8-14 8V4z"/>`,
  stop: `<rect x="6" y="6" width="12" height="12" rx="1"/>`,
  pause: `<rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/>`,
  step: `<path d="M5 4l10 8-10 8V4z"/><rect x="17" y="4" width="2.6" height="16" rx="1"/>`,
  monitor: `<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>`,
  settings: `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>`,
  trash: `<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>`,
  copy: `<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`,
  eye: `<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>`,
  eyeOff: `<path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.5 0-10-7-10-7a18 18 0 0 1 5.1-5.9M9.9 4.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-2.2 3.2"/><path d="M2 2l20 20"/>`,
  close: `<path d="M18 6L6 18M6 6l12 12"/>`,
  chevronUp: `<path d="M18 15l-6-6-6 6"/>`,
  chevronDown: `<path d="M6 9l6 6 6-6"/>`,
  grid: `<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>`,
  zoomIn: `<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>`,
  zoomOut: `<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6"/>`,
  home: `<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>`,
  button: `<rect x="3" y="7" width="18" height="10" rx="3"/><path d="M8 12h8"/>`,
  text: `<path d="M5 6V4h14v2M12 4v16M9 20h6"/>`,
  image: `<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>`,
  panel: `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/>`,
  progress: `<rect x="2" y="9" width="20" height="6" rx="3"/><path d="M2 12h11"/>`,
  counter: `<path d="M4 9h16M4 15h16M10 3L8 21M16 3l-2 18"/>`,
  upgrade: `<circle cx="12" cy="12" r="9"/><path d="M12 16V8M8 12l4-4 4 4"/>`,
  folder: `<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>`,
  layers: `<path d="M12 2l9 5-9 5-9-5 9-5z"/><path d="M3 12l9 5 9-5M3 17l9 5 9-5"/>`,
  code: `<path d="M8 6l-5 6 5 6M16 6l5 6-5 6"/>`,
  variable: `<path d="M4 4c2 0 3 1 3 3v3c0 2 1 2 2 2-1 0-2 0-2 2v3c0 2-1 3-3 3"/><path d="M20 4c-2 0-3 1-3 3v3c0 2-1 2-2 2 1 0 2 0 2 2v3c0 2 1 3 3 3"/>`,
  terminal: `<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 9l3 3-3 3M12 15h5"/>`,
  refresh: `<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>`,
  upload: `<path d="M12 16V4M7 9l5-5 5 5"/><path d="M3 16v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/>`,
  arrowUp: `<path d="M12 19V5M6 11l6-6 6 6"/>`,
  arrowDown: `<path d="M12 5v14M6 13l6 6 6-6"/>`,
  alert: `<path d="M12 3l9 16H3l9-16z"/><path d="M12 9v5M12 17v.01"/>`,
  check: `<path d="M20 6L9 17l-5-5"/>`,
  edit: `<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>`,
  shape: `<circle cx="8" cy="8" r="4.5"/><rect x="12.5" y="12.5" width="8.5" height="8.5" rx="1"/><path d="M4.5 20.5L8 14l3.5 6.5z"/>`,
  input: `<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10v4M10 12h8"/>`,
  slider: `<path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2.2"/><circle cx="15" cy="16" r="2.2"/>`,
  toggle: `<rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="16.5" cy="12" r="2.8"/>`,
  timer: `<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>`,

};

/**
 * Icons for the v3.14 object types. Kept as a second block so the original list
 * stays readable; both end up in the same lookup table.
 */
Object.assign(P, {
  star: `<path d="M12 3l2.7 5.6 6.3.9-4.5 4.4 1.1 6.1L12 17l-5.6 2.9 1.1-6.1L3 9.5l6.3-.9L12 3z"/>`,
  list: `<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>`,
  radio: `<circle cx="8" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/><path d="M8 7h.01M8 17h.01M14 7h7M14 17h7"/>`,
  checkbox: `<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7.5 12.5l3 3 6-6.5"/>`,
  textbox: `<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 9h8M6 13h12M6 17h7"/>`,
  gauge: `<circle cx="12" cy="12" r="9"/><path d="M12 12l4-4"/><circle cx="12" cy="12" r="1.4"/>`,
  spinner: `<path d="M12 3a9 9 0 1 0 9 9" /><path d="M12 7a5 5 0 1 0 5 5"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
  marquee: `<rect x="2" y="8" width="20" height="8" rx="2"/><path d="M6 12h6M16 12h3"/>`,
  typewriter: `<path d="M5 20h14M6 16h12V9H6v7z"/><path d="M9 9V5h6v4"/>`,
  badge: `<path d="M3 12l3-7h12l3 7-9 8-9-8z"/>`,
  divider: `<path d="M3 12h18"/><path d="M3 6h4M17 6h4M3 18h4M17 18h4"/>`,
  frame: `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8h18"/>`,
  gradient: `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 16l18-8"/>`,
  glow: `<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.8 1.8M17.2 17.2L19 19M19 5l-1.8 1.8M6.8 17.2L5 19"/>`,
  light: `<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 1 3.5 10.9V16h-7v-2.1A6 6 0 0 1 12 3z"/>`,
  vignette: `<rect x="2" y="3" width="20" height="18" rx="2"/><ellipse cx="12" cy="12" rx="6" ry="5"/>`,
  frosted: `<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h6"/>`,
  tooltip: `<path d="M4 4h16v12H12l-4 4v-4H4z"/>`,
  dial: `<circle cx="12" cy="12" r="9"/><path d="M12 12l3-3"/><circle cx="12" cy="12" r="1.6"/>`,
  joystick: `<circle cx="12" cy="13" r="6"/><circle cx="12" cy="13" r="2.2"/><path d="M12 7V4M10 4h4"/>`,
  wind: `<path d="M3 8h9a3 3 0 1 0-3-3"/><path d="M3 13h13a3 3 0 1 1-3 3"/><path d="M3 18h6"/>`,
  conveyor: `<rect x="2" y="9" width="20" height="6" rx="3"/><circle cx="7" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="17" cy="12" r="1.4"/>`,
  ladder: `<path d="M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8"/>`,
  spring: `<path d="M4 18h16"/><path d="M7 18c0-3 10-3 10-6S7 9 7 6h10"/>`,
  portal: `<ellipse cx="12" cy="12" rx="6" ry="9"/><ellipse cx="12" cy="12" rx="3" ry="5"/>`,
  hazard: `<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.01"/>`,
  magnet: `<path d="M6 4v7a6 6 0 0 0 12 0V4h-4v7a2 2 0 0 1-4 0V4H6z"/>`,
});

/** Every icon name the editor knows — used by the Icon object's picker. */
export const ICON_NAMES = Object.keys(P);

export function icon(name, size = 16) {
  const path = P[name] || '';
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

export function iconEl(name, size = 16) {
  const wrap = document.createElement('span');
  wrap.style.display = 'flex';
  wrap.innerHTML = icon(name, size);
  return wrap.firstElementChild;
}