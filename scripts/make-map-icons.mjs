// Draws the Route Pack map markers: a coloured disc with a white Doodle icon.
// Run from the repo root when icons or colours change:
//   npm i --no-save @resvg/resvg-js@2.6.2 && node scripts/make-map-icons.mjs
// Writes assets/map/<kind>.png at 96x96 (shown at 32px, so sharp on 3x screens).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');

const src = readFileSync('src/lib/icons.ts', 'utf8');
const icon = (name) => {
  const m = src.match(new RegExp(`"${name}": "(.*?)",?\\n`));
  if (!m) throw new Error(`No icon ${name}`);
  return JSON.parse(`"${m[1]}"`);
};

// Two more in the same hand-drawn style, which the Doodle set doesn't have.
const extra = {
  alert:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M 24 8.5 C 30 18.6, 35.6 28.7, 40.8 38.6 C 29.6 39.4, 18.4 39.3, 7.3 38.7 C 12.6 28.4, 18.2 18.4, 24 8.5 Z"/><path d="M 24.2 18.8 C 23.9 22.9, 24 26.6, 24.1 29.4"/><path d="M 24 33.9 L 24.1 34.2"/></svg>',
  droplet:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M 24 7.5 C 29.4 15.1, 36.2 22.4, 36.1 29.6 C 36 36.6, 30.6 41.1, 24.1 41 C 17.4 40.9, 11.9 36.4, 12 29.4 C 12.1 22.4, 18.6 15.2, 24 7.5 Z"/><path d="M 18.3 30.1 C 18.6 33.2, 20.6 35.2, 23.4 35.6"/></svg>',
};

// Keep in step with KIND in src/lib/routePack.ts.
const MARKERS = {
  teahouse: { color: '#2F7A3B', svg: icon('home') },
  checkpoint: { color: '#2B63AD', svg: icon('shield-check') },
  hazard: { color: '#B5352A', svg: extra.alert },
  water: { color: '#3B8FC4', svg: extra.droplet },
  health: { color: '#D9481F', svg: icon('plus') },
  viewpoint: { color: '#8A6100', svg: icon('stars') },
};

for (const [kind, { color, svg }] of Object.entries(MARKERS)) {
  const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').replaceAll('currentColor', '#FFFFFF');
  const marker = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
    <circle cx="48" cy="48" r="42" fill="#FFFFFF"/>
    <circle cx="48" cy="48" r="36" fill="${color}"/>
    <g transform="translate(22 22) scale(1.0833)" stroke="#FFFFFF" fill="none" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">${inner}</g>
  </svg>`;
  const png = new Resvg(marker, { fitTo: { mode: 'width', value: 96 } }).render().asPng();
  writeFileSync(`assets/map/${kind}.png`, png);
  console.log('wrote', kind, png.length);
}
