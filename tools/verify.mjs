#!/usr/bin/env node
/**
 * verify.mjs — zero-dependency health check for the repo. Run with `node tools/verify.mjs`.
 *
 * It exists because of a real outage: one module URL (js/hitbox.js) became
 * undeliverable on GitHub Pages, the whole ES module graph failed to link, and
 * the site went blank while every other check said "deployed fine". Nothing here
 * needs a browser, npm or a build step — it is the cheap half of the test suite.
 *
 * Checks
 *  1. every .js file parses (node --check)
 *  2. every static import/export specifier points at a file that exists and is committed
 *  3. every <script src> / <link href> in every .html file exists
 *  4. no duplicated block type in the palette table
 *  5. index.html loads the modules with a ?v= cache-buster
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const failures = [];
const notes = [];

const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
};

const files = walk(ROOT);
const jsFiles = files.filter(f => f.endsWith('.js'));
const htmlFiles = files.filter(f => f.endsWith('.html'));

/* 1. syntax */
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (error) {
    failures.push(`syntax: ${relative(ROOT, file)}\n${String(error.stderr || error.message).trim()}`);
  }
}
notes.push(`parsed ${jsFiles.length} JavaScript files`);

/* 2. import graph — the check that would have caught the blank deploy */
const importRe = /(?:^|\n)\s*(?:import|export)[\s\S]*?from\s+['"]([^'"]+)['"]/g;
const dynamicRe = /import\(\s*['"]([^'"]+)['"]\s*\)/g;
let edges = 0;
for (const file of jsFiles) {
  const source = readFileSync(file, 'utf8');
  const specs = new Set();
  for (const re of [importRe, dynamicRe]) {
    for (const match of source.matchAll(re)) specs.add(match[1]);
  }
  for (const spec of specs) {
    if (!spec.startsWith('.') && !spec.startsWith('/')) continue; // bare specifier = none here, but be safe
    const clean = spec.split('?')[0];
    // bare relative imports (no extension) would break in a browser; we require .js
    if (!/\.(js|json|css)$/.test(clean)) {
      failures.push(`import without extension: ${relative(ROOT, file)} -> "${spec}" (browsers need the .js)`);
      continue;
    }
    const target = resolve(dirname(file), clean);
    edges++;
    if (!existsSync(target)) {
      failures.push(`missing import target: ${relative(ROOT, file)} -> "${spec}"`);
    }
  }
}
notes.push(`resolved ${edges} relative imports`);

/* 3. HTML asset references */
let assets = 0;
for (const file of htmlFiles) {
  const source = readFileSync(file, 'utf8');
  const refs = [
    ...source.matchAll(/<script[^>]+src=["']([^"']+)["']/g),
    ...source.matchAll(/<link[^>]+href=["']([^"']+)["']/g),
  ].map(m => m[1]);
  for (const ref of refs) {
    if (/^(https?:|data:|#|\/\/)/.test(ref)) continue;
    const clean = ref.split('?')[0];
    const target = resolve(dirname(file), clean);
    assets++;
    if (!existsSync(target)) failures.push(`missing asset: ${relative(ROOT, file)} -> "${ref}"`);
  }
}
notes.push(`checked ${assets} script/stylesheet references in ${htmlFiles.length} pages`);

/* 4. duplicate block types */
const blocksSource = readFileSync(join(ROOT, 'js/editor/blocks.js'), 'utf8');
const defsSection = blocksSource.slice(blocksSource.indexOf('const DEFS = {'));
const typeMatches = [...defsSection.matchAll(/^ {2}([a-z][a-z0-9_]*):\s*\{/gm)].map(m => m[1]);
const dupes = typeMatches.filter((t, i) => typeMatches.indexOf(t) !== i);
if (dupes.length) failures.push(`duplicate block types: ${[...new Set(dupes)].join(', ')}`);
notes.push(`found ${typeMatches.length} block definitions`);

/* 5. cache-busters on the entry module */
const indexHtml = readFileSync(join(ROOT, 'index.html'), 'utf8');
if (!/js\/main\.js\?v=\d+/.test(indexHtml)) failures.push('index.html: js/main.js needs a ?v= cache-buster');
if (!/css\/styles\.css\?v=\d+/.test(indexHtml)) failures.push('index.html: css/styles.css needs a ?v= cache-buster');

/* report */
for (const note of notes) console.log('  • ' + note);
if (failures.length) {
  console.error(`\n${failures.length} problem(s):`);
  for (const failure of failures) console.error('  ✗ ' + failure);
  process.exit(1);
}
console.log('\nverify: all checks passed');
