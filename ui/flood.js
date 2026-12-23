// Going into a folder: it grows until you are in it. Going out, it shrinks back to its place.
import { mix, tween } from './spring.js';
import { css } from './folder.js';

/** Deep yellow and orange are brown, and nobody wants a brown room. Those stay bright, with dark letters. */
const sunny = c => c[1] > .01 && c[0] > .6 && c[2] > 38 && c[2] < 118;
/** The color of the room behind a folder: its own, only deep enough to read on. */
export const deep = c => c && sunny(c) ? [.8, .15, c[2]] : !c || c[1] < .01 && c[0] > .9 ? [0, 0, 0] : c[1] < .01 ? [c[0] * .42, 0, 0] : [Math.min(.45, c[0] * .56), c[1] * .92, c[2]];
export const paint = c => css(c);
/** Everything in here stands in this color, with letters you can read on it. */
export function stand(el, room, name) {
  const dark = room[0] > .6 && css([.24, .06, room[2]]);
  el.style.setProperty(name, css(room)); el.style.setProperty('--fg', dark || '#fff'); el.style.setProperty('--on-fg', dark ? '#fff' : '#000'); window.PHONE?.wears(el, !!dark);
}
export const same = (a, b) => String(a) === String(b);

const f = n => n.toFixed(1), quick = k => 1 - (1 - k) ** 2.3;
/** The outline of a folder of 120 by 110, `s` times as big, with its middle at x, y. */
const outline = (x, y, s) => { const X = n => f(x + (n - 60) * s), Y = n => f(y + (n - 54) * s); return `path("M${X(6)} ${Y(21)}Q${X(6)} ${Y(11)} ${X(16)} ${Y(11)}H${X(40)}Q${X(44.5)} ${Y(11)} ${X(47.5)} ${Y(14.2)}L${X(51.5)} ${Y(18.3)}Q${X(54)} ${Y(21)} ${X(58)} ${Y(21)}H${X(104)}Q${X(114)} ${Y(21)} ${X(114)} ${Y(31)}V${Y(86)}Q${X(114)} ${Y(97)} ${X(103)} ${Y(97)}H${X(17)}Q${X(6)} ${Y(97)} ${X(6)} ${Y(86)}Z")`; };

/** A white drawer is dark inside: its front tips over and falls out of the way, and the dark comes up out of it. */
export function topple(floor, top, from, color) {
  const el = document.createElement('div'), far = innerHeight - from.y + 60;
  el.className = 'flood'; el.style.cssText = `top:${top + from.y}px;height:${innerHeight}px;border-radius:26px 26px 0 0;transform-origin:0 0;background:${css(color)}`; floor.append(el);
  return tween(520, k => { el.style.transform = `translateY(${f(far * k)}px) rotate(${(5 * Math.sin(Math.min(1, k * 1.5) * Math.PI / 2)).toFixed(2)}deg)`; }, { ease: k => k ** 1.9 }).then(() => el.remove());
}

/** `from` is a rectangle on the screen: of a folder, or of a whole drawer front when it is `wide`. */
export function flood(floor, top, { from, wide = false, small, big, out = false, ms = 600, tint }) {
  const el = document.createElement('div'), W = innerWidth, H = innerHeight;
  el.className = 'flood'; el.style.top = top + 'px'; el.style.height = H + 'px'; floor.append(el);
  const most = 1.5 * Math.max(W / 90, H / 60), least = from.width / 128;
  const shape = k => {
    if (wide) { const r = 26 * (1 - k); return `inset(${f(from.y * (1 - k))}px 0 ${f(Math.max(0, H - from.y - from.height) * Math.max(0, 1 - 2.4 * k))}px 0 round ${f(r)}px ${f(r)}px 0 0)`; }
    return outline(mix(from.x + from.width / 2, W / 2, k), mix(from.y + from.height * .56, H / 2, k), least * (most / least) ** k);
  };
  return tween(ms, k => {
    const at = out ? 1 - k : k, near = Math.min(1, at * 1.35);
    el.style.clipPath = shape(at);
    const color = css([0, 1, 2].map(i => i === 2 ? (big[1] < .01 ? small[2] : big[2]) : mix(small[i], big[i], near)));
    el.style.background = color; tint?.(color);
  }, { ease: quick }).then(() => el);
}
