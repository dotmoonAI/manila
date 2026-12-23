// Files are paper: a text shows how it begins, a song is a record, and the rest says what it is in big letters.
const SONGS = new Set('mp3 wav flac ogg m4a aac opus wma aiff mid'.split(' ')), FILMS = new Set('mp4 mkv mov avi webm wmv m4v'.split(' ')), PACKS = new Set('zip rar 7z tar gz xz bz2 tgz'.split(' '));
const CODE = new Set('js ts jsx tsx mjs cjs py rs c h cpp hpp cs java kt go rb php sh ps1 bat css scss html htm xml json yaml yml toml sql lua swift ini cfg conf'.split(' ')), TEXT = new Set('txt md log csv tsv rtf srt'.split(' '));
const make = (kind, text) => { const el = document.createElement('div'); el.className = kind; if (text) el.textContent = text; return el; };

/** `read` asks how the file begins, if there is anything in it. */
export function sheet(kind, read) {
  const code = CODE.has(kind), el = make('tile sheet' + (SONGS.has(kind) ? ' record' : FILMS.has(kind) ? ' reel' : PACKS.has(kind) ? ' pack' : code ? ' code' : TEXT.has(kind) ? ' text' : ''));
  const word = make('kind', kind.length > 9 ? '' : kind); if (kind.length > 3) word.style.fontSize = Math.min(42, 128 / kind.length) + 'px';
  el.append(word);
  if (read && (code || TEXT.has(kind))) read().then(text => { if (!text) return; const lines = make('lines'); lines.dataset.text = text; el.prepend(lines); el.classList.add('said'); });
  return el;
}
