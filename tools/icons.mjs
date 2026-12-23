// Makes ui/icon-list.js out of the Phosphor icons. node tools/icons.mjs path/to/@phosphor-icons/core
import { readFileSync, writeFileSync } from 'node:fs';
const from = process.argv[2], { icons } = await import(from + '/dist/index.mjs');
const lines = icons.filter(i => !i.categories.includes('brands') && !i.name.endsWith('-logo')).map(i => {
  const svg = readFileSync(`${from}/assets/fill/${i.name}-fill.svg`, 'utf8'), d = [...svg.matchAll(/<path d="([^"]+)"/g)].map(m => m[1]).join('');
  const others = svg.replace(/<\/?svg[^>]*>|<path d="[^"]+"\s*\/>/g, '').trim();
  if (others) throw new Error(i.name + ' has more than paths: ' + others);
  return `${i.name}|${i.tags.filter(t => !t.startsWith('*')).join(',')}|${d}`;
});
writeFileSync(new URL('../ui/icon-list.js', import.meta.url), `// Phosphor Icons, MIT License, Copyright (c) 2023 Phosphor Icons. See LICENSES.md. Made by tools/icons.mjs.\nexport default ${JSON.stringify(lines.join('\n'))};\n`);
console.log(lines.length, 'icons');
