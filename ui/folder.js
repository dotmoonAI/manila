// A folder: a back, some paper, a front that leans forward when it opens, and whatever you put on it.
import { clamp, mix } from './spring.js';
import { inside, known } from './icons.js';

/** The colors you can choose: bars of three tones each, and the first ones without any color. */
export const HUES = [null, ...Array.from({ length: 23 }, (_, i) => (18 + i * 360 / 23) % 360)];
export const TONES = [[.86, .085], [.73, .165], [.55, .16]], GREYS = [[.93, 0], [.62, 0], [.33, 0]];
export const tone = (hue, n) => hue == null ? GREYS[n] : TONES[n];
export const color = (hue, n) => { const [l, c] = tone(hue, n); return [l, c, Math.round(hue ?? 0)]; };
export const PLAIN = [.93, 0, 0];
/** Lightness, strength and hue as a color a screen can show. Some of ours are stronger than that, and an Android phone draws those as something else. */
export const css = ([l, c, h]) => {
  const a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180), L = (l + .3963377774 * a + .2158037573 * b) ** 3, M = (l - .1055613458 * a - .0638541728 * b) ** 3, S = (l - .0894841775 * a - 1.291485548 * b) ** 3;
  return `rgb(${[4.0767416621 * L - 3.3077115913 * M + .2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - .3413193965 * S, -.0041960863 * L - .7034186147 * M + 1.707614701 * S].map(n => ((n = clamp(n)) > .0031308 ? 1.055 * n ** (1 / 2.4) - .055 : 12.92 * n) * 255).map(n => n.toFixed(1)).join(' ')})`;
};
export const front = c => css(c), back = ([l, c, h]) => css([l * .8, c * .92, h]);
/** The icon is pressed into the front: the same color, only deeper. On dark folders it is lighter. */
export const ink = ([l, c, h], strong) => css(l > .5 ? [l * (strong ? .36 : .5), Math.min(.12, c * .75), h] : [l + .36, c * .8, h]);

const f = n => n.toFixed(2);
/** The front, from closed (0) to wide open (1). Its top comes towards you, so it gets wider and lower. */
export function flap(open) {
  const o = clamp(open, -.25, 1.25), top = 31 + 23 * o, out = 5.5 * o, r = 9, left = 6 - out, right = 114 + out;
  return `M${f(left + r)} ${f(top)}H${f(right - r)}Q${f(right)} ${f(top)} ${f(right - .6 * o)} ${f(top + r)}L114 88Q113.300 97 105 97H15Q6.700 97 6 88L${f(left + .6 * o)} ${f(top + r)}Q${f(left)} ${f(top)} ${f(left + r)} ${f(top)}Z`;
}
const BACK = 'M6 21Q6 11 16 11H40Q44.500 11 47.500 14.200L51.500 18.300Q54 21 58 21H104Q114 21 114 31V86Q114 97 103 97H17Q6 97 6 86Z';
const svg = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
const make = (tag, at, inner) => { const el = svg(tag); for (const k in at) el.setAttribute(k, at[k]); if (inner) el.innerHTML = inner; return el; };
let ids = 0;

/** The pictures that can really be drawn, once they can be. Before that there is only paper, so nothing blinks. */
export const ready = async all => (await Promise.all(all.map(async src => { const img = new Image(); img.src = src; try { await img.decode(); return src; } catch { return null; } }))).filter(Boolean);

export class Folder {
  /** `look` is { icon, color }. `full` says whether there is paper in it, `shows` are pictures to print on the paper. */
  constructor(look = {}, { full = true, shows = [] } = {}) {
    this.el = make('svg', { viewBox: '-4 -14 128 118', class: 'folder', 'aria-hidden': 'true' });
    this.behind = make('path', { d: BACK });
    this.papers = [0, 1, 2].map(() => make('g', {}));
    this.face = make('path', {});
    this.badge = make('g', {});
    this.el.append(this.behind, ...this.papers, this.face, this.badge);
    this.open = 0; this.pop = 1;
    this.print(full, []); if (shows.length) this.fill(full, shows);
    this.wear(look);
    this.draw();
  }
  fill(full, shows = []) {
    this.full = full; const mine = this.shows = shows;
    if (shows.length) { this.papers.forEach(g => { g.style.display = full ? '' : 'none'; }); ready(shows).then(all => { if (this.shows === mine) this.print(full, all); }); } else this.print(full, shows);
  }
  print(full, shows) {
    this.papers.forEach((g, i) => {
      const show = shows[2 - i];
      g.innerHTML = show ? `<clipPath id="p${++ids}"><rect x="14" y="17" width="92" height="66" rx="5"/></clipPath><g clip-path="url(#p${ids})"><rect x="14" y="17" width="92" height="66" fill="#ddd"/><image href="${show.replace(/"/g, '&quot;')}" x="14" y="17" width="92" height="66" preserveAspectRatio="xMidYMid slice"/></g>` : `<rect x="14" y="17" width="92" height="66" rx="5" fill="${['#c4c4c4', '#e2e2e2', '#fff'][i]}"/>`;
      g.style.display = full ? '' : 'none';
    });
  }
  wear({ icon, color } = {}) {
    const c = color ?? PLAIN;
    this.look = { icon, color };
    this.behind.style.fill = back(c); this.face.style.fill = front(c); this.badge.style.fill = ink(c);
    if (this.icon !== icon) { this.icon = icon; this.badge.innerHTML = inside(icon); this.emoji = icon && !known(icon); }
  }
  draw(open = this.open, pop = this.pop) {
    this.open = open; this.pop = pop;
    const o = clamp(open, -.25, 1.25);
    this.face.setAttribute('d', flap(o));
    // At rest only the edge of the paper is seen.
    this.papers.forEach((g, i) => g.setAttribute('transform', `translate(${f((i - 1) * 3.5 * o)} ${f(mix(9 - i * 0, -3 - (2 - i) * 7.5, o) + (2 - i) * -.1)}) rotate(${f((i - 1) * 5.5 * o)} 60 80)`));
    const size = .195 * Math.max(0, pop), high = 1 - .3 * o, top = 31 + 23 * o, middle = mix(top, 97, .5);
    this.badge.setAttribute('transform', `translate(60 ${f(middle)}) scale(${f(size * (1 + .02 * o) * 100) / 100} ${f(size * high * 100) / 100}) translate(-128 -128)`);
  }
}
