// Manilla's page. Every part is a folder, and all of them really work.
import { Body, clamp, each, mix, pause, still, tween } from './spring.js';
import { back, color, Folder, front, HUES, ink } from './folder.js';
import { deep, stand } from './flood.js';
import { ICONS, learn } from './icons.js';
import { along, back as over } from './port.js';

const LATEST = 'https://github.com/dotmoonAI/manila/releases/latest/download/', APPS = [['Windows', 'Manilla.exe'], ['Android', 'Manilla.apk']];
const PT = {
  'Manilla. Your files, in color.': 'Manilla. Seus arquivos, com cor.', 'Your files, in color.': 'Seus arquivos, com cor.', 'Download': 'Baixar', 'Terms': 'Termos',
  'Give it a face.': 'Dê uma cara pra ela.', 'Type what it’s for.': 'Escreva para que ela serve.', 'beach|music|travel|games|cat|love': 'praia|música|viagem|jogos|gato|amor',
  'Nothing like that': 'Nada assim', 'Drag. Drop. Done.': 'Arrastou. Soltou. Pronto.', 'Put the photos in.': 'Coloque as fotos.', '{n} to go.': 'Faltam {n}.', 'One to go.': 'Falta uma.', 'Moved.': 'Movido.', 'Undo': 'Desfazer', 'Photo': 'Foto',
  'Or let your AI tidy up.': 'Ou deixe a sua IA arrumar.', 'You watch. You can undo all of it.': 'Você só assiste. E dá para desfazer tudo.',
  'Throw it over.': 'Joga pra lá.', 'To your phone and back. Same Wi-Fi or a cable, no server.': 'Pro celular e de volta. No mesmo Wi-Fi ou com um cabo, sem servidor.', 'Throw {what}': 'Jogar {what}', 'Songs': 'Músicas', 'Trip': 'Viagem', 'Work': 'Trabalho', 'Raspberries': 'Framboesas',
  'Play the film': 'Ver o vídeo', 'Android asks if your browser may install apps. Allow it once.': 'O Android pergunta se o navegador pode instalar apps. Permita uma vez.',
  'Free. Your files stay with you. If you let your AI in, it sees the folders and files it opens.': 'Grátis. Seus arquivos ficam com você. Se você deixar sua IA entrar, ela vê as pastas e os arquivos que abrir.',
};
const asked = new URLSearchParams(location.search).get('lang') || navigator.languages?.[0] || navigator.language || 'en', pt = /^pt/i.test(asked);
const t = text => pt && PT[text] || text, $ = q => document.querySelector(q), all = (q, at = document) => [...at.querySelectorAll(q)];
document.documentElement.lang = pt ? 'pt-BR' : 'en'; document.title = t(document.title);
for (const el of all('[data-t]')) el.textContent = t(el.dataset.t);

const seg = (p, a, b) => clamp((p - a) / (b - a)), ease = k => k * k * (3 - 2 * k), hue = h => color(((h % 360) + 360) % 360, 1);
const spring = (t, w = 11, z = .5) => t <= 0 ? 0 : 1 - Math.exp(-z * w * t) * (Math.cos(w * Math.sqrt(1 - z * z) * t) + z / Math.sqrt(1 - z * z) * Math.sin(w * Math.sqrt(1 - z * z) * t));
let W = innerWidth, H = innerHeight;
/** A folder in two halves, so that things can go in between them. */
function pocket(at, look) {
  const make = () => { const f = new Folder(look); f.el.classList.add('half'); f.el.style.cssText = 'position:absolute;left:0;top:0'; at.append(f.el); return f; }, behind = make(), before = make();
  behind.face.style.display = behind.badge.style.display = before.behind.style.display = 'none'; before.papers.forEach(p => { p.style.visibility = 'hidden'; });
  behind.el.style.zIndex = 1; before.el.style.zIndex = 3;
  return {
    wear(look) { behind.wear(look); before.wear(look); }, draw(open, pop) { behind.draw(open, pop); before.draw(open, pop); },
    put(x, y, size, s = 1) { this.x = x; this.y = y; this.size = size; for (const f of [behind, before]) { f.el.style.width = size + 'px'; f.el.style.height = size * 118 / 128 + 'px'; f.el.style.transform = `translate(${x - size / 2}px,${y - size * .46}px) scale(${Math.max(.001, s)})`; } },
  };
}

// ---- the parts: their colors, their tabs, and their words that jump up when they arrive
const parts = all('section').map(el => {
  const hold = el.querySelector('.hold'), h = el.dataset.hue, title = el.querySelector('h2'), part = { el, hold, id: el.id, on: false };
  if (h && h !== 'black') { const c = hue(+h); el.style.setProperty('--bg', front(c)); el.style.setProperty('--back', back(c)); el.style.setProperty('--fg', ink(c, true)); }
  if (el.dataset.tab) { el.style.setProperty('--tab', el.dataset.tab + '%'); hold.insertAdjacentHTML('afterbegin', '<svg class="tab" viewBox="0 0 210 40" aria-hidden="true"><path d="M0 40C17 40 15 0 38 0H172C195 0 193 40 210 40Z"/></svg>'); }
  if (title) { const text = title.textContent; title.setAttribute('aria-label', text); title.replaceChildren(...text.split(' ').flatMap((w, i) => { const s = document.createElement('span'); s.textContent = w; s.ariaHidden = 'true'; return i ? [' ', s] : [s]; })); part.words = all('span', title); }
  return part;
}), part = id => parts.find(p => p.id === id), theme = $('meta[name=theme-color]');
let now = 'top';
function arrive(p, on) {
  p.on = on;
  p.words?.forEach((w, i) => { if (!on) { w.style.opacity = 0; return; } let from; const n = p.turn = (p.turn ?? 0) + (i ? 0 : 1); if (still.matches) { w.style.opacity = 1; return; } each(ms => { from ??= ms; if (n !== p.turn && !p.on) return false; const u = (ms - from) / 1000 - i * .09, k = spring(u, 15, .62); w.style.opacity = clamp(u * 14); w.style.transform = `translateY(${(1 - k) * .55}em) rotate(${(1 - k) * 7}deg)`; if (u > 1.2) { w.style.transform = ''; return false; } }); });
  p.when?.(on);
}
function look() {
  const y = scrollY;
  for (const p of parts) {
    // The next folder waits out of sight. Only the first one looks around the corner.
    if (p.id !== 'top' && p.id !== 'face') { const tuck = Math.round(80 * (1 - clamp((H - p.top + y) / 110))); if (tuck !== p.tuck) { p.tuck = tuck; p.el.style.setProperty('--tuck', tuck + 'px'); } }
    const top = p.top - y, long = p.tall - (p.id === 'get' ? H : 2 * H);
    p.far = clamp(1 - top / H); p.left = clamp((-top - long) / H); p.along = long > 1 ? clamp(-top / long) : 0;
    const on = top < H * .55 && p.left < .97; if (on !== p.on) arrive(p, on);
    if (top < 60 && p.left < .95 && now !== p.id) { now = p.id; theme.content = p.id === 'top' || p.id === 'get' ? '#000000' : rgb(getComputedStyle(p.hold, '::after').backgroundColor); }
  }
}
const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const rgb = c => { dot.fillStyle = c; dot.fillRect(0, 0, 1, 1); return '#' + [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''); };
let sizes = [];
function measure() { W = document.documentElement.clientWidth; H = part('top').hold.offsetHeight; for (const p of parts) { p.top = p.el.offsetTop; p.tall = p.el.offsetHeight; } for (const s of sizes) s(); look(); }

// ---- the first thing you see: every folder looks the same, until they don't, and all of them jump into the M
const wall = $('#wall'), m = $('#m'), mPath = m.querySelector('path'), name = $('#name'), lead = $('#lead');
let many = [], spot, playing = false, mHue = 262, wish = 262;
function build() {
  const phone = W < 700, gap = phone ? W / 3.6 : Math.max(150, W / 8.2), high = gap * .92, nx = 2 * Math.ceil(W / gap / 2 - .1) + 1, ny = 2 * Math.ceil(H / high / 2 - .1) + 1;
  wall.replaceChildren(); many = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const cx = i - (nx - 1) / 2, cy = j - (ny - 1) / 2, n = many.length; many.push({ cx, cy, far: Math.hypot(cx, cy), x: W / 2 + cx * gap, y: H / 2 + cy * high, h: (cx * 29 + cy * 47 + 3950) % 360, icon: ICONS[(n * 17 + 3) % ICONS.length], seed: Math.sin(n * 12.9898) * 43758.5453 % 1, f: new Folder(), odd: n % 2 }); }
  many.sort((a, b) => b.far - a.far); const size = gap * .74; many.size = size; many.most = many[0].far;
  for (const o of many) { o.f.el.style.width = size + 'px'; o.f.el.style.height = size * 118 / 128 + 'px'; wall.append(o.f.el); }
}
function rest() { m.style.transform = ''; const r = m.getBoundingClientRect(), hr = part('top').hold.getBoundingClientRect(); spot = { x: r.left + r.width / 2, y: r.top - hr.top + r.height / 2, w: r.width }; }
function dive(k, x, y, mx, my, u, size) {
  const e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, v = 1 - e, notch = my - 14 * u, floor = my + 14 * u, cx = mix(x, mx, .72);
  return [v ** 3 * x + 3 * v * v * e * cx + 3 * v * e * e * mx + e ** 3 * mx, v ** 3 * y + 3 * v * v * e * Math.min(y, notch) + 3 * v * e * e * (notch - 48 * u) + e ** 3 * floor, clamp(e * 1.35), mix(1, 21 * u / size, e)];
}
/** `again` is when you press the M: they come out of it first. */
function play(again) {
  if (playing) return; playing = true;
  if (!many.length) build();
  const T = again ? { color: 0, eat: 1.5 } : { color: .8, eat: 1.95 }; T.name = T.eat + 1.18; T.end = T.name + 1.3;
  for (const o of many) { o.on = false; o.f.wear(again ? { icon: o.icon, color: hue(o.h) } : {}); o.f.draw(0, 1); }
  let from; const bigW = Math.min(W * .4, H * .46), mx = W / 2, my = H * .56, size = many.size, spread = .42 / many.most;
  each(ms => {
    from ??= ms; const t = (ms - from) / 1000; if (!part('top').on && t > .1 && scrollY > H * .9) from = -1e6;
    const u = bigW / 76, k = spring(t - T.name, 12, .74), inn = again ? 1 : spring(t - T.eat + .12, 14, .55), out = again ? spring(t, 9, .8) : 0;
    for (const o of many) {
      const el = o.f.el.style; let x = o.x, y = o.y, s = 1, r = 0, a = 1, open = 0, pop = 1;
      if (again) { const q = spring(t - o.far * .03, 10, .68); x = mix(mx, x, q); y = mix(my, y, q); s = mix(.15, 1, clamp(q)); r = (1 - q) * 60 * o.seed; }
      else { const q = spring(t - .02 - o.far * .05, 13, .6); s = q; if (q <= 0) a = 0; const hit = t - T.color - o.far * .1, on = hit > 0; if (on !== o.on) { o.on = on; o.f.wear(on ? { icon: o.icon, color: hue(o.h) } : {}); } if (on) { const w = Math.exp(-5.5 * hit); s *= 1 + .3 * w * Math.sin(hit * 15); r = 9 * w * Math.sin(hit * 13) * (o.odd ? 1 : -1); open = .9 * Math.exp(-3.4 * hit) * Math.sin(Math.min(hit * 9, 9)); pop = spring(hit, 16, .4); } }
      const go = clamp((t - T.eat - (many.most - o.far) * spread - Math.abs(o.seed) * .08) / .72);
      if (go > 0) { const [dx, dy, up, ds] = dive(go, x, y, mx, my, u, size); x = dx; y = dy; s *= ds; r = r * (1 - up) + o.seed * 60 * Math.sin(Math.PI * up); if (go >= 1) a = 0; }
      el.visibility = a ? 'visible' : 'hidden'; if (!a) continue;
      el.transform = `translate(${x - size / 2}px,${y - size * .46}px) rotate(${r}deg) scale(${Math.max(.001, s)})`;
      if (o.was !== open + pop) { o.was = open + pop; o.f.draw(open, pop); }
    }
    let sq = 0; for (let e = 0; e < 11; e++) { const h = t - T.eat - .5 - e * .06; if (h > 0 && h < 1) sq += .034 * Math.exp(-7 * h) * Math.sin(h * 19) * clamp(h * 12); }
    const from1 = again ? mix(spot.w, bigW, out) : bigW * inn, X = mix(again ? mix(spot.x, mx, out) : mx, spot.x, k), Y = mix(again ? mix(spot.y, my, out) : my, spot.y, k), S = mix(from1, spot.w, k) / spot.w;
    m.style.visibility = again || t > T.eat - .12 ? 'visible' : 'hidden'; m.style.transform = `translate(${X - spot.x}px,${Y - spot.y}px) scale(${S * (1 + sq)},${S * (1 - sq)})`;
    mHue = wish + (t < T.end ? (T.end - t) * -120 : 0);
    const q = spring(t - T.name - .05, 13, .7), gone = again ? clamp(1 - t * 7) : 0, phone = W < 700; name.style.opacity = Math.max(gone, clamp((t - T.name) * 8));
    if (t > T.name) { name.style.clipPath = phone ? '' : `inset(-10% -10% -10% ${mix(60, -4, clamp(q))}%)`; name.style.transform = phone ? `translateY(${(q - 1) * .5}em)` : `translateX(${(q - 1) * .75}em)`; }
    lead.style.opacity = Math.max(gone, clamp((t - T.name - .25) * 3)); lead.style.transform = again && t < T.name ? '' : `translateY(${(1 - spring(t - T.name - .25, 12, .8)) * 30}px)`;
    if (t < T.end) return; for (const el of [name, lead, m]) el.style.transform = el.style.clipPath = ''; name.style.opacity = lead.style.opacity = 1; for (const o of many) o.f.el.style.visibility = 'hidden'; playing = false; return false;
  });
}
m.addEventListener('click', () => { if (!still.matches) { rest(); play(true); } });
part('top').hold.addEventListener('pointermove', e => { wish += ((e.clientX / W * 360 + 200) - wish) * .2; });

// ---- give it a face: this is the real thing, with all of its icons
const room = part('face'), folder = new Folder({ color: hue(350) }), word = $('#word'), row = $('#icons'), wave = $('#wave'); $('#big').append(folder.el);
word.placeholder = t('Type what it’s for.'); word.setAttribute('aria-label', t('Type what it’s for.'));
const bars = HUES.map((h, i) => { const el = document.createElement('div'); for (let n = 0; n < 3; n++) { const b = document.createElement('b'); b.style.background = front(color(h, n)); el.append(b); } wave.append(el); return { high: .18, v: 0, el }; });
let find, near = -9, mine = false, wearing = { color: hue(350) }, tall = 0, kick = 0, kv = 0;
const all9 = () => W < 700 ? 7 : 9;
function dress(more, jump) { const next = { ...wearing, ...more }; if (String(next.color) === String(wearing.color) && next.icon === wearing.icon) return; if (next.icon !== wearing.icon || jump) kv = -9; wearing = next; folder.wear(next); stand(room.el, deep(next.color), '--bg'); room.el.style.setProperty('--back', front(next.color)); if (now === 'face') theme.content = rgb(front(deep(next.color))); }
function icons(text) {
  const found = find && text ? find(text, all9()) : [];
  row.replaceChildren(...found.map((icon, i) => { const b = document.createElement('button'); b.type = 'button'; b.ariaLabel = icon.replaceAll('-', ' '); b.innerHTML = `<svg viewBox="0 0 256 256">${full.inside(icon)}</svg>`; b.classList.toggle('on', !i); b.onclick = () => { mine = true; all('button', row).forEach(o => o.classList.toggle('on', o === b)); dress({ icon }, true); }; return b; }));
  if (find && text && !found.length) { const s = document.createElement('span'); s.textContent = t('Nothing like that'); row.append(s); }
  dress({ icon: found[0] });
}
let full, loading;
const load = () => loading ??= import('./find.js').then(it => { full = it; learn(it); find = it.find; if (word.value) icons(word.value); });
word.addEventListener('focus', () => { mine = true; load(); }); word.addEventListener('input', () => { mine = true; icons(word.value); }); word.addEventListener('keydown', e => { if (e.key === 'Enter') word.blur(); });
folder.el.addEventListener('click', () => { mine = true; kv = -12; word.focus({ preventScroll: true }); });
function run(e) { const r = wave.getBoundingClientRect(), i = Math.floor(clamp((e.clientX - r.left) / r.width, 0, .999) * bars.length), high = bars[i].high * r.height; if (e.type === 'pointerdown' && !mine) { mine = true; word.value = ''; } mine = true; near = (e.clientX - r.left) / r.width * bars.length - .5; dress({ color: color(HUES[i], clamp(Math.floor((1 - (r.bottom - e.clientY) / Math.max(1, high)) * 3), 0, 2)) }); }
wave.addEventListener('pointermove', run); wave.addEventListener('pointerdown', run); for (const type of ['pointerleave', 'pointerup', 'pointercancel']) wave.addEventListener(type, () => { near = -9; });
/** Until you touch it, it shows you what it does. */
async function demo() {
  if (demo.on || mine || still.matches) return; demo.on = true; await load();
  const list = t('beach|music|travel|games|cat|love').split('|'), hues = [3, 21, 14, 18, 2, 23];
  for (let n = 0; !mine && room.on; n = (n + 1) % list.length) {
    for (let i = 1; i <= list[n].length && !mine; i++) { word.value = list[n].slice(0, i); icons(word.value); await pause(95); }
    const a = demo.at ?? 16, z = hues[n]; if (!mine) await tween(850, k => { if (mine) return; near = mix(a, z, k); dress({ color: color(HUES[Math.round(near)], 1) }); }, { ease }); demo.at = z; if (!mine) near = -9;
    for (let i = 0; i < 15 && !mine; i++) await pause(100);
    while (!mine && word.value) { word.value = word.value.slice(0, -1); await pause(38); }
  }
  demo.on = false;
}
room.when = on => { if (on) demo(); };

// ---- drag, drop, done
const drop = part('drop'), photos = $('#photos'), told = $('#told'), undo = told.querySelector('button'), lisbon = pocket(photos, { color: hue(80), icon: 'airplane-tilt' });
const shots = ['img_2041', 'img_2042', 'img_2043', 'img_2044'].map((file, i) => {
  const el = document.createElement('button'); el.type = 'button'; el.className = 'shot'; el.ariaLabel = `${t('Photo')} ${i + 1}`; el.innerHTML = `<img src="/manilla/pictures/${file}.webp" alt="" loading="lazy">`; photos.append(el);
  const one = { el, i, in: false }; one.body = new Body({ x: 0, y: 0, s: 1, r: 0 }, a => { el.style.transform = `translate(${a.x}px,${a.y}px) translate(-50%,-50%) rotate(${a.r}deg) scale(${a.s})`; }); return one;
});
let lean = 0, leanTo = 0, gulp = 0, gv = 0;
function lay() {
  const phone = W < 700, size = phone ? Math.min(W * .52, H * .3) : Math.min(H * .36, W * .3), w = phone ? Math.min(W * .38, H * .22) : Math.min(W * .19, H * .33), at = phone ? [[.27, .4, -5], [.74, .39, 4], [.25, .565, 5], [.76, .56, -6]] : [[.13, .53, -7], [.345, .45, 4], [.665, .45, -4], [.87, .52, 7]];
  lisbon.put(W / 2, H * (phone ? .765 : .715), size);
  shots.forEach((o, i) => { const [x, y, r] = at[i], tall = i === 3; o.w = tall ? w * .72 : w; o.el.style.width = o.w + 'px'; o.el.style.height = (tall ? w * .95 : w * .68) + 'px'; o.home = { x: x * W, y: y * H, r, s: 1 }; if (!o.in && !o.held) o.body.put(o.home); });
}
sizes.push(lay);
const says = () => { const left = shots.filter(o => !o.in).length; told.firstElementChild.textContent = left === 4 ? t('Put the photos in.') : left === 1 ? t('One to go.') : left ? t('{n} to go.').replace('{n}', left) : t('Moved.'); undo.hidden = left > 0; };
says();
function swallow(o) {
  o.in = true; o.el.disabled = true; leanTo = 1; o.el.style.zIndex = 4; const { x, y, size } = lisbon, small = size * .52 / o.w;
  o.body.go({ x, y: y - size * .5, r: 0, s: small }, { stiff: 210, loose: .85, then: () => { o.el.style.zIndex = 2; o.body.go({ y: y + size * .06, s: small * .9 }, { stiff: 260, loose: .9, then: () => { o.el.style.visibility = 'hidden'; leanTo = 0; gv += 7; } }); } }); says();
}
for (const o of shots) {
  o.el.addEventListener('pointerdown', e => { if (o.in || e.button) return; o.held = { dx: o.body.at.x - e.clientX, dy: o.body.at.y - e.clientY, x: e.clientX, y: e.clientY, far: 0 }; o.el.setPointerCapture(e.pointerId); o.el.style.zIndex = 5; o.body.go({ s: 1.06 }, { stiff: 420, loose: .7 }); });
  o.el.addEventListener('pointermove', e => { const h = o.held; if (!h) return; h.far = Math.max(h.far, Math.hypot(e.clientX - h.x, e.clientY - h.y)); const x = e.clientX + h.dx, y = e.clientY + h.dy; o.body.go({ x, y, r: clamp((x - o.body.at.x) * .25, -14, 14) }, { stiff: 700, loose: .8 }); h.over = Math.hypot(x - lisbon.x, (y - lisbon.y) * .8) < lisbon.size * .62; leanTo = h.over ? 1 : .25; });
  const let_go = e => { const h = o.held; if (!h) return; o.held = null; if (e.type === 'pointerup' && (h.over || h.far < 6)) { o.done = h.far < 6; return swallow(o); } leanTo = 0; o.el.style.zIndex = 4; o.body.go(o.home, { stiff: 180, loose: .7 }); };
  o.el.addEventListener('pointerup', let_go); o.el.addEventListener('pointercancel', let_go); o.el.addEventListener('click', () => { if (!o.in && !o.held && !o.moved) swallow(o); });
  o.el.style.zIndex = 4;
}
undo.addEventListener('click', () => { leanTo = 1; shots.forEach((o, i) => { o.el.style.visibility = ''; o.el.style.zIndex = 2; o.body.go({ y: lisbon.y - lisbon.size * .55 }, { wait: i * 70, stiff: 260, loose: .8, then: () => { o.el.style.zIndex = 4; o.in = false; o.el.disabled = false; o.body.go(o.home, { stiff: 150, loose: .66 }); if (i === 3) { leanTo = 0; says(); } } }); }); });

// ---- or let your AI tidy up: it goes as far as you scroll
const ai = part('ai'), mess = $('#mess');
const stacks = [{ icon: 'camera', h: 230 }, { icon: 'music-notes', h: 350 }, { icon: 'receipt', h: 143 }].map(o => ({ ...o, at: pocket(mess, {}), on: false }));
const files = [[0, 'bicycle'], [2, 'xlsx'], [1], [0, 'cat'], [2, 'docx'], [0, 'raspberries'], [1], [2, 'pdf'], [0, 'coffee']].map(([to, what], i) => {
  const el = document.createElement('div'); el.className = to === 0 ? 'shot' : to === 1 ? 'disc' : 'paper'; if (to === 0) el.innerHTML = `<img src="/manilla/pictures/${what}.webp" alt="" loading="lazy">`; if (to === 2) el.textContent = what; el.style.zIndex = 4; mess.append(el); return { el, to, i };
});
stacks.forEach((s, g) => files.filter(f => f.to === g).forEach((f, i) => { f.from = .1 + g * .29 + i * .035; }));
sizes.push(() => {
  const phone = W < 700, n = phone ? 3 : 9, u = phone ? Math.min(W * .22, H * .115) : Math.min(W * .088, H * .15), size = phone ? Math.min(W * .28, H * .2) : Math.min(H * .27, W * .2);
  files.forEach((f, i) => { const c = i % n, r = Math.floor(i / n); f.x = phone ? W * (.2 + c * .3) + Math.sin(i * 5) * 8 : W * (.08 + c * .105); f.y = phone ? H * (.385 + r * .125) : H * (.455 + (i % 2 ? .065 : -.045) + Math.sin(i * 3.1) * .025); f.r = Math.sin(i * 7.3) * 11; const [w, h] = f.to === 0 ? [u * 1.22, u * .86] : f.to === 1 ? [u, u] : [u * .78, u]; f.w = w; f.el.style.width = w + 'px'; f.el.style.height = h + 'px'; f.el.style.fontSize = u * .26 + 'px'; });
  stacks.forEach((s, g) => s.at.put(W * (phone ? .2 + g * .3 : .3 + g * .2), H * (phone ? .8 : .775), size)); ai.shown = -1;
});
function tidy(step) {
  const p = ai.along; if (ai.shown === p) return; ai.shown = ai.shown < 0 || still.matches || Math.abs(p - ai.shown) < .0004 ? p : mix(ai.shown, p, 1 - Math.exp(-9 * step)); const q = ai.shown, opens = [0, 0, 0];
  for (const f of files) {
    const k = seg(q, f.from, f.from + .13), s = stacks[f.to].at, small = s.size * .44 / f.w; f.el.style.visibility = k >= 1 ? 'hidden' : ''; if (k > 0 && k < 1) opens[f.to] = Math.max(opens[f.to], Math.sin(Math.PI * clamp(k * 1.1)));
    const over = ease(clamp(k / .66)), down = ease(seg(k, .66, 1)), x = mix(f.x, s.x, over), y = mix(mix(f.y, s.y - s.size * .52, over) - Math.sin(Math.PI * over) * H * .05, s.y + s.size * .05, down); f.el.style.zIndex = k > .66 ? 2 : 4;
    f.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${f.r * (1 - over)}deg) scale(${mix(1, small, over)})`;
  }
  stacks.forEach((s, g) => { const born = seg(q, .01 + g * .29, .055 + g * .29), face = seg(q, .05 + g * .29, .095 + g * .29), on = face > 0; if (on !== s.on) { s.on = on; s.at.wear(on ? { icon: s.icon, color: hue(s.h) } : {}); } s.at.put(s.at.x, s.at.y, s.at.size, mix(0, 1, spring(born, 7, .5) / spring(1, 7, .5))); s.at.draw(clamp(opens[g] * 1.3), on ? spring(face, 7, .45) : 0); });
}

// ---- throw it over: it comes to the middle, dances, and wanders through the air to the other one
const thrown = part('throw'), toss = $('#toss'), devs = all('.dev', toss).map(el => { const dev = { el, x: 0, y: 0, slots: [] }; dev.body = new Body({ x: 0, y: 0, s: 1 }, a => { el.style.transform = `translate(${dev.x + a.x}px,${dev.y + a.y}px) translate(-50%,-50%) scale(${a.s})`; }); return dev; });
const GO = { gather: 420, dance: 760, fly: 980 };
const balls = [['Songs', 350, 'music-notes'], ['Trip', 143, 'airplane-tilt'], ['Raspberries'], ['Work', 70, 'star']].map(([what, h, icon], i) => {
  const el = document.createElement('button'), f = icon && new Folder({ color: hue(h), icon }), one = { el, f, i, side: 0, busy: false }; el.type = 'button'; el.className = 'toss'; el.ariaLabel = t('Throw {what}').replace('{what}', t(what)); if (f) el.append(f.el); else el.innerHTML = '<img src="/manilla/pictures/raspberries.webp" alt="" loading="lazy">'; toss.append(el);
  one.draw = (x, y, s, r = 0, flip = 1) => { el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${r}deg) scale(${s * flip},${s})`; }; one.body = new Body({ x: 0, y: 0, s: 1, r: 0 }, a => { if (!one.busy) one.draw(a.x, a.y, a.s, a.r); }); return one;
});
let taken = false;
sizes.push(() => {
  const phone = W < 700, [desk, mobile] = devs, dw = phone ? Math.min(W * .82, H * .42) : Math.min(W * .5, H * .78), mw = phone ? Math.min(W * .33, H * .15) : Math.min(W * .17, H * .285), size = dw * .195;
  Object.assign(desk, phone ? { x: W / 2, y: H * .34 } : { x: W * .36, y: H * .545 }); Object.assign(mobile, phone ? { x: W / 2, y: H * .695 } : { x: W * .8, y: H * .575 }); desk.el.style.fontSize = dw / 100 + 'px'; mobile.el.style.fontSize = mw / 100 + 'px'; toss.size = size;
  desk.slots = balls.map((_, i) => ({ x: desk.x + (i - 1.5) * dw * .228, y: desk.y, s: 1 })); mobile.slots = balls.map((_, i) => ({ x: mobile.x + (i % 2 - .5) * mw * .43, y: mobile.y + (Math.floor(i / 2) - .5) * mw * .46, s: mw * .4 / size })); for (const d of devs) d.body.put(d.body.at);
  for (const o of balls) { o.el.style.width = size + 'px'; o.el.style.height = size * 118 / 128 + 'px'; if (!o.busy && !o.held) o.body.put({ ...devs[o.side].slots[o.i], r: 0 }); }
});
const bump = (dev, x, y) => { dev.body.v.x += x; dev.body.v.y += y; dev.body.go({ x: 0, y: 0, s: 1 }, { stiff: 210, loose: .42 }); };
function fling(o, [vx, vy] = [0, 0]) {
  if (o.busy) return; const a = devs[o.side], b = devs[o.side = 1 - o.side]; if (still.matches) return o.body.put({ ...b.slots[o.i], r: 0 });
  o.busy = true; o.el.style.zIndex = 6; const from = { ...o.body.at }, big = Math.min(1.6, H * .3 / toss.size); let start, left = false;
  return new Promise(done => each(ms => {
    start ??= ms; const time = ms - start, end = b.slots[o.i], g = clamp(time / GO.gather), k = over(g), d = clamp((time - GO.gather) / GO.dance), l = clamp((time - GO.gather - GO.dance) / GO.fly), drift = time * Math.exp(-time / 95), hop = Math.sin(clamp(d / .72) * Math.PI) * toss.size * .42;
    const flip = d > 0 && d < 1 ? Math.max(.05, Math.abs(Math.cos(ease(clamp((d - .1) / .66)) * Math.PI * 2))) : 1, squash = 1 + Math.sin(clamp((d - .74) / .26) * Math.PI) * .1, cx = a.x, cy = a.y;
    // It swings back first, and then goes over in a wide bow.
    const dx = end.x - cx, dy = end.y - cy, up = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 1, nx = dy * up, ny = -dx * up, at = (q, n) => [cx + dx * q + nx * n, cy + dy * q + ny * n], path = [at(0, 0), at(-.13, -.08), at(.06, .16), at(.46, .33), at(.85, .2), at(1, 0)], u = ease(l) * .35 + l ** 1.35 * .65, [px, py] = along(path, u), [qx, qy] = along(path, Math.min(1, u + .012));
    const lean = clamp((qx - px) * 2.4, -30, 30) * Math.sin(l * Math.PI), size = mix(mix(from.s, big * squash, k), end.s, ease(clamp((l - .25) / .75)));
    if (l > 0 && !left) { left = true; bump(a, -dx * .16, -dy * .16); }
    o.draw(l ? px : mix(from.x + vx * drift, cx, k), l ? py : mix(from.y + vy * drift, cy, k) - hop, size, (from.r ?? 0) * (1 - g) + lean + Math.sin(time / 240) * 3 * g * (1 - l), flip); o.f?.draw(l ? .55 * (1 - l) : d ? Math.abs(Math.sin(d * Math.PI * 2.5)) * .95 : 0, 1);
    if (l < 1) return; o.busy = false; o.el.style.zIndex = ''; o.f?.draw(0, 1); bump(b, dx * .55, dy * .55); o.body.put({ ...end, r: 0 }); o.body.v.x = dx * .55; o.body.v.y = dy * .55; o.body.v.s = -2.4 * end.s; o.body.go({ ...end, r: 0 }, { stiff: 210, loose: .42 }); done(); return false;
  }));
}
for (const o of balls) {
  o.el.addEventListener('pointerdown', e => { if (o.busy || e.button) return; taken = true; o.held = { dx: o.body.at.x - e.clientX, dy: o.body.at.y - e.clientY, x: e.clientX, y: e.clientY, far: 0, trail: [[e.clientX, e.clientY, e.timeStamp]] }; o.el.setPointerCapture(e.pointerId); o.el.style.zIndex = 6; o.body.go({ s: devs[o.side].slots[o.i].s * 1.12 }, { stiff: 420, loose: .6 }); });
  o.el.addEventListener('pointermove', e => { const h = o.held; if (!h) return; h.far = Math.max(h.far, Math.hypot(e.clientX - h.x, e.clientY - h.y)); h.trail.push([e.clientX, e.clientY, e.timeStamp]); if (h.trail.length > 6) h.trail.shift(); const x = e.clientX + h.dx, y = e.clientY + h.dy; o.body.go({ x, y, r: clamp((x - o.body.at.x) * .3, -16, 16) }, { stiff: 700, loose: .8 }); });
  const off = e => {
    const h = o.held; if (!h) return; o.held = null; const [x0, y0, t0] = h.trail[0], ms = Math.max(16, e.timeStamp - t0), v = [(e.clientX - x0) / ms, (e.clientY - y0) / ms], a = devs[o.side], b = devs[1 - o.side], dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy), to = (v[0] * dx + v[1] * dy) / far, went = ((o.body.at.x - a.x) * dx + (o.body.at.y - a.y) * dy) / far / far;
    if (e.type === 'pointerup' && (h.far < 6 || to > .35 || went > .5)) { o.flung = e.timeStamp; return void fling(o, h.far < 6 ? undefined : v); } o.el.style.zIndex = ''; o.body.go({ ...a.slots[o.i], r: 0 }, { stiff: 190, loose: .6 });
  };
  o.el.addEventListener('pointerup', off); o.el.addEventListener('pointercancel', off); o.el.addEventListener('click', e => { if (!e.detail) { taken = true; fling(o); } });
}
/** Until you do it yourself, it does it by itself. */
async function juggle() {
  if (juggle.on || taken || still.matches) return; juggle.on = true; await pause(900);
  for (let n = 0; !taken && thrown.on; n = (n + 1) % 8) { const o = balls[n % 4]; if (o.side === (n < 4 ? 0 : 1)) await fling(o); for (let i = 0; i < 7 && !taken; i++) await pause(100); }
  juggle.on = false;
}
thrown.when = on => { if (on) juggle(); };

// ---- the film
const film = $('video'), start = $('#play'); start.ariaLabel = t('Play the film'); if (pt) { film.src = '/manilla/filme.mp4'; }
start.addEventListener('click', () => { start.hidden = true; film.controls = true; film.play().catch(() => { start.hidden = false; film.controls = false; }); });
film.addEventListener('ended', () => { film.controls = false; start.hidden = false; film.load(); });
part('film').when = on => { if (!on) film.pause(); };

// ---- and get it
// The one you are holding comes first.
if (/Android/i.test(navigator.userAgent)) APPS.reverse();
$('#files').innerHTML = APPS.map(([name, file]) => `<a href="${LATEST + file}" translate="no">${name}</a>`).join('') + `<small>${t('Android asks if your browser may install apps. Allow it once.')}</small>`;
const get = part('get'), field = $('#fall'); let crowd = [], hand = null;
sizes.push(() => {
  const gap = W < 700 ? W / 4.4 : Math.max(120, W / 9.5), size = gap * .8, nx = Math.ceil(W / gap) + 1, ny = Math.max(1, Math.floor(H * (W < 700 ? .42 : .47) / (gap * .9))); field.replaceChildren(); crowd = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const n = crowd.length, f = new Folder({ color: hue(i * 26 + j * 40 + 262), icon: ICONS[(n * 11 + 5) % ICONS.length] }), x = (i - (nx - 1) / 2) * gap + W / 2 + (j % 2 ? gap / 2 : 0) - gap / 4, y = gap * .62 + j * gap * .9; f.el.style.cssText = `width:${size}px;height:${size * 118 / 128}px`; field.append(f.el); crowd.push({ f, x, y, o: 0, v: 0, size, was: -1 }); }
});
get.hold.addEventListener('pointermove', e => { const r = get.hold.getBoundingClientRect(); hand = { x: e.clientX, y: e.clientY - r.top }; }); get.hold.addEventListener('pointerleave', () => { hand = null; });

// ---- everything that moves by itself
let time = 0;
each((ms, step) => {
  time += step; look(); const n = Math.ceil(step / .008), d = step / n;
  if (part('top').on) { if (!playing && !still.matches) { mHue += (wish - mHue) * .05; wish += step * 9; } mPath.style.fill = front(hue(mHue)); }
  if (room.far > 0 && room.left < 1) {
    let any = false; bars.forEach((b, i) => { const to = .18 + .82 * Math.exp(-((i - near) ** 2) / 7) + (near < 0 && !still.matches ? .05 * Math.sin(time * 1.6 + i * .55) : 0); for (let k = 0; k < n; k++) { b.v += (260 * (to - b.high) - 21 * b.v) * d; b.high += b.v * d; } b.el.style.transform = `scaleY(${b.high.toFixed(4)})`; });
    for (let k = 0; k < n; k++) { kv += (-300 * kick - 14 * kv) * d; kick += kv * d; } folder.draw(clamp(kick * -1.4, 0, 1), clamp(1 + kick * 1.2, .2, 1.4)); folder.el.style.transform = `scale(${1 - kick * .12}) rotate(${Math.sin(time * 1.1) * 1.2}deg)`;
  }
  if (drop.far > 0 && drop.left < 1) { lean += (leanTo - lean) * (1 - Math.exp(-13 * step)); for (let k = 0; k < n; k++) { gv += (-320 * gulp - 13 * gv) * d; gulp += gv * d; } lisbon.draw(lean, 1 + gulp * .5); lisbon.put(lisbon.x, lisbon.y, lisbon.size, 1 + gulp * .22); }
  if (ai.far > 0 && ai.left < 1) tidy(step);
  if (get.far > 0) for (const o of crowd) { const near = hand ? Math.exp(-((o.x - hand.x) ** 2 + (o.y - hand.y) ** 2) / (o.size * 1.25) ** 2) : 0, wind = still.matches ? 0 : .32 * Math.max(0, Math.sin(time * 1.1 - o.x * .006 + o.y * .004)) ** 6, to = Math.max(near, wind); for (let k = 0; k < n; k++) { o.v += (210 * (to - o.o) - 17 * o.v) * d; o.o += o.v * d; } const now = Math.round(o.o * 200); if (now === o.was) continue; o.was = now; o.f.draw(o.o, 1); o.f.el.style.transform = `translate(${o.x - o.size / 2}px,${o.y - o.size * .46 - o.o * o.size * .08}px) scale(${1 + .16 * o.o})`; }
});
const fresh = new IntersectionObserver(list => { if (list.some(e => e.isIntersecting)) { load(); fresh.disconnect(); } }, { rootMargin: '60% 0px' });
await document.fonts.load('600 100px Hanken').catch(() => {});
for (const p of parts) if (p.words) p.words.forEach(w => { w.style.opacity = 0; });
let last = 0; measure(); rest();
addEventListener('resize', () => { const w = document.documentElement.clientWidth; if (w === last && Math.abs(innerHeight - H) < 130) return; last = w; measure(); if (!playing) { rest(); many = []; wall.replaceChildren(); } });
last = W; document.documentElement.classList.remove('wait'); room.el.style.setProperty('--bg', ''); stand(room.el, deep(wearing.color), '--bg'); room.el.style.setProperty('--back', front(wearing.color)); fresh.observe(room.el);
if (still.matches || scrollY > H * .5) { mHue = wish; } else play(false);
