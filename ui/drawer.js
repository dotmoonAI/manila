// The first page is a drawer: your folders stand behind each other, as wide as the window.
import { clamp, mix } from './spring.js';
import { back, front, ink, PLAIN, ready } from './folder.js';
import { inside } from './icons.js';

const svg = (box, inner, name) => { const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); el.setAttribute('viewBox', box); el.setAttribute('class', name); el.innerHTML = inner; return el; };
const TAB = 'M0 40C17 40 15 0 38 0H172C195 0 193 40 210 40Z';
/** Where the front begins below the top of the back. */
export const LIP = 13;

/** The parts of one of them. `where` is how far to the right its tab stands, from 0 to 1. */
export function drawn(name, where, pictures) {
  const make = kind => { const el = document.createElement('div'); el.className = kind; return el; };
  const el = make('thing band'), rear = make('rear'), tab = svg('0 0 210 40', `<path d="${TAB}"/>`, 'tab'), sheets = make('sheets'), face = make('face'), art = make('art'), icon = svg('0 0 256 256', '', 'icon'), text = make('name');
  tab.style.left = `calc(${where * 100}% - ${where * 210}px)`;
  text.textContent = name;
  art.append(icon, text); el.append(tab, rear, sheets, face, art);
  // The same four papers stay in there. A picture fades in on its own paper, once it is really there.
  const leaves = [0, 1, 2, 3].map(i => { const s = make('leaf'); s.style.left = 6 + i * 23.5 + '%'; s.append(make('shot')); return s; }); sheets.append(...leaves);
  let now = 0;
  const paper = async shows => { const my = ++now, all = await ready(shows.slice(0, 4).map(pictures)); if (my === now) leaves.forEach((s, i) => { if (all[i]) s.firstChild.style.backgroundImage = `url("${all[i].replace(/"/g, '%22')}")`; s.classList.toggle('shows', !!all[i]); }); };
  return {
    el, art, icon, text, face, paper,
    wear({ icon: which, color }) {
      const c = color ?? PLAIN;
      tab.style.fill = rear.style.background = back(c); face.style.background = front(c); art.style.color = icon.style.fill = ink(c, true);
      icon.innerHTML = inside(which);
    },
    /** `open` from 0 to 1: the front drops and shows the paper. `deep` is how far. `lift` keeps the name in the middle of what you see of the front.
        `far` is how far it still has to come from the left. Then it has hit the wall, and only what is on it slides `on`. */
    draw(y, open, deep, lift, far = 0, on = 0) {
      el.style.transform = `translate(${far}px,${y}px) rotate(${far / innerWidth * 5}deg)`;
      tab.style.transform = on ? `translateX(${on * .8}px)` : '';
      const o = clamp(open, -.2, 1.3), down = LIP + o * deep;
      face.style.transform = `translateY(${down}px)`; art.style.transform = `translate(${on}px,${down + lift}px)`;
      sheets.style.visibility = o > .01 ? '' : 'hidden';
      if (o > .01) leaves.forEach((s, i) => { s.style.transform = `translateY(${mix(44, 11 + (i * 7) % 12, o)}px) rotate(${[-2.4, 1.6, -1.1, 2.6][i] * o}deg)`; });
    },
  };
}
