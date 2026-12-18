import { el, clear, contextMenu, toast, confirmDialog } from '../ui.js';
import { BLOCKS_HEADER } from './blocks.js';
import { SNIPPET_CATEGORIES, SNIPPETS, searchSnippets } from './snippets.js';

/**
 * One-line signatures for the scripting API — the source of the autocomplete
 * "detail" column. Kept next to the editor rather than imported from the runtime
 * so it can describe intent ("pauses the game") and not just arity.
 */
const API_SIGNATURES = {
  get: 'get("Name") → value', set: 'set("Name", value)', add: 'add("Name", n)',
  subtract: 'subtract("Name", n)', multiply: 'multiply("Name", n)', increase: 'increase("Name")',
  decrease: 'decrease("Name")', toggleVar: 'toggleVar("Name")',
  obj: 'obj("Name") → object', objects: 'objects() → all', tagged: 'tagged("tag")',
  hide: 'hide("Name")', show: 'show("Name")', toggleVisible: 'toggleVisible("Name")',
  setText: 'setText(sel, "text")', moveTo: 'moveTo(sel, x, y)', moveBy: 'moveBy(sel, dx, dy)',
  setSize: 'setSize(sel, w, h)', setProperty: 'setProperty(sel, key, value)',
  setColor: 'setColor(sel, "#hex")', setTextColor: 'setTextColor(sel, "#hex")',
  setOpacity: 'setOpacity(sel, 0…1)', setVideo: 'setVideo(sel, src)',
  bring: 'bring(sel, "front")', spawn: 'spawn("type", {x, y})', spawnPrefab: 'spawnPrefab("Name", x, y)',
  destroy: 'destroy(sel)', setTile: 'setTile(map, col, row, id)', tileAt: 'tileAt(map, col, row)',
  timerStart: 'timerStart("Clock")', timerStop: 'timerStop("Clock")', timerSet: 'timerSet("Clock", s)',
  timerReset: 'timerReset("Clock")', timerChange: 'timerChange("Clock", delta)',
  beep: 'beep(freq, ms)', wait: 'await wait(seconds)', play: 'play("Sound")',
  vars: 'vars() → { name: value }', changed: 'changed("Name")',
  rand: 'rand(min, max)', randInt: 'randInt(min, max)', chance: 'chance(0…1)', pick: 'pick([…])',
  clamp: 'clamp(v, min, max)', key: 'key("ArrowLeft")', pressed: 'pressed("space")',
  touching: 'touching("Name")', hitbox: 'hitbox("Name")', pointIn: 'pointIn("Name", x, y)',
  setHitbox: 'setHitbox("Name", "rect")', clone: 'clone("Name")',
  gotoScene: 'gotoScene("Level 2")', currentScene: 'currentScene()', nextScene: 'nextScene()',
  previousScene: 'previousScene()', restart: 'restart()',
  save: 'save(slot, data)', load: 'load(slot)', hasSave: 'hasSave(slot)', clearSave: 'clearSave(slot)',
  on: 'on("name", fn, {priority})', once: 'once("name", fn)', off: 'off("name", fn)',
  fire: 'fire("name", value)', signalCount: 'signalCount("name")', signals: 'signals() → list',
  recentSignals: 'recentSignals(limit)', require: 'require("module")',
  log: 'log(…)', warn: 'warn(…)', error: 'error("msg")', pcall: 'pcall(fn)',
  cam: 'cam.follow(sel)', emit: 'emit("name", n)', view: 'view() → {width, height}',
  pushApart: 'pushApart(a, b)', resolveCollisions: 'resolveCollisions()',
  setSolid: 'setSolid(sel, true)', pauseGame: 'pauseGame()', resumeGame: 'resumeGame()',
  isPaused: 'isPaused()', dragging: 'dragging("Name")', pointerCount: 'pointerCount()',
  pointer: 'pointer(i)', objectAt: 'objectAt(x, y)', setFrame: 'setFrame("Name", i)',
  nextFrame: 'nextFrame("Name")', prevFrame: 'prevFrame("Name")', playAnim: 'playAnim("Name")',
  stopAnim: 'stopAnim("Name")', frameOf: 'frameOf("Name")', frameCount: 'frameCount("Name")',
  len: 'len(list)', cancel: 'cancel()', mouse: 'mouse.x / mouse.y / mouse.down',
  self: 'self — this object', other: 'other — the trigger partner', dt: 'dt — seconds this frame',
  time: 'time — seconds since start',
};

const HOOKS = [
  ['update', 'Every frame'],
  ['click', 'On click'],
  ['hover', 'On hover'],
  ['unhover', 'On unhover'],
  ['enter', 'On enter (trigger)'],
  ['exit', 'On exit (trigger)'],
  ['purchase', 'On purchase'],
  ['broke', 'When unaffordable'],
  ['timer', 'When timer ends'],
  ['init', 'On create'],
];

/**
 * Roblox-style script editor: opens as a center tab for one Script child of an
 * object. Big monospace area, hook picker, live reference chips.
 */
export class ScriptEditor {
  constructor(host, editor) {
    this.host = host;
    this.editor = editor;
    this.current = null; // { objId, scriptId }
    this.mode = 'code'; // 'blocks' | 'code'
  }

  open(obj, script) {
    this.current = { objId: obj.id, scriptId: script.id };
    this.mode = this.modeFor(script);
    this.render();
  }

  openGame(key) {
    const project = this.editor.project;
    if (!project.scripts) project.scripts = { onStart: '', onUpdate: '', onClick: '', onKey: '', onScene: '' };
    this.current = { gameKey: key, scriptId: 'game-' + key };
    this.mode = this.modeFor({ code: project.scripts[key], blocks: project.scripts[key + 'Blocks'] });
    this.render();
  }

  close() {
    this.current = null;
    this.mode = 'code';
    this.host.innerHTML = '';
  }

  /** Blocks is the default for new/empty scripts; hand-written code opens in Code. */
  modeFor(script) {
    if (Array.isArray(script?.blocks)) return 'blocks';
    const code = String(script?.code ?? '').trim();
    return (!code || code.startsWith(BLOCKS_HEADER)) ? 'blocks' : 'code';
  }

  async setMode(mode) {
    if (mode === this.mode) return;
    const { script } = this.find();
    if (!script) return;
    if (mode === 'blocks' && !Array.isArray(script.blocks) && (script.lang || 'js') !== 'lua') {
      const code = String(script.code ?? '').trim();
      if (code && !code.startsWith(BLOCKS_HEADER)) {
        const ok = await confirmDialog(
          'Switch to Blocks?',
          'This script has hand-written code. Blocks start empty and replace the code. Undo restores it.',
          'Switch to Blocks',
        );
        if (!ok) return;
        script.blocks = [];
        script.code = BLOCKS_HEADER + '\n';
        this.editor.commitHistory('Switch to Blocks');
        this.editor.scheduleAutosave();
      }
    }
    this.mode = mode;
    this.render();
  }

  find() {
    if (!this.current) return {};
    const project = this.editor.project;
    if (this.current.gameKey) {
      const key = this.current.gameKey;
      const names = { onStart: 'On start', onUpdate: 'On update', onClick: 'On click', onKey: 'On key', onScene: 'On scene' };
      const hooks = { onStart: 'init', onUpdate: 'update', onClick: 'click', onKey: 'click', onScene: 'update' };
      const script = {
        id: 'game-' + key,
        name: names[key] || key,
        hook: hooks[key] || 'update',
        get code() { return project.scripts[key] ?? ''; },
        set code(v) { project.scripts[key] = v; },
        get lang() { return project.scripts.lang || 'js'; },
        set lang(v) { project.scripts.lang = v; },
        get blocks() { return project.scripts[key + 'Blocks']; },
        set blocks(v) { project.scripts[key + 'Blocks'] = v; },
        gameKey: key,
      };
      return { obj: { name: 'Game' }, script, isGame: true };
    }
    const obj = this.editor.project.objects.find(o => o.id === this.current.objId);
    const script = obj?.codeScripts?.find(s => s.id === this.current.scriptId);
    return { obj, script, isGame: false };
  }

  render() {
    const { obj, script, isGame } = this.find();
    this.host.innerHTML = '';
    if (!obj || !script) {
      this.host.appendChild(el('div', { class: 'insp-empty', text: 'This script no longer exists.' }));
      return;
    }

    const project = this.editor.project;
    const wrap = el('div', { class: 'script-editor' });

    // header: breadcrumb + name + hook
    const head = el('div', { class: 'se-head' });
    head.append(
      el('span', { class: 'se-crumb', html: `${el('span', { text: obj.name }).outerHTML} <span class="faint">/</span>` }),
      (() => {
        const name = el('input', { class: 'se-name', value: script.name, spellcheck: 'false' });
        if (isGame) name.disabled = true;
        name.addEventListener('change', () => {
          script.name = name.value.trim() || 'Script';
          this.editor.commitHistory('Rename script');
          this.editor.hierarchy.render();
          this.editor.updateScriptTabTitle?.(script);
        });
        return name;
      })(),
      (() => {
        const hook = el('select', { class: 'select', style: { maxWidth: '130px' } });
        for (const [val, label] of HOOKS) {
          const opt = el('option', { value: val, text: label });
          if (val === script.hook) opt.selected = true;
          hook.appendChild(opt);
        }
        if (isGame) hook.disabled = true;
        hook.addEventListener('change', () => {
          script.hook = hook.value;
          this.editor.commitHistory('Change script hook');
          this.editor.hierarchy.render();
        });
        return hook;
      })(),
      (() => {
        const lang = el('select', { class: 'select', style: { width: '110px' }, title: 'Script language — JavaScript or Lua (compiled to JS) — applies to this script' });
        for (const [val, label] of [['js', 'JavaScript'], ['lua', 'Lua']]) {
          const opt = el('option', { value: val, text: label });
          if (val === (script.lang || 'js')) opt.selected = true;
          lang.appendChild(opt);
        }
        lang.addEventListener('change', () => {
          script.lang = lang.value;
          this.editor.scheduleAutosave?.();
          this.editor.commitHistory('Change script language');
          this.render();
        });
        return lang;
      })(),
      (() => {
        const mk = (mode, label) => el('button', {
          class: 'blk-mode-btn' + (this.mode === mode ? ' active' : ''),
          text: label,
          title: mode === 'blocks' ? 'Visual blocks — generates JavaScript into this script' : 'Hand-written code',
          onclick: () => this.setMode(mode),
        });
        return el('div', { class: 'blk-mode-switch' }, [mk('blocks', 'Blocks'), mk('code', 'Code')]);
      })(),
      el('button', {
        class: 'btn ghost tiny se-snip-btn', text: 'Snippets',
        title: 'Ready-made code — click one to insert it at the cursor',
        onclick: () => this.toggleSnippets(),
      }),
      el('div', { class: 'spacer' }),
      el('span', { class: 'faint', style: { fontSize: '10px' }, text: 'Ctrl+S to save · autosaves' }),
    );
    wrap.appendChild(head);

    // reference chips row
    const chips = el('div', { class: 'se-chips' });
    const chip = (text, snippet) => el('button', {
      class: 'ref-chip', text, title: `Insert: ${snippet}`,
      onclick: () => this.insert(snippet),
    });
    chips.appendChild(el('span', { class: 'faint', style: { fontSize: '10px', marginRight: '4px' }, text: 'self' }));
    for (const v of project.variables) chips.appendChild(chip(v.name, `get("${v.name}")`));
    for (const o of project.objects) if (o.id !== obj.id) chips.appendChild(chip(o.name, `obj("${o.name}")`));
    for (const [label, snippet] of [
      ['dt', 'dt'], ['time', 'time'],
      ['randInt', 'randInt(1, 6)'], ['chance', 'chance(0.5)'], ['pick', 'pick(["a", "b"])'],
      ['hide', 'hide("Name")'], ['show', 'show("Name")'], ['setText', 'setText("Name", "...")'],
      ['moveTo', 'moveTo("Name", 100, 200)'], ['spawn', 'spawn("shape", { x: 40, y: 40 })'],
      ['destroy', 'destroy("Name")'], ['beep', 'beep(440, 80)'], ['wait', 'await wait(1)'], ['wait ms', 'await wait(250 / 1000)'],
      ['timerReset', 'timerReset("Clock")'], ['timerChange', 'timerChange("Clock", 5)'],
      ['log', 'log(vars())'], ['cancel', 'cancel()'],
    ]) chips.appendChild(chip(label, snippet));
    wrap.appendChild(chips);

    /**
     * Ready-made snippets. The old editor only had a row of one-line chips, so
     * anything longer than `get("Score")` had to be remembered or copy-pasted.
     * This is a searchable, categorised panel: pick a category (or type in the
     * search box), click a snippet and it lands at the caret — the panel stays
     * open so you can insert several in a row.
     */
    this.snipPanel = el('div', { class: 'se-snippets hidden' });
    const snipHead = el('div', { class: 'se-snip-head' });
    const snipSearch = el('input', {
      class: 'input', type: 'search', placeholder: 'Search snippets — “jump”, “timer”, “key”…',
    });
    snipSearch.addEventListener('input', () => this.renderSnippetList(snipSearch.value));
    snipSearch.addEventListener('keydown', e => e.stopPropagation());
    snipHead.append(
      el('span', { class: 'se-snip-title', text: 'Ready-made code' }),
      snipSearch,
      el('button', { class: 'btn ghost tiny', text: 'Close', onclick: () => this.toggleSnippets(false) }),
    );
    this.snipCats = el('div', { class: 'se-snip-cats' });
    this.snipList = el('div', { class: 'se-snip-list' });
    this.snipPanel.append(snipHead, this.snipCats, this.snipList);
    this.snipSearch = snipSearch;
    wrap.appendChild(this.snipPanel);
    this.renderSnippetList('');

    // code area with syntax-highlight backdrop
    const seWrap = el('div', { class: 'se-wrap' });
    const hl = el('pre', { class: 'se-hl' });
    const area = el('textarea', { class: 'se-code', spellcheck: 'false' });
    seWrap.append(hl, area);
    const KW = new Set(['const', 'let', 'var', 'if', 'else', 'return', 'function', 'for', 'while', 'do', 'of', 'in', 'new', 'await', 'async', 'break', 'continue', 'true', 'false', 'null', 'undefined', 'typeof', 'try', 'catch', 'switch', 'case']);
    const LUA_KW = new Set(['if', 'then', 'else', 'elseif', 'end', 'for', 'while', 'do', 'repeat', 'until', 'in', 'local', 'function', 'return', 'and', 'or', 'not', 'nil', 'true', 'false', 'break']);
    const APIFNS = new Set(['get', 'set', 'add', 'subtract', 'multiply', 'increase', 'decrease', 'toggleVar', 'obj', 'objects', 'hide', 'show', 'toggleVisible', 'setText', 'moveTo', 'moveBy', 'setSize', 'setProperty', 'setColor', 'setTextColor', 'setOpacity', 'setVideo', 'bring', 'spawn', 'destroy', 'timerStart', 'timerStop', 'timerSet', 'timerReset', 'timerChange', 'beep', 'wait', 'vars', 'rand', 'randInt', 'chance', 'pick', 'clamp', 'log', 'cancel', 'key', 'pressed', 'print', 'pcall', 'error', 'warn', 'len', 'changed', 'clone', 'touching', 'hitbox', 'pointIn', 'setHitbox', 'gotoScene', 'currentScene', 'nextScene', 'previousScene', 'cam', 'emit', 'view', 'restart', 'cam', 'emit', 'view', 'other', 'save', 'load', 'hasSave', 'clearSave', 'play', 'mouse']);
    const SPECIAL = new Set(['self', 'dt', 'time']);
    const isLua = () => (script.lang || 'js') === 'lua';
    const escH = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const highlightJS = (src) => {
      let out = '', last = 0;
      const kws = isLua() ? LUA_KW : KW;
      const re = isLua()
        ? /(--\[\[[\s\S]*?\]\]|--[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(\b\d[\d.]*\b)|([A-Za-z_$][\w$]*)/g
        : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d[\d.]*\b)|([A-Za-z_$][\w$]*)/g;
      let m;
      while ((m = re.exec(src))) {
        out += escH(src.slice(last, m.index));
        if (m[1]) out += `<span class="tk-c">${escH(m[1])}</span>`;
        else if (m[2]) out += `<span class="tk-s">${escH(m[2])}</span>`;
        else if (m[3]) out += `<span class="tk-n">${escH(m[3])}</span>`;
        else {
          const id = m[4];
          if (kws.has(id)) out += `<span class="tk-k">${id}</span>`;
          else if (APIFNS.has(id)) out += `<span class="tk-f">${id}</span>`;
          else if (SPECIAL.has(id)) out += `<span class="tk-p">${id}</span>`;
          else out += escH(id);
        }
        last = m.index + m[0].length;
      }
      return out + escH(src.slice(last));
    };
    const syncHl = () => {
      hl.innerHTML = highlightJS(area.value) + '\n';
      hl.scrollTop = area.scrollTop; hl.scrollLeft = area.scrollLeft;
    };
    area.addEventListener('input', syncHl);
    area.addEventListener('scroll', syncHl);
    area.value = script.code ?? '';
    area.placeholder = isLua()
      ? (script.hook === 'click'
        ? '-- runs when clicked in Play mode\n-- e.g. add("Coins", 1)\ncancel()'
        : script.hook === 'init'
          ? '-- runs once when Play starts\n-- e.g. local coins = get("Coins") + 1\nset("Coins", coins)'
          : '-- runs every frame · dt = seconds since last frame\n-- e.g. self.x = self.x + 40 * dt')
      : script.hook === 'click' ? '// runs when clicked in Play mode\n// e.g. add("Coins", 1); cancel(); // cancel() skips events & purchase'
      : script.hook === 'init' ? '// runs once when Play starts\n// e.g. self.text = "Ready"; set("Coins", 0);'
      : '// runs every frame · dt = seconds since last frame\n// e.g. self.x += 40 * dt;';
    const persist = () => {
      script.code = area.value;
      this.editor.scheduleAutosave();
      this.editor.debouncedCommit();
      this.editor.hierarchy.render();
    };
    area.addEventListener('change', () => { persist(); syncHl(); });
    syncHl();
    area.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      const insert = text => {
        const s = area.selectionStart, en = area.selectionEnd;
        area.value = area.value.slice(0, s) + text + area.value.slice(en);
        area.selectionStart = area.selectionEnd = s + text.length;
        area.focus();
        area.dispatchEvent(new Event('change'));
      };
      contextMenu([
        { label: 'Cut', onClick: () => { area.focus(); document.execCommand('cut'); } },
        { label: 'Copy', onClick: () => { area.focus(); document.execCommand('copy'); } },
        { label: 'Paste', onClick: async () => {
            try { insert(await navigator.clipboard.readText()); }
            catch { toast('Use Ctrl+V — clipboard read needs permission', 'error'); }
          } },
        { label: 'Select all', onClick: () => { area.focus(); area.select(); } },
        '-',
        { label: 'Insert reference…', onClick: () => this.insertMenu(area, e.clientX, e.clientY, insert) },
      ], e.clientX, e.clientY);
    });
    area.addEventListener('keydown', e => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = area.selectionStart, en = area.selectionEnd;
        area.value = area.value.slice(0, s) + '  ' + area.value.slice(en);
        area.selectionStart = area.selectionEnd = s + 2;
        syncHl();
        return;
      }
      // ---- autocomplete: Ctrl+Space (or auto after 2+ letters via Ctrl+Space only) ----
      if (ac.isOpen && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab'].includes(e.key)) {
        e.preventDefault();
        ac.handleKey(e.key);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
        e.preventDefault();
        ac.open();
      }
    });

    // autocomplete popup over the textarea
    const ac = {
      isOpen: false, items: [], idx: 0, popup: null,
      /**
       * Suggestions, not a word list. Each entry knows its kind and the text it
       * inserts, so picking `setText` leaves you inside the parentheses, picking a
       * variable inserts get("Score"), and picking a module inserts require("util").
       */
      entries() {
        const out = [];
        const seen = new Set();
        const push = (label, kind, detail, insert) => {
          if (seen.has(label)) return;
          seen.add(label);
          out.push({ label, kind, detail: detail || '', insert: insert ?? label });
        };
        // 1. what is local to this project
        for (const v of project.variables) push(v.name, 'var', 'get("' + v.name + '")', `get("${v.name}")`);
        for (const o of project.objects) {
          if (o.id === obj.id) continue;
          push(o.name, 'object', 'obj("' + o.name + '")', `obj("${o.name}")`);
        }
        for (const m of project.modules || []) push(m.name, 'module', 'require("' + m.name + '")', `require("${m.name}")`);
        // 2. the script API, with a one-line signature each
        for (const [name, sig] of Object.entries(API_SIGNATURES)) {
          if (isLua() && name === 'require') continue;
          push(name, 'api', sig, name + '()');
        }
        // 3. keywords
        const langs = isLua()
          ? ['if', 'then', 'elseif', 'else', 'end', 'for', 'while', 'repeat', 'until', 'do', 'local', 'function', 'return', 'and', 'or', 'not', 'nil', 'true', 'false', 'ipairs', 'pairs', 'print']
          : ['if', 'else', 'for', 'while', 'function', 'return', 'const', 'let', 'await'];
        for (const k of langs) push(k, 'keyword', '', k);
        // 4. snippets by name — picking one inserts the whole snippet
        for (const snip of SNIPPETS) push(snip.name, 'snippet', snip.cat, snip.code);
        return out;
      },
      prefix() {
        const upto = area.value.slice(0, area.selectionStart);
        const m = upto.match(/[A-Za-z_$][\w$]*$/);
        return m ? m[0] : '';
      },
      open() {
        const pfx = this.prefix().toLowerCase();
        this.items = this.entries()
          .filter(entry => entry.label.toLowerCase().startsWith(pfx) && entry.label !== this.prefix())
          .slice(0, 40);
        if (!this.items.length) return;
        this.idx = 0;
        this.popup = el('div', { class: 'ac-popup' });
        this.render();
        // position near caret (monospace metrics)
        const line = area.value.slice(0, area.selectionStart).split('\n').pop();
        const lineNo = area.value.slice(0, area.selectionStart).split('\n').length - 1;
        const cs = getComputedStyle(area);
        const lh = parseFloat(cs.lineHeight) || 20;
        const ch = parseFloat(cs.fontSize) * 0.6;
        this.popup.style.left = Math.min(12 + line.length * ch, seWrap.clientWidth - 240) + 'px';
        this.popup.style.top = Math.min(14 + (lineNo + 1) * lh - area.scrollTop, seWrap.clientHeight - 160) + 'px';
        seWrap.appendChild(this.popup);
        this.isOpen = true;
      },
      render() {
        this.popup.innerHTML = '';
        this.items.slice(0, 8).forEach((entry, i) => {
          this.popup.appendChild(el('div', {
            class: 'ac-item ac-' + entry.kind + (i === this.idx ? ' sel' : ''),
            onmousedown: ev => { ev.preventDefault(); this.idx = i; this.accept(); },
          }, [
            el('span', { class: 'ac-label', text: entry.label }),
            el('span', { class: 'ac-detail', text: entry.detail }),
            el('span', { class: 'ac-kind', text: entry.kind }),
          ]));
        });
      },
      close() {
        this.isOpen = false;
        this.popup?.remove();
        this.popup = null;
      },
      accept() {
        const entry = this.items[this.idx];
        if (!entry) { this.close(); return; }
        const pfx = this.prefix();
        const s = area.selectionStart;
        const text = entry.insert;
        // put the caret inside the parentheses when the insert ends in "()"
        const inside = text.endsWith('()') ? text.length - 1 : text.length;
        area.value = area.value.slice(0, s - pfx.length) + text + area.value.slice(s);
        area.selectionStart = area.selectionEnd = s - pfx.length + inside;
        this.close();
        area.focus();
        syncHl();
        script.code = area.value;
      },
      handleKey(k) {
        const n = Math.min(8, this.items.length);
        if (k === 'Escape' || k === 'Tab') { if (k === 'Tab') this.accept(); else this.close(); return; }
        if (k === 'Enter') { this.accept(); return; }
        this.idx = (this.idx + (k === 'ArrowDown' ? 1 : n - 1)) % n;
        this.render();
      },
    };
    this._ac = ac; // exposed for tests and for future "insert suggestion" UI
    area.addEventListener('blur', () => ac.close());
    let typing = false;
    area.addEventListener('input', () => {
      if (typing) return;
      typing = true;
      requestAnimationFrame(() => { typing = false; script.code = area.value; });
      // suggestions open themselves once two letters are typed; Esc closes, and
      // typing again re-opens — Ctrl+Space still works with an empty prefix
      if (ac.isOpen) return;
      const pfx = ac.prefix();
      if (pfx.length >= 2) ac.open();
    });
    this.area = area;
    wrap.appendChild(seWrap);

    // Blocks | Code: BlocksEditor renders into its own host; Code keeps the textarea above.
    const blocksHost = el('div', { class: 'blk-host' });
    wrap.appendChild(blocksHost);
    const blocksTarget = this.current.gameKey ? { gameKey: this.current.gameKey } : { obj, script };
    this.applyMode = () => {
      const showBlocks = this.mode === 'blocks';
      chips.style.display = showBlocks ? 'none' : '';
      seWrap.style.display = showBlocks ? 'none' : '';
      blocksHost.style.display = showBlocks ? '' : 'none';
      if (showBlocks) {
        if (this.editor.blocksEditor) this.editor.blocksEditor.render(blocksHost, blocksTarget);
        else blocksHost.textContent = 'Blocks editor is not available.';
      } else {
        area.value = script.code ?? '';
        syncHl();
      }
    };
    this.applyMode();

    this.host.appendChild(wrap);
  }

  insertMenu(area, x, y, insert) {
    const project = this.editor.project;
    const { obj } = this.find();
    const items = [];
    for (const v of project.variables) items.push({ label: `get("${v.name}")`, onClick: () => insert(`get("${v.name}")`) });
    for (const o of project.objects) {
      if (obj && o.id === obj.id) continue;
      items.push({ label: `obj("${o.name}")`, onClick: () => insert(`obj("${o.name}")`) });
    }
    if (!items.length) items.push({ label: 'no objects/variables yet', onClick: () => {} });
    contextMenu(items, x, y);
  }

  /** Show/hide the snippet panel (button in the header). */
  toggleSnippets(force) {
    if (!this.snipPanel) return;
    const show = force === undefined ? this.snipPanel.classList.contains('hidden') : !!force;
    this.snipPanel.classList.toggle('hidden', !show);
    if (show) {
      this.snipSearch.value = '';
      this.renderSnippetList('');
      this.snipSearch.focus();
    }
  }

  /** Category filter buttons + the matching snippet rows. */
  renderSnippetList(query) {
    if (!this.snipList) return;
    const matches = searchSnippets(query || '');
    const activeQuery = (query || '').trim();
    const cats = activeQuery
      ? SNIPPET_CATEGORIES.filter(cat => matches.some(m => m.cat === cat))
      : SNIPPET_CATEGORIES;
    clear(this.snipCats);
    const mkCat = (label, value) => el('button', {
      class: 'se-snip-cat' + ((this.snipCat || '') === value ? ' active' : ''),
      text: label,
      onclick: () => { this.snipCat = value; this.renderSnippetList(this.snipSearch.value); },
    });
    this.snipCats.append(mkCat('All', ''), ...cats.map(cat => mkCat(cat, cat)));
    if (this.snipCat && !cats.includes(this.snipCat)) this.snipCat = '';

    const visible = matches.filter(m => !this.snipCat || m.cat === this.snipCat);
    clear(this.snipList);
    if (!visible.length) {
      this.snipList.appendChild(el('div', { class: 'se-snip-empty', text: 'No snippet matches that search.' }));
      return;
    }
    for (const snippet of visible) {
      const row = el('button', { class: 'se-snip-row', title: 'Click to insert at the cursor' });
      row.append(
        el('span', { class: 'se-snip-name', text: snippet.name }),
        el('code', { class: 'se-snip-code', text: snippet.code.length > 90 ? snippet.code.slice(0, 88) + '…' : snippet.code }),
      );
      row.addEventListener('click', () => {
        this.insert(snippet.code);
        toast(`Inserted “${snippet.name}”`, 'success');
      });
      this.snipList.appendChild(row);
    }
  }

  insert(snippet) {
    if (!this.area) return;
    const area = this.area;
    const start = area.selectionStart ?? area.value.length;
    const end = area.selectionEnd ?? start;
    area.value = area.value.slice(0, start) + snippet + area.value.slice(end);
    area.focus();
    area.selectionStart = area.selectionEnd = start + snippet.length;
    area.dispatchEvent(new Event('change'));
  }
}
