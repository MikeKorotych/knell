/** What grows between descents and what a sign over the dungeon changes: talents, sets, the cloister, the bestiary, omens and the new things on a belt. */
import { expect, test } from 'vitest';
import { BEASTS, HALL_COST, HALL_IDS, altarRest, loreOf } from '../shared/beasts';
import { A, ClassId, CLASS_IDS, ITEMS, Item, OMENS, OMEN_IDS, RULES, SETS, SET_SLOTS, UNIQUES, setCount } from '../shared/defs';
import { derive } from '../shared/derive';
import { CENTER } from '../shared/dungeon';
import { makeLevel } from '../shared/level';
import { Rng } from '../shared/math';
import { MetaKit, Profile, STASH, act, hall, honour, newProfile, outfit, rankNeed, rankPay, renew, settle, stashSize, streakBonus, upgradeCost } from '../shared/meta';
import { SCROLL } from '../shared/player';
import { KEYSTONE, TREES, skillsValid } from '../shared/skills';
import { makeGear, newId, rollGear, simple } from '../sim/loot';
import { Join, Match, Result } from '../sim/match';
import { decodeSnap } from '../sim/wire';

const kit = (seed = 5): MetaKit => { const rng = new Rng(seed); return { rng, gear: (b, r) => makeGear(rng, b, r), shop: () => [] }; };
const hero = (cls: ClassId = 'warden'): Profile => { const p = newProfile('Проба', new Rng(3), []); p.cls = cls; return p; };
const run = (o: object = {}) => ({ cls: 'warden' as ClassId, out: 'dead', xp: 100, gold: 0, value: 0, kills: 0, monsters: 0, boss: 0, equip: {}, belt: [null, null, null], bag: [], tally: {}, ...o });
const match = (cls: ClassId = 'warden', o: Partial<Join> = {}, omen: Parameters<typeof makeLevel>[1] = null, seed = 7) => {
  const m = new Match(seed, omen), p = m.join({ key: 'a', name: 'Проба', cls, level: 1, ...outfit(hero(cls).heroes[cls], cls, newId), skills: {}, team: 0, ...o }), out: Result[] = []; m.onFinish = (r) => out.push(r); let seq = 0; m.mobs.clear();
  const go = (t: number, f?: () => unknown, b = 0, mz = 0) => { for (let i = 0; i < t * RULES.tick; i++) { m.input(p, [0, 1].map(() => ({ seq: ++seq, b, yaw: p.s.yaw, pitch: 0, mx: 0, mz, rt: m.time }))); m.step(); if (f?.()) return true; } return false; }; return { m, p, out, go };
};

test('every branch ends in a keystone, and a hero can hold only one of them', () => {
  for (const cls of CLASS_IDS) for (let b = 0; b < 3; b++) {
    const full = (branch: number) => { const s: Record<string, number> = {}; for (const n of TREES[cls].nodes.filter((q) => q.branch === branch)) s[n.id] = n.max; return s; }; const stones = TREES[cls].nodes.filter((n) => n.tier === KEYSTONE); expect(stones).toHaveLength(3); expect(stones.every((n) => n.flag && n.text)).toBe(true);
    expect(skillsValid(cls, full(b), 99)).toBe(true); expect(skillsValid(cls, { ...full(b), ...full((b + 1) % 3) }, 99)).toBe(false);
  }
});

test('three pieces of a set give more than two, and epic armour finds its set', () => {
  const rng = new Rng(4); for (const id of Object.keys(SETS)) { const eq = Object.fromEntries(SET_SLOTS.slice(0, 3).map((s) => [s, { id: newId(), b: { helm: 'helm_l', chest: 'chest_l', boots: 'boots_l' }[s as 'helm'], r: 3, a: [], s: id }])) as Record<string, Item>; expect(setCount(eq, id)).toBe(3); const two = derive('warden', 5, { helm: eq.helm, chest: eq.chest }, {}), three = derive('warden', 5, eq, {}); expect(three.f.size).toBeGreaterThan(two.f.size); }
  let n = 0; for (let i = 0; i < 300; i++) { const it = makeGear(rng, 'chest_m', 3); if (it.s) { expect(SETS[it.s]).toBeTruthy(); n++; } } expect(n).toBeGreaterThan(60); expect(n).toBeLessThan(180);
});

test('every legendary names a real rule and can be found', () => {
  const rng = new Rng(8), seen = new Set<string>(); for (let i = 0; i < 60000 && seen.size < UNIQUES.length; i++) { const it = rollGear(rng, 4, 2); if (it.u) seen.add(it.u); } expect([...UNIQUES.map((u) => u.id)].filter((id) => !seen.has(id))).toEqual([]);
});

test('a scroll opens the way out after the gloom has risen, and any step breaks the reading', () => {
  const read = (time: number, move: number) => { const { m, p, out, go } = match(); p.belt[0] = simple('scroll'); m.time = time; go(0.2); go(0.1, undefined, 512); go(0.8); const began = p.s.act === A.CHANNEL && p.s.use === SCROLL; go(1); if (move) go(0.4, undefined, 0, -1); go(9, () => out.length > 0); return { began, out: out[0]?.out, left: p.belt[0] }; };
  expect(read(20, 0)).toMatchObject({ began: false, out: undefined }); expect(read(100, 0)).toMatchObject({ began: true, out: 'escaped' }); const broken = read(100, 1); expect(broken.began).toBe(true); expect(broken.out).toBeUndefined(); expect(broken.left).toBeTruthy();
});

test('an omen bends the level the same way on both sides and the early one moves the clock', () => {
  for (const id of OMEN_IDS) { expect(OMENS[id].text.length).toBeGreaterThan(10); const a = makeLevel(11, id).d, b = new Match(11, id).w.d; expect(JSON.stringify(a.spawns)).toBe(JSON.stringify(b.spawns)); expect(JSON.stringify(a.chests)).toBe(JSON.stringify(b.chests)); }
  const marked = (o: 'blood' | null) => makeLevel(11, o).d.spawns.filter((q) => q.trait).length; expect(marked('blood')).toBeGreaterThan(marked(null) + 3);
  const plain = new Match(3), early = new Match(3, 'early'); plain.time = early.time = 140; plain.step(); early.step(); expect(early.clock - early.time).toBeCloseTo(30); for (let i = 0; i < 40; i++) { plain.step(); early.step(); } expect(early.portals.some((q) => q.open)).toBe(true); expect(plain.portals.some((q) => q.open)).toBe(false);
});

test('the altar and the ferry bring things home once, the rest stays below', () => {
  const equip = () => ({ weapon: makeGear(new Rng(1), 'sword', 2), chest: makeGear(new Rng(2), 'chest_h', 3), helm: makeGear(new Rng(3), 'helm_h', 1) }), e = equip(), ids = { chest: e.chest.id, weapon: e.weapon.id }, { m, p, out, go } = match('warden', { equip: e, keep: 'chest' }); m.time = 60; go(0.2); m.kill(p, 0, 'gloom');
  expect(out[0].saved.map((i) => i.b)).toEqual(['chest_h']); expect(out[0].kept).toBe(true); expect([...m.drops.values()].some((q) => q.it.id === ids.chest)).toBe(false); expect([...m.drops.values()].some((q) => q.it.id === ids.weapon)).toBe(true);
  const pr = hero(); pr.halls = { altar: 1 }; pr.altar = { slot: 'chest', rest: 0 }; const rep = settle(pr, out[0]); expect(pr.heroes.warden.equip.chest?.id).toBe(ids.chest); expect(rep.altar).toBe(true); expect(pr.altar.rest).toBe(altarRest(1)); settle(pr, run()); expect(pr.altar.rest).toBe(altarRest(1) - 1);
});

test('the cloister takes payment, grows the stash and never goes past three steps', () => {
  const p = hero(), k = kit(); expect(act(p, { a: 'hall', id: 'vault' }, k)).toBeTruthy(); p.gold = 1e6; p.shards = 1e3; for (const id of HALL_IDS) for (let i = 0; i < 3; i++) { const g = p.gold, s = p.shards; expect(act(p, { a: 'hall', id }, k)).toBeNull(); expect(g - p.gold).toBe(HALL_COST[i].gold); expect(s - p.shards).toBe(HALL_COST[i].shards); }
  expect(act(p, { a: 'hall', id: 'vault' }, k)).toBeTruthy(); expect(p.stash).toHaveLength(STASH + 48); expect(stashSize(p)).toBe(STASH + 48); p.stash[STASH + 47] = simple('goblet'); expect(act(p, { a: 'sort' }, k)).toBeNull(); expect(p.stash).toHaveLength(STASH + 48); expect(p.stash[0]?.b).toBe('goblet');
  for (const id of ['__proto__', 'constructor', 'nope']) expect(act(p, { a: 'hall', id } as never, k)).toBeTruthy(); const it = makeGear(new Rng(1), 'sword', 1); expect(upgradeCost(it, 3).gold).toBeLessThan(upgradeCost(it).gold); expect(outfit(p.heroes.warden, 'warden', newId, hall(p, 'cellar')).belt.map((i) => [i?.b, i?.n, i?.free])).toEqual([['p_hp', 3, 1], ['oil', 1, 1], ['p_ward', 1, 1]]);
});

test('the bestiary pays for knowledge once and makes blows stronger', () => {
  const p = hero(), g = p.gold; const a = settle(p, run({ tally: { m_skeleton: 15 } })); expect(a.lore).toEqual([{ kind: 'skeleton', tier: 1, gold: 60 }]); expect(p.gold).toBe(g + 60); expect(settle(p, run({ tally: { m_skeleton: 3 } })).lore).toEqual([]); const c = settle(p, run({ tally: { m_skeleton: 400 } })); expect(c.lore.map((q) => q.tier)).toEqual([2, 3]); expect(loreOf('skeleton', p.beasts!.skeleton!)).toBe(3); expect(new Set(BEASTS.map((b) => b.kind)).size).toBe(BEASTS.length);
  const dmg = (n: number) => { const { m, p: q } = match('warden', { lore: { knight: n } }), v = m.spawn('knight', CENTER, 0, CENTER, 0), h = v.hp; v.yaw = 0; m.hit(q, v, (m as unknown as { power(p: unknown, n: number, v: unknown, o: object): number }).power(q, 50, v, {}), { x: v.x, y: v.y + 1, z: v.z, dx: 0, dz: 1, push: 0, stagger: 0, type: 'cut', melee: true }); return h - v.hp; }; expect(dmg(3) / dmg(0)).toBeCloseTo(1.09, 1);
});

test('ranks are paid once, a streak of escapes adds gold, and an old profile is brought up to date', () => {
  const p = hero(), g = p.gold; expect(honour(p, rankNeed(2))).toEqual([1, 2]); expect(p.gold).toBe(g + rankPay(1).gold + rankPay(2).gold); expect(honour(p, 0)).toEqual([]);
  p.stats.streak = 3; const r = settle(p, run({ out: 'escaped', gold: 100, value: 300, bag: [] })); expect(r.bonus).toBe(Math.round(400 * streakBonus(3))); expect(streakBonus(50)).toBe(0.25);
  const old = hero(); delete old.halls; delete old.altar; delete old.beasts; delete old.ranked; old.renown = rankNeed(3); old.stash.length = 20; const gold = old.gold; renew(old); expect(old.stash).toHaveLength(STASH); expect(old.ranked).toBe(3); expect(honour(old, 0)).toEqual([]); expect(old.gold).toBe(gold);
});

test('a purse is counted once however many hands it passes through', () => {
  const { m, p, go } = match('warden'); m.omen = 'gold'; m.time = 60; const foe = m.join({ key: 'b', name: 'Враг', cls: 'shade', level: 1, ...outfit(hero().heroes.shade, 'shade', newId), skills: {}, team: 1 }); foe.s.x = p.s.x + 1.5; foe.s.z = p.s.z; foe.sync(); foe.gold = 100; go(0.1);
  m.drop({ ...simple('coins'), n: 10 }, p.s.x, p.s.y, p.s.z, [p.s.x, p.s.y, p.s.z]); const fresh = [...m.drops.values()].at(-1)!; expect(m.pickup(p, fresh.id)).toBe(true); expect(p.gold).toBe(20);
  m.kill(foe, p.id, 'player'); const purse = [...m.drops.values()].find((d) => d.it.b === 'coins' && d.it.n === 100)!; p.s.x = purse.x; p.s.z = purse.z; p.s.y = purse.y; p.sync(); expect(m.pickup(p, purse.id)).toBe(true); expect(p.gold).toBe(120);
});
test('talents and legends that speak of foes work on people too', () => {
  const { m, p, go } = match('shade'); m.time = 60; const foe = m.join({ key: 'b', name: 'Враг', cls: 'hexer', level: 1, ...outfit(hero().heroes.hexer, 'hexer', newId), skills: {}, team: 1 }); foe.s.x = p.s.x + 1.5; foe.s.z = p.s.z; foe.sync(); go(0.1); p.d.f.add('dawn'); p.d.f.add('assassin'); p.s.hp = 50; foe.s.inv = 0;
  const blow = { x: foe.s.x, y: foe.s.y + 1, z: foe.s.z, dx: 1, dz: 0, push: 0, stagger: 0, type: 'pierce' as const, melee: true, heavy: true, back: true }; m.hit(p, foe, 10, blow); expect(p.s.hp).toBeCloseTo(58, 0); expect(p.s.veil).toBe(0); m.hit(p, foe, 900, blow); expect(foe.alive).toBe(false); expect(p.s.veil).toBeGreaterThan(2);
});
test('the dead eye shows even those who hide', () => {
  const { m, p, go } = match('hunter'); m.time = 60; const foe = m.join({ key: 'b', name: 'Враг', cls: 'shade', level: 1, ...outfit(hero().heroes.shade, 'shade', newId), skills: {}, team: 1 }); foe.s.x = p.s.x + 14; foe.s.z = p.s.z; foe.sync(); foe.s.veil = 90; const sees = () => decodeSnap(m.snapshot(p)).ents.some((e) => e.id === foe.id);
  expect(sees()).toBe(false); p.belt = [simple('eye'), null, null]; go(0.1, undefined, 512); go(1); expect(sees()).toBe(true); m.time += 11; expect(sees()).toBe(false);
});
test('burning oil, the eye and the brew do what their labels say', () => {
  const { m, p, go } = match('hunter'); m.time = 60; const foe = m.join({ key: 'b', name: 'Враг', cls: 'warden', level: 1, ...outfit(hero().heroes.warden, 'warden', newId), skills: {}, team: 1 }); foe.s.x = p.s.x + 3; foe.s.z = p.s.z; foe.sync(); go(0.2); p.evs = [];
  p.belt = [simple('eye'), simple('p_rage'), simple('oil')]; go(0.1, undefined, 512); go(1); expect(p.evs.some((e) => e.k === 'reveal' && (e.list as number[]).includes(foe.id))).toBe(true); go(0.1, undefined, 1024); go(1); expect(p.s.rage).toBeGreaterThan(4); go(0.1, undefined, 2048); go(2.5); expect(p.evs.some((e) => e.k === 'boom' && e.kind === 'oil')).toBe(true); expect(ITEMS.scroll.stack).toBe(1);
});
