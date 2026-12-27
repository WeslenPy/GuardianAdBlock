// Gera dist/. Use --refresh para baixar de novo as listas empacotadas.
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { CATALOG } from '../src/shared/lists.js';

process.chdir(new URL('..', import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, ''));
const refresh = process.argv.includes('--refresh');

const { version } = JSON.parse(await readFile('node_modules/@ghostery/adblocker/package.json', 'utf8'));
const assets = CATALOG.filter((l) => l.default && !l.builtin).map((l) => [`${l.id}.txt`, l.url]);
assets.push([
  'resources.json', // scriptlets: fixados na mesma versão do motor
  `https://raw.githubusercontent.com/ghostery/adblocker/v${version}/packages/adblocker/assets/ublock-origin/resources.json`,
]);

await mkdir('.cache', { recursive: true });
await Promise.all(
  assets.map(async ([file, url]) => {
    const path = `.cache/${file}`;
    if (!refresh && (await stat(path).catch(() => null))) return;
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    await writeFile(path, await res.text());
    console.log('baixado', file);
  }),
);

await rm('dist', { recursive: true, force: true });
await mkdir('dist/assets', { recursive: true });
await Promise.all([
  ...assets.map(([file]) => cp(`.cache/${file}`, `dist/assets/${file}`)),
  ...CATALOG.filter((l) => l.builtin).map((l) => cp(`src/lists/${l.id}.txt`, `dist/assets/${l.id}.txt`)),
  // Nome diferente em src/ para o Firefox não carregar o código sem build.
  cp('src/manifest.template.json', 'dist/manifest.json'),
  cp('src/icons', 'dist/icons', { recursive: true }),
  ...['base.css', 'popup.html', 'popup.css', 'options.html', 'options.css', 'blocked.html'].map((f) =>
    cp(`src/ui/${f}`, `dist/ui/${f}`),
  ),
  build({
    entryPoints: {
      background: 'src/background/index.js',
      worker: 'src/background/worker.js',
      content: 'src/content/cosmetics.js',
      picker: 'src/content/picker.js',
      'ui/popup': 'src/ui/popup.js',
      'ui/options': 'src/ui/options.js',
      'ui/blocked': 'src/ui/blocked.js',
    },
    outdir: 'dist',
    bundle: true,
    format: 'iife',
    target: 'firefox140',
    legalComments: 'none',
    logLevel: 'warning',
  }),
]);
console.log('dist/ pronto');
