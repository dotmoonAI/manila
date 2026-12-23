// Draws the moving pictures of the README, with the app's own folders, icons and colors.
//   node tools/readme.mjs
import { readFileSync, writeFileSync } from 'node:fs';
globalThis.matchMedia = () => ({ matches: false });
const { back, color, flap, front, ink } = await import('../ui/folder.js'), { inside } = await import('../ui/icons.js');

const at = p => new URL('../' + p, import.meta.url), font = readFileSync(at('ui/hanken-latin.woff2')).toString('base64');
const picture = name => `data:image/webp;base64,${readFileSync(at(`site/pictures/${name}.webp`)).toString('base64')}`;
const BACK = 'M6 21Q6 11 16 11H40Q44.500 11 47.500 14.200L51.500 18.300Q54 21 58 21H104Q114 21 114 31V86Q114 97 103 97H17Q6 97 6 86Z';
const M = 'M14 31A11 11 0 0 1 25 20L28.48 20A6.5 6.5 0 0 1 34.3 23.59L46.24 47.49A4.2 4.2 0 0 0 53.76 47.49L62.7 29.59A6.5 6.5 0 0 1 68.52 26L75 26A11 11 0 0 1 86 37L86 69A11 11 0 0 1 75 80L25 80A11 11 0 0 1 14 69Z';
const r = n => +n.toFixed(2);
/** oklch, as the old-fashioned kind of color that every picture viewer knows. */
function hex(text) {
  const [l, c, h] = text.match(/[\d.]+/g).map(Number), a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180);
  const [x, y, z] = [l + .3963377774 * a + .2158037573 * b, l - .1055613458 * a - .0638541728 * b, l - .0894841775 * a - 1.291485548 * b].map(v => v ** 3);
  return '#' + [4.0767416621 * x - 3.3077115913 * y + .2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - .3413193965 * z, -.0041960863 * x - .7034186147 * y + 1.707614701 * z].map(v => Math.round(255 * Math.min(1, Math.max(0, v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055))).toString(16).padStart(2, '0')).join('');
}
const hue = h => color(((h % 360) + 360) % 360, 1), F = c => hex(front(c)), B = c => hex(back(c)), I = c => hex(ink(c));
const badge = (icon, c, y = 64) => `<g fill="${I(c)}" transform="translate(60 ${y}) scale(.195) translate(-128 -128)">${inside(icon)}</g>`;
const save = (name, w, h, label, css, body) => { const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}"><style>@font-face{font-family:H;font-weight:100 900;src:url(data:font/woff2;base64,${font})}text{font-family:H,sans-serif;font-weight:600;letter-spacing:-.035em}*{transform-box:view-box}${css}@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style>${body}</svg>`; writeFileSync(at(`.github/images/${name}.svg`), s); console.log(name, Math.round(s.length / 1024) + ' KB'); };

// ---- every folder looks the same, until they don't
{
  const W = 1280, H = 560, T = 9, icons = ['airplane-tilt', 'music-notes', 'cat', 'camera', 'heart', 'game-controller', 'umbrella', 'coffee', 'rocket', 'palette', 'star', 'book-open', 'bicycle', 'leaf', 'crown', 'gift', 'house', 'moon', 'guitar', 'pizza', 'car', 'lightning', 'ghost', 'sun'];
  let body = `<defs><path id="b" d="${BACK}"/><rect id="p" x="14" y="26" width="92" height="66" rx="5" fill="#fff"/><path id="f" d="${flap(0)}"/><clipPath id="c"><rect width="${W}" height="${H}" rx="44"/></clipPath></defs><g clip-path="url(#c)"><rect width="${W}" height="${H}"/>`, n = 0;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++, n++) {
    const x = W / 2 + (i - 4) * 146, y = H / 2 + (j - 1.5) * 136, c = hue(i * 30 + j * 46 + 200), wait = r(Math.hypot(i - 4, (j - 1.5) * .95) * .11), icon = icons[(n * 7 + 3) % icons.length];
    body += `<g transform="translate(${r(x - 60)} ${r(y - 54)})"><g class="a" style="animation-delay:${wait}s"><use href="#b" fill="#bcbcbc"/><use href="#p"/><use href="#f" fill="#e8e8e8"/><g class="k" style="animation-delay:${wait}s"><use href="#b" fill="${B(c)}"/><use href="#p"/><use href="#f" fill="${F(c)}"/>${badge(icon, c)}</g></g></g>`;
  }
  const c = hue(262);
  body += `<g class="n"><path class="m" d="${M}" transform="translate(190 148) scale(3.05)" fill="${F(c)}"/><text x="512" y="352" font-size="196" fill="#fff" class="t">Manilla</text></g></g>`;
  save('manilla', W, H, 'Manilla. A wall of grey folders turns into color, and every folder gets its own icon.', `
.a{transform-origin:60px 54px;animation:a ${T}s infinite backwards}.k{animation:k ${T}s infinite backwards}
@keyframes a{0%,9%{transform:none}11%{transform:scale(1.2) rotate(-7deg)}13.500%{transform:scale(.94) rotate(4deg)}16%{transform:scale(1.03) rotate(-1deg)}18%,44%{transform:none;animation-timing-function:cubic-bezier(.6,-.4,.9,.5)}50%,91%{transform:scale(0) rotate(25deg);animation-timing-function:cubic-bezier(.2,1.5,.4,1)}96%,100%{transform:none}}
@keyframes k{0%,9.500%{opacity:0}10.500%,90%{opacity:1}91%,100%{opacity:0}}
.n{animation:n ${T}s infinite}.m{animation:m ${T}s infinite}.t{animation:t ${T}s infinite}
@keyframes n{0%,49%{transform:translate(0,0) scale(0);transform-origin:640px 280px;animation-timing-function:cubic-bezier(.2,1.6,.4,1)}56%,87%{transform:none;transform-origin:640px 280px;animation-timing-function:cubic-bezier(.6,-.4,.9,.5)}91%,100%{transform:scale(0);transform-origin:640px 280px}}
@keyframes m{${[0, 1, 2, 3, 4, 5, 6].map(i => `${50 + i * 7}%{fill:${F(hue(262 + i * 60))}}`).join('')}}
@media(prefers-reduced-motion:reduce){.a{display:none}}`, body);
}

// ---- type what it's for
{
  const W = 1280, H = 560, each = 3, all = [['beach', 'umbrella', 200], ['music', 'music-notes', 350], ['cat', 'cat', 75]], T = each * all.length, pc = s => r(s / T * 100) + '%';
  let css = `text{text-anchor:middle}`, body = `<defs><clipPath id="c"><rect width="${W}" height="${H}" rx="44"/></clipPath></defs><g clip-path="url(#c)">`;
  all.forEach(([, , h], n) => { const c = hue(h), deep = hex(`oklch(${.42} ${.075} ${((h % 360) + 360) % 360})`); body += `<rect class="w w${n}" width="${W}" height="${H}" fill="${deep}"/>`; });
  body += `<g transform="translate(466 40) scale(2.9)"><g class="j">`;
  all.forEach(([word, icon, h], n) => {
    const c = hue(h), a = n * each, full = a + .3 + word.length * .11;
    body += `<g class="w w${n}"><path d="${BACK}" fill="${B(c)}"/><rect x="14" y="26" width="92" height="66" rx="5" fill="#fff"/><path d="${flap(0)}" fill="${F(c)}"/><g class="i${n}">${badge(icon, c)}</g></g>`;
    css += `.w${n}{animation:w${n} ${T}s infinite step-end}@keyframes w${n}{0%{visibility:${n ? 'hidden' : 'visible'}}${n ? `${pc(a)}{visibility:visible}` : ''}${pc(a + each)}{visibility:${n === all.length - 1 ? 'visible' : 'hidden'}}}`;
    css += `.i${n}{transform-origin:60px 64px;animation:i${n} ${T}s infinite}@keyframes i${n}{0%,${pc(full)}{transform:scale(0)}${pc(full + .16)}{transform:scale(1.3)}${pc(full + .3)}{transform:scale(.92)}${pc(full + .42)},100%{transform:none}}`;
  });
  body += `</g></g>`;
  all.forEach(([word], n) => [...word].forEach((_, i) => {
    const a = n * each + .3 + i * .11, z = i === word.length - 1 ? (n + 1) * each - .12 : a + .11, id = `l${n}${i}`;
    body += `<text class="${id}" x="640" y="478" font-size="84" fill="#fff">${word.slice(0, i + 1)}</text>`;
    css += `.${id}{animation:${id} ${T}s infinite step-end${n || i < word.length - 1 ? ';visibility:hidden' : ''}}@keyframes ${id}{0%{visibility:hidden}${pc(a)}{visibility:visible}${pc(z)},100%{visibility:hidden}}`;
  }));
  css += `.j{transform-origin:60px 97px;animation:j ${each}s infinite}@keyframes j{0%{transform:scale(.9,1.08)}5%{transform:scale(1.05,.94)}10%{transform:none}28%{transform:none}33%{transform:scale(1.06,.95)}40%,100%{transform:none}}@media(prefers-reduced-motion:reduce){.w1,.w2{visibility:hidden}}`;
  save('face', W, H, 'Type beach and the folder wears an umbrella. Type music and it wears notes. Type cat and it wears a cat.', css, body + '</g>');
}

// ---- or let your AI tidy up
{
  const W = 1280, H = 560, T = 9, pc = s => r(s / T * 100) + '%', homes = [[350, 'camera', 230], [640, 'music-notes', 350], [930, 'receipt', 143]], Y = 330, S = 1.65;
  const disc = '<circle r="50" fill="#161616"/><circle r="37" fill="none" stroke="#333" stroke-width="2"/><circle r="27" fill="none" stroke="#333" stroke-width="2"/><circle r="15" fill="#fff"/><circle r="4" fill="#161616"/>';
  const paper = t => `<rect x="-39" y="-50" width="78" height="100" rx="9" fill="#fff"/><text x="-29" y="38" font-size="25" fill="#111">${t}</text>`, photo = p => `<g clip-path="url(#o)"><image href="${picture(p)}" x="-62" y="-43" width="124" height="86" preserveAspectRatio="xMidYMid slice"/></g>`;
  const files = [[0, photo('raspberries')], [2, paper('xlsx')], [1, disc], [0, photo('coffee')], [2, paper('pdf')], [1, disc], [2, paper('docx')]], c0 = hue(70);
  let css = '', body = `<defs><clipPath id="c"><rect width="${W}" height="${H}" rx="44"/></clipPath><clipPath id="o"><rect x="-62" y="-43" width="124" height="86" rx="9"/></clipPath></defs><g clip-path="url(#c)"><rect width="${W}" height="${H}" fill="${F(c0)}"/>`;
  const starts = [.5, 2.5, 4.5], seen = [0, 0, 0];
  const place = (g, inner) => `<g transform="translate(${homes[g][0] - 60 * S} ${Y}) scale(${S})"><g class="h${g}">${inner}</g></g>`;
  homes.forEach(([, , h], g) => { const c = hue(h); body += place(g, `<path d="${BACK}" fill="${B(c)}"/><rect x="14" y="24" width="92" height="66" rx="5" fill="#fff"/>`); css += `.h${g}{transform-origin:60px 97px;animation:h${g} ${T}s infinite}@keyframes h${g}{0%,${pc(starts[g] - .25)}{transform:scale(0)}${pc(starts[g])}{transform:scale(1.12)}${pc(starts[g] + .15)}{transform:scale(.96)}${pc(starts[g] + .28)},${pc(8.4)}{transform:none}${pc(8.7)},100%{transform:scale(0)}}`; });
  files.forEach(([g, inner], n) => {
    const x = 130 + n * 170, y = n % 2 ? 190 : 120, tilt = r(Math.sin(n * 7.3) * 10), go = starts[g] + .45 + seen[g]++ * .42, X = homes[g][0]; let keys = '';
    for (let k = 0; k <= 10; k++) { const q = k / 10, over = Math.min(1, q / .62), e = over * over * (3 - 2 * over), down = Math.max(0, (q - .62) / .38) ** 2, px = x + (X - x) * e, py = (y + (Y - 40 - y) * e - Math.sin(Math.PI * over) * 34) + (Y + 120 - (Y - 40)) * down; keys += `${pc(go + q * .8)}{transform:translate(${r(px)}px,${r(py)}px) rotate(${r(tilt * (1 - e))}deg) scale(${r(1 + (.92 - 1) * e)});opacity:1}`; }
    css += `.f${n}{animation:f${n} ${T}s infinite linear}@keyframes f${n}{0%{transform:translate(${x}px,${y - 24}px) rotate(${tilt}deg) scale(.6);opacity:0}${pc(.3)}{transform:translate(${x}px,${y}px) rotate(${tilt}deg);opacity:1}${keys}${pc(go + .81)},100%{transform:translate(${X}px,${Y + 80}px);opacity:0}}`;
    body += `<g class="f${n}" transform="translate(${x} ${y}) rotate(${tilt})">${inner}</g>`;
  });
  homes.forEach(([, icon, h], g) => { const c = hue(h); body += place(g, `<path d="${flap(0)}" fill="${F(c)}"/>${badge(icon, c)}`); });
  save('tidy', W, H, 'Photos, music and papers fly into three folders, each with its own color and icon.', css, body + '</g>');
}
