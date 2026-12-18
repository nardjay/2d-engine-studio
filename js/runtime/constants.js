/**
 * constants.js — tuning values shared by the orchestrator and the script API (v3.7).
 */

export const NUMBER_PROPS = new Set(['x', 'y', 'w', 'h', 'layer', 'opacity', 'borderWidth', 'radius',
  'fontSize', 'maxValue', 'costAmount', 'seconds', 'min', 'max', 'step', 'rotation', 'z', 'rotX',
  'rotY', 'frameIndex', 'frameFps']);

export const WIDGET_TYPES = new Set(['input', 'slider', 'toggle']);

/** Guard against accidental event cascades. */
export const MAX_ACTIONS_PER_EVENT = 200;
