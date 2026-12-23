// Making a folder yours. It comes to the middle, you type what should be on it, and run over the colors.
import { Body, clamp, each, tween } from './spring.js';
import { HUES, color, front } from './folder.js';
import { find, inside } from './icons.js';
import { deep, stand } from './flood.js';
import { t } from './words.js';

const room = document.getElementById('look'), word = document.getElementById('word'), row = document.getElementById('icons'), wave = document.getElementById('wave');
const bars = HUES.map((hue, i) => { const el = document.createElement('div'); for (let n = 0; n < 3; n++) { const b = document.createElement('b'); b.style.background = front(color(hue, n)); el.append(b); } wave.append(el); return { el, high: 0, v: 0 }; });
// On a phone the darkest colors go on under Android's own buttons, where you can't touch.
const feet = window.PHONE ? bars.map(({ el }) => { const foot = document.createElement('i'); foot.style.background = el.lastChild.style.background; return foot; }) : [];
if (feet.length) { const floor = document.createElement('div'); floor.id = 'feet'; floor.append(...feet); wave.after(floor); }

/** Shows `folder` big, starting from the rectangle `from`. Gives back the new look, or nothing when you changed your mind. */
export function dress(folder, from, was, name) {
  return new Promise(done => {
    const H = innerHeight, W = innerWidth, phone = window.PHONE, size = Math.min(H * .5, W * (phone ? .62 : .46), 560), look = { ...was };
    let typed = '', found = [], pick = -1, over = null, near = -9, pressing = false, leaving = false, blinkAt = 0;
    room.hidden = false;
    folder.el.classList.add('big');
    room.append(folder.el);
    const middle = { x: W / 2, y: H * (phone ? .33 : .37) }, unit = size / 128;
    const body = new Body({ x: from.x + from.width / 2, y: from.y + from.height / 2, s: from.width / size, tilt: 0, open: folder.open, pop: 1 }, a => {
      folder.el.style.cssText = `width:${size}px;height:${size * 118 / 128}px;transform:translate(${a.x - size / 2}px,${a.y - size * 59 / 128}px) scale(${a.s}) rotate(${a.tilt}deg)`;
      folder.draw(a.open, a.pop);
    });
    body.put({});
    body.go({ ...middle, s: 1, open: 0 }, { stiff: 190, loose: .66 });
    tween(420, k => { room.style.setProperty('--on', k); });

    // The whole room takes the color that is under your hand.
    const wear = (now, kick) => { folder.wear(now); stand(room, deep(now.color), '--room'); if (kick) { body.v.pop = 0; body.at.pop = .2; body.go({ pop: 1 }, { stiff: 420, loose: .42 }); } };
    const show = () => {
      word.textContent = typed; word.dataset.ghost = typed ? '' : t('Type what it’s for.');
      row.replaceChildren(...found.map((icon, i) => { const b = document.createElement('button'); b.tabIndex = -1; b.innerHTML = `<svg viewBox="0 0 256 256">${inside(icon)}</svg>`; b.classList.toggle('on', i === pick); b.onclick = () => { pick = i; choose(); }; b.style.animationDelay = i * 22 + 'ms'; return b; }));
      if (typed && !found.length) row.textContent = t('Nothing like that');
    };
    const choose = () => { [...row.children].forEach((b, i) => b.classList?.toggle('on', i === pick)); if (found[pick] && found[pick] !== look.icon) { look.icon = found[pick]; wear(look, true); } };
    const type = text => {
      typed = text.slice(0, 24); found = find(typed).slice(0, phone ? 7 : 9); pick = found.length ? 0 : -1; show();
      if (!typed) { look.icon = was.icon; wear(look, true); } else choose();
    };
    wear(look); show();

    // The bars rise under your hand like a wave. The one you are over is what the folder wears.
    const stop = each((ms, step) => {
      const high = wave.clientHeight, wide = wave.clientWidth / bars.length;
      bars.forEach((b, i) => {
        const d = Math.abs(i + .5 - near), to = leaving ? 0 : .3 + .025 * Math.sin(ms / 700 + i * .5) + .7 * Math.exp(-d * d / 5.5);
        b.v += (260 * (to - b.high) - 22 * b.v) * step; b.high += b.v * step;
        const away = feet[i] ? (clamp(1 - b.high / .25) * phone.low).toFixed(1) : 0;
        b.el.style.transform = `translateY(${away}px) scaleY(${Math.max(0, b.high).toFixed(4)})`;
        if (feet[i]) feet[i].style.transform = `translateY(${away}px)`;
      });
      if (leaving && bars.every(b => b.high < .01)) return false;
    });
    const at = e => {
      const r = wave.getBoundingClientRect(), k = (e.clientX - r.left) / r.width * bars.length;
      if (e.clientY < r.top - 30 && !pressing || k < 0 || k >= bars.length) { near = -9; if (over) { over = null; wear(look); } body.go({ tilt: 0 }, { stiff: 160, loose: .5 }); return null; }
      near = k;
      const i = Math.floor(k), top = r.bottom - r.height * bars[i].high, n = clamp(Math.floor((e.clientY - top) / (r.bottom - top) * 3), 0, 2), key = i + '.' + n;
      body.go({ tilt: (k / bars.length - .5) * 7 }, { stiff: 160, loose: .5 });
      if (key === over?.key) return over;
      over = { key, color: i === 0 && n === 0 ? undefined : color(HUES[i], n) };
      wear({ ...look, color: over.color });
      return over;
    };
    const move = e => { at(e); if (pressing && over) look.color = over.color; };
    const down = e => {
      const hit = at(e);
      if (hit) { pressing = true; look.color = hit.color; body.v.s = -2.2; body.go({ s: 1 }, { stiff: 380, loose: .4 }); return; }
      if (e.target.closest('button')) return;
      if (phone && e.target.closest('#word')) return;
      // A click on the folder, or next to it, means it is good like this.
      leave(true);
    };
    const up = () => { pressing = false; };
    // On a phone the keyboard comes when you touch the words. Only after the whole tap: while your finger is still down, the page takes the focus away again.
    const tapped = e => { if (phone && e.target.closest('#word')) { catcher.focus({ preventScroll: true }); window.__TAURI__.core.invoke('keyboard'); } };
    const key = e => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (phone && e.key !== 'Escape' && e.key !== 'Enter') return;
      if (e.key === 'Escape') { e.preventDefault(); return leave(false); }
      // What you see is what you get, also when you only went over a color.
      if (e.key === 'Enter') { e.preventDefault(); if (over) look.color = over.color; return leave(true); }
      if (e.key === 'Backspace') { e.preventDefault(); return type(e.ctrlKey ? '' : [...typed].slice(0, -1).join('')); }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Tab') { e.preventDefault(); if (found.length) { pick = (pick + (e.key === 'ArrowLeft' || e.shiftKey ? found.length - 1 : 1)) % found.length; choose(); } return; }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !(e.key === ' ' && !typed)) { e.preventDefault(); type(typed + e.key); }
    };
    // Emoji panels and dead keys don't press keys. They paste and compose.
    const paste = e => { e.preventDefault(); type(typed + e.clipboardData.getData('text')); };
    // What the keys above don't know comes in here: letters with accents, emoji, and writing that is put together first.
    let before = null;
    const said = e => { if (phone) return type(catcher.value); if (before !== null) return type(before + catcher.value); if (e.data && (typed || e.data.trim())) type(typed + e.data); catcher.value = ''; };
    const begins = () => { if (phone) return; catcher.value = ''; before = typed; }, ends = () => { if (phone) return; if (before !== null) type(before + catcher.value); before = null; catcher.value = ''; };
    const catcher = document.getElementById('catch');
    catcher.value = ''; if (!phone) catcher.focus({ preventScroll: true });
    const events = [[room, 'pointermove', move], [room, 'pointerdown', down], [room, 'click', tapped], [window, 'pointerup', up], [window, 'keydown', key, true], [window, 'paste', paste], [catcher, 'input', said], [catcher, 'compositionstart', begins], [catcher, 'compositionend', ends]];
    for (const [who, what, go, first] of events) who.addEventListener(what, go, first);

    async function leave(keep) {
      if (leaving) return;
      leaving = true; if (phone) catcher.blur();
      for (const [who, what, go, first] of events) who.removeEventListener(what, go, first);
      wear(keep ? look : was, !keep);
      tween(360, k => { room.style.setProperty('--on', 1 - k); });
      // The caller says where it lands, because the folder may have a new place by now.
      done({ look: keep ? look : null, land: to => new Promise(there => {
        body.go({ x: to.x + to.width / 2, y: to.y + to.height / 2, s: to.width / size, tilt: 0, open: to.open ?? 0, pop: 1 }, { stiff: 210, loose: .74, then: () => { body.end(); folder.el.remove(); folder.el.classList.remove('big'); folder.el.style.cssText = ''; room.hidden = true; row.replaceChildren(); there(); } });
      }) });
    }
  });
}
