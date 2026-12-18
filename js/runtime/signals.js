/**
 * signals.js — the game's event bus, with delivery rules you can reason about.
 *
 * v3.5 shipped `on()` / `off()` / `fire()` as a bare Map of Sets. That covered
 * "one script tells another something happened", but not the three questions a
 * real game asks about an event:
 *
 *   1. **Order** — a HUD listener that reads a value must run after the listener
 *      that writes it. `on(name, fn, { priority })` sorts by priority (higher
 *      first), and insertion order breaks ties, so delivery is deterministic.
 *   2. **Once** — a "game over" handler must not run twice. `once: true` unsubscribes
 *      before the handler is called, so re-entrant fires cannot double-deliver.
 *   3. **Who is listening** — `names()` and `listenerCount()` make the bus
 *      inspectable, which is what the editor's Signals panel shows.
 *
 * A throwing listener is reported and skipped; it never stops the listeners after
 * it, and it never breaks the frame that fired the signal. That isolation is the
 * whole point of an event bus.
 */

const HISTORY_LIMIT = 40;

export class SignalBus {
  /**
   * @param {{onError?: (message: string) => void}} options
   */
  constructor({ onError = () => {} } = {}) {
    this.onError = onError;
    /** @type {Map<string, Array<{fn: Function, once: boolean, priority: number, id: number}>>} */
    this.listeners = new Map();
    this._nextId = 1;
    this._seq = 0;
    /** name → { name, args, at, delivered } for the editor's panel. */
    this.history = [];
    this.fired = 0;
  }

  /**
   * Subscribe. Returns an unsubscribe function (safe to call twice).
   * @param {string} name
   * @param {Function} fn
   * @param {{once?: boolean, priority?: number}} [options]
   */
  on(name, fn, options = {}) {
    const key = String(name ?? '');
    if (typeof fn !== 'function') return () => {};
    const entry = {
      fn,
      once: options.once === true,
      priority: Number.isFinite(Number(options.priority)) ? Number(options.priority) : 0,
      id: this._nextId++,
      seq: this._seq++,
    };
    if (!this.listeners.has(key)) this.listeners.set(key, []);
    this.listeners.get(key).push(entry);
    this.listeners.get(key).sort((a, b) => (b.priority - a.priority) || (a.seq - b.seq));
    return () => this.off(key, fn);
  }

  /** Subscribe for exactly one delivery. */
  once(name, fn, options = {}) {
    return this.on(name, fn, { ...options, once: true });
  }

  /** Remove one handler for a signal. Returns true when something was removed. */
  off(name, fn) {
    const key = String(name ?? '');
    const list = this.listeners.get(key);
    if (!list) return false;
    const index = list.findIndex(entry => entry.fn === fn);
    if (index === -1) return false;
    list.splice(index, 1);
    if (!list.length) this.listeners.delete(key);
    return true;
  }

  /** Remove every handler for one signal (or all signals when called bare). */
  clear(name) {
    if (name === undefined) this.listeners.clear();
    else this.listeners.delete(String(name));
  }

  /**
   * Deliver a signal. Returns how many handlers ran. Handlers run in priority
   * order; a throwing (or rejecting) handler is reported through `onError` and
   * the remaining handlers still run.
   */
  fire(name, ...args) {
    const key = String(name ?? '');
    const list = this.listeners.get(key);
    const record = { name: key, args: args.length, at: this.fired++, delivered: 0 };
    this.history.push(record);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    if (!list || !list.length) return 0;
    const report = err => this.onError(`signal "${key}": ${err && err.message ? err.message : err}`);
    // snapshot: a handler that unsubscribes must not skip the next handler
    for (const entry of [...list]) {
      if (entry.once) this.off(key, entry.fn);
      record.delivered++;
      try {
        const result = entry.fn(...args);
        if (result && typeof result.then === 'function') result.catch(report);
      } catch (err) { report(err); }
    }
    return record.delivered;
  }

  /** How many handlers listen for one signal. */
  listenerCount(name) {
    return this.listeners.get(String(name ?? ''))?.length || 0;
  }

  /** Every signal with at least one listener, with its count — the editor's list. */
  names() {
    return [...this.listeners.entries()]
      .map(([name, list]) => ({ name, count: list.length }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Signal names that were fired at least once, newest first. */
  recentNames(limit = 12) {
    const seen = [];
    for (let i = this.history.length - 1; i >= 0 && seen.length < limit; i--) {
      const name = this.history[i].name;
      if (!seen.includes(name)) seen.push(name);
    }
    return seen;
  }
}
