// Bundles src/ into one self-contained HTML file: no external scripts, styles or assets, so it works opened
// straight from disk (file://) and from GitHub Pages alike.
//   node build.mjs          write dist/index.html and the root index.html
//   node build.mjs --check  fail if the committed files are not what the sources build to
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const check = process.argv.includes('--check');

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
const css = readFileSync('src/ui/styles.css', 'utf8').replace(/\r\n/g, '\n').trimEnd();
const template = readFileSync('src/index.html', 'utf8').replace(/\r\n/g, '\n');
if (!template.includes('/*@STYLES*/') || !template.includes('/*@BUNDLE*/')) throw new Error('src/index.html is missing a placeholder');
const html = template.replace('/*@STYLES*/', () => css).replace('/*@BUNDLE*/', () => js);

const outputs = ['dist/index.html', 'index.html'];
if (check) {
  let stale = false;
  for (const f of outputs) {
    const cur = existsSync(f) ? readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : '';
    if (cur !== html) { console.error(f + ' is out of date: run npm run build'); stale = true; }
  }
  if (stale) process.exit(1);
  console.log('build check: committed HTML matches the sources');
} else {
  mkdirSync('dist', { recursive: true });
  for (const f of outputs) writeFileSync(f, html);
  console.log(`built ${outputs.join(' and ')} (${(html.length / 1024).toFixed(1)} KB)`);
}
