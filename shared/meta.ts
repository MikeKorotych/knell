/** The part of the game between matches. Pure functions over a profile: the server runs them for real, the client reads the same tables. */
import { BEASTS, HALLS, HALL_COST, HallId, LORE_GOLD, altarRest, loreOf } from './beasts';
import { CLASSES, CLASS_IDS, ClassId, Equip, Item, ITEMS, KIT_LEVEL, Kit, RARITY, SLOTS, Slot } from './defs';
import type { MonsterKind } from './dungeon';
import { MAX_LEVEL, itemValue, xpFor } from './derive';
import type { Rng } from './math';
import { Skills, skillsValid, spent } from './skills';

export const STASH = 64;
export interface Hero { xp: number; level: number; skills: Skills; kit?: Kit; equip: Equip; belt: (Item | null)[] }
export interface Quest { id: string; kind: string; need: number; have: number; gold: number; renown: number; done?: 1; shards?: number }
export interface ShopItem { it: Item; price: number; sold?: 1 }
export interface Profile {
  name: string; guest: boolean; gold: number; shards: number; renown: number; cls: ClassId; heroes: Record<ClassId, Hero>; stash: (Item | null)[]; quests: Quest[]; shop: ShopItem[]; shopDay: number; rerolls: number;
  /** rebuilt rooms of the cloister, 0 to 3 each */
  halls?: Partial<Record<HallId, number>>; /** the slot sworn to the altar and how many descents it still rests */ altar?: { slot: Slot | null; rest: number }; /** creatures put down, by kind */ beasts?: Partial<Record<MonsterKind, number>>; /** the highest rank already rewarded */ ranked?: number;
  stats: { runs: number; escapes: number; kills: number; bosses: number; monsters: number; best: number; streak: number; bestStreak: number };
}
export const RANKS = ['Безымянный', 'Могильщик', 'Факельщик', 'Паломник', 'Заклинатель звона', 'Хранитель ключей', 'Мастер склепов', 'Палач теней', 'Голос колокола', 'Тот, кто вернулся'];
export const rankOf = (renown: number) => { let i = 0; while (i < RANKS.length - 1 && renown >= rankNeed(i + 1)) i++; return i; };
export const rankNeed = (i: number) => (i <= 0 ? 0 : 60 * i * i + 40 * i);
export const rankPay = (i: number) => ({ gold: 60 * i, shards: 1 + (i >> 1) });
export const hall = (p: Profile, id: HallId) => p.halls?.[id] ?? 0;
export const stashSize = (p: Profile) => STASH + 16 * hall(p, 'vault');
/** brings a profile written by an older version up to date */
export function renew(p: Profile) { p.halls ??= {}; p.beasts ??= {}; p.altar ??= { slot: null, rest: 0 }; p.ranked ??= rankOf(p.renown); while (p.stash.length < stashSize(p)) p.stash.push(null); p.quests = p.quests.filter((q) => QUESTS[q.kind]); return p; }
/** adds renown and pays for every rank passed on the way */
export function honour(p: Profile, n: number): number[] { p.renown += n; const up: number[] = []; p.ranked ??= 0; while (p.ranked < rankOf(p.renown)) { p.ranked++; const g = rankPay(p.ranked); p.gold += g.gold; p.shards += g.shards; up.push(p.ranked); } return up; }
/** each escape in a row makes the next one worth more */
export const streakBonus = (n: number) => Math.min(0.25, Math.max(0, n) * 0.05);

export const QUESTS: Record<string, { text: (n: number) => string; key: string; need: [number, number]; gold: number; renown: number; shards?: number; best?: boolean }> = {
  skeleton: { text: (n) => `Упокой скелетов: ${n}`, key: 'm_skeleton', need: [8, 14], gold: 90, renown: 12 },
  ghoul: { text: (n) => `Истреби гулей: ${n}`, key: 'm_ghoul', need: [8, 12], gold: 90, renown: 12 },
  cultist: { text: (n) => `Прерви обряды культистов: ${n}`, key: 'm_cultist', need: [4, 7], gold: 110, renown: 14 },
  knight: { text: (n) => `Срази Рыцарей Ужаса: ${n}`, key: 'm_knight', need: [2, 3], gold: 170, renown: 22, shards: 2 },
  chest: { text: (n) => `Открой сундуков: ${n}`, key: 'chest', need: [8, 14], gold: 80, renown: 10 },
  gold: { text: (n) => `Вскрой золотых сундуков: ${n}`, key: 'c_gold', need: [1, 2], gold: 140, renown: 18, shards: 1 },
  escape: { text: (n) => `Выберись живым: ${n}`, key: 'escape', need: [2, 3], gold: 160, renown: 20, shards: 2 },
  hunt: { text: (n) => `Победи других искателей: ${n}`, key: 'kill', need: [2, 4], gold: 180, renown: 26, shards: 2 },
  rich: { text: (n) => `Вынеси добычи на ${n} золота за один спуск`, key: 'value', need: [300, 600], gold: 150, renown: 20, best: true },
  parry: { text: (n) => `Парируй ударов: ${n}`, key: 'parry', need: [5, 9], gold: 100, renown: 14 },
  archer: { text: (n) => `Обломай стрелы лучникам: ${n}`, key: 'm_archer', need: [6, 10], gold: 90, renown: 12 },
  shield: { text: (n) => `Проломи строй щитоносцев: ${n}`, key: 'm_shield', need: [4, 7], gold: 110, renown: 14 },
  gargoyle: { text: (n) => `Расколи горгулий: ${n}`, key: 'm_gargoyle', need: [3, 5], gold: 130, renown: 16, shards: 1 },
  elite: { text: (n) => `Одолей меченых тварей: ${n}`, key: 'elite', need: [3, 5], gold: 170, renown: 22, shards: 2 },
  butcher: { text: () => 'Переживи охоту и убей Палача', key: 'm_butcher', need: [1, 1], gold: 280, renown: 40, shards: 3 },
  shrine: { text: (n) => `Испей из святилищ: ${n}`, key: 'shrine', need: [2, 3], gold: 90, renown: 12 },
  omen: { text: (n) => `Выберись живым под знамением: ${n}`, key: 'omen', need: [1, 2], gold: 190, renown: 24, shards: 2 },
  boss: { text: () => 'Срази хозяина подземелья', key: 'boss', need: [1, 1], gold: 400, renown: 60, shards: 5 },
};
export const newQuest = (rng: Rng, have: Quest[]): Quest => { const free = Object.keys(QUESTS).filter((k) => !have.some((q) => q.kind === k)); const kind = rng.pick(free), q = QUESTS[kind], n = kind === 'rich' ? rng.int(q.need[0] / 50, q.need[1] / 50) * 50 : rng.int(q.need[0], q.need[1]); const k = 0.8 + 0.4 * (n / q.need[1]); return { id: `${kind}${rng.int(0, 1e9).toString(36)}`, kind, need: n, have: 0, gold: Math.round(q.gold * k), renown: q.renown, shards: q.shards }; };
export const newHero = (): Hero => ({ xp: 0, level: 1, skills: {}, equip: {}, belt: [null, null, null] });
export function newProfile(name: string, rng: Rng, shop: ShopItem[]): Profile {
  const p: Profile = { name, guest: true, gold: 60, shards: 0, renown: 0, cls: 'warden', heroes: Object.fromEntries(CLASS_IDS.map((c) => [c, newHero()])) as Record<ClassId, Hero>, stash: Array(STASH).fill(null), quests: [], shop, shopDay: 0, rerolls: 0, halls: {}, altar: { slot: null, rest: 0 }, beasts: {}, ranked: 0, stats: { runs: 0, escapes: 0, kills: 0, bosses: 0, monsters: 0, best: 0, streak: 0, bestStreak: 0 } };
  while (p.quests.length < 3) p.quests.push(newQuest(rng, p.quests)); return p;
}
export const points = (h: Hero) => h.level - 1 - spent(h.skills);
export const sellPrice = (it: Item) => Math.max(1, Math.round(itemValue(it) * (ITEMS[it.b].type === 'gem' ? 1 : 0.55)));
export const buyPrice = (it: Item) => Math.round(itemValue(it) * 1.35 + 4);
const cut = (c: { gold: number; shards: number }, smithy: number) => ({ gold: Math.round(c.gold * (1 - 0.1 * smithy)), shards: Math.max(1, c.shards - (smithy > 2 ? 1 : 0)) });
export const upgradeCost = (it: Item, smithy = 0) => cut({ gold: ITEMS[it.b].value * RARITY[it.r].mult * 1.6 + 30, shards: [1, 3, 7, 0, 0][it.r] }, smithy);
export const rerollCost = (it: Item, smithy = 0) => cut({ gold: ITEMS[it.b].value * RARITY[it.r].mult * 0.6 + 20, shards: it.r >= 3 ? 2 : 1 }, smithy);
export const respecCost = (h: Hero) => 20 + h.level * 12;
export const REFRESH = 40;

export type Ref = { p: 'stash'; i: number } | { p: 'equip'; s: Slot } | { p: 'belt'; i: number };
export type MetaAction =
  | { a: 'class'; cls: ClassId } | { a: 'move'; from: Ref; to: Ref } | { a: 'sell'; list: number[] } | { a: 'buy'; i: number } | { a: 'refresh' } | { a: 'upgrade'; at: Ref } | { a: 'reroll'; at: Ref }
  | { a: 'skill'; id: string } | { a: 'respec' } | { a: 'quest'; id: string } | { a: 'swapquest'; id: string } | { a: 'sort' } | { a: 'kit'; slot: number; v: number } | { a: 'hall'; id: HallId } | { a: 'altar'; slot: Slot | null };
export interface MetaKit { rng: Rng; gear: (base: string, r: number) => Item; shop: (market?: number) => ShopItem[] }

const isRef = (p: Profile, r: unknown): r is Ref => { const q = r as Ref; return !!q && (q.p === 'stash' ? Number.isInteger(q.i) && q.i >= 0 && q.i < p.stash.length : q.p === 'belt' ? Number.isInteger(q.i) && q.i >= 0 && q.i < 3 : q.p === 'equip' && SLOTS.includes(q.s)); };
export const getRef = (p: Profile, r: Ref): Item | null => { const h = p.heroes[p.cls]; return (r.p === 'stash' ? p.stash[r.i] : r.p === 'belt' ? h.belt[r.i] : h.equip[r.s]) ?? null; };
const setRef = (p: Profile, r: Ref, it: Item | null) => { const h = p.heroes[p.cls]; if (r.p === 'stash') p.stash[r.i] = it; else if (r.p === 'belt') h.belt[r.i] = it; else if (it) h.equip[r.s] = it; else delete h.equip[r.s]; };
export const fitsRef = (p: Profile, it: Item | null, r: Ref) => { if (!it) return true; const b = ITEMS[it.b]; return r.p === 'stash' ? true : r.p === 'belt' ? b.type === 'use' : b.type === r.s && (!b.weapon || b.weapon === CLASSES[p.cls].weapon); };
/** nobody goes down with bare hands: a plain weapon and two draughts are lent when the hero has none; a cellar adds to that */
export function outfit(h: Hero, cls: ClassId, id: () => string, cellar = 0): { equip: Equip; belt: (Item | null)[] } {
  const equip = structuredClone(h.equip), belt = structuredClone(h.belt); if (!equip.weapon) equip.weapon = { id: id(), b: CLASSES[cls].weapon, r: 0, a: [], free: 1 };
  if (!belt.some((i) => i?.b === 'p_hp')) { const i = belt.findIndex((o) => !o); if (i >= 0) belt[i] = { id: id(), b: 'p_hp', r: 0, a: [], n: cellar > 0 ? 3 : 2, free: 1 }; }
  for (const [need, b] of [[2, 'oil'], [3, 'p_ward']] as [number, string][]) { const i = belt.findIndex((o) => !o); if (cellar >= need && i >= 0) belt[i] = { id: id(), b, r: 0, a: [], n: 1, free: 1 }; }
  return { equip, belt };
}
export const freeSlot = (p: Profile) => p.stash.findIndex((i) => !i);
/** puts an item into the stash, merging stacks; false, with nothing changed, when all of it does not fit */
export function stow(p: Profile, it: Item): boolean {
  const cap = ITEMS[it.b].stack; if (freeSlot(p) < 0 && p.stash.reduce((n, q) => n + (cap && q && q.b === it.b ? Math.max(0, cap - (q.n ?? 1)) : 0), 0) < (it.n ?? 1)) return false;
  if (cap) for (const q of p.stash) if (q && q.b === it.b && (q.n ?? 1) < cap) { const k = Math.min(cap - (q.n ?? 1), it.n ?? 1); q.n = (q.n ?? 1) + k; const left = (it.n ?? 1) - k; if (!left) return true; it = { ...it, n: left }; }
  const i = freeSlot(p); if (i < 0) return false; p.stash[i] = it; return true;
}
/** returns an error text, or null when the action went through */
export function act(p: Profile, x: MetaAction, kit: MetaKit): string | null {
  const h = p.heroes[p.cls]; const pay = (g: number, s = 0) => { if (p.gold < g) return 'Не хватает золота'; if (p.shards < s) return 'Не хватает осколков'; p.gold -= g; p.shards -= s; return null; };
  switch (x.a) {
    case 'class': if (!CLASS_IDS.includes(x.cls)) return 'Нет такого класса'; p.cls = x.cls; return null;
    case 'move': { if (!isRef(p, x.from) || !isRef(p, x.to)) return 'Нельзя'; const a = getRef(p, x.from), b = getRef(p, x.to); if (!a) return 'Пусто'; if (!fitsRef(p, a, x.to)) return 'Сюда не подходит'; if (!fitsRef(p, b, x.from)) return 'Нельзя поменять местами'; const cap = ITEMS[a.b].stack; if (b && b !== a && b.b === a.b && cap && (b.n ?? 1) < cap) { const k = Math.min(cap - (b.n ?? 1), a.n ?? 1); b.n = (b.n ?? 1) + k; const left = (a.n ?? 1) - k; if (left) a.n = left; else setRef(p, x.from, null); return null; } setRef(p, x.from, b); setRef(p, x.to, a); return null; }
    case 'sell': { if (!Array.isArray(x.list)) return 'Нельзя'; let n = 0; for (const i of new Set(x.list)) { if (!Number.isInteger(i) || i < 0 || i >= p.stash.length) continue; const it = p.stash[i]; if (!it || it.free) continue; p.gold += sellPrice(it); p.stash[i] = null; n++; } return n ? null : 'Нечего продавать'; }
    case 'buy': { const s = Number.isInteger(x.i) ? p.shop[x.i] : undefined; if (!s || s.sold) return 'Уже продано'; if (p.gold < s.price) return 'Не хватает золота'; if (!stow(p, structuredClone(s.it))) return 'В схроне нет места'; p.gold -= s.price; if (ITEMS[s.it.b].type !== 'use') s.sold = 1; return null; }
    case 'refresh': { const e = pay(REFRESH); if (e) return e; p.shop = kit.shop(hall(p, 'market')); return null; }
    case 'upgrade': { if (!isRef(p, x.at)) return 'Нельзя'; const it = getRef(p, x.at); if (!it || it.free || !SLOTS.includes(ITEMS[it.b].type as Slot)) return 'Это не улучшить'; if (it.r >= 3) return 'Лучше уже не выковать'; const c = upgradeCost(it, hall(p, 'smithy')), e = pay(c.gold, c.shards); if (e) return e; const n = kit.gear(it.b, it.r + 1); const keep = it.a.map(([k, v]) => [k, v] as [typeof k, number]); for (const q of n.a) if (keep.length < it.r + 1 && !keep.some((o) => o[0] === q[0])) keep.push(q); it.r++; it.a = keep; if (n.s) it.s = n.s; return null; }
    case 'reroll': { if (!isRef(p, x.at)) return 'Нельзя'; const it = getRef(p, x.at); if (!it || !it.a.length) return 'Нечего перековывать'; const c = rerollCost(it, hall(p, 'smithy')), e = pay(c.gold, c.shards); if (e) return e; it.a = kit.gear(it.b, it.r).a; return null; }
    case 'skill': { const next = { ...h.skills, [x.id]: (h.skills[x.id] ?? 0) + 1 }; if (!skillsValid(p.cls, next, h.level - 1)) return 'Пока недоступно'; h.skills = next; return null; }
    case 'respec': { if (!spent(h.skills)) return 'Нечего сбрасывать'; const e = pay(respecCost(h)); if (e) return e; h.skills = {}; return null; }
    case 'quest': { const q = p.quests.find((o) => o.id === x.id); if (!q || q.have < q.need) return 'Ещё не выполнено'; p.gold += q.gold; honour(p, q.renown); p.shards += q.shards ?? 0; p.quests = p.quests.filter((o) => o !== q); p.quests.push(newQuest(kit.rng, [...p.quests, q])); return null; }
    case 'swapquest': { const q = p.quests.find((o) => o.id === x.id); if (!q) return 'Нет такого поручения'; const e = pay(25); if (e) return e; const i = p.quests.indexOf(q); p.quests[i] = newQuest(kit.rng, p.quests); return null; }
    case 'sort': { const o = p.stash.filter((i): i is Item => !!i); const T = ['weapon', 'helm', 'chest', 'boots', 'ring', 'amulet', 'use', 'gem']; o.sort((a, b) => T.indexOf(ITEMS[a.b].type) - T.indexOf(ITEMS[b.b].type) || b.r - a.r || a.b.localeCompare(b.b)); p.stash = [...o, ...Array(p.stash.length - o.length).fill(null)]; return null; }
    case 'kit': { if (![0, 1, 2].includes(x.slot) || (x.v !== 0 && x.v !== 1)) return 'Нельзя'; if (x.v && h.level < KIT_LEVEL[x.slot]) return `Откроется на ${KIT_LEVEL[x.slot]} уровне`; const k: Kit = [...(h.kit ?? [0, 0, 0])]; k[x.slot] = x.v; h.kit = k; return null; }
    case 'hall': { if (!Object.hasOwn(HALLS, x.id)) return 'Нельзя'; const l = hall(p, x.id); if (l >= HALL_COST.length) return 'Здесь всё уже отстроено'; const e = pay(HALL_COST[l].gold, HALL_COST[l].shards); if (e) return e; p.halls = { ...p.halls, [x.id]: l + 1 }; renew(p); if (x.id === 'market') p.shop = kit.shop(l + 1); return null; }
    case 'altar': { if (!hall(p, 'altar')) return 'Сначала восстанови алтарь'; if (x.slot !== null && !SLOTS.includes(x.slot)) return 'Нельзя'; p.altar = { slot: x.slot, rest: p.altar?.rest ?? 0 }; return null; }
    default: return 'Неизвестное действие';
  }
}
export interface RunReport { levels: number; xp: number; gold: number; renown: number; sold: number; quests: { kind: string; need: number; have: number; before: number }[]; shards: number; kept: Item[]; /** gold for escapes in a row */ bonus: number; /** what came home from a lost descent */ saved: Item[]; altar: boolean; ranks: number[]; lore: { kind: MonsterKind; tier: number; gold: number }[] }
interface RunIn { cls: ClassId; out: string; xp: number; gold: number; value: number; kills: number; monsters: number; boss: number; equip: Equip; belt: (Item | null)[]; bag: (Item | null)[]; tally: Record<string, number>; saved?: Item[]; kept?: boolean }
/** books a finished match into the profile */
export function settle(p: Profile, r: RunIn): RunReport {
  const h = p.heroes[r.cls], esc = r.out === 'escaped', rep: RunReport = { levels: 0, xp: Math.round(r.xp * (1 + 0.05 * hall(p, 'library'))), gold: r.gold, renown: 0, sold: 0, quests: [], shards: 0, kept: [], bonus: 0, saved: [], altar: !!r.kept, ranks: [], lore: [] };
  h.xp += rep.xp; while (h.level < MAX_LEVEL && h.xp >= xpFor(h.level)) { h.xp -= xpFor(h.level); h.level++; rep.levels++; } if (h.level >= MAX_LEVEL) h.xp = 0;
  h.equip = Object.fromEntries(Object.entries(r.equip).filter(([, i]) => i && !i.free)) as Equip; h.belt = [0, 1, 2].map((i) => (r.belt[i] && !r.belt[i]!.free ? r.belt[i]! : null));
  for (const it of r.saved ?? []) { const s = ITEMS[it.b].type as Slot; if (!h.equip[s]) h.equip[s] = it; else if (!stow(p, it)) { p.gold += sellPrice(it); rep.sold += sellPrice(it); } rep.saved.push(it); }
  if (p.altar) { if (r.kept) p.altar.rest = altarRest(hall(p, 'altar')); else if (p.altar.rest > 0) p.altar.rest--; }
  if (esc) { rep.bonus = Math.round((r.gold + r.value) * streakBonus(p.stats.streak)); p.gold += r.gold + rep.bonus; for (const it of r.bag) { if (!it || it.free) continue; if (it.b === 'shard') { p.shards += it.n ?? 1; rep.shards += it.n ?? 1; continue; } if (stow(p, it)) rep.kept.push(it); else { const g = sellPrice(it); p.gold += g; rep.sold += g; } } }
  const s = p.stats; s.runs++; s.kills += r.kills; s.monsters += r.monsters; s.bosses += r.boss; if (esc) { s.escapes++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); s.best = Math.max(s.best, r.value); } else s.streak = 0;
  rep.renown = r.kills * 6 + r.boss * 25 + (esc ? 10 + Math.min(25, Math.round(r.value / 60)) + Math.min(10, s.streak * 2) : 0); rep.ranks = honour(p, rep.renown);
  p.beasts ??= {}; for (const { kind } of BEASTS) { const n = r.tally['m_' + kind] ?? 0; if (!n) continue; const a = p.beasts[kind] ?? 0, from = loreOf(kind, a), to = loreOf(kind, a + n); p.beasts[kind] = a + n; for (let t = from + 1; t <= to; t++) { p.gold += LORE_GOLD[t]; rep.lore.push({ kind, tier: t, gold: LORE_GOLD[t] }); } }
  for (const q of p.quests) { const d = QUESTS[q.kind], v = r.tally[d.key] ?? 0, before = q.have; if (v > 0) { q.have = Math.min(q.need, d.best ? Math.max(q.have, v) : q.have + v); if (q.have !== before) rep.quests.push({ kind: q.kind, need: q.need, have: q.have, before }); } }
  return rep;
}
