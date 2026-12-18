/**
 * constants.js — tuning values shared by the orchestrator and the script API (v3.7).
 */

export const NUMBER_PROPS = new Set(['x', 'y', 'w', 'h', 'layer', 'opacity', 'borderWidth', 'radius',
  'fontSize', 'maxValue', 'costAmount', 'seconds', 'min', 'max', 'step', 'rotation', 'z', 'rotX',
  'rotY', 'frameIndex', 'frameFps']);

import { WIDGET_KINDS } from '../object-kinds.js';

/**
 * Anything a click can change. v3.14 added dropdown/listbox/radio/checkbox to the
 * original three; the set is built from the registry so a new widget type only has
 * to be declared once.
 */
export const WIDGET_TYPES = new Set(['input', 'slider', 'toggle', ...WIDGET_KINDS]);

/** Guard against accidental event cascades. */
export const MAX_ACTIONS_PER_EVENT = 200;
