// Uses Manilla on an emulator the way a person would: a real finger, on real files.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { computer } from '../../tests/other.mjs';
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 26, timeout: 60_000 }), sh = line => String(adb('shell', line)).trim(), wait = ms => new Promise(r => setTimeout(r, ms));
const APP = 'com.dotmoon.manilla', HOME = '/sdcard', T = HOME + '/Documents';
mkdirSync('pictures', { recursive: true });
let n = 0, bad = 0;
const picture = name => writeFileSync(`pictures/${String(++n).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p'));
const check = (name, good, more = '') => { console.log(good ? '  ok  ' : ' BAD  ', name, good ? '' : more); if (!good) bad++; };
async function until(what, ask, ms = 12_000) { const end = Date.now() + ms; let last; while (Date.now() < end) { try { if ((last = await ask())) return last; } catch (e) { last = e.message; } await wait(120); } throw new Error(`never happened: ${what} (${JSON.stringify(last)})`); }
const step = async (name, go) => { try { await go(); check(name, true); } catch (e) { check(name, false, e.message); try { picture('bad-' + name.replace(/\W+/g, '-')); console.log('       hand:', await hand(), '| toast:', await toast()); } catch {} } };
/** Looks inside the page, which only the test build allows. */
async function inside(code) {
  adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${sh(`pidof ${APP}`)}`);
  const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(p => p.url.includes('index.html')); if (!page) throw new Error('no page');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  try {
    await new Promise((r, no) => { setTimeout(no, 5000, new Error('the page doesn’t answer')); socket.onopen = r; socket.onerror = () => no(new Error('the page is gone')); });
    const { result } = await new Promise((r, no) => { setTimeout(no, 5000, new Error('no answer')); socket.onmessage = m => r(JSON.parse(m.data)); socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async()=>{${code}\n})()`, awaitPromise: true, returnByValue: true } })); });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description); return result.result.value;
  } finally { socket.close(); }
}
const [W] = sh('wm size').match(/(\d+)x(\d+)\s*$/).slice(1).map(Number);
let scale = 0; const px = async ([x, y]) => { scale ||= W / await inside('return innerWidth'); return `${Math.round(x * scale)} ${Math.round(y * scale)}`; };
const names = () => inside('return app.here.order.filter(o => !o.gone).map(o => o.item.name)'), title = () => inside(`return document.getElementById('title').textContent`), toast = () => inside(`const t = document.getElementById('toast'); return t.classList.contains('on') ? t.textContent : ''`), hand = () => inside(`const b = document.getElementById('hand'); return b.classList.contains('on') ? [...b.children].map(e => e.textContent).join(' | ') : ''`);
/** Where a thing is, once it stands still. */
const spot = async name => { let was; return until(`${name} is there`, async () => { const now = await inside(`const o = app.here.order.find(o => o.item.name === ${JSON.stringify(name)} && !o.gone), e = o?.parts?.art ?? o?.el?.querySelector('.art'); if (!e || !document.getElementById('look').hidden) return null; const r = e.getBoundingClientRect(); return [r.x + Math.min(r.width / 2, 200), r.y + r.height * .6].map(Math.round)`), same = now && String(now) === String(was); was = now; return same && now; }); };
const word = text => until(text, () => inside(`const b = [...document.querySelectorAll('#hand button, #toast button, #says button, #crumbs button, #find, #mark, #word')].find(b => (b.id === ${JSON.stringify(text)} || b.textContent === ${JSON.stringify(text)}) && b.getClientRects().length); if (!b || b.closest('#hand:not(.on), #toast:not(.on)')) return null; const r = b.getBoundingClientRect(); return r.bottom < innerHeight && [r.x + r.width / 2, r.y + r.height / 2]`));
const tap = async at => sh(`input tap ${await px(at)}`), hold = async at => { const p = await px(at); sh(`input swipe ${p} ${p} 750`); };
const press = async text => { await word(text); await wait(450); await tap(await word(text)); };
const enter = async name => { await tap(await spot(name)); await until(`inside ${name}`, async () => await title() === name); await wait(700); };
const has = path => sh(`[ -e '${path}' ] && echo yes || echo no`) === 'yes', back = () => sh('input keyevent 4');
const front = () => sh('dumpsys activity activities | grep topResumedActivity'), keyboard = () => /mInputShown=true/.test(sh('dumpsys input_method | grep mInputShown'));
const is = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`); };
/** The empty parts of the page have to be the color the page says. The screen as it is: 16 bytes about it, then red, green, blue and one more for each point. */
const clean = async (where, el) => {
  const said = await inside(`const c = new OffscreenCanvas(1, 1).getContext('2d'); c.fillStyle = getComputedStyle(${el}).backgroundColor; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3)`), raw = adb('exec-out', 'screencap'), wide = raw.readUInt32LE(0), high = raw.readUInt32LE(4);
  for (const k of [.2, .4, .5, .62, .7]) { const i = 16 + (Math.round(high * k) * wide + 12) * 4, seen = [...raw.subarray(i, i + 3)]; if (seen.some((n, j) => Math.abs(n - said[j]) > 6)) throw new Error(`${where}: the page is ${seen} at ${k}, not ${said}`); }
};
/** A hill at night. */
const png = (w, h, [r, g, b]) => {
  const rows = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.of(0), Buffer.concat(Array.from({ length: w }, (_, x) => { const sun = Math.hypot(x - w * .7, y - h * .35) < h * .14, hill = y > h * .7 + Math.sin(x / w * 5) * h * .12; return Buffer.from(sun ? [255, 244, 214] : hill ? [r >> 1, g >> 1, b >> 1] : [r, g, b]); }))])));
  const part = (kind, data) => { const body = Buffer.concat([Buffer.from(kind), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(crc32(body)); return Buffer.concat([n, body, c]); }, head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(rows)), part('IEND', Buffer.alloc(0))]);
};
for (const [name, color] of Object.entries({ Dawn: [240, 150, 110], Night: [40, 60, 110], Sea: [70, 150, 190] })) { writeFileSync('/tmp/one.png', png(480, 320, color)); adb('push', '/tmp/one.png', `${T}/${name}.png`); }
sh(`mkdir -p ${T}/Trip/Deep ${T}/Music ${T}/Lots; echo hello > ${T}/Letter.txt; echo x > '${T}/Trip/Deep/treasure map.txt'; echo no > ${T}/broken.png; cd ${T}/Lots; for i in $(seq 1 400); do : > "Note $i.txt"; done`);

const camera = spawn('adb', ['shell', 'screenrecord --size 540x1200 --bit-rate 6000000 --time-limit 175 /sdcard/film.mp4'], { stdio: 'ignore' });
try {
  sh(`am start -n ${APP}/.MainActivity`);
  await step('the first time it asks', async () => {
    await until('the door', () => inside(`return !!document.querySelector('#door .band')`), 60_000); await wait(900); picture('door');
    await tap(await inside(`const r = document.querySelector('#door .art').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`)); await until('Android’s own page for it', () => /settings/i.test(front())); await wait(1200); picture('android-asks');
    sh(`appops set --uid ${APP} MANAGE_EXTERNAL_STORAGE allow`); if (!/manilla/.test(front())) sh(`am start -n ${APP}/.MainActivity`);
    await until('your folders', async () => (await names()).includes('Documents'), 20_000); await wait(400); picture('coming'); await wait(1500); picture('home');
  });
  await step('into a folder, with small pictures', async () => {
    await enter('Documents'); is((await names()).slice(0, 3), ['Lots', 'Music', 'Trip']); await until('three pictures', () => inside(`const i = [...document.querySelectorAll('img.tile')]; return i.length === 3 && i.every(i => i.naturalWidth > 0)`)); await wait(500); picture('documents'); await clean('Documents', 'document.body');
    const broken = await inside(`return !!app.here.order.find(o => o.item.name === 'broken.png').el.querySelector('.sheet')`); is(broken, true);
  });
  await step('holding one shows what you can do', async () => { await hold(await spot('Trip')); await until('the sentence', async () => (await hand()).startsWith('Trip | Make it yours')); await wait(500); picture('held'); });
  await step('two of them, cut and put somewhere else', async () => {
    await tap(await spot('Music')); await until('both', async () => (await hand()).startsWith('2 things.')); await tap(await spot('Music')); await tap(await spot('Letter.txt')); await until('the other two', async () => (await hand()).includes('Share'));
    await press('Cut'); await until('in your hand', async () => (await hand()).includes('Put them here')); await enter('Music'); await press('Put them here');
    await until('they moved', () => has(`${T}/Music/Trip/Deep/treasure map.txt`) && has(`${T}/Music/Letter.txt`) && !has(`${T}/Trip`)); await wait(600); picture('moved');
  });
  await step('and undone', async () => { await press('Undo'); await until('back', () => has(`${T}/Trip/Deep/treasure map.txt`) && has(`${T}/Letter.txt`) && !has(`${T}/Music/Trip`)); });
  await step('the back gesture goes up', async () => { await wait(600); back(); await until('Documents', async () => await title() === 'Documents'); await wait(700); });
  await step('carry a picture into a folder', async () => {
    const a = await spot('Sea.png'), b = await spot('Trip'), at = k => px([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    let moves = `input motionevent DOWN ${await px(a)}; sleep 0.7`; for (let i = 1; i <= 8; i++) moves += `; input motionevent MOVE ${await at(i / 8)}`; sh(moves); await wait(500); picture('carry'); sh(`input motionevent UP ${await at(1)}`);
    await until('it moved', () => has(`${T}/Trip/Sea.png`) && !has(`${T}/Sea.png`)); is(await hand(), '');
  });
  await step('make it yours', async () => {
    await wait(700); await hold(await spot('Trip')); await press('Make it yours'); await until('the big one', () => inside(`return !document.getElementById('look').hidden`)); await wait(900);
    const w = await inside(`const r = document.getElementById('wave').getBoundingClientRect(); return [r.left + r.width * .62, r.bottom - r.height * .15]`); sh(`input swipe ${await px([w[0] - 120, w[1]])} ${await px(w)} 500`); await wait(700); picture('yours'); await clean('making it yours', `document.getElementById('look')`);
    await tap(await word('word')); await until('the keyboard', keyboard); await wait(500); sh('input text music'); await until('an icon', () => inside(`return document.querySelectorAll('#icons .on').length === 1`)); await wait(300); picture('typing'); is(await inside(`return [...document.querySelectorAll('#icons button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })`), true);
    back(); await until('no keyboard', () => !keyboard()); await wait(500); if (await inside(`return !document.getElementById('look').hidden`)) await tap(await inside(`const r = document.querySelector('#look > .folder').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`));
    await until('it wears it', () => inside(`const o = app.here.order.find(o => o.item.name === 'Trip'); return document.getElementById('look').hidden && !!o.item.look?.color && !!o.item.look?.icon`)); await wait(700); picture('worn');
  });
  await step('rename', async () => { await hold(await spot('Letter.txt')); await press('Rename'); await until('the keyboard', keyboard); await wait(400); sh('input text Hello'); picture('rename'); sh('input keyevent 66'); await until('renamed', () => has(`${T}/Hello.txt`) && !has(`${T}/Letter.txt`)); await until('no keyboard', () => !keyboard()); });
  await step('throw away, then the bin, then back', async () => {
    await wait(500); await hold(await spot('Hello.txt')); await press('Throw away'); await until('gone', () => !has(`${T}/Hello.txt`)); await press('Your stuff'); await until('home', async () => (await names()).includes('Thrown away')); await wait(900); picture('home-with-bin');
    await tap(await spot('Thrown away')); await until('in the bin', async () => (await names()).join() === 'Hello.txt'); await wait(600); await hold(await spot('Hello.txt')); await until('what then', async () => (await hand()).includes('Delete for good')); await wait(400); picture('bin'); await press('Put back');
    await until('back', () => has(`${T}/Hello.txt`)); await until('an empty bin isn’t a place', async () => { const all = await names(); return all.includes('Documents') && !all.includes('Thrown away'); });
  });
  await step('looks stay after a restart', async () => { await wait(500); sh(`am force-stop ${APP}`); sh(`am start -n ${APP}/.MainActivity`); await until('home', async () => (await names()).includes('Documents'), 30_000); await wait(1600); await enter('Documents'); is(await inside(`return !!app.here.order.find(o => o.item.name === 'Trip').item.look?.color`), true); });
  await step('find', async () => { await wait(300); await press('find'); await until('the keyboard', keyboard); await wait(300); sh('input text treas'); await until('something deep', async () => (await names()).join() === 'treasure map.txt'); await wait(500); picture('find'); back(); await wait(500); if ((await names()).length < 4) back(); await until('everything again', async () => (await names()).length > 4); });
  await step('400 things scroll', async () => { 
    // A finger as fast as a person's, once all of them have landed: an emulator that is busy only hears a piece of a faster one.
    try { await enter('Lots'); is((await names()).length, 400); await wait(1500); sh(`input swipe ${W / 2} 1700 ${W / 2} 500 400`); await wait(900); const far = await inside(`return document.getElementById('room').scrollTop`); if (far < 300) throw new Error(`only ${far}`); picture('lots'); }
    finally { if (await title() === 'Lots') { back(); await until('Documents', async () => await title() === 'Documents'); await wait(700); } }
  });
  await step('something new shows up by itself', async () => { sh(`echo hi > ${T}/Fresh.txt`); await until('it is there', async () => (await names()).includes('Fresh.txt')); sh(`rm ${T}/Fresh.txt`); await until('and leaves', async () => !(await names()).includes('Fresh.txt')); });
  await step('a picture opens in another app', async () => { await wait(500); await tap(await spot('Dawn.png')); await until('something else is in front', () => !/manilla/.test(front())); await wait(2500); picture('opened'); sh(`am start -n ${APP}/.MainActivity`); await until('Manilla again', () => /manilla/.test(front())); });
  await step('sharing', async () => { await wait(800); await hold(await spot('Dawn.png')); await press('Share'); await until('Android’s share sheet', () => /chooser|resolver/i.test(front())); await wait(1000); picture('share'); back(); await until('Manilla again', () => /manilla/.test(front())); });
  await step('the M', async () => { await wait(600); await tap(await word('mark')); await until('which version', () => inside(`return /This is \\d/.test(document.querySelector('#fresh p')?.textContent)`)); await wait(1000); picture('about'); back(); await until('gone', () => inside(`return !document.getElementById('fresh')`)); });
  // A computer that finds this phone. It comes through the cable here, because an emulator has no Wi-Fi of its own.
  const friends = new Map(), me = 'a computer', call = how => { adb('forward', 'tcp:47653', 'tcp:47653'); return computer(47653, { me, friends, ...how }); }, meets = () => inside(`return document.getElementById('meet')?.dataset.at`), near = () => inside('return app.toss.near'), inMeet = text => until(text, () => inside(`const b = [...document.querySelectorAll('#meet button, #fresh button')].find(b => b.textContent === ${JSON.stringify(text)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`)); let line;
  await step('nobody comes in before you want it', async () => { const one = call(); await one.ready.then(() => { throw new Error('it let somebody in'); }, () => {}); });
  await step('they get to know each other', async () => {
    await wait(500); await tap(await word('mark')); await wait(900); await tap(await inMeet('throw')); await until('it looks for one', async () => await meets() === 'look'); await wait(900); picture('meet'); let say; line = call({ yes: () => new Promise(yes => { say = yes; }) }); line.ready.catch(() => {});
    await until('three folders', async () => await meets() === 'see'); await wait(900); picture('three'); await tap(await inMeet('Yes')); await until('it waits', async () => await meets() === 'said'); say(true); await until('they know each other', async () => await meets() === 'near'); await wait(1400); picture('near'); back(); await until('gone', async () => !await meets()); is(await near(), true);
  });
  await step('throw a picture to the computer', async () => {
    await wait(500); const a = await spot('Night.png'), b = await inside(`return [innerWidth * .6, PHONE.top + 50]`), at = k => px([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); let moves = `input motionevent DOWN ${await px(a)}; sleep 0.7`; for (let i = 1; i <= 8; i++) moves += `; input motionevent MOVE ${await at(i / 8)}`; sh(moves); await wait(500); picture('looks-in'); sh(`input motionevent UP ${await at(1)}`); await wait(700); picture('dance');
    await until('it is there', () => line.caught.length === 1); is(line.caught[0].files[0].equals(png(480, 320, [40, 60, 110])), true); await until('it says so', async () => (await toast()).startsWith('It’s on your computer.')); is(has(`${T}/Night.png`), true);
  });
  await step('the computer throws something here', async () => {
    await wait(900); line.throw(3, [{ path: 'From my computer', dir: true, look: { icon: 'cat', color: [.73, .165, 300] } }, { path: 'From my computer/note.txt', bytes: Buffer.from('hi') }, { path: 'Big.bin', bytes: Buffer.alloc(4e6, 7) }], { wait: 300 }); await wait(1300); picture('comes');
    await until('on the phone', () => has(`${T}/From my computer/note.txt`) && sh(`stat -c %s ${T}/Big.bin`) === '4000000'); await until('it says so', async () => (await toast()).startsWith('Caught 2 things.')); await wait(250); picture('lands'); await until('its look', () => inside(`return app.here.order.find(o => o.item.name === 'From my computer')?.item.look?.icon === 'cat'`)); await press('Undo'); await until('gone again', () => !has(`${T}/Big.bin`)); is(sh(`ls -a ${T} | grep -c '^.manilla' || true`), '0');
  });
  await step('away and back, it knows the computer', async () => { await wait(500); sh('input keyevent 3'); await until('the line ends', () => line.closed); sh(`am start -n ${APP}/.MainActivity`); await wait(1500); line = call({ meet: false, yes: () => { throw new Error('it asked again'); } }); await line.ready; await until('the page knows', near); line.end(); await until('it is gone', async () => !await near()); });
  await step('nothing crashed', async () => { const log = sh(`logcat -d -b crash`); if (/manilla/.test(log)) throw new Error(log.slice(0, 1500)); });
} catch (e) { check('all of it', false, e.stack); try { picture('stopped'); } catch {} }
camera.kill(); await wait(1500); try { adb('pull', '/sdcard/film.mp4', 'pictures/film.mp4'); } catch {}
console.log(bad ? `${bad} went wrong` : 'All good'); process.exit(bad ? 1 : 0);
