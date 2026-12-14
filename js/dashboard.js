import { el, clear, toast, promptDialog, confirmDialog, contextMenu } from './ui.js';
import { icon } from './icons.js';
import { createProject, normalizeProject } from './model.js';
import { listProjects, getProject, putProject, deleteProjectById, isPersistent } from './storage.js';
import { formatDate, uid } from './util.js';

const MAX_PROJECTS = 100; // hard cap so one browser profile never groans under a thousand projects
const COLORS = ['#ff6b8a', '#ffd76e', '#7cf29b', '#6ecbff', '#c78bff', '#ff9e6b', '#e6ecf7'];

function getPreference(key, fallback) {
  try { return localStorage.getItem(key) || fallback; }
  catch { return fallback; }
}

function setPreference(key, value) {
  try { localStorage.setItem(key, value); }
  catch { /* preferences are optional */ }
}

export class Dashboard {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this._q = '';
    this._sort = getPreference('2dengine-studio:dashSort', 'updated');
    this._view = getPreference('2dengine-studio:dashView', 'grid');
    this._folder = null; // null = All, '' = no folder, 'name' = that folder, '*' = favorites
  }

  async show() {
    this.root.classList.remove('hidden');
    await this.render();
  }

  hide() { this.root.classList.add('hidden'); }

  async count() { return (await listProjects()).length; }

  async atLimit(adding = 1) {
    const n = await this.count();
    if (n + adding > MAX_PROJECTS) {
      toast(`Project limit is ${MAX_PROJECTS} — you have ${n}. Delete or download some first (Data ▾ → Download all).`, 'error', 5000);
      return true;
    }
    return false;
  }

  async render() {
    clear(this.root);

    const head = el('div', { class: 'dash-head' });
    const logo = el('div', { class: 'dash-logo' });
    logo.innerHTML = `<span class="mark">${icon('shape', 14)}</span>`;
    logo.appendChild(el('span', { text: '2D Engine Studio' }));
    head.append(
      logo,
      el('div', { class: 'spacer' }),
      el('a', {
        class: 'btn', href: 'docs.html', target: '_blank',
        style: { textDecoration: 'none' }, text: 'Docs',
      }),
      el('button', {
        class: 'btn', text: 'Data \u25BE', title: 'Download / import / delete your projects',
        onclick: e => this.dataMenu(e.currentTarget),
      }),
      el('button', {
        class: 'btn primary',
        onclick: () => this.createNew(),
      }, [el('span', { html: icon('plus', 14) }), el('span', { text: 'New Project' })]),
    );

    const body = el('div', { class: 'dash-body' });
    this.root.append(head, body);

    let projects = [];
    try {
      projects = (await listProjects()).map(normalizeProject);
    } catch (err) {
      toast('Could not load projects: ' + err.message, 'error');
    }

    if (!isPersistent()) {
      body.appendChild(el('div', {
        class: 'toast info',
        style: { position: 'static', margin: '12px 0', width: '100%', boxSizing: 'border-box' },
        text: 'Browser storage is unavailable. Projects will only last until this tab closes.',
      }));
    }

    // ---- stats strip ----
    const totalObjs = projects.reduce((s, p) => s + p.objects.length, 0);
    const totalScenes = projects.reduce((s, p) => s + new Set(p.objects.map(o => o.scene || 'main')).size, 0);
    const favs = projects.filter(p => p.favorite).length;
    body.appendChild(el('div', { class: 'dash-stats' }, [
      this.stat(String(projects.length), `project${projects.length === 1 ? '' : 's'} / ${MAX_PROJECTS}`),
      this.stat(String(totalObjs), 'objects built'),
      this.stat(String(totalScenes), 'scenes'),
      this.stat(String(favs), 'starred'),
    ]));

    // ---- toolbar: search, sort, view ----
    const search = el('input', { class: 'input dash-search', type: 'text', placeholder: 'Search projects by name…', value: this._q });
    search.addEventListener('input', () => { this._q = search.value; this.renderList(body); });
    const sortSel = el('select', { class: 'input', style: { width: 'auto' } });
    for (const [val, label] of [['updated', 'Recently edited'], ['created', 'Newest first'], ['name', 'Name A→Z'], ['size', 'Biggest project']]) {
      sortSel.appendChild(el('option', { value: val, text: label, selected: this._sort === val }));
    }
    sortSel.addEventListener('change', () => { this._sort = sortSel.value; setPreference('2dengine-studio:dashSort', this._sort); this.renderList(body); });
    const viewBtn = el('button', { class: 'btn', title: 'Switch view', text: this._view === 'grid' ? '▦ Grid' : '☰ List', onclick: () => {
      this._view = this._view === 'grid' ? 'list' : 'grid';
      setPreference('2dengine-studio:dashView', this._view);
      viewBtn.textContent = this._view === 'grid' ? '▦ Grid' : '☰ List';
      this.renderList(body);
    } });
    body.appendChild(el('div', { class: 'dash-toolbar' }, [
      search,
      el('div', { class: 'spacer' }),
      el('span', { class: 'faint', style: { fontSize: '11px' }, text: 'Sort' }), sortSel,
      viewBtn,
    ]));

    // ---- folder / favorites chip bar ----
    const folderNames = [...new Set(projects.map(p => p.folder).filter(Boolean))].sort();
    const chip = (label, key, extra = {}) => {
      const c = el('button', { class: 'dash-chip' + (this._folder === key ? ' on' : ''), text: label, onclick: () => { this._folder = key; this.renderList(body); this.renderChips(body, folderNames); }, ...extra });
      return c;
    };
    const chipBar = el('div', { class: 'dash-chips' });
    const renderChips = () => {
      clear(chipBar);
      chipBar.append(chip('🗂 All', null), chip('⭐ Starred', '*'));
      for (const f of folderNames) {
        const n = projects.filter(p => p.folder === f).length;
        const c = chip(`📁 ${f} (${n})`, f);
        c.addEventListener('contextmenu', e => {
          e.preventDefault();
          contextMenu([
            { label: 'Rename folder…', onClick: async () => {
                const nn = await promptDialog('Rename folder', 'Folder name', f);
                if (!nn?.trim() || nn.trim() === f) return;
                for (const p of projects.filter(x => x.folder === f)) { p.folder = nn.trim(); await putProject(p); }
                await this.render();
              } },
            { label: 'Clear folder (keep projects)', onClick: async () => {
                for (const p of projects.filter(x => x.folder === f)) { p.folder = ''; await putProject(p); }
                await this.render();
              } },
          ], e.clientX, e.clientY);
        });
        chipBar.appendChild(c);
      }
      chipBar.appendChild(el('button', { class: 'dash-chip add', text: '+ Folder', onclick: async () => {
        const nn = await promptDialog('New project folder', 'Folder name', 'Ideas');
        if (nn?.trim()) { this._folder = nn.trim(); await this.render(); }
      } }));
    };
    renderChips();
    body.appendChild(chipBar);

    if (!projects.length) {
      body.appendChild(el('div', { class: 'empty-state' }, [
        el('div', { html: icon('layers', 36), style: { opacity: '0.4' } }),
        el('div', { style: { fontSize: '15px', fontWeight: '600' }, text: 'No projects yet' }),
        el('div', { class: 'faint', text: 'Every great game started as a blank canvas. Yours starts now.' }),
        el('button', { class: 'btn primary', text: 'Create Project', onclick: () => this.createNew() }),
      ]));
      return;
    }

    body.appendChild(el('h2', { class: 'dash-section-title', text: 'Your Projects' }));
    const listHost = el('div', { class: 'dash-list-host' });
    body.appendChild(listHost);
    this.projects = projects;
    this.renderList(body);
  }

  stat(big, small) {
    return el('div', { class: 'dash-stat' }, [
      el('div', { class: 'ds-big', text: big }),
      el('div', { class: 'ds-small', text: small }),
    ]);
  }

  renderList(body) {
    const host = body.querySelector('.dash-list-host');
    if (!host || !this.projects) return;
    clear(host);
    let list = this.projects;
    if (this._folder === '*') list = list.filter(p => p.favorite);
    else if (typeof this._folder === 'string') list = list.filter(p => p.folder === this._folder);
    const q = (this._q || '').toLowerCase();
    if (q) list = list.filter(p => (p.name || '').toLowerCase().includes(q));
    const sorters = {
      updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
      created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
      name: (a, b) => (a.name || '').localeCompare(b.name || ''),
      size: (a, b) => b.objects.length - a.objects.length,
    };
    list = [...list].sort((a, b) => (b.favorite === true) - (a.favorite === true) || sorters[this._sort](a, b));
    if (!list.length) {
      host.appendChild(el('div', { class: 'insp-empty', text: 'Nothing matches — clear the search or pick "All".' }));
      return;
    }
    const grid = el('div', { class: 'project-grid' + (this._view === 'list' ? ' list-view' : '') });
    for (const project of list) grid.appendChild(this.renderCard(project));
    host.appendChild(grid);
  }

  /* mini live thumbnail of the project's first scene — the dashboard shouldn't be text-only walls */
  thumb(project) {
    const box = el('div', { class: 'pc-thumb' });
    const sc = (project.scenes || []).find(s => s.name === (project.settings.startScene || (project.scenes?.[0]?.name) || 'main')) || {};
    const bg = String(sc.background || project.settings.background || '#12161f');
    if (bg.startsWith('img:')) {
      const asset = (project.assets || []).find(a => a.id === bg.slice(4));
      box.style.backgroundColor = '#12161f';
      box.style.backgroundImage = asset?.dataUrl ? `url("${asset.dataUrl}")` : 'none';
      box.style.backgroundSize = 'cover';
      box.style.backgroundPosition = 'center';
      box.style.backgroundRepeat = 'no-repeat';
    } else {
      box.style.background = bg;
    }
    const W = Math.max(1, project.settings.width), H = Math.max(1, project.settings.height);
    box.style.aspectRatio = `${W} / ${H}`;
    const sceneName = sc.name || project.settings.startScene || (project.scenes?.[0]?.name) || 'main';
    const objs = project.objects
      .filter(o => o.visible !== false && o.type !== 'folder' && ((o.scene || 'main') === sceneName || o.persist === true))
      .sort((a, b) => (a.layer || 0) - (b.layer || 0))
      .slice(-40);
    for (const o of objs) {
      const d = el('div', { class: 'pc-thumb-obj' });
      d.style.left = (o.x / W * 100) + '%';
      d.style.top = (o.y / H * 100) + '%';
      d.style.width = (Math.max(0, o.w) / W * 100) + '%';
      d.style.height = (Math.max(0, o.h) / H * 100) + '%';
      d.style.opacity = String(o.opacity ?? 1);
      if (o.bg && o.bg !== 'transparent') d.style.background = o.bg;
      if (o.radius) d.style.borderRadius = Math.min(50, o.radius / 3) + 'px';
      if (o.rotation) d.style.transform = `rotate(${o.rotation}deg)`;
      const txt = o.text || (o.type === 'counter' ? String(o.value ?? 0) : '');
      if (txt && !String(txt).startsWith('{{')) {
        d.textContent = String(txt).slice(0, 24);
        d.style.color = o.color || '#fff';
        d.style.fontSize = Math.max(6, Math.min(14, (o.fontSize || 14) * 0.55)) + 'px';
      }
      box.appendChild(d);
    }
    return box;
  }

  renderCard(project) {
    const card = el('div', {
      class: 'project-card' + (project.favorite ? ' fav' : ''),
      oncontextmenu: e => {
        e.preventDefault();
        this.cardMenu(project, e.clientX, e.clientY);
      },
    });
    if (project.color) card.style.setProperty('--pc-accent', project.color);
    card.appendChild(this.thumb(project));

    const titleRow = el('div', { class: 'pc-titlerow' }, [
      el('div', { class: 'pc-title', text: project.name, title: project.name }),
      el('button', {
        class: 'pc-star', title: project.favorite ? 'Unstar' : 'Star this project',
        text: project.favorite ? '★' : '☆',
        onclick: async () => {
          project.favorite = !project.favorite;
          await putProject(project);
          await this.render();
        },
      }),
    ]);
    card.appendChild(titleRow);

    card.appendChild(el('div', { class: 'pc-meta' }, [
      el('span', { text: `${project.objects.length} object${project.objects.length === 1 ? '' : 's'}` }),
      el('span', { text: `${project.events.length} event${project.events.length === 1 ? '' : 's'}` }),
      project.folder ? el('span', { text: `📁 ${project.folder}` }) : null,
      el('span', { text: `Edited ${formatDate(project.updatedAt)}` }),
    ].filter(Boolean)));

    const actions = el('div', { class: 'pc-actions' });
    actions.append(
      el('button', { class: 'btn primary', text: 'Open', onclick: () => this.open(project.id) }),
      el('button', { class: 'btn', text: 'Download Game', title: 'Standalone HTML \u2014 runs anywhere, no editor needed', onclick: () => this.downloadGame(project) }),
      el('button', { class: 'btn', text: '⋯', title: 'More', onclick: e => this.cardMenu(project, e.currentTarget.getBoundingClientRect().left, e.currentTarget.getBoundingClientRect().bottom) }),
    );
    card.appendChild(actions);
    return card;
  }

  cardMenu(project, x, y) {
    const folderNames = [...new Set(this.projects.map(p => p.folder).filter(Boolean))].sort();
    const moveItems = folderNames.map(f => ({ label: `📁 ${f}`, onClick: () => this.setField(project, { folder: f }) }));
    moveItems.push(
      { label: '➕ New folder…', onClick: async () => {
          const nn = await promptDialog('New project folder', 'Folder name', 'Ideas');
          if (nn?.trim()) this.setField(project, { folder: nn.trim() });
        } },
    );
    if (project.folder) moveItems.push({ label: 'Take out of folder', onClick: () => this.setField(project, { folder: '' }) });
    const colorItems = COLORS.map(c => ({ label: c === project.color ? `● ${c} (current)` : `○ ${c}`, onClick: () => this.setField(project, { color: c }) }));
    colorItems.push({ label: '○ No color', onClick: () => this.setField(project, { color: '' }) });
    contextMenu([
      { label: 'Open', onClick: () => this.open(project.id) },
      { label: 'Download Game (standalone .html)', onClick: () => this.downloadGame(project) },
      { label: project.favorite ? 'Unstar' : '★ Star', onClick: () => this.setField(project, { favorite: !project.favorite }) },
      { label: 'Rename…', onClick: () => this.rename(project) },
      { label: 'Duplicate', onClick: () => this.duplicate(project) },
      { label: 'Move to folder…', onClick: () => {
          const r = { left: x, bottom: y };
          contextMenu(moveItems, r.left, r.bottom + 4);
        } },
      { label: 'Card color…', onClick: () => contextMenu(colorItems, x, y + 4) },
      '-',
      { label: 'Delete', danger: true, onClick: () => this.remove(project) },
    ], x, y);
  }

  async setField(project, patch) {
    Object.assign(project, patch);
    await putProject(project);
    await this.render();
  }

  async createNew() {
    if (await this.atLimit()) return;
    const name = await promptDialog('New Project', 'Project name', 'My Clicker Game');
    if (!name) return;
    const project = createProject(name);
    await putProject(project);
    await this.open(project.id);
  }

  async open(id) {
    const record = await getProject(id);
    if (!record) { toast('Project not found', 'error'); await this.render(); return; }
    this.hide();
    this.app.openEditor(normalizeProject(record));
  }

  async rename(project) {
    const name = await promptDialog('Rename Project', 'Project name', project.name);
    if (!name) return;
    project.name = name;
    project.updatedAt = Date.now();
    await putProject(project);
    await this.render();
  }

  async duplicate(project) {
    if (await this.atLimit()) return;
    const copy = normalizeProject(JSON.parse(JSON.stringify(project)));
    copy.id = uid('proj');
    copy.name = project.name + ' Copy';
    copy.createdAt = Date.now();
    copy.updatedAt = Date.now();
    await putProject(copy);
    await this.render();
    toast('Project duplicated', 'success');
  }

  async remove(project) {
    if (!await confirmDialog('Delete Project', `Permanently delete "${project.name}"? This cannot be undone.`)) return;
    await deleteProjectById(project.id);
    await this.render();
    toast('Project deleted');
  }

  /* ---- data & distribution (v2.2) ---- */

  dataMenu(anchor) {
    const r = anchor.getBoundingClientRect();
    contextMenu([
      { label: 'Download all projects (.json)', onClick: () => this.exportData() },
      { label: 'Import projects (.json)…', onClick: () => this.importData() },
      '-',
      { label: 'Delete ALL projects', danger: true, onClick: () => this.deleteAll() },
    ], r.left, r.bottom + 6);
  }

  async exportData() {
    const projects = await listProjects();
    if (!projects.length) { toast('No projects to export', 'error'); return; }
    const bundle = { app: '2dengine-studio', format: 1, exportedAt: new Date().toISOString(), projects };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: 'engine-studio-projects.json' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(`Exported ${projects.length} project(s)`, 'success');
  }

  async importData() {
    const input = el('input', { type: 'file', accept: 'application/json,.json' });
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const list = Array.isArray(parsed) ? parsed
          : parsed && Array.isArray(parsed.projects) ? parsed.projects
          : [parsed];
        const room = MAX_PROJECTS - await this.count();
        if (room <= 0) { toast(`Project limit reached (${MAX_PROJECTS}) — delete some first`, 'error'); return; }
        let n = 0;
        for (const raw of list) {
          if (!raw || !Array.isArray(raw.objects)) continue;
          if (n >= room) { toast(`Only ${room} fit — limit is ${MAX_PROJECTS}. Rest skipped.`, 'warn'); break; }
          const p = normalizeProject(raw);
          if (await getProject(p.id)) p.id = uid('proj'); // never clobber an existing project
          await putProject(p);
          n++;
        }
        await this.render();
        toast(n ? `Imported ${n} project(s)` : 'No valid projects found in file', n ? 'success' : 'error');
      } catch (err) {
        toast('Import failed: ' + err.message, 'error');
      }
    });
    input.click();
  }

  async deleteAll() {
    const projects = await listProjects();
    if (!projects.length) { toast('Nothing to delete'); return; }
    if (!await confirmDialog('Delete ALL Projects', `Delete all ${projects.length} projects? Download your data first — this cannot be undone.`)) return;
    for (const p of projects) await deleteProjectById(p.id);
    await this.render();
    toast('All projects deleted');
  }

  async downloadGame(project) {
    toast('Building standalone game…');
    try {
      const x = await import('./exporter.js');
      await x.exportProjectHTML(project);
    } catch (err) {
      toast('Export failed: ' + (err.message || err), 'error');
    }
  }
}
