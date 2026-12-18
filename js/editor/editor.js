import { el, clear, toast, iconBtn, contextMenu, promptDialog, confirmDialog, openModal } from '../ui.js';
import { icon } from '../icons.js';
import { normalizeProject, createProject, createObject, TYPE_DEFS, getObjectById, cloneObject } from '../model.js';
import { OBJECT_KINDS, KIND_CATEGORIES } from '../object-kinds.js';
import { PRESETS, PRESET_CATEGORIES, createFromPreset, searchPresets } from './presets.js';
import { PREF_DEFS, allPrefs, setPref, resetPrefs, getPref } from './prefs.js';
import { ModulesPanel } from './modules.js';
import { History } from '../history.js';
import { sliceRects, sliceImageToFrames, loadImage } from '../sheet.js';
import { putProject, isPersistent, storageWarning } from '../storage.js';
import { debounce, deepClone, uid, toNumber, clamp } from '../util.js';
import { Workspace } from './workspace.js';
import { Inspector } from './inspector.js';
import { Hierarchy } from './hierarchy.js';
import { AssetsPanel } from './assets.js';
import { EventsPanel } from './events.js';
import { VariablesPanel } from './variables.js';
import { DebugPanel } from './debug.js';
import { BottomPanel } from './bottomPanel.js';
import { ScriptEditor } from './scriptEditor.js';
import { BlocksEditor } from './blocks.js';
import { GameRuntime } from '../runtime/runtime.js';

export class Editor {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.project = null;
    this.selection = [];
    this.built = false;
    this.runtime = null;
    this.showHitboxes = false;
    this.saveState = 'saved';
    // debounce window follows the "Autosave every" preference (seconds → ms)
    this.autosave = debounce(() => this.save(), Math.max(2, getPref('autosaveSeconds')) * 1000);
  }

  /* ================= lifecycle ================= */
  open(project) {
    this.project = normalizeProject(project);
    this.selection = [];
    this.root.classList.remove('hidden');
    if (!this.built) this.buildUI();
    this.history = new History({
      limit: Math.round(getPref('undoDepth')),
      getState: () => this.project,
      setState: state => {
        this.project = state;
        this.selection = this.selection.filter(id => this.project.objects.some(o => o.id === id));
        this.refreshAll();
      },
      onChange: () => this.updateHistoryButtons(),
    });
    this.history.reset();
    this.refreshAll();
    this.openScriptTabs = [];
    this.scriptEditor.close();
    this.renderScriptTabs();
    this.setView('scene');
    const startZoom = Number(getPref('defaultZoom'));
    // 0 means "fit the whole scene in view"; any other value is a typed percentage
    if (startZoom > 0) this.workspace.setZoom(startZoom / 100, null, false);
    else this.workspace.fitView();
    const wantHitboxes = getPref('hitboxesOnOpen') === true;
    if (wantHitboxes !== this.showHitboxes) this.toggleHitboxes(wantHitboxes);
    this.log(`Opened project "${this.project.name}"`, 'ok');
    this.setSaveState('saved');
    this.updateStorageBanner();
    if (!this._unloadGuard) { // flush pending autosave when the tab closes/refreshes with unsaved edits
      this._unloadGuard = () => { if (this.project && this.saveState === 'dirty') this.autosave.flush?.(); };
      window.addEventListener('beforeunload', this._unloadGuard);
      // S3 fix (2026-12): pagehide/visibilitychange fire earlier than unload and
      // while async IDB writes can still complete — far fewer lost final edits.
      this._visGuard = () => { if (document.visibilityState === 'hidden' && this.project && this.saveState === 'dirty') this.autosave.flush?.(); };
      document.addEventListener('visibilitychange', this._visGuard);
    }
  }

  close() {
    this.stopRuntime();
    this.autosave.flush?.();
    this.storageBanner = null;
    if (this.workspace) { this.workspace.destroy(); this.workspace = null; } // B1
    this.root.classList.add('hidden');
    this.project = null;
    this.built = false;
    clear(this.root);
  }

  buildUI() {
    clear(this.root);
    // Custom menus everywhere: suppress the browser default inside the editor.
    // (Panel-specific contextmenu handlers still fire normally.)
    // B1 fix (2026-12): bind once for the lifetime of this Editor — buildUI()
    // runs again after every project re-open; duplicate binds made one Ctrl+Z
    // undo N steps (N = re-opens).
    if (!this._contextMenuBound) {
      this.root.addEventListener('contextmenu', e => e.preventDefault());
      this._contextMenuBound = true;
    }
    this.root.appendChild(this.buildTopbar());
    this.storageBanner = null;
    this.updateStorageBanner(); // visible warning when saves cannot survive a reload

    const main = el('div', { class: 'editor-main' });

    // left sidebar: two libraries — the raw object types, and ready-made objects
    // that are an existing type plus useful defaults and a small script.
    this.leftSidebar = el('div', { class: 'left-sidebar' });
    this.leftSidebar.appendChild(el('div', { class: 'panel-title', text: 'Create' }));
    this.createTab = 'presets';
    this.createQuery = '';

    const tabs = el('div', { class: 'create-tabs' });
    const tabBtn = (id, label, title) => el('button', {
      class: 'create-tab', text: label, title,
      onclick: () => {
        this.createTab = id;
        // a filter typed for one library must not leave the other one blank
        this.createQuery = '';
        if (this.createSearchInput) this.createSearchInput.value = '';
        this.renderCreatePanel();
      },
    });
    this.createTabs = {
      presets: tabBtn('presets', 'Ready-made', 'Complete objects: defaults and a working script attached'),
      types: tabBtn('types', 'Objects', 'The raw object types — everything here is also used by the ready-made list'),
    };
    tabs.append(this.createTabs.presets, this.createTabs.types);

    const search = el('input', {
      class: 'input create-search', type: 'search', placeholder: 'Search…',
      title: 'Filter by name — works on both tabs',
    });
    this.createSearchInput = search;
    search.addEventListener('input', () => { this.createQuery = search.value; this.renderCreatePanelBody(); });
    search.addEventListener('keydown', e => e.stopPropagation());

    this.createBody = el('div', { class: 'obj-create' });
    this.leftSidebar.append(tabs, search, this.createBody);
    this.renderCreatePanel();

    // center: Scene / Game view tabs (Unity style)
    const center = el('div', { class: 'center-col' });
    this.viewTabs = el('div', { class: 'view-tabs' });
    this.sceneTab = el('button', { class: 'view-tab active', text: 'Scene', onclick: () => this.setView('scene') });
    this.gameTab = el('button', { class: 'view-tab', text: 'Game', onclick: () => { if (this.runtime) this.setView('game'); else this.play(false); } });
    this.scriptTabs = el('div', { class: 'script-tabs' });
    this.viewTabs.append(this.sceneTab, this.gameTab, this.scriptTabs);
    // scene bar: chips per scene + add button (real scenes with own sizes)
    this.sceneBar = el('div', { class: 'scene-bar' });
    const views = el('div', { class: 'views' });
    this.workspaceHost = el('div', { class: 'view' });
    this.gameHost = el('div', { class: 'view game-col hidden' });
    this.scriptHost = el('div', { class: 'view script-view hidden' });
    views.append(this.workspaceHost, this.gameHost, this.scriptHost);
    center.append(this.viewTabs, this.sceneBar, views);

    // right: Explorer (top) + Properties (bottom) — Roblox Studio style
    this.rightSidebar = el('div', { class: 'right-sidebar' });
    const explorer = el('div', { class: 'explorer' });
    explorer.appendChild(el('div', { class: 'panel-title', text: 'Explorer' }));
    this.explorerHost = el('div', { class: 'explorer-body' });
    explorer.appendChild(this.explorerHost);
    const props = el('div', { class: 'properties' });
    props.appendChild(el('div', { class: 'panel-title', text: 'Properties' }));
    this.inspectorHost = el('div', { class: 'properties-body' });
    props.appendChild(this.inspectorHost);
    const splitProps = el('div', { class: 'splitter splitter-props' });
    this.rightSidebar.append(explorer, splitProps, props);
    // drag to resize Explorer vs Properties
    (() => {
      let startY = 0, startH = 0;
      splitProps.addEventListener('pointerdown', ev => {
        ev.preventDefault();
        splitProps.setPointerCapture(ev.pointerId);
        startY = ev.clientY; startH = explorer.getBoundingClientRect().height;
        const move = m => {
          const nh = Math.min(Math.max(80, startH + (m.clientY - startY)), this.rightSidebar.clientHeight - 120);
          explorer.style.height = nh + 'px';
          explorer.style.flex = '0 0 ' + nh + 'px';
        };
        const up = () => {
          splitProps.removeEventListener('pointermove', move);
          splitProps.removeEventListener('pointerup', up);
        };
        splitProps.addEventListener('pointermove', move);
        splitProps.addEventListener('pointerup', up);
      });
      splitProps.addEventListener('dblclick', () => { explorer.style.height = ''; explorer.style.flex = ''; });
    })();

    // bottom: tabbed dock (Code / Variables / Events / Assets / Console)
    this.bottomHost = el('div', { class: 'bottom-panel' });
    this.statusBar = el('div', { class: 'statusbar' });

    main.append(this.leftSidebar, center, this.rightSidebar, this.bottomHost, this.statusBar);
    this.root.appendChild(main);
    this.addSplitters(main);

    if (this.workspace) this.workspace.destroy(); // B1: detach old window pointer listeners
    this.workspace = new Workspace(this.workspaceHost, this);
    this.inspector = new Inspector(this.inspectorHost, this);
    this.hierarchy = new Hierarchy(this.explorerHost, this);
    this.assets = new AssetsPanel(el('div'), this);
    this.events = new EventsPanel(el('div'), this);
    this.variables = new VariablesPanel(el('div'), this);
    this.modules = new ModulesPanel(el('div'), this);
    this.debug = new DebugPanel(el('div'), this);
    this.scriptEditor = new ScriptEditor(this.scriptHost, this);
    this.blocksEditor = new BlocksEditor(this);
    this.openScriptTabs = []; // [{ objId, scriptId } | { gameKey, scriptId }]

    this.bottom = new BottomPanel(this.bottomHost, this, {
      variables: this.variables,
      modules: this.modules,
      events: this.events,
      assets: this.assets,
      debug: this.debug,
    });

    this.bindKeyboard();
    this.built = true;
  }

  setView(v) {
    this.view = v;
    this.sceneTab.classList.toggle('active', v === 'scene');
    this.gameTab.classList.toggle('active', v === 'game');
    this.workspaceHost.classList.toggle('hidden', v !== 'scene');
    this.gameHost.classList.toggle('hidden', v !== 'game');
    this.scriptHost.classList.toggle('hidden', v !== 'script');
    [...this.scriptTabs.children].forEach(t =>
      t.classList.toggle('active', v === 'script' && t.dataset.scriptId === this.scriptEditor.current?.scriptId));
    if (v === 'game' && this.runtime && this._fitGame) this._fitGame();
    if (v === 'scene' && this.workspace) this.workspace.renderSelection();
    this.updateStatus();
  }

  /* ================= resizable panels ================= */
  addSplitters(main) {
    const defaults = { '--col-left': 210, '--col-right': 320, '--dock': 150 };
    const val = name => parseFloat(main.style.getPropertyValue(name)) || defaults[name];
    const mk = (cls, prop, min, max, calc) => {
      const s = el('div', { class: cls, title: 'Drag to resize · double-click to reset' });
      s.addEventListener('pointerdown', e => {
        e.preventDefault();
        const x0 = e.clientX, y0 = e.clientY, base = val(prop);
        const move = ev => main.style.setProperty(prop, clamp(calc(base, ev, x0, y0), min, max) + 'px');
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          document.body.style.userSelect = '';
          this.workspace?.fitView?.();
        };
        document.body.style.userSelect = 'none';
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
      s.addEventListener('dblclick', () => { main.style.removeProperty(prop); this.workspace?.fitView?.(); });
      main.appendChild(s);
    };
    mk('splitter splitter-left', '--col-left', 120, 420, (b, ev, x0) => b + (ev.clientX - x0));
    mk('splitter splitter-right', '--col-right', 220, 560, (b, ev, x0) => b - (ev.clientX - x0));
    mk('splitter splitter-bottom', '--dock', 90, 520, (b, ev, x0, y0) => b - (ev.clientY - y0));
  }

  /* ================= script children ================= */
  addScript(obj, hook = 'update') {
    const names = {
      update: 'Script', click: 'OnClick', init: 'OnStart', enter: 'OnEnter', exit: 'OnExit',
      hover: 'OnHover', unhover: 'OnUnhover', purchase: 'OnPurchase', broke: 'OnUnaffordable', timer: 'OnTimerEnd',
    };
    const script = { id: uid('scr'), name: names[hook] || 'Script', hook, code: '' };
    obj.codeScripts = obj.codeScripts || [];
    obj.codeScripts.push(script);
    this.commitHistory('Add script');
    this.scheduleAutosave();
    this.hierarchy.render();
    this.inspector.render();
    this.openScript(obj, script);
    return script;
  }

  openScript(obj, script) {
    if (!this.openScriptTabs.some(t => t.scriptId === script.id)) {
      this.openScriptTabs.push({ objId: obj.id, scriptId: script.id });
      this.renderScriptTabs();
    }
    this.scriptEditor.open(obj, script);
    this.setView('script');
  }

  openGameScript(key) {
    const scriptId = 'game-' + key;
    if (!this.openScriptTabs.some(t => t.scriptId === scriptId)) {
      this.openScriptTabs.push({ gameKey: key, scriptId });
      this.renderScriptTabs();
    }
    this.scriptEditor.openGame(key);
    this.setView('script');
  }

  closeScript(scriptId) {
    this.openScriptTabs = this.openScriptTabs.filter(t => t.scriptId !== scriptId);
    if (this.scriptEditor.current?.scriptId === scriptId) {
      this.scriptEditor.close();
      const next = this.openScriptTabs[this.openScriptTabs.length - 1];
      if (next) {
        const obj = this.project.objects.find(o => o.id === next.objId);
        const script = obj?.codeScripts.find(s => s.id === next.scriptId);
        if (obj && script) { this.scriptEditor.open(obj, script); this.setView('script'); }
        else this.setView('scene');
      } else this.setView('scene');
    }
    this.renderScriptTabs();
  }

  updateScriptTabTitle(script) {
    const tab = [...this.scriptTabs.children].find(t => t.dataset.scriptId === script.id);
    if (tab) tab.querySelector('.st-name').textContent = script.name;
  }

  renderScriptTabs() {
    clear(this.scriptTabs);
    for (const t of this.openScriptTabs) {
      let label;
      if (t.gameKey) label = { onStart: 'On start', onUpdate: 'On update', onClick: 'On click', onKey: 'On key', onScene: 'On scene' }[t.gameKey] || t.gameKey;
      else {
        const obj = this.project.objects.find(o => o.id === t.objId);
        const script = obj?.codeScripts?.find(s => s.id === t.scriptId);
        if (!script) continue;
        label = script.name;
      }
      const tab = el('button', { class: 'view-tab script-tab', dataset: { scriptId: t.scriptId } });
      tab.appendChild(el('span', { class: 'icon-slot', html: icon('code', 11) }));
      tab.appendChild(el('span', { class: 'st-name', text: label }));
      const x = el('span', { class: 'st-close', html: '✕', title: 'Close tab' });
      x.addEventListener('click', e => { e.stopPropagation(); this.closeScript(t.scriptId); });
      tab.appendChild(x);
      tab.addEventListener('click', () => {
        if (t.gameKey) this.openGameScript(t.gameKey);
        else {
          const obj = this.project.objects.find(o => o.id === t.objId);
          const script = obj?.codeScripts.find(s => s.id === t.scriptId);
          if (obj && script) this.openScript(obj, script);
        }
      });
      this.scriptTabs.appendChild(tab);
    }
  }

  buildTopbar() {
    const bar = el('div', { class: 'topbar' });

    this.nameInput = el('input', { class: 'proj-name', value: this.project?.name || '' });
    this.nameInput.addEventListener('change', () => {
      const name = this.nameInput.value.trim();
      if (!name) { this.nameInput.value = this.project.name; return; }
      this.project.name = name;
      this.commitHistory('Rename project');
      this.scheduleAutosave();
    });
    bar.appendChild(this.nameInput);
    bar.appendChild(el('div', { class: 'tb-sep' }));

    bar.appendChild(iconBtn('home', 'Back to dashboard', () => this.app.showDashboard()));
    bar.appendChild(el('div', { class: 'tb-sep' }));

    this.saveBtn = iconBtn('save', 'Save (Ctrl+S)', () => this.save(true));
    this.undoBtn = iconBtn('undo', 'Undo (Ctrl+Z)', () => this.undo());
    this.redoBtn = iconBtn('redo', 'Redo (Ctrl+Shift+Z)', () => this.redo());
    bar.append(this.saveBtn, this.undoBtn, this.redoBtn);

    this.saveStateLabel = el('span', { class: 'save-state', text: 'Saved' });
    bar.appendChild(this.saveStateLabel);
    bar.appendChild(el('div', { class: 'spacer' }));

    // Unity-style centered play controls
    const playGroup = el('div', { class: 'play-group' });
    this.playBtn = iconBtn('play', 'Play (runs your code in the Game view)', () => this.play(false));
    this.pauseBtn = iconBtn('pause', 'Pause or resume (Shift+P) — then F10 steps one frame', () => this.togglePauseRuntime());
    this.stepBtn = iconBtn('step', 'Step one frame while paused (F10)', () => this.stepRuntime());
    this.previewBtn = iconBtn('monitor', 'Preview (floating window)', () => this.play(true));
    this.stopBtn = iconBtn('stop', 'Stop runtime', () => this.stopRuntime());
    this.resetPlayBtn = iconBtn('refresh', 'Reset runtime', () => {
      if (!this.runtime) return;
      const errBar = this._gameErrorBar;
      if (errBar) { errBar.classList.add('hidden'); errBar.innerHTML = ''; }
      this.runtime.reset();
    });
    playGroup.append(this.playBtn, this.pauseBtn, this.stepBtn, this.resetPlayBtn, this.stopBtn, this.previewBtn);
    bar.appendChild(playGroup);
    bar.appendChild(el('div', { class: 'spacer' }));

    bar.appendChild(el('button', {
      class: 'btn topbar-add', title: 'Add an object or a ready-made one (Ctrl+Shift+A)',
      text: '＋ Add',
      onclick: () => this.openCreatePalette(),
    }));
    bar.appendChild(iconBtn('code', 'Game code', () => this.openGameScript('onUpdate')));
    bar.appendChild(iconBtn('upload', 'Export standalone HTML game', () => this.exportGame()));
    bar.appendChild(iconBtn('settings', 'Project settings', () => this.openSettingsModal()));

    return bar;
  }

  async exportGame() {
    try {
      const { exportProjectHTML } = await import('../exporter.js');
      await exportProjectHTML(this.project);
      toast('Exported — a standalone .html game file was downloaded', 'success');
    } catch (err) {
      toast('Export failed: ' + err.message, 'error');
    }
  }

  /* ================= panels ================= */
  openInspector() { this.rightSidebar.classList.add('open'); }
  closeInspector() { this.rightSidebar.classList.remove('open'); }

  updateStatus() {
    if (!this.statusBar || !this.project) return;
    clear(this.statusBar);
    this.statusBar.append(
      el('span', { text: this.selection.length ? `${this.selection.length} selected` : 'Canvas' }),
      el('div', { class: 'spacer' }),
      el('span', { text: this.runtime ? '● RUNNING' : '● EDITING', class: this.runtime ? 'sb-run' : '' }),
    );
  }

  openSettingsModal() {
    const s = this.project.settings;
    const num = (label, value, min) => {
      const i = el('input', { class: 'input', type: 'number', value, min: String(min) });
      return { i, row: el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: label }), i]) };
    };
    const w = num('Width', s.width, 160);
    const h = num('Height', s.height, 120);
    const grid = num('Grid size', s.gridSize, 2);
    const bg = el('input', { class: 'input', type: 'color', value: String(s.background || '#12161f').startsWith('img:') ? '#12161f' : s.background });
    const bgImg = el('select', { class: 'input', id: 'bg-asset-pick' });
    bgImg.appendChild(el('option', { value: '', text: '— none (solid color) —', selected: !String(s.background || '').startsWith('img:') }));
    for (const a of (this.project.assets || []).filter(x => x.kind === 'image')) bgImg.appendChild(el('option', { value: 'img:' + a.id, text: a.name, selected: s.background === 'img:' + a.id }));
    bgImg.title = 'Use an imported image as the background of the main scene';
    const showGrid = el('input', { type: 'checkbox' }); showGrid.checked = s.showGrid !== false;
    const snap = el('input', { type: 'checkbox' }); snap.checked = s.snap !== false;
    const chk = (label, input) => el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: label }), input]);
    const slider = (label, value, min, max, stepV, unit) => {
      const range = el('input', { type: 'range', min: String(min), max: String(max), step: String(stepV), value: String(value) });
      const lab = el('span', { class: 'faint', style: { fontSize: '11px', width: '46px', textAlign: 'right' }, text: Math.round(value * 100) / 100 + unit });
      range.addEventListener('input', () => { lab.textContent = Math.round(range.value * 100) / 100 + unit; });
      return { range, row: el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: label }), el('div', { class: 'row', style: { gap: '6px', flex: '1' } }, [range, lab])]), get: () => toNumber(range.value, value) };
    };
    const vol = slider('Master volume', s.volume ?? 1, 0, 1, 0.05, '');
    const grav = slider('Gravity scale', s.gravityScale ?? 1, 0, 3, 0.1, '×');
    // every real scene can be the start scene — not just the ones an object uses
    const sceneList = [...new Set([
      ...(this.project.scenes || []).map(sc => sc.name),
      ...(this.project.objects || []).map(o => o.scene || 'main'),
    ])];
    const startScene = el('input', { class: 'input', type: 'text', value: s.startScene ?? '', placeholder: 'none — all objects visible', list: 'scene-list' });
    const dl = el('datalist', { id: 'scene-list' });
    for (const sc of sceneList) dl.appendChild(el('option', { value: sc }));
    const numField = (label, value, ph) => {
      const i = el('input', { class: 'input', type: 'number', value: value || '', min: '0', placeholder: ph });
      return { row: el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: label }), i]), i };
    };
    const worldW = numField('World width', s.worldWidth, '0 = same as view');
    const worldH = numField('World height', s.worldHeight, '0 = same as view');

    // --- v3.12 runtime settings (each one is read by the game loop itself) ---
    const showFps = el('input', { type: 'checkbox' }); showFps.checked = s.showFps === true;
    const physicsOn = el('input', { type: 'checkbox' }); physicsOn.checked = s.physicsEnabled !== false;
    const pauseHidden = el('input', { type: 'checkbox' }); pauseHidden.checked = s.autoPauseOnBlur !== false;
    const frameCap = el('select', { class: 'input' });
    for (const cap of [0, 30, 60, 120, 144, 240]) {
      frameCap.appendChild(el('option', { value: String(cap), text: cap ? cap + ' fps' : 'uncapped', selected: Number(s.frameCap) === cap }));
    }
    const speed = slider('Game speed', s.timeScale ?? 1, 0.25, 2, 0.05, '×');
    const maxStep = el('input', { class: 'input', type: 'number', step: '0.01', min: '0.004', max: '0.5', value: String(s.maxDt ?? 0.1) });

    const presets = el('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } }, [
      ...[['Phone 390×844', 390, 844], ['Square 600×600', 600, 600], ['Desktop 960×600', 960, 600], ['Wide 1280×720', 1280, 720]]
        .map(([label, pw, ph]) => el('button', {
          class: 'btn', text: label,
          onclick: () => { w.i.value = pw; h.i.value = ph; },
        })),
    ]);

    // two tabs: what the PLAYER sees vs how the EDITOR behaves — no more mixed pile
    const gameTab = el('div', {}, [
      el('div', { class: 'faint', style: { fontSize: '10px', marginBottom: '6px' }, text: 'SIZE PRESETS' }),
      presets,
      el('div', { style: { height: '8px' } }),
      w.row, h.row,
      el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: 'Background' }), bg]),
      el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: 'Background image' }), bgImg]),
      el('div', { style: { height: '8px' } }),
      el('div', { class: 'faint', style: { fontSize: '10px', marginBottom: '6px' }, text: 'GAMEPLAY' }),
      vol.row, grav.row, worldW.row, worldH.row,
      el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: 'Start scene' }), startScene, dl]),
      el('div', { style: { height: '10px' } }),
      el('div', { class: 'faint', style: { fontSize: '10px', marginBottom: '6px' }, text: 'RUNTIME — HOW THE GAME RUNS' }),
      chk('Show FPS counter', showFps),
      el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: 'Frame cap' }), frameCap]),
      chk('Physics (gravity & collisions)', physicsOn),
      chk('Pause when the tab is hidden', pauseHidden),
      speed.row,
      el('div', { class: 'cond-row' }, [
        el('span', { class: 'field-label', text: 'Largest time step' }),
        el('div', { class: 'row', style: { gap: '6px', flex: '1' } }, [maxStep, el('span', { class: 'faint', style: { fontSize: '11px' }, text: 's' })]),
      ]),
    ]);
    const prefSection = el('div', {});
    const editorTab = el('div', { class: 'hidden' }, [
      el('div', { class: 'faint', style: { fontSize: '10px', marginBottom: '6px' }, text: 'WORKSPACE HELPERS (never affect the exported game)' }),
      grid.row,
      chk('Show grid', showGrid),
      chk('Snap objects to grid & edges', snap),
      el('div', { style: { height: '12px' } }),
      el('div', { class: 'faint', style: { fontSize: '10px', marginBottom: '6px' }, text: 'PREFERENCES (this browser, not this project)' }),
      prefSection,
    ]);
    // One control per declared preference, generated from PREF_DEFS so the dialog
    // can never drift from what the editor actually reads.
    const prefValues = allPrefs();
    const prefInputs = {};
    const prefRows = Object.entries(PREF_DEFS).map(([name, def]) => {
      const id = `pref-${name}`;
      if (def.kind === 'bool') {
        const input = el('input', { type: 'checkbox', id }); input.checked = prefValues[name] === true;
        prefInputs[name] = () => input.checked;
        return chk(def.label, input);
      }
      const input = el('input', {
        class: 'input', type: 'number', id, value: String(prefValues[name]),
        min: String(def.min), max: String(def.max), style: { maxWidth: '90px' },
      });
      prefInputs[name] = () => toNumber(input.value, def.def);
      return el('div', { class: 'cond-row' }, [
        el('span', { class: 'field-label', text: def.label + (def.unit ? ` (${def.unit})` : '') }),
        input,
      ]);
    });
    const resetPrefsBtn = el('button', {
      class: 'btn', text: 'Reset preferences to defaults',
      onclick: () => {
        const defaults = resetPrefs();
        for (const [name, def] of Object.entries(PREF_DEFS)) {
          const input = content.querySelector(`#pref-${name}`);
          if (!input) continue;
          if (def.kind === 'bool') input.checked = defaults[name] === true;
          else input.value = String(defaults[name]);
        }
        this.applyPrefs();
        toast('Preferences reset to defaults');
      },
    });
    prefRows.push(el('div', { class: 'row', style: { marginTop: '8px' } }, [resetPrefsBtn]));
    prefSection.append(...prefRows);

    const gameBtn = el('button', { class: 'btn settings-tab primary', text: '🎮 Game', onclick: () => pick('game') });
    const editorBtn = el('button', { class: 'btn settings-tab', text: '🛠 Editor', onclick: () => pick('editor') });
    const pick = which => {
      gameTab.classList.toggle('hidden', which !== 'game');
      editorTab.classList.toggle('hidden', which !== 'editor');
      gameBtn.classList.toggle('primary', which === 'game');
      editorBtn.classList.toggle('primary', which === 'editor');
    };
    const content = el('div', {}, [
      el('div', { class: 'row', style: { gap: '6px', marginBottom: '10px' } }, [gameBtn, editorBtn]),
      gameTab,
      editorTab,
    ]);

    openModal({
      title: `Settings — ${this.project.name}`,
      content,
      actions: [{ label: 'Cancel', value: false }, { label: 'Apply', value: true, primary: true }],
    }).then(applied => {
      if (!applied) return;
      this.log('Settings applied');
      s.width = Math.max(160, toNumber(w.i.value, s.width));
      s.height = Math.max(120, toNumber(h.i.value, s.height));
      s.gridSize = Math.max(2, toNumber(grid.i.value, s.gridSize));
      s.background = bgImg.value || bg.value;
      const mainSc = (this.project.scenes || []).find(x => x.name.toLowerCase() === 'main');
      if (mainSc) mainSc.background = s.background;
      s.showGrid = showGrid.checked;
      s.snap = snap.checked;
      s.volume = Math.min(1, Math.max(0, vol.get()));
      s.gravityScale = Math.min(3, Math.max(0, grav.get()));
      s.worldWidth = Math.max(0, toNumber(worldW.i.value, 0));
      s.worldHeight = Math.max(0, toNumber(worldH.i.value, 0));
      s.startScene = startScene.value.trim();
      s.showFps = showFps.checked;
      s.frameCap = toNumber(frameCap.value, 0);
      s.physicsEnabled = physicsOn.checked;
      s.autoPauseOnBlur = pauseHidden.checked;
      s.timeScale = Math.round(speed.get() * 100) / 100;
      s.maxDt = Math.min(0.5, Math.max(1 / 240, toNumber(maxStep.value, 0.1)));
      for (const [name, read] of Object.entries(prefInputs)) setPref(name, read());
      this.applyPrefs();
      this.onSettingsChanged();
      this.inspector.render();
      this.debouncedCommit();
      this.log('Project settings updated');
    });
  }

  /* ================= context menus ================= */
  showObjectMenu(obj, x, y) {
    const menu = [
      { label: 'Rename…', onClick: async () => {
          const name = await promptDialog('Rename object', 'Name', obj.name);
          if (!name || name === obj.name) return;
          obj.name = name;
          this.commitHistory('Rename object');
          this.refreshPanels();
          this.scheduleAutosave();
        } },
      { label: obj.visible === false ? 'Show' : 'Hide', onClick: () => {
          obj.visible = obj.visible === false;
          this.workspace.render();
          this.refreshPanels();
          this.scheduleAutosave();
          this.debouncedCommit();
        } },
      '-',
      { label: obj.locked ? 'Unlock (Ctrl+L)' : 'Lock (Ctrl+L)', onClick: () => this.toggleLock(this.selection.includes(obj.id) ? this.selection : [obj.id]) },
      { label: 'Duplicate', onClick: () => { this.setSelection([obj.id]); this.duplicateSelection(); } },
      { label: 'Bring forward (layer +1)', onClick: () => this.layerOrder('up') },
      { label: 'Send backward (layer −1)', onClick: () => this.layerOrder('down') },
      { label: 'Bring to FRONT (top layer)', onClick: () => this.layerOrder('front') },
      { label: 'Send to BACK (bottom layer)', onClick: () => this.layerOrder('back') },
      '-',
      { label: 'Group selected (Ctrl+G)', disabled: this.selection.length < 2, onClick: () => this.groupSelection() },
      { label: 'Ungroup (Ctrl+Shift+G)', disabled: !this.project.objects.find(o => this.selection.includes(o.id) && o.groupId), onClick: () => this.ungroupSelection() },
      { label: 'Move to scene…', onClick: () => this.moveSelectionToSceneMenu(obj) },
      '-',
      { label: 'Focus', onClick: () => this.focusObject(obj.id) },
      { label: 'Edit code', onClick: () => {
          this.setSelection([obj.id]);
          const first = (obj.codeScripts || [])[0];
          if (first) this.openScript(obj, first);
          else this.addScript(obj);
        } },
      '-',
      { label: this.selection.length > 1 && this.selection.includes(obj.id) ? `Delete ${this.selection.length} objects` : 'Delete', danger: true, onClick: async () => {
          // multi-selection aware: delete ALL selected, not just the right-clicked one
          if (this.selection.length > 1 && this.selection.includes(obj.id)) {
            if (getPref('confirmDelete') && !(await confirmDialog('Delete objects', `Delete all ${this.selection.length} selected objects?`))) return;
            this.deleteSelection();
            return;
          }
          if (getPref('confirmDelete') && !(await confirmDialog('Delete object', `Delete "${obj.name}"? Events targeting it will be detached.`))) return;
          const project = this.project;
          project.objects = project.objects.filter(o => o.id !== obj.id);
          for (const event of project.events) {
            if (event.targetId === obj.id) event.targetId = null;
            event.actions = event.actions.filter(a => !(a.objectId && a.objectId === obj.id));
          }
          this.selection = this.selection.filter(id => id !== obj.id);
          this.workspace.selection.delete(obj.id);
          this.workspace.render();
          this.inspector.render();
          this.hierarchy.render();
          this.commitHistory('Delete object');
          this.scheduleAutosave();
          toast(`Deleted "${obj.name}"`, 'success');
        } },
    ];
    contextMenu(menu, x, y);
  }

  showCanvasMenu(x, y) {
    const project = this.project;
    const selectable = project.objects.filter(o => !o.locked && o.type !== 'folder').map(o => o.id);
    contextMenu([
      { label: 'Select all', onClick: () => this.setSelection(selectable) },
      { label: 'New Folder', onClick: () => { this.newFolder(); this.hierarchy.render(); } },
      { label: 'Paste', disabled: !this._clipboard?.length, onClick: () => this.pasteClipboard() },
      { label: project.settings.showGrid ? 'Hide grid' : 'Show grid', onClick: () => this.toggleGrid() },
      { label: this.showHitboxes ? 'Hide hitboxes (F2)' : 'Show hitboxes (F2)', onClick: () => this.toggleHitboxes() },
      { label: project.settings.snap === false ? 'Enable snapping' : 'Disable snapping', onClick: () => {
          project.settings.snap = project.settings.snap === false;
          this.onSettingsChanged();
          this.debouncedCommit();
        } },
      '-',
      { label: 'Project settings', onClick: () => { this.setSelection([]); this.inspector.render(); this.openInspector(); } },
      { label: 'Fit view', onClick: () => this.workspace.fitView() },
    ], x, y);
  }

  refreshAll() {
    this.renderSceneBar();
    this.workspace.render();
    this.inspector.render();
    this.hierarchy.render();
    this.bottom.renderActive();
    this.nameInput.value = this.project.name;
    this.updateHistoryButtons();
    this.updateStatus();
  }

  refreshPanels() {
    this.renderSceneBar();
    this.workspace.render();
    this.inspector.render();
    this.hierarchy.render();
    this.bottom.renderActive();
  }

  /* ================= scenes (editor) ================= */

  activeScene() {
    const scenes = this.project.scenes || [];
    return scenes.find(sc => sc.name === this._activeScene) || scenes[0] || { name: 'main', width: this.project.settings.width, height: this.project.settings.height, background: this.project.settings.background };
  }

  renderSceneBar() {
    if (!this.sceneBar) return;
    clear(this.sceneBar);
    const scenes = this.project.scenes || [];
    const cur = this.activeScene().name;
    for (const sc of scenes) {
      const chip = el('button', {
        class: 'scene-chip' + (sc.name === cur ? ' active' : ''),
        text: sc.name,
        title: `${sc.name} — ${sc.width}×${sc.height}\nclick: edit this scene\nright-click: rename / size / duplicate / delete`,
        onclick: () => {
          this._activeScene = sc.name;
          // selection context follows the scene: objects of other scenes are not selectable
          const inSc = new Set(this.project.objects.filter(o => (o.scene || 'main') === sc.name || o.persist).map(o => o.id));
          this.selection = this.selection.filter(id => inSc.has(id));
          this.workspace.selection = new Set(this.selection);
          this.refreshPanels();
        },
        oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); this.sceneMenu(sc, e.clientX, e.clientY); },
      });
      this.sceneBar.appendChild(chip);
    }
    this.sceneBar.appendChild(el('button', { class: 'scene-chip scene-add', title: 'New scene', text: '+', onclick: () => this.addScene() }));
    const n = this.project.objects.filter(o => (o.scene || 'main') === cur).length;
    this.sceneBar.appendChild(el('span', { class: 'faint scene-count', text: `${n} object(s) · ${this.activeScene().width}×${this.activeScene().height}` }));
  }

  async addScene(presetName) {
    const name = presetName || await promptDialog('New scene', 'Scene name', 'Level 2');
    if (!name) return;
    const clean = String(name).trim();
    if (!clean) return;
    if ((this.project.scenes || []).some(sc => sc.name.toLowerCase() === clean.toLowerCase())) { toast('Scene name taken', 'error'); return; }
    const s = this.project.settings;
    this.project.scenes.push({ id: uid('scn'), name: clean, width: s.width, height: s.height, background: s.background });
    this._activeScene = clean;
    this.commitHistory(`Scene "${clean}" created`);
    this.refreshPanels();
    this.scheduleAutosave();
  }

  /**
   * Rename a scene and every reference to it (objects, groups, start scene).
   * Kept as a method so the whole operation is testable and so the active-scene
   * marker is captured BEFORE `sc.name` changes — checking afterwards was
   * always false, which threw the user back to the first scene.
   */
  renameScene(sc, rawName) {
    const clean = String(rawName || '').trim();
    if (!clean || clean === sc.name) return false;
    if (this.project.scenes.some(x => x.name.toLowerCase() === clean.toLowerCase() && x !== sc)) {
      toast('Name taken', 'error');
      return false;
    }
    const wasActive = !this._activeScene || this._activeScene === sc.name;
    const old = sc.name;
    for (const o of this.project.objects) if ((o.scene || 'main') === old) o.scene = clean;
    for (const g of this.project.groups || []) if ((g.scene || 'main') === old) g.scene = clean;
    if (String(this.project.settings.startScene || '').toLowerCase() === old.toLowerCase()) this.project.settings.startScene = clean;
    sc.name = clean;
    if (wasActive) this._activeScene = clean;
    this.commitHistory('Rename scene');
    this.refreshPanels();
    this.scheduleAutosave();
    return true;
  }

  /**
   * Duplicate a scene with its objects. cloneObject() already appends the copy
   * to project.objects, so it must NOT be pushed again (the old code did, which
   * put every clone in the list twice under the same id).
   */
  duplicateScene(sc) {
    const copy = deepClone(sc);
    copy.id = uid('scn');
    copy.name = sc.name + ' copy';
    let i = 2;
    while (this.project.scenes.some(x => x.name === copy.name)) copy.name = sc.name + ` copy ${i++}`;
    this.project.scenes.push(copy);
    const members = this.project.objects.filter(o => (o.scene || 'main') === sc.name);
    for (const o of members) {
      const c = cloneObject(o, this.project); // fresh id, pushed exactly once
      c.scene = copy.name;
      c.name = o.name;
      // groups belong to the source scene; a stale id would make the copy get
      // dragged around by edits to that group
      c.groupId = null;
    }
    this._activeScene = copy.name;
    this.commitHistory('Duplicate scene');
    this.refreshPanels();
    this.scheduleAutosave();
    return copy;
  }

  sceneMenu(sc, x, y) {
    contextMenu([
      { label: 'Edit size / background…', onClick: () => this.sceneSettings(sc) },
      { label: 'Rename…', onClick: async () => {
        const n = await promptDialog('Rename scene', 'New name', sc.name);
        if (n) this.renameScene(sc, n);
      } },
      { label: 'Duplicate', onClick: () => this.duplicateScene(sc) },
      { label: 'Delete scene', danger: true, disabled: sc.name.toLowerCase() === 'main' && (this.project.scenes || []).length === 1, onClick: async () => {
        const members = this.project.objects.filter(o => (o.scene || 'main') === sc.name).length;
        if (!(await confirmDialog('Delete scene', `Delete "${sc.name}"? ${members} object(s) in it will be deleted too.`))) return;
        this.project.objects = this.project.objects.filter(o => (o.scene || 'main') !== sc.name);
        this.project.scenes = this.project.scenes.filter(x => x !== sc);
        this.project.groups = (this.project.groups || []).filter(g => (g.scene || 'main') !== sc.name);
        if (this._activeScene === sc.name) this._activeScene = (this.project.scenes[0] || { name: 'main' }).name;
        this.commitHistory('Delete scene'); this.refreshPanels(); this.scheduleAutosave();
      } },
    ], x, y);
  }

  sceneSettings(sc) {
    const w = el('input', { class: 'input', type: 'number', value: sc.width, min: '160', max: '8192' });
    const h = el('input', { class: 'input', type: 'number', value: sc.height, min: '120', max: '8192' });
    // Scene background picker: solid color or an imported image asset
    const bg = el('input', { class: 'input', type: 'color', value: (sc.background || '#12161f').startsWith('img:') ? '#12161f' : sc.background });
    const bgImg = el('select', { class: 'input' });
    bgImg.appendChild(el('option', { value: '', text: '— none (solid color) —', selected: !(sc.background || '').startsWith('img:') }));
    for (const a of (this.project.assets || []).filter(x => x.kind === 'image')) bgImg.appendChild(el('option', { value: 'img:' + a.id, text: a.name, selected: sc.background === 'img:' + a.id }));
    bgImg.title = 'Pick an image asset as this scene\'s background';
    const row = (label, input) => el('div', { class: 'cond-row' }, [el('span', { class: 'field-label', text: label }), input]);
    openModal({
      title: `Scene "${sc.name}" — 160×120 to 8192×8192`,
      content: el('div', {}, [row('Width', w), row('Height', h), row('Background', bg), row('Background image', bgImg),
        el('div', { class: 'faint', style: { fontSize: '11px', marginTop: '8px' }, text: 'Each scene has its own canvas size. gotoScene("' + sc.name + '") switches to it at runtime.' })]),
      actions: [{ label: 'Cancel', value: false }, { label: 'Apply', value: true, primary: true }],
    }).then(applied => {
      if (!applied) return;
      sc.width = Math.min(8192, Math.max(160, toNumber(w.value, sc.width)));
      sc.height = Math.min(8192, Math.max(120, toNumber(h.value, sc.height)));
      sc.background = bgImg.value || bg.value;
      this.commitHistory('Scene settings'); this.refreshPanels(); this.scheduleAutosave();
    });
  }

  /* ================= groups (folders) ================= */

  groupSelection() {
    if (this.selection.length < 2) { toast('Select 2+ objects to group', 'error'); return; }
    const ids = new Set(this.selection);
    const members = this.project.objects.filter(o => ids.has(o.id) && o.type !== 'folder');
    if (members.length < 2) { toast('Folders cannot be grouped — select real objects', 'error'); return; }
    const scene = members[0].scene || 'main';
    if (!members.every(o => (o.scene || 'main') === scene)) { toast('Group members must share one scene', 'error'); return; }
    const g = { id: uid('grp'), name: `Group ${(this.project.groups || []).length + 1}`, scene };
    (this.project.groups = this.project.groups || []).push(g);
    for (const o of members) o.groupId = g.id;
    this.commitHistory(`Grouped ${members.length} objects`);
    this.refreshPanels();
    this.scheduleAutosave();
    toast(`Grouped as "${g.name}" — Ctrl+Shift+G to ungroup`, 'success');
  }

  ungroupGroup(g) {
    for (const o of this.project.objects) if (o.groupId === g.id) o.groupId = null;
    this.project.groups = (this.project.groups || []).filter(x => x.id !== g.id);
    this.commitHistory('Ungroup'); this.refreshPanels(); this.scheduleAutosave();
  }

  ungroupSelection() {
    const ids = new Set(this.selection);
    const gids = new Set(this.project.objects.filter(o => ids.has(o.id) && o.groupId).map(o => o.groupId));
    if (!gids.size) { toast('Selection is not in a group', 'error'); return; }
    for (const o of this.project.objects) if (gids.has(o.groupId)) o.groupId = null;
    this.project.groups = (this.project.groups || []).filter(g => !gids.has(g.id));
    this.commitHistory('Ungroup');
    this.refreshPanels();
    this.scheduleAutosave();
  }

  deleteGroup(g) {
    const members = this.project.objects.filter(o => o.groupId === g.id);
    this.project.objects = this.project.objects.filter(o => o.groupId !== g.id);
    this.project.groups = (this.project.groups || []).filter(x => x.id !== g.id);
    this.setSelection([]);
    this.commitHistory(`Delete group "${g.name}" (${members.length})`);
    this.refreshPanels();
    this.scheduleAutosave();
  }

  /** Focus = select all members + zoom canvas to fit them ("go in"). */
  focusGroup(g) {
    const members = this.project.objects.filter(o => o.groupId === g.id);
    if (!members.length) return;
    this._activeScene = g.scene || 'main';
    this.setSelection(members.map(o => o.id));
    this.workspace.focusObjects(members);
    this.refreshPanels();
  }

  updateHistoryButtons() {
    if (!this.history) return;
    this.undoBtn.disabled = !this.history.canUndo;
    this.redoBtn.disabled = !this.history.canRedo;
  }

  commitHistory(label) {
    this.history?.commit();
    if (label) this.log(label);
    this.updateHistoryButtons();
  }

  undo() {
    if (this.history?.undo()) { this.log('Undo'); this.scheduleAutosave(); }
  }

  redo() {
    if (this.history?.redo()) { this.log('Redo'); this.scheduleAutosave(); }
  }

  /* ================= selection ================= */
  setSelection(ids) {
    this.selection = [...new Set(ids)];
    this.workspace.selection = new Set(this.selection);
    this.workspace.renderSelection();
    this.inspector.render();
    this.hierarchy.render();
    this.updateStatus();
    if (this.selection.length) this.openInspector();
  }

  toggleSelection(id) {
    if (this.selection.includes(id)) this.setSelection(this.selection.filter(s => s !== id));
    else this.setSelection([...this.selection, id]);
  }

  focusObject(id) {
    const obj = getObjectById(this.project, id);
    if (!obj) return;
    const viewport = this.workspace.viewport.getBoundingClientRect();
    this.workspace.panX = viewport.width / 2 - (obj.x + obj.w / 2) * this.workspace.zoom;
    this.workspace.panY = viewport.height / 2 - (obj.y + obj.h / 2) * this.workspace.zoom;
    this.workspace.applyTransform();
  }

  /**
   * Re-read the preferences after the settings dialog changed them. Only the two
   * that live in long-lived objects (the autosave debounce and the history limit)
   * need work here — the rest are read at the moment they are used.
   */
  applyPrefs() {
    this.autosave = debounce(() => this.save(), Math.max(2, getPref('autosaveSeconds')) * 1000);
    if (this.history) this.history.limit = Math.round(getPref('undoDepth'));
  }

  /* ================= the Create panel ================= */

  /** Repaint the tab highlight and the list (call after switching or searching). */
  renderCreatePanel() {
    if (this.createTabs) {
      for (const [id, button] of Object.entries(this.createTabs)) {
        button.classList.toggle('active', id === this.createTab);
      }
    }
    this.renderCreatePanelBody();
  }

  /** Category label + its buttons, one block per category. */
  renderCreatePanelBody() {
    if (!this.createBody) return;
    clear(this.createBody);
    const query = this.createQuery.trim().toLowerCase();

    if (this.createTab === 'types') {
      // raw types keep their old behaviour: click adds, drag drops on the canvas.
      // v3.14 groups them, because 46 unlabelled chips is a wall.
      const matches = (type, def) => !query || def.label.toLowerCase().includes(query) || type.includes(query);
      const typeButton = (type, def) => {
        const button = el('button', { title: `Add ${def.label} — click or drag onto the canvas`, draggable: 'true' });
        button.innerHTML = icon(def.icon, 15);
        button.appendChild(el('span', { text: def.label }));
        button.addEventListener('click', () => this.addObject(type));
        button.addEventListener('dragstart', e => {
          e.dataTransfer.setData('text/clicker-type', type);
          e.dataTransfer.effectAllowed = 'copy';
        });
        return button;
      };
      for (const [type, def] of Object.entries(TYPE_DEFS)) {
        if (OBJECT_KINDS[type] || !matches(type, def)) continue;
        this.createBody.appendChild(typeButton(type, def));
      }
      for (const [cat, types] of Object.entries(KIND_CATEGORIES)) {
        const shown = types.filter(type => TYPE_DEFS[type] && matches(type, TYPE_DEFS[type]));
        if (!shown.length) continue;
        this.createBody.appendChild(el('div', { class: 'create-cat create-cat-types', text: cat }));
        for (const type of shown) this.createBody.appendChild(typeButton(type, TYPE_DEFS[type]));
      }
      if (!this.createBody.children.length) this.createBody.appendChild(el('div', { class: 'create-empty', text: 'No object type matches that.' }));
      return;
    }

    const matches = searchPresets(query);
    if (!matches.length) {
      this.createBody.appendChild(el('div', { class: 'create-empty', text: 'No ready-made object matches that.' }));
      return;
    }
    const known = new Set(PRESET_CATEGORIES);
    const cats = [...PRESET_CATEGORIES, ...[...new Set(matches.map(m => m.cat))].filter(c => !known.has(c))];
    for (const cat of cats) {
      const inCat = matches.filter(m => m.cat === cat);
      if (!inCat.length) continue;
      this.createBody.appendChild(el('div', { class: 'create-cat', text: cat }));
      for (const preset of inCat) {
        const button = el('button', { title: `${preset.hint}\n\n${TYPE_DEFS[preset.type]?.label || preset.type} · click or drag onto the canvas`, draggable: 'true' });
        button.append(el('span', { class: 'create-dot', style: { background: presetColor(preset) } }));
        button.appendChild(el('span', { text: preset.label }));
        button.addEventListener('click', () => this.addPreset(preset));
        button.addEventListener('dragstart', e => {
          e.dataTransfer.setData('text/clicker-preset', preset.id);
          e.dataTransfer.effectAllowed = 'copy';
        });
        this.createBody.appendChild(button);
      }
    }
  }

  /**
   * The full "what can I add" palette: every raw type plus every ready-made
   * object, searchable and grouped. Opened from the Explorer's ＋ button and the
   * top bar, so the whole library is one click from anywhere.
   */
  openCreatePalette() {
    const body = el('div', {});
    const search = el('input', { class: 'input', type: 'search', placeholder: 'Search — “enemy”, “button”, “platform”…' });
    search.addEventListener('keydown', e => e.stopPropagation());
    const list = el('div', { class: 'palette-list' });
    const add = (label, hint, onClick, iconName) => {
      const b = el('button', { class: 'palette-item' }, [
        el('span', { class: 'palette-label', text: label }),
        el('span', { class: 'palette-hint', text: hint }),
      ]);
      if (iconName) {
        const glyph = el('span', { class: 'palette-icon' });
        glyph.innerHTML = icon(iconName, 15);
        b.insertBefore(glyph, b.firstChild);
      }
      b.addEventListener('click', () => { onClick(); });
      return b;
    };
    const render = () => {
      const q = search.value.trim().toLowerCase();
      clear(list);
      // Base types first, then the v3.14 groups. Listing all 46 flat pushed the
      // ready-made presets out of view and made the new types hard to find.
      const baseTypes = Object.entries(TYPE_DEFS).filter(([type]) => !OBJECT_KINDS[type]);
      list.appendChild(el('div', { class: 'palette-cat', text: `Objects (${baseTypes.length})` }));
      for (const [type, def] of baseTypes) {
        if (q && !def.label.toLowerCase().includes(q) && !type.includes(q)) continue;
        list.appendChild(add(def.label, type, () => { this.addObject(type); toast(`Added ${def.label}`); }));
      }
      for (const [cat, types] of Object.entries(KIND_CATEGORIES)) {
        const shown = types.filter(type => {
          const def = TYPE_DEFS[type];
          if (!def) return false;
          return !q || def.label.toLowerCase().includes(q) || type.includes(q);
        });
        if (!shown.length) continue;
        list.appendChild(el('div', { class: 'palette-cat', text: `${cat} — new in v3.14 (${shown.length})` }));
        for (const type of shown) {
          const def = TYPE_DEFS[type];
          list.appendChild(add(def.label, q ? type : `${type} · ${OBJECT_KINDS[type].hint || ''}`, () => {
            this.addObject(type);
            toast(`Added ${def.label}`, 'success');
          }, OBJECT_KINDS[type].icon));
        }
      }
      const presets = searchPresets(q);
      for (const cat of PRESET_CATEGORIES) {
        const inCat = presets.filter(item => item.cat === cat);
        if (!inCat.length) continue;
        list.appendChild(el('div', { class: 'palette-cat', text: `${cat} — ready-made (${inCat.length})` }));
        for (const preset of inCat) {
          list.appendChild(add(preset.label, `${TYPE_DEFS[preset.type]?.label || preset.type} · ${preset.hint}`, () => {
            this.addPreset(preset);
            toast(`Added “${preset.label}”`, 'success');
          }));
        }
      }
      if (!list.children.length) list.appendChild(el('div', { class: 'palette-empty', text: 'Nothing matches that.' }));
    };
    search.addEventListener('input', render);
    body.append(search, list);
    render();
    openModal({
      title: 'Add to the scene',
      content: body,
      width: 520,
      actions: [{ label: 'Done', value: true, primary: true }],
    });
  }

  /** Add a ready-made object at the centre of the view (or at `stagePoint`). */
  addPreset(preset, stagePoint = null) {
    const sc = this.activeScene();
    const point = stagePoint || this.workspace.clientToStage(
      this.workspace.viewport.getBoundingClientRect().left + 60,
      this.workspace.viewport.getBoundingClientRect().top + 60,
    );
    const obj = createFromPreset(preset, this.project, {
      x: Math.round(point.x - preset.w / 2),
      y: Math.round(point.y - preset.h / 2),
      scene: sc.name,
    });
    obj.x = Math.round(Math.max(0, Math.min(obj.x, sc.width - obj.w)));
    obj.y = Math.round(Math.max(0, Math.min(obj.y, sc.height - obj.h)));
    this.workspace.render();
    this.commitHistory(`Add ${preset.label}`);
    this.setSelection([obj.id]);
    this.scheduleAutosave();
    this.log(`Added “${preset.label}” — ${preset.hint}`);
    return obj;
  }

  /* ================= object CRUD ================= */
  addObject(type, stagePoint = null, extra = null) {
    const obj = createObject(type, this.project, extra || {});
    const sc = this.activeScene();
    obj.scene = sc.name;
    const W = sc.width, H = sc.height;
    if (stagePoint) {
      // Dropped from the palette: center the object under the cursor.
      obj.x = Math.round(Math.max(0, Math.min(stagePoint.x - obj.w / 2, W - obj.w)));
      obj.y = Math.round(Math.max(0, Math.min(stagePoint.y - obj.h / 2, H - obj.h)));
    } else {
      // place new objects near the top-left of the current view
      const view = this.workspace.clientToStage(
        this.workspace.viewport.getBoundingClientRect().left + 60,
        this.workspace.viewport.getBoundingClientRect().top + 60,
      );
      obj.x = Math.round(Math.max(0, Math.min(view.x, W - obj.w)));
      obj.y = Math.round(Math.max(0, Math.min(view.y, H - obj.h)));
    }
    this.project.objects.push(obj);
    this.workspace.render();
    this.commitHistory(`Add ${TYPE_DEFS[type].label}`);
    this.setSelection([obj.id]);
    this.scheduleAutosave();
  }

  /* ================= sprite sheets (v3.6) ================= */

  /**
   * Cut an image asset into frames and hand them to an object's animation list.
   * Returns the number of frames created. Throws a readable error when the browser
   * cannot decode the image or has no canvas.
   */
  async sliceSheet(obj, assetId, opts = {}) {
    const asset = (this.project.assets || []).find(a => a.id === assetId);
    if (!asset) throw new Error('Pick an image asset to slice.');
    if (!obj) throw new Error('Select the image object that should receive the frames.');
    const img = await loadImage(asset.dataUrl);
    const width = img.naturalWidth || opts.sheetWidth || 0;
    const height = img.naturalHeight || opts.sheetHeight || 0;
    if (!width || !height) throw new Error('The sheet has no pixel size yet — try again once it has loaded.');
    const rects = sliceRects(width, height, opts);
    if (!rects.length) throw new Error('Those columns and rows do not fit that image. Check the numbers and try again.');
    const frames = sliceImageToFrames(img, rects);
    const firstIndex = (this.project.assets || []).length;
    const newAssets = frames.map((dataUrl, i) => ({
      id: uid('asset'), name: `${asset.name} ${i + 1}`, kind: 'image', dataUrl,
    }));
    this.project.assets.push(...newAssets);
    obj.frames = newAssets.map(a => a.id);
    obj.frameIndex = 0;
    if (!obj.assetId) obj.assetId = newAssets[0].id;
    this.inspector.render();
    this.workspace.render();
    this.commitHistory(`Sliced ${frames.length} frames from ${asset.name}`);
    this.scheduleAutosave();
    return { count: frames.length, firstIndex };
  }

  /* ================= tilemap painting (v3.6) ================= */

  /** Arm the tile brush. `tile` is a sheet index, or -1 to erase. */
  setTileBrush(tile, tilesetId = null) {
    this.tileBrush = tile === null || tile === undefined ? null : Math.round(tile);
    if (tilesetId) this.tileBrushSheet = tilesetId;
    if (this.tileBrush === null) this.commitHistory('Tile brush off');
    this.workspace?.viewport?.classList.toggle('paint-mode', this.tileBrush !== null);
    this.workspace?.render();
  }

  /** Cell under a stage point for a tilemap object, or null when outside it. */
  tilemapCellAt(obj, point) {
    if (!obj || obj.type !== 'tilemap') return null;
    const tw = Math.max(1, obj.tileW || 32), th = Math.max(1, obj.tileH || 32);
    const cols = Math.max(1, obj.cols || 1), rows = Math.max(1, obj.rows || 1);
    const cx = Math.floor((point.x - obj.x) / tw);
    const cy = Math.floor((point.y - obj.y) / th);
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return null;
    return { col: cx, row: cy, index: cy * cols + cx, tw, th };
  }

  /** Paint (or erase with tile = -1) one cell. Returns true when something changed. */
  paintTile(obj, col, row, tile) {
    if (!obj || obj.type !== 'tilemap') return false;
    const cols = Math.max(1, obj.cols || 1), rows = Math.max(1, obj.rows || 1);
    if (col < 0 || row < 0 || col >= cols || row >= rows) return false;
    const index = row * cols + col;
    if (!Array.isArray(obj.tiles)) obj.tiles = [];
    while (obj.tiles.length < cols * rows) obj.tiles.push('');
    const next = tile === -1 || tile === null || tile === undefined ? '' : String(Math.round(tile));
    if (obj.tiles[index] === next) return false;
    obj.tiles[index] = next;
    obj._painted = (obj._painted || 0) + 1;
    this.workspace.render();
    this.scheduleAutosave();
    return true;
  }

  resizeTilemap(obj, cols, rows) {
    if (!obj || obj.type !== 'tilemap') return;
    const oldCols = Math.max(1, obj.cols || 1);
    const oldTiles = Array.isArray(obj.tiles) ? obj.tiles : [];
    const nextCols = Math.min(128, Math.max(1, Math.round(cols)));
    const nextRows = Math.min(128, Math.max(1, Math.round(rows)));
    const tiles = new Array(nextCols * nextRows).fill('');
    // copy the overlap so resizing never scrambles a painted map
    for (let y = 0; y < Math.min(nextRows, Math.max(1, obj.rows || 1)); y++) {
      for (let x = 0; x < Math.min(nextCols, oldCols); x++) {
        tiles[y * nextCols + x] = oldTiles[y * oldCols + x] || '';
      }
    }
    obj.cols = nextCols;
    obj.rows = nextRows;
    obj.tiles = tiles;
    obj.w = nextCols * Math.max(1, obj.tileW || 32);
    obj.h = nextRows * Math.max(1, obj.tileH || 32);
    this.workspace.render();
    this.inspector.render();
    this.commitHistory('Resize tilemap');
    this.scheduleAutosave();
  }

  /* ================= prefabs (v3.6) ================= */

  /** Snapshot an object into the project's prefab list and link the original. */
  savePrefab(obj, name) {
    if (!obj) return null;
    const template = deepClone(obj);
    delete template.id; delete template.name; delete template.scene;
    delete template.groupId; delete template.prefabId;
    delete template.x; delete template.y;
    const prefab = { id: uid('pref'), name: String(name || obj.name || 'Prefab').trim() || 'Prefab', template };
    this.project.prefabs = this.project.prefabs || [];
    this.project.prefabs.push(prefab);
    obj.prefabId = prefab.id;
    this.inspector.render();
    this.commitHistory(`Prefab "${prefab.name}" saved`);
    this.scheduleAutosave();
    return prefab;
  }

  /** Drop a fresh copy of a prefab into the active scene. */
  placePrefab(prefabId, stagePoint = null) {
    const prefab = (this.project.prefabs || []).find(p => p.id === prefabId);
    if (!prefab) return null;
    const obj = createObject(prefab.template.type, this.project, {});
    const keep = { id: obj.id, name: obj.name };
    Object.assign(obj, deepClone(prefab.template));
    // identity stays fresh: a prefab instance is not the template
    obj.id = keep.id;
    obj.name = freshObjectName(this.project, keep.name || prefab.name);
    obj.prefabId = prefab.id;
    obj.codeScripts = (obj.codeScripts || []).map(s => ({ ...s, id: uid('scr') }));
    const sc = this.activeScene();
    obj.scene = sc.name;
    obj.x = stagePoint ? Math.round(stagePoint.x) : 60 + (this.project.objects.length % 5) * 20;
    obj.y = stagePoint ? Math.round(stagePoint.y) : 60 + (this.project.objects.length % 5) * 20;
    this.project.objects.push(obj);
    this.workspace.render();
    this.commitHistory(`Place ${prefab.name}`);
    this.setSelection([obj.id]);
    this.scheduleAutosave();
    return obj;
  }

  /** Push the template onto every instance, keeping each instance's position. */
  applyPrefab(prefabId) {
    const prefab = (this.project.prefabs || []).find(p => p.id === prefabId);
    if (!prefab) return 0;
    let changed = 0;
    for (const obj of this.project.objects) {
      if (obj.prefabId !== prefabId) continue;
      const keep = { id: obj.id, name: obj.name, x: obj.x, y: obj.y, scene: obj.scene, groupId: obj.groupId, prefabId: obj.prefabId };
      const scripts = (obj.codeScripts || []).map(s => s.id);
      Object.assign(obj, deepClone(prefab.template));
      Object.assign(obj, keep);
      // keep script ids stable so an open Blocks tab stays valid
      if (Array.isArray(obj.codeScripts)) obj.codeScripts = obj.codeScripts.map((s, i) => ({ ...s, id: scripts[i] || uid('scr') }));
      changed++;
    }
    if (changed) {
      this.workspace.render();
      this.inspector.render();
      this.commitHistory(`Updated ${changed} instance(s) of ${prefab.name}`);
      this.scheduleAutosave();
    }
    return changed;
  }

  detachPrefab(obj) {
    if (!obj) return;
    delete obj.prefabId;
    this.inspector.render();
    this.commitHistory('Prefab detached');
    this.scheduleAutosave();
  }

  deletePrefab(prefabId) {
    this.project.prefabs = (this.project.prefabs || []).filter(p => p.id !== prefabId);
    for (const obj of this.project.objects) if (obj.prefabId === prefabId) delete obj.prefabId;
    this.inspector.render();
    this.commitHistory('Prefab deleted');
    this.scheduleAutosave();
  }

  updateObject(id, patch) {
    const obj = getObjectById(this.project, id);
    if (!obj) return;
    // group transform propagation: rotating a member rotates the whole group
    // (relative layout preserved); moving via inspector moves the group too.
    // createObject omits `rotation` on fresh objects — coerce undefined to 0
    // so the delta math can never produce NaN (audit finding, 2026-11-24).
    const was = { x: obj.x, y: obj.y, rotation: obj.rotation || 0 };
    Object.assign(obj, patch);
    if (obj.groupId) {
      const dx = patch.x !== undefined ? obj.x - was.x : 0;
      const dy = patch.y !== undefined ? obj.y - was.y : 0;
      const dr = patch.rotation !== undefined ? obj.rotation - was.rotation : 0;
      if (dx || dy || dr) {
        for (const m of this.project.objects) {
          if (m.groupId !== obj.groupId || m.id === obj.id) continue;
          if (dx || dy) { m.x += dx; m.y += dy; this.workspace.updateNode(m.id); }
          if (dr) { m.rotation = ((m.rotation || 0) + dr) % 360; this.workspace.updateNode(m.id); }
        }
      }
    }
    this.workspace.updateNode(id);
    this.scheduleAutosave();
    this.debouncedCommit();
  }

  patchSelection(patch) {
    for (const id of this.selection) {
      const obj = getObjectById(this.project, id);
      if (!obj) continue;
      Object.assign(obj, patch);
      this.workspace.updateNode(id);
    }
    this.scheduleAutosave();
    this.debouncedCommit();
  }

  moveSelectionToSceneMenu() {
    const ids = new Set(this.selection.length ? this.selection : []);
    if (!ids.size) return;
    const items = [];
    for (const sc of this.project.scenes || []) {
      items.push({ label: sc.name, onClick: () => {
        for (const o of this.project.objects) if (ids.has(o.id)) o.scene = sc.name;
        this.commitHistory('Move to scene ' + sc.name);
        this.refreshPanels(); this.scheduleAutosave();
      } });
    }
    items.push('-', { label: 'New scene…', onClick: async () => {
      const name = await promptDialog('New scene', 'Scene name', 'Room 2');
      if (!name?.trim()) return;
      await this.addScene(name.trim());
      for (const o of this.project.objects) if (ids.has(o.id)) o.scene = this._activeScene;
      this.commitHistory('Move to new scene'); this.refreshPanels(); this.scheduleAutosave();
    } });
    const r = this.workspace.viewport.getBoundingClientRect();
    contextMenu(items, r.left + r.width / 2, r.top + 40);
  }

  layerOrder(mode) {
    if (!this.selection.length) return;
    const ids = new Set(this.selection);
    const all = this.project.objects;
    const maxL = Math.max(0, ...all.map(o => o.layer || 0));
    const minL = Math.min(0, ...all.map(o => o.layer || 0));
    if (mode === 'front') for (const o of all) if (ids.has(o.id)) o.layer = maxL + 1;
    else if (mode === 'back') for (const o of all) if (ids.has(o.id)) o.layer = minL - 1;
    else if (mode === 'up') for (const o of all) if (ids.has(o.id)) o.layer = (o.layer || 0) + 1;
    else if (mode === 'down') for (const o of all) if (ids.has(o.id)) o.layer = (o.layer || 0) - 1;
    this.workspace.render();
    this.commitHistory('Layer ' + mode);
    this.scheduleAutosave();
  }

  /**
   * Delete with the user's confirmation rule. Preferences → "Ask before
   * deleting objects" off means the Delete key acts at once (still undoable).
   */
  async requestDeleteSelection() {
    if (!this.project || !this.selection.length) return; // editor closed mid-keystroke
    if (getPref('confirmDelete')) {
      const n = this.selection.length;
      const what = n === 1 ? (getObjectById(this.project, this.selection[0])?.name || 'object') : `${n} objects`;
      if (!(await confirmDialog('Delete', `Delete ${what}? You can undo this.`))) return;
    }
    this.deleteSelection();
    toast('Deleted — Ctrl+Z to undo');
  }

  deleteSelection() {
    if (!this.selection.length) return;
    const ids = new Set(this.selection);
    const wasFolder = new Set(this.project.objects.filter(o => ids.has(o.id) && o.type === 'folder').map(o => o.id));
    this.project.objects = this.project.objects.filter(o => !ids.has(o.id));
    // deleting a folder never deletes its contents — they move back to the root
    if (wasFolder.size) for (const o of this.project.objects) if (wasFolder.has(o.folderId)) o.folderId = null;
    // locked objects left outside the selection are untouchable, which is the point
    // clean up event references
    for (const event of this.project.events) {
      if (ids.has(event.targetId)) event.targetId = null;
      event.actions = event.actions.filter(a => !(a.objectId && ids.has(a.objectId)));
    }
    this.setSelection([]);
    this.commitHistory('Delete object(s)');
    this.refreshPanels();
    this.scheduleAutosave();
  }

  /* ---------------- lock ---------------- */
  isLocked(id) {
    const o = getObjectById(this.project, id);
    return !!(o && o.locked);
  }

  toggleLock(ids) {
    const targets = (ids && ids.length ? ids : this.selection)
      .map(id => getObjectById(this.project, id))
      .filter(o => o && o.type !== 'folder');
    if (!targets.length) return;
    const anyUnlocked = targets.some(o => !o.locked);
    for (const o of targets) o.locked = anyUnlocked;
    this.commitHistory(anyUnlocked ? 'Lock objects' : 'Unlock objects');
    this.refreshPanels();
    this.scheduleAutosave();
    toast(anyUnlocked ? `Locked ${targets.length} object(s) — canvas clicks pass through` : 'Unlocked', 'success');
  }

  /* ---------------- folders (Explorer organizers) ---------------- */
  newFolder(parentId = null) {
    const obj = createObject('folder', this.project, { folderId: parentId });
    this.project.objects.push(obj);
    this.commitHistory('New folder');
    this.refreshPanels();
    this.scheduleAutosave();
    return obj;
  }

  /** Move objects (or folders) into a folder; targetId null = back to root. Cycle-safe. */
  moveToFolder(ids, targetId) {
    const target = targetId ? getObjectById(this.project, targetId) : null;
    if (targetId && (!target || target.type !== 'folder')) return;
    const moving = new Set(ids);
    // refuse to drop a folder inside itself or one of its own descendants
    if (target) {
      let p = target;
      const chain = new Set();
      while (p) { chain.add(p.id); p = p.folderId ? getObjectById(this.project, p.folderId) : null; }
      for (const id of moving) if (chain.has(id)) { toast("Can't put a folder inside itself", 'warn'); return; }
    }
    let n = 0;
    for (const id of moving) {
      const o = getObjectById(this.project, id);
      if (o && o.id !== targetId) { o.folderId = targetId || null; n++; }
    }
    if (!n) return;
    this.commitHistory(target ? `Move to ${target.name}` : 'Move to root');
    this.refreshPanels();
    this.scheduleAutosave();
  }

  /* ---------------- clipboard (cut / copy / paste) ---------------- */
  copySelection(cut = false) {
    const objs = this.selection.map(id => getObjectById(this.project, id)).filter(o => o && o.type !== 'folder');
    if (!objs.length) return;
    this._clipboard = deepClone(objs);
    toast(`${objs.length} object(s) copied${cut ? ' (cut)' : ''}`, 'success');
    if (cut) this.deleteSelection();
  }

  pasteClipboard() {
    if (!this._clipboard || !this._clipboard.length) { toast('Clipboard empty — Ctrl+C first', 'warn'); return; }
    const created = [];
    for (const source of this._clipboard) {
      const copy = deepClone(source);
      copy.id = uid('obj');
      copy.name = source.name + (this.project.objects.some(o => o.name === source.name) ? ' Copy' : '');
      copy.x = (source.x || 0) + 16;
      copy.y = (source.y || 0) + 16;
      copy.groupId = null;
      copy.codeScripts = (copy.codeScripts || []).map(s => ({ ...s, id: uid('scr') }));
      this.project.objects.push(copy);
      created.push(copy.id);
    }
    // second paste offsets again so stacks never fully overlap
    this._clipboard = this._clipboard.map(c => ({ ...c, x: c.x + 16, y: c.y + 16 }));
    this.setSelection(created);
    this.commitHistory('Paste object(s)');
    this.refreshPanels();
    this.scheduleAutosave();
    toast(`Pasted ${created.length} object(s)`, 'success');
  }

  duplicateSelection() {
    if (!this.selection.length) return;
    const created = [];
    for (const id of this.selection) {
      const source = getObjectById(this.project, id);
      if (!source) continue;
      const copy = deepClone(source);
      copy.id = uid('obj');
      copy.name = source.name + ' Copy';
      const off = Math.round(getPref('duplicateOffset'));
      copy.x = source.x + off;
      copy.y = source.y + off;
      const maxLayer = this.project.objects.reduce((m, o) => Math.max(m, o.layer || 0), 0);
      copy.layer = maxLayer + 1;
      this.project.objects.push(copy);
      created.push(copy.id);
    }
    this.setSelection(created);
    this.commitHistory('Duplicate object(s)');
    this.refreshPanels();
    this.scheduleAutosave();
  }

  reorderObject(id, direction) {
    const obj = getObjectById(this.project, id);
    if (!obj) return;
    const sorted = [...this.project.objects].sort((a, b) => (a.layer || 0) - (b.layer || 0));
    const index = sorted.indexOf(obj);
    const target = index + (direction > 0 ? 1 : -1);
    if (target < 0 || target >= sorted.length) return;
    [sorted[index], sorted[target]] = [sorted[target], sorted[index]];
    sorted.forEach((o, i) => { o.layer = i + 1; });
    this.commitHistory('Reorder object');
    this.workspace.render();
    this.hierarchy.render();
    this.inspector.render();
    this.scheduleAutosave();
  }

  onSettingsChanged() {
    this.workspace.render();
    this.scheduleAutosave();
    this.debouncedCommit();
  }

  toggleHitboxes(force) {
    this.showHitboxes = force === undefined ? !this.showHitboxes : !!force;
    this.workspace.setHitboxes(this.showHitboxes);
    if (this.runtime) this.runtime.setHitboxDebug(this.showHitboxes);
    toast(this.showHitboxes ? 'Hitboxes visible — F2 to hide' : 'Hitboxes hidden');
  }

  toggleGrid() {
    this.project.settings.showGrid = !this.project.settings.showGrid;
    this.workspace.applyGrid();
    this.inspector.render();
    this.scheduleAutosave();
  }

  /* ================= history helper ================= */
  get debouncedCommit() {
    if (!this._debouncedCommit) this._debouncedCommit = debounce(() => this.commitHistory(), 500);
    return this._debouncedCommit;
  }

  /* ================= persistence ================= */
  setSaveState(state) {
    this.saveState = state;
    if (!this.saveStateLabel) return;
    this.saveStateLabel.textContent =
      state === 'saving' ? 'Saving…'
      : state === 'dirty' ? 'Unsaved'
      : state === 'error' ? 'Save failed'
      : state === 'fallback' ? (this._fallbackTier === 'local' ? 'Saved (local storage)' : 'Saved (memory only)')
      : 'Saved';
    this.saveStateLabel.style.color =
      state === 'dirty' || state === 'fallback' ? 'var(--warn)'
      : state === 'error' ? 'var(--danger)' : 'var(--text-faint)';
  }

  /**
   * A visible warning whenever saves cannot survive a reload. Built on demand so
   * it appears the moment the storage tier degrades mid-editing, not only when
   * the project is opened.
   */
  updateStorageBanner() {
    const warning = storageWarning();
    if (!this.storageBanner) {
      if (!warning || !this.root || !this.root.querySelector('.topbar')) return;
      this.storageBanner = el('div', {
        class: 'toast warn',
        style: { position: 'static', margin: '8px 10px 0', width: 'auto', boxSizing: 'border-box' },
      });
      const topbar = this.root.querySelector('.topbar');
      this.root.insertBefore(this.storageBanner, topbar.nextSibling);
    }
    if (warning) {
      this.storageBanner.textContent = warning;
      this.storageBanner.classList.remove('hidden');
    } else {
      this.storageBanner.classList.add('hidden');
    }
  }

  scheduleAutosave() {
    this.setSaveState('dirty');
    this.autosave();
  }

  async save(explicit = false) {
    if (!this.project) return;
    this.setSaveState('saving');
    try {
      this.project.updatedAt = Date.now();
      const saved = await putProject(this.project);
      if (saved === true) {
        this.setSaveState('saved');
        if (explicit) toast('Project saved', 'success');
      } else if (saved) {
        // 'local' or 'memory': the write landed, but durability is degraded
        this._fallbackTier = saved;
        this.setSaveState('fallback');
        this.updateStorageBanner();
        const where = saved === 'local' ? 'local storage' : 'memory only';
        this.log(`Saved to ${where} — browser storage is degraded; export the project to keep it`, 'warn');
        if (explicit) toast(`Saved to ${where} — export your project to keep it`, 'warn');
      } else {
        this.setSaveState('error');
        this.log('Save failed: the project could not be serialised', 'err');
        if (explicit) toast('Could not save project', 'error');
      }
    } catch (err) {
      this.setSaveState('error');
      this.log('Save failed: ' + err.message, 'err');
      if (explicit) toast('Save failed: ' + err.message, 'error');
    }
  }

  /* ================= runtime ================= */
  play(windowed) {
    this.stopRuntime();
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur(); // Space must not re-click the Play button
    const runtime = new GameRuntime(this.project, {
      onError: message => {
        // The console line is the record of what happened; the on-screen bar is a
        // nudge and can be switched off in Settings → Editor.
        const bar = this._gameErrorBar;
        if (bar && getPref('errorBar') !== false) {
          bar.classList.remove('hidden');
          bar.appendChild(el('div', { text: '⚠ ' + message }));
        }
        this.log('Runtime error: ' + message, 'err');
      },
      onScene: () => { if (this._fitGame) this._fitGame(); },
      onEventFired: (event, trigger) => {
        if (getPref('playFeedback') !== false) this.log(`Event "${event.name}" fired (${trigger})`, 'ok');
        this.events?.pushFeed?.(event, trigger);
      },
      onInteract: (obj) => {
        // Console receipt only, and skippable: Settings → Editor → Play feedback.
        // The old green outline flashed literally ANY object (panels, backdrops…)
        // which made Play mode feel like edit mode — scripts can still log().
        if (getPref('playFeedback') === false) return;
        const label = TYPE_DEFS[obj.type]?.label || obj.type;
        this.log(`Playing: clicked ${label} "${obj.name}"`, 'ok');
      },
    });
    this.runtime = runtime;
    // Either the toolbar toggle (F2) or the preference starts hitboxes visible;
    // the toolbar toggle still wins for this session.
    runtime.setHitboxDebug(this.showHitboxes || getPref('hitboxesInPlay') === true);

    if (windowed) {
      // Floating preview window (old behavior)
      const overlay = document.getElementById('runtime-overlay');
      overlay.innerHTML = '';
      overlay.classList.add('windowed');
      overlay.classList.remove('hidden');

      const head = el('div', { class: 'rt-head' });
      head.append(
        el('span', { class: 'rt-title', text: this.project.name }),
        el('span', { class: 'badge', text: 'Preview' }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn', html: icon('refresh', 14), onclick: () => this.runtime?.reset() }),
        el('button', { class: 'btn', html: icon('close', 14), onclick: () => this.stopRuntime() }),
      );
      const body = el('div', { class: 'rt-body' });
      const scaleWrap = el('div', { class: 'rt-scale' });
      const stageHost = el('div');
      scaleWrap.appendChild(stageHost);
      body.appendChild(scaleWrap);
      const errorBar = el('div', { class: 'rt-errors hidden' });
      overlay.append(head, body, errorBar);
      this._gameErrorBar = errorBar;
      this.startHud(body);

      const fit = () => {
        const w = this.project.settings.width;
        const h = this.project.settings.height;
        const scale = Math.min(1, (body.clientWidth - 32) / w, (body.clientHeight - 32) / h);
        const crisp = Math.max(0.25, Math.floor(scale * 4) / 4);
        scaleWrap.style.transform = `scale(${crisp})`;
        scaleWrap.style.width = w + 'px';
        scaleWrap.style.height = h + 'px';
      };
      requestAnimationFrame(() => { fit(); runtime.mount(stageHost); });
      window.addEventListener('resize', fit);
      this._runtimeFit = fit;
    } else {
      // Unity-style: run inside the Game view tab
      this.setView('game');
      const host = this.gameHost;
      host.innerHTML = '';
      const stageArea = el('div', { class: 'game-stage-area' });
      const scaleWrap = el('div', { class: 'rt-scale' });
      const stageHost = el('div');
      scaleWrap.appendChild(stageHost);
      stageArea.appendChild(scaleWrap);
      const errorBar = el('div', { class: 'rt-errors hidden' });
      host.append(stageArea, errorBar);
      this._gameErrorBar = errorBar;
      this.startHud(stageArea);

      const fit = () => {
        const w = this.project.settings.width;
        const h = this.project.settings.height;
        const scale = Math.min(1, (stageArea.clientWidth - 24) / w, (stageArea.clientHeight - 24) / h);
        const crisp = Math.max(0.25, Math.floor(scale * 4) / 4);
        scaleWrap.style.transform = `scale(${crisp})`;
        scaleWrap.style.width = w + 'px';
        scaleWrap.style.height = h + 'px';
      };
      this._fitGame = fit;
      requestAnimationFrame(() => { fit(); runtime.mount(stageHost); });
      window.addEventListener('resize', fit);
    }
    this.playBtn.classList.add('active');
    this.log('Runtime started');
  }

  /* ---- debugger: pause, step, live stats (v3.5) ---- */

  togglePauseRuntime() {
    if (!this.runtime) { this.play(false); return; }
    const paused = this.runtime.togglePause();
    if (this.pauseBtn) {
      this.pauseBtn.classList.toggle('active', paused);
      this.pauseBtn.title = paused ? 'Resume (Shift+P)' : 'Pause (Shift+P)';
    }
    this.log(paused ? 'Paused — F10 steps one frame' : 'Running');
    this.updateHud();
  }

  stepRuntime() {
    if (!this.runtime) return;
    if (!this.runtime.paused) this.runtime.pause();
    this.runtime.step();
    if (this.pauseBtn) this.pauseBtn.classList.add('active');
    this.updateHud();
  }

  startHud(container) {
    this.stopHud();
    if (!container) return;
    const wantHud = getPref('liveHud') !== false;
    const wantDebug = getPref('debugPanel') !== false;
    if (!wantHud && !wantDebug) return; // both off: Play is just the game
    if (wantHud) {
      this._hud = el('div', { class: 'rt-hud' });
      container.appendChild(this._hud);
    }
    // Debug panel: conditional breakpoints + a live watch list. It sits next to
    // the HUD and only shows real state — no invented "line" breakpoints, since
    // scripts are compiled functions.
    if (wantDebug) this._debugPanel = el('div', { class: 'rt-debug' });
    if (wantDebug) {
      const input = el('input', {
        class: 'rt-debug-input', type: 'text', placeholder: 'break when…  e.g. Score > 10',
        'aria-label': 'Breakpoint expression',
        onkeydown: e => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          e.stopPropagation();
          this.addBreakpoint(input.value);
          input.value = '';
        },
      });
      input.addEventListener('keyup', e => e.stopPropagation());
      this._debugInput = input;
      this._debugPanel.append(
        el('div', { class: 'rt-debug-head' }, [
          el('span', { text: 'Debug' }),
          el('button', { class: 'rt-debug-close', type: 'button', title: 'Hide the debug panel', text: '▾',
            onclick: () => this._debugPanel.classList.toggle('collapsed') }),
        ]),
        input,
        el('button', { class: 'btn rt-debug-set', type: 'button', text: 'Set breakpoint',
          onclick: () => { this.addBreakpoint(input.value); input.value = ''; } }),
        this._debugList = el('div', { class: 'rt-debug-list' }),
        el('div', { class: 'rt-debug-sub', text: 'Watch' }),
        this._debugWatch = el('div', { class: 'rt-debug-watch' }),
        el('div', { class: 'rt-debug-sub', text: 'Signals' }),
        this._signalList = el('div', { class: 'rt-signal-list' }),
        this._signalFire = el('div', { class: 'rt-signal-fire' }),
      );
      container.appendChild(this._debugPanel);
    }
    this.updateHud();
    // 4 Hz is enough to read, cheap enough not to matter
    this._hudTimer = setInterval(() => this.updateHud(), 250);
  }

  addBreakpoint(expression) {
    const expr = String(expression || '').trim();
    if (!this.runtime || !expr) return;
    const bp = this.runtime.addBreakpoint(expr);
    this.log(bp ? `Breakpoint set: ${expr}` : `Breakpoint rejected: ${expr}`, bp ? 'info' : 'error');
    this.updateHud();
  }

  renderDebugPanel(stats) {
    if (!this._debugList || !this._debugWatch) return;
    clear(this._debugList);
    const active = this.runtime ? this.runtime._breakpoints : [];
    if (stats && stats.lastBreak) {
      this._debugList.appendChild(el('div', { class: 'rt-debug-hit',
        text: `paused at "${stats.lastBreak.label}" (t ${stats.lastBreak.time}s)` }));
    }
    for (const bp of active) {
      const enabled = el('input', { type: 'checkbox', title: 'Enable or disable this breakpoint' });
      enabled.checked = bp.enabled !== false;
      enabled.addEventListener('change', () => {
        if (this.runtime) this.runtime.breakpoints.setEnabled(bp.id, enabled.checked);
        this.updateHud();
      });
      this._debugList.appendChild(el('div', { class: 'rt-debug-bp' + (bp.enabled === false ? ' off' : '') }, [
        enabled,
        el('span', { class: 'rt-debug-expr', text: bp.expr, title: bp.once === false ? 'Repeating breakpoint' : 'Fires once, then removes itself' }),
        bp.hits ? el('span', { class: 'rt-debug-hits', text: `×${bp.hits}` }) : null,
        el('button', { class: 'rt-debug-x', type: 'button', title: 'Remove', text: '×',
          onclick: () => { if (this.runtime) this.runtime.removeBreakpoint(bp.id); this.updateHud(); } }),
      ].filter(Boolean)));
    }
    if (!active.length) this._debugList.appendChild(el('div', { class: 'rt-debug-hint', text: 'No breakpoints. Type an expression above — e.g. Score > 10.' }));
    clear(this._debugWatch);
    if (!this.runtime) return;
    for (const expression of this.watchExpressions()) {
      const result = this.runtime.evaluate(expression);
      const shown = result.ok
        ? (typeof result.value === 'string' ? result.value : JSON.stringify(result.value))
        : '⚠ ' + result.error;
      const row = el('div', { class: 'rt-debug-var' }, [
        el('span', { class: 'rt-debug-name', text: expression, title: 'Click to remove' }),
        el('span', { class: result.ok ? 'rt-debug-value' : 'rt-debug-value bad', text: String(shown).slice(0, 24) }),
      ]);
      row.style.cursor = 'pointer';
      row.title = 'Click to remove this watch';
      row.addEventListener('click', () => this.removeWatch(expression));
      this._debugWatch.appendChild(row);
    }
    const watchInput = el('input', {
      class: 'rt-debug-input', type: 'text', placeholder: 'watch…  e.g. Score * 2',
      onkeydown: e => {
        e.stopPropagation();
        if (e.key !== 'Enter') return;
        e.preventDefault();
        this.addWatch(watchInput.value);
        watchInput.value = '';
      },
    });
    watchInput.addEventListener('keyup', e => e.stopPropagation());
    this._debugWatch.appendChild(watchInput);
    // the first variables are still one click away when the list is empty
    if (!this.watchExpressions().length) {
      for (const v of this.runtime.project.variables.slice(0, 4)) {
        const value = this.runtime.values.get(v.id);
        this._debugWatch.appendChild(el('div', { class: 'rt-debug-var' }, [
          el('span', { class: 'rt-debug-name', text: v.name }),
          el('span', { class: 'rt-debug-value', text: String(value).slice(0, 24) }),
        ]));
      }
    }
    this.renderSignals();
  }

  /** Watch expressions, stored per project so they survive a reload. */
  watchKey() {
    return `2dengine-studio:watch:${this.project?.id || this.project?.name || 'project'}`;
  }

  watchExpressions() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.watchKey()) || '[]');
      return Array.isArray(raw) ? raw.filter(x => typeof x === 'string').slice(0, 8) : [];
    } catch { return []; }
  }

  addWatch(expression) {
    const expr = String(expression || '').trim();
    if (!expr) return;
    const list = this.watchExpressions();
    if (list.includes(expr)) return;
    if (list.length >= 8) { toast('Eight watches is the limit — remove one first', 'warn'); return; }
    const check = this.runtime ? this.runtime.evaluate(expr) : { ok: true };
    if (!check.ok) { toast(`Watch rejected: ${check.error}`, 'error'); return; }
    try { localStorage.setItem(this.watchKey(), JSON.stringify([...list, expr])); } catch { /* optional */ }
    this.updateHud();
    this.log(`Watching ${expr}`);
  }

  removeWatch(expression) {
    try {
      localStorage.setItem(this.watchKey(), JSON.stringify(this.watchExpressions().filter(x => x !== expression)));
    } catch { /* optional */ }
    this.updateHud();
  }

  /** Signals currently listened for, with counts, and a box that fires one. */
  renderSignals() {
    if (!this._signalList || !this.runtime) return;
    clear(this._signalList);
    clear(this._signalFire);
    const signals = this.runtime.signalList();
    if (!signals.length) {
      this._signalList.appendChild(el('div', { class: 'rt-debug-hint', text: 'No listeners yet — on("name", fn) in a script registers one.' }));
    } else {
      for (const sig of signals) {
        this._signalList.appendChild(el('div', { class: 'rt-debug-var' }, [
          el('span', { class: 'rt-debug-name', text: sig.name }),
          el('span', { class: 'rt-debug-value', text: `${sig.count} listener${sig.count === 1 ? '' : 's'}` }),
        ]));
      }
    }
    const recent = this.runtime.signals.recentNames(6);
    const valueInput = el('input', {
      class: 'rt-debug-input rt-signal-value', type: 'text',
      placeholder: 'value (optional)', title: 'Optional payload: numbers and true/false are typed, anything else is a string',
    });
    valueInput.addEventListener('keyup', e => e.stopPropagation());
    const input = el('input', {
      class: 'rt-debug-input', type: 'text', list: 'rt-signal-names',
      placeholder: recent.length ? `fire…  e.g. ${recent[0]}` : 'fire a signal…',
      onkeydown: e => {
        e.stopPropagation();
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const name = input.value.trim();
        if (!name) return;
        const raw = valueInput.value.trim();
        const payload = raw === ''
          ? undefined
          : (/^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : (raw === 'true' ? true : (raw === 'false' ? false : raw)));
        const delivered = raw === '' ? this.runtime.signals.fire(name) : this.runtime.fireSignal(name, payload);
        this.log(`Fired “${name}” → ${delivered} listener(s)`, delivered ? 'info' : 'warn');
        this.updateHud();
      },
    });
    input.addEventListener('keyup', e => e.stopPropagation());
    const names = el('datalist', { id: 'rt-signal-names' });
    for (const name of [...new Set([...recent, ...signals.map(sig => sig.name)])]) {
      names.appendChild(el('option', { value: name }));
    }
    this._signalFire.append(input, valueInput, names);
  }

  updateHud() {
    // Either half can be switched off in Settings → Editor, so neither is assumed.
    if (!this._hud && !this._debugPanel) return;
    if (!this.runtime) { if (this._hud) this._hud.textContent = ''; return; }
    const s = this.runtime.stats();
    if (this._hud) {
      this._hud.innerHTML = '';
      this._hud.append(
        el('span', { class: s.paused ? 'hud-pill hud-paused' : 'hud-pill', text: s.paused ? 'paused' : s.fps + ' fps' }),
        el('span', { class: 'hud-item', text: s.objects + ' objects' }),
        el('span', { class: 'hud-item', text: s.scripts + ' scripts' }),
        el('span', { class: 'hud-item', text: s.values + ' vars' }),
        el('span', { class: 'hud-item', text: 't ' + s.time + 's' }),
        s.breakpoints ? el('span', { class: 'hud-item hud-bp', text: s.breakpoints + ' bp' }) : null,
      );
    }
    this.renderDebugPanel(s);
  }

  stopHud() {
    if (this._hudTimer) { clearInterval(this._hudTimer); this._hudTimer = null; }
    if (this._hud && this._hud.parentNode) this._hud.parentNode.removeChild(this._hud);
    this._hud = null;
    if (this._debugPanel && this._debugPanel.parentNode) this._debugPanel.parentNode.removeChild(this._debugPanel);
    this._debugPanel = null;
    this._debugList = null;
    this._debugWatch = null;
    this._debugInput = null;
  }

  stopRuntime() {
    this.stopHud();
    const overlay = document.getElementById('runtime-overlay');
    if (this._runtimeFit) { window.removeEventListener('resize', this._runtimeFit); this._runtimeFit = null; }
    if (this._fitGame) { window.removeEventListener('resize', this._fitGame); this._fitGame = null; }
    const wasWindowed = overlay && !overlay.classList.contains('hidden');
    if (wasWindowed) {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
      overlay.classList.remove('windowed');
    }
    if (this.runtime) {
      this.runtime.destroy();
      this.runtime = null;
      this.log('Runtime stopped');
    }
    this._gameErrorBar = null;
    if (this.gameHost) this.gameHost.innerHTML = '';
    if (this.playBtn) this.playBtn.classList.remove('active');
    if (this.pauseBtn) { this.pauseBtn.classList.remove('active'); this.pauseBtn.title = 'Pause or resume (Shift+P) — then F10 steps one frame'; }
    if (this.view === 'game') this.setView('scene');
  }

  /* ================= misc ================= */
  log(message, type = 'info') {
    this.debug?.log(message, type);
  }

  bindKeyboard() {
    this._keyHandler = (e) => {
      if (this.root.classList.contains('hidden')) return;
      const target = e.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); this.save(true); return; }
      // Play mode owns the keyboard: otherwise Delete deleted the selected
      // object and the arrow keys nudged (and autosaved) the scene behind the
      // running game, because both the runtime and the editor listen on document.
      // F2 is a viewer toggle, not an edit: it must work while a game runs too.
      if (e.key === 'F2') { e.preventDefault(); this.toggleHitboxes(); return; }
      // Debugger keys work in play mode, which otherwise owns the keyboard.
      if (this.runtime) {
        if (e.key === 'F10') { e.preventDefault(); this.stepRuntime(); return; }
        if (e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); this.togglePauseRuntime(); return; }
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.redo(); else this.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); return; }
      if (typing) return;

      if (mod && e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); this.openCreatePalette(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); this.duplicateSelection(); return; }
      if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); this.copySelection(false); return; }
      if (mod && e.key.toLowerCase() === 'x') { e.preventDefault(); this.copySelection(true); return; }
      if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); this.pasteClipboard(); return; }
      if (mod && e.key.toLowerCase() === 'l') { e.preventDefault(); this.toggleLock(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.selection.length) { e.preventDefault(); this.requestDeleteSelection(); }
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'g' && !this.scriptEditor.isOpen) {
        e.preventDefault(); this.groupSelection();
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g' && !this.scriptEditor.isOpen) {
        e.preventDefault(); this.ungroupSelection();
        return;
      }
      if (e.key === 'Escape') { this.setSelection([]); return; }
      if (e.key.startsWith('Arrow')) {
        if (!this.selection.length) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        this.workspace.nudge(dx, dy);
      }
    };
    // B1 fix: key handler must be attached exactly once (see _contextMenuBound).
    if (!this._keyBound) {
      document.addEventListener('keydown', this._keyHandler);
      this._keyBound = true;
    }
  }
}

/** `Name`, `Name 2`, `Name 3` — the same rule createObject uses for new objects. */
function freshObjectName(project, base) {
  const taken = new Set(project.objects.map(o => o.name));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

/** A quick colour hint for a preset button: its own fill, or the type's accent. */
function presetColor(preset) {
  const own = preset.overrides?.bg || preset.overrides?.fillColor;
  if (typeof own === 'string' && own.startsWith('#') && own.length <= 9) return own;
  return { trigger: '#b197fc', emitter: '#ffd76e', timer: '#9be89b', button: '#4f8cff', toggle: '#4f8cff' }[preset.type] || '#8fa6c8';
}
