--- a/js/editor/editor.js
+++ b/js/editor/editor.js
@@ (import section, beside the other editor imports)
+import { BlocksEditor } from './blocks.js';
@@
     this.scriptEditor = new ScriptEditor(this.scriptHost, this);
+    this.blocksEditor = new BlocksEditor(this);
     this.openScriptTabs = []; // [{ objId, scriptId } | { gameKey, scriptId }]