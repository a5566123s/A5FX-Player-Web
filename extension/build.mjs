import { buildSubtitles } from '../scripts/subtitles.mjs';
import { build } from 'esbuild';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';

// Keep all scripts, styles, and the existing A5FX brand mark in the unpacked directory.
const out = 'dist';
await mkdir(out + '/icons', {recursive: true});
for (const name of ['background.js', 'manifest.json']) await copyFile('src/' + name, out + '/' + name);
await copyFile('../LICENSE', out + '/LICENSE');
const icon = await loadImage('../public/icon.png');
for (const size of [16, 32, 48, 128]) {
  const canvas = createCanvas(size, size);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(icon, 0, 0, size, size);
  await writeFile(out + '/icons/' + size + '.png', canvas.toBuffer('image/png'));
}
const mark = await readFile(out + '/icons/48.png', 'base64');
const result = await build({
  entryPoints: ['src/content.js'], bundle: true, write: false, format: 'iife',
  globalName: 'entry', target: 'chrome116', charset: 'utf8', loader: {'.css': 'text', '.html': 'text'},
  define: { A5FX_ICON: JSON.stringify('data:image/png;base64,' + mark) }
});
// executeScript returns the completion value. Keep all state in the isolated world.
await writeFile(out + '/content.js', '(() => {\n' + result.outputFiles[0].text + '\nreturn entry.toggle();\n})();\n');

// Local playback runs only in the extension tab. Keep its bundle out of the Bilibili injection.
for (const name of ['local.html', 'local.css', 'lake.webp']) {
  await copyFile('src/' + name, out + '/' + name);
}
for (const name of ['logo-dark.png', 'logo-light.png']) {
  await copyFile('../public/' + name, out + '/' + name);
}
await build({
  entryPoints: ['src/local.js'], define:{'import.meta.url':'document.currentScript.src'}, outfile: out + '/local.js', bundle: true,
  format: 'iife', target: 'chrome116', charset: 'utf8',
  loader: { '.html': 'text', '.css': 'text' },
  banner: { js: '/*!\n' + await readFile('../LICENSE', 'utf8') + '\n*/' }
});
await buildSubtitles(true);
