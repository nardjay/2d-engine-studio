import { el, clear, toast, promptDialog, openModal } from '../ui.js';
import { TYPE_DEFS, getVariableById, createVariable } from '../model.js';
import { OBJECT_KINDS } from '../object-kinds.js';
import { ICON_NAMES } from '../icons.js';
import { toNumber } from '../util.js';
import { icon } from '../icons.js';
import { hitboxOf, describeHitbox } from '../hitboxes.js';

const ALIGN_OPTIONS = [['left', 'Left'], ['center', 'Center'], ['right', 'Right']];

function field(label, control) {
  return el('div', { class: 'field' }, [
    el('span', { class: 'field-label', text: label }),
    el('div', { class: 'field-ctl' }, control),
  ]);
}

function numberInput(value, onChange, { min, max, step = 1 } = {}) {
  const input = el('input', { class: 'input', type: 'number', value, step });
  if (min !== undefined) input.min = min;
  if (max !== undefined) input.max = max;
  input.addEventListener('input', () => {
    if (input.value === '' || input.value === '-') return;
    let v = toNumber(input.value, 0);
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    onChange(v);
  });
  return input;
}

function textInput(value, onChange, opts) {
  const input = el('input', { class: 'input', value: value ?? '', ...(opts || {}) });
  input.addEventListener('input', () => onChange(input.value));
  return input;
}

function colorInput(value, onChange) {
  const input = el('input', { class: 'input', type: 'color', value: value || '#000000' });
  input.addEventListener('input', () => onChange(input.value));
  return input;
}

function selectInput(options, value, onChange) {
  const select = el('select', { class: 'select' });
  for (const [val, label] of options) {
    const opt = el('option', { value: val, text: label });
    if (val === value) opt.selected = true;
    select.appendChild(opt);
  }
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

function checkboxInput(value, onChange) {
  const input = el('input', { type: 'checkbox' });
  input.checked = !!value;
  input.style.width = '15px';
  input.style.height = '15px';
  input.style.accentColor = 'var(--accent)';
  input.addEventListener('change', () => onChange(input.checked));
  return input;
}

/** A row of small buttons: [[label, handler], …]. */
function buttonRow(pairs) {
  const row = el('div', { class: 'insp-btn-row' });
  for (const [label, handler] of pairs) {
    row.appendChild(el('button', { class: 'btn small', type: 'button', text: label, onclick: handler }));
  }
  return row;
}

/**
 * Sections remember whether you collapsed them. Before v3.12 the folded class was
 * dropped on every render, so any panel you tidied up re-opened the moment you
 * clicked another object. The set is stored per browser, not per project.
 */
const FOLD_KEY = '2dengine-studio:inspector-folds';
let foldStore = new Set();
let foldPersist = () => {};

function loadFolds() {
  try {
    const raw = JSON.parse(localStorage.getItem(FOLD_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter(x => typeof x === 'string') : []);
  } catch { return new Set(); }
}

function saveFolds() {
  try { localStorage.setItem(FOLD_KEY, JSON.stringify([...foldStore])); } catch { /* optional */ }
}

function section(title) {
  const key = 'sec:' + title;
  const s = el('div', { class: 'insp-section' + (foldStore.has(key) ? ' folded' : '') }, [
    el('h4', { text: title, title: 'Click to collapse/expand' }),
  ]);
  s.firstElementChild.addEventListener('click', () => {
    s.classList.toggle('folded');
    if (s.classList.contains('folded')) foldStore.add(key);
    else foldStore.delete(key);
    foldPersist();
  });
  return s;
}

export class Inspector {
  constructor(host, editor) {
    this.host = host;
    this.editor = editor;
    this.query = '';
  }

  render() {
    clear(this.host);
    const project = this.editor.project;
    const ids = this.editor.selection;
    foldStore = loadFolds();
    foldPersist = saveFolds;
    const body = el('div', { class: 'inspector-body' });

    // A filter over the property names: with 40+ controls on a tilemap the panel
    // is a long scroll, and "where is opacity" should not be a hunt.
    const filterInput = el('input', {
      class: 'input insp-filter', type: 'search',
      placeholder: 'Filter properties…', value: this.query || '',
    });
    filterInput.addEventListener('input', () => {
      this.query = filterInput.value;
      this.applyFilter(body);
    });
    filterInput.addEventListener('keydown', e => e.stopPropagation());
    const filterRow = el('div', { class: 'insp-filter-row' }, [
      filterInput,
      el('button', {
        class: 'btn tiny', text: 'Collapse all', title: 'Collapse every section',
        onclick: () => {
          for (const sec of body.querySelectorAll('.insp-section')) {
            sec.classList.add('folded');
            foldStore.add('sec:' + (sec.querySelector('h4')?.textContent || ''));
          }
          saveFolds();
        },
      }),
    ]);

    if (ids.length === 0) {
      body.appendChild(this.renderProjectSettings());
    } else if (ids.length === 1) {
      const obj = project.objects.find(o => o.id === ids[0]);
      if (obj) body.appendChild(this.renderObject(obj));
    } else {
      body.appendChild(this.renderMulti(ids));
    }

    this.host.append(filterRow, body);
    if (this.query) this.applyFilter(body);
  }

  /**
   * Hide every field that does not match the filter, and hide a section when
   * none of its fields survive. Empty sections are never left behind.
   */
  applyFilter(body) {
    const q = (this.query || '').trim().toLowerCase();
    for (const sec of body.querySelectorAll('.insp-section')) {
      let anyField = false, anyMatch = false;
      for (const f of sec.querySelectorAll('.field, .cond-row, .mini-field, .insp-script-row')) {
        // skip fields nested inside another matched field
        if (f.parentElement?.closest('.field, .cond-row')) continue;
        anyField = true;
        const label = (f.querySelector('.field-label')?.textContent || f.textContent || '').toLowerCase();
        const hit = !q || label.includes(q);
        f.classList.toggle('insp-hidden', !hit);
        if (hit) anyMatch = true;
      }
      sec.classList.toggle('insp-hidden', q && anyField && !anyMatch);
    }
    if (q && !body.querySelector('.insp-section:not(.insp-hidden)')) {
      if (!body.querySelector('.insp-no-match')) {
        body.appendChild(el('div', { class: 'insp-no-match', text: `No property matches “${this.query}”.` }));
      }
    } else {
      body.querySelector('.insp-no-match')?.remove();
    }
  }

  /* ------------ project settings ------------ */
  renderProjectSettings() {
    const project = this.editor.project;
    const wrap = el('div');
    wrap.appendChild(el('div', {
      class: 'insp-empty insp-canvas-hint',
      html: '<b>Editing: Canvas</b><br><span class="faint">Select an object on the canvas or in the Explorer to edit its properties.</span>',
    }));

    const s = section('Canvas');
    s.appendChild(field('Width', numberInput(project.settings.width, v => {
      project.settings.width = v; this.editor.onSettingsChanged();
    }, { min: 160 })));
    s.appendChild(field('Height', numberInput(project.settings.height, v => {
      project.settings.height = v; this.editor.onSettingsChanged();
    }, { min: 120 })));
    s.appendChild(field('Background', colorInput(project.settings.background, v => {
      project.settings.background = v; this.editor.onSettingsChanged();
    })));
    s.appendChild(field('Show grid', checkboxInput(project.settings.showGrid, v => {
      project.settings.showGrid = v; this.editor.onSettingsChanged();
    })));
    s.appendChild(field('Grid size', numberInput(project.settings.gridSize, v => {
      project.settings.gridSize = Math.max(2, v); this.editor.onSettingsChanged();
    }, { min: 2 })));
    wrap.appendChild(s);

    const prefabSection = section('Prefabs');
    const prefabList = project.prefabs || [];
    if (!prefabList.length) {
      prefabSection.appendChild(el('p', { class: 'faint small', text: 'Select an object → Prefab → Save as prefab. Templates show up here, ready to place.' }));
    }
    for (const pf of prefabList) {
      const count = project.objects.filter(o => o.prefabId === pf.id).length;
      prefabSection.appendChild(el('div', { class: 'prefab-row' }, [
        el('span', { class: 'prefab-name', text: pf.name }),
        el('span', { class: 'faint small', text: count + (count === 1 ? ' instance' : ' instances') }),
        el('div', { class: 'prefab-actions' }, [
          el('button', { class: 'btn small', type: 'button', text: 'Place', onclick: () => this.editor.placePrefab(pf.id) }),
          el('button', { class: 'btn small', type: 'button', text: 'Update all', title: 'Push this template onto every instance', onclick: () => this.editor.applyPrefab(pf.id) }),
          el('button', { class: 'btn small', type: 'button', text: '×', title: 'Delete prefab (instances stay)', onclick: () => this.editor.deletePrefab(pf.id) }),
        ]),
      ]));
    }
    wrap.appendChild(prefabSection);

    const stats = section('Project');
    stats.appendChild(el('div', {
      class: 'faint', style: { fontSize: '11px', lineHeight: '1.8' },
      text: `${project.objects.length} objects · ${project.variables.length} variables · ${project.events.length} events`,
    }));
    wrap.appendChild(stats);
    return wrap;
  }

  /* ------------ multi selection ------------ */
  renderMulti(ids) {
    const wrap = el('div');
    wrap.appendChild(el('div', { class: 'insp-empty', text: `${ids.length} objects selected` }));

    const common = section('Common');
    // group/multi coloring: one picker paints every selected object at once
    common.appendChild(field('Color (fill)', colorInput('#2b3b5e', v => this.editor.patchSelection({ bg: v }))));
    common.appendChild(field('Text color', colorInput('#e6ecf7', v => this.editor.patchSelection({ color: v }))));
    common.appendChild(field('Opacity', numberInput(1, v => {
      this.editor.patchSelection({ opacity: Math.max(0, Math.min(1, v)) });
    }, { min: 0, max: 1, step: 0.05 })));
    common.appendChild(field('Visible', checkboxInput(true, v => this.editor.patchSelection({ visible: v }))));
    // layer ordering for the whole selection — layers are no longer a secret
    const layerBtns = el('div', { class: 'row', style: { gap: '4px' } }, [
      el('button', { class: 'btn', title: 'Bring to front (highest layer)', text: '⤒ Front', onclick: () => this.editor.layerOrder('front') }),
      el('button', { class: 'btn', title: 'Move layer up', text: '▲', onclick: () => this.editor.layerOrder('up') }),
      el('button', { class: 'btn', title: 'Move layer down', text: '▼', onclick: () => this.editor.layerOrder('down') }),
      el('button', { class: 'btn', title: 'Send to back (lowest layer)', text: '⤓ Back', onclick: () => this.editor.layerOrder('back') }),
    ]);
    common.appendChild(field('Layer order', layerBtns));
    common.appendChild(el('div', { class: 'row' }, [
      el('button', { class: 'btn', text: 'Group (Ctrl+G)', onclick: () => this.editor.groupSelection(), disabled: ids.length < 2 }),
    ]));
    wrap.appendChild(common);

    const actions = section('Actions');
    actions.appendChild(el('div', { class: 'row' }, [
      el('button', { class: 'btn', text: 'Duplicate', onclick: () => this.editor.duplicateSelection() }),
      el('button', { class: 'btn danger', text: 'Delete', onclick: () => this.editor.deleteSelection() }),
    ]));
    wrap.appendChild(actions);
    return wrap;
  }

  renderFolder(obj) {
    const wrap = el('div');
    const project = this.editor.project;
    const contents = project.objects.filter(o => o.folderId === obj.id);
    const s = section('Folder');
    s.appendChild(field('Name', textInput(obj.name, v => {
      obj.name = v;
      this.editor.commitHistory('Rename folder');
      this.editor.hierarchy.render();
      this.editor.scheduleAutosave();
    })));
    s.appendChild(el('div', { class: 'faint', style: { fontSize: '11px', lineHeight: '1.7' },
      text: `${contents.length} item(s) inside. Drag rows in the Explorer to move objects in or out. Folders are editor-only — the game and exports never see them.` }));
    wrap.appendChild(s);
    const actions = section('Actions');
    actions.appendChild(el('div', { class: 'row', style: { flexWrap: 'wrap', gap: '4px' } }, [
      el('button', { class: 'btn', text: 'Select contents', onclick: () => this.editor.setSelection(contents.map(o => o.id)) }),
      el('button', { class: 'btn', text: 'New Folder inside', onclick: () => this.editor.newFolder(obj.id) }),
      el('button', { class: 'btn danger', text: 'Delete folder (keep contents)', onclick: () => {
        project.objects = project.objects.filter(o => o.id !== obj.id);
        for (const o of project.objects) if (o.folderId === obj.id) o.folderId = null;
        this.editor.setSelection([]);
        this.editor.commitHistory('Delete folder');
        this.editor.refreshPanels();
        this.editor.scheduleAutosave();
      } }),
    ]));
    wrap.appendChild(actions);
    return wrap;
  }

  /* ------------ single object ------------ */
  renderObject(obj) {
    if (obj.type === 'folder') return this.renderFolder(obj);
    const wrap = el('div');
    const project = this.editor.project;
    const update = (patch) => this.editor.updateObject(obj.id, patch);

    // Header: name, type badge and the actions you reach for most
    const head = section(TYPE_DEFS[obj.type]?.label || 'Object');
    head.appendChild(el('div', { class: 'insp-obj-head' }, [
      el('span', { class: 'insp-type-badge', text: obj.type }),
      el('span', {
        class: 'insp-flags',
        text: [obj.locked ? 'locked' : '', obj.visible === false ? 'hidden' : ''].filter(Boolean).join(' · ') || 'editable',
      }),
    ]));
    head.appendChild(el('div', { class: 'insp-quick' }, [
      el('button', { class: 'btn tiny', text: 'Duplicate', onclick: () => { this.editor.setSelection([obj.id]); this.editor.duplicateSelection(); } }),
      el('button', { class: 'btn tiny', text: obj.locked ? 'Unlock' : 'Lock', onclick: () => this.editor.toggleLock([obj.id]) }),
      el('button', { class: 'btn tiny', text: obj.visible === false ? 'Show' : 'Hide', onclick: () => { update({ visible: obj.visible === false }); this.editor.hierarchy.render(); } }),
      el('button', { class: 'btn tiny', text: 'Focus', onclick: () => this.editor.focusObject(obj.id) }),
      el('button', { class: 'btn tiny danger', text: 'Delete', onclick: async () => { this.editor.setSelection([obj.id]); await this.editor.requestDeleteSelection(); } }),
    ]));
    head.appendChild(field('Name', textInput(obj.name, v => {
      update({ name: v });
      this.editor.hierarchy.render();
    })));
    head.appendChild(el('div', { class: 'field' }, [
      el('span', { class: 'field-label', text: 'ID' }),
      el('div', { class: 'field-ctl' }, [
        el('span', { class: 'obj-id', text: obj.id }),
      ]),
    ]));
    wrap.appendChild(head);

    // Transform
    const transform = section('Transform');
    const xy = el('div', { class: 'grid2' });
    xy.append(
      el('div', { class: 'mini-field' }, [el('span', { text: 'X' }), numberInput(obj.x, v => update({ x: v }))]),
      el('div', { class: 'mini-field' }, [el('span', { text: 'Y' }), numberInput(obj.y, v => update({ y: v }))]),
      el('div', { class: 'mini-field' }, [el('span', { text: 'W' }), numberInput(obj.w, v => update({ w: Math.max(1, v) }), { min: 1 })]),
      el('div', { class: 'mini-field' }, [el('span', { text: 'H' }), numberInput(obj.h, v => update({ h: Math.max(1, v) }), { min: 1 })]),
    );
    transform.appendChild(xy);
    // the active scene may be a different size than the project settings
    const canvas = (this.editor.activeScene && this.editor.activeScene()) || null;
    const canvasW = canvas ? canvas.width : project.settings.width;
    const canvasH = canvas ? canvas.height : project.settings.height;
    const quick = el('div', { class: 'row', style: { gap: '4px', marginTop: '6px' } }, [
      el('button', { class: 'btn', style: { fontSize: '10px', padding: '3px 7px' }, text: 'Center H', title: 'Center horizontally on canvas',
        onclick: () => update({ x: Math.round((canvasW - obj.w) / 2) }) }),
      el('button', { class: 'btn', style: { fontSize: '10px', padding: '3px 7px' }, text: 'Center V',
        onclick: () => update({ y: Math.round((canvasH - obj.h) / 2) }) }),
      el('button', { class: 'btn', style: { fontSize: '10px', padding: '3px 7px' }, text: 'Top-left',
        onclick: () => update({ x: 20, y: 20 }) }),
    ]);
    transform.appendChild(quick);
    const rotRow = el('div', { class: 'row' });
    const rotRange = el('input', { type: 'range', min: '0', max: '360', step: '1', value: obj.rotation || 0 });
    const rotLabel = el('span', { class: 'faint', style: { fontSize: '11px', width: '38px' }, text: Math.round(obj.rotation || 0) + '°' });
    rotRange.addEventListener('input', () => {
      rotLabel.textContent = Math.round(rotRange.value) + '°';
      update({ rotation: toNumber(rotRange.value, 0) });
    });
    rotRow.append(rotRange, rotLabel);
    transform.appendChild(field('Rotation', rotRow));
    transform.appendChild(field('Layer', (() => {
      const num = numberInput(obj.layer, v => update({ layer: Math.round(v) }), { step: 1 });
      const btns = el('div', { class: 'row', style: { gap: '3px' } }, [
        el('button', { class: 'btn', style: { padding: '2px 6px' }, title: 'Bring to front', text: '⤒', onclick: () => this.editor.layerOrder('front') }),
        el('button', { class: 'btn', style: { padding: '2px 6px' }, title: 'Forward', text: '▲', onclick: () => this.editor.layerOrder('up') }),
        el('button', { class: 'btn', style: { padding: '2px 6px' }, title: 'Backward', text: '▼', onclick: () => this.editor.layerOrder('down') }),
        el('button', { class: 'btn', style: { padding: '2px 6px' }, title: 'Send to back', text: '⤓', onclick: () => this.editor.layerOrder('back') }),
      ]);
      return el('div', { class: 'row', style: { gap: '5px', flex: '1' } }, [num, btns]);
    })()));
    transform.appendChild(field('Locked', checkboxInput(!!obj.locked, v => {
      update({ locked: v });
      this.editor.hierarchy.render();
      toast(v ? `"${obj.name}" locked — canvas clicks pass through it` : `"${obj.name}" unlocked`);
    })));
    transform.appendChild(field('Scene', (() => {
      const sel = el('select', { class: 'input' });
      const names = (this.editor.project.scenes || []).map(sc => sc.name);
      if (!names.includes(obj.scene || 'main')) names.push(obj.scene || 'main');
      for (const n of names) sel.appendChild(el('option', { value: n, text: n, selected: n === (obj.scene || 'main') }));
      sel.addEventListener('change', () => update({ scene: sel.value }));
      return sel;
    })()));
    transform.appendChild(field('Show in ALL scenes', checkboxInput(!!obj.persist, v => update({ persist: v }))));
    wrap.appendChild(transform);

    // Extras: tags, blend, shadow, cursor
    const extras = section('Extras');
    extras.appendChild(field('Tags', el('input', {
      class: 'input', type: 'text', value: (obj.tags || []).join(', '), spellcheck: 'false',
      placeholder: 'enemy, boss, breakable… (query with tagged("boss"))',
      onchange: e => update({ tags: e.target.value.split(',').map(s => s.trim()).filter(Boolean) }),
    })));
    const blendSel = el('select', { class: 'input' });
    for (const b of ['', 'screen', 'multiply', 'overlay', 'lighten', 'darken', 'color-dodge', 'difference']) {
      blendSel.appendChild(el('option', { value: b, text: b || 'normal', selected: (obj.blend || '') === b }));
    }
    blendSel.addEventListener('change', () => update({ blend: blendSel.value }));
    extras.appendChild(field('Blend mode', blendSel));
    extras.appendChild(field('Shadow (CSS)', el('input', {
      class: 'input', type: 'text', value: obj.shadow || '', spellcheck: 'false',
      placeholder: '0 0 24px #4f8cff',
      onchange: e => update({ shadow: e.target.value.trim() }),
    })));
    const curSel = el('select', { class: 'input' });
    for (const c of ['', 'default', 'pointer', 'crosshair', 'grab', 'not-allowed', 'text', 'move']) {
      curSel.appendChild(el('option', { value: c, text: c || 'auto', selected: (obj.cursor || '') === c }));
    }
    curSel.addEventListener('change', () => update({ cursor: curSel.value }));
    extras.appendChild(field('Cursor', curSel));
    wrap.appendChild(extras);

    // Physics
    const physics = section('Physics');
    physics.appendChild(field('Gravity', numberInput(obj.gravity || 0, v => update({ gravity: v }), { min: -2000, max: 2000, step: 50 })));
    const pv = el('div', { class: 'grid2' });
    pv.append(
      el('div', { class: 'mini-field' }, [el('span', { text: 'Vel X' }), numberInput(obj.vx || 0, v => update({ vx: v }), { min: -1000, max: 1000 })]),
      el('div', { class: 'mini-field' }, [el('span', { text: 'Vel Y' }), numberInput(obj.vy || 0, v => update({ vy: v }), { min: -1000, max: 1000 })]),
    );
    physics.appendChild(pv);
    physics.appendChild(field('Bounce', checkboxInput(!!obj.bounce, v => update({ bounce: v }))));
    // Automatic collision resolution (v3.6): opt in per object, in the Inspector.
    physics.appendChild(field('Resolve collisions', checkboxInput(obj.collides === true,
      v => update({ collides: v, ...(v ? {} : { solid: false }) }))));
    physics.appendChild(field('Solid (never pushed)', checkboxInput(obj.solid === true,
      v => update({ solid: v, ...(v ? { collides: true } : {}) }))));
    physics.appendChild(el('div', { class: 'faint', style: { fontSize: '10px', lineHeight: '1.5' },
      text: 'Gravity + velocity are integrated automatically every frame (px/s, px/s²). Bounce = walls & floor. Resolve collisions pushes this object out of other ticked objects each frame; Solid means it is never the one that moves.' }));
    wrap.appendChild(physics);

    // Hitbox — shape-aware collision (js/hitboxes.js)
    const hit = section('Hitbox');
    hit.appendChild(field('Shape', selectInput(
      [['auto', 'Auto (follow art)'], ['box', 'Box'], ['circle', 'Circle'], ['polygon', 'Polygon']],
      obj.hitShape || 'auto',
      v => update({ hitShape: v }),
    )));
    const hbSizeRow = el('div', { class: 'grid2' });
    hbSizeRow.append(
      el('div', { class: 'mini-field' }, [el('span', { text: 'Hit W' }), numberInput(obj.hitW || 0, v => update({ hitW: Math.max(0, v) }), { min: 0 })]),
      el('div', { class: 'mini-field' }, [el('span', { text: 'Hit H' }), numberInput(obj.hitH || 0, v => update({ hitH: Math.max(0, v) }), { min: 0 })]),
    );
    hit.appendChild(hbSizeRow);
    const hbOffRow = el('div', { class: 'grid2' });
    hbOffRow.append(
      el('div', { class: 'mini-field' }, [el('span', { text: 'Off X' }), numberInput(obj.hitOffsetX || 0, v => update({ hitOffsetX: v }))]),
      el('div', { class: 'mini-field' }, [el('span', { text: 'Off Y' }), numberInput(obj.hitOffsetY || 0, v => update({ hitOffsetY: v }))]),
    );
    hit.appendChild(hbOffRow);
    hit.appendChild(field('Rotate with object', checkboxInput(obj.hitboxRotate === true, v => update({ hitboxRotate: v }))));
    const resolved = describeHitbox(hitboxOf(obj));
    const hbLabel = resolved.shape === 'polygon'
      ? `polygon · ${resolved.kind}`
      : resolved.shape === 'circle' ? `circle · radius ${Math.round(resolved.radius)}` : 'box';
    hit.appendChild(el('div', { class: 'faint', style: { fontSize: '10px', lineHeight: '1.6' },
      text: `Resolved: ${hbLabel} — ${Math.round(resolved.width)}×${Math.round(resolved.height)} px${resolved.rotation ? `, rotated ${resolved.rotation}°` : ''}. `
        + 'Hit W/H of 0 means the full object size; offsets move it from the centre. F2 draws every hitbox.' }));
    wrap.appendChild(hit);

    // Appearance
    const appearance = section('Appearance');
    appearance.appendChild(field('Visible', checkboxInput(obj.visible, v => {
      update({ visible: v }); this.editor.hierarchy.render();
    })));
    const opacityRange = el('input', { type: 'range', min: '0', max: '1', step: '0.01', value: obj.opacity });
    const opacityLabel = el('span', { class: 'faint', style: { fontSize: '11px', width: '30px' }, text: Math.round(obj.opacity * 100) + '%' });
    opacityRange.addEventListener('input', () => {
      opacityLabel.textContent = Math.round(opacityRange.value * 100) + '%';
      update({ opacity: toNumber(opacityRange.value, 1) });
    });
    appearance.appendChild(field('Opacity', el('div', { class: 'row' }, [opacityRange, opacityLabel])));
    if (obj.type !== 'image') {
      appearance.appendChild(field('Background', colorInput(obj.bg === 'transparent' ? '#000000' : obj.bg, v => update({ bg: v }))));
      appearance.appendChild(field('Border', el('div', { class: 'row' }, [
        colorInput(obj.borderColor || '#000000', v => update({ borderColor: v })),
        numberInput(obj.borderWidth || 0, v => update({ borderWidth: v }), { min: 0, max: 20 }),
      ])));
    }
    appearance.appendChild(field('Radius', numberInput(obj.radius || 0, v => update({ radius: v }), { min: 0 })));
    wrap.appendChild(appearance);

    // Type-specific
    wrap.appendChild(this.renderTypeSpecific(obj, project, update));

    // Per-object scripts
    wrap.appendChild(this.renderScript(obj));

    // Actions
    const actions = section('Actions');
    actions.appendChild(el('div', { class: 'row', style: { flexWrap: 'wrap' } }, [
      el('button', { class: 'btn', text: 'Duplicate', onclick: () => this.editor.duplicateSelection() }),
      el('button', { class: 'btn', text: 'Forward', onclick: () => this.editor.reorderObject(obj.id, 1) }),
      el('button', { class: 'btn', text: 'Backward', onclick: () => this.editor.reorderObject(obj.id, -1) }),
      el('button', { class: 'btn danger', text: 'Delete', onclick: () => this.editor.deleteSelection() }),
    ]));
    wrap.appendChild(actions);
    return wrap;
  }

  renderTypeSpecific(obj, project, update) {
    const wrap = el('div');
    const variableOptions = [['', '— none —'], ...project.variables.map(v => [v.id, v.name])];
    const objectOptions = [['', '— none —'], ...project.objects.map(o => [o.id, o.name])];

    switch (obj.type) {
      case 'button': {
        const s = section('Button Settings');
        s.appendChild(field('Label', textInput(obj.text, v => update({ text: v }))));
        s.appendChild(field('Font size', numberInput(obj.fontSize, v => update({ fontSize: v }), { min: 6 })));
        s.appendChild(field('Text color', colorInput(obj.color, v => update({ color: v }))));
        s.appendChild(field('Style', el('div', { class: 'row', style: { gap: '12px' } }, [
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.bold, v => update({ bold: v })), el('span', { text: 'Bold' })]),
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.italic, v => update({ italic: v })), el('span', { text: 'Italic' })]),
        ])));
        s.appendChild(field('Align', selectInput(ALIGN_OPTIONS, obj.align, v => update({ align: v }))));
        const btnAssets = [['', '— none —'], ...project.assets.map(a => [a.id, a.name])];
        s.appendChild(field('Picture (behind label)', selectInput(btnAssets, obj.assetId || '', v => update({ assetId: v || null }))));
        if (obj.assetId) s.appendChild(field('Fit', selectInput([['cover', 'Cover'], ['contain', 'Contain'], ['fill', 'Stretch']], obj.fit || 'cover', v => update({ fit: v }))));
        // Purchase mode: pick a currency variable and the button doubles as a buy/upgrade button.
        s.appendChild(field('Cost variable', selectInput(variableOptions, obj.costVariableId || '', v => update({ costVariableId: v || null }))));
        if (obj.costVariableId) {
          s.appendChild(field('Cost amount', numberInput(obj.costAmount || 0, v => update({ costAmount: Math.max(0, v) }), { min: 0 })));
          s.appendChild(el('div', {
            class: 'faint', style: { fontSize: '10px', lineHeight: '1.5' },
            text: 'Automatic: shows the cost, greys out when unaffordable, deducts on click. A failed purchase runs no events.',
          }));
        }
        wrap.appendChild(s);
        break;
      }
      case 'text': {
        const s = section('Text');
        const area = el('textarea', { class: 'input', rows: '3' });
        area.value = obj.text || '';
        area.addEventListener('input', () => update({ text: area.value }));
        s.appendChild(field('Content', area));
        s.appendChild(el('div', {
          class: 'faint', style: { fontSize: '10px', margin: '-2px 0 8px' },
          text: 'Use {{VariableName}} to embed a live value.',
        }));
        s.appendChild(field('Font size', numberInput(obj.fontSize, v => update({ fontSize: v }), { min: 6 })));
        s.appendChild(field('Color', colorInput(obj.color, v => update({ color: v }))));
        s.appendChild(field('Style', el('div', { class: 'row', style: { gap: '12px', flexWrap: 'wrap' } }, [
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.bold, v => update({ bold: v })), el('span', { text: 'Bold' })]),
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.italic, v => update({ italic: v })), el('span', { text: 'Italic' })]),
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.underline, v => update({ underline: v })), el('span', { text: 'Underline' })]),
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.strike, v => update({ strike: v })), el('span', { text: 'Strike' })]),
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.shadow, v => update({ shadow: v })), el('span', { text: 'Shadow' })]),
        ])));
        s.appendChild(field('Font', selectInput([['', 'Default'], ['arcade', 'Arcade (pixel)'], ['rounded', 'Rounded'], ['serif', 'Serif'], ['mono', 'Monospace'], ['impact', 'Impact'], ['cursive', 'Cursive']], obj.fontFamily || '', v => update({ fontFamily: v || null }))));
        s.appendChild(field('Letter spacing', numberInput(obj.letterSpacing || 0, v => update({ letterSpacing: v }), { min: -2, max: 30 })));
        s.appendChild(field('Line height', numberInput(obj.lineSpacing || 1.2, v => update({ lineSpacing: v }), { min: 0.8, max: 3, step: 0.1 })));
        s.appendChild(field('Outline width', numberInput(obj.strokeWidth || 0, v => update({ strokeWidth: v }), { min: 0, max: 6 })));
        if (obj.strokeWidth) s.appendChild(field('Outline color', colorInput(obj.strokeColor || '#000000', v => update({ strokeColor: v }))));
        if (obj.shadow) s.appendChild(field('Shadow color', colorInput(obj.shadowColor || '#000000', v => update({ shadowColor: v }))));
        s.appendChild(field('Align', selectInput(ALIGN_OPTIONS, obj.align, v => update({ align: v }))));
        wrap.appendChild(s);
        break;
      }
      case 'image': {
        const s = section('Image');
        const options = [['', '— none —'], ...project.assets.map(a => [a.id, a.name])];
        s.appendChild(field('Asset', selectInput(options, obj.assetId || '', v => update({ assetId: v || null }))));
        s.appendChild(field('Fit', selectInput(
          [['contain', 'Contain'], ['cover', 'Cover'], ['fill', 'Fill']],
          obj.fit, v => update({ fit: v })
        )));
        wrap.appendChild(s);

        // Sprite animation (v3.5): tick the image assets that make up the filmstrip.
        const anim = section('Animation');
        const frames = Array.isArray(obj.frames) ? obj.frames : [];
        const imageAssets = project.assets.filter(a => a.kind === 'image' || /^data:image\//.test(a.dataUrl || ''));
        if (!imageAssets.length) {
          anim.appendChild(el('p', { class: 'faint small', text: 'Import images in the Assets panel, then tick them here to animate.' }));
        } else {
          const list = el('div', { class: 'frame-list' });
          for (const asset of imageAssets) {
            const row = el('label', { class: 'frame-row' }, [
              el('input', {
                type: 'checkbox', checked: frames.includes(asset.id),
                onchange: e => {
                  const cur = Array.isArray(obj.frames) ? [...obj.frames] : [];
                  if (e.target.checked) { if (!cur.includes(asset.id)) cur.push(asset.id); }
                  else { const i = cur.indexOf(asset.id); if (i >= 0) cur.splice(i, 1); }
                  update({ frames: cur, frameIndex: 0 });
                },
              }),
              el('span', { class: 'frame-idx', text: frames.includes(asset.id) ? String(frames.indexOf(asset.id) + 1) : '·' }),
              el('img', { src: asset.dataUrl, alt: asset.name }),
              el('span', { class: 'frame-name', text: asset.name }),
            ]);
            list.appendChild(row);
          }
          anim.appendChild(list);
          anim.appendChild(el('p', { class: 'faint small',
            text: frames.length < 2
              ? 'Tick two or more images; they play in the order ticked.'
              : frames.length + ' frames — ' + (frames.length / Math.max(1, obj.frameFps || 8)).toFixed(2) + 's per loop at ' + (obj.frameFps || 8) + ' fps.' }));
        }
        anim.appendChild(field('FPS', numberInput(obj.frameFps || 8, v => update({ frameFps: Math.min(60, Math.max(1, v)) }), { min: 1, max: 60 })));
        anim.appendChild(field('Loop', checkboxInput(obj.frameLoop !== false, v => update({ frameLoop: v }))));
        anim.appendChild(field('Start frame', numberInput(obj.frameIndex || 0, v => update({ frameIndex: Math.max(0, Math.round(v)) }), { min: 0 })));
        // Sheet slicing: turn one strip into frames without leaving the inspector.
        anim.appendChild(el('div', { class: 'insp-btn-row' }, [
          el('button', { class: 'btn small', type: 'button', text: 'Slice sheet…',
            title: 'Cut one sprite-sheet image into separate frames',
            onclick: () => this.openSliceDialog(obj) }),
        ]));
        anim.appendChild(el('p', { class: 'faint small', text: 'Play from code: playAnim(self, 12) / nextFrame(self) / setFrame(self, 0) — or the Looks blocks.' }));
        wrap.appendChild(anim);
        break;
      }
      case 'progressbar': {
        const s = section('Progress Bar');
        s.appendChild(field('Value var', selectInput(variableOptions, obj.valueVarId || '', v => update({ valueVarId: v || null }))));
        s.appendChild(field('Max var', selectInput(variableOptions, obj.maxVarId || '', v => update({ maxVarId: v || null }))));
        if (!obj.maxVarId) {
          s.appendChild(field('Max value', numberInput(obj.maxValue, v => update({ maxValue: Math.max(1, v) }), { min: 1 })));
        }
        s.appendChild(field('Fill color', colorInput(obj.fillColor, v => update({ fillColor: v }))));
        wrap.appendChild(s);
        break;
      }
      case 'counter': {
        const s = section('Counter');
        s.appendChild(field('Variable', selectInput(variableOptions, obj.variableId || '', v => update({ variableId: v || null }))));
        s.appendChild(field('Prefix', textInput(obj.prefix, v => update({ prefix: v }))));
        s.appendChild(field('Suffix', textInput(obj.suffix, v => update({ suffix: v }))));
        s.appendChild(field('Font size', numberInput(obj.fontSize, v => update({ fontSize: v }), { min: 6 })));
        s.appendChild(field('Color', colorInput(obj.color, v => update({ color: v }))));
        s.appendChild(field('Style', el('div', { class: 'row', style: { gap: '12px' } }, [
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.bold, v => update({ bold: v })), el('span', { text: 'Bold' })]),
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.italic, v => update({ italic: v })), el('span', { text: 'Italic' })]),
        ])));
        s.appendChild(field('Align', selectInput(ALIGN_OPTIONS, obj.align, v => update({ align: v }))));
        wrap.appendChild(s);
        break;
      }
      case 'shape': {
        const s = section('Shape');
        s.appendChild(field('Kind', selectInput([['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['triangle', 'Triangle'], ['diamond', 'Diamond'], ['pentagon', 'Pentagon'], ['hexagon', 'Hexagon'], ['star', 'Star'], ['arrow', 'Arrow']], obj.kind, v => update({ kind: v }))));
        s.appendChild(field('Corner radius', numberInput(obj.radius, v => update({ radius: v }), { min: 0, max: 200 })));
        const shapeAssets = [['', '— none —'], ...project.assets.map(a => [a.id, a.name])];
        s.appendChild(field('Picture', selectInput(shapeAssets, obj.assetId || '', v => update({ assetId: v || null }))));
        if (obj.assetId) s.appendChild(field('Fit', selectInput([['cover', 'Cover'], ['contain', 'Contain'], ['fill', 'Stretch']], obj.fit || 'cover', v => update({ fit: v }))));
        wrap.appendChild(s);
        break;
      }
      case 'video': {
        const s = section('Video');
        const videoAssets = [['', '— none —'], ...project.assets.filter(a => a.kind === 'video').map(a => [a.name, a.name + ' (imported file)'])];
        s.appendChild(field('Asset', selectInput(videoAssets, typeof obj.url === 'string' && videoAssets.some(v => v[0] === obj.url) ? obj.url : '', v => update({ url: v }))));
        s.appendChild(field('URL', textInput(obj.url, v => update({ url: v }), { placeholder: 'https://www.youtube.com/watch?v=…' })));
        s.appendChild(field('Options', el('div', { class: 'row', style: { gap: '12px' } }, [
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.loop, v => update({ loop: v })), el('span', { text: 'Loop' })]),
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.muted, v => update({ muted: v })), el('span', { text: 'Muted' })]),
          el('label', { class: 'row', style: { gap: '4px', fontSize: '11px' } }, [checkboxInput(obj.autoplay, v => update({ autoplay: v })), el('span', { text: 'Autoplay*' })]),
        ])));
        s.appendChild(el('div', {
          class: 'faint', style: { fontSize: '10px', lineHeight: '1.5' },
          text: 'YouTube (watch / youtu.be / Shorts) and Vimeo links embed as players; imported video files play natively (Loop/Muted/Autoplay* apply to files — *autoplay requires muted, browser rule). Only https sources are allowed — anything else is blocked. Code: setVideo("Name", url).',
        }));
        wrap.appendChild(s);
        break;
      }
      case 'input': {
        const s = section('Input');
        s.appendChild(field('Binds variable', selectInput(variableOptions, obj.variableId || '', v => update({ variableId: v || null }))));
        s.appendChild(field('Placeholder', textInput(obj.placeholder, v => update({ placeholder: v }))));
        s.appendChild(field('Font size', numberInput(obj.fontSize, v => update({ fontSize: v }), { min: 6 })));
        wrap.appendChild(s);
        break;
      }
      case 'slider': {
        const s = section('Slider');
        s.appendChild(field('Binds variable', selectInput(variableOptions, obj.variableId || '', v => update({ variableId: v || null }))));
        s.appendChild(field('Min', numberInput(obj.min, v => update({ min: v }))));
        s.appendChild(field('Max', numberInput(obj.max, v => update({ max: v }))));
        s.appendChild(field('Step', numberInput(obj.step, v => update({ step: Math.max(0.01, v) }), { min: 0.01 })));
        s.appendChild(field('Accent', colorInput(obj.fillColor, v => update({ fillColor: v }))));
        wrap.appendChild(s);
        break;
      }
      case 'toggle': {
        const s = section('Toggle');
        s.appendChild(field('Binds variable', selectInput(variableOptions, obj.variableId || '', v => update({ variableId: v || null }))));
        s.appendChild(field('Label', textInput(obj.text, v => update({ text: v }))));
        s.appendChild(field('On color', colorInput(obj.fillColor, v => update({ fillColor: v }))));
        if (!obj.variableId) s.appendChild(field('Switched on', checkboxInput(!!obj.on, v => update({ on: v }))));
        s.appendChild(el('div', {
          class: 'faint', style: { fontSize: '10px', lineHeight: '1.5' },
          text: obj.variableId
            ? 'The bound variable flips when the player clicks it in the game.'
            : 'No variable bound — the switch still flips on click and keeps its own on/off state. Bind a variable to let scripts and events read it.',
        }));
        wrap.appendChild(s);
        break;
      }
      case 'timer': {
        const s = section('Timer');
        s.appendChild(field('Mode', selectInput([['countdown', 'Countdown'], ['stopwatch', 'Stopwatch']], obj.mode, v => update({ mode: v }))));
        s.appendChild(field('Seconds', numberInput(obj.seconds, v => update({ seconds: Math.max(0, v) }), { min: 0 })));
        s.appendChild(field('Auto start', checkboxInput(obj.autoStart, v => update({ autoStart: v }))));
        s.appendChild(field('Font size', numberInput(obj.fontSize, v => update({ fontSize: v }), { min: 6 })));
        s.appendChild(el('div', {
          class: 'faint', style: { fontSize: '10px', lineHeight: '1.5' },
          text: 'Code can read/change self.seconds and self.running. Countdown stops at 0.',
        }));
        wrap.appendChild(s);
        break;
      }
      case 'trigger': {
        const s = section('Trigger Zone');
        const ti = textInput(obj.targetName || '', v => update({ targetName: v }));
        ti.placeholder = 'e.g. Player';
        s.appendChild(field('Target object', ti));
        s.appendChild(el('div', {
          class: 'faint', style: { fontSize: '10px', lineHeight: '1.5' },
          text: 'Invisible at Play. Add On enter / On exit script children — inside them, `other` is the target object.',
        }));
        wrap.appendChild(s);
        break;
      }
      case 'emitter': {
        const s = section('Emitter');
        s.appendChild(field('Particles / sec', numberInput(obj.rate, v => update({ rate: v }), { min: 1, max: 120 })));
        s.appendChild(field('Lifetime (s)', numberInput(obj.life, v => update({ life: v }), { min: 0.1, max: 5, step: 0.1 })));
        s.appendChild(field('Speed', numberInput(obj.speed, v => update({ speed: v }), { min: 10, max: 600 })));
        s.appendChild(field('Angle (°)', numberInput(obj.angle, v => update({ angle: v }), { min: -180, max: 180 })));
        s.appendChild(field('Spread (°)', numberInput(obj.spread, v => update({ spread: v }), { min: 0, max: 360 })));
        s.appendChild(field('Size', numberInput(obj.size, v => update({ size: v }), { min: 2, max: 40 })));
        s.appendChild(field('Gravity', numberInput(obj.gravity === 200 ? 200 : (obj.gravity ?? 200), v => update({ gravity: v }), { min: -400, max: 1000 })));
        s.appendChild(field('Colors (csv)', textInput(obj.colors || '#ffd76e,#ff9e6b', v => update({ colors: v }))));
        s.appendChild(field('Running', checkboxInput(obj.running !== false, v => update({ running: v }))));
        wrap.appendChild(s);
        break;
      }
      case 'tilemap': {
        const tm = section('Tiles');
        const imageAssets = project.assets.filter(a => a.kind === 'image' || /^data:image\//.test(a.dataUrl || ''));
        tm.appendChild(field('Tileset', selectInput([['', '— none —'], ...imageAssets.map(a => [a.id, a.name])],
          obj.tilesetId || '', v => update({ tilesetId: v || null, tiles: new Array((obj.cols || 1) * (obj.rows || 1)).fill('') }))));
        const sizeRow = el('div', { class: 'grid2' });
        sizeRow.append(
          el('div', { class: 'mini-field' }, [el('span', { text: 'Tile W' }), numberInput(obj.tileW || 32, v => update({ tileW: Math.max(4, Math.round(v)) }), { min: 4, max: 256 })]),
          el('div', { class: 'mini-field' }, [el('span', { text: 'Tile H' }), numberInput(obj.tileH || 32, v => update({ tileH: Math.max(4, Math.round(v)) }), { min: 4, max: 256 })]),
        );
        tm.appendChild(sizeRow);
        const gridRow = el('div', { class: 'grid2' });
        gridRow.append(
          el('div', { class: 'mini-field' }, [el('span', { text: 'Columns' }), numberInput(obj.cols || 10, v => this.editor.resizeTilemap(obj, v, obj.rows || 8), { min: 1, max: 128 })]),
          el('div', { class: 'mini-field' }, [el('span', { text: 'Rows' }), numberInput(obj.rows || 8, v => this.editor.resizeTilemap(obj, obj.cols || 10, v), { min: 1, max: 128 })]),
        );
        tm.appendChild(gridRow);
        tm.appendChild(field('Sheet columns', numberInput(obj.sheetCols || 8, v => update({ sheetCols: Math.max(1, Math.round(v)) }), { min: 1, max: 128 })));
        tm.appendChild(el('p', { class: 'faint small', text: 'Sheet columns = how many tiles across the tileset image. Tile index counts left to right, top to bottom.' }));

        const painting = this.editor.tileBrush !== null && this.editor.tileBrush !== undefined;
        tm.appendChild(el('p', { class: 'faint small',
          text: painting
            ? 'Painting tile ' + this.editor.tileBrush + ' — click or drag on the canvas. Shift-click erases.'
            : 'Pick a tile below to start painting on the canvas. Shift-click erases.' }));
        const palette = el('div', { class: 'tile-palette' });
        const sheet = project.assets.find(a => a.id === obj.tilesetId);
        for (let i = 0; i < 64; i++) {
          const selected = this.editor.tileBrush === i;
          const swatch = el('button', {
            class: 'tile-swatch' + (selected ? ' active' : ''),
            type: 'button',
            title: 'Tile ' + i,
            onclick: () => { this.editor.setTileBrush(selected ? null : i); this.render(); },
          });
          if (sheet) {
            const sheetCols = Math.max(1, Math.round(obj.sheetCols || 8));
            swatch.style.backgroundImage = 'url("' + sheet.dataUrl + '")';
            swatch.style.backgroundPosition = (-((i % sheetCols) * (obj.tileW || 32))) + 'px ' + (-Math.floor(i / sheetCols) * (obj.tileH || 32)) + 'px';
          }
          palette.appendChild(swatch);
        }
        tm.appendChild(palette);
        const erase = el('button', { class: 'btn small', type: 'button', text: 'Stop painting',
          onclick: () => { this.editor.setTileBrush(null); this.render(); } });
        const clearBtn = el('button', { class: 'btn small', type: 'button', text: 'Clear map',
          onclick: () => {
            update({ tiles: new Array((obj.cols || 1) * (obj.rows || 1)).fill('') });
            this.editor.commitHistory('Clear tilemap');
          } });
        tm.appendChild(el('div', { class: 'insp-btn-row' }, [erase, clearBtn]));
        tm.appendChild(el('p', { class: 'faint small',
          text: (obj.tiles || []).filter(t => t !== '').length + ' of ' + (obj.cols || 0) * (obj.rows || 0)
            + ' cells painted. Tilemaps are visuals — give one a Hitbox if it should block movement.' }));
        wrap.appendChild(tm);
        break;
      }
      default:
        break;
    }
    // Prefabs (v3.6): save this object as a template, re-sync instances from it
    // v3.14: the 30 new types describe their Inspector in object-kinds.js, so the
    // fields below are generated from that one record instead of a 30-case switch.
    if (OBJECT_KINDS[obj.type]) wrap.appendChild(this.renderKindFields(obj, project));

    const prefs = section('Prefab');
    const prefabs = project.prefabs || [];
    const linked = prefabs.find(pf => pf.id === obj.prefabId);
    if (linked) {
      prefs.appendChild(el('div', { class: 'insp-row' }, [
        el('span', { class: 'faint', text: 'Instance of' }),
        el('b', { text: linked.name }),
      ]));
      prefs.appendChild(buttonRow([
        ['Update from prefab', () => { this.editor.applyPrefab(linked.id); }],
        ['Detach', () => this.editor.detachPrefab(obj)],
      ]));
    }
    prefs.appendChild(buttonRow([
      ['Save as prefab…', async () => {
        const name = await promptDialog('Prefab name', obj.name);
        if (name) this.editor.savePrefab(obj, name);
      }],
    ]));
    if (!prefabs.length) {
      prefs.appendChild(el('p', { class: 'faint small', text: 'A prefab is a template: place copies, edit the template once, then Update from prefab.' }));
    }
    wrap.appendChild(prefs);

    return wrap;
  }

  /**
   * Inspector section for a v3.14 object type, generated from its `fields` spec.
   * Adding a field to object-kinds.js is enough — no edits here.
   */
  renderKindFields(obj, project) {
    const kind = OBJECT_KINDS[obj.type];
    const update = patch => this.editor.updateObject(obj.id, patch);
    const s = section(kind.label);
    const variableOptions = [['', '— none —'], ...project.variables.map(v => [v.id, v.name])];
    const objectOptions = [['', '— none —'], ...project.objects.filter(o => o.id !== obj.id).map(o => [o.id, o.name])];
    for (const fieldSpec of kind.fields || []) {
      const { key, kind: k, label, options } = fieldSpec;
      const value = obj[key];
      if (k === 'text') s.appendChild(field(label, textInput(value ?? '', v => update({ [key]: v }))));
      else if (k === 'area') s.appendChild(field(label, textInput(value ?? '', v => update({ [key]: v }))));
      else if (k === 'num') s.appendChild(field(label, numberInput(value ?? 0, v => update({ [key]: v }), { min: fieldSpec.min, max: fieldSpec.max, step: fieldSpec.step ?? 1 })));
      else if (k === 'color') s.appendChild(field(label, colorInput(value, v => update({ [key]: v }))));
      else if (k === 'bool') s.appendChild(field(label, checkboxInput(!!value, v => update({ [key]: v }))));
      else if (k === 'select') s.appendChild(field(label, selectInput(options.map(([v, l]) => [String(v), l]), String(value ?? options[0]?.[0] ?? ''), v => update({ [key]: v }))));
      else if (k === 'var') s.appendChild(field(label, selectInput(variableOptions, value || '', v => update({ [key]: v || null }))));
      else if (k === 'object') s.appendChild(field(label, selectInput(objectOptions, project.objects.find(o => o.name === value)?.id || '', v => {
        const target = project.objects.find(o => o.id === v);
        update({ [key]: target ? target.name : '' });
      })));
      else if (k === 'list') s.appendChild(field(label, textInput(value ?? '', v => update({ [key]: v }), { placeholder: 'One,Two,Three' })));
      else if (k === 'icon') {
        const select = selectInput(ICON_NAMES.map(name => [name, name]), value || 'play', v => update({ [key]: v }));
        select.title = 'Every glyph the editor ships';
        s.appendChild(field(label, select));
      }
    }
    if (kind.hint) s.appendChild(el('p', { class: 'faint small', text: kind.hint }));
    // Form widgets are useless without a variable to write into; offer the fix.
    if (['dropdown', 'listbox', 'radio', 'checkbox', 'textarea', 'dial', 'progressring'].includes(obj.type) && !obj.variableId) {
      s.appendChild(buttonRow([
        ['Create a variable for it', async () => {
          const name = await promptDialog('New variable', 'Name', (obj.name || 'Value').replace(/\s+/g, ''));
          if (!name) return;
          const variable = createVariable(project, { name, type: obj.type === 'checkbox' ? 'boolean' : 'number', value: 0 });
          project.variables.push(variable);
          update({ variableId: variable.id });
          this.editor.commitHistory('Add variable');
          this.editor.scheduleAutosave();
          this.render();
          toast(`Variable “${name}” created and bound`, 'success');
        }],
      ]));
    }
    return s;
  }

  /** Sprite-sheet slicing dialog: one image in, N frames out. */
  openSliceDialog(obj) {
    const project = this.editor.project;
    const imageAssets = project.assets.filter(a => a.kind === 'image' || /^data:image\//.test(a.dataUrl || ''));
    if (!imageAssets.length) {
      toast('Import an image first — slicing needs a sheet to cut.');
      return;
    }
    const state = { assetId: imageAssets[0].id, cols: 4, rows: 1, count: 0, margin: 0, spacing: 0 };
    const content = el('div', { class: 'slice-form' });
    const numberField = (label, key, opts = {}) => {
      const input = el('input', {
        type: 'number', value: String(state[key]), min: String(opts.min ?? 0), max: String(opts.max ?? 512),
        oninput: e => { state[key] = Math.max(opts.min ?? 0, Math.min(opts.max ?? 512, Number(e.target.value) || 0)); },
      });
      return el('label', { class: 'slice-field' }, [el('span', { text: label }), input]);
    };
    content.append(
      el('label', { class: 'slice-field' }, [
        el('span', { text: 'Sheet' }),
        selectInput(imageAssets.map(a => [a.id, a.name]), state.assetId, v => { state.assetId = v; }),
      ]),
      el('div', { class: 'slice-grid' }, [
        numberField('Columns', 'cols', { min: 1, max: 64 }),
        numberField('Rows', 'rows', { min: 1, max: 64 }),
        numberField('Max frames (0 = all)', 'count', { min: 0, max: 512 }),
        numberField('Margin', 'margin', { min: 0, max: 64 }),
        numberField('Spacing', 'spacing', { min: 0, max: 64 }),
      ]),
      el('p', { class: 'faint small', text: 'Cells are cut left to right, top to bottom, and added as image assets plus frames on this object.' }),
    );
    openModal({
      title: 'Slice sprite sheet',
      content,
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Slice', primary: true, value: 'slice' },
      ],
    }).then(async choice => {
      if (choice !== 'slice') return;
      try {
        const result = await this.editor.sliceSheet(obj, state.assetId, {
          cols: state.cols, rows: state.rows, count: state.count, margin: state.margin, spacing: state.spacing,
        });
        toast(`Sliced ${result.count} frames.`);
      } catch (error) {
        toast(error.message || 'Slicing failed.', 'error');
      }
    });
  }

  renderScript(obj) {
    const s = section('Scripts');
    const list = obj.codeScripts || [];
    if (!list.length) {
      s.appendChild(el('div', { class: 'faint', style: { fontSize: '11px', padding: '2px 0 6px' }, text: 'No scripts yet. Scripts live in the Explorer — click + on this object.' }));
    }
    for (const sc of list) {
      const row = el('div', { class: 'insp-script-row' }, [
        el('span', { class: 'is-name', text: sc.name }),
        el('span', { class: 'is-hook', text: {
          init: 'On create', update: 'Every frame', click: 'On click', hover: 'On hover', unhover: 'On unhover',
          enter: 'On enter', exit: 'On exit', purchase: 'On purchase', broke: 'When unaffordable', timer: 'When timer ends',
        }[sc.hook] || sc.hook }),
        el('button', { class: 'btn small', text: 'Edit', onclick: () => this.editor.openScript(obj, sc) }),
      ]);
      s.appendChild(row);
    }
    s.appendChild(el('button', {
      class: 'btn small block', text: '+ Add script',
      onclick: () => this.editor.addScript(obj),
    }));
    return s;
  }
}