// Throw: your phone looks in from the edge of the computer, and your computer from the edge of the phone. Flick something at it and it is there.
import { Body, clamp, each, mix, pause, still, tween } from './spring.js';
import { back, color, Folder, HUES, PLAIN } from './folder.js';
import { OVER, port } from './port.js';
import { t } from './words.js';

const make = (kind, inner = '') => { const el = document.createElement('div'); el.className = kind; el.innerHTML = inner; return el; };
/** The other one, flat: a phone, or a computer on its foot. */
const drawn = desk => make('pal ' + (desk ? 'desk' : 'mobile'), `<div class="case"><div class="glass"><i></i><div class="tray"></div></div></div>${desk ? '<svg viewBox="0 0 90 34"><path d="M31 0H59L62 24H72Q80 24 80 34H10Q10 24 18 24H28Z"/></svg>' : ''}`);
// What both of them show when they meet. Every byte is one folder: eight colors nobody mixes up, and 32 icons.
const SEEN = [18, 49, 96, 143, 190, 253, 300, 347].map(hue => color(HUES.slice(1).reduce((a, b) => Math.abs(b - hue) < Math.abs(a - hue) ? b : a), hue > 60 && hue < 110 ? 0 : 1));
const ICONS = 'cat,dog,fish,bird,heart,star,moon,sun,umbrella,airplane-tilt,car,bicycle,camera,music-notes,key,crown,flower,tree,house,anchor,rocket,pizza,ice-cream,cake,guitar,balloon,ghost,lightning,snowflake,gift,book,bell'.split(',');
export const three = see => see.map(n => ({ color: SEEN[n >> 5], icon: ICONS[n & 31] }));

/** `app` is what the page lends: { phone, invoke, listen, say, told, drawing, caught }. */
export function thrower({ phone, invoke, listen, say, told, drawing, caught }, now) {
  let state = now ?? {}, trail = [], holding = false, meeting = null;
  const ways = port(!!phone), TOP = phone?.top ?? 0, size = phone ? [214, 176] : [152, 304], SMALL = .6, jobs = new Map();
  const pal = drawn(!!phone), glass = pal.querySelector('.glass'), fill = pal.querySelector('i'), tray = pal.querySelector('.tray');
  pal.id = 'pal'; pal.hidden = true; document.body.append(pal);
  /** `p` is how far it looks in: not at all, a bit (1), or all of it (2). */
  const where = p => { const seen = p < 1 ? .46 * p : mix(.46, 1.06, p - 1); return phone ? { x: innerWidth * .6 - size[0] / 2, y: -size[1] + (TOP + size[1]) * seen, r: mix(-9, 0, p - 1) } : { x: innerWidth - size[0] * seen - (p > 1 ? 14 * (p - 1) : 0), y: innerHeight * .5 - size[1] / 2, r: mix(-13, -3, p - 1) }; };
  const body = new Body({ p: 0, q: 0, f: 0 }, ({ p, q, f }) => {
    pal.hidden = p < .004 && !body.to.p; const { x, y, r } = where(p);
    pal.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${1 + q},${1 - q})`; fill.style.transform = `scaleY(${clamp(f)})`;
  });
  body.put({ p: 0, q: 0, f: 0 });
  const waits = () => [...jobs.values()].some(job => job.waits);
  const stand = () => body.go({ p: waits() ? 2 : holding ? holding === 'over' ? 2 : 1 : 0 }, { stiff: 190, loose: waits() || holding ? .56 : .9 });
  const nod = () => { body.v.q = 2.6; body.go({ q: 0 }, { stiff: 260, loose: .32 }); };

  // ---- in your hand
  const over = e => { const { x, y } = where(holding === 'over' ? 2 : 1), room = 26; return e.clientX > x - room && e.clientX < x + size[0] + room && e.clientY > y - room && e.clientY < y + size[1] + room; };
  function speed() { const last = trail.at(-1), first = trail.find(p => last && last[0] - p[0] < 90); if (!last || first === last || performance.now() - last[0] > 70) return [0, 0]; const d = Math.max(8, last[0] - first[0]); return [(last[1] - first[1]) / d, (last[2] - first[2]) / d]; }
  function follow(e) { trail.push([performance.now(), e.clientX, e.clientY]); if (trail.length > 24) trail.shift(); if (!state.near) return false; const is = over(e); if ((holding === 'over') !== is) { holding = is ? 'over' : 'near'; stand(); } return is; }
  /** Whether this goes over there: let go on top of it, or flicked that way. */
  function takes(e, into) { if (!state.near) return false; if (over(e)) return true; const [x, y] = speed(), least = into ? 1.7 : 1; return phone ? -y > least * .8 && -y > Math.abs(x) * .7 : x > least && x > Math.abs(y); }
  const rest = () => { holding = false; trail = []; stand(); };

  // ---- on its way there
  const early = new Map(), find = id => [...jobs].find(([, job]) => job.id === id) ?? [], buzz = () => { if (phone) invoke('buzz').catch(() => {}); };
  /** For what takes longer: it waits in the screen of the other one, and that fills up. */
  function wait(job) {
    job.arts.slice(0, 3).forEach((art, i) => { art.style.transform = `translate(-50%,-50%) translate(${i * -9}px,${i * 9}px) scale(${SMALL}) rotate(${i * 5}deg)`; tray.prepend(art); });
    fill.style.background = back(job.color ?? PLAIN); job.waits = true; body.at.f = 0; body.go({ f: job.far }); stand(); nod();
  }
  /** Something of yours, `things` as { art, folder, x, y, s, r, color } where they are on the screen now. */
  async function go(paths, things) {
    const hand = speed(), key = {}, job = { arts: things.map(one => one.art), color: things[0]?.color, far: 0 };
    if (!state.near) return say(t(phone ? 'Your computer isn’t here right now. Open Manilla there.' : 'Your phone isn’t here right now. Open Manilla there.'));
    holding = false; trail = []; jobs.set(key, job); stand(); buzz();
    job.show = ways.leave(things.slice(0, 6), hand).then(() => { job.left = true; });
    try { job.id = 'out' + await invoke('throw_to', { paths, spot: { wait: still.matches ? 0 : OVER } }); const p = early.get(job.id); if (p) { early.delete(job.id); hear(p); } } catch (why) { return fail(key, job, String(why)); }
    await job.show; await pause(420); if (jobs.has(key) && !job.over) wait(job);
  }
  async function fail(key, job, why) {
    job.over = true; if (job.came) { (await job.came).fall(); } await job.show;
    for (const art of job.arts) art.remove(); jobs.delete(key); body.go({ f: 0 }); stand(); say(t(why));
  }
  async function done(key, job) {
    job.over = true; await job.show;
    if (job.waits) { body.go({ f: 1 }, { stiff: 200, loose: .9 }); await pause(260); nod(); await pause(260); }
    for (const art of job.arts) art.remove(); jobs.delete(key); stand(); buzz();
    told(phone ? 'It’s on your computer.' : 'It’s on your phone.', () => invoke('throw_back', { id: +job.id.slice(3) }));
  }

  // ---- on its way here
  /** It comes in over the edge right when it left the other one. */
  function coming(p) {
    const job = { id: 'in' + p.id, arts: [], to: p.to }; jobs.set({ in: true }, job);
    job.came = pause(still.matches ? 0 : clamp(p.spot?.wait ?? 0, 0, 4000)).then(() => { buzz(); const show = ways.arrive(p.things.map(thing => { const own = drawing(thing); return { ...own, ghost: drawing(thing).art }; })); show.far(job.far ?? 0); job.now = show; return show; });
  }
  async function landed(key, job, p) { job.over = true; const from = await (await job.came).end(); buzz(); try { await caught({ ...p, to: job.to }, from); } finally { jobs.delete(key); } }

  function hear(p) {
    if (p.do === 'line') { state = p; if (!p.near && holding) rest(); meeting?.(); return; }
    if (p.do === 'coming') return coming(p);
    const id = (['nearer', 'caught', 'lost'].includes(p.do) ? 'in' : 'out') + p.id, [key, job] = find(id);
    if (p.do === 'lost') return job ? fail(key, job, p.why) : say(t(p.why));
    if (p.do === 'returned') return;
    if (!job) { if (p.do === 'there' || p.do === 'missed') early.set(id, p); return; }
    if (p.do === 'nearer') { job.far = p.far; return job.now?.far(p.far); }
    if (p.do === 'far') { job.far = p.far; if (job.waits) body.go({ f: p.far }, { stiff: 120, loose: 1 }); return; }
    if (p.do === 'there') return done(key, job); if (p.do === 'missed') return fail(key, job, p.why); if (p.do === 'caught') return landed(key, job, p);
  }
  listen('throw', ({ payload }) => hear(payload));

  // ---- getting to know each other
  /** One page, the same on both. They throw a folder to each other until they have found one another. */
  function meet() {
    return new Promise(over => {
      const el = make('', '<p></p>'), says = el.firstChild, a = drawn(true), b = drawn(false), ball = new Folder({ icon: 'heart', color: SEEN[3] }, { full: false }), shown = [0, 1, 2].map(() => new Folder({}, { full: false }));
      el.id = 'meet'; el.tabIndex = -1; el.append(a, b, ball.el, ...shown.map(f => f.el)); document.body.append(el); el.focus(); window.PHONE?.wears(el, false);
      let every = 0, gone = false, asks = false, place = null, was = '', late = false, new_ = false, turn = -1, refused = false, begun = performance.now();
      const pick = (text, go) => { const b = document.createElement('button'); b.textContent = t(text); b.onclick = e => { e.stopPropagation(); go(); }; return b; };
      const line = (text, parts = {}) => { const s = document.createElement('span'); s.append(...t(text).split(/\{(\w+)\}/).map((bit, i) => i % 2 ? parts[bit] : bit).filter(Boolean)); return s; };
      const here = (computer, mobile) => phone ? mobile : computer;
      const stage = () => state.near ? 'near' : state.see ? state.said ? 'said' : 'see' : state.known ? 'away' : 'look';
      const three_ = new Body({ k: 0, out: 0 }, () => {}), kick = [new Body({ q: 0 }, () => {}), new Body({ q: 0 }, () => {})];
      const catches = i => { kick[i].v.q = 2.2; kick[i].go({ q: 0 }, { stiff: 300, loose: .3 }); };
      /** Other ways than Wi-Fi: Android opens a line over the cable once you allow it, and a computer can be told where to look. */
      const other = () => !phone ? [pick('Type its address.', type)] : [...place?.at ? [line('Its address is {at}.', { at: place.at })] : [], ...place?.cable ? [line('{turn} for the cable. Your computer may use your phone’s internet then.', { turn: pick('Turn on USB tethering', () => invoke('tether').catch(why => say(t(why)))) })] : []];
      async function type() {
        asks = true; const input = document.createElement('input'), s = document.createElement('small'); input.setAttribute('aria-label', t('Its address')); input.placeholder = '192.168.0.12'; input.spellcheck = false; input.autocapitalize = 'none'; input.maxLength = 120;
        s.append(line('It’s on your phone, on this same page. A name works too.'), ' ', pick('Never mind', () => { asks = false; write(); })); says.replaceChildren(line('My phone is at'), input, s); input.focus(); input.onclick = e => e.stopPropagation();
        input.onkeydown = async e => { e.stopPropagation(); if (e.key !== 'Enter') return; e.preventDefault(); const name = input.value.trim(); if (!name) return; try { await invoke('throw_at', { name }); s.textContent = t('Looking there…'); setTimeout(() => { if (asks && !gone) s.textContent = t('Nobody there yet. Is Manilla open on your phone, on this page?'); }, 6000); } catch (why) { s.textContent = t(String(why)); } };
      }
      function write() {
        if (gone) return; const at = stage(); let rows, small = [];
        if (at === was && at !== 'look' || asks && at === 'look') return; asks = false;
        if (at === 'see') { three(state.see).forEach((look, i) => { shown[i].wear(look); }); three_.go({ k: 1, out: 0 }, { stiff: 150, loose: .55 }); if (phone) invoke('buzz').catch(() => {}); }
        if (at === 'near' && (was === 'said' || was === 'see')) { new_ = true; three_.go({ out: 1 }, { stiff: 70, loose: .95, then: () => { three_.put({ k: 0, out: 0 }); catches(phone ? 0 : 1); } }); if (phone) invoke('buzz').catch(() => {}); }
        if ((at === 'look' || at === 'away') && three_.to.k) three_.go({ k: 0, out: 0 }, { stiff: 200, loose: 1 });
        if (at === 'look' && (was === 'see' || was === 'said')) refused = true;
        const how = here('Pick something up and flick it to the right.', 'Hold something, then flick it up.');
        if (at === 'look') { rows = [line(here('Open Manilla on your phone, press the M, and then “throw”.', 'Open Manilla on your computer, press the M, and then “throw”.'))]; small = [line(refused ? 'That didn’t match. Looking again.' : late ? 'Still looking. Are both on the same Wi‑Fi, with this page open?' : 'On the same Wi‑Fi, or with a cable. Nothing goes through the internet.'), ...other()]; }
        if (at === 'see') { rows = [line(here('Do you see these three on your phone too?', 'Do you see these three on your computer too?')), line('{yes} {no}', { yes: pick('Yes', () => invoke('throw_same', { yes: true })), no: pick('No', () => { invoke('throw_same', { yes: false }); }) })]; rows[1].className = 'words'; }
        if (at === 'said') { rows = [line(here('Now say yes on your phone.', 'Now say yes on your computer.'))]; }
        const forget = () => pick(here('Forget this phone.', 'Forget this computer.'), async () => { await invoke('throw_forget'); state = await invoke('throw_state') ?? {}; new_ = false; write(); invoke('throw_meet', { on: true }); });
        if (at === 'near') { rows = [line(new_ ? 'You can throw now.' : here('Your phone is here.', 'Your computer is here.'))]; small = [line(how), ...new_ ? [] : [forget()]]; }
        if (at === 'away') { rows = [line(here('Open Manilla on your phone, and you can throw.', 'Open Manilla on your computer, and you can throw.'))]; small = [line('On the same Wi‑Fi, or with a cable.'), forget()]; }
        was = at; el.dataset.at = at;
        const s = document.createElement('small'); small.forEach((bit, i) => s.append(...i ? [' ', bit] : [bit])); says.replaceChildren(...rows, ...small.length ? [s] : []);
        if (!still.matches) says.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2,1.2,.4,1)' });
      }
      const stop = each(ms => {
        // The two of them stand on one line, as wide apart as there is room for.
        const u = Math.min(innerWidth / 760, innerHeight / 860, 1.5) * (innerWidth < 620 ? 1.22 : 1), floor = innerHeight * (phone ? .47 : .5), ax = innerWidth / 2 - 175 * u, bx = innerWidth / 2 + 195 * u, { k, out } = three_.at, seen = clamp(k), low = seen * (1 - out);
        const put = (one, x, w, h, s, i) => { const q = clamp(kick[i].at.q, -.2, .2), away = low * 70 * u * (i ? 1 : -1); one.style.transform = `translate(${x - w / 2 + away}px,${floor - h}px) scale(${s * (1 + q) * (1 - low * .28)},${s * (1 - q) * (1 - low * .28)})`; one.style.opacity = 1 - clamp(low); };
        put(a, ax, 214, 176, u, 0); put(b, bx, 152, 304, u * .62, 1);
        const A = [ax, floor - 108 * u], B = [bx, floor - 94 * u];
        // One arc a second, and whoever catches it gives a little.
        const T = 1150, n = Math.floor((ms - begun) / T), p = still.matches ? .5 : (ms - begun) / T - n, dir = n % 2 ? [B, A] : [A, B], flies = !seen && was !== 'said' && was !== 'see', e = clamp((p - .08) / .74), size = (e <= 0 || e >= 1 ? .52 : .52 + .5 * Math.sin(e * Math.PI)) * u;
        if (n !== turn) { turn = n; const next = (n * 5 + 2) % 8; ball.wear({ icon: ICONS[(n * 11 + 4) % 32], color: SEEN[Math.abs(next)] }); }
        if (e >= 1 && ball.at !== n) { ball.at = n; if (flies && !still.matches) catches(n % 2 ? 0 : 1); }
        ball.el.style.transform = `translate(${mix(dir[0][0], dir[1][0], e) - 64}px,${mix(dir[0][1], dir[1][1], e) - Math.sin(e * Math.PI) * 190 * u - 59}px) rotate(${(n % 2 ? -1 : 1) * 360 * e}deg) scale(${size * clamp(p * 14) * clamp((1 - p) * 14)})`; ball.el.style.opacity = flies ? 1 : 0;
        // The three folders come out of the middle, and in the end they go over to the other one.
        const wide = Math.min(innerWidth / 3.5, 230), big = Math.min(wide / 138, 1.5), to = phone ? A : B;
        shown.forEach((f, i) => { const o = clamp(out * 1.5 - i * .22), x = mix(innerWidth / 2 + (i - 1) * wide * k, to[0], o), y = mix(floor - 150 * u - (i === 1 ? 26 : 0) * u, to[1], o) - Math.sin(o * Math.PI) * 120 * u; f.el.style.opacity = k > .02 && o < 1 ? 1 : 0; f.el.style.transform = `translate(${x - 64}px,${y - 59}px) rotate(${(i - 1) * 6 * k * (1 - o) + Math.sin(ms / 700 + i * 2) * 2}deg) scale(${Math.max(0, k) * mix(big, .3, o)})`; });
      });
      if (phone) { const see = () => invoke('throw_where').then(found => { if (JSON.stringify(found) !== JSON.stringify(place)) { place = found; if (stage() === 'look') write(); } }, () => {}); see(); every = setInterval(see, 2500); }
      const waiting = setTimeout(() => { late = true; if (stage() === 'look') { was = ''; refused = false; write(); } }, 14000);
      tween(320, k => { el.style.opacity = k; }); meeting = write; write(); if (!state.known) invoke('throw_meet', { on: true });
      async function leave() {
        if (gone) return; gone = true; meeting = null; clearTimeout(waiting); clearInterval(every); invoke('throw_meet', { on: false }).catch(() => {}); removeEventListener('keydown', key, true); el.style.pointerEvents = 'none';
        await tween(260, k => { el.style.opacity = 1 - k; }); stop(); three_.end(); el.remove(); window.PHONE?.wears(); over();
      }
      const key = e => { if (e.key === 'Escape') { e.preventDefault(); leave(); } if (e.target.tagName !== 'INPUT' || e.key === 'Escape') e.stopImmediatePropagation(); };
      addEventListener('keydown', key, true); el.onclick = leave;
    });
  }
  addEventListener('resize', () => body.draw(body.at));
  return { /** Whether something is just coming in, so it isn't shown twice. */ get landing() { return [...jobs.keys()].some(key => key.in); }, get near() { return !!state.near; }, get known() { return !!state.known; }, begin() { trail = []; if (state.near) { holding = 'near'; stand(); } }, follow, takes, rest, go, meet, pal };
}
