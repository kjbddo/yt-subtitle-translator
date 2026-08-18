import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

const outdir = 'dist';
const watch = process.argv.includes('--watch');

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });

const common = {
  bundle: true,
  target: 'chrome114',
  sourcemap: watch ? 'inline' : false,
  minify: !watch,
  logLevel: 'info',
};

// 콘텐츠 스크립트와 옵션 페이지는 IIFE, service worker만 ESM(manifest에서 type: module).
await Promise.all([
  build({ ...common, entryPoints: ['src/content/index.ts'], outfile: `${outdir}/content.js`, format: 'iife' }),
  build({ ...common, entryPoints: ['src/content/main-world.ts'], outfile: `${outdir}/main-world.js`, format: 'iife' }),
  build({ ...common, entryPoints: ['src/options/index.ts'], outfile: `${outdir}/options.js`, format: 'iife' }),
  build({ ...common, entryPoints: ['src/background/index.ts'], outfile: `${outdir}/background.js`, format: 'esm' }),
]);

for (const file of ['manifest.json', 'content/overlay.css', 'options/options.html']) {
  await cp(`src/${file}`, `${outdir}/${file.split('/').pop()}`);
}

console.log(`빌드 완료: ${outdir}/`);
