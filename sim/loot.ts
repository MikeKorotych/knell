import { AFFIXES, CLASSES, ClassId, ITEMS, Item, ItemType, SETS, StatKey, STATS, UNIQUES, WeaponKind } from '../shared/defs';
import type { MonsterKind } from '../shared/dungeon';
import type { Rng } from '../shared/math';

let uid = 0;
/** ids must stay unique across server restarts, they are the primary key of the stash */
export const newId = () => `${Date.now().toString(36)}${(uid = (uid + 1) % 46656).toString(36).padStart(3, '0')}${Math.floor(Math.random() * 1679616).toString(36)}`;

const GEAR: [string, number][] = [['weapon', 30], ['helm_l', 5], ['helm_m', 5], ['helm_h', 5], ['chest_l', 5], ['chest_m', 5], ['chest_h', 5], ['boots_l', 5], ['boots_m', 5], ['boots_h', 5], ['ring', 9], ['amulet', 7]];
/** every weapon comes plain, quick or heavy */
export const armOf = (rng: Rng, k: WeaponKind) => rng.weighted([[k, 4], [k + '_f', 3], [k + '_h', 3]] as [string, number][]);
export function rollRarity(rng: Rng, tier: number, luck: number): number {
  // tier 0 trash, 1 wood, 2 iron, 3 gold or elite, 4 boss
  const w = [[70, 24, 5.4, 0.55, 0.05], [48, 36, 13, 2.7, 0.3], [22, 40, 28, 8.5, 1.5], [0, 24, 46, 25, 5], [0, 0, 32, 48, 20]][Math.min(4, tier)];
  return rng.weighted(w.map((v, r) => [r, v * (1 + luck * r * 0.6)] as [number, number]));
}
export function makeGear(rng: Rng, base: string, r: number): Item {
  const type = ITEMS[base].type as ItemType, a: [StatKey, number][] = [];
  const pool = rng.shuffle((Object.keys(AFFIXES) as StatKey[]).filter((k) => AFFIXES[k][2].includes(type)));
  for (const k of pool.slice(0, r)) { const [lo, hi] = AFFIXES[k]; const v = rng.range(lo, hi) * (1 + r * 0.16); a.push([k, STATS[k].pct ? Math.round(v * 1000) / 1000 : Math.round(v)]); }
  const it: Item = { id: newId(), b: base, r, a };
  if (r === 4) { const u = UNIQUES.filter((q) => q.base === (ITEMS[base].weapon ?? type)); if (u.length) it.u = rng.pick(u).id; }
  if (r >= 3 && !it.u && (type === 'helm' || type === 'chest' || type === 'boots') && rng.chance(0.4)) it.s = rng.pick(Object.keys(SETS));
  return it;
}
export function rollGear(rng: Rng, tier: number, luck: number, cls?: ClassId): Item {
  let base = rng.weighted(GEAR);
  if (base === 'weapon') base = armOf(rng, cls && rng.chance(0.55) ? CLASSES[cls].weapon : rng.pick<WeaponKind>(['sword', 'axe', 'dagger', 'staff', 'bow']));
  return makeGear(rng, base, rollRarity(rng, tier, luck));
}
export const simple = (b: string, n = 1): Item => ({ id: newId(), b, r: b === 'crown' || b === 'relic' || b === 'clapper' || b === 'coal' ? 3 : b.startsWith('gem') || b === 'shard' || b === 'goldskull' || b === 'scroll' ? 2 : b === 'goblet' || b === 'tome' || b === 'hourglass' || b === 'mask' ? 1 : 0, a: [], ...(n > 1 ? { n } : {}) });
const TREASURE: [string, number][][] = [
  [['candlestick', 5], ['goblet', 3], ['shard', 2]],
  [['candlestick', 4], ['goblet', 5], ['tome', 3], ['hourglass', 2.5], ['gem_green', 1.5], ['mask', 1], ['shard', 3]],
  [['goblet', 3], ['tome', 3], ['hourglass', 3], ['mask', 3], ['goldskull', 0.8], ['gem_green', 3.5], ['gem_blue', 2.5], ['gem_red', 1], ['shard', 4]],
  [['mask', 3], ['gem_green', 3], ['goldskull', 3], ['gem_blue', 4], ['gem_red', 3], ['relic', 2.2], ['crown', 0.8], ['shard', 3]],
  [['gem_red', 4], ['goldskull', 4], ['relic', 4], ['crown', 2.4], ['shard', 5]],
];
export const rollTreasure = (rng: Rng, tier: number): Item => { const b = rng.weighted(TREASURE[Math.min(4, tier)]); return simple(b, b === 'shard' && tier >= 2 ? rng.int(1, tier) : 1); };
export const rollUse = (rng: Rng): Item => simple(rng.weighted([['p_hp', 6], ['p_sta', 2], ['p_ward', 2.5], ['bomb', 2.6], ['oil', 2], ['p_rage', 1.8], ['eye', 1.6], ['scroll', 0.3]]));
/** what only one creature in the crypt can leave behind */
export const TROPHY: Partial<Record<MonsterKind, string>> = { ringer: 'clapper', abbess: 'coal', king: 'crown' };
export const chestLoot = (rng: Rng, kind: 'wood' | 'iron' | 'gold', luck: number, cls?: ClassId): Item[] => {
  const t = kind === 'wood' ? 1 : kind === 'iron' ? 2 : 3, o: Item[] = [];
  for (let i = 0; i < (kind === 'gold' ? 3 : kind === 'iron' ? 2 : 1); i++) o.push(rollGear(rng, t, luck, cls));
  for (let i = 0; i < (kind === 'gold' ? 2 : 1); i++) o.push(rollTreasure(rng, t));
  if (rng.chance(0.6)) o.push(rollUse(rng)); if (kind === 'gold' && rng.chance(0.22)) o.push(simple('scroll'));
  return o;
};
