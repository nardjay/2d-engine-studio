import { el, clear, contextMenu, promptDialog } from '../ui.js';
import { createVariable, VARIABLE_TYPES, coerceVarValue } from '../model.js';
import { uid } from '../util.js';

export class VariablesPanel {
  constructor(host, editor) {
    this.host = host;
    this.editor = editor;
  }

  render() {
    clear(this.host);
    const project = this.editor.project;
    const wrap = el('div', { style: { padding: '4px 0 12px' } });
    const addVariable = async () => {
      const name = (await promptDialog('Create variable', 'Variable name', 'NewVariable'))?.trim();
      if (!name) return;
      if (project.variables.some(v => v.name === name)) {
        this.editor.log(`Variable name "${name}" already exists`, 'warn');
        return;
      }
      const variable = createVariable(project, { name, type: 'number', value: 0 });
      project.variables.push(variable);
      this.editor.commitHistory('Add variable');
      this.editor.refreshPanels();
      this.editor.scheduleAutosave();
    };

    const head = el('div', { class: 'row', style: { padding: '8px 12px' } }, [
      el('div', { class: 'spacer' }),
      el('button', {
        class: 'btn primary', text: '+ Add Variable',
        onclick: addVariable,
      }),
    ]);
    wrap.appendChild(head);

    if (!project.variables.length) {
      wrap.appendChild(el('div', { class: 'insp-empty', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '18px 16px' } }, [
        el('span', { text: 'No variables defined yet.' }),
        el('button', {
          class: 'btn primary', text: '+ Add Variable',
          onclick: addVariable,
        }),
      ]));
      this.host.appendChild(wrap);
      return;
    }

    const table = el('table', { class: 'var-table' });
    table.appendChild(el('thead', {}, el('tr', {}, [
      el('th', { text: 'Name' }), el('th', { text: 'Type' }), el('th', { text: 'Initial Value' }), el('th', { text: 'Used in', title: 'Scripts (get/set/{{name}}), widget bindings and events that reference this variable' }), el('th', { text: '' }),
    ])));

    /**
     * Everything that references a variable: scripts (hand-written or Blocks-
     * generated), widget bindings (`variableId`, `valueVarId`, `maxVarId`,
     * `costVariableId`) and `{{name}}` text. The old version only looked at
     * scripts, so a counter or progress bar bound to a variable reported "unused"
     * — which is exactly what a clicker game is made of.
     */
    const widgetFields = ['variableId', 'valueVarId', 'maxVarId', 'costVariableId', 'targetVarId'];
    const usesOf = variable => {
      const name = variable.name;
      const hits = [];
      const esc = name.replace(/[^\w ]/g, '\\$&');
      const rx = new RegExp('(get|set|add|subtract|multiply|increase|decrease|toggleVar)\\(\\s*["\']' + esc + '["\']|{{' + esc + '}}');
      const tokenRx = new RegExp('{{\\s*' + esc + '\\s*}}');
      for (const o of project.objects) {
        for (const sc of o.codeScripts || []) {
          if (rx.test(sc.code || '')) hits.push({ obj: o.name, script: sc.name, objId: o.id, scriptId: sc.id });
        }
        const bound = widgetFields.find(field => o[field] === variable.id);
        if (bound) hits.push({ obj: o.name, script: o.type + ' (' + bound.replace(/Id$/, '') + ')', objId: o.id, widget: true });
        else if (o.variableId === variable.name) hits.push({ obj: o.name, script: o.type + ' (name)', objId: o.id, widget: true });
        if (tokenRx.test(String(o.text ?? '')) || tokenRx.test(String(o.prefix ?? '')) || tokenRx.test(String(o.suffix ?? ''))) {
          hits.push({ obj: o.name, script: 'text {{' + name + '}}', objId: o.id, widget: true });
        }
        for (const sc of o.codeScripts || []) {
          if (tokenRx.test(sc.code || '') && !hits.some(h => h.scriptId === sc.id)) {
            hits.push({ obj: o.name, script: sc.name, objId: o.id, scriptId: sc.id });
          }
        }
      }
      for (const key of ['onStart', 'onUpdate', 'onClick', 'onKey', 'onScene']) {
        if (rx.test(project.scripts?.[key] || '')) hits.push({ obj: 'Game', script: key, gameKey: key });
      }
      for (const ev of project.events || []) {
        const boundVar = (ev.conditions || []).some(c => c.variableId === variable.id);
        if (boundVar || (ev.variableName || ev.name || '') === name) {
          hits.push({ obj: 'Event', script: ev.name || 'event', eventId: true });
        } else if (JSON.stringify(ev.actions || []).includes('"variable": "' + name + '"')) {
          hits.push({ obj: 'Event', script: ev.name || 'event', eventId: true });
        }
      }
      return hits;
    };
    const tbody = el('tbody');
    for (const variable of project.variables) {
      const hits = usesOf(variable);
      const tr = el('tr', {
        oncontextmenu: e => {
          e.preventDefault();
          contextMenu([
            { label: 'Rename…', onClick: async () => {
                const name = await promptDialog('Rename variable', 'Name', variable.name);
                if (!name || project.variables.some(v => v.id !== variable.id && v.name === name)) return;
                variable.name = name;
                this.editor.commitHistory('Rename variable');
                this.editor.refreshPanels();
                this.editor.scheduleAutosave();
              } },
            { label: 'Duplicate', onClick: () => this.duplicateVariable(variable) },
            '-',
            { label: 'Delete', danger: true, onClick: () => this.deleteVariable(variable) },
          ], e.clientX, e.clientY);
        },
      });

      const nameInput = el('input', { class: 'input', value: variable.name });
      nameInput.addEventListener('change', () => {
        const value = nameInput.value.trim();
        if (!value) { nameInput.value = variable.name; return; }
        if (project.variables.some(v => v.id !== variable.id && v.name === value)) {
          this.editor.log(`Variable name "${value}" already exists`, 'warn');
          nameInput.value = variable.name;
          return;
        }
        variable.name = value;
        this.editor.commitHistory('Rename variable');
        this.editor.scheduleAutosave();
      });

      const usesCell = el('td');
      usesCell.appendChild(el('button', {
        class: 'btn', style: { fontSize: '10px', padding: '2px 8px', color: hits.length ? '#9be89b' : '#5c6579' },
        text: hits.length ? hits.length + ' script(s)' : 'unused',
        title: hits.map(x => x.obj + ' → ' + x.script).join('\n') || 'Nothing references this variable yet',
        onclick: () => {
          if (!hits.length) { this.editor.log('Variable "' + variable.name + '" is not used in any script yet', 'info'); return; }
          const h0 = hits[0];
          if (h0.gameKey) this.editor.openGameScript(h0.gameKey);
          else if (h0.eventId) this.editor.bottom.setActive('events');
          else if (h0.widget && h0.objId) {
            // a bound widget has no script to open — show the object instead
            this.editor.setSelection([h0.objId]);
            this.editor.log('Variable "' + variable.name + '" drives ' + h0.obj + ' (' + h0.script + ')', 'info');
          }
          else {
            const o = project.objects.find(x => x.id === h0.objId);
            const s = o?.codeScripts?.find(x => x.id === h0.scriptId);
            if (o && s) this.editor.openScript(o, s);
          }
          if (hits.length > 1) this.editor.log(variable.name + ' also used in: ' + hits.slice(1).map(x => x.obj + '→' + x.script).join(', '), 'info');
        },
      }));

      const typeSelect = el('select', { class: 'select' });
      for (const type of VARIABLE_TYPES) {
        const opt = el('option', { value: type, text: type });
        if (type === variable.type) opt.selected = true;
        typeSelect.appendChild(opt);
      }
      typeSelect.addEventListener('change', () => {
        variable.type = typeSelect.value;
        variable.value = coerceVarValue(variable.value, variable.type);
        this.editor.commitHistory('Change variable type');
        this.editor.refreshPanels();
        this.editor.scheduleAutosave();
      });

      let valueInput;
      if (variable.type === 'boolean') {
        valueInput = el('select', { class: 'select' });
        for (const val of ['true', 'false']) {
          const opt = el('option', { value: val, text: val });
          if (String(variable.value) === val) opt.selected = true;
          valueInput.appendChild(opt);
        }
        valueInput.addEventListener('change', () => {
          variable.value = valueInput.value === 'true';
          this.editor.commitHistory('Change variable value');
          this.editor.scheduleAutosave();
        });
      } else {
        valueInput = el('input', {
          class: 'input',
          type: variable.type === 'number' ? 'number' : 'text',
          value: variable.value,
        });
        valueInput.addEventListener('change', () => {
          variable.value = coerceVarValue(valueInput.value, variable.type);
          this.editor.commitHistory('Change variable value');
          this.editor.scheduleAutosave();
        });
      }

      const deleteBtn = el('button', {
        class: 'x-btn', title: 'Delete variable', html: '✕',
        onclick: () => this.deleteVariable(variable),
      });

      tr.append(
        el('td', {}, nameInput),
        el('td', {}, typeSelect),
        el('td', {}, valueInput),
        el('td', {}, usesCell),
        el('td', {}, deleteBtn),
      );
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    this.host.appendChild(wrap);
  }

  deleteVariable(variable) {
    const project = this.editor.project;
    project.variables = project.variables.filter(v => v.id !== variable.id);
    // Clear dangling references
    for (const obj of project.objects) {
      if (obj.variableId === variable.id) obj.variableId = null;
      if (obj.valueVarId === variable.id) obj.valueVarId = null;
      if (obj.maxVarId === variable.id) obj.maxVarId = null;
      if (obj.costVariableId === variable.id) obj.costVariableId = null;
    }
    for (const ev of project.events) {
      ev.conditions = ev.conditions.filter(c => c.variableId !== variable.id);
      ev.actions = ev.actions.filter(a => a.variableId !== variable.id);
    }
    this.editor.commitHistory('Delete variable');
    this.editor.refreshPanels();
    this.editor.scheduleAutosave();
  }

  duplicateVariable(variable) {
    const project = this.editor.project;
    const copy = createVariable(project, { name: variable.name + '2', type: variable.type, value: variable.value });
    copy.id = uid('var');
    project.variables.push(copy);
    this.editor.commitHistory('Duplicate variable');
    this.editor.refreshPanels();
    this.editor.scheduleAutosave();
  }
}