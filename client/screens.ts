/** The two painted screens: the first light of the game and the way down into a match. */
import { CLASSES, ClassId, OMENS, OmenId } from '../shared/defs';
import type { Msg } from './net';
import { $, el, esc } from './ui/dom';

export const ART = '/assets/art/';
export const face = (c: ClassId | 'bell') => `${ART}face-${c}.webp`;
export const HINTS = [
  'Блок в последний миг — парирование. Враг открыт, бей.',
  'Рывок спасает от любого удара, если уйти вовремя.',
  'Каждый портал уносит только двоих. Третий остаётся.',
  'Погаси фонарь клавишей T, и в темноте тебя не заметят.',
  'Опыт остаётся с тобой, даже если всё остальное осталось внизу.',
  'Врага можно столкнуть в яму. Тебя тоже.',
  'Если сундук дышит, это не сундук.',
  'Удар в прыжке чаще бывает критическим.',
  'От набата Звонаря прячутся за камнем.',
  'Казённое снаряжение выдают снова. Своё — нет.',
  'Кто шумит, того слышно за стеной. Крадись с клавишей Ctrl.',
  'Мгла идёт от края к центру. Не дай ей обогнать себя.',
];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pick = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
/** sparks drift on the compositor, so they keep moving while the level is being built */
const embers = (n: number) => (calm ? '' : `<div class="embers">${Array.from({ length: n }, () => { const r = Math.random; return `<i style="left:${(8 + r() * 84).toFixed(1)}%;--s:${(2 + r() * 3).toFixed(1)}px;--x:${(r() * 160 - 80).toFixed(0)}px;--t:${(6 + r() * 8).toFixed(1)}s;animation-delay:${(-r() * 14).toFixed(1)}s"></i>`; }).join('')}</div>`);

/** loading, then a gate: browsers let sound start only after a click or a key */
export class Boot {
  private root = $('#boot'); private say = $('#bootline'); private bar = $('#boot .bar i'); private tip = $('#boottip'); private gate = $<HTMLButtonElement>('#enter'); private timer = 0; private go: (() => void) | null = null; private open = true;
  constructor() {
    this.root.insertAdjacentHTML('beforeend', embers(16)); let last = ''; const next = () => { let h = pick(HINTS); while (h === last) h = pick(HINTS); last = h; this.tip.classList.remove('on'); setTimeout(() => { this.tip.textContent = h; this.tip.classList.add('on'); }, 350); }; next(); this.timer = window.setInterval(next, 5200);
    this.root.addEventListener('click', () => this.enter()); addEventListener('keydown', this.key);
  }
  private key = (e: KeyboardEvent) => { if (!this.go || e.ctrlKey || e.metaKey || e.altKey || !(e.key.length === 1 || e.key === 'Enter' || e.key === 'Escape')) return; e.preventDefault(); e.stopPropagation(); this.enter(); };
  progress(k: number, t?: string) { this.bar.style.transform = `scaleX(${k})`; if (t) this.say.textContent = t; }
  /** everything is loaded; `f` runs once, when the player steps in */
  ready(f: () => void) { this.progress(1, ''); this.go = f; this.root.classList.add('ready'); this.gate.disabled = false; this.gate.focus({ preventScroll: true }); }
  enter() { const f = this.go; if (!f) return; this.go = null; this.done(); f(); }
  /** a running match cannot wait for a ceremony */
  skip() { if (this.open) { this.go = null; this.done(); } }
  private done() { this.open = false; clearInterval(this.timer); removeEventListener('keydown', this.key); this.gate.blur(); this.gate.disabled = true; this.root.classList.remove('bad'); this.root.classList.add('off'); setTimeout(() => { if (!this.open) $('.embers', this.root)?.remove(); }, 1500); }
  fatal(t: string) { this.go = null; this.open = true; this.say.textContent = t; this.root.classList.remove('off', 'ready'); this.root.classList.add('bad'); }
}

/** shown while a level is being built: where you go, under which omen and with whom */
export class Descent {
  private root = el('fall'); private since = 0; private wait = 0; private then: (() => void) | null = null; private n = Math.floor(Math.random() * 3);
  constructor() { this.root.id = 'fall'; document.body.append(this.root); }
  get on() { return this.root.classList.contains('on'); }
  show(m: Msg, runs: number) {
    const o = m.omen ? OMENS[m.omen as OmenId] : null, list = (m.roster as { id: number; name: string; cls: ClassId; level: number; team: number; bot: number }[]) ?? [], me = list.find((q) => q.id === m.you), art = ['stairs', 'bridge', 'nave'][this.n++ % 3];
    const row = [...list].sort((a, b) => +(b.id === m.you) - +(a.id === m.you) || +(b.team === me?.team) - +(a.team === me?.team) || a.team - b.team);
    this.root.innerHTML = `<div class="pic" style="background-image:url(${ART}art-${art}.webp)"></div>${embers(12)}<div class="words"><p>Спуск ${runs + 1}</p><h1${o ? ` style="color:rgb(${o.rgb.map((v) => Math.round(120 + v * 135)).join(',')})"` : ''}>${o ? o.name : 'Без знамений'}</h1><h2>${o ? o.text : 'Сегодня колокол молчит о том, что ждёт внизу'}</h2></div><ul class="seekers">${row.map((q) => `<li class="${q.id === m.you ? 'me' : q.team === me?.team ? 'ally' : ''}"><img src="${face(q.cls)}" alt="${CLASSES[q.cls].name}"><b>${esc(q.name)}</b><span>${q.bot ? 'бот, ' : ''}ур. ${q.level}</span></li>`).join('')}</ul><p class="hint2">${pick(HINTS)}</p>`;
    this.root.classList.add('on'); this.since = performance.now(); clearTimeout(this.wait); this.then = null;
  }
  /** at least long enough to read the omen; `then` runs when the dungeon comes into sight */
  hide(least = 0, then?: () => void) { clearTimeout(this.wait); this.then = then ?? null; const left = least - (performance.now() - this.since); if (left <= 0) this.lift(); else this.wait = window.setTimeout(() => this.lift(), left); }
  /** any key or click hurries it, once the match stands ready behind the screen */
  hurry() { if (this.on && this.then && performance.now() - this.since > 700) this.lift(); }
  private lift() { clearTimeout(this.wait); this.root.classList.remove('on'); const f = this.then; this.then = null; f?.(); }
}
