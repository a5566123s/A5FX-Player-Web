import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { unzipSync, zipSync } from 'fflate';

// Explicit list keeps test media, local screenshots and stale build files out of releases.
const files = {};
for (const path of [
  'manifest.json', 'LICENSE', 'a5fx-subtitles.js', 'THIRD-PARTY.txt',
  'font-worker.js','default.ttf','libass.js','libass-simd.js','libass.wasm','libass-simd.wasm', 'background.js', 'content.js',
  'icons/16.png', 'icons/32.png', 'icons/48.png', 'icons/128.png',
  'local.html', 'local.css', 'local.js', 'logo-dark.png', 'logo-light.png', 'lake.webp'
]) {
  files[path] = await readFile('dist/' + path);
  assert(files[path].length > 0, 'Empty file: ' + path);
}
const manifest = JSON.parse(files['manifest.json']);
assert.equal(manifest.version, JSON.parse(await readFile('package.json')).version);
assert.deepEqual(manifest.permissions, ['activeTab', 'scripting']);
assert(!manifest.host_permissions && !manifest.content_scripts);
assert(files['local.js'].includes(files.LICENSE));

const archive = zipSync(files, {level: 9, mtime: new Date(2020, 0, 1)});
const entries = unzipSync(archive);
assert.deepEqual(Object.keys(entries).sort(), Object.keys(files).sort());
for (const path in files) assert(files[path].equals(entries[path]), path);
const output = 'artifacts/A5FX-Player-Chrome-' + manifest.version + '.zip';
await mkdir('artifacts', {recursive: true});
await writeFile(output, archive);
console.log(output, Object.keys(entries).length + ' files, ' + archive.length + ' bytes');
