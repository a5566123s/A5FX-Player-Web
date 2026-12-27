import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

// Inspect the actual tarball manifest without publishing or running prepack recursively.
const [pack] = JSON.parse(execFileSync(process.execPath, [
  process.env.npm_execpath, 'pack', '--dry-run', '--ignore-scripts', '--json',
], { encoding: 'utf8' }));
assert.deepEqual(pack.files.map(file => file.path).sort(), [
  'LICENSE', 'README.md', 'dist/a5fx-player.js', 'dist/a5fx-player.mjs',
  'dist/index.d.ts', 'dist/subtitle-view.d.ts', 'package.json',
]);

const license = await readFile('LICENSE', 'utf8');
assert.equal(await readFile('standalone/LICENSE', 'utf8'), license);
for (const path of ['dist/a5fx-player.js', 'dist/a5fx-player.mjs', 'standalone/a5fx-player.js']) {
  const script = await readFile(path, 'utf8');
  assert.ok(script.includes(license.trimEnd()), 'Missing license in ' + path);
}
console.log('Package contents and license notices verified.');
