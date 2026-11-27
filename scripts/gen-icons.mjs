// Vygeneruje ikony PWA z ilustrace spokojeného Lazyho (app/src/assets/lazy).
// Spuštění: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const BG = '#FFC94A'; // žlutá z palety aplikace
const src = readFileSync(new URL('../app/src/assets/lazy/lazy-01-spokojeny.svg', import.meta.url), 'utf8');
// Ikona je bez tmavého obrysu hlavy (na ploše působil těžce); úsměv a oči zůstávají.
const inner = src
  .replace(/^[\s\S]*?<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '')
  .replace(/(<path [^>]*fill="#B98F6A")\s+stroke="#1F1D1B" stroke-width="5"/, '$1');
if (inner.includes('stroke-width="5"')) throw new Error('Obrys hlavy se nepodařilo odstranit');

// scale = jak velkou část plochy Lazy zabere; maskable ikona musí mít obsah v kruhu 80 %
function iconSvg(scale) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <rect width="120" height="120" fill="${BG}"/>
  <g transform="translate(60 61) scale(${scale}) translate(-60 -59.5)">${inner}</g>
</svg>`;
}

const out = (name) => new URL(`../app/public/${name}`, import.meta.url);
const render = (svg, size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();

const regular = iconSvg(0.84);
const maskable = iconSvg(0.66);
for (const [name, svg, size] of [
  ['icon-192.png', regular, 192],
  ['icon-512.png', regular, 512],
  ['apple-touch-icon.png', regular, 180],
  ['icon-maskable-512.png', maskable, 512],
]) {
  writeFileSync(out(name), render(svg, size));
  console.log('ok', name);
}
writeFileSync(out('favicon.svg'), iconSvg(0.84));
console.log('ok favicon.svg');
