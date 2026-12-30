import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

// Inspect the actual tarball manifest without publishing or running prepack recursively.
const [pack] = JSON.parse(execFileSync(process.execPath, [
  process.env.npm_execpath, 'pack', '--dry-run', '--ignore-scripts', '--json',
], { encoding: 'utf8' }));
assert.deepEqual(pack.files.map(file => file.path).sort(), [
  'LICENSE', 'README.md', 'dist/a5fx-player.js', 'dist/a5fx-player.mjs',
  'dist/THIRD-PARTY.txt','dist/a5fx-player.full.js','dist/a5fx-subtitles.js',
  'dist/index.d.ts', 'dist/subtitle-view.d.ts','dist/subtitles.d.ts', 'package.json',
].sort());

const license = await readFile('LICENSE', 'utf8');
assert.equal(await readFile('standalone/LICENSE', 'utf8'), license);
for (const path of ['dist/a5fx-player.js', 'dist/a5fx-player.mjs', 'standalone/a5fx-player.js']) {
  const script = await readFile(path, 'utf8');
  assert.ok(script.includes(license.trimEnd()), 'Missing license in ' + path);
}
const notices = await readFile('dist/THIRD-PARTY.txt', 'utf8');
assert.equal(await readFile('standalone/THIRD-PARTY.txt', 'utf8'), notices);
for (const marker of ['JASSUB 2.5.39', 'Liberation Sans', 'GNU LESSER GENERAL PUBLIC LICENSE', 'Apache License', 'A5FX-Subtitle-Sources-2.5.39.zip']) {
  assert.ok(notices.includes(marker), 'Missing third-party notice ' + marker);
}
console.log('Package contents and license notices verified.');
