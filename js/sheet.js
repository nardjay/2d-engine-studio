/**
 * sheet.js — sprite-sheet slicing (v3.6).
 *
 * One strip in, N frames out. The rectangle maths is pure (so it is tested
 * without a canvas), the pixel work is a single drawImage per frame. Nothing
 * here is required to build a game — frames can also be imported one by one.
 */

/**
 * Grid cells for a sheet. Cells are computed from the sheet size so margins and
 * spacing are honoured; a sheet that cannot fit the requested grid returns [].
 *
 * @param {number} sheetW @param {number} sheetH
 * @param {{cols?:number, rows?:number, count?:number, margin?:number, spacing?:number}} opts
 * @returns {{x:number,y:number,w:number,h:number}[]}
 */
export function sliceRects(sheetW, sheetH, opts = {}) {
  const cols = Math.max(1, Math.round(opts.cols || 1));
  const rows = Math.max(1, Math.round(opts.rows || 1));
  const margin = Math.max(0, Math.round(opts.margin || 0));
  const spacing = Math.max(0, Math.round(opts.spacing || 0));
  const w = Math.floor((sheetW - margin * 2 - spacing * (cols - 1)) / cols);
  const h = Math.floor((sheetH - margin * 2 - spacing * (rows - 1)) / rows);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) return [];
  const total = cols * rows;
  const limit = opts.count && opts.count > 0 ? Math.min(Math.round(opts.count), total) : total;
  const rects = [];
  for (let i = 0; i < limit; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    rects.push({ x: margin + col * (w + spacing), y: margin + row * (h + spacing), w, h });
  }
  return rects;
}

/**
 * Cut a loaded image into data URLs, one per rect. Throws a readable error when
 * the browser has no canvas (jsdom, or a stripped-down webview) instead of
 * silently producing zero frames.
 */
export function sliceImageToFrames(img, rects) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext ? canvas.getContext('2d') : null;
  if (!ctx) throw new Error('This browser has no 2D canvas, so a sheet cannot be cut here. Import the frames as separate images instead.');
  const frames = [];
  for (const rect of rects) {
    canvas.width = rect.w;
    canvas.height = rect.h;
    ctx.clearRect(0, 0, rect.w, rect.h);
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    frames.push(canvas.toDataURL('image/png'));
  }
  return frames;
}

/** Load a data URL into an Image element (promise, so callers can await it). */
export function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That image could not be decoded.'));
    img.src = dataUrl;
  });
}
