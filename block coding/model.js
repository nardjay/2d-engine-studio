--- a/js/model.js
+++ b/js/model.js
@@ -212,6 +212,20 @@
 
 const OBJECT_NUMBER_FIELDS = ['x', 'y', 'w', 'h', 'layer', 'opacity', 'borderWidth', 'radius', 'fontSize', 'maxValue', 'costAmount', 'min', 'max', 'step', 'seconds', 'rotation', 'gravity', 'vx', 'vy', 'letterSpacing', 'lineSpacing', 'strokeWidth', 'z', 'rotX', 'rotY', 'rate', 'life', 'speed', 'spread', 'angle', 'size'];
 
+/** Block trees (Scratch-style): light validation, unknown fields pass through untouched. */
+function normalizeBlocks(raw) {
+  if (!Array.isArray(raw)) return null;
+  return raw
+    .filter(b => b && typeof b === 'object' && typeof b.type === 'string' && b.type)
+    .map(b => {
+      const block = { ...b, id: typeof b.id === 'string' && b.id ? b.id : uid('blk') };
+      block.fields = b.fields && typeof b.fields === 'object' && !Array.isArray(b.fields) ? { ...b.fields } : {};
+      if (b.children !== undefined) block.children = normalizeBlocks(b.children) || [];
+      if (b.elseChildren !== undefined) block.elseChildren = normalizeBlocks(b.elseChildren) || [];
+      return block;
+    });
+}
+
 function normalizeObject(raw) {
   let type = raw.type === 'upgrade' ? 'button' : raw.type; // legacy: upgrade merged into button
   if (!TYPE_DEFS[type]) type = 'panel';
@@ -234,13 +248,18 @@
   // Script children (Roblox-style). Legacy per-object hook strings migrate in.
   const HOOKS = ['init', 'click', 'update', 'hover', 'unhover', 'enter', 'exit'];
   const kids = Array.isArray(raw.codeScripts)
-    ? raw.codeScripts.filter(s => s && typeof s === 'object').map(s => ({
-        id: s.id || uid('scr'),
-        name: typeof s.name === 'string' && s.name ? s.name : 'Script',
-        hook: HOOKS.includes(s.hook) ? s.hook : 'update',
-        code: String(s.code ?? ''),
-        lang: s.lang === 'lua' ? 'lua' : 'js',
-      }))
+    ? raw.codeScripts.filter(s => s && typeof s === 'object').map(s => {
+        const rec = {
+          id: s.id || uid('scr'),
+          name: typeof s.name === 'string' && s.name ? s.name : 'Script',
+          hook: HOOKS.includes(s.hook) ? s.hook : 'update',
+          code: String(s.code ?? ''),
+          lang: s.lang === 'lua' ? 'lua' : 'js',
+        };
+        const blocks = normalizeBlocks(s.blocks);
+        if (blocks) rec.blocks = blocks;
+        return rec;
+      })
     : [];
   for (const hook of HOOKS) {
     if (String(sc[hook] ?? '').trim()) {
@@ -322,6 +341,10 @@
     onScene: String(sc.onScene ?? ''),
     lang: sc.lang === 'lua' ? 'lua' : 'js',
   };
+  for (const key of ['onStart', 'onUpdate', 'onClick', 'onKey', 'onScene']) {
+    const blocks = normalizeBlocks(sc[key + 'Blocks']);
+    if (blocks) project.scripts[key + 'Blocks'] = blocks;
+  }
 
   const seenVarIds = new Set();
   project.variables = Array.isArray(project.variables)