// What is different on a phone: how Android is asked for things. It runs before the page, which is the same one the computer shows.
{
  const facts = window.PHONE = JSON.parse(Native.facts()), look = document.documentElement;
  look.classList.add('phone'); look.style.setProperty('--top', facts.top + 'px'); look.style.setProperty('--low', facts.low + 'px');
  const waiting = new Map(), ears = {}; let count = 0;
  window.phoneReply = (id, worked, value) => { const [done, fail] = waiting.get(id) ?? []; waiting.delete(id); worked ? done?.(value) : fail?.(value); };
  window.phoneEvent = (name, payload) => ears[name]?.forEach(f => f({ payload }));
  // The clock and Android's buttons are written on our colors, so they are dark or light like our own letters. What lies on top decides.
  const worn = new Map(); let letters = 'false,false';
  facts.wears = (el, bright) => { if (el) { worn.delete(el); worn.set(el, bright); } const top = [...worn].findLast(([el]) => el !== look && el.isConnected && !el.hidden), dark = top?.[1] ?? worn.get(look) ?? false, low = top ? top[0].id !== 'look' && dark : facts.under?.() ?? dark; if (letters !== (letters = dark + ',' + low)) window.__TAURI__.core.invoke('letters', { dark, low }).catch(() => {}); };
  // These only mean something on a computer, or are done by the page itself.
  const nothing = new Set(['shown', 'hold', 'reopen']);
  window.__TAURI__ = {
    core: {
      invoke: (name, args = {}) => nothing.has(name) ? Promise.resolve(null) : name === 'held' ? Promise.reject('') : new Promise((done, fail) => { waiting.set(++count, [done, fail]); Native.call(count, name, JSON.stringify(args)); }),
      convertFileSrc: path => '/small' + path.split('/').map(encodeURIComponent).join('/'),
    },
    event: { listen: async (name, f) => { (ears[name] ??= []).push(f); return () => { ears[name] = ears[name].filter(g => g !== f); }; } },
  };
}
