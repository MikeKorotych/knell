import type { OmenId } from './defs';
import { CENTER, Dungeon, TRAITED, generateDungeon } from './dungeon';
import { Rng } from './math';
import { World } from './world';

/** what a sign changes in the building itself; both sides run it, so it draws from its own dice */
function bend(d: Dungeon, omen: OmenId) {
  const rng = new Rng((d.seed ^ 0x3c6ef372) >>> 0);
  if (omen === 'blood') for (const s of d.spawns) if (!s.trait && TRAITED.has(s.kind) && rng.chance(0.15)) s.trait = rng.int(1, 6);
  if (omen === 'gold') for (const c of d.chests) if (c.kind !== 'gold' && !c.mimic && rng.chance(0.16)) c.mimic = true;
  if (omen === 'dark') for (const l of d.lights) { if (l.kind === 'torch' || l.kind === 'brazier' || l.kind === 'candle') { l.power *= 0.2; l.radius *= 0.75; l.flame *= 0.55; } else if (l.kind !== 'lava') l.power *= 0.6; }
}
/** The one way both sides build a level: generate, retry until it is fully playable, drop loot nobody could walk to. */
export function makeLevel(seed: number, omen: OmenId | null = null): { d: Dungeon; w: World } {
  for (let n = 0; n < 40; n++) {
    const d = generateDungeon((seed + n * 104729) >>> 0);
    const t = new World(d);
    const reach = (x: number, z: number, slack: number) => {
      const p = t.path(x, z, CENTER, CENTER + 3, 20000);
      if (!p) return false;
      const s = t.nearestNav(x, z);
      return Math.hypot((s % 128) + 0.5 - x, ((s / 128) | 0) + 0.5 - z) <= slack;
    };
    if (!d.playerSpawns.every((p) => reach(p.x, p.z, 1)) || !d.portals.every((p) => reach(p.x, p.z, 1))) continue;
    d.chests = d.chests.filter((c) => reach(c.x, c.z, 1.9)).map((c, id) => ({ ...c, id }));
    d.spawns = d.spawns.filter((s) => reach(s.x, s.z, 1.5));
    d.seed = seed; if (omen) bend(d, omen);
    return { d, w: new World(d) };
  }
  throw new Error('no playable level for seed ' + seed);
}
