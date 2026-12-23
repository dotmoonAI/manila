// The room: a folder's name in very big letters, and what came out of it.
import { Body, clamp, pause, tween } from './spring.js';
import { Folder } from './folder.js';
import { guess } from './icons.js';
import { dress } from './look.js';
import { count, speak, t } from './words.js';

const { invoke, convertFileSrc } = window.__TAURI__.core, { listen } = window.__TAURI__.event;
const $ = id => document.getElementById(id), room = $('room'), floor = $('floor'), title = $('title'), says = $('says'), hero = $('hero'), crumbs = $('crumbs'), menu = $('menu'), toast = $('toast');
const PICTURES = new Set('png jpg jpeg gif webp bmp ico tif tiff'.split(' '));
const start = await invoke('start');
speak(start.portuguese);
let sort = start.settings.sort || 'folders', here = null, query = '', chosen = new Set(), anchor = null, board = { cut: false, paths: [] }, busy = false;
const seen = new Map();

// ---- one thing in a folder
const picture = item => { const at = convertFileSrc(item.path, 'thumb'); return at.startsWith('data:') ? at : at + '?' + item.time; };
const worn = ({ look = {}, name }) => ({ icon: look?.icon ?? guess(name), color: look?.color });
class Thing {
  constructor(item, layer) {
    this.item = item; this.layer = layer; this.slot = { x: 0, y: 0 }; this.gone = false;
    this.body = new Body({ x: 0, y: 0, s: 1, o: 1, open: 0, pop: 1 }, a => this.draw(a));
  }
  draw(a) {
    if (!this.el) return;
    this.el.style.transform = `translate(${a.x}px,${a.y}px) scale(${Math.max(0, a.s)})`;
    this.el.style.opacity = clamp(a.o);
    // A layer of its own costs memory, so only what moves has one.
    const moves = this.body.stop ? 'transform, opacity' : ''; if (this.moves !== moves) this.el.style.willChange = this.moves = moves;
    if (this.folder && (this.folder.open !== a.open || this.folder.pop !== a.pop)) this.folder.draw(a.open, a.pop);
  }
  /** Things far out of sight aren't in the page at all. */
  show() {
    if (this.el) return;
    const { item } = this, el = this.el = document.createElement('div'), art = document.createElement('div'), name = document.createElement('div');
    el.className = 'thing'; el.style.width = this.layer.wide - 16 + 'px'; el.thing = this;
    art.className = 'art'; name.className = 'name'; name.textContent = item.name;
    if (item.where) { const s = document.createElement('small'); s.textContent = item.where; name.append(s); }
    if (item.dir) {
      this.folder = new Folder(worn(item), { full: item.full !== false });
      art.append(this.folder.el);
      // Pictures inside are printed on the paper that sticks out when it opens.
      if (item.full !== false) invoke('peek', { path: item.path }).then(p => { item.full = p.full; if (this.folder) { this.folder.fill(p.full, p.pictures.map(picture)); this.folder.draw(); } }, () => {});
    } else {
      const kind = item.name.includes('.') ? item.name.split('.').pop().toLowerCase() : '', sheet = () => { const s = document.createElement('div'); s.className = 'tile sheet' + (kind.length > 4 ? ' long' : ''); s.textContent = kind.length > 9 ? '' : kind; return s; };
      if (PICTURES.has(kind)) { const img = new Image(); img.className = 'tile'; img.draggable = false; img.decoding = 'async'; img.src = picture(item); img.onerror = () => img.replaceWith(sheet()); art.append(img); } else art.append(sheet());
    }
    el.append(art, name);
    el.classList.toggle('on', chosen.has(this)); el.classList.toggle('cut', board.cut && board.paths.includes(item.path));
    this.layer.el.append(el);
    this.draw(this.body.at);
  }
  hide() { this.el?.remove(); this.el = this.folder = null; this.moves = ''; }
  get art() { return this.el?.querySelector('.art').getBoundingClientRect(); }
}

// ---- where everything goes
const W = () => floor.clientWidth, pad = () => parseFloat(getComputedStyle(says).left);
const HEAD = { top: 86 };
function shape(layer) {
  const root = !layer.path, w = W() - 2 * pad(), least = root ? 214 : 156;
  layer.columns = Math.max(1, Math.floor((w + 16) / least)); layer.wide = (w + 16) / layer.columns; layer.tall = root ? 238 : 182;
  layer.first = HEAD.top + HEAD.high + (root ? 104 : 96);
}
function arrange(layer = here, go = { stiff: 190, loose: .8 }) {
  shape(layer);
  let n = 0;
  for (const one of layer.order) {
    if (one.gone) continue;
    one.slot = { x: pad() + (n % layer.columns) * layer.wide, y: layer.first + Math.floor(n / layer.columns) * layer.tall }; n++;
    if (one.el) one.el.style.width = layer.wide - 16 + 'px';
    if (go && !one.held) { if (one.el || near(one.slot.y)) { one.body.go({ ...one.slot, s: 1, o: 1 }, go); } else one.body.put({ ...one.slot, s: 1, o: 1 }); }
  }
  layer.shown = n;
  floor.style.height = layer.first + Math.ceil(n / layer.columns) * layer.tall + 60 + 'px';
  look();
}
const near = (y, more = 500) => y > room.scrollTop - more && y < room.scrollTop + innerHeight + more;
/** Brings what is close into the page, and lets go of what is far. */
function look() {
  if (!here) return;
  for (const one of here.order) {
    const close = !one.gone && (near(one.slot.y) || one.held);
    if (close) one.show(); else if (one.el && (!near(one.slot.y, 900) || one.gone && one.body.at.o < .02)) one.hide();
  }
}
room.addEventListener('scroll', look, { passive: true });

const by = { newest: (a, b) => b.time - a.time, biggest: (a, b) => (b.size || 0) - (a.size || 0), folders: (a, b) => b.dir - a.dir || names.compare(a.name, b.name), 'A to Z': (a, b) => names.compare(a.name, b.name) };
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const sorted = things => here?.path || things[0]?.layer.path ? [...things].sort((a, b) => by[sort](a.item, b.item)) : things;

// ---- the head: the folder you are in, its name, and one sentence
let stage = null;
function big() {
  const size = clamp(innerWidth * .088, 54, 132), root = !here.path, side = root ? 0 : size * 1.3;
  HEAD.high = size * 1.08;
  title.style.fontSize = size + 'px'; title.style.top = HEAD.top + 'px';
  title.style.left = root ? '' : `calc(var(--pad) + ${side + size * .2}px)`;
  title.style.transform = '';
  const room = W() - 2 * parseFloat(getComputedStyle(says).left) - (root ? 0 : side + size * .2), wide = title.scrollWidth;
  if (wide > room) title.style.transform = `scale(${Math.max(.3, room / wide)})`;
  says.style.top = HEAD.top + HEAD.high + 16 + 'px';
  return { x: parseFloat(getComputedStyle(says).left) - side * .02, y: HEAD.top + size * .56 - side * .5, size: side };
}
/** The folder in the head. It is the very same folder you clicked. */
function lead(folder, from) {
  const at = big(), svg = folder.el;
  hero.append(svg);
  svg.style.cssText = `width:128px;height:118px;transform-origin:0 0`;
  const body = new Body({ x: from?.x ?? at.x, y: from?.y ?? at.y - 30, s: from ? from.width / 128 : at.size / 128 * .8, o: from ? 1 : 0, open: folder.open, pop: 1 }, a => { svg.style.transform = `translate(${a.x}px,${a.y}px) scale(${Math.max(0, a.s)})`; svg.style.opacity = clamp(a.o); folder.draw(a.open, a.pop); });
  body.put({});
  stage = { folder, body, at, born: performance.now(), home() { this.at = big(); this.body.go({ x: this.at.x, y: this.at.y, s: this.at.size / 128, o: 1 }, { stiff: 190, loose: .72 }); } };
  svg.onclick = () => dressHero();
  svg.onpointerenter = () => stage?.folder === folder && body.go({ open: .75 }, { stiff: 300, loose: .5 }); svg.onpointerleave = () => stage?.folder === folder && body.go({ open: .42 }, { stiff: 300, loose: .5 });
  body.go({ x: at.x, y: at.y, s: at.size / 128, o: 1, open: .42 }, { stiff: 190, loose: .72 });
  return stage;
}
const mouth = () => stage && here.path ? { x: stage.at.x + stage.at.size * .5 - 64, y: stage.at.y + stage.at.size * .3 - 50 } : { x: innerWidth / 2 - 64, y: innerHeight * .4 };
function call(text, asking = false) {
  if (title.dataset.text === text && !asking) return;
  title.dataset.text = text;
  const span = document.createElement('span'); span.textContent = text; if (asking) span.className = 'q';
  title.replaceChildren(span);
  if (!asking) tween(560, k => { title.style.opacity = k; title.style.filter = k > .98 ? '' : `blur(${(1 - k) * 18}px)`; });
  big();
}
function sentence() {
  const n = here.shown, word = (text, go) => { const b = document.createElement('button'); b.textContent = text; b.onclick = go; b.tabIndex = -1; return b; }, parts = [];
  if (query) parts.push(t(n === 0 && looking ? 'Looking for “{q}”…' : n === 0 ? 'Nothing for “{q}”.' : n === 1 ? 'One for “{q}”.' : '{n} for “{q}”.', { n: count(n), q: query }));
  else if (!here.path) return says.replaceChildren();
  else if (!n) parts.push(t('Nothing in here yet.'));
  else if (n === 1) parts.push(t('One thing.'));
  else { const all = Object.keys(by), [before, after] = t(sort === 'A to Z' ? '{n} things, {sort}.' : '{n} things, {sort} first.', { n: count(n), sort: '\0' }).split('\0'); parts.push(before, word(t(sort), () => { sort = all[(all.indexOf(sort) + 1) % all.length]; invoke('set', { name: 'sort', value: sort }); here.order = sorted(here.order); arrange(); sentence(); }), after); }
  if (!query) parts.push(' ', word(t('Make a folder.'), make));
  says.replaceChildren(...parts);
}
function trail() {
  crumbs.replaceChildren(...here.parts.map(part => { const b = document.createElement('button'); b.textContent = part.path ? part.name : t('Your stuff'); b.path = part.path; b.tabIndex = -1; b.onclick = () => visit(part.path); return b; }));
}

// ---- going in and out
const fresh = data => {
  const layer = { ...data, el: document.createElement('div') };
  layer.el.className = 'layer' + (data.path ? '' : ' big-things');
  layer.things = data.items.map(item => new Thing(item, layer));
  layer.order = layer.things;
  return layer;
};
async function visit(path, { from = null, quiet = false } = {}) {
  if (busy) return;
  busy = true;
  let data;
  try { data = await invoke('list', { path }); } catch (why) { busy = false; if (from) shake(from); return void say(t(why)); }
  if (here) seen.set(here.path, room.scrollTop);
  const old = here, was = stage, scrolled = room.scrollTop, out = old && old.path !== path && old.path.startsWith(path) ? old.parts[old.parts.findIndex(p => p.path === path) + 1]?.path : null;
  const door = from?.art, mouthWas = old && mouth();
  close(); clear(); query = '';
  here = fresh(data);
  here.order = sorted(here.things);
  floor.append(here.el);
  // The old room stays where it is on the screen while the new one starts at its own height.
  const down = out != null ? seen.get(path) ?? 0 : 0;
  if (old) { old.el.classList.add('old'); old.el.style.transform = `translateY(${down - scrolled}px)`; }
  stage = null;
  let lifted = null;
  if (from) { lifted = from.folder; const spare = new Folder(worn(from.item), {}); from.folder = null; from.el.querySelector('.art').replaceChildren(); void spare; }
  call(path ? data.name : t('Your stuff'));
  if (path) lead(lifted ?? new Folder(worn(data)), door);
  arrange(here, null);
  room.scrollTop = down;
  trail(); sentence();
  tween(500, k => { says.style.opacity = k; }, { wait: 120 });
  const inn = out != null, lands = inn ? here.things.find(one => one.item.path === out) : null, center = inn ? lands?.slot ?? { x: innerWidth / 2, y: down + 300 } : mouth();
  let n = 0;
  for (const one of here.order) {
    if (!near(one.slot.y, 100)) { one.body.put({ ...one.slot, s: 1, o: 1 }); continue; }
    if (quiet) { one.body.put({ ...one.slot, s: .8, o: 0 }); one.body.go({ s: 1, o: 1 }, { wait: 60 + n++ * 22, stiff: 260, loose: .62 }); }
    else if (inn) { const dx = one.slot.x - center.x, dy = one.slot.y - center.y, far = Math.hypot(dx, dy) || 1; one.body.put({ x: one.slot.x + dx / far * 150, y: one.slot.y + dy / far * 150, s: 1.08, o: one === lands ? 0 : 0 }); one.body.go({ ...one.slot, s: 1, o: 1 }, { wait: 40 + far * .08, stiff: 170, loose: .82 }); }
    else { one.body.put({ ...center, s: .16, o: 0 }); one.body.go({ ...one.slot, s: 1, o: 1 }, { wait: 130 + n++ * 17, stiff: 150, loose: .72 }); }
  }
  look();
  if (old) {
    const spot = from?.slot;
    for (const one of old.order) {
      if (!one.el) continue;
      if (from) { const dx = one.slot.x - spot.x, dy = one.slot.y - spot.y, far = Math.hypot(dx, dy) || 1; one.body.go(one === from ? { o: 0 } : { x: one.slot.x + dx / far * 170, y: one.slot.y + dy / far * 170, o: 0, s: 1.05 }, { stiff: 150, loose: .95 }); }
      else if (inn && mouthWas) one.body.go({ x: mouthWas.x, y: mouthWas.y + scrolled * 0, s: .1, o: 0 }, { wait: Math.random() * 60, stiff: 200, loose: .95 });
      else one.body.go({ o: 0, s: .9 }, { stiff: 220, loose: 1 });
    }
    if (was) {
      if (lands) {
        // The folder you leave flies back to its own place, and closes.
        lands.show(); const art = lands.el.querySelector('.art'); art.style.visibility = 'hidden';
        const w = here.path ? 128 : 184;
        was.folder.el.onclick = was.folder.el.onpointerenter = was.folder.el.onpointerleave = null;
        was.body.put({ y: was.body.at.y + down - scrolled });
        was.body.go({ x: lands.slot.x, y: lands.slot.y, s: w / 128, open: 0 }, { stiff: 170, loose: .74, then: () => { art.style.visibility = ''; was.folder.el.remove(); } });
      } else was.body.go({ o: 0, y: was.body.at.y - 30 }, { stiff: 260, loose: 1, then: () => was.folder.el.remove() });
    }
    setTimeout(() => { for (const one of old.order) one.body.end(); old.el.remove(); }, 750);
  }
  invoke('watch', { path }).catch(() => {});
  setTimeout(() => { busy = false; }, 180);
}
const up = () => { const parent = here.parts.at(-2); if (parent) visit(parent.path); };
/** Something changed in this folder. What is still there stays exactly where it is. */
async function refresh() {
  if (busy || query) return;
  const layer = here;
  let data;
  try { data = await invoke('list', { path: layer.path }); } catch { return up(); }
  if (layer !== here || query) return;
  const old = new Map(layer.things.map(one => [one.item.path, one]));
  layer.things = data.items.map(item => {
    const one = old.get(item.path);
    old.delete(item.path);
    if (!one) { const made = new Thing(item, layer); made.isNew = true; return made; }
    const changed = one.item.time !== item.time && !item.dir; one.item = item; if (changed) one.hide(); else one.folder?.wear(worn(item));
    return one;
  });
  for (const one of old.values()) { chosen.delete(one); if (one.el) { one.body.go({ s: .3, o: 0 }, { stiff: 260, loose: 1, then: () => one.hide() }); } }
  layer.order = sorted(layer.things);
  arrange();
  for (const one of layer.things) if (one.isNew) { one.isNew = false; one.body.put({ ...one.slot, s: .2, o: 0 }); one.show(); one.body.go({ s: 1, o: 1 }, { stiff: 300, loose: .5 }); }
  sentence();
}
listen('changed', ({ payload }) => { if (payload === here?.path) refresh(); });
listen('go', ({ payload }) => visit(payload));

async function open(one) {
  if (one.item.dir) {
    if (one.item.path === '') return;
    one.body.go({ open: 1 }, { stiff: 300, loose: .6 });
    await pause(90);
    return visit(one.item.path, { from: one });
  }
  one.body.v.s = 2.4; one.body.go({ s: 1 }, { stiff: 320, loose: .4 });
  try { await invoke('open', { path: one.item.path }); } catch (why) { say(t(why)); }
}
const shake = one => { one.body.v.x = 700; one.body.go({ x: one.slot.x, open: 0 }, { stiff: 700, loose: .22 }); };

// ---- finding: just type
let asked = 0, looking = false;
async function search() {
  const words = plain(query).split(' ').filter(Boolean), fits = one => { const name = plain(one.item.name); return words.every(w => name.includes(w)); }, my = ++asked, layer = here;
  call(query || (layer.path ? layer.name : t('Your stuff')), !!query);
  title.style.opacity = 1; title.style.filter = ''; looking = !!query;
  if (query && room.scrollTop) room.scrollTop = 0;
  for (const one of layer.order) { const gone = !!query && !fits(one); if (gone && !one.gone) one.body.go({ s: .5, o: 0 }, { stiff: 300, loose: 1 }); one.gone = gone; }
  layer.order = layer.order.filter(one => { if (one.deep && (!query || one.gone)) { one.hide(); return false; } return true; });
  arrange(layer, { stiff: 230, loose: .78 }); sentence(); clear();
  if (!query) return;
  await pause(160);
  if (my !== asked) return;
  const found = await invoke('find', { path: layer.path, text: query }).catch(() => []);
  if (my !== asked || layer !== here) return;
  looking = false;
  const have = new Set(layer.order.map(one => one.item.path));
  for (const item of found) if (!have.has(item.path)) { const one = new Thing(item, layer); one.deep = true; one.fresh = true; layer.order.push(one); }
  arrange(layer, { stiff: 230, loose: .78 });
  let n = 0;
  for (const one of layer.order) if (one.fresh) { one.fresh = false; one.body.put({ ...one.slot, s: .6, o: 0 }); one.body.go({ s: 1, o: 1 }, { wait: n++ * 14, stiff: 280, loose: .62 }); }
  sentence();
}
const plain = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ');

// ---- choosing
function clear() { for (const one of chosen) one.el?.classList.remove('on'); chosen.clear(); }
function choose(one, on = true) { if (on) chosen.add(one); else chosen.delete(one); one.el?.classList.toggle('on', on); }
const visible = () => here.order.filter(one => !one.gone);
function only(one) { clear(); if (one) { choose(one); anchor = one; const y = one.slot.y; if (y < room.scrollTop + 80) room.scrollTo({ top: y - 90, behavior: 'smooth' }); else if (y + here.tall > room.scrollTop + innerHeight) room.scrollTo({ top: y + here.tall - innerHeight + 20, behavior: 'smooth' }); } }

let press = null;
const lasso = $('lasso');
floor.addEventListener('pointerdown', e => {
  if (e.button || e.target.isContentEditable || e.target.closest('button, #hero')) return;
  close(); room.focus({ preventScroll: true });
  const one = e.target.closest('.art *, .name') && e.target.closest('.thing')?.thing, more = e.ctrlKey || e.metaKey;
  press = { one, x: e.clientX, y: e.clientY, top: room.scrollTop, more, was: new Set(chosen), id: e.pointerId };
  if (one) {
    if (e.shiftKey && anchor) { const all = visible(), [a, b] = [all.indexOf(anchor), all.indexOf(one)].sort((x, y) => x - y); clear(); all.slice(a, b + 1).forEach(o => choose(o)); }
    else if (more) { choose(one, !chosen.has(one)); anchor = one; }
    else if (!chosen.has(one)) { clear(); choose(one); anchor = one; }
  } else if (!more) clear();
});
addEventListener('pointermove', e => {
  if (!press) return hover(e);
  const dx = e.clientX - press.x, dy = e.clientY - press.y;
  if (!press.moving && Math.hypot(dx, dy) < 6) return;
  if (!press.moving) { press.moving = true; room.setPointerCapture?.(press.id); if (press.one && here.path) pick(); }
  if (press.one && here.path) return carry(e);
  if (press.one) return;
  const y0 = press.y + press.top, y1 = e.clientY + room.scrollTop, box = { l: Math.min(press.x, e.clientX), r: Math.max(press.x, e.clientX), t: Math.min(y0, y1), b: Math.max(y0, y1) };
  if (!lasso.parentNode.isSameNode(floor)) floor.append(lasso);
  lasso.hidden = false; lasso.style.cssText = `left:${box.l}px;top:${box.t}px;width:${box.r - box.l}px;height:${box.b - box.t}px`;
  for (const one of visible()) { const { x, y } = one.slot, hit = x < box.r && x + 128 > box.l && y + 20 < box.b && y + here.tall - 30 > box.t; if (chosen.has(one) !== (hit || press.more && press.was.has(one))) choose(one, !chosen.has(one)); }
  if (e.clientY > innerHeight - 40) room.scrollTop += 14; else if (e.clientY < 60) room.scrollTop -= 14;
});
addEventListener('pointerup', e => {
  const was = press; press = null; lasso.hidden = true;
  if (!was) return;
  if (was.moving && was.held) return drop(e, was);
  if (was.one && !was.moving && !was.more && !e.shiftKey && chosen.size > 1) only(was.one);
});
floor.addEventListener('dblclick', e => { const one = e.target.closest('.thing')?.thing; if (one && !e.target.isContentEditable) open(one); });

// A folder lifts its front a little when you are over it.
let above = null;
function hover(e) {
  const one = e.target.closest?.('.art')?.parentNode.thing ?? null;
  if (one === above) return;
  if (above?.folder) above.body.go({ open: 0 }, { stiff: 260, loose: .6 });
  above = one;
  if (one?.folder && one.item.full !== false) one.body.go({ open: .34 }, { stiff: 320, loose: .45 });
}

// ---- carrying things into a folder
function pick() { if (press.one.folder) press.icon = paint(worn(press.one.item), 112); press.held = visible().filter(one => chosen.has(one)); for (const one of press.held) { one.held = true; one.show(); one.el.classList.add('held'); } }
function carry(e) {
  if (e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight) return away();
  press.held.forEach((one, i) => { const n = Math.min(i, 5); one.body.go({ x: e.clientX - 64 + n * 7, y: e.clientY + room.scrollTop - 74 - n * 6, s: .62, o: i > 5 ? 0 : 1 }, { stiff: 520 - n * 60, loose: .78 }); });
  const under = document.elementsFromPoint(e.clientX, e.clientY), one = under.map(el => el.closest?.('.thing')?.thing).find(o => o?.item.dir && !o.held) ?? null, crumb = under.find(el => el.path != null && el.closest('#crumbs')) ?? null;
  if (press.into !== one) { if (press.into) press.into.body.go({ open: 0, s: 1 }, { stiff: 300, loose: .5 }); press.into = one; one?.body.go({ open: 1.05, s: 1.1 }, { stiff: 340, loose: .42 }); }
  if (press.crumb !== crumb) { press.crumb?.classList.remove('over'); press.crumb = crumb; crumb?.classList.add('over'); }
  if (e.clientY > innerHeight - 50) room.scrollTop += 10; else if (e.clientY < 70 && !crumb) room.scrollTop -= 10;
}
/** Out of the window: from here the system carries them, to the desktop or into another program. */
let out = null;
async function away() {
  const { held, icon, id, into, crumb } = press;
  press = null; try { room.releasePointerCapture(id); } catch { /* It was let go already. */ }
  crumb?.classList.remove('over'); into?.body.go({ open: 0, s: 1 }, { stiff: 300, loose: .5 });
  for (const one of held) { one.held = false; one.body.go({ ...one.slot, s: .9, o: .35 }, { stiff: 200, loose: .8 }); }
  out = { held, into: null }; const known = familiar();
  try {
    const pairs = await invoke('pull', { paths: held.map(one => one.item.path), png: await icon ?? null });
    if (pairs.length) { told('It’s on your desktop.', () => invoke('put_back', { pairs })); await settle(known, pairs); }
  } catch (why) { say(t(why)); }
  out = null;
  for (const one of held) { one.el?.classList.remove('held'); one.body.go({ ...one.slot, s: 1, o: 1 }, { stiff: 200, loose: .7 }); }
  refresh();
}
const beneath = ({ x, y }) => document.elementsFromPoint(x / devicePixelRatio, y / devicePixelRatio).map(el => el.closest?.('.thing')?.thing).find(o => o?.item.dir && !out?.held.includes(o)) ?? null;
let mouthful = null;
const over = one => { if (one === mouthful) return; mouthful?.body.go({ open: 0, s: 1 }, { stiff: 300, loose: .5 }); mouthful = one; one?.body.go({ open: 1.05, s: 1.1 }, { stiff: 340, loose: .42 }); };
listen('tauri://drag-over', ({ payload }) => over(beneath(payload.position)));
listen('tauri://drag-leave', () => over(null));
// Things from other programs, or your own that came back.
listen('tauri://drag-drop', ({ payload }) => {
  const paths = payload.paths ?? [], into = beneath(payload.position), to = into?.item.path ?? here?.path; over(null);
  if (!to || !paths.length || out && !into) return;
  bring(out ? 'move_to' : 'copy', paths, to).then(refresh, why => say(t(why)));
});

/** Moves or copies, and offers to undo it. */
async function bring(how, paths, to, text = how === 'copy' ? 'Copied.' : 'Moved.') {
  const known = familiar();
  const slow = setTimeout(() => say(t(how === 'copy' ? 'Copying…' : 'Moving…'), true), 500), { pairs, trouble } = await invoke(how, { paths, to }).finally(() => clearTimeout(slow));
  if (to === start.desktop) settle(known, pairs);
  if (pairs.length) told(text, how === 'copy' ? () => invoke('trash', { paths: pairs.map(p => p[1]) }) : () => invoke('put_back', { pairs }), !!trouble);
  if (trouble) say(t(trouble));
  return { pairs, trouble };
}
async function drop(e, { held, into, crumb }) {
  crumb?.classList.remove('over');
  for (const one of held) one.held = false;
  const back = () => { for (const one of held) { one.el?.classList.remove('held'); one.body.go({ ...one.slot, s: 1, o: 1 }, { stiff: 200, loose: .7 }); } };
  const to = into?.item.path ?? crumb?.path;
  if (!to || to === here.path) return back();
  const paths = held.map(one => one.item.path), copying = e.ctrlKey;
  if (into) {
    // One after the other they fall in, and it closes with a little jump.
    held.forEach((one, i) => one.body.go({ x: into.slot.x, y: into.slot.y + 6, s: .1, o: 0 }, { wait: Math.min(i, 8) * 45, stiff: 260, loose: .95 }));
    pause(170 + Math.min(held.length, 8) * 45).then(() => { into.body.v.s = -3; into.item.full = true; into.body.go({ open: 0, s: 1 }, { stiff: 360, loose: .38 }); });
  } else held.forEach(one => one.body.go({ s: .1, o: 0 }, { stiff: 260, loose: 1 }));
  try {
    const [done] = await Promise.all([bring(copying ? 'copy' : 'move_to', paths, to), pause(420)]);
    if (copying || done.trouble) back();
    await refresh();
    if (into?.el) { const at = into; invoke('peek', { path: to }).then(p => { at.folder?.fill(p.full, p.pictures.map(picture)); at.folder?.draw(); }); }
  } catch (why) { back(); say(t(why)); }
}

// ---- making it yours
async function yours(one) {
  if (!$('look').hidden || !one.item.dir || !one.folder) return;
  const { folder, item } = one, from = one.art, art = one.el.querySelector('.art'), was = { icon: worn(item).icon, color: worn(item).color };
  art.style.visibility = 'hidden'; clear();
  const { look: chosenLook, land } = await dress(folder, from, was, item.name);
  if (chosenLook) keep(item, chosenLook);
  await land(one.art ?? from);
  art.append(folder.el); art.style.visibility = ''; folder.draw(0, 1);
  one.body.at.open = 0; one.body.v.s = -2; one.body.go({ s: 1, open: 0 }, { stiff: 380, loose: .4 });
}
async function dressHero() {
  // While it still flies here, a click was meant for something else.
  if (!$('look').hidden || !stage || busy || performance.now() - stage.born < 450) return;
  const { folder, body } = stage, from = folder.el.getBoundingClientRect(), mine = stage, was = folder.look;
  body.end();
  const { look: chosenLook, land } = await dress(folder, from, was, here.name);
  if (chosenLook) keep(here, chosenLook);
  const { at } = mine;
  await land({ x: at.x, y: at.y - room.scrollTop, width: at.size, height: at.size * 118 / 128, open: .42 });
  hero.append(folder.el); folder.el.style.cssText = 'width:128px;height:118px;transform-origin:0 0';
  body.put({ x: at.x, y: at.y, s: at.size / 128, o: 1, open: .42, pop: 1 });
}
function keep(thing, look) {
  // An icon it would get anyway isn't kept, so it still follows the name.
  thing.look = { icon: look.icon === guess(thing.name) ? undefined : look.icon, color: look.color };
  // The system gets a picture of it too, so it looks the same everywhere else.
  wear(thing, look);
}
const wear = async (item, look = worn(item), bare = !look.icon && !look.color) => { try { await invoke('wear', { path: item.path, look: item.look ?? {}, png: bare ? null : await paint(look) }); } catch { /* It still wears it in here. */ } };
/** What goes to the desktop looks there like it looks here, also when nobody chose anything for it. */
async function settle(known, pairs) { for (const [from, to] of pairs) { const item = known.find(i => i.path === from); if (item?.dir) await wear({ ...item, path: to, name: to.split(/[\\/]/).pop() }, undefined, false); } }
const familiar = () => [...here.things.map(one => one.item), ...board.items ?? []];
async function paint(look, size = 256) {
  const folder = new Folder(look), svg = folder.el; svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); svg.setAttribute('viewBox', '-4 -9 128 128'); svg.setAttribute('width', size); svg.setAttribute('height', size);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)); await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(img, 0, 0, size, size);
  return c.toDataURL('image/png').split(',')[1];
}

// ---- names
async function make() {
  if (!here.path) return;
  try { const path = await invoke('make', { path: here.path, name: t('New folder') }); await refresh(); const one = here.things.find(o => o.item.path === path); if (one) { only(one); await pause(260); rename(one, true); } } catch (why) { say(t(why)); }
}
function rename(one, isNew) {
  if (!one?.el || !here.path || one.item.fixed) return;
  const el = one.el.querySelector('.name'), was = one.item.name, dot = one.item.dir ? -1 : was.lastIndexOf('.');
  el.textContent = was; el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.focus();
  const range = document.createRange(); range.setStart(el.firstChild, 0); range.setEnd(el.firstChild, dot > 0 ? dot : was.length); getSelection().removeAllRanges(); getSelection().addRange(range);
  let over = false;
  const done = async keepIt => {
    if (over) return; over = true;
    const name = el.textContent.replace(/\n/g, '').trim();
    el.removeAttribute('contenteditable'); el.textContent = keepIt && name ? name : was; room.focus({ preventScroll: true }); getSelection().removeAllRanges();
    if (!keepIt || !name || name === was) return one.folder?.wear(worn(one.item));
    try {
      const old = one.item.path, path = await invoke('rename', { path: old, name });
      const before = one.item; one.item = { ...one.item, name, path };
      // A folder made in here looks the same everywhere from the start, and one with a look keeps up with its name.
      if (one.item.dir && (isNew ? worn(one.item).icon : one.item.look)) wear(one.item);
      if (!isNew) told('Moved.', async () => { await invoke('put_back', { pairs: [[old, path]] }); if (before.look) wear(before); }, true);
      refresh();
    } catch (why) { el.textContent = was; one.folder?.wear(worn(one.item)); shake(one); say(t(why)); }
  };
  // The icon follows the name while you are still typing it.
  el.oninput = () => { if (one.folder && !one.item.look?.icon) { const icon = guess(el.textContent); if (icon !== one.folder.look.icon) { one.folder.wear({ ...one.folder.look, icon }); one.body.at.pop = .2; one.body.go({ pop: 1 }, { stiff: 420, loose: .42 }); } } };
  el.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') done(false); };
  el.onblur = () => done(true);
}

// ---- what you can do with it
const picked = () => visible().filter(one => chosen.has(one));
const hold = cut => { if (!here.path || !chosen.size) return; board = { cut, paths: picked().map(one => one.item.path), items: picked().map(one => one.item) }; for (const one of here.things) one.el?.classList.toggle('cut', cut && chosen.has(one)); invoke('hold', board).catch(() => {}); };
async function paste() {
  if (!here.path) return;
  try {
    const use = await invoke('held').catch(() => board);
    if (!use.paths.length) return;
    await bring(use.cut ? 'move_to' : 'copy', use.paths, here.path);
    if (use.cut) { board = { cut: false, paths: [] }; invoke('hold', board); }
    refresh();
  } catch (why) { say(t(why)); }
}
async function toDesktop() {
  const all = picked();
  all.forEach((one, i) => one.body.go({ y: one.slot.y - 70, s: .5, o: 0 }, { wait: Math.min(i, 10) * 25, stiff: 200, loose: .9 }));
  const back = () => all.forEach(one => one.body.go({ ...one.slot, s: 1, o: 1 }));
  try { const [done] = await Promise.all([bring('move_to', all.map(one => one.item.path), start.desktop, 'It’s on your desktop.'), pause(260)]); if (done.trouble) back(); refresh(); } catch (why) { back(); say(t(why)); }
}
async function bin() {
  const all = picked(), paths = all.map(one => one.item.path);
  if (!paths.length || !here.path) return;
  all.forEach((one, i) => one.body.go({ y: one.slot.y + 260, s: .4, o: 0 }, { wait: Math.min(i, 10) * 25, stiff: 120, loose: 1 }));
  try { await invoke('trash', { paths }); told('Thrown away.', () => invoke('restore', { paths })); await pause(260); refresh(); } catch (why) { all.forEach(one => one.body.go({ ...one.slot, s: 1, o: 1 })); say(t(why)); }
}
let undo = null, quiet;
const say = (text, stays) => { toast.textContent = text; toast.classList.add('on'); clearTimeout(quiet); if (!stays) quiet = setTimeout(() => toast.classList.remove('on'), 3600); };
function told(text, back, silent) {
  undo = async () => { undo = null; try { await back(); say(t('Undone.')); refresh(); } catch (why) { say(t(why)); } };
  if (silent) return;
  say(t(text)); const b = document.createElement('button'); b.textContent = t('Undo'); b.onclick = () => undo?.(); toast.append(b);
}
const close = () => { menu.hidden = true; };
function offer(e, one) {
  const choices = one ? [['Open', () => open(one)], one.item.dir && ['Make it yours', () => yours(one)], ...(here.path && !one.item.fixed ? [['Rename', () => rename(one)], ['Copy', () => hold(false)], ['Cut', () => hold(true)], start.desktop && here.path !== start.desktop && ['Put on the desktop', toDesktop], ['Throw away', bin]] : [])] : here.path ? [['Make a folder.', make], ['Paste', paste]] : [];
  if (!choices.length) return;
  menu.replaceChildren(...choices.filter(Boolean).map(([text, go]) => { const b = document.createElement('button'); b.textContent = t(text).replace(/\.$/, ''); b.onclick = () => { close(); go(); }; return b; }));
  menu.hidden = true; void menu.offsetWidth; menu.hidden = false;
  const { offsetWidth: w, offsetHeight: h } = menu, left = e.clientX + w > innerWidth - 10, high = e.clientY + h > innerHeight - 10;
  menu.style.left = (left ? e.clientX - w : e.clientX) + 'px'; menu.style.top = Math.max(10, high ? e.clientY - h : e.clientY) + 'px'; menu.style.transformOrigin = `${left ? '100%' : 0} ${high ? '100%' : 0}`;
}
addEventListener('contextmenu', e => {
  e.preventDefault();
  if (!$('look').hidden) return;
  if (e.target.closest('#hero')) return void dressHero();
  const one = e.target.closest('.thing')?.thing;
  if (one && !chosen.has(one)) only(one); else if (!one) clear();
  offer(e, one);
});
addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) close(); }, true);

addEventListener('keydown', e => {
  if (!$('look').hidden || e.target.isContentEditable) return;
  const cmd = e.ctrlKey || e.metaKey, all = visible(), one = picked()[0], at = all.indexOf(anchor && chosen.has(anchor) ? anchor : one);
  const step = n => { e.preventDefault(); only(all[clamp(at < 0 ? 0 : at + n, 0, all.length - 1)]); };
  if (!menu.hidden && e.key === 'Escape') return close();
  if (cmd && e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); return make(); }
  if (cmd) { const go = { a: () => all.forEach(o => choose(o)), c: () => hold(false), x: () => hold(true), v: paste, z: () => undo?.() }[e.key.toLowerCase()]; if (go) { e.preventDefault(); go(); } return; }
  if (e.altKey) { if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); up(); } return; }
  if (e.key === 'ArrowRight') return step(1); if (e.key === 'ArrowLeft') return step(-1); if (e.key === 'ArrowDown') return step(here.columns); if (e.key === 'ArrowUp') return step(-here.columns);
  if (e.key === 'Enter') { e.preventDefault(); if (one) return open(one); if (query && all[0]) return open(all[0]); return; }
  if (e.key === 'F2') return rename(one); if (e.key === 'Delete') return bin(); if (e.key === 'F5') return refresh();
  if (e.key === 'Escape') { if (query) { query = ''; return search(); } return clear(); }
  if (e.key === 'Backspace') { e.preventDefault(); if (query) { query = [...query].slice(0, -1).join(''); return search(); } return up(); }
  if (e.key.length === 1 && !(e.key === ' ' && !query)) { e.preventDefault(); query += e.key; search(); }
});
addEventListener('mouseup', e => { if (e.button === 3) up(); });
addEventListener('resize', () => { if (!here) return; stage?.home(); big(); arrange(); });
for (const b of document.querySelectorAll('[data-win]')) b.onclick = () => window.__TAURI__.window.getCurrentWindow()[b.dataset.win === 'toggle_maximize' ? 'toggleMaximize' : b.dataset.win]();

await document.fonts.load('600 40px Hanken');
await visit(start.open ?? '', { quiet: true });
invoke('shown');
window.app = { visit, open, yours, make, get here() { return here; } };
