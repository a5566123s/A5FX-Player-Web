import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const license = readFileSync(new URL('./LICENSE', import.meta.url), 'utf8').trimEnd();

export default defineConfig({
  publicDir: false,
  plugins: [{
    name: 'include-license',
    // Add the notice after minification so both standalone scripts keep it.
    generateBundle(_, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') output.code = `/*!\n${license}\n*/\n${output.code}`;
      }
    },
  }],
  build: {
    target: 'es2022',
    lib: {
      entry: 'src/index.ts',
      name: 'A5FX',
      formats: ['es', 'iife'],
      fileName: format => format === 'es' ? 'a5fx-player.mjs' : 'a5fx-player.js',
    },
  },
});
