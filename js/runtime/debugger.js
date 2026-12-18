/**
 * debugger.js — conditional breakpoints (v3.7).
 *
 * A breakpoint is an expression, compiled once, evaluated against a scope object.
 * Deliberately not a line breakpoint: scripts compile to functions, so there is no
 * line to stop on. `BreakpointSet` owns the list, the compile errors and the
 * one-shot semantics; the runtime supplies the scope and does the pausing.
 */

export class BreakpointSet {
  constructor({ onError = () => {} } = {}) {
    this.onError = onError;
    this.items = [];
    this.lastHit = null;
    this._seq = 0;
  }

  get size() { return this.items.length; }
  list() { return this.items.map(({ id, expr, label, enabled, hits, once }) => ({ id, expr, label, enabled, hits, once })); }

  /** Enable or disable without deleting; a disabled breakpoint is never tested. */
  setEnabled(id, enabled) {
    const bp = this.items.find(item => item.id === id);
    if (!bp) return false;
    bp.enabled = enabled !== false;
    return true;
  }

  /**
   * Compile and add. Returns the breakpoint, or null when the expression is empty
   * or does not compile (the error is reported, never thrown at the game loop).
   */
  add(expression, label, options = {}) {
    const expr = String(expression || '').trim();
    if (!expr) return null;
    let test;
    try {
      // sloppy-mode Function so `with` is legal: variables resolve by their names
      test = new Function('__s', 'with (__s) { return (' + expr + '); }');
    } catch (error) {
      this.onError('breakpoint: ' + (error.message || error));
      return null;
    }
    const bp = {
      id: `bp${++this._seq}-${Date.now()}`, expr, label: label || expr, test,
      enabled: true, hits: 0,
      // default stays "fire once, then remove itself" — the v3.6 behaviour tests
      // already rely on; `once: false` keeps it armed for a repeated pause
      once: options.once !== false,
    };
    this.items.push(bp);
    return bp;
  }

  remove(id) {
    const before = this.items.length;
    this.items = this.items.filter(bp => bp.id !== id);
    return this.items.length !== before;
  }

  clear() { this.items = []; }

  /**
   * Evaluate every breakpoint once. The first hit is removed (a breakpoint that
   * re-fires every frame is a nuisance, not a tool) and returned; the caller pauses.
   * An expression that throws is dropped and reported, so one typo cannot wedge the
   * game loop.
   */
  check(scope) {
    if (!this.items.some(bp => bp.enabled !== false)) return null;
    for (const bp of [...this.items]) {
      if (bp.enabled === false) continue;
      let hit = false;
      try { hit = !!bp.test(scope); }
      catch (error) {
        this.onError('breakpoint "' + bp.expr + '": ' + (error.message || error));
        this.remove(bp.id);
        continue;
      }
      if (!hit) continue;
      bp.hits += 1;
      if (bp.once) this.remove(bp.id);
      this.lastHit = { id: bp.id, expr: bp.expr, label: bp.label, hits: bp.hits, time: Date.now() };
      this.hits = [...(this.hits || []), this.lastHit].slice(-5);
      return this.lastHit;
    }
    return null;
  }
}
