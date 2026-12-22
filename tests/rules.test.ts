/** The rules that must never drift: the player step, the wire format, the profile between matches and a whole match. */
import { expect, test } from 'vitest';
import { A, BTN, CLASS_IDS, CLASSES, ClassId, GRADES, ITEMS, SLOTS } from '../shared/defs';
import { derive, itemValue, MAX_LEVEL, xpFor } from '../shared/derive';
import { makeLevel } from '../shared/level';
import { Rng } from '../shared/math';
import { act, freeSlot, MetaKit, newProfile, outfit, points, Profile, settle, stow } from '../shared/meta';
import { DT, Hooks, Input, newPState, PFIELDS, stepPlayer } from '../shared/player';
import { spent, skillsValid, TREES } from '../shared/skills';
import { makeBot } from '../sim/bots';
import { makeGear, newId, simple } from '../sim/loot';
import { Match, Result } from '../sim/match';
import { decodeInputs, decodeSnap, encodeInputs, encodeSnap } from '../sim/wire';

const { d, w } = makeLevel(7);
const quiet = new Proxy({}, { get: () => () => false }) as Hooks;
const at = d.playerSpawns[0], input = (o: Partial<Input> = {}): Input => ({ seq: 1, b: 0, yaw: at.yaw, pitch: 0, mx: 0, mz: 0, rt: 0, ...o });
const fresh = (cls: ClassId) => { const D = derive(cls, 1, {}, {}); return { D, p: newPState(at.x, w.floorAt(at.x, at.z), at.z, at.yaw, D) }; };
const kit = (seed = 5): MetaKit => { const rng = new Rng(seed); return { rng, gear: (b, r) => makeGear(rng, b, r), shop: () => [{ it: makeGear(rng, 'helm_l', 1), price: 30 }] }; };
const hero = (cls: ClassId = 'warden'): Profile => { const p = newProfile('Проба', new Rng(3), kit().shop()); p.cls = cls; return p; };

test('the same inputs always lead to the same body, for every class', () => {
  for (const cls of CLASS_IDS) {
    const rng = new Rng(11), list = Array.from({ length: 900 }, (_, i) => input({ seq: i, yaw: at.yaw + Math.sin(i / 40) * 3, mx: rng.int(-1, 1), mz: rng.int(-1, 1), b: rng.chance(0.4) ? rng.int(0, 2047) : 0 }));
    const run = () => { const { D, p } = fresh(cls); for (const i of list) { stepPlayer(p, i, D, w, quiet); for (const k of PFIELDS) if (!Number.isFinite(p[k])) throw new Error(`${cls}: ${k} is ${p[k]}`); expect(w.kindAt(p.x, p.z)).not.toBe(0); } return PFIELDS.map((k) => p[k]); };
    expect(run()).toEqual(run());
  }
});

test('the grade of a bot moves its hands and its level, and the usual one changes nothing', () => {
  const many = (g?: keyof typeof GRADES) => { const rng = new Rng(9); return Array.from({ length: 200 }, () => makeBot(rng, new Set(), 1, 10, undefined, g && GRADES[g])); }, avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  const plain = (l: ReturnType<typeof many>) => JSON.stringify(l, (k, v) => (k === 'id' ? 0 : v)); expect(plain(many('normal'))).toBe(plain(many())); const [e, n, h] = (['easy', 'normal', 'hard'] as const).map((g) => many(g)); for (const f of [(b: (typeof e)[0]) => b.bot!, (b: (typeof e)[0]) => b.level]) { expect(avg(e.map(f))).toBeLessThan(avg(n.map(f))); expect(avg(n.map(f))).toBeLessThan(avg(h.map(f))); }
  for (const b of [...e, ...h, makeBot(new Rng(1), new Set(), 1, 1, undefined, GRADES.easy)]) { expect(b.bot).toBeGreaterThan(0); expect(b.bot).toBeLessThan(1); expect(b.level).toBeGreaterThanOrEqual(1); }
});

test('walking keeps to the class speed and a swing takes the time its table promises', () => {
  for (const cls of CLASS_IDS) {
    const { D, p } = fresh(cls); let top = 0; for (let i = 0; i < 90; i++) { stepPlayer(p, input({ seq: i, mz: -1 }), D, w, quiet); top = Math.max(top, Math.hypot(p.vx, p.vz)); } expect(top).toBeLessThanOrEqual(CLASSES[cls].speed * 1.02); expect(top).toBeGreaterThan(CLASSES[cls].speed * 0.8);
    if (CLASSES[cls].ranged) continue; const f = fresh(cls); stepPlayer(f.p, input({ b: BTN.LMB }), f.D, w, quiet); stepPlayer(f.p, input({ seq: 2 }), f.D, w, quiet); let n = 0; while (f.p.act !== A.NONE && n < 200) { stepPlayer(f.p, input({ seq: 3 + n }), f.D, w, quiet); n++; }
    const s = CLASSES[cls].light[0]; expect(n * DT).toBeGreaterThan((s.wind + s.act) * 0.8); expect(n * DT).toBeLessThan((s.wind + s.act + s.rec) * 1.25);
  }
});

test('snapshots and inputs survive the wire', () => {
  const { p } = fresh('hexer'); p.hp = 73.25; p.kx = -3.5; const ents = [{ id: 40000, k: 19, x: 12.34, y: -0.5, z: 99.87, yaw: -2.9, pitch: 0.4, act: 7, t: 0.35, ex: 3, hp: 0.62, f: 8193 }];
  const s = decodeSnap(encodeSnap(123.45, 987, 33.3, p, ents)); expect(s.ack).toBe(987); expect(s.time).toBeCloseTo(123.45, 2); expect(s.self!.hp).toBeCloseTo(73.25, 3); expect(s.self!.kx).toBeCloseTo(-3.5, 3);
  const e = s.ents[0]; expect([e.id, e.k, e.act, e.ex, e.f]).toEqual([40000, 19, 7, 3, 8193]); expect(e.x).toBeCloseTo(12.34, 1); expect(e.z).toBeCloseTo(99.87, 1); expect(Math.abs(e.yaw + 2.9)).toBeLessThan(0.02); expect(e.hp).toBeCloseTo(0.62, 1);
  const list = [input({ seq: 70001, b: 1023, yaw: 3.1, pitch: -1.2, mx: 1, mz: -1, rt: 55.5 }), input({ seq: 70002 })], back = decodeInputs(encodeInputs(list)); expect(back).toHaveLength(2); expect(back[0].seq & 0xffff).toBe(70001 & 0xffff); expect(back[0].b).toBe(1023); expect(back[0].mz).toBe(-1); expect(back[0].yaw).toBeCloseTo(3.1, 2);
  for (const junk of [new Uint8Array(0), new Uint8Array([255]), new Uint8Array(3000).fill(200)]) { let r: Input[] = []; try { r = decodeInputs(junk.buffer) as Input[]; } catch { /* refusing is fine */ } expect(r.length).toBeLessThan(200); for (const i of r) expect([i.yaw, i.pitch, i.mx, i.mz, i.rt].every(Number.isFinite)).toBe(true); }
});

test('the hero always leaves with a weapon, and lent things never turn into gold', () => {
  const p = hero('hunter'), o = outfit(p.heroes.hunter, 'hunter', newId); expect(o.equip.weapon!.free).toBe(1); expect(ITEMS[o.equip.weapon!.b].weapon).toBe(CLASSES.hunter.weapon); expect(o.belt.filter(Boolean).length).toBeGreaterThan(0); expect(itemValue(o.equip.weapon!)).toBe(0); expect(p.heroes.hunter.equip.weapon).toBeUndefined();
});

test('buying, selling, moving and forging never make something out of nothing', () => {
  const p = hero(), k = kit(), worth = () => p.gold; const rng = new Rng(77);
  p.gold = 500; p.shards = 20; stow(p, makeGear(rng, 'sword', 1)); stow(p, simple('p_hp', 2)); const ids = () => [...p.stash, ...Object.values(p.heroes.warden.equip), ...p.heroes.warden.belt].filter(Boolean).map((i) => i!.id);
  expect(act(p, { a: 'move', from: { p: 'stash', i: 0 }, to: { p: 'equip', s: 'weapon' } } as never, k)).toBeNull(); expect(p.heroes.warden.equip.weapon?.b).toBe('sword'); expect(p.stash[0]).toBeNull();
  expect(act(p, { a: 'move', from: { p: 'stash', i: 1 }, to: { p: 'equip', s: 'helm' } } as never, k)).toBeTruthy(); // a vial is not a helmet
  // whatever a client sends, gold stays a sane number and no item appears twice
  const wild = () => rng.pick([-1, 0, 1, 2, 3, 63, 64, 1e9, 0.5, NaN, 'x', null, undefined, '__proto__'] as unknown[]), names = ['move', 'sell', 'buy', 'upgrade', 'reroll', 'skill', 'respec', 'class', 'refresh', 'quest', 'swapquest', 'sort', 'junk'], ref = () => rng.pick([{ p: 'stash', i: wild() }, { p: 'equip', s: rng.pick([...SLOTS, '__proto__', 'constructor'] as string[]) }, { p: 'belt', i: wild() }, null, 7] as unknown[]);
  for (let i = 0; i < 4000; i++) { const g = worth(); try { act(p, { a: rng.pick(names), from: ref(), to: ref(), ref: ref(), r: ref(), at: ref(), i: wild(), n: wild(), id: rng.pick(['w1', 'constructor', wild()]), cls: rng.pick(['warden', 'hexer', '__proto__', 5]), list: rng.pick([[wild(), wild()], wild()]) } as never, k); } catch { /* the lobby answers a throw with an error */ } expect(Number.isFinite(p.gold) && p.gold >= 0 && Number.isInteger(p.shards) && p.shards >= 0).toBe(true); expect(p.gold - g).toBeLessThan(400); const l = ids(); expect(new Set(l).size).toBe(l.length); expect(p.stash.length).toBe(64); }
});

test('skill points come from levels and every node of every tree can be reached', () => {
  for (const cls of CLASS_IDS) {
    const p = hero(cls), h = p.heroes[cls], k = kit(); expect(act(p, { a: 'skill', id: TREES[cls].nodes[0].id } as never, k)).toBeTruthy(); h.level = MAX_LEVEL; expect(points(h)).toBe(MAX_LEVEL - 1);
    for (const branch of [0, 1, 2]) { h.skills = {}; for (const n of TREES[cls].nodes.filter((q) => q.branch === branch).sort((a, b) => a.tier - b.tier)) for (let i = 0; i < n.max; i++) if (points(h) > 0) act(p, { a: 'skill', id: n.id } as never, k); expect(spent(h.skills)).toBeGreaterThanOrEqual(8); expect(skillsValid(cls, h.skills, MAX_LEVEL - 1)).toBe(true); const top = TREES[cls].nodes.filter((q) => q.branch === branch).sort((a, b) => b.tier - a.tier)[0]; expect(h.skills[top.id], `${cls} ${top.name}`).toBeGreaterThan(0); derive(cls, h.level, {}, h.skills); }
  }
});

test('death takes the gear, escape keeps it, experience stays either way', () => {
  const dead: Result[] = [], m = new Match(21), rng = new Rng(4), used = new Set<string>(); m.onFinish = (r) => dead.push(r); for (let i = 0; i < 8; i++) m.join(makeBot(rng, used, i + 1, 6, CLASS_IDS[i % 5]));
  for (let i = 0; i < 420 * 60 && !m.over; i++) m.step(); expect(m.over).toBe(true); expect(dead).toHaveLength(8); expect(dead.reduce((a, r) => a + (r.out === 'escaped' ? 1 : 0), 0)).toBeLessThanOrEqual(8); for (const r of dead) { expect(r.xp).toBeGreaterThanOrEqual(0); expect(r.time).toBeLessThanOrEqual(406); }
  for (const r of dead) { const p = hero(r.cls), g = p.gold, n = p.stash.filter(Boolean).length; const rep = settle(p, { ...r, rng: new Rng(1) } as never); const h = p.heroes[r.cls]; expect(h.level).toBeGreaterThanOrEqual(1); expect(h.xp).toBeLessThan(xpFor(h.level)); if (r.out !== 'escaped') { expect(p.gold).toBeLessThanOrEqual(g + rep.gold); expect(p.stash.filter(Boolean).length).toBe(n); expect(Object.values(h.equip).filter(Boolean)).toHaveLength(0); } expect(freeSlot(p)).toBeGreaterThanOrEqual(-1); }
}, 30000);

/** one living player alone in a match, fed by hand */
const solo = (cls: ClassId = 'shade') => { const m = new Match(7), p = m.join({ key: 'a', name: 'Проба', cls, level: 1, ...outfit(hero(cls).heroes[cls], cls, newId), skills: {}, team: 0 }); return { m, p }; };

test('holding inputs back stretches neither a dash nor a cooldown', () => {
  const run = (every: number) => { const { m, p } = solo(); let seq = 0, left = 0; for (let i = 0; i < 40; i++) { m.step(); if (i % every === 0) for (let k = 0; k < (every === 1 ? 2 : 1); k++) m.input(p, [input({ seq: ++seq })]); }
    p.s.inv = 1; p.s.cd0 = 3; const t = m.time; while (p.s.inv > 0 && m.time - t < 6) { m.step(); if (left++ % every === 0) for (let k = 0; k < (every === 1 ? 2 : 1); k++) m.input(p, [input({ seq: ++seq })]); } return { inv: m.time - t, cd: 3 - p.s.cd0 }; };
  const fair = run(1), slow = run(6); expect(fair.inv).toBeCloseTo(1, 1); expect(slow.inv).toBeLessThan(fair.inv + 0.3); expect(slow.cd).toBeGreaterThan(fair.cd - 0.3);
});

test('odd moves in the bag neither lose nor invent items', () => {
  const { m, p } = solo(); p.belt = [simple('p_sta', 1), null, null]; const before = JSON.stringify([p.bag, p.belt, p.equip]);
  for (const [a, b] of [[100, 100], ['__proto__', 'drop'], ['constructor', 0], [100, '__proto__'], [100, 1.5], [-1, 0], [103, 0], [null, 0], [{}, 'drop']] as never[][]) expect(m.moveItem(p, a, b)).toBe(false);
  expect(JSON.stringify([p.bag, p.belt, p.equip])).toBe(before); expect(m.moveItem(p, 100, 101)).toBe(true); expect(p.belt[1]?.b).toBe('p_sta');
});

test('a full stash takes a stack whole or not at all', () => {
  const p = hero(), cap = ITEMS.p_sta.stack!; p.stash.fill(null); for (let i = 0; i < p.stash.length; i++) p.stash[i] = simple('p_hp', ITEMS.p_hp.stack!); p.stash[0] = simple('p_sta', cap - 1);
  expect(stow(p, simple('p_sta', 2))).toBe(false); expect(p.stash[0]!.n).toBe(cap - 1); expect(stow(p, simple('p_sta', 1))).toBe(true); expect(p.stash[0]!.n).toBe(cap);
});

test('a pause in the network does not break the way out', () => {
  const { m, p } = solo(), q = m.portals[0]; m.mobs.clear(); q.open = true; p.s.x = q.x; p.s.y = q.y; p.s.z = q.z; p.sync(); let seq = 0;
  const hold = (n: number, silent = false) => { for (let i = 0; i < n && p.alive; i++) { m.mobs.clear(); if (!silent) for (let k = 0; k < 2; k++) m.input(p, [input({ seq: ++seq, b: BTN.USE })]); m.step(); } };
  hold(5); m.use(p, 'portal', 0); expect(p.chan?.kind).toBe('portal'); hold(30); hold(24, true); expect(p.chan?.kind).toBe('portal'); hold(150); expect(p.out).toBe('escaped');
});
