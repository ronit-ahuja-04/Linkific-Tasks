// Bundle size report and budget: npm run build && npm run bundle
//
// Lists every JavaScript and CSS file in dist/assets with its gzip size, works out what the first page load downloads
// (the entry script, its modulepreloads and the stylesheet, as named in dist/index.html), and fails when that, or any
// single lazy chunk, goes over budget. Fonts and images aren't counted: they load only when a page uses them.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = { firstLoadJs: 150, firstLoadCss: 15, lazyChunk: 60 };

const dist = new URL('../dist/', import.meta.url);
const assets = path.join(dist.pathname, 'assets');
const html = readFileSync(new URL('index.html', dist), 'utf8');
const firstLoad = new Set(
  [...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.(?:js|css))"/g)].map((m) => m[1]),
);

const kb = (bytes) => Math.round((bytes / 1024) * 10) / 10;
const rows = readdirSync(assets)
  .filter((f) => /\.(js|css)$/.test(f))
  .map((file) => {
    const body = readFileSync(path.join(assets, file));
    return {
      file,
      kind: file.endsWith('.css') ? 'css' : 'js',
      first: firstLoad.has(file),
      raw: kb(body.length),
      gzip: kb(gzipSync(body, { level: 9 }).length),
    };
  })
  .sort((a, b) => Number(b.first) - Number(a.first) || b.gzip - a.gzip);

console.table(
  rows.map((r) => ({
    file: r.file,
    loads: r.first ? 'first load' : 'on demand',
    'raw kB': r.raw,
    'gzip kB': r.gzip,
  })),
);

const sum = (list) => Math.round(list.reduce((t, r) => t + r.gzip, 0) * 10) / 10;
const firstJs = sum(rows.filter((r) => r.first && r.kind === 'js'));
const firstCss = sum(rows.filter((r) => r.first && r.kind === 'css'));
const biggestLazy = rows.filter((r) => !r.first).sort((a, b) => b.gzip - a.gzip)[0];
const all = sum(rows);

const checks = [
  ['First-load JavaScript (gzip)', firstJs, BUDGET_KB.firstLoadJs],
  ['First-load CSS (gzip)', firstCss, BUDGET_KB.firstLoadCss],
  [
    `Largest on-demand chunk (${biggestLazy?.file ?? 'none'})`,
    biggestLazy?.gzip ?? 0,
    BUDGET_KB.lazyChunk,
  ],
];
console.log(`\nEverything, if every page were opened: ${all} kB gzip`);
let failed = false;
for (const [label, value, budget] of checks) {
  const ok = value <= budget;
  failed ||= !ok;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${value} kB (budget ${budget} kB)`);
}
process.exit(failed ? 1 : 0);
