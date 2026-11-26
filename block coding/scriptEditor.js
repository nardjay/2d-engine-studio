--- a/js/editor/scriptEditor.js
+++ b/js/editor/scriptEditor.js
@@ -1,4 +1,5 @@
-import { el, contextMenu, toast } from '../ui.js';
+import { el, contextMenu, toast, confirmDialog } from '../ui.js';
+import { BLOCKS_HEADER } from './blocks.js';
 
 const HOOKS = [
   ['update', 'Every frame'],
@@ -19,10 +20,12 @@
     this.host = host;
     this.editor = editor;
     this.current = null; // { objId, scriptId }
+    this.mode = 'code'; // 'blocks' | 'code'
   }
 
   open(obj, script) {
     this.current = { objId: obj.id, scriptId: script.id };
+    this.mode = this.modeFor(script);
     this.render();
   }
 
@@ -30,12 +33,46 @@
     const project = this.editor.project;
     if (!project.scripts) project.scripts = { onStart: '', onUpdate: '', onClick: '', onKey: '', onScene: '' };
     this.current = { gameKey: key, scriptId: 'game-' + key };
+    this.mode = this.modeFor(this.find().script);
     this.render();
   }
 
   close() {
     this.current = null;
+    this.mode = 'code';
     this.host.innerHTML = '';
+  }
+
+  /** Blocks is the default for new/empty scripts; hand-written code opens in Code. */
+  modeFor(script) {
+    if (Array.isArray(script?.blocks)) return 'blocks';
+    const code = String(script?.code ?? '').trim();
+    return (!code || code.startsWith(BLOCKS_HEADER)) ? 'blocks' : 'code';
+  }
+
+  async setMode(mode) {
+    if (mode === this.mode) return;
+    const { script } = this.find();
+    if (!script) return;
+    const tabId = this.current && this.current.scriptId;
+    if (mode === 'blocks' && !Array.isArray(script.blocks) && (script.lang || 'js') !== 'lua') {
+      const code = String(script.code ?? '').trim();
+      if (code && !code.startsWith(BLOCKS_HEADER)) {
+        const ok = await confirmDialog(
+          'Switch to Blocks?',
+          'This script has hand-written code. Blocks start empty and replace the code. Undo restores it.',
+          'Switch to Blocks',
+        );
+        if (!ok) return;
+        if (!this.current || this.current.scriptId !== tabId) return; // tab changed while confirming
+        script.blocks = [];
+        script.code = BLOCKS_HEADER + '\n';
+        this.editor.commitHistory('Switch to Blocks');
+        this.editor.scheduleAutosave();
+      }
+    }
+    this.mode = mode;
+    this.render();
   }
 
   find() {
@@ -53,6 +90,8 @@
         set code(v) { project.scripts[key] = v; },
         get lang() { return project.scripts.lang || 'js'; },
         set lang(v) { project.scripts.lang = v; },
+        get blocks() { return project.scripts[key + 'Blocks']; },
+        set blocks(v) { project.scripts[key + 'Blocks'] = v; },
         gameKey: key,
       };
       return { obj: { name: 'Game' }, script, isGame: true };
@@ -69,6 +108,7 @@
       this.host.appendChild(el('div', { class: 'insp-empty', text: 'This script no longer exists.' }));
       return;
     }
+    if (!this.mode) this.mode = this.modeFor(script);
 
     const project = this.editor.project;
     const wrap = el('div', { class: 'script-editor' });
@@ -100,6 +140,7 @@
           script.hook = hook.value;
           this.editor.commitHistory('Change script hook');
           this.editor.hierarchy.render();
+          if (this.mode === 'blocks') this.applyMode?.(); // refresh hat palette for the new hook
         });
         return hook;
       })(),
@@ -117,6 +158,15 @@
           this.render();
         });
         return lang;
+      })(),
+      (() => {
+        const mk = (mode, label) => el('button', {
+          class: 'blk-mode-btn' + (this.mode === mode ? ' active' : ''),
+          text: label,
+          title: mode === 'blocks' ? 'Visual blocks — generates JavaScript into this script' : 'Hand-written code',
+          onclick: () => this.setMode(mode),
+        });
+        return el('div', { class: 'blk-mode-switch' }, [mk('blocks', 'Blocks'), mk('code', 'Code')]);
       })(),
       el('div', { class: 'spacer' }),
       el('span', { class: 'faint', style: { fontSize: '10px' }, text: 'Ctrl+S to save · autosaves' }),
@@ -326,6 +376,25 @@
     this.area = area;
     wrap.appendChild(seWrap);
 
+    // Blocks | Code: BlocksEditor renders into its own host; Code keeps the textarea above.
+    const blocksHost = el('div', { class: 'blk-host' });
+    wrap.appendChild(blocksHost);
+    const blocksTarget = isGame ? { gameKey: this.current.gameKey } : { obj, script };
+    this.applyMode = () => {
+      const showBlocks = this.mode === 'blocks';
+      chips.style.display = showBlocks ? 'none' : '';
+      seWrap.style.display = showBlocks ? 'none' : '';
+      blocksHost.style.display = showBlocks ? '' : 'none';
+      if (showBlocks) {
+        if (this.editor.blocksEditor) this.editor.blocksEditor.render(blocksHost, blocksTarget);
+        else blocksHost.textContent = 'Blocks editor is not available.';
+      } else {
+        area.value = script.code ?? '';
+        syncHl();
+      }
+    };
+    this.applyMode();
+
     this.host.appendChild(wrap);
   }
 