// A pretend computer for looking at the pages in a browser.
(() => {
  const now = 1.79e9, pic = (a, b, w = 400, h = 300, n = 0) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${a}"/><circle cx="${w * (.3 + n % 3 * .2)}" cy="${h * .4}" r="${h * .18}" fill="${b}"/><path d="M0 ${h}L${w * .35} ${h * .5}L${w * .6} ${h * .8}L${w * .8} ${h * .6}L${w} ${h}Z" fill="#0006"/></svg>`);
  const c = [['#f6b26b', '#fff2cc'], ['#30475e', '#f05454'], ['#c9d6df', '#f0f5f9'], ['#17434b', '#f6c667'], ['#e8a0bf', '#fff'], ['#2d4059', '#ffd460'], ['#86a873', '#fdf6e3'], ['#111', '#eee']];
  const F = (o, x = {}) => ({ dir: true, kids: o, ...x }), f = size => ({ size }), p = (n, w, h) => ({ size: 2e6 + n * 1e5, pic: pic(...c[n % 8], w, h, n) });
  const col = (h, l = .73, k = .165) => ({ color: [l, k, h] });
  const fs = F({
    Downloads: F({ 'installer.exe': f(8e7), 'Boarding pass.pdf': f(2e5), 'photos.zip': f(3e8), 'cat.jpg': p(4, 300, 300), 'song.mp3': f(5e6), 'invoice-2026.pdf': f(9e4) }, { look: col(143) }),
    Pictures: F({ Rio: F({ 'a.jpg': p(0), 'b.jpg': p(3), 'c.jpg': p(5) }), Praia: F({ 'a.jpg': p(2), 'b.jpg': p(6) }, { look: col(75, .86, .085) }), Family: F({ 'a.jpg': p(4), 'b.jpg': p(7), 'c.jpg': p(1) }, { look: col(18) }), Screenshots: F({}), 'Night walk.jpg': p(1, 300, 400), 'Sunday.jpg': p(0), 'Snow.png': p(2, 500, 260), 'Trail.jpg': p(3), 'Pink sky.jpg': p(4, 300, 360), 'Window.jpg': p(5), 'Field.jpg': p(6, 480, 270), 'Moon.jpg': p(7, 300, 300), 'raw.dng': f(4e7) }, { look: col(300) }),
    Documents: F({ Taxes: F({ 'x.pdf': f(1) }), Recipes: F({ 'x.txt': f(1) }, { look: col(47) }), 'Cover letter.docx': f(4e4), 'Plan.txt': f(900), 'Budget 2026.xlsx': f(3e4), 'Contract.pdf': f(2e5) }, { look: col(80) }),
    Music: F({ 'Demo.wav': f(5e7), 'Loop.mp3': f(3e6) }, { look: col(350) }), Videos: F({ 'Holiday.mp4': f(9e8) }, { look: col(28) }), Desktop: F({ 'todo.txt': f(200) }), Games: F({ 'x': f(1) }, { look: col(270, .55, .16) }), Projects: F({ Moonwalk: F({ 'x': f(1) }), Pallow: F({ 'x': f(1) }), 'notes.md': f(2000) }),
  });
  const at = path => path.split('/').filter(Boolean).slice(1).reduce((d, k) => d?.kids?.[k], fs), base = '/sam', log = window.asked = [];
  const item = (dir, name, i) => { const d = at(dir + '/' + name); return { name, path: dir + '/' + name, dir: !!d.dir, size: d.size ?? 0, time: now - i * 4000, look: d.look, full: d.dir ? Object.keys(d.kids).length > 0 : undefined }; };
  const cmd = {
    start: () => ({ settings: { sort: 'folders' }, portuguese: /[?&]pt/.test(location.search), open: null }),
    list: ({ path }) => { if (!path) return { path: '', name: '', parts: [{ name: '', path: '' }], items: Object.keys(fs.kids).map((n, i) => item(base, n, i)) }; const d = at(path); if (!d) throw 'It’s gone.'; const bits = path.split('/').filter(Boolean).slice(1); return { path, name: bits.at(-1), look: d.look, parts: [{ name: '', path: '' }, ...bits.map((name, i) => ({ name, path: base + '/' + bits.slice(0, i + 1).join('/'), color: at(base + '/' + bits.slice(0, i + 1).join('/')).look?.color }))], items: Object.keys(d.kids).map((n, i) => item(path, n, i)) }; },
    peek: ({ path }) => { const d = at(path), all = Object.keys(d.kids); return { full: all.length > 0, pictures: all.filter(n => d.kids[n].pic).slice(0, 3).map(n => ({ path: path + '/' + n, time: 1 })) }; },
    lines: ({ path }) => /\.(txt|md)$/.test(path) ? 'Things to do before Friday\nCall the dentist\nBuy bread, milk and cake\nFinish the Manilla drawer\nWater the plants\n'.repeat(3) : null,
    find: ({ path, text }) => { const out = [], go = (p, d) => { for (const [n, k] of Object.entries(d.kids ?? {})) { const q = p + '/' + n; if (n.toLowerCase().includes(text.toLowerCase())) out.push({ ...item(p, n, 1), where: p.split('/').pop() }); go(q, k); } }; go(path || base, path ? at(path) : fs); return out; },
    make: ({ path, name }) => { at(path).kids[name] = F({}); return path + '/' + name; },
    rename: ({ path, name }) => { const dir = path.slice(0, path.lastIndexOf('/')), d = at(dir), old = path.slice(dir.length + 1); if (d.kids[name]) throw 'There is already one with that name.'; d.kids[name] = d.kids[old]; delete d.kids[old]; return dir + '/' + name; },
    move_to: ({ paths, to }) => ({ pairs: paths.map(path => { const dir = path.slice(0, path.lastIndexOf('/')), n = path.slice(dir.length + 1); at(to).kids[n] = at(path); delete at(dir).kids[n]; return [path, to + '/' + n]; }) }),
    copy: ({ paths, to }) => ({ pairs: paths.map(path => { const n = path.split('/').pop(); at(to).kids[n] = at(path); return [path, to + '/' + n]; }) }),
    wear: ({ path, look }) => { at(path).look = look; },
    trash: ({ paths }) => { for (const path of paths) { const dir = path.slice(0, path.lastIndexOf('/')); delete at(dir).kids[path.slice(dir.length + 1)]; } },
    put_back: ({ pairs }) => { for (const [a, b] of pairs) { const d = p => [at(p.slice(0, p.lastIndexOf('/'))).kids, p.split('/').pop()], [x, n] = d(b), [y, m] = d(a); y[m] = x[n]; delete x[n]; } },
  };
  window.__TAURI__ = { core: { convertFileSrc: path => { const d = at(path); return d?.pic ?? 'data:,'; }, invoke: async (name, a = {}) => { log.push([name, a]); await new Promise(r => setTimeout(r, 6)); return structuredClone(cmd[name]?.(a) ?? null); } }, event: { listen: async () => () => {} }, window: { getCurrentWindow: () => ({}) } };
})();
