import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Writes dist/sw.js with the exact list of built files, so everything is cached on first load. */
function serviceWorker(): Plugin {
  let out = 'dist';
  return {
    name: 'planner-service-worker',
    apply: 'build',
    configResolved(c) { out = c.build.outDir; },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter(f => f.isFile() && f.name !== 'sw.js')
        .map(f => relative(out, join(f.parentPath, f.name)).replaceAll('\\', '/'))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      const template = readFileSync('src/sw.template.js', 'utf8');
      hash.update(template);
      writeFileSync(join(out, 'sw.js'), template
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files)));
    },
  };
}

export default defineConfig({
  base: './', // relative paths, so the app works in any GitHub Pages subfolder
  build: { target: 'es2021', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  plugins: [serviceWorker()],
  test: { include: ['tests/unit/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
