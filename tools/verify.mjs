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
import { pathToFileURL } from 'node:url';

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

/* 5. docs tell the truth (counts are computed, never typed twice) */
const testSuites = {
  runtime: 'tests/runtime-regressions.html',
  editor: 'tests/editor-regressions.html',
  blocks: 'tests/blocks-regressions.html',
  subsystems: 'tests/subsystems-regressions.html',
  storage: 'tests/storage-regressions.html',
};
const suiteCounts = {};
for (const [name, path] of Object.entries(testSuites)) {
  if (!existsSync(join(ROOT, path))) { failures.push(`missing test suite: ${path}`); continue; }
  const src = readFileSync(join(ROOT, path), 'utf8');
  suiteCounts[name] = (src.match(/await test\(/g) || []).length;
}
const facts = {
  blocks: typeMatches.length,
  tests: Object.values(suiteCounts).reduce((a, b) => a + b, 0),
  modules: jsFiles.filter(f => f.includes('/js/')).length,
  version: (readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8').match(/^## \[([0-9.]+)\]/m) || [])[1],
  suite: suiteCounts,
};
if (!facts.version) failures.push('CHANGELOG.md has no "## [x.y]" release heading');

const README = readFileSync(join(ROOT, 'README.md'), 'utf8');
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
/** [file, label, regex, expected value] — every documented count is checked here. */
const claims = [
  ['README.md', 'version badge', /version-([0-9]+\.[0-9]+)-/, facts.version],
  ['README.md', 'test badge', /regression%20tests-(\d+)-/, String(facts.tests)],
  ['README.md', 'test count in prose', /(\d+) regression tests\b/, String(facts.tests)],
  ['README.md', 'blocks in prose', /\*\*(\d+) blocks and a search box\*\*/, String(facts.blocks)],
  ['README.md', 'blocks in test table', /All \*\*(\d+)\*\* block definitions/, String(facts.blocks)],
  ['README.md', 'expected passing total', /Expected result: \*\*(\d+) passing\*\*/, String(facts.tests)],
  ['docs/getting-started.md', 'blocks in getting started', /holding \*\*(\d+) blocks\*\*/, String(facts.blocks)],
  ['docs/CHEATSHEET.md', 'blocks in cheatsheet', /\*\*(\d+) blocks\*\* in total/, String(facts.blocks)],
  ['docs/roadmap.md', 'roadmap release heading', /Last updated for v([0-9]+\.[0-9]+)/, facts.version],
  ['docs/roadmap.md', 'test count in roadmap', /(\d+) tests today/, String(facts.tests)],
  // Anything that names the release must name the CURRENT release: the banner and
  // the limitations header were still saying v3.0 while the app was v3.10.
  ['docs/banner.svg', 'banner version label', /v([0-9]+\.[0-9]+) · MIT/, facts.version],
  ['docs/limitations.md', 'limitations header version', /\*Applies to v([0-9]+\.[0-9]+)/, facts.version],
];
for (const [file, label, regex, expected] of claims) {
  const text = file === 'README.md' ? README : read(file);
  const match = text.match(regex);
  if (!match) { failures.push(`docs: ${file} lost its ${label} (expected "${expected}")`); continue; }
  if (String(match[1]) !== String(expected)) failures.push(`docs drift: ${file} ${label} says ${match[1]}, reality is ${expected}`);
}
// per-suite numbers, when a doc spells them out
const suiteLine = read('docs/roadmap.md').match(/(\d+) runtime, (\d+) editor, (\d+) blocks, (\d+) subsystems/);
if (suiteLine) {
  const pairs = [['runtime', suiteLine[1]], ['editor', suiteLine[2]], ['blocks', suiteLine[3]], ['subsystems', suiteLine[4]]];
  for (const [name, claimed] of pairs) {
    if (facts.suite[name] !== undefined && String(facts.suite[name]) !== String(claimed)) {
      failures.push(`docs drift: roadmap suite count for ${name} says ${claimed}, reality is ${facts.suite[name]}`);
    }
  }
}
/* 5b. showcase examples: a gallery card with no file is a broken click */
const exampleDir = join(ROOT, 'examples');
const exampleFiles = existsSync(exampleDir) ? readdirSync(exampleDir).filter(f => f.endsWith('.json')) : [];
const exampleSlugs = exampleFiles.map(f => f.replace(/\.json$/, ''));
if (!exampleFiles.length) failures.push('examples/ has no .json projects');
{
  const { normalizeProject } = await import(pathToFileURL(join(ROOT, 'js/model.js')).href);
  for (const file of exampleFiles) {
    let raw;
    try { raw = JSON.parse(readFileSync(join(exampleDir, file), 'utf8')); }
    catch (error) { failures.push(`examples/${file} is not valid JSON (${error.message})`); continue; }
    let project;
    try { project = normalizeProject(raw); }
    catch (error) { failures.push(`examples/${file} does not normalize (${error.message})`); continue; }
    if (!project.objects.length) failures.push(`examples/${file} has no objects`);
    if (!project.scenes.length) failures.push(`examples/${file} has no scenes`);
    const loose = (project.objects || []).filter(o => !o.name || typeof o.x !== 'number' || typeof o.y !== 'number');
    if (loose.length) failures.push(`examples/${file} has ${loose.length} object(s) without a name or position`);
  }
  const gallery = read('examples/index.html');
  for (const slug of exampleSlugs) {
    if (!gallery.includes(`example=${slug}`)) failures.push(`examples/index.html has no card for "${slug}"`);
    if (!README.includes(`examples/${slug}.json`)) failures.push(`README.md never mentions examples/${slug}.json`);
  }
  // every ?example= link must point at a file that exists
  for (const [label, text] of [['examples/index.html', gallery], ['README.md', README]]) {
    for (const match of text.matchAll(/example=([a-z0-9-]+)/g)) {
      if (!exampleSlugs.includes(match[1])) failures.push(`${label} links ?example=${match[1]}, which has no file`);
    }
  }
  notes.push(`examples: ${exampleSlugs.length} playable projects (${exampleSlugs.join(', ')})`);
}
// every runtime module must be listed by the deployment diagnostics page
const diagnostics = read('diagnostics.html');
for (const file of jsFiles.map(f => relative(ROOT, f).split('\\').join('/'))) {
  if (file.startsWith('tests/') || file.startsWith('tools/')) continue;
  if (!diagnostics.includes(`'${file}'`)) failures.push(`diagnostics.html does not check ${file}`);
}
notes.push(`facts: ${facts.blocks} blocks · ${facts.tests} tests · ${facts.modules} modules · v${facts.version}`);
notes.push(`docs claims checked: ${claims.length} (+${jsFiles.length} modules listed in diagnostics.html)`);

/* 6. the standalone exporter must inline every module the runtime needs */
const exporterSource = readFileSync(join(ROOT, 'js/exporter.js'), 'utf8');
// hyphen in the class: 'js/object-kinds.js' would otherwise never be recognised as
// inlined, and the omission check below reported a file that was right there.
const inlined = new Set([...exporterSource.matchAll(/'(js\/[\w/.-]+)\.js'/g)].map(m => m[1] + '.js'));
const importEdges = new Map();
for (const file of jsFiles) {
  const rel = relative(ROOT, file).split('\\').join('/');
  const src = readFileSync(file, 'utf8');
  const specs = [...src.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/gm)].map(m => m[1]);
  importEdges.set(rel, specs.filter(spec => spec.startsWith('.')).map(spec => {
    const base = spec.split('?')[0];
    const resolved = relative(ROOT, resolve(dirname(file), base)).split('\\').join('/');
    return resolved.endsWith('.js') ? resolved : resolved + '.js';
  }));
}
const reachable = new Set(inlined);
const queue = [...inlined];
while (queue.length) {
  const current = queue.pop();
  for (const dep of importEdges.get(current) || []) {
    if (reachable.has(dep)) continue;
    reachable.add(dep);
    queue.push(dep);
  }
}
for (const dep of reachable) {
  if (inlined.has(dep)) continue;
  const whosays = [...inlined].filter(f => (importEdges.get(f) || []).includes(dep));
  failures.push(`exporter omits ${dep} (imported by ${whosays.join(', ') || 'an inlined module'}) — standalone exports would break`);
}
notes.push(`exporter inlines ${inlined.size} modules (+${reachable.size - inlined.size} checked for omissions)`);

/* 7. cache-busters on the entry module */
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
