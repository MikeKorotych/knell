import { Ability, CLASSES, ClassId, Kit, abilitiesOf, Equip, ITEMS, Item, Mods, RARITY, SETS, SET_SLOTS, setCount, SLOTS, STATS, StatKey, UNIQUE } from './defs';
import { NODE, Skills } from './skills';

export type Derived = Record<StatKey, number> & { cls: ClassId; weapon: number; tier: number; f: Set<string>; hpMax: number; stamMax: number; run: number; kit: Kit; ab: [Ability, Ability, Ability] };

export const MAX_LEVEL = 25;
export const xpFor = (level: number) => 140 + 75 * level + 9 * level * level;
export const weaponMult = (r: number) => 1 + r * 0.09;
/** base bonuses of armour grow with rarity */
export const itemMods = (it: Item): Mods => { const b = ITEMS[it.b], o: Mods = {}; for (const [k, v] of Object.entries(b.mods ?? {}) as [StatKey, number][]) o[k] = v > 0 && !STATS[k].pct ? Math.round(v * (1 + it.r * 0.22)) : v; for (const [k, v] of it.a) o[k] = (o[k] ?? 0) + v; return o; };
export const itemName = (it: Item) => (it.u && UNIQUE[it.u] ? UNIQUE[it.u].name : it.s && SETS[it.s] ? `${ITEMS[it.b].name} ${SETS[it.s].of}` : ITEMS[it.b].name);
export const itemValue = (it: Item) => { const b = ITEMS[it.b]; if (it.free) return 0; const gear = b.type !== 'gem' && b.type !== 'use'; return Math.round(b.value * (gear ? RARITY[it.r].mult * (it.u ? 1.4 : it.s ? 1.2 : 1) : 1) * (it.n ?? 1)); };

export function derive(cls: ClassId, level: number, equip: Equip, skills: Skills, kit: Kit = [0, 0, 0]): Derived {
  const c = CLASSES[cls], d = Object.fromEntries(Object.keys(STATS).map((k) => [k, 0])) as unknown as Derived;
  d.cls = cls; d.kit = kit; d.ab = abilitiesOf(cls, kit); d.f = new Set(); d.weapon = 1; d.tier = 0;
  const add = (m: Mods, n = 1) => { for (const [k, v] of Object.entries(m) as [StatKey, number][]) d[k] += v * n; };
  for (const s of SLOTS) { const it = equip[s]; if (!it) continue; if (s === 'weapon') { d.weapon = weaponMult(it.r); d.tier = it.r >= 4 ? 2 : it.r >= 2 ? 1 : 0; } add(itemMods(it)); if (it.u && UNIQUE[it.u]) d.f.add(UNIQUE[it.u].flag); }
  for (const id of new Set(SET_SLOTS.map((s) => equip[s]?.s))) { const q = id ? SETS[id] : undefined; if (!q) continue; const n = setCount(equip, q.id); if (n >= 2) add(q.two); if (n >= 3) d.f.add(q.flag); }
  for (const [id, r] of Object.entries(skills)) { const n = NODE[id]; if (!n || r <= 0) continue; if (n.mods) add(n.mods, r); if (n.flag) d.f.add(n.flag); }
  d.hp += (Math.min(level, 20) - 1) * 1.5; d.armor += c.armor;
  // hard caps keep the arena honest between fresh and veteran characters
  d.haste = Math.min(d.haste, 0.4); d.speed = Math.min(d.speed, 0.16); d.cdr = Math.min(d.cdr, 0.4); d.steal = Math.min(d.steal, 0.16); d.armor = Math.min(d.armor, 110); d.poise = Math.min(d.poise, 0.7);
  d.hpMax = Math.round(c.hp + d.hp); d.stamMax = Math.round(c.stam + d.stam); d.run = c.speed * (1 + d.speed);
  return d;
}
export const reduction = (armor: number) => armor / (armor + 95);
