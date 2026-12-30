import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { basename } from 'node:path';

// The offline demo is self-contained. Copy only its own assets.
const files = [
  'demo/index.html', 'demo/demo.css', 'demo/demo.js',
  'public/icon.png', 'public/logo-dark.png', 'public/logo-light.png',
  'public/poster.jpg', 'public/sample.mp4', 'dist/a5fx-player.js','dist/a5fx-subtitles.js','dist/a5fx-player.full.js','dist/THIRD-PARTY.txt', 'LICENSE',
];
const names = new Set(files.map(file => basename(file)));
await mkdir('standalone', { recursive: true });
for (const entry of await readdir('standalone', { withFileTypes: true })) {
  if (entry.name === '.DS_Store' && entry.isFile()) continue;
  if (!entry.isFile() || !names.has(entry.name)) {
    throw new Error(`Unexpected file in standalone/: ${entry.name}. Move it out and rebuild.`);
  }
}
for (const file of files) await copyFile(file, 'standalone/' + basename(file));
