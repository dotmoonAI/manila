// Your finger, on the same page a mouse uses. A tap opens. Holding picks something up: then you carry it, or say what to do with it.
import { clamp, pause } from './spring.js';
import { color, HUES, PLAIN } from './folder.js';
import { drawn } from './drawer.js';
import { count, more, t } from './words.js';

more({
  'Find': 'Procurar', '{n} things.': '{n} coisas.', 'Share': 'Compartilhar', 'Put it here': 'Pôr aqui', 'Put them here': 'Pôr aqui', 'Never mind': 'Deixa pra lá', 'Put back': 'Devolver', 'Delete for good': 'Apagar de vez',
  'Empty it.': 'Esvaziar.', 'It all goes by itself after 30 days.': 'Tudo some sozinho depois de 30 dias.', 'Delete {what} for good?': 'Apagar {what} de vez?', 'all of it': 'tudo', 'Yes, delete': 'Apagar', 'No': 'Não', 'It’s back.': 'Está de volta.', 'Deleted.': 'Apagado.',
  'Throw to your computer': 'Jogar no computador', 'Your computer isn’t here right now.': 'Seu computador não está aqui agora.', 'Your computer isn’t here right now. Open Manilla there.': 'Seu computador não está aqui agora. Abra o Manilla nele.', 'Its address is {at}.': 'O endereço é {at}.', '{turn} for the cable. Your computer may use your phone’s internet then.': '{turn} para usar o cabo. Aí o computador pode usar a internet do celular.', 'Turn on USB tethering': 'Ligue a ancoragem USB', 'It’s on your computer.': 'Está no seu computador.',
  'You can {throw} things to your computer.': 'Dá para {throw} coisas no seu computador.', 'Open Manilla on your computer, press the M, and then “throw”.': 'Abra o Manilla no computador, clique no M e depois em “jogar”.', 'Do you see these three on your computer too?': 'Você vê estas três no computador também?', 'Now say yes on your computer.': 'Agora diga sim no computador.', 'Your computer is here.': 'Seu computador está aqui.', 'Open Manilla on your computer, and you can throw.': 'Abra o Manilla no computador e já dá para jogar.', 'Hold something, then flick it up.': 'Segure alguma coisa e jogue para cima.', 'Forget this computer.': 'Esquecer este computador.',
  'Let Manilla see your files.': 'Deixe o Manilla ver seus arquivos.', 'Android asks you first. Your files stay on your phone, and nobody else gets to see them.': 'O Android pergunta antes. Seus arquivos ficam no seu celular, e mais ninguém vê.', 'Let it in': 'Deixar entrar',
  'No app here opens that.': 'Nenhum app aqui abre isso.', 'Folders can’t be shared, only what is in them.': 'Pastas não dá para compartilhar, só o que está dentro.', 'Put it back first.': 'Devolva primeiro.', 'Your files stay on your phone.': 'Seus arquivos ficam no seu celular.',
});
const { invoke } = window.__TAURI__.core, { listen } = window.__TAURI__.event, $ = id => document.getElementById(id), root = document.documentElement;
const BIN = 'bin:';

/** Waits until Android lets us see the files. */
export async function letIn(allowed) {
  if (allowed) return;
  const door = document.createElement('div'); door.id = 'door';
  const h = document.createElement('h1'), p = document.createElement('p'), band = drawn(t('Let it in'), .5, () => ''); h.textContent = t('Let Manilla see your files.'); p.textContent = t('Android asks you first. Your files stay on your phone, and nobody else gets to see them.');
  band.wear({ icon: 'folder-open', color: color(HUES[10], 1) }); band.el.style.cssText = '--high:190px;--drop:110px;--long:100vh';
  door.append(h, p, band.el); document.body.append(door);
  const y = innerHeight - PHONE.low - 210; band.draw(y, 0, 110, 0);
  band.el.onpointerdown = () => { band.draw(y, .7, 110, 0); }; addEventListener('pointerup', () => band.draw(y, 0, 110, 0)); band.el.onclick = () => invoke('allow');
  await new Promise(done => listen('allowed', ({ payload }) => payload && done()));
  door.classList.add('gone'); setTimeout(() => door.remove(), 400);
}

export function hand(app) {
  const { floor, room, chosen, choose, clear, visible, say, told } = app;
  let at = null, timer = 0, eaten = false, asks = null, held = null;
  const buzz = () => invoke('buzz').catch(() => {}), inBin = () => app.here?.path === BIN;

  // ---- the sentence at the bottom
  const bar = document.createElement('div'); bar.id = 'hand'; document.body.append(bar);
  const word = (text, go) => { const b = document.createElement('button'); b.textContent = t(text); b.onclick = () => { asks = null; go(); }; return b; };
  const named = (all, one) => { const s = document.createElement('span'); s.textContent = all.length === 1 ? one ?? all[0].item.name : t('{n} things.', { n: count(all.length) }); return s; };
  const after = go => () => { const was = [...chosen]; go(was); if (!document.activeElement?.isContentEditable) clear(); show(); };
  const paths = all => all.map(one => one.item.path);
  async function gather(cut) { held = { cut, paths: paths([...chosen]), items: [...chosen].map(one => one.item) }; app.hold(cut); clear(); show(); }
  async function put() { const { cut, paths, items } = held; held = null; app.empty(); show(); try { await app.bring(cut ? 'move_to' : 'copy', paths, app.here.path, undefined, items); } catch (why) { say(t(why)); } app.refresh(); }
  async function sure(all, what) { asks = { all, what }; show(); }
  async function erase(all) { asks = null; clear(); show(); for (const one of all) one.body.go({ s: .1, o: 0 }, { stiff: 240, loose: 1 }); try { await invoke('bin_erase', { paths: paths(all) }); say(t('Deleted.')); } catch (why) { say(t(why)); } await left(); }
  async function back(all) { clear(); show(); for (const one of all) one.body.go({ y: one.slot.y - 200, s: .5, o: 0 }, { stiff: 160, loose: 1 }); try { await invoke('bin_back', { paths: paths(all) }); say(t('It’s back.')); } catch (why) { say(t(why)); } await left(); }
  /** An empty bin isn't a place. */
  const left = async () => { await pause(220); await app.refresh(); if (inBin() && !app.here.things.length) app.visit(''); };
  function show() {
    if (!app.here) return;
    const all = visible().filter(one => chosen.has(one)); let parts = null;
    if (asks) { const s = document.createElement('span'); s.textContent = t('Delete {what} for good?', { what: asks.what ?? (asks.all.length === 1 ? asks.all[0].item.name : t('{n} things.', { n: count(asks.all.length) }).slice(0, -1)) }); const all = asks.all; parts = [s, word('Yes, delete', () => erase(all)), word('No', show)]; }
    else if (all.length && inBin()) parts = [named(all), word('Put back', () => back(all)), word('Delete for good', () => sure(all))];
    else if (all.length) {
      const one = all.length === 1 && all[0], files = all.some(o => !o.item.dir);
      parts = [named(all), one && one.item.dir && word('Make it yours', after(() => app.yours(one))), ...(all.some(o => o.item.fixed) ? [] : [one && word('Rename', () => { chosen.clear(); show(); app.rename(one); invoke('keyboard'); }), word('Copy', () => gather(false)), word('Cut', () => gather(true)), app.toss.known && word('Throw to your computer', after(() => app.send())), files && word('Share', after(() => invoke('share', { paths: paths(all) }).catch(why => say(t(why))))), word('Throw away', after(() => app.bin()))])];
    } else if (held && app.here?.path && !inBin()) parts = [named(held.items.map(item => ({ item }))), word(held.paths.length > 1 ? 'Put them here' : 'Put it here', put), word('Never mind', () => { held = null; app.empty(); show(); })];
    if (parts) { bar.replaceChildren(...parts.filter(Boolean)); $('toast').classList.remove('on'); }
    bar.classList.toggle('on', !!parts); room.style.paddingBottom = parts ? bar.offsetHeight + 24 + 'px' : '';
  }

  // ---- touching
  const thing = e => e.target.closest('.art *, .name, .band') && e.target.closest('.thing')?.thing;
  function lift() {
    if (!at || at.moved) return;
    at.lifted = eaten = true; buzz();
    if (at.one.band) { app.through(null); if (at.one.item.path !== BIN) app.yours(at.one); at = null; return; }
    if (!chosen.has(at.one)) choose(at.one); else at.was = true;
    at.one.body.v.s = 2.6; at.one.body.go({ s: 1 }, { stiff: 380, loose: .4 });
    show();
  }
  floor.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.target.isContentEditable || e.target.closest('button, #hero')) return;
    if (document.activeElement?.isContentEditable) document.activeElement.blur();
    eaten = false; const one = thing(e); at = { one, x: e.clientX, y: e.clientY, id: e.pointerId };
    if (one) timer = setTimeout(lift, 360);
    if (app.here && !app.here.path && !app.query) app.through(app.under(e.clientY));
  });
  const spot = e => ({ clientX: clamp(e.clientX, 1, innerWidth - 2), clientY: clamp(e.clientY, 1, innerHeight - 2), movementX: e.movementX, ctrlKey: false });
  addEventListener('pointermove', e => {
    if (!at || e.pointerId !== at.id) return;
    const far = Math.hypot(e.clientX - at.x, e.clientY - at.y);
    if (!at.lifted) {
      if (far > 11 && !at.moved) { at.moved = true; clearTimeout(timer); }
      // Your finger slides through the drawer, and they open one after the other.
      if (app.here && !app.here.path && !app.query) { app.through(app.under(e.clientY)); if (far > 24) eaten = true; }
      return;
    }
    if (inBin() || !app.here.path || !app.press && far < 14) return;
    if (!app.press) { app.press = { one: at.one, x: at.x, y: at.y, id: at.id, moving: true }; bar.classList.remove('on'); app.pick(); }
    app.carry(spot(e));
  });
  // Once something is in your hand the page has to stay where it is.
  floor.addEventListener('touchmove', e => { if (at?.lifted) e.preventDefault(); }, { passive: false });
  const end = async (e, dropped) => {
    if (!at || e.pointerId !== at.id) return;
    clearTimeout(timer); at = null;
    if (app.here && !app.here.path) setTimeout(() => app.through(null), eaten ? 260 : 700);
    const was = app.press; app.press = null;
    if (!was?.held) return;
    if (!dropped) { was.into = was.crumb = null; was.off = true; }
    const going = app.drop(spot(e), was); clear(); show(); await going;
  };
  addEventListener('pointerup', e => end(e, true)); addEventListener('pointercancel', e => end(e, false));
  floor.addEventListener('click', e => {
    if (e.target.isContentEditable || e.target.closest('button, #hero')) return;
    if (eaten) { eaten = false; return e.stopImmediatePropagation(); }
    const one = thing(e);
    if (one?.band) return;
    if (asks) { asks = null; return show(); }
    if (!one) { if (chosen.size) { clear(); show(); } return; }
    if (chosen.size) { choose(one, !chosen.has(one)); return show(); }
    if (inBin() && one.item.dir) return say(t('Put it back first.'));
    if (performance.now() - app.arrived > 300) app.open(one);
  }, true);

  // ---- finding
  const seek = document.createElement('input'); seek.id = 'seek'; seek.setAttribute('aria-label', t('Find')); seek.autocapitalize = 'none'; seek.enterKeyHint = 'search'; document.body.append(seek);
  const find = document.createElement('button'); find.id = 'find'; find.setAttribute('aria-label', t('Find')); find.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="7"/><path d="M16 16L21 21"/></svg>'; $('mark').before(find);
  const ask = () => { seek.value = app.query; seek.focus({ preventScroll: true }); invoke('keyboard'); };
  find.onclick = ask; $('title').addEventListener('click', () => app.query && ask());
  seek.oninput = () => { clear(); show(); app.query = seek.value.trimStart(); app.search(); };
  seek.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') seek.blur(); };

  // ---- the keyboard and the back gesture
  listen('covered', ({ payload }) => {
    root.style.setProperty('--kb', payload + 'px');
    const el = document.activeElement; if (!payload || !el?.isContentEditable) return;
    const low = el.getBoundingClientRect().bottom + 24 - (innerHeight - payload); if (low > 0) room.scrollBy({ top: low, behavior: 'smooth' });
  });
  listen('back', () => {
    const key = to => to.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    if ($('fresh') || $('meet') || !$('look').hidden) return key(window);
    if (document.activeElement?.isContentEditable) return key(document.activeElement);
    if (asks) { asks = null; return show(); }
    if (chosen.size) { clear(); return show(); }
    if (app.query) { seek.blur(); app.query = ''; return app.search(); }
    if (app.here.path) return app.up();
    invoke('leave');
  });
  // On the first page Android's buttons are on the last drawer.
  PHONE.under = () => { const last = app.here && !app.here.path && !app.query && app.here.order.findLast(one => one.band && !one.gone); return last ? (last.item.look?.color ?? PLAIN)[0] > .6 : undefined; }; PHONE.wears();
  const looks = new MutationObserver(() => PHONE.wears()); looks.observe(document.body, { childList: true }); looks.observe($('look'), { attributes: true, attributeFilter: ['hidden'] });
  // Files may have changed while you were in another app.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) app.refresh(); });
  return { show, bin: BIN, says: () => inBin() && app.here.things.length ? [t('It all goes by itself after 30 days.'), ' ', Object.assign(document.createElement('button'), { textContent: t('Empty it.'), onclick: () => { clear(); sure(app.here.things, t('all of it')); } })] : null };
}
