// The logo: a folder that is an M. New versions fall into it, and come out of it.
import { clamp, each, mix, pause, soft, tween } from './spring.js';
import { color, Folder, front, HUES } from './folder.js';
import { deep, stand } from './flood.js';

const M = 'M14 31A11 11 0 0 1 25 20L28.48 20A6.5 6.5 0 0 1 34.3 23.59L46.24 47.49A4.2 4.2 0 0 0 53.76 47.49L62.7 29.59A6.5 6.5 0 0 1 68.52 26L75 26A11 11 0 0 1 86 37L86 69A11 11 0 0 1 75 80L25 80A11 11 0 0 1 14 69Z';
export const mark = `<svg viewBox="12 18 76 64" aria-hidden="true"><path d="${M}"/></svg>`;
/** As many folders as there are colors, one of each. The last one is the color the new version comes out of. */
const ALL = HUES.length - 1, hue = k => color((HUES[1] + 360 * (ALL - 1) / ALL * clamp(k)) % 360, 1), LAST = hue(1);
const SHORTEST = 2600, FALL = 620;

export function stage() {
  const el = document.createElement('div'); el.id = 'fresh';
  el.innerHTML = `<div class="rain"></div><svg class="big" viewBox="0 0 100 100"><path d="${M}"/></svg><p></p>`;
  document.body.append(el);
  const big = el.querySelector('.big'), path = big.firstChild, says = el.querySelector('p');
  return {
    el, rain: el.firstChild, says, path,
    tint(c) { path.style.fill = front(c); stand(el, deep(c), '--behind'); },
    /** The middle of the solid part of the M, how many pixels one of its units is, and how much it is squashed. */
    put(x, y, s, squash = 0) { big.style.transform = `translate(${x - 50 * s * (1 + squash)}px, ${y - 66 * s * (1 - squash) - 14 * s * squash}px) scale(${s * (1 + squash) / 10}, ${s * (1 - squash) / 10})`; },
    size: () => Math.min(innerWidth * .0044, innerHeight * .0056),
    /** So big that you only see its color. */
    whole: () => Math.max(innerWidth / 60, innerHeight / 23),
  };
}
export const spotOf = button => { const r = button.querySelector('svg').getBoundingClientRect(), s = r.width / 76; return [r.left + 38 * s, r.top + 48 * s, s]; };

/** `bring(tell)` gets the new version and tells how far it is. Ends with the window full of color, or gives back what went wrong. */
export async function swallow(button, words, bring) {
  const at = stage(), from = spotOf(button);
  let far = 0, done = false, trouble, squash = 0, speed = 0, eaten = 0, shown = 0, begun;
  at.says.textContent = words;
  const coming = bring(k => { far = Math.max(far, k); }).then(() => { far = 1; done = true; }, why => { trouble = String(why); });
  at.tint(hue(0)); button.style.visibility = 'hidden';
  await tween(620, k => { at.el.style.setProperty('--on', clamp(k * 1.4)); at.put(mix(from[0], innerWidth / 2, k), mix(from[1], innerHeight * .56, k), mix(from[2], at.size(), k)); });
  at.el.classList.add('says');
  // One folder after the other. It never hurries more than you can follow, and waits when the internet is slow.
  const falling = [];
  await new Promise(end => each((now, step) => {
    begun ??= now;
    const may = Math.min(far, (now - begun) / SHORTEST), s = at.size(), x = innerWidth / 2, y = innerHeight * .56, mouth = y - 38 * s;
    while (!trouble && falling.length < ALL && may * ALL >= falling.length + (falling.length ? 0 : -1)) {
      const i = falling.length, f = new Folder({ color: color(HUES[i + 1], 1) }, { full: false }); f.el.style.cssText = `width:${26 * s}px;height:${24 * s}px`; at.rain.append(f.el);
      falling.push({ f, since: now, side: Math.sin(i * 2.4) * innerWidth * .2, turn: Math.cos(i * 4.1) * 80 });
    }
    for (const one of falling) {
      if (one.in) continue;
      const k = (now - one.since) / FALL, high = k * (.3 + .7 * k);
      if (k >= 1) { one.in = true; one.f.el.remove(); eaten++; speed += 1.9; continue; }
      // It comes from above, a little to the side, and lands in the notch.
      one.f.el.style.transform = `translate(${x + one.side * (1 - k) ** 1.6 - 13 * s}px, ${mix(-26 * s, mouth + 24 * s, high) - 12 * s}px) rotate(${one.turn * (1 - k)}deg) scale(${mix(1, .72, high)})`;
    }
    speed += (-260 * squash - 15 * speed) * step; squash += speed * step;
    shown += (eaten / ALL - shown) * Math.min(1, step * 7);
    at.tint(hue(shown)); at.put(x, y, s * (1 + .1 * shown), clamp(squash, -.3, .3));
    if (trouble && !falling.some(one => !one.in) || done && eaten === ALL && Math.abs(squash) < .004 && shown > .995) { end(); return false; }
  }));
  await coming;
  at.el.classList.remove('says');
  if (trouble) {
    const y = innerHeight * .56, s = at.size() * (1 + .1 * shown);
    await tween(480, k => { at.el.style.setProperty('--on', 1 - k); at.put(mix(innerWidth / 2, from[0], k), mix(y, from[1], k), mix(s, from[2], k)); });
    at.el.remove(); button.style.visibility = ''; throw trouble;
  }
  at.tint(LAST);
  const small = at.size() * 1.1, y = innerHeight * .56;
  await tween(260, k => at.put(innerWidth / 2, y, small * (1 - .16 * k), .1 * k));
  await tween(520, k => at.put(innerWidth / 2, mix(y, innerHeight / 2, k), small * .84 * (at.whole() / small / .84) ** k, .1 * (1 - k)), { ease: k => k * k * (3 - 2 * k) });
}

/** The new version: the window is full of color, and out of it comes everything, and the M goes back to its place. */
export async function arrive(button, words, show) {
  const at = stage(); at.tint(LAST); at.el.style.setProperty('--behind', front(LAST)); button.style.visibility = 'hidden';
  await show();
  // A window that isn't there yet has no size.
  do await pause(180); while (!innerWidth);
  const whole = at.whole(), small = at.size() * 1.1;
  at.put(innerWidth / 2, innerHeight / 2, whole);
  at.says.textContent = words; at.tint(LAST);
  await tween(640, k => at.put(innerWidth / 2, mix(innerHeight / 2, innerHeight * .56, k), whole * (small / whole) ** k), { ease: soft });
  at.el.classList.add('says');
  await pause(1250);
  at.el.classList.remove('says');
  const to = spotOf(button), ink = getComputedStyle(document.documentElement).color;
  await tween(720, k => { at.el.style.setProperty('--on', 1 - clamp(k * 1.5)); at.put(mix(innerWidth / 2, to[0], k), mix(innerHeight * .56, to[1], k) - Math.sin(k * Math.PI) * 40, mix(small, to[2], k)); if (k > .7) at.el.querySelector('path').style.fill = `color-mix(in oklch, ${front(LAST)} ${100 - (k - .7) / .3 * 100}%, ${ink})`; }, { ease: k => k * k * (3 - 2 * k) });
  at.el.remove(); button.style.visibility = '';
}
