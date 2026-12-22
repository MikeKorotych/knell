import { describe, expect, it } from 'vitest';
import { generateDungeon, CENTER, K } from '../shared/dungeon';
import { World } from '../shared/world';
import { makeLevel } from '../shared/level';

describe('dungeon', () => {
  it('is deterministic', () => {
    const a = generateDungeon(42), b = generateDungeon(42);
    expect(Buffer.from(a.kind)).toEqual(Buffer.from(b.kind));
    expect(a.props).toEqual(b.props);
  });
  it('every spawn, chest room and portal is reachable from the arena on many seeds', () => {
    let high = 0;
    for (let s = 1; s <= 60; s++) {
      const { d, w } = makeLevel(s * 97);
      for (const p of d.playerSpawns) expect(w.path(p.x, p.z, CENTER, CENTER + 3, 20000), `spawn seed ${s * 97}`).not.toBeNull();
      for (const p of d.portals) expect(w.path(p.x, p.z, CENTER, CENTER + 3, 20000), `portal seed ${s * 97}`).not.toBeNull();
      expect(d.spawns.length, `monsters seed ${s * 97}`).toBeGreaterThan(35);
      expect(d.chests.length, `chests seed ${s * 97}`).toBeGreaterThan(14);
      expect(d.spawns.filter((m) => m.kind === d.boss)).toHaveLength(1); high += new Set([...d.floor].filter((_, i) => d.kind[i] === K.FLOOR)).size;
    }
    expect(high / 60, 'different heights in one dungeon').toBeGreaterThan(12);
  }, 30000);
});

describe('world', () => {
  const d = generateDungeon(7), w = new World(d);
  it('never lets a body into a solid cell', () => {
    for (const s of d.playerSpawns) {
      const b = { x: s.x, y: w.floorAt(s.x, s.z), z: s.z };
      let a = 1;
      for (let i = 0; i < 3000; i++) {
        if (i % 40 === 0) a += 2.4;
        w.move(b, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.36, 1.8);
        const g = w.ground(b.x, b.z, b.y, 0.36);
        if (g > -50) b.y = Math.max(g, b.y - 0.4);
        if (w.kindAt(b.x, b.z) === K.PIT) break;
        expect(w.kindAt(b.x, b.z)).not.toBe(K.SOLID);
      }
    }
  });
  it('rays stop on walls and floors', () => {
    const s = d.playerSpawns[0], y = w.floorAt(s.x, s.z) + 1.6;
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * 6.283;
      const h = w.ray(s.x, y, s.z, Math.cos(a), 0, Math.sin(a), 200);
      expect(h).not.toBeNull();
      expect(w.kindAt(s.x + Math.cos(a) * (h!.t - 0.02), s.z + Math.sin(a) * (h!.t - 0.02))).not.toBe(K.SOLID);
    }
    const down = w.ray(s.x, y, s.z, 0.6, -0.8, 0, 50)!;
    expect(y - 0.8 * down.t).toBeGreaterThanOrEqual(w.floorAt(s.x + 0.6 * down.t, s.z) - 0.1);
  });
});
