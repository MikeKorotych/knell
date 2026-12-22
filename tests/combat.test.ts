/** How blows feel: the leap of a heavy attack, the hook, steadiness under fire, a dash in the middle of a swing, criticals from a jump. */
import { expect, test } from 'vitest';
import { A, BTN, CLASSES, ClassId, CRIT, M, MOVE, RULES } from '../shared/defs';
import { K, MonsterKind } from '../shared/dungeon';
import { fwdX, fwdZ, hyp, wrapAngle, yawTo } from '../shared/math';
import { Rng } from '../shared/math';
import { newProfile, outfit } from '../shared/meta';
import { newId } from '../sim/loot';
import { Match, Mob, Player } from '../sim/match';

const start = (cls: ClassId, seed = 7) => {
  const m = new Match(seed, null); m.mobs.clear(); m.time = 30; let seq = 0;
  const join = (c: ClassId, key: string, team: number) => m.join({ key, name: key, cls: c, level: 1, ...outfit(newProfile(key, new Rng(3), []).heroes[c], c, newId), skills: {}, team });
  const p = join(cls, 'a', 0);
  /** plays `t` seconds with these buttons; `yaw` stays where it is */
  const go = (t: number, b = 0, o: { mx?: number; mz?: number } = {}, each?: () => void) => { for (let i = 0; i < Math.round(t * RULES.tick); i++) { m.input(p, [0, 1].map(() => ({ seq: ++seq, b, yaw: p.s.yaw, pitch: 0, mx: o.mx ?? 0, mz: o.mz ?? 0, rt: m.time }))); m.step(); each?.(); } };
  /** a flat stretch of `len` metres with nothing on it */
  const lane = (len: number) => {
    for (let x = 4; x < 124; x++) for (let z = 4; z < 124; z++) for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const X = x + 0.5, Z = z + 0.5, f = m.w.floorAt(X, Z); let ok = f < 40; for (let d = -1.5; ok && d <= len; d += 0.5) for (const q of [-1.4, 0, 1.4]) { const a = X + fwdX(yaw) * d - fwdZ(yaw) * q, b = Z + fwdZ(yaw) * d + fwdX(yaw) * q; if (!m.w.navOpen(a, b) || m.w.kindAt(a, b) !== K.FLOOR || Math.abs(m.w.floorAt(a, b) - f) > 0.01) { ok = false; break; } }
      if (!ok || m.w.ray(X, f + 0.9, Z, fwdX(yaw), 0, fwdZ(yaw), len)) continue; put(p, X, Z, yaw); return;
    } throw new Error('no lane');
  };
  const put = (u: Player, x: number, z: number, yaw = 0) => { Object.assign(u.s, { x, z, y: m.w.floorAt(x, z), yaw, vx: 0, vz: 0, vy: 0, kx: 0, kz: 0, ground: 1 }); u.s.fall = u.s.y; u.sync(); u.hist.length = 0; u.remember(m.time); };
  const ahead = (d: number) => ({ x: p.s.x + fwdX(p.s.yaw) * d, z: p.s.z + fwdZ(p.s.yaw) * d });
  const foe = (kind: MonsterKind, d: number): Mob => { const q = ahead(d); return m.spawn(kind, q.x, m.w.floorAt(q.x, q.z), q.z, p.s.yaw + Math.PI); };
  const rival = (c: ClassId, d: number) => { const u = join(c, 'b' + c, 1), q = ahead(d); put(u, q.x, q.z, p.s.yaw + Math.PI); return u; };
  return { m, p, go, lane, put, ahead, foe, rival };
};
const blow = (p: Player, o: object = {}) => ({ x: p.x, y: p.y + 1, z: p.z, dx: -fwdX(p.s.yaw + 0.01), dz: -fwdZ(p.s.yaw + 0.01), push: 3, stagger: 0.45, type: 'cut', melee: true, ...o });

test('a heavy blow carries a warrior forward, the farther the fuller the charge; others stay where they are', () => {
  const leap = (cls: ClassId, hold: number) => { const g = start(cls); g.lane(8); const { x, z } = g.p.s; g.go(0.24, BTN.LMB); g.go(hold, BTN.LMB); g.go(0.8); return hyp(g.p.s.x - x, g.p.s.z - z); };
  for (const cls of ['warden', 'reaver'] as const) { const near = leap(cls, 0.2), full = leap(cls, 1), top = CLASSES[cls].leap![1]; expect(full).toBeGreaterThan(top - 0.4); expect(full).toBeLessThan(top + 0.6); expect(near).toBeLessThan(full - 1); }
  expect(leap('hexer', 1.2)).toBeLessThan(0.5);
});
test('the leap reaches a distant shooter, stops in front of them and the blow lands', () => {
  for (const cls of ['warden', 'reaver'] as const) for (const d of [3.2, 5.2]) { const g = start(cls); g.lane(9); const u = g.rival('hunter', d), hp = u.s.hp; g.go(1.1, BTN.LMB); g.go(0.6); expect(u.s.hp).toBeLessThan(hp - 20); const along = (u.hist[0].x - g.p.s.x) * fwdX(g.p.s.yaw) + (u.hist[0].z - g.p.s.z) * fwdZ(g.p.s.yaw); expect(along).toBeGreaterThan(0.6); }
});
test('the leap does not carry its owner into a hole', () => {
  let tried = 0; for (const seed of [7, 11, 17, 23]) { const g = start('reaver', seed); for (let x = 5; x < 123 && tried < 12; x++) for (let z = 5; z < 123 && tried < 12; z++) for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const X = x + 0.5, Z = z + 0.5; if (g.m.w.kindAt(X, Z) !== K.FLOOR || !g.m.w.navOpen(X, Z) || !g.m.w.navOpen(X + dx, Z + dz) || g.m.w.kindAt(X + dx * 2, Z + dz * 2) !== K.PIT || g.m.w.kindAt(X + dx * 3, Z + dz * 3) !== K.PIT) continue;
    tried++; g.p.s.act = A.NONE; g.p.s.stam = 100; g.put(g.p, X, Z, yawTo(dx, dz)); g.go(1, BTN.LMB); g.go(0.7); expect(g.p.alive).toBe(true); expect(g.p.s.y).toBeGreaterThan(-1); break; } }
  expect(tried).toBeGreaterThan(3);
});
test('the hook sets its prey down right in front of the puller, whatever the distance', () => {
  for (const kind of ['skeleton', 'ghoul', 'knight'] as const) for (const d of [3, 7, 12]) {
    const g = start('reaver'); g.lane(13); const v = g.foe(kind, d); let least = 99; g.go(0.1, BTN.Q); g.go(1.25, 0, {}, () => { if (v.act === M.STAGGER) least = Math.min(least, (v.x - g.p.x) * fwdX(g.p.yaw) + (v.z - g.p.z) * fwdZ(g.p.yaw)); });
    const m = hyp(v.x - g.p.x, v.z - g.p.z); expect(m, `${kind} ${d}`).toBeLessThan(2.4); expect(least, `${kind} ${d} flew past`).toBeGreaterThan(0.7); expect(Math.abs(wrapAngle(yawTo(v.x - g.p.x, v.z - g.p.z) - g.p.yaw))).toBeLessThan(0.5);
  }
  const g = start('reaver'); g.lane(13); const u = g.rival('hunter', 11); g.go(0.1, BTN.Q); let held = 0; g.go(1.1, 0, {}, () => { if (!u.tow && u.s.stun > 0 && hyp(u.x - g.p.x, u.z - g.p.z) < 1.8) held++; }); expect(held).toBeGreaterThan(5); expect(u.s.act === A.STUN || u.s.act === A.NONE).toBe(true); expect(u.tow).toBeNull();
  const b = start('reaver'); b.lane(13); const boss = b.foe('ringer', 9), x = boss.x; b.go(0.1, BTN.Q); b.go(0.4); expect(boss.tow).toBeNull(); expect(Math.abs(boss.x - x)).toBeLessThan(2);
});
test('blows do not break the attack of a warrior, a real stun does; others lose it only to heavy blows', () => {
  for (const cls of ['warden', 'reaver'] as const) { const g = start(cls); g.lane(8); g.go(0.6, BTN.LMB); expect(g.p.s.act).toBe(A.CHARGE); g.m.hit(null, g.p, 10, blow(g.p, { heavy: true })); g.go(0.1, BTN.LMB); expect(g.p.s.act).toBe(A.CHARGE); g.m.hit(null, g.p, 10, blow(g.p, { stagger: 0.85, stun: true })); g.go(0.1, BTN.LMB); expect(g.p.s.act).toBe(A.STUN); }
  const h = start('hexer'); h.lane(8); h.go(0.6, BTN.LMB); expect(h.p.s.act).toBe(A.CHARGE); h.m.hit(null, h.p, 5, blow(h.p, { stagger: 0.25 })); h.go(0.1, BTN.LMB); expect(h.p.s.act).toBe(A.CHARGE); h.m.hit(null, h.p, 5, blow(h.p, { heavy: true })); h.go(0.1, BTN.LMB); expect(h.p.s.act).toBe(A.STUN);
  const idle = start('warden'); idle.lane(8); idle.m.hit(null, idle.p, 5, blow(idle.p)); idle.go(0.07); expect(idle.p.s.act).toBe(A.STUN);
});
test('a dash keeps the charge and the swing, and costs half as much again', () => {
  for (const cls of ['warden', 'reaver', 'shade', 'hexer', 'hunter'] as const) {
    const g = start(cls); g.lane(8); g.go(0.5, BTN.LMB); expect(g.p.s.act).toBe(A.CHARGE); const { x, z, stam, chg } = g.p.s; g.go(0.04, BTN.LMB | BTN.DASH); expect(Math.abs(stam - g.p.s.stam - MOVE.dashStam * MOVE.dashSwing)).toBeLessThan(1.1); expect(g.p.s.inv).toBeGreaterThan(0.1); g.go(0.3, BTN.LMB); expect(g.p.s.act, cls).toBe(A.CHARGE); expect(g.p.s.chg).toBeGreaterThan(chg); expect(hyp(g.p.s.x - x, g.p.s.z - z)).toBeGreaterThan(2);
  }
  const w = start('warden'); w.lane(8); w.go(0.04, BTN.DASH); expect(w.p.s.act).toBe(A.DASH); expect(100 - w.p.s.stam).toBeCloseTo(MOVE.dashStam, 0);
  const t = start('warden'); t.lane(8); t.go(0.5, BTN.LMB); t.p.s.stam = 15; const x = t.p.s.x, z = t.p.s.z; t.go(0.2, BTN.LMB | BTN.DASH); expect(t.p.s.act).toBe(A.CHARGE); expect(hyp(t.p.s.x - x, t.p.s.z - z)).toBeLessThan(0.3);
});
test('a hiccup of the network does not let a drawn blow go', () => {
  for (const cls of ['warden', 'hunter'] as const) { const g = start(cls); g.lane(8); g.go(0.5, BTN.LMB); expect(g.p.s.act).toBe(A.CHARGE); const shots = g.m.shots.length; for (let i = 0; i < 18; i++) g.m.step(); expect(g.p.s.act).toBe(A.CHARGE); expect(g.m.shots.length).toBe(shots); g.go(0.2, BTN.LMB); expect(g.p.s.act).toBe(A.CHARGE); g.go(0.1); expect(g.p.s.act).toBe(A.HEAVY); }
  const idle = start('warden'); idle.lane(8); idle.go(0.1, BTN.RMB); for (let i = 0; i < 18; i++) idle.m.step(); expect(idle.p.s.act).toBe(A.NONE);
});
test('a blow from a jump is critical far more often than one from the ground', () => {
  const g = start('warden'), roll = (air: boolean, shot = false) => { let n = 0; for (let i = 0; i < 8000; i++) if ((g.m as unknown as { crit(a: boolean, s?: boolean): boolean }).crit(air, shot)) n++; return n / 8000; };
  expect(roll(false)).toBeCloseTo(CRIT.base, 1); expect(roll(true)).toBeGreaterThan(CRIT.air - 0.03); expect(roll(true)).toBeLessThan(CRIT.air + 0.03); expect(roll(true, true)).toBeLessThan(CRIT.air);
  const strike = (jump: boolean) => { const q = start('warden'); q.lane(8); const v = q.foe('knight', 1.7), hp = v.hp; const asked: number[] = []; q.m.rng.chance = (k: number) => { asked.push(k); return k === CRIT.air; }; q.go(0.07, jump ? BTN.JUMP : 0); q.go(0.07, BTN.LMB); q.go(0.35); return { lost: hp - v.hp, asked }; };
  const low = strike(false), high = strike(true); expect(low.asked).toContain(CRIT.base); expect(high.asked).toContain(CRIT.air); expect(high.lost).toBeGreaterThan(low.lost * 1.4);
  // the slow blow of a two-hander lands after its owner has: it was begun in the air and that is what counts
  for (const wait of [0.1, 0.35]) { const q = start('reaver'); q.lane(8); q.foe('knight', 1.7); const rolls: boolean[] = []; (q.m as unknown as { crit(a: boolean): boolean }).crit = (a) => { rolls.push(a); return false; }; q.go(0.07, BTN.JUMP); q.go(wait); q.go(0.07, BTN.LMB); q.go(0.6); expect(q.p.s.ground).toBe(1); q.go(0.2); q.go(0.07, BTN.LMB); q.go(0.6); expect(rolls[0]).toBe(true); expect(rolls.at(-1)).toBe(false); expect(rolls.length).toBeGreaterThan(1); }
  // and so is a drawn blow let go just before the landing, whether its owner leaps with it or not
  for (const cls of ['warden', 'reaver', 'shade'] as const) for (const jump of [true, false]) { const q = start(cls); q.lane(8); q.foe('knight', 1.7); const rolls: boolean[] = []; (q.m as unknown as { crit(a: boolean): boolean }).crit = (a) => { rolls.push(a); return false; }; q.go(0.8, BTN.LMB); q.go(0.07, BTN.LMB | (jump ? BTN.JUMP : 0)); q.go(0.47, BTN.LMB); expect(q.p.s.ground).toBe(jump ? 0 : 1); q.go(0.9); expect(rolls[0], cls).toBe(jump); }
});
