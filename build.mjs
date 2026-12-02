// Bundles src/ into one self-contained HTML file: no external scripts or styles, so it works opened straight
// from disk (file://) and from GitHub Pages alike. Beside it go the PWA files (web app manifest, a versioned
// service worker and icons), used only when the page is served over http(s), for install and offline play.
//   node build.mjs          write dist/ and the root copies
//   node build.mjs --check  fail if the committed files are not what the sources build to
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const check = process.argv.includes('--check');
const lf = s => s.replace(/\r\n/g, '\n');

const result = await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: ['es2018'],
  legalComments: 'none',
  charset: 'utf8',
  write: false,
  logLevel: 'warning'
});
// a literal "</script" inside the bundle would end the inline script early
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').trimEnd();
const css = lf(readFileSync('src/ui/styles.css', 'utf8')).trimEnd();
const template = lf(readFileSync('src/index.html', 'utf8'));
if (!template.includes('/*@STYLES*/') || !template.includes('/*@BUNDLE*/')) throw new Error('src/index.html is missing a placeholder');
const html = template.replace('/*@STYLES*/', () => css).replace('/*@BUNDLE*/', () => js);

// PWA: the service worker's cache name follows the page's content, so each build replaces the old cache
const version = createHash('sha256').update(html).digest('hex').slice(0, 12);
const manifest = JSON.stringify({
  name: 'Fizz Frontier', short_name: 'Fizz Frontier', description: 'A bubble-arena twin-stick shooter.',
  start_url: './', scope: './', display: 'fullscreen', orientation: 'landscape',
  background_color: '#06141f', theme_color: '#06141f',
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ]
}, null, 2) + '\n';
const sw = lf(readFileSync('src/sw.js', 'utf8')).replace("'__VERSION__'", "'" + version + "'");
const icons = readdirSync('src/assets/icons').filter(f => f.endsWith('.png'));

const roots = ['dist/', ''];
const files = {};
for (const root of roots) {
  files[root + 'index.html'] = html;
  files[root + 'manifest.webmanifest'] = manifest;
  files[root + 'sw.js'] = sw;
}

if (check) {
  let stale = false;
  for (const f in files) {
    const cur = existsSync(f) ? lf(readFileSync(f, 'utf8')) : '';
    if (cur !== files[f]) { console.error(f + ' is out of date: run npm run build'); stale = true; }
  }
  for (const root of roots) {
    for (const i of icons) {
      const f = root + 'icons/' + i;
      if (!existsSync(f) || !readFileSync(f).equals(readFileSync('src/assets/icons/' + i))) { console.error(f + ' is out of date: run npm run build'); stale = true; }
    }
  }
  if (stale) process.exit(1);
  console.log('build check: committed page, manifest, service worker and icons match the sources');
} else {
  for (const root of roots) {
    mkdirSync(root + 'icons', { recursive: true });
    for (const i of icons) writeFileSync(root + 'icons/' + i, readFileSync('src/assets/icons/' + i));
  }
  for (const f in files) writeFileSync(f, files[f]);
  console.log(`built index.html, manifest, sw.js (v ${version}) and ${icons.length} icons into dist/ and the root (${(html.length / 1024).toFixed(1)} KB page)`);
}
