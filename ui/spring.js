// Everything here moves on springs.
export const still = matchMedia('(prefers-reduced-motion: reduce)');
export const mix = (a, b, k) => a + (b - a) * k;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const soft = k => 1 - (1 - k) ** 4;

const jobs = new Set();
let last = 0;
function frame(ms) {
  const step = Math.min(.04, (ms - last) / 1000 || .016);
  last = ms;
  for (const job of [...jobs]) if (job(ms, step) === false) jobs.delete(job);
  if (jobs.size) requestAnimationFrame(frame); else last = 0;
}
/** Calls this for every frame, until it answers false. */
export function each(job) { if (!jobs.size) requestAnimationFrame(frame); jobs.add(job); return () => jobs.delete(job); }
export const pause = ms => new Promise(done => { let from; each(now => { from ??= now; if (now - from >= ms) { done(); return false; } }); });
export function tween(ms, draw, { wait = 0, ease = soft } = {}) {
  if (still.matches) { draw(1); return Promise.resolve(); }
  return new Promise(done => { let from; if (!wait) draw(0); each(now => { from ??= now + wait; if (now < from) return; const k = clamp((now - from) / ms); draw(ease(k)); if (k === 1) { done(); return false; } }); });
}

/** A few numbers that chase where they should be. */
export class Body {
  constructor(at, draw) { this.at = { ...at }; this.to = { ...at }; this.v = {}; this.draw = draw; this.stiff = 230; this.loose = .74; this.since = 0; }
  put(at) { Object.assign(this.at, at); Object.assign(this.to, at); for (const k in at) this.v[k] = 0; this.draw(this.at); }
  /** Goes there, after a moment if you want. */
  go(to, { wait = 0, stiff = 230, loose = .74, then } = {}) {
    Object.assign(this.next ??= {}, to);
    Object.assign(this, { stiff, loose, then, late: still.matches ? 0 : wait / 1000 });
    this.stop ??= each((ms, step) => this.step(step));
  }
  step(step) {
    if (this.late > 0) { this.late -= step; return; }
    if (this.next) { Object.assign(this.to, this.next); this.next = null; }
    let busy = false;
    const n = Math.ceil(step / .008), d = step / n, damp = 2 * this.loose * Math.sqrt(this.stiff);
    for (const k in this.to) {
      const to = this.to[k];
      let x = this.at[k], v = this.v[k] ?? 0;
      if (still.matches) { x = to; v = 0; }
      else for (let i = 0; i < n; i++) { v += (this.stiff * (to - x) - damp * v) * d; x += v * d; }
      const near = k === 'x' || k === 'y' || k === 'q' ? .1 : k === 'r' ? .03 : .0015;
      if (Math.abs(to - x) < near && Math.abs(v) < near * 12) { x = to; v = 0; } else busy = true;
      this.at[k] = x; this.v[k] = v;
    }
    this.draw(this.at);
    if (busy) return;
    this.stop = null; this.draw(this.at); const then = this.then; this.then = null; then?.(); return false;
  }
  end() { this.stop?.(); this.stop = null; }
}
