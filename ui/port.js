// The way over: your files come to the middle, dance, and wander off over the edge. On the other one they wander in.
import { clamp, each, mix, still, tween } from './spring.js';

const GATHER = 520, DANCE = 820, LEAVE = 900, ENTER = 1150, LAG = 75;
export const back = k => { const c = 1.5; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; }, ease = k => k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
/** A soft line through all of these points. */
export function along(points, u) {
  const n = points.length - 1, i = Math.min(n - 1, Math.floor(clamp(u) * n)), k = clamp(u) * n - i, p = j => points[clamp(j, 0, n)], [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  return [0, 1].map(x => .5 * (2 * b[x] + (c[x] - a[x]) * k + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * k * k + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * k ** 3));
}
/** When the first one is over the edge, so the other one knows when to let it in. */
export const OVER = GATHER + DANCE + LEAVE * .8;

/** `up` is a phone: the computer is above it. Next to a computer the phone is on the right. */
export function port(up) {
  const box = document.createElement('div'), veil = document.createElement('div'); box.id = 'port'; veil.className = 'veil'; box.append(veil);
  let shows = 0; const dark = by => { shows += by; veil.classList.toggle('on', shows > 0); };
  // It is only in the page while something flies. On a phone a layer on top takes your finger away from what is below it, even an empty one.
  let flights = 0; const flight = by => { flights += by; if (by > 0 && !box.isConnected) { document.body.append(box); void veil.offsetWidth; } else if (!flights) setTimeout(() => { if (!flights) box.remove(); }, 420); };
  const middle = () => [innerWidth / 2, innerHeight * (up ? .45 : .47)];
  // They swing back first, wander a little, and then find the way out.
  const way = () => { const W = innerWidth, H = innerHeight; return up ? [[0, 0], [W * .2, H * .09], [-W * .26, H * .02], [W * .2, -H * .17], [W * .04, -H * .36], [W * .1, -H * .47 - 210]] : [[0, 0], [-W * .13, H * .12], [-W * .05, -H * .22], [W * .17, -H * .1], [W * .3, H * .1], [W * .52 + 210, H * .02]]; };
  const ring = (i, n, turn) => { if (n === 1) return [0, 0]; const r = (up ? 74 : 92) + n * 13, a = (i / n + turn) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r * .8]; }, large = n => (n === 1 ? 2 : n < 4 ? 1.3 : 1.05) * (up ? .95 : 1.1);
  const wrap = art => { const el = document.createElement('div'); el.className = 'flying'; el.append(art); box.append(el); return el; };
  const draw = (el, x, y, s, r = 0, flip = 1) => { el.style.transform = `translate(${x - 64}px,${y - 60}px) rotate(${r}deg) scale(${Math.max(0, s) * flip},${Math.max(0, s)})`; };

  /** `things` are { art, folder, x, y, s, r } where they are now, `speed` how fast your hand was. Done once the last one is gone. */
  async function leave(things, [vx, vy] = [0, 0]) {
    const n = things.length, els = things.map(one => wrap(one.art)); if (!n) return;
    if (still.matches) { await tween(1, () => {}); els.forEach(el => el.remove()); return; }
    flight(1); dark(1); const [cx, cy] = middle(), path = way(), big = large(n); let from, light = false;
    await new Promise(done => each(now => {
      from ??= now; const t = now - from, turn = ease(clamp((t - GATHER * .6) / (DANCE + 160))); let gone = 0;
      things.forEach((one, i) => {
        const mine = t - i * 45, g = clamp(mine / GATHER), k = back(g), [rx, ry] = ring(i, n, turn), drift = Math.max(0, mine) * Math.exp(-Math.max(0, mine) / 95);
        // The middle of it: everyone jumps, one after the other, and turns over once like a coin.
        const d = clamp((mine - GATHER) / DANCE), hop = Math.sin(clamp((d - i * .05) / .7) * Math.PI), spin = Math.abs(Math.cos(ease(clamp((d - .12 - i * .05) / .62)) * Math.PI * 2)), pull = 1 - .42 * Math.sin(d * Math.PI);
        const l = clamp((t - GATHER - DANCE - i * LAG) / LEAVE), u = l ** 1.55, [px, py] = along(path, u), [qx, qy] = along(path, Math.min(1, u + .012)), off = 1 - ease(clamp(l * 2.4)), lean = clamp((qx - px) * 3.2, -34, 34) * Math.min(1, l * 5);
        let x = mix(one.x + 64 + vx * drift, cx + rx * pull * off + px, k), y = mix(one.y + 60 + vy * drift, cy + ry * pull * off + py - hop * 46, k);
        if (g >= 1) { x = cx + rx * pull * off + px; y = cy + ry * pull * off + py - hop * 46; }
        const squash = 1 + Math.sin(clamp((d - .72) / .28) * Math.PI) * .1;
        draw(els[i], x, y, mix(one.s, big * mix(1, .78, l), k) * squash, (one.r ?? 0) * (1 - g) + lean + Math.sin(t / 260 + i * 1.7) * 3 * g, Math.max(.06, d > 0 && d < 1 ? spin : 1));
        // Folders clap while they are at it, and keep a little open in the wind.
        one.folder?.draw(d > 0 && l === 0 ? Math.abs(Math.sin(d * Math.PI * 2.5)) * .95 : l * .5);
        if (l >= 1) gone++;
      });
      if (!light && t > GATHER + DANCE + LEAVE * .55) { light = true; dark(-1); }
      if (gone === n) { els.forEach(el => el.remove()); flight(-1); done(); return false; }
    }));
  }

  /** What comes, `things` as { art, ghost, folder }: the ghost is grey, and its color rises in it. Gives back `far(k)`, `end()` with where they are, and `fall()`. */
  function arrive(things) {
    const n = things.length, [cx, cy] = middle(), path = way(), big = large(n), at = things.map(() => [0, 0, 0, 0]); let from, filled = 0, to = 0, over = null, dim = true, dropped = 0, here;
    const inside = new Promise(done => { here = done; }), els = things.map(one => { one.ghost.classList.add('empty'); const el = wrap(one.ghost); el.append(one.art); return el; }); flight(1); dark(1);
    const lift = () => { if (dim) { dim = false; dark(-1); } };
    each(now => {
      from ??= now; const t = still.matches ? 9999 : now - from; if (over) { over(); return false; }
      filled += (to - filled) * .16;
      // When it takes long they go and wait at the edge, so they are not in your way.
      const p = ease(clamp((t - 2600) / 700)) * (to < .8 || parked ? 1 : 0); if (p > 0) { parked = true; lift(); }
      const ex = up ? innerWidth * .5 : innerWidth - 96, ey = up ? (window.PHONE?.top ?? 0) + 120 : innerHeight * .5;
      things.forEach((one, i) => {
        const l = clamp((t - i * LAG) / ENTER), u = (1 - l) ** 1.9, [px, py] = along(path, u), [qx, qy] = along(path, Math.max(0, u - .012)), [rx, ry] = ring(i, n, t / 9000 + (1 - l) * .5), join = ease(clamp((l - .45) / .55)), lean = clamp((qx - px) * 3.2, -34, 34) * (1 - join);
        let x = cx + px + rx * join, y = cy + py + ry * join + Math.sin(t / 420 + i * 1.4) * 9 * join, s = big * mix(.78, 1, join) * (1 + Math.sin(clamp((l - .8) / .2) * Math.PI) * .07);
        x = mix(x, ex + rx * .22, p); y = mix(y, ey + ry * .22, p); s = mix(s, .62, p);
        const r = lean + Math.sin(t / 620 + i) * 3; at[i] = [x, y, s, r];
        if (dropped) { const f = (now - dropped) / 1000; y += -420 * f + 1900 * f * f; at[i][1] = y; }
        draw(els[i], x, y, s, r + (dropped ? (now - dropped) * .2 : 0)); one.art.style.clipPath = `inset(${((1 - filled) * 100).toFixed(1)}% -20% -20% -20%)`;
        one.folder?.draw(.12 + .12 * Math.sin(t / 380 + i * 2) + .5 * (1 - l));
      });
      if (t > ENTER + (n - 1) * LAG) here(); if (dropped && now - dropped > 1100) { els.forEach(el => el.remove()); flight(-1); return false; }
    });
    let parked = false;
    return {
      inside, far(k) { to = Math.max(to, k); },
      async end() { await inside; to = 1; await tween(still.matches ? 1 : 260, () => {}); filled = 1; lift(); return new Promise(done => { over = () => { els.forEach(el => el.remove()); flight(-1); done(at.map(([x, y, s, r]) => ({ x: x - 64, y: y - 60, s, r }))); }; }); },
      async fall() { await inside; lift(); dropped = performance.now(); },
    };
  }
  return { leave, arrive };
}
