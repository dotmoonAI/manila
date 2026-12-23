// The room: a folder's name in very big letters, and what came out of it.
import { Body, clamp, mix, pause, still, tween } from './spring.js';
import { color as tint, Folder, HUES, ink, PLAIN } from './folder.js';
import { drawn } from './drawer.js';
import { deep, flood, topple, paint as css, same, stand } from './flood.js';
import { sheet } from './paper.js';
import { find as fits, guess } from './icons.js';
import { dress } from './look.js';
import { arrive, mark, swallow } from './mark.js';
import { about } from './open.js';
import { thrower } from './throw.js';
import { count, speak, t } from './words.js';

const { invoke, convertFileSrc } = window.__TAURI__.core, { listen } = window.__TAURI__.event;
const $ = id => document.getElementById(id), room = $('room'), floor = $('floor'), title = $('title'), says = $('says'), hero = $('hero'), crumbs = $('crumbs'), menu = $('menu'), toast = $('toast');
// On a phone the same page is touched instead of clicked. `hand` is what knows how.
const phone = window.PHONE, SAFE = phone?.top ?? 0, LOW = phone?.low ?? 0; let hand = null;
const PICTURES = new Set((phone ? 'png jpg jpeg gif webp bmp heic heif avif' : 'png jpg jpeg gif webp bmp ico tif tiff').split(' '));
const start = await invoke('start');
speak(start.portuguese);
let sort = start.settings.sort || 'folders', here = null, query = '', chosen = new Set(), anchor = null, board = { cut: false, paths: [] }, busy = false;
const seen = new Map(), home = new Map();

// ---- one thing in a folder
const picture = item => { const at = convertFileSrc(item.path, 'thumb'); return at.startsWith('data:') ? at : at + '?' + item.time; };
const worn = ({ look = {}, name }) => ({ icon: look?.icon ?? guess(name), color: look?.color });
const inked = color => ink(color ?? PLAIN, true);
class Thing {
  constructor(item, layer) {
    this.item = item; this.layer = layer; this.slot = { x: 0, y: 0 }; this.gone = false;
    this.body = new Body({ x: 0, y: 0, s: 1, o: 1, r: 0, q: 0, open: 0, pop: 1 }, a => this.draw(a));
  }
  draw(a) {
    if (!this.el) return;
    this.el.style.transform = `translate(${a.x}px,${a.y}px) scale(${Math.max(0, a.s)}) rotate(${a.r}deg)`;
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
      const kind = item.name.includes('.') ? item.name.split('.').pop().toLowerCase() : '', plain = () => sheet(kind, item.size ? () => invoke('lines', { path: item.path }).catch(() => null) : null);
      if (PICTURES.has(kind)) { const img = new Image(); img.className = 'tile'; img.draggable = false; img.decoding = 'async'; img.src = picture(item); img.onerror = () => img.replaceWith(plain()); art.append(img); } else art.append(plain());
    }
    el.append(art, name);
    el.classList.toggle('on', chosen.has(this)); el.classList.toggle('cut', board.cut && board.paths.includes(item.path));
    this.layer.el.append(el);
    this.draw(this.body.at);
  }
  hide() { this.el?.remove(); this.el = this.folder = null; this.moves = ''; }
  wear() { this.folder?.wear(worn(this.item)); }
  get art() { return this.el?.querySelector('.art').getBoundingClientRect(); }
}
/** One of the big folders in the drawer. */
class Band extends Thing {
  band = true;
  draw(a) { if (a.x >= 0) this.flying = false; this.parts?.draw(a.y, a.open, this.layer.drop ?? 80, a.q, this.flying ? a.x : 0, this.flying ? 0 : a.x); }
  show() {
    if (this.el) return;
    const { item, layer } = this, i = layer.things.indexOf(this);
    this.parts = drawn(item.name, .52 + i * .37 % .46, picture);
    this.el = this.parts.el; this.el.thing = this;
    this.wear();
    // Not while they are still flying in: then all of the computer's time is for the animation.
    if (item.full !== false) pause(this.flying ? 1500 : 0).then(() => this.parts && invoke('peek', { path: item.path })).then(p => { if (!p) return; item.full = p.full; this.parts?.paper(p.pictures); }, () => {});
    // They stand in front of each other in their own order.
    layer.el.insertBefore(this.el, layer.things.slice(i + 1).find(o => o.el)?.el ?? null);
    this.size(); this.draw(this.body.at);
  }
  hide() { this.el?.remove(); this.el = this.parts = null; }
  wear() { this.parts?.wear(worn(this.item)); }
  size() { if (this.el) { const { layer } = this; this.el.style.setProperty('--high', layer.tall - 13 + 'px'); this.el.style.setProperty('--drop', (layer.drop ?? 80) + 'px'); this.el.style.setProperty('--long', (query ? layer.tall - 13 : innerHeight) + 'px'); this.el.classList.toggle('loose', !!query); } }
  /** The icon, as if it were a folder of its own. */
  get art() { const r = this.parts?.icon.getBoundingClientRect(); return r && { x: r.x, y: r.y, width: r.width, height: r.height }; }
  /** What you see of its front. */
  get front() { const r = this.parts.art.getBoundingClientRect(); return { x: 0, y: r.y, width: innerWidth, height: r.height }; }
}
let raised = null, lens = null;
const inDrawer = () => here.order.filter(one => one.band && !one.gone), DRAWER = 96 + SAFE;
const water = { stiff: 210, loose: 1 };
/** Your hand moves through the drawer: what is under it opens, and the ones beside it already a bit. `at` counts in folders, and nothing is open without it. */
function through(at) {
  if (!here || here.path || query || at === lens) return;
  lens = at;
  const bands = inDrawer(), near = at == null ? null : bands[Math.round(at)] ?? null;
  raised = near;
  if (performance.now() - arrived > 650) shelve(water);
}
const raise = one => through(one ? inDrawer().indexOf(one) : null);
const under = y => clamp((y + room.scrollTop - DRAWER) / here.tall - .5, 0, inDrawer().length - 1);
function shelve(go = { stiff: 190, loose: .78 }) {
  const layer = here, bands = inDrawer(), n = Math.max(1, bands.length), top = query ? HEAD.top + HEAD.high + 104 : DRAWER;
  layer.columns = 1; layer.tall = query ? 104 : Math.max(62, (innerHeight - LOW - top) / n);
  const up = lens != null && !query, drop = layer.drop = clamp(layer.tall * .95, 70, 120), least = up ? layer.tall - drop / Math.max(2, n - 1) : layer.tall;
  let y = top;
  bands.forEach((one, i) => {
    const k = up ? clamp(1 - Math.abs(lens - i)) : 0, w = k * k * (3 - 2 * k);
    one.slot = { x: 0, y }; y += mix(least, layer.tall + drop, w); one.size();
    if (go) one.body.go({ ...one.slot, o: 1, q: mix(least - layer.tall, 0, w) / 2, open: w }, go);
  });
  for (const one of layer.order) if (one.band && one.gone) { one.slot = { x: 0, y: innerHeight + 80 }; one.body.go({ ...one.slot, open: 0 }, { stiff: 210, loose: .95 }); }
  return !query ? top + n * layer.tall : bands.length ? y : HEAD.top + HEAD.high + 36;
}

// ---- where everything goes
const W = () => floor.clientWidth, pad = () => parseFloat(getComputedStyle(says).left);
const HEAD = { top: 86 + SAFE };
function shape(layer) {
  const w = W() - 2 * pad();
  layer.columns = Math.max(1, Math.floor((w + 16) / 156)); layer.wide = (w + 16) / layer.columns; layer.tall = 182;
  layer.first = HEAD.top + HEAD.high + 96;
}
function arrange(layer = here, go = { stiff: 190, loose: .8 }) {
  shape(layer);
  let n = 0, tall = layer.tall;
  if (!layer.path) { const end = shelve(go); const deeper = layer.order.some(one => !one.band); if (!deeper) { layer.shown = layer.order.filter(one => !one.gone).length; floor.style.height = (query ? end + 60 : Math.max(innerHeight, end)) + 'px'; return look(); } shape(layer); layer.first = end + 60; }
  for (const one of layer.order) {
    if (one.gone || one.band) continue;
    one.slot = { x: pad() + (n % layer.columns) * layer.wide, y: layer.first + Math.floor(n / layer.columns) * layer.tall }; n++;
    if (one.el) one.el.style.width = layer.wide - 16 + 'px';
    if (go && !one.held) { if (one.el || near(one.slot.y)) { one.body.go({ ...one.slot, s: 1, o: 1, r: 0 }, go); } else one.body.put({ ...one.slot, s: 1, o: 1 }); }
  }
  layer.shown = n + (layer.path ? 0 : layer.order.filter(one => one.band && !one.gone).length);
  floor.style.height = layer.first + Math.ceil(n / layer.columns) * layer.tall + 60 + LOW + 'px';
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
function call(text, asking = false, flies = false) {
  if (title.dataset.text === text && !asking) return big();
  title.dataset.text = text;
  const span = document.createElement('span'); span.textContent = text; if (asking) span.className = 'q';
  title.replaceChildren(span);
  if (flies) { title.style.opacity = 1; title.style.filter = ''; } else if (!asking) tween(560, k => { title.style.opacity = k; title.style.filter = k > .98 ? '' : `blur(${(1 - k) * 18}px)`; });
  big();
}
function sentence() {
  const own = !query && hand?.says(); if (own) return says.replaceChildren(...own);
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
  document.body.classList.toggle('home', !here.path); crumbs.replaceChildren(...here.parts.map(part => { const b = document.createElement('button'); b.textContent = part.path ? part.name : t('Your stuff'); b.path = part.path; b.tabIndex = -1; b.onclick = () => visit(part.path); return b; }));
}

// ---- going in and out
const fresh = data => {
  const layer = { ...data, el: document.createElement('div') };
  layer.el.className = 'layer';
  layer.tone = deep(data.look?.color ?? data.parts.findLast(part => part.color)?.color);
  layer.things = data.items.map(item => data.path ? new Thing(item, layer) : new Band(item, layer));
  layer.order = layer.things;
  return layer;
};
const ground = color => document.documentElement.style.setProperty('--ground', css(color)), words = color => stand(document.documentElement, color, '--head');
let arrived = 0;
async function visit(path, { from = null, quiet = false } = {}) {
  if (busy) return;
  busy = true;
  let data;
  try { data = await invoke('list', { path }); if (!path) for (const item of data.items) home.set(item.path, item.name); } catch (why) { busy = false; if (from) shake(from); return void say(t(why)); }
  if (here) seen.set(here.path, room.scrollTop);
  const old = here, was = stage, scrolled = room.scrollTop, out = old && old.path !== path && old.path.startsWith(path) ? old.parts[old.parts.findIndex(p => p.path === path) + 1]?.path : null, inn = out != null;
  const door = from?.art, wide = from?.band && from.front, spoken = from?.band && from.parts.text.getBoundingClientRect(), mouthWas = old && mouth(), leaving = title.getBoundingClientRect(), called = title.textContent;
  close(); clear(); query = ''; hand?.show(); document.body.classList.remove('asks'); raised = lens = null; arrived = performance.now(); setTimeout(() => here && !here.path && lens != null && shelve(water), 700);
  here = fresh(data);
  here.order = sorted(here.things);
  floor.append(here.el);
  // The old room stays where it is on the screen while the new one starts at its own height.
  const down = inn ? seen.get(path) ?? 0 : 0;
  if (old) { old.el.classList.add('old'); old.el.style.transform = `translateY(${down - scrolled}px)`; }
  stage = null;
  const change = old && !same(old.tone, here.tone), swells = from && (change || from.band);
  let lifted = null;
  if (from && !from.band) { lifted = from.folder; from.folder = null; from.el.querySelector('.art').replaceChildren(); }
  call(path ? data.name : t('Your stuff'), false, !!spoken);
  if (path) lead(lifted ?? new Folder(worn(data)), door);
  arrange(here, null);
  room.scrollTop = down;
  trail(); sentence();
  says.style.opacity = 0; tween(420, k => { says.style.opacity = k; }, { wait: swells ? 330 : 120 });
  const lands = inn ? here.things.find(one => one.item.path === out) : null, center = inn ? lands?.slot ?? { x: innerWidth / 2, y: down + 300 } : mouth();
  if (lands?.band) lands.show();

  // The color of the room comes out of the folder you open, and goes back into the one you leave.
  const swell = swells, own = c => c ?? PLAIN, dark = room => room[0] < .01, skin = (item, room) => dark(room) ? room : own(worn(item).color), white = swell && wide && dark(here.tone);
  const gone = () => { for (const one of old?.order ?? []) one.body.end(); old?.el.remove(); };
  // What is behind it goes in the same moment, or you would see it once more.
  if (swell) flood(floor, down, { from: wide || door, wide: !!wide, small: skin(from.item, here.tone), big: here.tone, tint: from.band && !white ? color => { if (from.parts) from.parts.face.style.background = color; } : undefined }).then(el => { document.documentElement.classList.remove('fade'); ground(here.tone); gone(); el.remove(); });
  else if (lands && change) {
    const at = lands.band ? { x: 0, y: lands.slot.y - down + 13, width: innerWidth, height: here.tall - 13 } : { x: lands.slot.x, y: lands.slot.y - down, width: 128, height: 118 };
    flood(floor, down, { from: at, wide: !!lands.band, small: skin(lands.item, old.tone), big: old.tone, out: true, ms: 560 }).then(el => el.remove());
    ground(here.tone);
  } else { document.documentElement.classList.toggle('fade', !!old); ground(here.tone); }
  if (white) topple(floor, down, wide, own(worn(from.item).color));
  words(here.tone);
  if (old) { old.el.style.zIndex = lands && change ? 3 : ''; here.el.style.zIndex = swell ? 3 : ''; }

  let n = 0, plate;
  for (const one of here.order) {
    if (one.band) {
      // From wherever they went, back into the drawer.
      const low = !lands || one.slot.y > lands.slot.y;
      // When Manilla opens they shoot in from the left, one after the other, with their paper still flying.
      if (quiet) { one.flying = true; one.body.put({ ...one.slot, x: -innerWidth * 1.15, open: 1.1 }); one.body.go({ ...one.slot, open: 0 }, { wait: 60 + n++ * 62, stiff: 105, loose: .6 }); continue; }
      // A white one comes up from below too, and catches the folder you come out of.
      const rises = one === lands && !change; if (one === lands) { one.body.put({ ...one.slot, open: 0 }); plate = one.parts.text.getBoundingClientRect(); }
      one.body.put(one === lands ? { ...one.slot, y: rises ? innerHeight + 30 : one.slot.y, open: rises ? .8 : 0 } : { ...one.slot, y: low ? innerHeight + 60 + n * 30 : -innerHeight * .3 - 200, open: 0 });
      if (one !== lands || rises) one.body.go({ ...one.slot, open: 0 }, { wait: rises ? 0 : 90, stiff: rises ? 210 : 170, loose: .8 }); n++;
    }
    else if (!near(one.slot.y, 100)) one.body.put({ ...one.slot, s: 1, o: 1 });
    else if (quiet) { one.body.put({ ...one.slot, s: .8, o: 0 }); one.body.go({ s: 1, o: 1 }, { wait: 60 + n++ * 22, stiff: 260, loose: .62 }); }
    else if (inn) { const dx = one.slot.x - center.x, dy = one.slot.y - center.y, far = Math.hypot(dx, dy) || 1; one.body.put({ x: one.slot.x + dx / far * 150, y: one.slot.y + dy / far * 150, s: 1.08, o: 0 }); one.body.go({ ...one.slot, s: 1, o: 1 }, { wait: 40 + far * .08, stiff: 170, loose: .82 }); }
    else { one.body.put({ ...center, s: .16, o: 0, r: Math.random() * 50 - 25 }); one.body.go({ ...one.slot, s: 1, o: 1, r: 0 }, { wait: (swell ? 240 : 130) + n++ * 17, stiff: 150, loose: .72 }); }
  }
  look();
  if (spoken) speakFrom(spoken, worn(from.item).color);
  if (lands?.band) goHome(lands, leaving, called, plate);
  if (old) {
    const spot = from?.slot;
    for (const one of old.order) {
      if (!one.el) continue;
      if (one.band) { if (one === from) one.body.go({ open: 1 }, { stiff: 260, loose: .8 }); else one.body.go({ y: one.slot.y < (spot?.y ?? 0) ? one.slot.y - innerHeight * .8 : one.slot.y + innerHeight }, { stiff: 120, loose: .95 }); }
      else if (from) { const dx = one.slot.x - spot.x, dy = one.slot.y - spot.y, far = Math.hypot(dx, dy) || 1; one.body.go(one === from ? { o: 0 } : { x: one.slot.x + dx / far * 260, y: one.slot.y + dy / far * 260, o: 0, s: 1.05, r: dx / far * 24 }, { stiff: 150, loose: .95 }); }
      else if (inn && mouthWas) one.body.go({ x: mouthWas.x, y: mouthWas.y, s: .1, o: 0, r: Math.random() * 60 - 30 }, { wait: Math.random() * 60, stiff: 200, loose: .95 });
      else one.body.go({ o: 0, s: .9 }, { stiff: 220, loose: 1 });
    }
    if (was) {
      was.folder.el.onclick = was.folder.el.onpointerenter = was.folder.el.onpointerleave = null;
      if (lands) {
        // The folder you leave flies back to its own place, and closes.
        lands.show(); was.body.put({ y: was.body.at.y + down - scrolled });
        if (lands.band) { const r = lands.parts.icon.getBoundingClientRect(); lands.parts.icon.style.opacity = 0; const swap = { duration: still.matches ? 0 : 150, delay: still.matches ? 0 : change ? 545 : 290, fill: 'forwards' }; was.folder.el.animate({ opacity: [1, 0] }, swap); lands.parts.icon.animate({ opacity: [0, 1] }, swap); was.body.go({ x: r.x, y: lands.slot.y + 13 + (here.tall - 13 - r.height) / 2, s: r.width / 128, open: 0 }, { stiff: 170, loose: .82, then: () => { if (lands.parts) lands.parts.icon.style.opacity = ''; was.folder.el.remove(); } }); }
        else { const art = lands.el.querySelector('.art'); art.style.visibility = 'hidden'; was.body.go({ x: lands.slot.x, y: lands.slot.y, s: 1, open: 0 }, { stiff: 170, loose: .74, then: () => { art.style.visibility = ''; was.folder.el.remove(); } }); }
      } else was.body.go({ o: 0, y: was.body.at.y - 30 }, { stiff: 260, loose: 1, then: () => was.folder.el.remove() });
    }
    if (!swell) setTimeout(gone, 750);
  }
  invoke('watch', { path }).catch(() => {});
  setTimeout(() => { busy = false; }, 180);
}
const glide = { duration: 640, easing: 'cubic-bezier(.3,1.02,.3,1)', fill: 'backwards' };
/** The name on the drawer becomes the name of the room. It is the same word, so it just goes there. */
function speakFrom(r, color) {
  if (still.matches) return;
  const to = title.getBoundingClientRect(), k = r.height / to.height, end = title.style.transform || 'none';
  title.animate([{ transform: `translate(${r.x - to.x}px,${r.y + r.height / 2 - to.y - to.height / 2}px) scale(${k})`, color: inked(color) }, { color: 'var(--fg)', offset: .45 }, { transform: end, color: 'var(--fg)' }], glide);
}
/** And back. */
function goHome(band, from, text, to) {
  if (still.matches) return;
  const { text: name } = band.parts, ghost = document.createElement('div');
  ghost.className = 'ghost'; ghost.textContent = text; ghost.style.cssText = `left:${to.x}px;top:${to.y}px;font-size:${getComputedStyle(name).fontSize}`; name.style.opacity = 0; document.body.append(ghost);
  ghost.animate([{ transform: `translate(${from.x - to.x}px,${from.y + from.height / 2 - to.y - to.height / 2}px) scale(${from.height / to.height})`, color: getComputedStyle(title).color }, { transform: 'none', color: inked(worn(band.item).color) }], glide).finished.finally(() => { name.style.opacity = ''; ghost.remove(); });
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
    if (!one) { const made = layer.path ? new Thing(item, layer) : new Band(item, layer); made.isNew = true; return made; }
    const changed = one.item.time !== item.time && !item.dir; one.item = item; if (changed) one.hide(); else one.wear();
    return one;
  });
  for (const one of old.values()) { chosen.delete(one); if (one.el) { one.body.go({ s: .3, o: 0 }, { stiff: 260, loose: 1, then: () => one.hide() }); } }
  layer.order = sorted(layer.things);
  arrange();
  for (const one of layer.things) if (one.isNew) { one.isNew = false; one.body.put({ ...one.slot, s: .2, o: 0 }); one.show(); one.body.go({ s: 1, o: 1 }, { stiff: 300, loose: .5 }); }
  sentence();
}
listen('changed', ({ payload }) => { if (payload === here?.path && !toss.landing) refresh(); });
listen('go', ({ payload }) => visit(payload));

async function open(one) {
  if (one.item.dir) {
    if (!one.band) { one.body.go({ open: 1 }, { stiff: 300, loose: .6 }); await pause(90); }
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
  document.body.classList.toggle('asks', !!query); raised = lens = null;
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
function only(one) { clear(); if (one?.band) { choose(one); anchor = one; return raise(one); } if (one) { choose(one); anchor = one; const y = one.slot.y; if (y < room.scrollTop + 80) room.scrollTo({ top: y - 90, behavior: 'smooth' }); else if (y + here.tall > room.scrollTop + innerHeight) room.scrollTo({ top: y + here.tall - innerHeight + 20, behavior: 'smooth' }); } }

let press = null;
const lasso = $('lasso');
let lassos = 0;
/** The box lets go softly, unless you are already drawing the next one. */
function unlasso() { if (lasso.hidden) return; const n = ++lassos; tween(190, k => { if (n === lassos) lasso.style.opacity = 1 - k; }).then(() => { if (n === lassos) lasso.hidden = true; }); }
floor.addEventListener('pointerdown', e => {
  if (phone || e.button || e.target.isContentEditable || e.target.closest('button, #hero')) return;
  close(); room.focus({ preventScroll: true });
  const one = e.target.closest('.art *, .name') && e.target.closest('.thing')?.thing, more = e.ctrlKey || e.metaKey;
  if (one?.band) return;
  press = { one, x: e.clientX, y: e.clientY, top: room.scrollTop, more, was: new Set(chosen), id: e.pointerId };
  if (one) {
    if (e.shiftKey && anchor) { const all = visible(), [a, b] = [all.indexOf(anchor), all.indexOf(one)].sort((x, y) => x - y); clear(); all.slice(a, b + 1).forEach(o => choose(o)); }
    else if (more) { choose(one, !chosen.has(one)); anchor = one; }
    else if (!chosen.has(one)) { clear(); choose(one); anchor = one; }
  } else if (!more) clear();
});
addEventListener('pointermove', e => {
  if (phone) return;
  if (!press) return hover(e);
  const dx = e.clientX - press.x, dy = e.clientY - press.y;
  if (!press.moving && Math.hypot(dx, dy) < 6) return;
  if (!press.moving) { press.moving = true; room.setPointerCapture?.(press.id); if (press.one && here.path) pick(); }
  if (press.one && here.path) return carry(e);
  if (press.one) return;
  const y0 = press.y + press.top, y1 = e.clientY + room.scrollTop, box = { l: Math.min(press.x, e.clientX), r: Math.max(press.x, e.clientX), t: Math.min(y0, y1), b: Math.max(y0, y1) };
  if (!lasso.parentNode.isSameNode(floor)) floor.append(lasso);
  lassos++; lasso.hidden = false; lasso.style.cssText = `left:${box.l}px;top:${box.t}px;width:${box.r - box.l}px;height:${box.b - box.t}px`;
  for (const one of visible()) { const { x, y } = one.slot, hit = x < box.r && x + 128 > box.l && y + 20 < box.b && y + here.tall - 30 > box.t; if (chosen.has(one) !== (hit || press.more && press.was.has(one))) choose(one, !chosen.has(one)); }
  if (e.clientY > innerHeight - 40) room.scrollTop += 14; else if (e.clientY < 60) room.scrollTop -= 14;
});
addEventListener('pointerup', e => {
  if (phone) return;
  const was = press; press = null; unlasso();
  if (!was) return;
  if (was.moving && was.held) return drop(e, was);
  if (was.one && !was.moving && !was.more && !e.shiftKey && chosen.size > 1) only(was.one);
});
floor.addEventListener('dblclick', e => { if (phone) return; const one = e.target.closest('.thing')?.thing; if (one && !one.band && !e.target.isContentEditable && performance.now() - arrived > 450) open(one); });
floor.addEventListener('click', e => { const one = e.target.closest('.band')?.thing; if (one && one.layer === here) open(one); });
document.documentElement.addEventListener('pointerleave', () => phone || through(null));
room.addEventListener('pointermove', e => { if (!phone && here && !here.path && !query && $('look').hidden && menu.hidden) through(e.clientY < DRAWER - 26 ? null : under(e.clientY)); });
room.addEventListener('scroll', () => document.body.classList.toggle('down', room.scrollTop > 4), { passive: true });

// A folder lifts its front a little when you are over it.
let above = null;
function hover(e) {
  const band = e.target.closest?.('.band')?.thing ?? null;
  const one = band ? null : e.target.closest?.('.art')?.parentNode.thing ?? null;
  if (one === above) return;
  if (above?.folder) above.body.go({ open: 0 }, { stiff: 260, loose: .6 });
  above = one;
  if (one?.folder && one.item.full !== false) one.body.go({ open: .34 }, { stiff: 320, loose: .45 });
}

// ---- carrying things into a folder
let swing = 0;
function pick() { swing = 0; toss.begin(); if (press.one.folder && !phone) press.icon = paint(worn(press.one.item), 112); press.held = visible().filter(one => chosen.has(one)); for (const one of press.held) { one.held = true; one.show(); one.el.classList.add('held'); } }
function carry(e) {
  const there = toss.follow(e);
  if (e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight) { if (!toss.takes(e)) return away(); const was = press; press = null; try { room.releasePointerCapture(was.id); } catch { /* It was let go already. */ } return void drop(e, was); }
  press.held.forEach((one, i) => { const n = Math.min(i, 5); one.body.go({ x: e.clientX - 64 + n * 7, y: e.clientY + room.scrollTop - 74 - n * 6, s: .72, o: i > 5 ? 0 : 1, r: swing + n * 3 }, { stiff: 520 - n * 60, loose: .62 }); });
  // It hangs from your hand, so it swings when you go fast and comes to rest when you stop.
  swing = clamp(swing * .7 + e.movementX * .9, -24, 24); clearTimeout(press.rest); const mine = press; press.rest = setTimeout(() => { swing = 0; if (press === mine) mine.held.forEach((one, i) => one.body.go({ r: Math.min(i, 5) * 3 }, { stiff: 210, loose: .2 })); }, 70);
  const under = document.elementsFromPoint(e.clientX, e.clientY), one = !there && under.map(el => el.closest?.('.thing')?.thing).find(o => o?.item.dir && !o.held) || null, crumb = !there && under.find(el => el.path != null && el.closest('#crumbs')) || null;
  if (press.into !== one) { if (press.into) press.into.body.go({ open: 0, s: 1 }, { stiff: 300, loose: .5 }); press.into = one; one?.body.go({ open: 1.05, s: 1.1 }, { stiff: 340, loose: .42 }); }
  if (press.crumb !== crumb) { press.crumb?.classList.remove('over'); press.crumb = crumb; crumb?.classList.add('over'); }
  if (there) return; if (e.clientY > innerHeight - 50) room.scrollTop += 10; else if (e.clientY < 70 && !crumb) room.scrollTop -= 10;
}
/** Out of the window: from here the system carries them, to the desktop or into another program. */
let out = null;
async function away() {
  const { held, icon, id, into, crumb } = press;
  press = null; toss.rest(); try { room.releasePointerCapture(id); } catch { /* It was let go already. */ }
  crumb?.classList.remove('over'); into?.body.go({ open: 0, s: 1 }, { stiff: 300, loose: .5 });
  for (const one of held) { one.held = false; one.body.go({ ...one.slot, s: .9, o: .35 }, { stiff: 200, loose: .8 }); }
  out = { held, into: null }; const known = familiar();
  try {
    const pairs = await invoke('pull', { paths: held.map(one => one.item.path), png: await icon ?? null });
    if (pairs.length) { told('It’s on your desktop.', () => invoke('put_back', { pairs })); await settle(known, pairs); }
  } catch (why) { say(t(why)); }
  out = null;
  for (const one of held) { one.el?.classList.remove('held'); one.body.go({ ...one.slot, s: 1, o: 1, r: 0 }, { stiff: 200, loose: .7 }); }
  refresh();
}
const beneath = ({ x, y }) => document.elementsFromPoint(x / devicePixelRatio, y / devicePixelRatio).map(el => el.closest?.('.thing')?.thing).find(o => o?.item.dir && !out?.held.includes(o)) ?? null;
let mouthful = null;
const over = one => { if (one?.band || !one && !here.path) return void raise(mouthful = one); if (one === mouthful) return; mouthful?.body.go({ open: 0, s: 1 }, { stiff: 300, loose: .5 }); mouthful = one; one?.body.go({ open: 1.05, s: 1.1 }, { stiff: 340, loose: .42 }); };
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
/** One after the other they fall in, and it closes with a little jump. */
function fall(held, into, wait = 0) {
  held.forEach((one, i) => one.body.go({ x: into.slot.x, y: into.slot.y + 6, s: .1, o: 0 }, { wait: wait + Math.min(i, 8) * 45, stiff: wait ? 120 : 260, loose: .95 }));
  pause(170 + 2 * wait + Math.min(held.length, 8) * 45).then(() => { into.body.v.s = -3; into.item.full = true; into.body.go({ open: 0, s: 1 }, { stiff: 360, loose: .38 }); });
}
async function drop(e, { held, into, crumb, off }) {
  crumb?.classList.remove('over');
  for (const one of held) one.held = false;
  if (!off && toss.takes(e, into)) { into?.body.go({ open: 0, s: 1 }, { stiff: 300, loose: .5 }); return send(held); }
  toss.rest();
  const back = () => { for (const one of held) { one.el?.classList.remove('held'); one.body.go({ ...one.slot, s: 1, o: 1, r: 0 }, { stiff: 200, loose: .7 }); } };
  const to = into?.item.path ?? crumb?.path;
  if (!to || to === here.path) return back();
  const paths = held.map(one => one.item.path), copying = e.ctrlKey;
  if (into) {
    fall(held, into);
  } else held.forEach(one => one.body.go({ s: .1, o: 0 }, { stiff: 260, loose: 1 }));
  try {
    const [done] = await Promise.all([bring(copying ? 'copy' : 'move_to', paths, to), pause(420)]);
    if (copying || done.trouble) back();
    await refresh();
    if (into?.el) { const at = into; invoke('peek', { path: to }).then(p => { at.folder?.fill(p.full, p.pictures.map(picture)); at.folder?.draw(); }); }
  } catch (why) { back(); say(t(why)); }
}

// ---- throwing it to your other one
const toss = thrower({
  phone, invoke, listen, say: text => say(text), told: (text, back) => told(text, back),
  /** What comes, before it is a file here. */
  drawing(thing) { const art = document.createElement('div'), folder = thing.dir ? new Folder(worn(thing)) : null; art.className = 'art'; art.append(folder ? folder.el : sheet(thing.name.includes('.') ? thing.name.split('.').pop().toLowerCase() : '')); return { art, folder }; },
  /** It is here now. When you are looking at the folder it lands right in front of you. */
  async caught({ things, to }, from) {
    if (!phone) for (const one of things) if (one.dir && one.look) await wear(one, worn(one));
    const what = things.length === 1 ? things[0].name : t('{n} things', { n: count(things.length) }), back = () => invoke('trash', { paths: things.map(one => one.path) });
    if (here.path === to && !query) {
      await refresh(); let first = true;
      things.forEach((thing, i) => {
        const one = here.things.find(o => o.item.path === thing.path), at = from[i % from.length]; if (!one || !at) return;
        if (first && !near(one.slot.y, -120)) room.scrollTop = clamp(one.slot.y - innerHeight / 2, 0, room.scrollHeight - innerHeight); first = false;
        one.show(); one.el.classList.add('held'); one.body.put({ x: at.x, y: at.y + room.scrollTop, s: at.s, r: at.r, o: 1, open: one.folder ? .3 : 0 });
        // One after the other they let go, make a little turn, and are home.
        one.body.v.y = -520; one.body.v.r = i % 2 ? -300 : 300; one.body.go({ ...one.slot, s: 1, r: 0, open: 0 }, { wait: 40 + i * 80, stiff: 88, loose: .62, then: () => one.el?.classList.remove('held') });
      });
      return told(t('Caught {what}.', { what }), back);
    }
    told(t('{what} is in {where}.', { what, where: named(to) }), back); const b = document.createElement('button'); b.textContent = t('Go there'); b.onclick = () => visit(to); toast.lastChild.before(b);
  },
}, await invoke('throw_state').catch(() => null));
const named = path => home.get(path) ?? path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
/** A copy flies over there, and yours comes back to where it was. */
function send(held = picked()) {
  if (!held.length || !here.path) return;
  const things = held.filter(one => one.el).map(one => { const { x, y, s, r } = one.body.at; const art = one.el.querySelector('.art').cloneNode(true); let folder = null;
    if (one.folder) { folder = new Folder(worn(one.item), { full: one.item.full !== false }); folder.papers.forEach((g, i) => { g.innerHTML = one.folder.papers[i].innerHTML; }); art.replaceChildren(folder.el); }
    return { art, folder, x, y: y - room.scrollTop, s, r, color: worn(one.item).color }; });
  if (toss.near) held.forEach((one, i) => { one.el?.classList.remove('held'); one.body.put({ ...one.slot, s: .2, o: 0, r: 0 }); one.body.go({ s: 1, o: 1 }, { wait: 1900 + Math.min(i, 8) * 40, stiff: 300, loose: .5 }); });
  clear();
  return toss.go(held.map(one => one.item.path), things);
}

// ---- making it yours
async function yours(one) {
  if (!$('look').hidden || !one.item.dir || !one.folder && !one.band) return;
  const { item } = one, folder = one.folder ?? new Folder(worn(item)), from = one.art, art = one.band ? one.parts.icon : one.el.querySelector('.art'), was = { icon: worn(item).icon, color: worn(item).color };
  art.style.visibility = 'hidden'; clear();
  const { look: chosenLook, land } = await dress(folder, from, was, item.name);
  if (chosenLook) keep(item, chosenLook);
  if (one.band) { one.wear(); raise(null); await land(one.art ?? from); art.style.visibility = ''; return; }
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
  here.tone = deep(folder.look.color ?? here.parts.slice(0, -1).findLast(part => part.color)?.color); document.documentElement.classList.add('fade'); ground(here.tone); words(here.tone);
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
const wear = async (item, look = worn(item), bare = !look.icon && !look.color) => { try { await invoke('wear', { path: item.path, look: item.look ?? {}, png: bare || phone ? null : await paint(look) }); } catch { /* It still wears it in here. */ } };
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
  const back = () => all.forEach(one => one.body.go({ ...one.slot, s: 1, o: 1, r: 0 }));
  try { const [done] = await Promise.all([bring('move_to', all.map(one => one.item.path), start.desktop, 'It’s on your desktop.'), pause(260)]); if (done.trouble) back(); refresh(); } catch (why) { back(); say(t(why)); }
}
async function bin() {
  const all = picked(), paths = all.map(one => one.item.path);
  if (!paths.length || !here.path) return;
  all.forEach((one, i) => one.body.go({ y: one.slot.y + 260, s: .4, o: 0, r: i % 2 ? 70 : -70 }, { wait: Math.min(i, 10) * 25, stiff: 120, loose: 1 }));
  try { await invoke('trash', { paths }); told('Thrown away.', () => invoke('restore', { paths })); await pause(260); refresh(); } catch (why) { all.forEach(one => one.body.go({ ...one.slot, s: 1, o: 1, r: 0 })); say(t(why)); }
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
  const choices = one ? [['Open', () => open(one)], one.item.dir && ['Make it yours', () => yours(one)], ...(here.path && !one.item.fixed ? [['Rename', () => rename(one)], ['Copy', () => hold(false)], ['Cut', () => hold(true)], toss.known && ['Throw to your phone', () => send()], start.desktop && here.path !== start.desktop && ['Put on the desktop', toDesktop], ['Throw away', bin]] : [])] : here.path ? [['Make a folder.', make], ['Paste', paste]] : [];
  if (!choices.length) return;
  menu.replaceChildren(...choices.filter(Boolean).map(([text, go]) => { const b = document.createElement('button'); b.textContent = t(text).replace(/\.$/, ''); b.onclick = () => { close(); go(); }; return b; }));
  menu.hidden = true; void menu.offsetWidth; menu.hidden = false;
  const { offsetWidth: w, offsetHeight: h } = menu, left = e.clientX + w > innerWidth - 10, high = e.clientY + h > innerHeight - 10;
  menu.style.left = (left ? e.clientX - w : e.clientX) + 'px'; menu.style.top = Math.max(10, high ? e.clientY - h : e.clientY) + 'px'; menu.style.transformOrigin = `${left ? '100%' : 0} ${high ? '100%' : 0}`;
}
addEventListener('contextmenu', e => {
  e.preventDefault();
  if (phone || !$('look').hidden) return;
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

// ---- the newest version
let newest = null, looked = 0, failed = false;
const logo = $('mark');
/** Looks for a newer one, at most once an hour unless you ask. */
async function seek(asked) {
  if (!asked && Date.now() - looked < 3600e3) return;
  looked = Date.now();
  try { newest = await invoke('newest'); } catch (why) { looked = 0; if (asked) throw why; }
  if (!!newest === logo.classList.contains('new')) return;
  logo.classList.toggle('new', !!newest); logo.innerHTML = mark; if (newest) logo.append(t('New Manilla'));
}
logo.innerHTML = mark; logo.setAttribute('aria-label', 'Manilla');
logo.onclick = async () => {
  if ($('fresh') || logo.classList.contains('busy')) return;
  logo.classList.add('busy');
  try {
    // The word brings the new one. When that went wrong, you still get to everything else in here.
    if (!newest || failed) {
      const on = !!start.settings.drawer, config = on && await invoke('drawer', { on: true });
      const how = await about(logo, { version: start.version, open: on, config, who: start.account, alone: !!phone }, {
        enter: async provider => start.account = await invoke('sign_in', { provider }), stay: () => invoke('sign_in_stop'), exit: () => { start.account = null; start.settings.drawer = false; return invoke('sign_out'); },
        look: () => seek(true).then(() => newest), copy: text => navigator.clipboard.writeText(text).catch(() => { const box = document.createElement('textarea'); box.value = text; document.body.append(box); box.select(); document.execCommand('copy'); box.remove(); }),
        turn: async open => { const config = await invoke('drawer', { on: open }); start.settings.drawer = open; return config; },
      });
      if (how === 'throw') return void await toss.meet();
      if (how !== 'update') return;
    }
    // Android brings it itself.
    if (phone) return await invoke('renew');
    let hear; const stop = listen('far', ({ payload }) => hear?.(payload));
    try { await swallow(logo, t('Bringing {v}.', { v: newest }), tell => { hear = tell; return invoke('renew'); }); } finally { (await stop)(); }
    await invoke('reopen');
  } catch (why) { failed = true; say(t(String(why))); } finally { logo.classList.remove('busy'); }
};
// The account from last time no longer counts, so your AI is out too.
listen('account', () => { start.account = null; start.settings.drawer = false; });

// ---- your AI, tidying up in here
const TONES = { light: 0, bright: 1, deep: 2 }, NAMES = { red: 25, orange: 50, yellow: 90, lime: 122, green: 145, mint: 165, teal: 190, sky: 225, blue: 255, indigo: 280, purple: 305, pink: 350 };
const nearest = hue => HUES.slice(1).reduce((a, b) => Math.abs((b - hue + 540) % 360 - 180) < Math.abs((a - hue + 540) % 360 - 180) ? b : a);
let flown = [], touched = 0; for (const what of ['pointerdown', 'keydown', 'wheel']) addEventListener(what, () => { touched = performance.now(); }, true);
/** Not while you are in the middle of something. */
const watching = () => performance.now() - touched > 5000 && !$('fresh') && !$('meet') && $('look').hidden && !query && !press && !document.activeElement?.isContentEditable;
const HOW = { made: ['Your AI made {name}.'], moved: ['Your AI moved {name}.', 'Your AI moved {n} things.'], copied: ['Your AI copied {name}.', 'Your AI copied {n} things.'], renamed: ['Your AI renamed {name}.'], thrown: ['Your AI threw away {name}.', 'Your AI threw away {n} things.'], dressed: ['Your AI dressed {name}.'] };
listen('drawer', async ({ payload: p }) => {
  if (p.do === 'dress' || p.do === 'wear') {
    const own = { icon: p.look?.icon, color: p.look?.color }, item = { path: p.path, name: p.name, dir: true };
    if (p.do === 'dress') {
      if (p.icon) { const icon = fits(p.icon)[0]; if (icon) own.icon = icon; else own.icon = undefined; }
      if (p.color) own.color = p.color === 'none' ? undefined : p.color === 'white' ? tint(null, 0) : tint(nearest(NAMES[p.color]), TONES[p.tone] ?? 1);
      own.icon ??= guess(p.name);
    }
    item.look = { icon: own.icon === guess(p.name) ? undefined : own.icon, color: own.color ?? undefined };
    await wear(item, own);
    invoke('drawn', { id: p.id, value: own });
    // The one you see changes in front of you.
    const one = here?.things.find(o => o.item.path === p.path);
    if (one?.folder) { one.item.look = item.look; one.folder.wear(own); one.body.at.pop = .2; one.body.v.s = -2; one.body.go({ pop: 1, s: 1 }, { stiff: 420, loose: .42 }); } else if (one) refresh();
    return;
  }
  if (p.do === 'undone') { const back = flown; flown = []; await refresh(); for (const one of back) if (here?.things.includes(one)) one.body.go({ ...one.slot, s: 1, o: 1, r: 0 }, { stiff: 200, loose: .7 }); return; }
  const into = here?.path && here.things.find(o => o.item.path === p.at && o.folder && o.el);
  // What it puts into a folder you can see flies in there.
  if (p.do === 'moving') { if (into && !busy) { flown = here.things.filter(o => o.el && p.from.includes(o.item.path)); if (flown.length) { into.body.go({ open: 1.05, s: 1.1 }, { stiff: 340, loose: .42 }); fall(flown, into, 130); } } return; }
  const back = flown; flown = [];
  if (back.length) { await pause(620); await refresh(); for (const one of back) if (here.things.includes(one)) one.body.go({ ...one.slot, s: 1, o: 1, r: 0 }, { stiff: 200, loose: .7 }); if (into?.el) invoke('peek', { path: p.at }).then(f => { into.folder?.fill(f.full, f.pictures.map(picture)); into.folder?.draw(); }); }
  const [text, many] = HOW[p.do] ?? []; if (!text) return;
  told(t(p.n > 1 && many || text, { name: p.name, n: count(p.n) }), () => invoke('drawer_undo'));
  if (p.at && here && !into && p.at !== here.path && watching() && !busy) visit(p.at); else if (!back.length) refresh();
});

addEventListener('keydown', e => { if ($('fresh') && !$('fresh').classList.contains('about')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
addEventListener('focus', () => seek());

await document.fonts.load('600 40px Hanken');
if (phone) {
  const touch = await import('./touch.js'); await touch.letIn(start.allowed);
  hand = touch.hand({ floor, room, chosen, choose, clear, visible, say, told, through, under, open, yours, rename, hold, bring, bin, pick, carry, drop, send, toss, visit, refresh, search, up, empty() { board = { cut: false, paths: [] }; for (const one of here.things) one.el?.classList.remove('cut'); }, get here() { return here; }, get arrived() { return arrived; }, get query() { return query; }, set query(text) { query = text; }, get press() { return press; }, set press(one) { press = one; } });
}
await visit(start.open ?? '', { quiet: true });
if (start.updated) await arrive(logo, t('This is {v}.', { v: start.version }), () => invoke('shown')); else invoke('shown');
setTimeout(seek, 3000);
window.app = { visit, open, yours, make, toss, get here() { return here; } };
