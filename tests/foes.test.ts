/** What every monster promises the player: a shield can be flanked, a knell can be hidden from, a statue wakes, a shepherd's herd falls with him. */
import { expect, test } from 'vitest';
import { A, BTN, ClassId, M, MATK, MONSTERS, MONSTER_KINDS, RULES } from '../shared/defs';
import { BOSSES, CENTER, MonsterKind } from '../shared/dungeon';
import { Rng, fwdX, fwdZ, hyp, yawTo } from '../shared/math';
import { newProfile, outfit } from '../shared/meta';
import { newId } from '../sim/loot';
import { Match, Mob, Player } from '../sim/match';

const seedOf = (boss: string) => { for (let s = 1; ; s++) { const m = new Match(s); if (m.w.d.boss === boss) return s; } };
const arena = (boss: MonsterKind | '' = '', cls: ClassId = 'warden') => {
  const m = new Match(seedOf(BOSSES.includes(boss as never) ? boss : 'king')), p = m.join({ key: 'a', name: 'Проба', cls, level: 1, ...outfit(newProfile('Проба', new Rng(3), []).heroes[cls], cls, newId), skills: {}, team: 0 }); if (!BOSSES.includes(boss as never)) m.mobs.clear(); m.time = 20;
  const put = (x: number, z: number) => { p.s.x = CENTER + x; p.s.z = CENTER + z; p.s.y = m.w.floorAt(p.s.x, p.s.z); p.s.vx = p.s.vz = p.s.kx = p.s.kz = 0; p.sync(); }; put(0, 6); let seq = 0;
  const run = (t: number, f?: () => unknown, b = 0) => { for (let i = 0; i < t * RULES.tick; i++) { m.input(p, [{ seq: ++seq, b, yaw: p.s.yaw, pitch: 0, mx: 0, mz: 0, rt: m.time }, { seq: ++seq, b, yaw: p.s.yaw, pitch: 0, mx: 0, mz: 0, rt: m.time }]); m.step(); if (f?.()) return true; } return false; };
  return { m, p, put, run };
};
const blow = (m: Match, p: Player, v: Mob, n: number, o: { heavy?: boolean; from?: number } = {}) => { const a = o.from ?? yawTo(v.x - p.x, v.z - p.z); return m.hit(p, v, n, { x: v.x, y: v.y + 1, z: v.z, dx: fwdX(a), dz: fwdZ(a), push: 0, stagger: 0.1, type: 'cut', melee: true, heavy: o.heavy }); };

test('every monster has an attack table that adds up and survives a minute of fighting', () => {
  for (const kind of MONSTER_KINDS) {
    for (const a of MATK[kind]) { expect(a.wind, kind).toBeGreaterThanOrEqual(0.3); expect(a.dur, kind).toBeGreaterThan(a.wind + a.act * 0.9); }
    const { m, p, run } = arena(kind), v: Mob = [...m.mobs.values()].find((o) => o.kind === kind) ?? m.spawn(kind, CENTER, 0, CENTER + 1, 0); p.d.hp = 1e6; const seen = new Set<number>();
    for (const part of [1, 0.6, 0.3]) { v.hp = v.hpMax * part; run(kind === 'mimic' ? 8 : 20, () => { p.s.hp = p.d.hpMax; p.s.inv = 0; v.target = p.id; v.awake = true; v.perch = false; seen.add(v.act); if (!m.mobs.has(v.id)) return true; expect([v.x, v.y, v.z, v.yaw].every(Number.isFinite), kind).toBe(true); return false; }); }
    if (MATK[kind].length) expect([...seen].some((a) => a === M.ATK1 || a === M.ATK2), `${kind} never attacked: ${[...seen]}`).toBe(true);
  }
}, 60000);

test('a shield stops a blow from the front, not from behind, and a heavy one breaks it', () => {
  const { m, p } = arena(), v = m.spawn('shield', CENTER, 0, CENTER, 0); const face = () => { v.yaw = yawTo(p.x - v.x, p.z - v.z); v.act = M.IDLE; v.stag = 0; }; const lose = (f: () => void) => { const h = v.hp; f(); return h - v.hp; };
  face(); const front = lose(() => blow(m, p, v, 20)); face(); const back = lose(() => blow(m, p, v, 20, { from: v.yaw })); expect(front).toBeLessThan(4); expect(back).toBeGreaterThan(15);
  v.hp = v.hpMax; v.poise = MONSTERS.shield.poise; face(); blow(m, p, v, 24, { heavy: true }); expect(v.act).toBe(M.STAGGER); const open = lose(() => blow(m, p, v, 20)); expect(open).toBeGreaterThan(15);
});

test('a bloated corpse leaves poison that hurts friend and foe alike', () => {
  const { m, p, put, run } = arena(), v = m.spawn('bloat', CENTER, 0, CENTER, 0), o = m.spawn('skeleton', CENTER + 1, 0, CENTER, 0); put(0, 1.5); const hp = p.s.hp; m.killMob(v, p); run(3); expect(p.s.hp).toBeLessThan(hp - 6); expect(o.hp).toBeLessThan(o.hpMax);
});

test('a gargoyle is stone until somebody comes close', () => {
  const { m, p, put, run } = arena(), v = m.spawn('gargoyle', CENTER, 0, CENTER - 4, 0); v.perch = true; put(0, 9); run(1.5); expect(v.perch).toBe(true); expect(v.act).toBe(M.RITE); put(0, 3); run(2.5, () => v.act === M.ATK2); expect(v.perch).toBe(false); run(2); expect(hyp(v.x - p.x, v.z - p.z)).toBeLessThan(5);
});

test('the shepherd raises the fallen, and they fall again with him', () => {
  const { m, p, run } = arena(), v = m.spawn('shepherd', CENTER, 0, CENTER - 4, Math.PI), s = m.spawn('ghoul', CENTER + 2, 0, CENTER - 4, 0); p.d.hp = 1e5; p.s.hp = 1e5; m.killMob(s, p); expect(m.graves).toHaveLength(1);
  expect(run(12, () => [...m.mobs.values()].some((o) => o.lord === v.id))).toBe(true); const herd = [...m.mobs.values()].filter((o) => o.lord === v.id); expect(herd.some((o) => o.kind === 'ghoul')).toBe(true); m.killMob(v, p); run(1.5); expect(herd.every((o) => o.dead)).toBe(true);
});

test('marks of the elite: the restless rise again, the warded has to be broken, the bloody heals', () => {
  const { m, p, run } = arena(); const g = m.spawn('knight', CENTER, 0, CENTER, 0, 4); m.killMob(g, p); run(1); expect([...m.mobs.values()].filter((o) => o.kind === 'skeleton' && !o.dead)).toHaveLength(2);
  const w = m.spawn('skeleton', CENTER, 0, CENTER, 0, 5); m.time = 40; run(0.2); expect(w.ward).toBeGreaterThan(10); const h = w.hp; blow(m, p, w, 5); expect(w.hp).toBe(h); blow(m, p, w, 40, { heavy: true }); expect(w.ward).toBe(0);
});

test('stone saves from the death-knell', () => {
  const { m, p, put } = arena('ringer'), v = [...m.mobs.values()].find((o) => o.kind === 'ringer')!; v.x = CENTER; v.z = CENTER; put(0, 8); let hp = p.s.hp; m.knell(v, 60); expect(p.s.hp).toBeLessThan(hp - 20);
  const c = m.w.d.props.find((q) => q.kind === 'pillarS' && hyp(q.x - CENTER, q.z - CENTER) < 8)!, k = 1 + 1.1 / hyp(c.x - CENTER, c.z - CENTER); put((c.x - CENTER) * k, (c.z - CENTER) * k); p.s.hp = hp = p.d.hpMax; m.knell(v, 60); expect(p.s.hp).toBe(hp);
});

test('the abbess is nearly out of reach while her censers burn', () => {
  const { m, p } = arena('abbess'), v = [...m.mobs.values()].find((o) => o.kind === 'abbess')!; expect(m.censers(v)).toBe(4); let h = v.hp; blow(m, p, v, 40); const veiled = h - v.hp; for (const o of [...m.mobs.values()]) if (o.kind === 'censer') m.killMob(o, p); h = v.hp; blow(m, p, v, 40); expect(h - v.hp).toBeGreaterThan(veiled * 3);
});

test('the king floods the floor, a balcony stays dry', () => {
  const { m, p, put, run } = arena('king'), v = [...m.mobs.values()].find((o) => o.kind === 'king')!; const all = () => { for (let i = 0; i < 8; i++) m.zone({ kind: 'sector', x: CENTER, y: 0, z: CENTER, yaw: (i + 0.5) * (Math.PI / 4), r: 17.6, hx: Math.PI / 8, delay: 0.1, life: 1.5, dmg: 10, src: v.id, team: -1 }); }; for (const o of [...m.mobs.values()]) if (o !== v) m.mobs.delete(o.id); v.hold = 99; v.act = M.RITE;
  put(1.4, 7); let hp = p.s.hp; all(); run(1.4); expect(p.s.hp).toBeLessThan(hp - 10); run(2); const a = Math.PI / 4; put(Math.cos(a) * 15, Math.sin(a) * 15); expect(p.s.y).toBeGreaterThan(2); hp = p.s.hp; all(); run(1.4); expect(p.s.hp).toBeGreaterThanOrEqual(hp);
});

test('the butcher comes for a living adventurer and finds the way', () => {
  const { m, p, run } = arena(); m.mobs.clear(); m.time = RULES.huntAt - 1; p.d.hp = 1e6; p.s.hp = 1e6; run(4); const b = [...m.mobs.values()].find((o) => o.kind === 'butcher'); expect(b, 'he is here').toBeTruthy(); expect(b!.hunt).toBe(p.id); const d = hyp(b!.x - p.x, b!.z - p.z); run(9); expect(hyp(b!.x - p.x, b!.z - p.z)).toBeLessThan(d - 8);
});

test('the whirl spins by itself, stops on the second press and gives a part of the wait back', () => {
  const start = () => { const o = arena('', 'reaver'); o.m.mobs.clear(); o.run(0.1, undefined, BTN.R); return o; };
  const a = start(); expect(a.p.s.act).toBe(A.R); a.run(2); expect(a.p.s.act, 'still spinning with no key held').toBe(A.R); a.run(4); expect(a.p.s.act).toBe(A.NONE); const full = a.p.s.cd2;
  const b = start(); b.run(1); b.run(0.1, undefined, BTN.R); b.run(0.6); expect(b.p.s.act).toBe(A.NONE); expect(b.p.s.cd2).toBeLessThan(full + 5.2 - 6);
});
