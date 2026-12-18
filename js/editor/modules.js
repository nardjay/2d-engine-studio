import { el, clear, confirmDialog, promptDialog, toast } from '../ui.js';
import { uid } from '../util.js';

/**
 * Modules panel (v3.13) — `project.modules`, the code a script pulls in with
 * `require("name")`.
 *
 * Each module is a name plus a body. The body runs once per Play, in the same
 * sandbox as a script, and whatever it puts on `module.exports` / `exports` is
 * what `require()` returns. Modules are listed with the scripts that use them, so
 * deleting one is never a blind act.
 */
export class ModulesPanel {
  constructor(host, editor) {
    this.host = host;
    this.editor = editor;
    this.selectedId = null;
  }

  get modules() {
    return this.editor.project?.modules || [];
  }

  /** Every script in the project, as {label, code} — used for the usage column. */
  scriptSources() {
    const out = [];
    const project = this.editor.project;
    for (const [key, code] of Object.entries(project.scripts || {})) {
      if (typeof code === 'string' && code.trim()) out.push({ label: `Game / ${key}`, code });
    }
    for (const obj of project.objects) {
      for (const script of obj.codeScripts || []) {
        if (script.code?.trim()) out.push({ label: `${obj.name} / ${script.name || script.hook || 'script'}`, code: script.code });
      }
    }
    return out;
  }

  /** Which scripts call require("name"). */
  usersOf(name) {
    const pattern = new RegExp(`require\\(\\s*['"\`]${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`);
    return this.scriptSources().filter(src => pattern.test(src.code)).map(src => src.label);
  }

  render() {
    // typing in the module editor must not be interrupted by a panel refresh
    if (document.activeElement?.classList?.contains('modules-code')) {
      const selected = this.modules.find(m => m.id === this.selectedId);
      if (selected) selected.code = document.activeElement.value;
    }
    clear(this.host);
    const project = this.editor.project;
    if (!project) return;
    const wrap = el('div', { class: 'modules-panel' });
    const head = el('div', { class: 'modules-head' }, [
      el('span', { class: 'faint', style: { fontSize: '11px' }, text: `${this.modules.length} module(s) — call them with require("name")` }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn small', text: '+ New module', onclick: () => this.createModule() }),
    ]);
    wrap.appendChild(head);

    if (!this.modules.length) {
      wrap.appendChild(el('div', { class: 'insp-empty', text: 'No modules yet. A module is a small library: write it once, then `const util = require("util")` in any script.' }));
      this.host.appendChild(wrap);
      return;
    }

    const list = el('div', { class: 'modules-list' });
    for (const mod of this.modules) {
      const users = this.usersOf(mod.name);
      const row = el('div', {
        class: 'modules-row' + (mod.id === this.selectedId ? ' selected' : ''),
        onclick: () => { this.selectedId = mod.id; this.render(); },
        oncontextmenu: e => { e.preventDefault(); this.selectedId = mod.id; this.render(); },
      }, [
        el('span', { class: 'modules-name', text: mod.name }),
        el('span', { class: 'modules-meta', text: `${mod.code.split('\n').length} line(s) · ${users.length ? `used by ${users.length}` : 'unused'}` }),
        el('div', { class: 'modules-actions' }, [
          el('button', { class: 'btn tiny', text: 'Rename', onclick: async e => { e.stopPropagation(); await this.renameModule(mod); } }),
          el('button', { class: 'btn tiny', text: 'Duplicate', onclick: e => { e.stopPropagation(); this.duplicateModule(mod); } }),
          el('button', { class: 'btn tiny danger', text: 'Delete', onclick: async e => { e.stopPropagation(); await this.deleteModule(mod); } }),
        ]),
      ]);
      row.title = users.length ? `Used by: ${users.join(', ')}` : 'Not required by any script yet';
      list.appendChild(row);
      if (mod.id === this.selectedId) list.appendChild(this.renderEditor(mod, users));
    }
    wrap.appendChild(list);
    this.host.appendChild(wrap);
  }

  renderEditor(mod, users) {
    const area = el('textarea', { class: 'modules-code', spellcheck: 'false', rows: '10' });
    area.value = mod.code;
    area.addEventListener('keydown', e => e.stopPropagation());
    area.addEventListener('input', () => {
      mod.code = area.value;
      this.editor.scheduleAutosave();
      this.editor.debouncedCommit();
    });
    const status = el('span', { class: 'modules-status faint', text: users.length ? `used by ${users.length} script(s)` : 'not used yet' });
    const check = el('button', {
      class: 'btn small', text: 'Check syntax',
      onclick: () => {
        mod.code = area.value; // check what is on screen, not the last saved text
        try {
          // same shape the runtime compiles: a function body with module/exports
          new Function('api', 'module', 'exports', 'require', `"use strict";\n${mod.code}`);
          status.textContent = '✓ parses';
          status.style.color = 'var(--ok, #8ef0a0)';
        } catch (error) {
          status.textContent = '✗ ' + error.message;
          status.style.color = 'var(--danger, #ff8c8c)';
        }
      },
    });
    const insert = el('button', {
      class: 'btn small', text: 'Copy require()',
      onclick: async () => {
        try { await navigator.clipboard.writeText(`require("${mod.name}")`); toast('require() copied', 'success'); }
        catch { toast('Clipboard unavailable — type it by hand', 'warn'); }
      },
    });
    return el('div', { class: 'modules-edit' }, [
      el('div', { class: 'modules-edit-head' }, [el('span', { text: `module.exports of “${mod.name}”` }), el('div', { class: 'spacer' }), check, insert]),
      area,
      el('div', { class: 'modules-edit-foot' }, [status, el('span', { class: 'faint', text: 'runs once per Play · synchronous' })]),
    ]);
  }

  async createModule() {
    const name = await promptDialog('New module', 'Name (used by require)', nextModuleName(this.modules));
    if (!name) return;
    const clean = name.trim().replace(/[^A-Za-z0-9_-]/g, '');
    if (!clean) { toast('A module name needs at least one letter or digit', 'error'); return; }
    if (this.modules.some(m => m.name === clean)) { toast(`A module named “${clean}” already exists`, 'error'); return; }
    const mod = {
      id: uid('mod'),
      name: clean,
      lang: 'js',
      code: '// Runs once per Play. Whatever you put on exports is what require() returns.\nfunction double(n) {\n  return n * 2;\n}\n\nexports.double = double;\n',
    };
    this.modules.push(mod);
    this.selectedId = mod.id;
    this.editor.commitHistory('Add module');
    this.editor.scheduleAutosave();
    this.render();
    toast(`Module “${clean}” created`, 'success');
  }

  async renameModule(mod) {
    const name = await promptDialog('Rename module', 'Name', mod.name);
    if (!name) return;
    const clean = name.trim().replace(/[^A-Za-z0-9_-]/g, '');
    if (!clean || clean === mod.name) return;
    if (this.modules.some(m => m.name === clean)) { toast(`“${clean}” is taken`, 'error'); return; }
    const old = mod.name;
    mod.name = clean;
    // rewrite the require() calls so a rename does not silently break every user
    const pattern = new RegExp(`(require\\(\\s*['"\`])${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(['"\`]\\s*\\))`, 'g');
    let rewritten = 0;
    const fix = code => String(code || '').replace(pattern, (_m, a, b) => { rewritten++; return `${a}${clean}${b}`; });
    for (const key of Object.keys(this.editor.project.scripts || {})) {
      const code = this.editor.project.scripts[key];
      if (typeof code === 'string') this.editor.project.scripts[key] = fix(code);
    }
    for (const obj of this.editor.project.objects) {
      for (const script of obj.codeScripts || []) script.code = fix(script.code);
    }
    this.editor.commitHistory('Rename module');
    this.editor.scheduleAutosave();
    this.render();
    toast(rewritten ? `Renamed — ${rewritten} require() call(s) updated` : 'Renamed', 'success');
  }

  duplicateModule(mod) {
    let name = mod.name + 'Copy';
    let n = 2;
    while (this.modules.some(m => m.name === name)) name = `${mod.name}Copy${n++}`;
    const copy = { id: uid('mod'), name, lang: mod.lang, code: mod.code };
    this.modules.push(copy);
    this.selectedId = copy.id;
    this.editor.commitHistory('Duplicate module');
    this.editor.scheduleAutosave();
    this.render();
  }

  async deleteModule(mod) {
    const users = this.usersOf(mod.name);
    const message = users.length
      ? `“${mod.name}” is used by ${users.length} script(s): ${users.slice(0, 4).join(', ')}. Delete it anyway?`
      : `Delete the module “${mod.name}”?`;
    if (!(await confirmDialog('Delete module', message))) return;
    const index = this.modules.findIndex(m => m.id === mod.id);
    if (index !== -1) this.modules.splice(index, 1);
    if (this.selectedId === mod.id) this.selectedId = null;
    this.editor.commitHistory('Delete module');
    this.editor.scheduleAutosave();
    this.render();
    toast(`Deleted “${mod.name}”`);
  }
}

function nextModuleName(modules) {
  let n = 1;
  while (modules.some(m => m.name === `module${n}`)) n++;
  return `module${n}`;
}
