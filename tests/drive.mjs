// Uses the real app the way a person would, on real files.
//   xvfb-run dbus-run-session -- node tests/drive.mjs target/debug/manilla
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { phone } from './other.mjs';

const win = process.platform === 'win32', app = process.argv[2], PICTURES = process.env.PICTURES || 'tests/pictures', wait = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(PICTURES, { recursive: true });
/** A picture of a hill at night, in one color. */
const png = (w, h, [r, g, b]) => {
  const rows = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.of(0), Buffer.concat(Array.from({ length: w }, (_, x) => { const sun = Math.hypot(x - w * .7, y - h * .35) < h * .14, hill = y > h * .7 + Math.sin(x / w * 5) * h * .12; return Buffer.from(sun ? [255, 244, 214] : hill ? [r >> 1, g >> 1, b >> 1] : [r, g, b]); }))])));
  const part = (kind, data) => { const body = Buffer.concat([Buffer.from(kind), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(crc32(body)); return Buffer.concat([n, body, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(rows)), part('IEND', Buffer.alloc(0))]);
};
// A home of its own, so nothing of yours is touched. Windows doesn't let its folders be moved for one app, so there it is one new folder.
const home = win ? homedir() : mkdtempSync(join(tmpdir(), 'manilla-')), docs = join(home, 'Documents'), base = join(docs, 'Manilla test');
const env = { ...process.env, ...(win ? {} : { HOME: home, XDG_DATA_HOME: join(home, '.local/share'), XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LANG: process.env.LOOK_LANG || 'en_US.UTF-8', LC_ALL: '' }) };
if (!win) {
  for (const d of ['Downloads', 'Desktop', 'Documents', 'Pictures', 'Music', 'Videos', '.config', '.local/share']) mkdirSync(join(home, d), { recursive: true });
  writeFileSync(join(home, '.config/user-dirs.dirs'), [['DOWNLOAD', 'Downloads'], ['DESKTOP', 'Desktop'], ['DOCUMENTS', 'Documents'], ['PICTURES', 'Pictures'], ['MUSIC', 'Music'], ['VIDEOS', 'Videos']].map(([k, v]) => `XDG_${k}_DIR="$HOME/${v}"\n`).join(''));
}
const desktop = join(home, 'Desktop'), hand = (...a) => String(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'tests/hand.ps1', ...a.map(String)])).trim();
rmSync(base, { recursive: true, force: true }); for (const n of ['Journey', 'Praia']) rmSync(join(desktop, n), { recursive: true, force: true });
for (const d of ['Trip/Deep/Deeper', 'Empty', 'Lots']) mkdirSync(join(base, d), { recursive: true });
const photos = { 'Dawn.png': [240, 150, 110], 'Field.png': [120, 170, 110], 'Night.png': [40, 60, 110], 'Sea.png': [70, 150, 190] };
for (const [name, color] of Object.entries(photos)) writeFileSync(join(base, name), png(480, 320, color));
writeFileSync(join(base, 'Letter.txt'), 'hello'); writeFileSync(join(base, 'Café à noite.txt'), 'olá'); writeFileSync(join(base, '.secret'), 'x'); writeFileSync(join(base, 'broken.png'), 'not a picture');
writeFileSync(join(base, 'Trip/Deep/Deeper/treasure map.txt'), 'x'); writeFileSync(join(base, 'Trip/Boat.png'), png(300, 200, [200, 90, 90]));
for (let i = 0; i < 4000; i++) writeFileSync(join(base, 'Lots', `Note ${i + 1}.txt`), '');

const x = (...a) => String(execFileSync('xdotool', a.map(String))).trim();
let page, asked = 0, at = [0, 0]; const waiting = new Map();
const cdp = async (method, params) => {
  if (page?.readyState !== 1) {
    const tab = (await (await fetch('http://127.0.0.1:9222/json')).json()).find(t => t.type === 'page' && t.url.includes('tauri')); page = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((yes, no) => { page.onopen = yes; page.onerror = no; }); page.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m); };
  }
  const id = ++asked; return (await new Promise(yes => { waiting.set(id, yes); page.send(JSON.stringify({ id, method, params })); })).result;
};
const inside = async code => {
  if (win) { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${code}\n})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; }
  return new Promise((yes, no) => { const line = connect(9222, '127.0.0.1', () => line.end(code)); let said = ''; line.on('data', d => said += d).on('error', no).on('end', () => { try { const a = JSON.parse(said); a?.error ? no(new Error(a.error)) : yes(a?.ok); } catch { no(new Error('no answer: ' + said)); } }); });
};
const until = async (what, ask, ms = 5000) => { const from = Date.now(); let last; for (;;) { let got; try { got = await ask(); } catch (e) { last = e.message; } if (got) return got; if (Date.now() - from > ms) throw new Error(`never happened: ${what} ${last ?? ''}`); await wait(40); } };

// ---- a hand
let corner = [0, 0], buttons = 0;
const mouse = (type, more = {}) => cdp('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: buttons === 2 ? 'right' : buttons ? 'left' : 'none', buttons, ...more });
const move = async (px, py, steps = 1) => { const [a, b] = at; for (let i = 1; i <= steps; i++) { at = [Math.round(a + (px - a) * i / steps), Math.round(b + (py - b) * i / steps)]; if (win) await mouse('mouseMoved'); else x('mousemove', corner[0] + at[0], corner[1] + at[1]); await wait(16); } };
const down = async (right, n = 1) => { buttons = right ? 2 : 1; if (win) await mouse('mousePressed', { clickCount: n, modifiers: ctrl ? 2 : 0 }); else x('mousedown', right ? 3 : 1); };
const up = async (right, n = 1) => { if (win) { await mouse('mouseReleased', { clickCount: n, modifiers: ctrl ? 2 : 0 }); } else x('mouseup', right ? 3 : 1); buttons = 0; };
let ctrl = false;
const click = async ([px, py], { right = false, twice = false, withCtrl = false } = {}) => { await move(px, py); await wait(30); if (withCtrl) { ctrl = true; if (!win) x('keydown', 'ctrl'); } for (let n = 1; n <= (twice ? 2 : 1); n++) { await down(right, n); await wait(25); await up(right, n); await wait(45); } if (withCtrl) { ctrl = false; if (!win) x('keyup', 'ctrl'); } };
const CODES = { Return: ['Enter', 13], Escape: ['Escape', 27], Delete: ['Delete', 46], BackSpace: ['Backspace', 8], F2: ['F2', 113], Up: ['ArrowUp', 38], Right: ['ArrowRight', 39] };
const key = async combo => {
  if (!win) return void x('key', '--clearmodifiers', combo);
  const parts = combo.split('+'), last = parts.pop(), [k, code] = CODES[last] ?? [parts.includes('shift') ? last.toUpperCase() : last, last.toUpperCase().charCodeAt(0)], modifiers = (parts.includes('alt') ? 1 : 0) | (parts.includes('ctrl') ? 2 : 0) | (parts.includes('shift') ? 8 : 0), text = k === 'Enter' ? '\r' : undefined;
  await cdp('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code: CODES[last] ? k : 'Key' + last.toUpperCase(), windowsVirtualKeyCode: code, modifiers, text }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, windowsVirtualKeyCode: code, modifiers });
};
const type = async text => { if (!win) return void x('type', '--delay', 18, text); for (const c of text) { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: c, text: c }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: c }); } };
const picture = async name => { if (win) writeFileSync(join(PICTURES, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')); else execFileSync('import', ['-window', 'root', join(PICTURES, name + '.png')]); };

// ---- what is on the page
const names = () => inside(`return app.here.order.filter(o=>!o.gone).map(o=>o.item.name)`), title = () => inside(`return document.getElementById('title').textContent`), says = () => inside(`return document.getElementById('says').textContent`), toast = () => inside(`const t=document.getElementById('toast');return t.classList.contains('on')?t.textContent:''`);
const calm = async () => { let was, still = 0; await until('it is still', async () => { const now = await inside(`return JSON.stringify(app.here.order.filter(o=>o.el).map(o=>[o.body.at.x,o.body.at.y,o.body.at.s].map(v=>Math.round(v*10))).concat([...document.querySelectorAll('#hero>*,.layer.old')].map(e=>e.outerHTML.slice(0,400))))`), same = now === was && !now.includes('layer old'); was = now; still = same ? still + 1 : 0; if (still < 3) await wait(45); return still >= 3; }); };
const spot = async name => { await calm(); return until(`${name} is there`, () => inside(`const o=app.here.order.find(o=>o.item.name===${JSON.stringify(name)}&&!o.gone);if(!o?.el)return null;const r=o.el.querySelector('.art').getBoundingClientRect();return[r.left+Math.min(r.width/2,220),r.top+r.height*.6]`)); };
const button = async (where, text) => until(`${text} can be pressed`, () => inside(`const b=[...document.querySelectorAll(${JSON.stringify(where + ' button')})].find(b=>b.textContent===${JSON.stringify(text)});if(!b||!b.offsetParent||b.closest('#menu')?.getAnimations().length)return null;const r=b.getBoundingClientRect();return r.width?[r.left+r.width/2,r.top+r.height/2]:null`));
const word = text => inside(`const b=[...document.querySelectorAll('#fresh button')].find(b=>b.textContent===${JSON.stringify(text)})?.getBoundingClientRect();return b&&[b.x+b.width/2,b.y+b.height/2]`);
const mark = () => inside("const r=document.querySelector('#mark svg').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]"), said = () => inside("return document.querySelector('#fresh p')?.textContent??''");
const enter = async name => { await click(await spot(name), { twice: !await inside(`return !app.here.path`) }); await until(`inside ${name}`, async () => await title() === name); await calm(); };
const drag = async (from, to, midway) => { const a = await spot(from), b = Array.isArray(to) ? to : await spot(to); await move(...a); await down(); await move(a[0] + 12, a[1] + 8, 3); await move(...b, 14); await wait(250); if (midway) await midway(); await up(); };
const has = (...p) => existsSync(join(base, ...p));
let bad = 0, worn;
/** What it really takes: memory that is shared with other programs counts by its share. */
const memory = () => win ? String(execFileSync('powershell', ['-NoProfile', '-Command', `$ids = @(${manilla.pid}); do { $n = $ids.Count; $ids += @(Get-CimInstance Win32_Process | ? { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | % { [int]$_.ProcessId }) } while ($ids.Count -gt $n); ($ids | % { $id = $_; $p = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess=$id"; "$($p.Name) $([math]::Round($p.WorkingSetPrivate / 1MB)) MB" }) -join ', '`])).trim() : readdirSync('/proc').filter(p => /^\d+$/.test(p)).map(p => { try { const name = readFileSync(`/proc/${p}/comm`, 'utf8').trim(), m = readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'); return /manilla|WebKit/i.test(name) && [name, Math.round(m.match(/^Pss:\s+(\d+)/m)[1] / 1024)]; } catch { return null; } }).filter(Boolean).map(([n, m]) => `${n} ${m} MB`).join(', ');
const check = (name, ok, more = '') => { console.log(ok ? '  ok  ' : ' BAD  ', name, ok ? '' : more); if (!ok) bad++; };
const step = async (name, go) => { try { await go(); check(name, true); } catch (e) { check(name, false, `${e.message} | on the page: ${JSON.stringify(await names().catch(() => 0))?.slice(0, 300)} toast: ${await toast().catch(() => '')}`); await picture('bad-' + name.replace(/\W+/g, '-')).catch(() => {}); await key('Escape'); await wait(200); } };
const is = (a, b, what = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what} ${JSON.stringify(a)?.slice(0, 200)} is not ${JSON.stringify(b)?.slice(0, 200)}`); };

// Its own copy, because it will put a new version in its place.
const place = mkdtempSync(join(tmpdir(), 'manilla-app-')), exe = join(place, win ? 'Manilla.exe' : 'Manilla'), UPDATES = 53999, SERVER = 53998, VERSION = readFileSync('Cargo.toml', 'utf8').match(/^version = "(.*)"/m)[1]; copyFileSync(app, exe); env.MANILLA_UPDATES = `http://127.0.0.1:${UPDATES}`; env.MANILLA_SERVER = `http://127.0.0.1:${SERVER}`; let expected = false;
// Signs in somebody called Sam, but only who can show that they are the one who asked.
let asks = '', left = 0; createServer((ask, answer) => {
  const url = new URL(ask.url, 'http://x'), json = (what, status = 200) => { answer.writeHead(status, { 'content-type': 'application/json' }); answer.end(JSON.stringify(what)); };
  if (url.pathname === '/auth/v1/authorize') { asks = url.searchParams.get('code_challenge'); answer.writeHead(302, { location: url.searchParams.get('redirect_to') + '?code=abc' }); return answer.end(); }
  if (url.pathname === '/auth/v1/logout') { left++; return json({}); }
  let body = ''; ask.on('data', d => body += d).on('end', () => { const { auth_code, code_verifier, refresh_token } = JSON.parse(body || '{}'); json({ access_token: 'a', refresh_token: 'r', user: { email: 'sam@example.com', user_metadata: { full_name: 'Sam Moon' } } }, refresh_token === 'r' || auth_code === 'abc' && createHash('sha256').update(code_verifier).digest('base64url') === asks ? 200 : 400); });
}).listen(SERVER, '127.0.0.1').unref();
// A phone in the same house, that catches what is thrown at it.
const friends = new Map(), mobile = { me: 'a phone', friends, meet: true, yes: see => { mobile.see = see; return new Promise(yes => { mobile.sure = yes; }); } }, lines = [], other = await phone(mobile, line => lines.push(line)), sure = () => lines.findLast(l => l.sure && !l.closed); env.MANILLA_NEAR = `127.0.0.1:${other.port}`;
if (win && process.env.CI) console.log('       animations on:', hand('lively'));
const begun = Date.now(), manilla = spawn(exe, [], { stdio: 'inherit', env }); let ended = false; manilla.on('exit', () => { ended = true; });
const film = !win && process.env.FILM && spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'x11grab', '-framerate', '30', '-video_size', '1280x800', '-i', process.env.DISPLAY, '-c:v', 'libx264', '-qp', '16', '-preset', 'ultrafast', process.env.FILM], { stdio: ['pipe', 'inherit', 'inherit'] });
await until('it opens', () => inside('return !!window.app'), 25000); console.log('       open after', Date.now() - begun, 'ms');
let id; const desk = !win && spawn(process.env.PYTHON || '/usr/bin/python3', ['tests/desk.py', desktop], { env, stdio: 'ignore' });
if (!win) { await wait(300); id = await until('its window', () => x('search', '--onlyvisible', '--name', '^Manilla$').split('\n')[0]); x('windowfocus', id); const g = x('getwindowgeometry', '--shell', id); corner = [+g.match(/X=(-?\d+)/)[1], +g.match(/Y=(-?\d+)/)[1]]; }
await wait(700);

console.log('       memory', memory());
await step('your places', async () => { is(await title(), 'Your stuff'); const n = await names(); for (const w of ['Downloads', 'Documents', 'Pictures']) if (!n.includes(w)) throw new Error(JSON.stringify(n)); await picture('1-places'); });
await step('into a folder and further', async () => { await enter('Documents'); await enter('Manilla test'); const n = await names(); is(n.slice(0, 3), ['Empty', 'Lots', 'Trip']); if (n.includes('.secret')) throw new Error('hidden things show'); is(n.length, 10); });
await step('pictures show themselves', async () => { await until('small pictures', () => inside(`const i=[...document.querySelectorAll('img.tile')];return i.length===4&&i.every(i=>i.naturalWidth>0)`)); await until('a broken one is a sheet', () => inside(`return app.here.order.find(o=>o.item.name==='broken.png').el.querySelector('.sheet')?.textContent==='png'`)); await picture('2-room'); });
await step('a new folder named by typing', async () => { await key('ctrl+shift+n'); await until('it asks for a name', () => inside(`return document.activeElement.isContentEditable`)); await type('Beach'); await key('Return'); await until('Beach on the disk', () => has('Beach')); await until('it got an icon', () => inside(`return app.here.order.find(o=>o.item.name==='Beach')?.folder.look.icon`)); });
await step('drag a picture into it', async () => { await drag('Sea.png', 'Beach', () => picture('3-drag')); await until('it moved', () => has('Beach', 'Sea.png') && !has('Sea.png')); await until('it is gone from here', async () => !(await names()).includes('Sea.png')); });
await step('undo brings it back', async () => { await click(await button('#toast', 'Undo')); await until('it is back', () => has('Sea.png') && !has('Beach', 'Sea.png')); await spot('Sea.png'); });
await step('copy two and paste', async () => { await click(await spot('Dawn.png')); await click(await spot('Night.png'), { withCtrl: true }); await key('ctrl+c'); await wait(250); await enter('Beach'); await key('ctrl+v'); await until('copies', () => has('Beach', 'Dawn.png') && has('Beach', 'Night.png')); if (!has('Dawn.png')) throw new Error('the first one is gone'); is(readFileSync(join(base, 'Beach/Dawn.png')).equals(readFileSync(join(base, 'Dawn.png'))), true, 'same inside'); await spot('Night.png'); });
await step('paste again keeps both', async () => { const n = readdirSync(join(base, 'Beach')).length; await key('ctrl+v'); await until('four of them', () => readdirSync(join(base, 'Beach')).length === n + 2); await picture('4-both'); });
await step('and undo that', async () => { await key('ctrl+z'); await until('two again', () => is(readdirSync(join(base, 'Beach')).filter(n => n !== 'desktop.ini').sort(), ['Dawn.png', 'Night.png']) === undefined); });
await step('back out', async () => { await wait(300); await key('alt+Up'); await until('the test folder', async () => await title() === 'Manilla test'); await calm(); });
await step('cut and paste moves', async () => { await click(await spot('Letter.txt')); await key('ctrl+x'); await wait(250); await enter('Trip'); await key('ctrl+v'); await until('moved', () => has('Trip', 'Letter.txt') && !has('Letter.txt')); await wait(300); await key('alt+Up'); await until('back', async () => await title() === 'Manilla test'); });
await step('rename keeps the ending', async () => { await click(await spot('Field.png')); await key('F2'); await until('editing', () => inside(`return document.activeElement.isContentEditable`)); await type('Meadow'); await key('Return'); await until('renamed', () => has('Meadow.png') && !has('Field.png')); await spot('Meadow.png'); });
await step('a taken name says no', async () => { await click(await spot('Meadow.png')); await key('F2'); await until('editing', () => inside(`return document.activeElement.isContentEditable`)); await type('Dawn'); await key('Return'); await until('it says why', toast); is([has('Meadow.png'), has('Dawn.png')], [true, true]); await spot('Meadow.png'); });
await step('throw away and get back', async () => { await click(await spot('Meadow.png')); await key('Delete'); await until('gone', () => !has('Meadow.png')); await wait(400); await key('ctrl+z'); await until('back', () => has('Meadow.png')); await spot('Meadow.png'); });
await step('make it yours', async () => {
  await click(await spot('Trip'), { right: true }); await picture('5-menu'); await click(await button('#menu', 'Make it yours')); await until('the big one', () => inside(`return !document.getElementById('look').hidden`)); await wait(600); await type('music'); await wait(300);
  const w = await inside(`const r=document.getElementById('wave').getBoundingClientRect();return[r.left+r.width*.62,r.bottom-r.height*.12]`); await move(...w, 12); await wait(500); await picture('6-yours'); await down(); await wait(40); await up(); await wait(200); await key('Return');
  const seen = () => inside(`const o=app.here.order.find(o=>o.item.name==='Trip');return JSON.stringify([o.item.look,o.folder?.look,document.getElementById('look').hidden,document.getElementById('word').textContent,document.hasFocus()])`);
  const look = await until('it wears it', () => inside(`const o=app.here.order.find(o=>o.item.name==='Trip');return o.item.look?.icon&&o.item.look?.color&&document.getElementById('look').hidden&&o.folder?.look`)).catch(async e => { throw new Error(e.message + ' ' + await seen()); }); await calm(); await picture('7-worn'); worn = look;
});
await step('two clicks on the big one open it once', async () => { const small = () => inside(`const r=document.querySelector('#hero svg')?.getBoundingClientRect();return !!r&&document.getElementById('look').hidden&&r.width<200&&r.top<200`); await click(await until('the big one', () => inside(`const r=document.querySelector('#hero svg').getBoundingClientRect();return[r.left+r.width/2,r.top+r.height*.7]`)), { twice: true }); await wait(500); await key('Escape'); await until('it is back in its place', small); await calm(); });
await step('it keeps it when another program moves it', async () => { await wait(400); renameSync(join(base, 'Trip'), join(base, 'Journey')); await until('the new name', async () => (await names()).includes('Journey')); const look = await until('its look', () => inside(`return app.here.order.find(o=>o.item.name==='Journey')?.item.look`)); is([look.icon, look.color], [worn.icon, worn.color]); });
/** What the system shows for this folder: the file of its icon, and on Windows also the color it really draws. */
const wears = path => {
  if (!win) { const file = String(execFileSync('gio', ['info', '-a', 'metadata::custom-icon', path], { env })).match(/custom-icon: file:\/\/(\S+)/)?.[1]; return file && existsSync(decodeURIComponent(file)) ? file : null; }
  try { return readFileSync(join(path, 'desktop.ini'), 'utf16le').match(/IconResource=(.*),0/)?.[1] ?? null; } catch { return null; }
};
await step('the system shows its look too', async () => { const file = await until('an icon', () => wears(join(base, 'Journey'))); if (win) { const [r, , b] = hand('icon', join(base, 'Journey'), resolve(PICTURES, 'icon.png')).split(' ').map(Number); if (b < r + 40) throw new Error(`Windows shows ${r} ${b}`); } });
await step('put it on the desktop', async () => { const before = wears(join(base, 'Journey')); await click(await spot('Journey'), { right: true }); await click(await button('#menu', 'Put on the desktop')); await until('it is there', () => existsSync(join(desktop, 'Journey')) && !has('Journey')); await until('with its look', () => wears(join(desktop, 'Journey')) === before); await wait(500); await picture('7-desktop'); });
await step('and back, still with its look', async () => { await key('ctrl+z'); await until('back', () => has('Journey')); await until('its look', () => wears(join(base, 'Journey'))); await spot('Journey'); });
await step('it finds a phone, and they get to know each other', async () => {
  is(lines.length, 0, 'it called before you asked'); await click(await mark()); await click(await until('throw', () => word('throw'))); await until('three folders', () => inside("return document.getElementById('meet')?.dataset.at==='see'"), 9000); await wait(900); await picture('8-three');
  is(await inside("return [...document.querySelectorAll('#meet > .folder')].filter(f=>+f.style.opacity===1).length"), 3); await click(await button('#meet', 'Yes')); await until('it waits for the phone', () => inside("return document.getElementById('meet').dataset.at==='said'")); if (sure()) throw new Error('it did not wait'); mobile.sure(true);
  await until('they know each other', () => inside("return document.getElementById('meet').dataset.at==='near'")); await wait(1500); await picture('8-near'); await key('Escape'); await until('back', () => inside("return !document.getElementById('meet')")); mobile.meet = false; mobile.yes = () => { throw new Error('it asked again'); };
});
await step('flick a picture to the phone', async () => {
  if (win && process.env.CI) is(await inside("return matchMedia('(prefers-reduced-motion: reduce)').matches"), false, 'animations are on');
  const [a, b] = await spot('Dawn.png'); await move(a, b); await down(); await move(a - 60, b + 40, 6); await wait(300); await until('the phone looks in', () => inside("return !document.getElementById('pal').hidden")); await picture('9-looks-in'); await move(a + 240, b + 50, 5); await up(); await wait(1000); await picture('9-dance');
  await until('it is there', () => sure()?.caught.length === 1, 8000); is(sure().caught[0].files[0].equals(readFileSync(join(base, 'Dawn.png'))), true, 'the same picture'); await until('it says so', async () => (await toast()).startsWith('It’s on your phone.'), 8000); is(has('Dawn.png'), true); await spot('Dawn.png');
});
await step('and take it back', async () => { await click(await button('#toast', 'Undo')); await until('the phone knows', () => sure().said.some(s => s.do === 'back' && s.id === sure().caught[0].id)); });
await step('a whole folder, from the menu', async () => { await calm(); await click(await spot('Journey'), { right: true }); await click(await button('#menu', 'Throw to your phone')); await until('all of it', () => sure()?.caught.length === 2, 8000); const { list } = sure().caught[1]; is([list[0].path, list[0].look.icon, list.some(e => e.path === 'Journey/Deep/Deeper/treasure map.txt')], ['Journey', worn.icon, true]); await until('it says so', async () => (await toast()).startsWith('It’s on your phone.'), 8000); });
await step('the phone throws something here', async () => {
  const big = Buffer.alloc(3e6, 'manilla '); sure().throw(7, [{ path: 'From my phone', dir: true, look: { icon: 'cat', color: [.73, .165, 300] } }, { path: 'From my phone/what: this?.txt', bytes: Buffer.from('hi') }, { path: 'Letter.txt', bytes: big }], { wait: 600 }); await wait(1300); await picture('10-comes');
  await until('it is on the disk', () => has('From my phone')); is(readFileSync(join(base, 'From my phone/what_ this_.txt'), 'utf8'), 'hi'); is(readFileSync(join(base, 'Letter.txt')).equals(big), true); is(readdirSync(base).filter(n => n.startsWith('.manilla')), []); await until('it says so', async () => (await toast()).startsWith('Caught 2 things.'), 6000); await wait(250); await picture('10-lands');
  await spot('From my phone'); is(await inside("return app.here.order.find(o=>o.item.name==='From my phone').item.look.icon"), 'cat'); await click(await button('#toast', 'Undo')); await until('gone again', () => !has('From my phone') && !has('Letter.txt'));
});
await step('half a throw leaves nothing', async () => { const was = readdirSync(base).sort(), line = sure(); line.throw(8, [{ path: 'half.bin', bytes: Buffer.alloc(9e5) }], null, false); await wait(500); line.end(); await wait(700); await until('it is gone', () => is(readdirSync(base).sort(), was) === undefined); await until('it says so', async () => (await toast()).startsWith('It got lost'), 6000); });
await step('it finds the phone again by itself', async () => { await until('a new line', sure, 9000); await until('the page knows', () => inside('return app.toss.near')); });
await step('a stranger gets nothing', async () => { const before = lines.length; friends.clear(); sure().end(); await until('it tried', () => lines.length > before, 9000); await wait(600); is(sure() ?? null, null); is(await inside('return app.toss.near'), false); await until('all still', async () => !(await toast()), 6000); });
await step('one nobody dressed looks the same on the desktop', async () => { await key('ctrl+shift+n'); await until('it asks for a name', () => inside(`return document.activeElement.isContentEditable`)); await type('Praia'); await key('Return'); await until('an umbrella', () => wears(join(base, 'Praia'))); });
await step('drag it out of the window', async () => {
  let to = [1130, 560];
  if (win) { console.log('       alone:', hand('alone', manilla.pid)); await wait(900); hand('picture', resolve(PICTURES, '7-alone.png')); } else { x('windowsize', id, 900, 700); x('windowmove', id, 0, 0); corner = [0, 0]; await wait(700); }
  await inside(`document.getElementById('room').scrollTop=0`); const from = await spot('Praia');
  if (win) { const [l, t, k] = await inside(`return [screenX, screenY, devicePixelRatio]`); hand('drag', Math.round((l + from[0]) * k), Math.round((t + from[1]) * k), 840, 380); }
  else { await move(...from); await down(); await move(from[0] + 14, from[1] + 6, 3); await move(...to, 24); await wait(300); await picture('7-dragging'); await up(); }
  await until('it is on the desktop', () => existsSync(join(desktop, 'Praia')) && !has('Praia')); await until('with its look', () => wears(join(desktop, 'Praia'))); await until('it says so', async () => (await toast()).startsWith('It’s on your desktop.')); await wait(700);
  if (win) hand('picture', resolve(PICTURES, '7-dropped.png')); else await picture('7-dropped');
});
await step('undo brings that back too', async () => { await key('ctrl+z'); await until('back', () => has('Praia') && !existsSync(join(desktop, 'Praia'))); await spot('Praia'); if (!win) { x('windowsize', id, 1180, 760); x('windowmove', id, 50, 20); corner = [50, 20]; await wait(500); } });
await step('something new shows up by itself', async () => { writeFileSync(join(base, 'Fresh.txt'), 'x'); await spot('Fresh.txt'); rmSync(join(base, 'Fresh.txt')); await until('and leaves', async () => !(await names()).includes('Fresh.txt')); });
await step('just type to find', async () => { await click([4, 300]); await type('treas'); await until('something deep', async () => (await names()).includes('treasure map.txt')); await picture('8-find'); await key('Escape'); await until('everything again', async () => (await names()).length >= 9); await type('cafe'); await until('without the accent', async () => is(await names(), ['Café à noite.txt']) === undefined); await key('Escape'); await wait(300); });
await step('an empty one says so', async () => { await enter('Empty'); is((await says()).startsWith('Nothing in here yet.'), true, await says()); await wait(200); await key('BackSpace'); await until('back', async () => await title() === 'Manilla test'); await calm(); });
console.log('       memory', memory());
await step('4,000 things', async () => { const from = Date.now(); await click(await spot('Lots'), { twice: true }); await until('inside', async () => await title() === 'Lots', 8000); const took = Date.now() - from, drawn = await inside(`return document.querySelectorAll('.layer:not(.old) .thing').length`); console.log(`       open after ${took} ms, ${drawn} on the page`); is(await inside(`return app.here.order.slice(0,3).map(o=>o.item.name)`), ['Note 1.txt', 'Note 2.txt', 'Note 3.txt']); if (drawn > 200) throw new Error(drawn + ' on the page'); await calm(); await inside(`document.getElementById('room').scrollTop=1e9`); await until('the last one', () => inside(`return !!app.here.order.at(-1).el`)); await picture('9-lots'); });
await step('home by the path at the top', async () => { await wait(300); await click(await button('#crumbs', 'Your stuff')); await until('home', async () => await title() === 'Your stuff'); await calm(); await picture('10-home'); });
// ---- an AI, through Open Drawer
let ai, calls = 0, heardAll = ''; const answers = new Map();
const rpc = (method, params) => new Promise((yes, no) => { const id = ++calls; answers.set(id, yes); ai.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); setTimeout(() => no(new Error('no answer to ' + method + ' ' + JSON.stringify(params))), 30000); });
const use = async (name, args = {}) => { const { result, error } = await rpc('tools/call', { name, arguments: args }); return { text: result?.content[0].text ?? error.message, bad: result?.isError ?? true }; };
const works = async (name, args) => { const { text, bad } = await use(name, args); if (bad) throw new Error(name + ': ' + text); return text; };
await step('the drawer is closed until you open it', async () => {
  ai = spawn(exe, ['--mcp'], { env, stdio: ['pipe', 'pipe', 'inherit'] }); ai.stdout.on('data', d => { heardAll += d; for (let i; (i = heardAll.indexOf('\n')) >= 0; heardAll = heardAll.slice(i + 1)) { const m = JSON.parse(heardAll.slice(0, i)); answers.get(m.id)?.(m); } });
  const hello = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }); is([hello.result.protocolVersion, hello.result.serverInfo.name], ['2025-06-18', 'manilla']);
  ai.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); is((await rpc('tools/list')).result.tools.length, 10, 'tools');
  const no = await use('look'); is([no.bad, no.text.startsWith('Open Drawer is off')], [true, true], no.text);
  is(await inside("return window.__TAURI__.core.invoke('drawer',{on:true}).then(()=>'open',String)"), 'Sign in first.');
  await click(await mark()); await until('the sentence', async () => (await said()).includes('Sign in and Moonwalk can open your folders')); await wait(1100); await picture('15-closed');
  await click(await word('Sign in')); await click(await until('Google', () => word('Google'))); await until('it can', async () => (await said()).includes('Your AI can open') && (await said()).includes('Copy this')); await wait(1100); await picture('16-open');
  await key('Escape'); await until('it is gone', () => inside("return !document.getElementById('fresh')"));
});
await step('it looks, makes, moves and dresses', async () => {
  is((await works('look')).includes('Downloads  '), true, 'the places'); const at = win ? base : 'Documents/Manilla test';
  const list = await works('look', { path: at }); is([list.includes('Letter.txt') || list.includes('Night.png'), list.includes('.secret')], [true, false], list);
  await works('make_folder', { path: base + '/Beach days' }); await until('it is there', () => has('Beach days'));
  await works('move', { paths: [join(base, 'Night.png'), join(base, 'broken.png')], to: join(base, 'Beach days') }); is([has('Night.png'), has('Beach days', 'Night.png'), has('Beach days', 'broken.png')], [false, true, true]);
  const worn = await works('dress', { path: join(base, 'Beach days'), icon: 'beach', color: 'sky' }); is(worn.includes('wears umbrella'), true, worn); is(worn.includes(' in sky') || worn.includes(' in blue') || worn.includes(' in teal'), true, worn); await until('the system shows it', () => wears(join(base, 'Beach days')));
  await until('it tells you', async () => (await toast()).startsWith('Your AI dressed')); await wait(900); await picture('17-watching');
  is((await works('read', { path: join(base, 'Café à noite.txt') })), 'olá'); is((await works('find', { text: 'treasure' })).includes('treasure map.txt'), true);
});
await step('all of it can be undone', async () => { for (let i = 0; i < 3; i++) await works('undo'); is([has('Night.png'), has('broken.png'), has('Beach days')], [true, true, false]); is((await use('undo')).bad, true); });
await step('it can’t go anywhere else', async () => {
  const out = win ? 'C:\\Windows' : '/etc'; for (const path of [out, join(base, '.secret'), base + '/../../.config', 'Home/' + (win ? 'AppData' : '.config')]) for (const [name, args] of [['look', { path }], ['read', { path }], ['throw_away', { paths: [path] }], ['move', { paths: [path], to: base }], ['make_folder', { path: path + '/x' }]]) { const { bad, text } = await use(name, args); if (!bad) throw new Error(name + ' worked in ' + path + ': ' + text); }
  is((await use('throw_away', { paths: [docs] })).bad, true, 'Documents itself'); is(existsSync(docs), true);
});
await step('closed again, it stays out', async () => {
  await click(await mark()); await click(await until('can', () => word('can'))); await until('it can’t', async () => (await said()).includes('Your AI can’t open')); is((await use('look')).bad, true); await click(await word('can’t')); await until('it can', async () => (await said()).includes('Your AI can open')); await works('look');
});
await step('and without you too', async () => {
  is((await said()).includes('You’re in as Sam.'), true, await said()); await click(await word('Sign out')); await until('out', async () => (await said()).includes('Sign in and Moonwalk')); is((await use('look')).bad, true); is(await inside("return window.__TAURI__.core.invoke('drawer',{on:true}).then(()=>'open',String)"), 'Sign in first.'); await until('the server knows', () => left === 1); await key('Escape'); await until('it is gone', () => inside("return !document.getElementById('fresh')")); ai.stdin.end(); await until('it goes', () => ai.exitCode === 0);
});
await inside("app.visit('')"); await wait(900);
// ---- a new version
const fresh = readFileSync(exe), file = win ? 'Manilla.exe' : 'Manilla';
let list = {}; const shop = createServer((ask, answer) => {
  if (ask.url.endsWith('versions.json')) return answer.end(JSON.stringify(list));
  answer.writeHead(200, { 'content-length': fresh.length }); let sent = 0; const more = () => { if (sent >= fresh.length) return answer.end(); answer.write(fresh.subarray(sent, sent += Math.ceil(fresh.length / 12))); setTimeout(more, 60); }; more();
}).listen(UPDATES);
const sell = (version, sha256 = createHash('sha256').update(fresh).digest('hex')) => { list = { [win ? 'windows' : 'linux']: { version, file, sha256 } }; }, logo = () => inside(`const r=document.querySelector('#mark svg').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]`);
await step('it is the newest, and says so', async () => { sell('0.0.9'); await click(await logo()); await until('it says so', async () => (await said()).includes(`This is ${VERSION}, the newest.`)); await key('Escape'); await until('it is gone', () => inside("return !document.getElementById('fresh')")); });
await step('a broken one is left alone', async () => { sell('9.9.0', '00'); await click(await logo()); await until('it knows', () => word('there is a newer one')); await wait(900); await click(await word('there is a newer one')); await until('it says so', async () => (await toast()).startsWith('That arrived broken'), 12000); is(readFileSync(exe).length, fresh.length, 'the app itself'); is(await inside(`return document.getElementById('mark').textContent`), 'New Manilla', 'the button'); await picture('11-new'); });
await step('the new one comes out of the old one', async () => {
  sell('9.9.0'); await click(await logo()); await until('it still opens', () => word('there is a newer one')); await wait(900); expected = true; await click(await word('there is a newer one'));
  await wait(2200); await picture('12-falling');
  await until('the old one closes', () => ended, 15000); page?.close(); page = null;
  await until('the new one is there', () => inside(`return !!document.querySelector('.em')`), 15000); if (!win) await picture('13-arrives');
  await until('home', () => inside(`return !document.getElementById('fresh')&&app.here.order.length>3`), 8000); await picture('14-home'); await until('the old file is gone', () => !existsSync(exe.replace(/(\.exe)?$/, '.old')));
});
shop.close();
await step('nothing crashed', async () => { if (ended && !expected) throw new Error('it closed'); console.log('       memory', memory()); });

if (film) { film.stdin.write('q'); await new Promise(r => film.on('exit', r)); }
if (expected) { inside(`window.__TAURI__.window.getCurrentWindow().close()`).catch(() => {}); await wait(700); }
desk && desk.kill(); manilla.kill(); page?.close(); try { rmSync(place, { recursive: true, force: true }); } catch {} rmSync(win ? base : home, { recursive: true, force: true });
console.log(bad ? `${bad} went wrong` : 'All good'); process.exit(bad ? 1 : 0);
