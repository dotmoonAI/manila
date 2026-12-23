// What you see when you press the M: which version this is, and whether your AI may open your folders.
import { Body, clamp, each, tween } from './spring.js';
import { color, Folder, front, HUES } from './folder.js';
import { stage, spotOf } from './mark.js';
import { t } from './words.js';

const BITS = ['sparkle', 'heart', 'star', 'music-notes', 'umbrella', 'airplane-tilt', 'cat', 'camera'];

/** `now` is { version, open }. `turn(on)` opens or closes the drawer and gives back what an AI app needs. `look()` finds a newer version. Ends with 'update' when you want that one. */
export function about(button, now, { turn, look, copy }) {
  return new Promise(done => {
    const at = stage(), from = spotOf(button), says = at.says, rising = new Folder({ icon: BITS[0], color: color(HUES[14], 1) }, { full: false });
    at.el.classList.add('about', 'says'); at.el.tabIndex = -1; at.rain.append(rising.el); at.el.style.setProperty('--behind', '#000'); at.el.style.setProperty('--on', 0); at.el.focus();
    button.style.visibility = 'hidden';
    let open = now.open, config = now.config, newer = null, trouble = '', copied = false, leaving = false, hue = 0, which = 0, busy = false;
    const pick = (text, go) => { const b = document.createElement('button'); b.textContent = text; b.onclick = e => { e.stopPropagation(); go(); }; return b; };
    /** A sentence with words in it that you can press. */
    const line = (text, parts) => { const p = document.createElement('span'); p.append(...text.split(/\{(\w+)\}/).map((bit, i) => i % 2 ? parts[bit] : bit).filter(Boolean)); return p; };
    const write = () => {
      const rows = [
        newer ? line(t('This is {v}, and {new}.'), { v: now.version, new: pick(t('there is a newer one'), () => leave('update')) }) : line(newer === null ? t('This is {v}.') : t('This is {v}, the newest.'), { v: now.version }),
        line(open ? t('Your AI {can} open your folders.') : t('Your AI {cannot} open your folders.'), { can: pick(t('can'), flip), cannot: pick(t('can’t'), flip) }),
      ];
      const small = document.createElement('small');
      if (trouble) small.textContent = t(trouble);
      else if (open) small.append(line(copied ? t('{copied} Now paste it where your AI app keeps its MCP servers.') : t('{copy} and paste it where your AI app keeps its MCP servers.'), { copy: pick(t('Copy this'), take), copied: pick(t('Copied.'), take) }));
      else small.textContent = t('When it can, it tidies up in here while you watch, and you can undo all of it.');
      says.replaceChildren(...rows, small);
    };
    const take = async () => { await copy(config); copied = true; at.squash = -.1; write(); };
    const flip = async () => {
      if (busy) return; busy = true; trouble = '';
      try { config = await turn(!open); open = !open; copied = false; body.v.q = open ? -3 : 2.4; body.go({ up: open ? 1 : 0, q: 0 }, { stiff: 190, loose: open ? .42 : .8 }); if (open) { which = (which + 1) % BITS.length; rising.wear({ icon: BITS[which], color: color(HUES[1 + (which * 9) % 23], 1) }); } } catch (why) { trouble = String(why); }
      busy = false; write();
    };
    // The M stands still and white. Once it is open a folder looks out of it, and it goes through the colors.
    const x = () => innerWidth / 2, y = () => innerHeight * .4;
    const body = new Body({ go: 0, up: open ? 1 : 0, q: 0 }, () => {});
    const stop = each((ms, step) => {
      const { go, up, q } = body.at, k = clamp(go, 0, 1.06), s = from[2] + (at.size() * .92 - from[2]) * k, live = clamp(up);
      hue = (hue + step * 14) % 360;
      const mx = from[0] + (x() - from[0]) * k, my = from[1] + (y() - from[1]) * k, w = 27 * s;
      at.path.style.fill = live < .01 ? 'var(--ink)' : `color-mix(in oklch, ${front(color(hue, 1))} ${live * 100}%, #fff)`;
      at.put(mx, my, s, clamp(q, -.25, .25));
      rising.el.style.cssText = `width:${w}px;height:${w * 118 / 128}px;opacity:${up > .02 ? 1 : 0};transform:translate(${mx - w / 2}px,${my - (18 + 28 * up) * s + Math.sin(ms / 640) * s * .8 * up}px) rotate(${Math.sin(ms / 900) * 5 * up}deg)`;
    });
    at.el.style.setProperty('--ink', getComputedStyle(document.documentElement).getPropertyValue('--fg'));
    write();
    body.go({ go: 1 }, { stiff: 150, loose: .74 });
    tween(380, k => { at.el.style.setProperty('--on', k); says.style.opacity = k; });
    look().then(found => { newer = found || false; if (!leaving) write(); }, () => {});
    async function leave(how) {
      if (leaving) return; leaving = true;
      removeEventListener('keydown', key, true);
      at.el.style.pointerEvents = 'none';
      body.go({ go: 0, up: 0 }, { stiff: 210, loose: .95 });
      await tween(400, k => { at.el.style.setProperty('--on', 1 - k); says.style.opacity = 1 - clamp(k * 2); });
      stop(); body.end(); at.el.remove(); button.style.visibility = '';
      done(how);
    }
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); leave(); } e.stopImmediatePropagation(); };
    addEventListener('keydown', key, true);
    at.el.onclick = () => leave();
  });
}
