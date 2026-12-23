// Puts what the site needs from the app next to it: the folders, the springs, the letters and the icons.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import list from '../ui/icon-list.js';

const at = new URL('../', import.meta.url), ui = name => new URL('ui/' + name, at), site = name => new URL('site/' + name, at);
for (const name of ['folder.js', 'spring.js', 'flood.js', 'port.js', 'icon-list.js', 'hanken-latin.woff2', 'hanken-latin-ext.woff2']) copyFileSync(ui(name), site(name));
copyFileSync(ui('icons.js'), site('find.js'));
// The page starts with a handful of icons. The other thousands come when you get to the place where you can type.
const FEW = 'airplane-tilt music-notes camera heart book-open coffee paw-print code game-controller car star sun film-slate cooking-pot graduation-cap paint-brush bicycle house-line gift tree umbrella pizza rocket headphones flower-lotus soccer-ball t-shirt moon-stars cake fish map-trifold barbell pencil cat money buildings guitar bug ghost snowflake lightning leaf crown palette baby image receipt'.split(' ');
const paths = Object.fromEntries(list.split('\n').map(line => line.split('|')).filter(([name]) => FEW.includes(name)).map(([name, , d]) => [name, d]));
writeFileSync(site('icons.js'), `// Made by tools/site.mjs. Phosphor Icons, MIT License, Copyright (c) 2023 Phosphor Icons.
const paths = ${JSON.stringify(paths)};
let all;
export const ICONS = Object.keys(paths), learn = more => { all = more; };
export const known = icon => icon in paths || !!all?.known(icon);
export const inside = icon => icon in paths ? \`<path d="\${paths[icon]}"/>\` : all?.inside(icon) ?? '';
`);
console.log(`${Object.keys(paths).length} of ${FEW.length} icons`);
