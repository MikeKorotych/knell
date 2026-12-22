/** The few helpers every screen shares: item cells, tooltips, drag and drop. */
import { CLASSES, CLASS_IDS, ClassId, Equip, ITEMS, Item, Mods, RARITY, SETS, SLOTS, SLOT_NAME, STATS, setCount, Slot, StatKey, UNIQUE, statText } from '../../shared/defs';
import { itemMods, itemName, itemValue, weaponMult } from '../../shared/derive';
import { sellPrice } from '../../shared/meta';
import { icon } from './icons';
import { itemColor, itemIcon } from './itemicons';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const $ = <T extends HTMLElement = HTMLElement>(q: string, r: ParentNode = document) => r.querySelector(q) as T;
export const el = (cls: string, html = '', tag = 'div') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
export const num = (n: number) => Math.round(n).toLocaleString('ru-RU');
export const plural = (n: number, a: string, b: string, c: string) => { const m = Math.abs(n) % 100, k = m % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
export const clock = (t: number) => { const s = Math.max(0, Math.ceil(t)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const isGear = (it: Item) => SLOTS.includes(ITEMS[it.b].type as Slot);
const HINT: Record<string, string> = { weapon: 'sword', helm: 'skull', chest: 'armor', boots: 'boot', ring: 'mark', amulet: 'drop', belt: 'poison' };
export function cell(it: Item | null | undefined, ref: string, o: { hint?: string; price?: number; off?: boolean; key?: string; sel?: boolean; lent?: Item | null } = {}) {
  if (!it && o.lent) return `<div class="cell lent" data-ref="${ref}"><img draggable="false" src="${itemIcon(o.lent)}" alt="${esc(itemName(o.lent))}"><i class="free">казённое</i>${o.key ? `<kbd>${o.key}</kbd>` : ''}</div>`;
  const c = it ? itemColor(it) : ''; return `<div class="cell${it ? ' has' : ''}${o.off ? ' off' : ''}${o.sel ? ' sel' : ''}${it?.u ? ' uni' : ''}${it?.s ? ' kin' : ''}" data-ref="${ref}"${it ? ` style="--rc:${c}"` : ''}>${it ? `<img draggable="false" src="${itemIcon(it)}" alt="${esc(itemName(it))}">${(it.n ?? 1) > 1 ? `<b class="n">${it.n}</b>` : ''}${it.free ? '<i class="free">казённое</i>' : ''}` : o.hint ? icon(HINT[o.hint] ?? 'power', 'hint') : ''}${o.key ? `<kbd>${o.key}</kbd>` : ''}${o.price !== undefined ? `<span class="price">${icon('gold')}${num(o.price)}</span>` : ''}</div>`;
}
const line = (k: StatKey, v: number) => `<li class="${v < 0 ? 'bad' : ''}">${statText(k, v)}</li>`;
const mainLines = (it: Item) => { const b = ITEMS[it.b]; const o: string[] = []; if (b.weapon) o.push(`<li class="main">Сила оружия ${Math.round(weaponMult(it.r) * 100)}%</li>`); const base = itemMods({ ...it, a: [] }); for (const [k, v] of Object.entries(base) as [StatKey, number][]) o.push(`<li class="main">${statText(k, v)}</li>`); return o.join(''); };
const card = (it: Item, head: string, foot = '') => { const b = ITEMS[it.b], gear = isGear(it), cls = b.weapon ? CLASSES[CLASS_IDS.find((c) => CLASSES[c].weapon === b.weapon)!].name : ''; return `<div class="card" style="--rc:${itemColor(it)}">${head}<h4>${esc(itemName(it))}</h4><p class="kind">${gear ? `${RARITY[it.r].name.toLowerCase()} вещь · ${b.weapon ? `оружие, ${cls.toLowerCase()}` : SLOT_NAME[b.type as Slot].toLowerCase()}` : b.type === 'use' ? 'расходуется · носят на поясе' : 'добыча'}</p>${gear ? `<ul>${mainLines(it)}${it.a.map(([k, v]) => line(k, v)).join('')}</ul>` : ''}${it.u ? `<p class="uni">${UNIQUE[it.u].text}</p>` : ''}${b.text ? `<p>${b.text}</p>` : ''}${it.free ? '<p class="dim">Казённая вещь: её не потерять и не продать.</p>' : ''}${foot}</div>`; };
/** which pieces are worn and what they give together */
const setBox = (it: Item, worn: Equip, on: boolean) => { const q = it.s ? SETS[it.s] : undefined; if (!q) return ''; const n = setCount(worn, q.id) + (on ? 0 : worn[ITEMS[it.b].type as Slot]?.s === q.id ? 0 : 1); return `<div class="setbox"><b>${q.name}<i>${Math.min(3, n)} из 3</i></b><p class="${n >= 2 ? 'lit' : ''}">Две вещи: ${(Object.entries(q.two) as [StatKey, number][]).map(([k, v]) => statText(k, v)).join(', ')}</p><p class="${n >= 3 ? 'lit' : ''}">Три вещи: ${q.text[0].toLowerCase()}${q.text.slice(1)}</p></div>`; };
const diff = (a: Item, b: Item) => { const x = itemMods(a), y = itemMods(b), o: string[] = []; const w = ITEMS[a.b].weapon ? Math.round((weaponMult(a.r) - weaponMult(b.r)) * 100) : 0; if (w) o.push(`<li class="${w > 0 ? 'good' : 'bad'}">${w > 0 ? '+' : '−'}${Math.abs(w)}% силы оружия</li>`); for (const k of new Set([...Object.keys(x), ...Object.keys(y)]) as Set<StatKey>) { const d = ((x as Mods)[k] ?? 0) - ((y as Mods)[k] ?? 0); if (Math.abs(d) > 1e-4) o.push(`<li class="${d > 0 ? 'good' : 'bad'}">${statText(k, d)}</li>`); } return o.length ? `<div class="diff"><span>Против надетого</span><ul>${o.join('')}</ul></div>` : ''; };
export function itemTip(it: Item, ref: string, worn: Equip, cls: ClassId, hint: string) {
  const b = ITEMS[it.b], cur = isGear(it) && !ref.startsWith('equip') ? worn[b.type as Slot] : undefined, wrong = b.weapon && b.weapon !== CLASSES[cls].weapon; const v = itemValue(it);
  return card(it, '', `${setBox(it, worn, ref.startsWith('equip'))}${cur && !wrong ? diff(it, cur) : ''}${wrong ? `<p class="bad">Это оружие не для класса «${CLASSES[cls].name}»</p>` : ''}${v ? `<p class="val">${icon('gold')}${num(b.type === 'gem' ? v : sellPrice(it))}<span>${b.type === 'gem' ? 'стоимость' : 'у торговца'}</span></p>` : ''}${hint ? `<p class="how">${hint}</p>` : ''}`);
}
void STATS;

export class Tip {
  box = el('tip'); private cur: Element | null = null; get: (ref: string, e: HTMLElement) => string | null = () => null;
  constructor(root: HTMLElement) { document.body.append(this.box); root.addEventListener('pointermove', (e) => { const t = (e.target as HTMLElement).closest?.('[data-ref],[data-tip]') as HTMLElement | null; if (t !== this.cur) { this.cur = t; const h = t ? t.dataset.tip ?? this.get(t.dataset.ref!, t) : null; this.box.innerHTML = h ?? ''; this.box.classList.toggle('on', !!h); } if (this.cur) this.place(e.clientX, e.clientY); }); root.addEventListener('pointerleave', () => this.hide()); }
  private place(x: number, y: number) { const b = this.box, w = b.offsetWidth, h = b.offsetHeight; b.style.transform = `translate(${Math.round(x + 18 + w > innerWidth ? Math.max(6, x - 14 - w) : x + 18)}px,${Math.round(Math.max(6, Math.min(innerHeight - h - 6, y - 14)))}px)`; }
  hide() { this.cur = null; this.box.classList.remove('on'); }
}
/** left drag moves, right click or double click acts at once */
export class Drag {
  private from: string | null = null; private ghost: HTMLElement | null = null; private sx = 0; private sy = 0;
  constructor(root: HTMLElement, private has: (ref: string) => boolean, move: (from: string, to: string) => void, quick: (ref: string) => void, private onStart: () => void = () => {}) {
    root.addEventListener('pointerdown', (e) => { const t = (e.target as HTMLElement).closest('[data-ref]') as HTMLElement | null; if (!t || !this.has(t.dataset.ref!)) return; if (e.button === 2) { quick(t.dataset.ref!); return; } if (e.button) return; this.from = t.dataset.ref!; this.sx = e.clientX; this.sy = e.clientY; e.preventDefault(); });
    addEventListener('pointermove', (e) => { if (!this.from) return; if (!this.ghost) { if (Math.hypot(e.clientX - this.sx, e.clientY - this.sy) < 6) return; const s = root.querySelector(`[data-ref="${CSS.escape(this.from)}"] img`) as HTMLImageElement | null; if (!s) { this.from = null; return; } this.ghost = el('ghost'); this.ghost.append(s.cloneNode()); document.body.append(this.ghost); this.onStart(); } this.ghost.style.transform = `translate(${e.clientX - 28}px,${e.clientY - 28}px)`; });
    addEventListener('pointerup', (e) => { const f = this.from; this.from = null; if (!f || !this.ghost) return; this.ghost.remove(); this.ghost = null; const t = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-ref],[data-drop]') as HTMLElement | null; const to = t?.dataset.ref ?? t?.dataset.drop; if (to && to !== f) move(f, to); });
    root.addEventListener('dblclick', (e) => { const t = (e.target as HTMLElement).closest('[data-ref]') as HTMLElement | null; if (t && this.has(t.dataset.ref!)) quick(t.dataset.ref!); });
  }
}
