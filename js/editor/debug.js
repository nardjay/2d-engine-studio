import { el, clear, contextMenu } from '../ui.js';

export class DebugPanel {
  constructor(host, editor) {
    this.host = host;
    this.editor = editor;
    this.entries = [];
  }

  log(message, type = 'info') {
    // de-spam: identical consecutive messages collapse into one line with ×N
    const last = this.entries[this.entries.length - 1];
    if (last && last.message === message && last.type === type) {
      last.count++;
      last.time = new Date();
      if (this.isMounted) this.rerenderThrottled();
      return;
    }
    const entry = { message, type, time: new Date(), count: 1 };
    if (type === 'error' || type === 'err') entry.hint = friendlyHint(String(message));
    this.entries.push(entry);
    if (this.entries.length > 300) this.entries.shift();
    if (this.isMounted) this.rerenderThrottled();
  }

  // a game printing every frame must not re-render the whole log 60×/s
  rerenderThrottled() {
    if (this._rr) return;
    this._rr = setTimeout(() => { this._rr = null; this.render(); }, 180);
  }

  render() {
    this.isMounted = true;
    clear(this.host);
    const wrap = el('div', {
      class: 'debug-log',
      oncontextmenu: e => {
        e.preventDefault();
        contextMenu([
          { label: 'Clear log', onClick: () => { this.entries = []; this.render(); } },
          { label: 'Copy all', onClick: async () => {
              const text = this.entries.map(x => `[${x.time.toLocaleTimeString()}] ${x.type === 'info' ? '' : x.type + ' '} ${x.message}`).join('\n');
              try { await navigator.clipboard.writeText(text || ''); this.editor.log('Console copied to clipboard'); }
              catch { this.editor.log('Clipboard unavailable', 'warn'); }
            } },
        ], e.clientX, e.clientY);
      },
    });
    if (!this.entries.length) {
      wrap.appendChild(el('div', { class: 'debug-empty' }, [
        el('strong', { text: 'Console is ready' }),
        el('span', { text: 'Press Play to see game messages, warnings, and errors here.' }),
        el('span', { text: 'Right-click to clear the log or copy it.' }),
      ]));
    }
    for (const entry of this.entries) {
      const isError = entry.type === 'error' || entry.type === 'err';
      wrap.appendChild(el('div', { class: 'debug-line ' + (entry.type === 'info' ? '' : entry.type) }, [
        isError ? el('span', { class: 'debug-kind', text: 'ERROR' }) : null,
        el('span', { class: 't', text: entry.time.toLocaleTimeString() }),
        el('span', { text: entry.message }),
        entry.count > 1 ? el('span', { class: 'debug-x', text: `×${entry.count}` }) : null,
      ].filter(Boolean)));
      if (entry.hint) wrap.appendChild(el('div', { class: 'debug-line hint' }, [
        isError ? el('span', { class: 'debug-kind debug-kind-spacer' }) : null,
        el('span', { class: 't', text: '' }),
        el('span', { class: 'debug-hint-label', text: 'Try this:' }),
        el('span', { text: entry.hint }),
      ].filter(Boolean)));
    }
    this.host.appendChild(wrap);
    this.host.scrollTop = this.host.scrollHeight;
  }
}

/** Turn the common runtime errors into a plain sentence about WHAT to fix. */
function friendlyHint(msg) {
  let m;
  if ((m = msg.match(/Unknown object(?::\s*|\s+["'])([^"'\n]+)["']?/i))) {
    return `I couldn't find an object named "${m[1]}". Check its spelling in Explorer and make sure it is in the current scene.`;
  }
  if (/Unknown object for /i.test(msg)) return 'A block tried to change an object it could not find. Check the block dropdown and the object name in Explorer.';
  if ((m = msg.match(/Unknown scene "([^"]+)"/i))) return `I couldn't find a scene named "${m[1]}". Check the scene tabs and use the exact scene name.`;
  if (/binds a missing variable/.test(msg)) return 'This widget points at a variable that was deleted. Select the widget in the Explorer and pick a fresh Variable in Properties.';
  if (/Unknown variable|no variable/i.test(msg)) return 'The script uses a variable name that does not exist. Check the Variables tab — names are case-sensitive.';
  if (/Cannot read properties of (?:undefined|null)|Cannot set properties of (?:undefined|null)/i.test(msg)) return 'The script tried to use something that is missing. Check the object name or make sure the variable has a value before using it.';
  if (/is not a function/i.test(msg)) return 'This block or script called something that is not a function. Check the name and the Scripting API for supported commands.';
  if (/is not defined/.test(msg)) return 'The script uses a name the engine does not know. Check its spelling and capitalization, or look up the command in the Scripting API.';
  if (/Unexpected token|Unexpected end|SyntaxError/i.test(msg)) return 'The script could not be read. Check the line in the error for a missing quote, bracket, or parenthesis.';
  if (/attempt to index|attempt to call/.test(msg)) return 'A Lua value is empty (nil), but the script tried to use it. Check the object name or set the variable before using it.';
  if (/NaN|Number expected/.test(msg)) return 'A text value landed where a number belongs. Check the variable type in the Variables tab.';
  if (/Maximum call stack size exceeded/i.test(msg)) return 'The script called itself repeatedly until it ran out of room. Check for a loop or function that never stops.';
  if (/disabled after (?:\d+ bad runs|error)/i.test(msg)) return 'This script was stopped after repeated errors. Fix the first error above, then press Reset or Play again.';
  if (/gotoScene/.test(msg) && /unknown|not found/i.test(msg)) return 'That scene name does not exist. The name in gotoScene("...") must match a scene tab exactly.';
  if (/blocked.*cross-origin|CSP|Content Security/i.test(msg)) return 'The browser blocked a resource (usually only on strict hosts like itch.io).';
  return 'Check the object, event, or script named in the message. Fix the first error, then press Play again; later errors may be side effects.';
}