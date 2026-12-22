/**
 * The authoritative match. Pure TypeScript with no Node or DOM, so the same class runs in the server, in tests,
 * in the headless simulator and could run in a worker for offline practice.
 */
import { A, BTN, CRIT, Kit, CLASSES, CLASS_IDS, ClassId, Equip, Item, ITEMS, M, MATK, MONSTERS, MONSTER_KINDS, MOVE, OmenId, RULES, leadOf, SLOTS, Slot, UNIQUE, beamTurn, gloomDps, gloomRadius } from '../shared/defs';
import { Derived, derive, itemValue, reduction } from '../shared/derive';
import { CENTER, K, MonsterKind, PROPS, PropKind } from '../shared/dungeon';
import { makeLevel } from '../shared/level';
import { Rng, TAU, clamp, fwdX, fwdZ, hyp, lerp, lerpAngle, wrapAngle, yawTo } from '../shared/math';
import { DT, Hooks, Input, PState, SCROLL, busy, dashing, hasteOf, isBlocking, isParrying, newPState, stepPlayer, swingOf, whirling } from '../shared/player';
import type { Skills } from '../shared/skills';
import type { World } from '../shared/world';
import { isStatue, thinkMonster, wake } from './ai';
import { BotBrain, thinkBot } from './bots';
import { TROPHY, chestLoot, rollGear, rollTreasure, rollUse, simple } from './loot';
import { EntSnap, F, encodeSnap } from './wire';

export interface Join { key: string; name: string; cls: ClassId; level: number; equip: Equip; belt: (Item | null)[]; skills: Skills; team: number; bot?: number; kit?: Kit; /** what the hero knows about creatures, 0 to 3 a kind */ lore?: Partial<Record<MonsterKind, number>>; /** the slot whose item comes home even after death */ keep?: Slot }
export type Cause = 'player' | 'monster' | 'gloom' | 'pit' | 'fire' | 'trap' | 'left';
export interface Result {
  /** what death gave back, and whether the altar did it */
  saved: Item[]; kept: boolean;
  key: string; name: string; cls: ClassId; out: 'escaped' | 'dead' | 'left'; time: number; kills: number; monsters: number; chests: number; boss: number; damage: number; xp: number; gold: number; value: number;
  equip: Equip; belt: (Item | null)[]; bag: (Item | null)[]; by?: string; cause?: Cause; tally: Record<string, number>; place: number;
}
export type Ev = { k: string; x?: number; z?: number; [key: string]: unknown };
interface Hist { t: number; x: number; y: number; z: number; yaw: number }
interface Dot { kind: 'burn' | 'bleed' | 'poison'; dps: number; left: number; src: number }

export abstract class Unit {
  id = 0; x = 0; y = 0; z = 0; yaw = 0; r = 0.38; h = 1.75; hist: Hist[] = []; dots: Dot[] = []; mark = 0; dead = false; team = -1; spikeT = 0; /** dragged on a chain: by whom, since when, how long it has been stuck, how long it is held at the end */ tow: { by: number; t: number; stuck: number; hold: number } | null = null; doom: { t: number; src: number; sum: number } | null = null;
  remember(t: number) { this.hist.push({ t, x: this.x, y: this.y, z: this.z, yaw: this.yaw }); if (this.hist.length > 16) this.hist.shift(); }
  at(t: number): Hist {
    const h = this.hist, n = h.length; if (!n || t >= h[n - 1].t) return { t, x: this.x, y: this.y, z: this.z, yaw: this.yaw };
    for (let i = n - 1; i > 0; i--) if (h[i - 1].t <= t) { const a = h[i - 1], b = h[i], q = (t - a.t) / Math.max(1e-6, b.t - a.t); return { t, x: lerp(a.x, b.x, q), y: lerp(a.y, b.y, q), z: lerp(a.z, b.z, q), yaw: lerpAngle(a.yaw, b.yaw, q) }; }
    return h[0];
  }
}
const aloft = (s: PState) => !s.ground && s.air > 0.05;
export class Player extends Unit {
  s: PState; d: Derived; queue: Input[] = []; last: Input = { seq: 0, b: 0, yaw: 0, pitch: 0, mx: 0, mz: 0, rt: 0 }; budget = 4; owed = 0; bag: (Item | null)[] = Array(RULES.packSize).fill(null); belt: (Item | null)[]; equip: Equip;
  out: 'alive' | 'escaped' | 'dead' | 'left' = 'alive'; kills = 0; mkills = 0; chests = 0; boss = 0; damage = 0; xp = 0; gold = 0; tally: Record<string, number> = {}; hitSet = new Set<number>(); chan: { kind: 'chest' | 'portal' | 'shrine' | 'scroll'; id: number; need: number } | null = null;
  brain: BotBrain | null = null; evs: Ev[] = []; dirty = true; hurtBy = 0; hurtT = -9; lastHurt = -9; wind = 0; flagsUsed = new Set<string>(); /** whom the dead eye shows, and until when */ eyed = new Map<number, number>(); /** this blow was begun in a jump; it counts as one even if the feet touch the floor before it lands */ sky = false; heal = 0; healT = 0; gloomT = 0; proof = 0; spinT = 0; spinHits = new Map<number, number>(); by = ''; cause: Cause | undefined; noise = 0; left = false; hotT = 0; volley = 0; volleyT = 0; seenVeil = 0; place = 0; dashHits = new Set<number>(); pendSeen = new Set<number>(); struckT = -9; iceT = -9; sparks = 0; saved: Item[] = []; kept = false;
  constructor(public j: Join, x: number, y: number, z: number, yaw: number) { super(); this.equip = j.equip; this.belt = [...j.belt]; this.d = derive(j.cls, j.level, j.equip, j.skills, j.kit); this.s = newPState(x, y, z, yaw, this.d); this.team = j.team; this.r = MOVE.r; this.h = MOVE.h; this.sync(); }
  sync() { this.x = this.s.x; this.y = this.s.y; this.z = this.s.z; this.yaw = this.s.yaw; }
  get alive() { return this.out === 'alive'; }
  has(f: string) { return this.d.f.has(f); }
}
export class Mob extends Unit {
  hp: number; hpMax: number; act: number = M.IDLE; t = 0; speed: number; target = 0; see = 0; vx = 0; vz = 0; vy = 0; kx = 0; kz = 0; poise: number; stag = 0; root = 0; slow = 0; slowK = 0; cd = 0; cd2 = 0; path: { x: number; z: number }[] | null = null; pathT = 0; side = 1; home: { x: number; z: number; yaw: number }; elite: boolean; phase = 0; lost = 0; think = 0; atk = -1; done = false; ax = 0; az = 0; ay = 0; wander = 0; awake = false; hitBy = new Map<number, number>(); ground = true; hot = 0; veil = 0; alertT = 0; fallFrom = 0; stuck = 0; phaseHit = false; perch = false; cd3 = 0; lock: number | null = null; hold = 0; sx = 0; sy = 0; sz = 0; ward = 0; wardT = -99; traitT = 1.5; hunt = 0; lord = 0;
  constructor(public kind: MonsterKind, x: number, y: number, z: number, yaw: number, public trait: number, public room: number) {
    super(); const c = MONSTERS[kind], elite = trait > 0; this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.elite = elite; this.hpMax = this.hp = c.hp * (elite ? 1.9 : 1); this.r = c.r; this.h = c.h; this.speed = c.speed * (elite ? 1.08 : 1); this.poise = c.poise * (elite ? 1.6 : 1); this.home = { x, z, yaw };
  }
}
export interface Shot { id: number; kind: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; r: number; life: number; dmg: number; src: number; team: number; lag: number; splash: number; push: number; stagger: number; pierce: boolean; hit: Set<number>; chg: number; age: number; bounce?: number; cold?: boolean; head: boolean; /** let go in a jump */ air?: boolean }
export interface Zone { id: number; kind: string; x: number; y: number; z: number; yaw: number; r: number; delay: number; life: number; dmg: number; src: number; team: number; tick: number; hit: Map<number, number>; armed: boolean; t: number; hx: number }
export interface Drop { id: number; x: number; y: number; z: number; it: Item; t: number }
interface Pending { id: number; t: number; until: number; mob: Mob; atk: number; }
export interface Portal { id: number; x: number; y: number; z: number; open: boolean; souls: number; final: boolean }

const R3 = 1 / RULES.tick;
export const floats = (k: MonsterKind) => k === 'wraith' || k === 'banshee' || k === 'abbess' || k === 'censer';
export const isBoss = (m: Mob) => MONSTERS[m.kind].tier === 4;
/** too heavy to be dragged around */
export const heavyMob = (m: Mob) => MONSTERS[m.kind].tier >= 3;

/** how far the beams of the abbess have turned; the client draws them with the same curve */

export class Match {
  time = 0; tick = 0; w: World; rng: Rng; players = new Map<number, Player>(); mobs = new Map<number, Mob>(); shots: Shot[] = []; zones: Zone[] = []; drops = new Map<number, Drop>(); portals: Portal[]; chestOpen: Uint8Array; shrineUsed: Uint8Array; traps: { t: number }[]; over = false; toll = 0;
  onFinish: (r: Result, p: Player) => void = () => {}; private nid = 1; private pending: Pending[] = []; private wraithT = 0; propHp: Float32Array; log: Ev[] | null = null; private spawnIdx: number[]; placeLeft = 0; endT = 0;
  get clock() { return this.time + leadOf(this.omen); }
  constructor(public seed: number, public omen: OmenId | null = null) {
    const { w } = makeLevel(seed, omen); this.w = w; const d = w.d; this.rng = new Rng((seed ^ 0x5bd1e995) >>> 0);
    this.portals = d.portals.map((p, id) => ({ id, x: p.x, y: p.y, z: p.z, open: false, souls: RULES.portalSouls + (omen === 'gates' ? 1 : 0), final: false }));
    this.chestOpen = new Uint8Array(d.chests.length); this.shrineUsed = new Uint8Array(d.shrines.length); this.traps = d.traps.map(() => ({ t: -9 })); this.propHp = Float32Array.from(d.props.map((p) => PROPS[p.kind].hp ?? 0));
    for (const s of d.spawns) this.spawn(s.kind, s.x, w.floorAt(s.x, s.z), s.z, s.yaw, s.trait ?? 0, s.room).perch = !!s.perch || s.kind === 'gargoyle';
    this.spawnIdx = this.rng.shuffle(d.playerSpawns.map((_, i) => i));
  }
  id() { return this.nid++ & 0xffff || this.nid++; }
  // ---------------------------------------------------------------- events
  ev(e: Ev) { this.log?.push(e); for (const p of this.players.values()) if (!p.j.bot && (e.x === undefined || p.out !== 'alive' || hyp(e.x - p.x, (e.z as number) - p.z) < 52)) p.evs.push(e); }
  tell(p: Player, e: Ev) { if (!p.j.bot) p.evs.push(e); }
  // ---------------------------------------------------------------- joining and leaving
  join(j: Join): Player {
    // team mates share a room: put them on the spawn next to a friend
    const mate = [...this.players.values()].find((q) => q.team === j.team); const sp = this.w.d.playerSpawns; let at: { x: number; z: number; yaw: number };
    if (mate) { const n = [...this.players.values()].filter((q) => q.team === j.team).length; let bx = mate.s.x, bz = mate.s.z; for (let a = 0; a < 8; a++) { const x = mate.s.x + Math.cos(a * 0.785 + n) * 1.6, z = mate.s.z + Math.sin(a * 0.785 + n) * 1.6; if (this.w.navOpen(x, z)) { bx = x; bz = z; if (![...this.players.values()].some((q) => hyp(q.x - x, q.z - z) < 1)) break; } } at = { x: bx, z: bz, yaw: mate.s.yaw }; }
    else at = sp[this.spawnIdx.pop() ?? 0];
    const p = new Player(j, at.x, this.w.floorAt(at.x, at.z), at.z, at.yaw); p.id = this.id(); if (j.bot) p.brain = new BotBrain(j.bot, this.rng); this.players.set(p.id, p); p.remember(this.time); return p;
  }
  leave(id: number) { const p = this.players.get(id); if (!p) return; p.left = true; if (p.alive) this.kill(p, 0, 'left'); }
  roster() { return [...this.players.values()].map((p) => ({ id: p.id, name: p.j.name, cls: p.j.cls, level: p.j.level, team: p.team, bot: p.j.bot ? 1 : 0, tier: p.d.tier, out: p.out, r: p.equip.weapon?.r ?? 0 })); }
  statics() { return { chests: [...this.chestOpen], shrines: [...this.shrineUsed], props: this.w.d.props.filter((p) => !this.w.alive[p.id]).map((p) => p.id), drops: [...this.drops.values()].map((d) => [d.id, d.x, d.y, d.z, d.it]), portals: this.portals, zones: this.zones.map((z) => this.zoneEv(z)) }; }
  spawn(kind: MonsterKind, x: number, y: number, z: number, yaw: number, trait = 0, room = -1): Mob { const m = new Mob(kind, x, y, z, yaw, trait, room); m.id = this.id(); this.mobs.set(m.id, m); m.remember(this.time); return m; }

  // ---------------------------------------------------------------- main step, 30 Hz
  step() {
    if (this.over) return; const dt = R3; this.time += dt; this.tick++; const t = this.time;
    if (this.toll === 0 && this.clock >= RULES.gloomStart) { this.toll = 1; this.ev({ k: 'bell', n: 1 }); }
    if (this.toll === 1 && this.clock >= RULES.portalsAt) { this.toll = 2; for (const p of this.portals) { p.open = true; this.ev({ k: 'portal', p }); } this.ev({ k: 'bell', n: 2 }); }
    if (this.toll === 2 && this.clock >= RULES.finalAt) { this.toll = 3; const s = this.w.nearestNav(CENTER, CENTER); const x = (s % 128) + 0.5, z = ((s / 128) | 0) + 0.5; const p = { id: this.portals.length, x, y: this.w.floorAt(x, z), z, open: true, souls: 4, final: true }; this.portals.push(p); this.ev({ k: 'portal', p }); this.ev({ k: 'bell', n: 3 }); }
    for (const p of this.players.values()) if (p.brain && p.alive) thinkBot(this, p);
    for (const p of this.players.values()) this.stepInputs(p);
    this.unitCollisions(); this.stepTows(dt);
    for (const m of this.mobs.values()) thinkMonster(this, m, dt);
    this.stepHunt(); this.resolvePending(); this.stepShots(dt); this.stepZones(dt); this.stepTraps(); this.stepDots(dt); this.stepDoom(dt); this.stepGloom(dt);
    for (const p of this.players.values()) if (p.alive) { p.remember(t); this.channel(p, dt); this.trickle(p, dt); }
    for (const m of this.mobs.values()) m.remember(t);
    for (const [id, m] of this.mobs) if (m.dead && t - m.lost > 0.1) this.mobs.delete(id);
    const live = [...this.players.values()].filter((p) => p.alive), humans = [...this.players.values()].filter((p) => !p.j.bot);
    if (!live.length || this.clock > RULES.endAt + 25 || (humans.length > 0 && humans.every((p) => p.left || !p.alive) && t - this.endT > 45)) { for (const p of live) this.kill(p, 0, 'gloom'); this.over = true; }
  }
  private hooks(p: Player): Hooks { return { ev: (e, a, b) => this.onPlayer(p, e, a, b), ahead: (s, dx, dz) => this.ahead(p, s, dx, dz) }; }
  /** free metres in front of a leaping blow: it stops an arm's length from the first body on the way */
  private ahead(p: Player, s: PState, dx: number, dz: number): number {
    let best = 99; for (const v of this.foes(p.team, p.id)) { const ex = v.x - s.x, ez = v.z - s.z, along = ex * dx + ez * dz; if (along <= 0 || along > 9 || Math.abs(v.y - s.y) > 1.6 || Math.abs(ex * dz - ez * dx) > (v.r + MOVE.r) * 0.95) continue; best = Math.min(best, along - v.r - MOVE.r - 0.45); } return best;
  }
  private stepInputs(p: Player) {
    if (p.out === 'escaped') return;
    const h = this.hooks(p);
    if (!p.alive) { stepPlayer(p.s, { ...p.last, b: 0, mx: 0, mz: 0 }, p.d, this.w, h); stepPlayer(p.s, { ...p.last, b: 0, mx: 0, mz: 0 }, p.d, this.w, h); p.sync(); p.queue.length = 0; return; }
    p.budget = Math.min(14, p.budget + 2.06); p.owed = Math.max(-2, p.owed) + 1.98; let n = 0;
    // normally two steps a tick; a small backlog after a stall is caught up at no more than real speed plus the budget
    while (p.queue.length && p.budget >= 1 && n < (p.queue.length > 6 ? 5 : p.queue.length > 3 ? 3 : 2)) { const i = p.queue.shift()!; p.budget--; p.owed--; n++; p.last = i; stepPlayer(p.s, i, p.d, this.w, h); if (!p.alive) break; }
    // the match does not wait for anyone: past a short stall the missing steps are played with empty hands, so holding inputs back cannot stretch a dash or a cooldown.
    // Only a charge already begun stays drawn: a hiccup of the network must not let the blow go by itself
    if (p.owed > 14) { for (let k = 0; p.owed > 14 && k < 4 && p.alive; k++) { const drawn = p.s.act === A.CHARGE || (p.s.act === A.LIGHT && p.s.held > 0); p.owed--; p.budget = Math.max(0, p.budget - 1); stepPlayer(p.s, { ...p.last, b: p.last.b & (~0xfff | BTN.USE | (drawn ? BTN.LMB : 0)), mx: 0, mz: 0, rt: this.time }, p.d, this.w, h); } }
    if (p.queue.length > 20) p.queue.splice(0, p.queue.length - 16); // that time has passed already
    p.sync(); p.noise = p.last.b & 16 || p.has('hush') ? 0 : hyp(p.s.vx, p.s.vz);
  }
  input(p: Player, list: Input[]) { for (const i of list) { const top = p.queue.length ? p.queue[p.queue.length - 1].seq : p.last.seq; if (i.seq <= top || p.queue.length > 40) continue; i.mx = clamp(i.mx, -1, 1); i.mz = clamp(i.mz, -1, 1); i.rt = clamp(i.rt, this.time - 0.35, this.time); p.queue.push(i); } }

  // ---------------------------------------------------------------- targets
  unit(id: number): Unit | undefined { return this.players.get(id) ?? this.mobs.get(id); }
  *foes(team: number, src = 0): Generator<Unit> { for (const p of this.players.values()) if (p.alive && p.team !== team && p.id !== src) yield p; if (team >= 0) for (const m of this.mobs.values()) if (!m.dead) yield m; }
  private unitCollisions() {
    const us: Unit[] = [...this.players.values()].filter((p) => p.alive); for (const m of this.mobs.values()) if (!m.dead) us.push(m);
    for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
      const a = us[i], b = us[j], dx = b.x - a.x, dz = b.z - a.z, min = (a.r + b.r) * 0.92; if (Math.abs(dx) > min || Math.abs(dz) > min || Math.abs(a.y - b.y) > 1.4 || a.tow || b.tow) continue; const m = hyp(dx, dz); if (m >= min || m < 1e-4) continue;
      const pa = a instanceof Player, pb = b instanceof Player; if ((pa && (dashing(a.s) || a.s.veil > 0)) || (pb && (dashing(b.s) || b.s.veil > 0))) continue;
      const mass = (u: Unit) => (u instanceof Mob ? (isBoss(u) || u.kind === 'censer' ? 30 : heavyMob(u) ? 3 : 1) : 1.6), ma = mass(a), mb = mass(b), k = (min - m) * 0.45, nx = dx / m, nz = dz / m; this.shove(a, -nx * k * (mb / (ma + mb)) * 2, -nz * k * (mb / (ma + mb)) * 2); this.shove(b, nx * k * (ma / (ma + mb)) * 2, nz * k * (ma / (ma + mb)) * 2);
    }
  }
  private shove(u: Unit, dx: number, dz: number) { if (u instanceof Player) { this.w.move(u.s, dx, dz, MOVE.r, MOVE.h); u.sync(); } else this.w.move(u, dx, dz, u.r * 0.9, 1.6); }

  // ---------------------------------------------------------------- chains
  /** the chain has bitten: from here on the victim is dragged, not thrown, so it cannot fly past */
  private snare(src: Player | Mob, v: Unit, hold: number) {
    if (v instanceof Mob && (isBoss(v) || v.kind === 'censer' || v.dead)) return; if (v instanceof Player && !v.alive) return;
    v.tow = { by: src.id, t: 0, stuck: 0, hold }; if (v instanceof Mob) { this.stagger(v, 2, true); v.kx = v.kz = v.vx = v.vz = 0; } else if (v instanceof Player) { v.s.stun = Math.max(v.s.stun, 0.3); v.s.dash = 0; }
  }
  /** where a dragged body is set down: in front of the one who pulls, but never in a wall or over a hole */
  private berth(u: Unit, v: Unit): { x: number; z: number } {
    const line = yawTo(v.x - u.x, v.z - u.z), face = Math.abs(wrapAngle(u.yaw - line)) < 0.9 ? u.yaw : line, D = u.r + v.r + 0.7;
    for (const a of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4]) for (const k of [D, u.r + v.r + 0.15]) { const x = u.x + fwdX(face + a) * k, z = u.z + fwdZ(face + a) * k; if (this.w.navOpen(x, z) && Math.abs(this.w.floorAt(x, z) - u.y) < 1.3) return { x, z }; }
    return { x: u.x + fwdX(line) * D, z: u.z + fwdZ(line) * D };
  }
  private stepTows(dt: number) {
    for (const v of [...this.players.values(), ...this.mobs.values()]) {
      const o = v.tow; if (!o) continue; const u = this.unit(o.by), body = v instanceof Player ? v.s : (v as Mob); o.t += dt;
      const lost = v.dead || (v instanceof Player && !v.alive) || !u || u.dead || (u instanceof Player && !u.alive); let done = lost || o.t > 1.1;
      if (!done) {
        const to = this.berth(u!, v), dx = to.x - body.x, dz = to.z - body.z, m = hyp(dx, dz), step = Math.min(m, Math.max(m * 0.42, 4 * dt), 27 * dt), ox = body.x, oz = body.z;
        // lifted just enough to come over a ledge, let down gently, and no fall counts on the way
        const f = this.w.ground(body.x, body.z, body.y, v.r), ty = u!.y + (u!.y - body.y > 0.4 ? 0.35 : 0); body.y = Math.max(f < 40 && f > -20 && f <= body.y + 0.5 ? f : -99, body.y + clamp(ty - body.y, -9 * dt, 13 * dt)); body.vy = 0;
        if (m > 1e-3) this.w.move(body, (dx / m) * step, (dz / m) * step, v.r * 0.9, Math.min(v.h, 2));
        if (v instanceof Player) { v.s.fall = v.s.y; v.s.vx = v.s.vz = v.s.kx = v.s.kz = 0; v.s.ground = 0; v.s.stun = Math.max(v.s.stun, 0.25); v.sync(); } else { const q = v as Mob; q.fallFrom = q.y; q.vx = q.vz = q.kx = q.kz = 0; q.ground = false; }
        o.stuck = hyp(body.x - ox, body.z - oz) < 0.04 && Math.abs(ty - body.y) < 0.3 ? o.stuck + 1 : 0; done = m < 0.16 || o.stuck > 4;
      }
      if (!done) continue; v.tow = null; if (lost && v.dead) continue;
      if (v instanceof Player) { v.s.stun = Math.max(v.s.stun, o.hold * (1 - v.d.poise * 0.5)); } else { const q = v as Mob; q.stag = o.hold * (heavyMob(q) ? 1 : 2); q.t = 0; }
    }
  }

  // ---------------------------------------------------------------- what player actions do
  private onPlayer(p: Player, e: string, a: number, b: number) {
    const s = p.s, c = CLASSES[p.j.cls];
    switch (e) {
      case 'loose': p.sky = aloft(s); break;
      case 'leap': this.ev({ k: 'leap', id: p.id, x: s.x, y: s.y, z: s.z, c: a }); break;
      case 'swing': case 'heavy': if (e === 'heavy' || b === 1) p.hitSet.clear(); else p.sky = aloft(s); if (e === 'swing' && b === 1 && a === 2 && p.has('wave') && p.j.cls === 'warden') this.shoot(p, 'wave', 17, 0, 0.55, 24, { life: 0.55, pierce: true, push: 5 }); break;
      case 'sweep': this.sweep(p, a, b); break;
      case 'shot': this.fireWeapon(p, a); break;
      case 'alt': this.alt(p); break;
      case 'cast': if (a < 3 && p.has('tear') && this.rng.chance(0.2)) { s[(['cd0', 'cd1', 'cd2'] as const)[a]] = 0.6; this.ev({ k: 'fx', n: 'tear', id: p.id, x: s.x, y: s.y, z: s.z }); } if (a < 3 && p.has('emberShield')) s.ward = Math.max(s.ward, 14); this.ev({ k: 'cast', id: p.id, slot: a, x: p.s.x, z: p.s.z }); if (s.veil > 0 && a !== 1) this.unveil(p); break;
      case 'fire': this.ability(p, a); break;
      case 'spin': this.whirl(p, a); break;
      case 'spinend': this.whirlEnd(p); break;
      case 'slam': this.ev({ k: 'boom', kind: 'pounce', x: s.x, y: s.y, z: s.z, r: 3.2 }); this.areaHit(p, s.x, s.y, s.z, 3.2, 34, { type: 'blunt', push: 7, stagger: 0.55, ability: true }); break;
      case 'burst': this.shoot(p, 'volley', 44, 5, 0.1, 10, { yaw: s.yaw + this.rng.range(-0.022, 0.022), pitch: s.pitch + this.rng.range(-0.015, 0.015), push: 0.6, stagger: 0.05, chg: 0.6 }); break;
      case 'dash': p.dashHits.clear(); if (p.has('ashstep')) for (const w of [0, 0.12]) this.later(w, () => { const f = this.w.floorAt(p.s.x, p.s.z); if (p.alive && f < 40 && Math.abs(f - p.s.y) < 1) this.zone({ kind: 'fire', x: p.s.x, y: f, z: p.s.z, r: 1.15, delay: 0.05, life: 2.4, dmg: 5, src: p.id, team: p.team }); }); this.ev({ k: 'dash', id: p.id, x: s.x, y: s.y, z: s.z }); break;
      case 'blink': this.ev({ k: 'blink', id: p.id, x: a, y: s.y, z: b, x2: s.x, z2: s.z }); if (p.d.ab[1].icon === 'icestep') this.zone({ kind: 'frostnova', x: a, y: this.w.floorAt(a, b) > 40 ? s.y : this.w.floorAt(a, b), z: b, r: 3, delay: 0.12, life: 0.3, dmg: 14, src: p.id, team: p.team }); break;
      case 'land': if (a > 4.2 && !p.has('doubleJump') && !p.has('feather') && s.act !== A.Q) this.hurtPlayer(p, (a - 4.2) * 11, { type: 'fall', cause: 'pit' }); this.ev({ k: 'land', id: p.id, x: s.x, y: s.y, z: s.z, d: a }); if (p.j.cls === 'warden' && s.act === A.R) void c; break;
      case 'drink': if (b === 1) this.useBelt(p, a); break;
      case 'pit': this.kill(p, p.hurtT > this.time - 6 ? p.hurtBy : 0, 'pit'); break;
      case 'cancel': p.chan = null; break;
    }
    if (e === 'dash' && p.has('dashCut')) p.dashHits.clear();
  }
  private unveil(p: Player) { p.s.veil = 0; }
  eye(p: Player) { return p.s.y + MOVE.eye; }
  /** a blow from a jump is far more likely to be critical than one from the ground */
  private crit(air: boolean, shot = false) { return this.rng.chance(!air ? CRIT.base : shot ? CRIT.shot : CRIT.air); }
  /** outgoing damage of a player before the victim's defences */
  private power(p: Player, base: number, v: Unit, o: { weapon?: boolean; heavy?: boolean; ability?: boolean; head?: boolean; back?: boolean; fire?: boolean; air?: boolean }): number {
    const d = p.d; let n = base;
    if (o.weapon) n *= d.weapon * (1 + d.dmg); if (o.heavy) n *= 1 + d.heavy; if (o.ability) n *= (1 + d.power) * (1 + (d.weapon - 1) * 0.6);
    if (o.head) n *= CLASSES[d.cls].head + d.head; if (o.back) n *= CLASSES[d.cls].back + d.back;
    if (p.s.riposte > 0 && o.weapon) { n *= 1.6; p.s.riposte = 0; }
    if (p.s.evade > 0) n *= 1.3; if (o.weapon) p.struckT = this.time; if (o.weapon && (o.air ?? !p.s.ground) && p.has('skyshot')) n *= 1.25;
    if (p.s.veil > 0 && o.weapon) { n *= p.has('ambush') ? 2 : 1.6; this.unveil(p); }
    if (p.has('lowRage') && p.s.hp < d.hpMax * 0.4) n *= 1.2;
    const hp = v instanceof Player ? v.s.hp / v.d.hpMax : (v as Mob).hp / (v as Mob).hpMax;
    if (p.has('execute') && hp < 0.25) n *= 1.35;
    if (v instanceof Mob) { n *= 1 + 0.03 * (p.j.lore?.[v.kind] ?? 0); if (p.has('seal') && (v.elite || MONSTERS[v.kind].tier >= 3)) n *= 1.25; }
    if (p.has('holy') && p.s.lamp && v instanceof Mob && MONSTERS[v.kind].undead) n *= 1.2;
    if (p.has('shatter') && (v instanceof Player ? v.s.root > 0 : (v as Mob).root > 0)) n *= 1.4;
    return n;
  }
  private sweep(p: Player, from: number, to: number) {
    const s = p.s, sw = swingOf(s, p.d), heavy = s.act === A.HEAVY, ex = s.x, ey = this.eye(p), ez = s.z, chg = heavy ? 0.65 + 0.35 * s.chg : 1; const mult = heavy ? sw.dmg * chg : sw.dmg;
    const last = to >= 1;
    for (const v of this.foes(p.team, p.id)) {
      if (p.hitSet.has(v.id)) continue; const q = v.at(p.last.rt || this.time), dx = q.x - ex, dz = q.z - ez, m = hyp(dx, dz); if (m - v.r > sw.reach) continue;
      const ang = m < 0.5 ? 0 : wrapAngle(yawTo(dx, dz) - s.yaw), half = Math.asin(Math.min(0.95, v.r / Math.max(m, v.r)));
      if (Math.abs(ang) > sw.arc + half * 0.8) continue;
      if (sw.dir !== 0 && !last) { const edge = lerp(-sw.arc, sw.arc, to) * sw.dir; if (sw.dir > 0 ? ang - half > edge : ang + half < edge) continue; }
      const aim = ey + Math.tan(clamp(s.pitch, -1.2, 1.2)) * Math.max(0.4, m - v.r * 0.5); if (aim < q.y - 0.75 || aim > q.y + v.h + 0.7) continue;
      const tx = q.x, tz = q.z, ty = clamp(aim, q.y + 0.3, q.y + v.h - 0.15); if (this.blocked(ex, ey, ez, tx, ty, tz, v.r)) continue;
      p.hitSet.add(v.id); const head = v.h > 1.4 && aim > q.y + v.h * 0.8 && aim < q.y + v.h + 0.35 && Math.abs(ang) < 0.5, back = this.isBack(v, q.yaw, dx, dz);
      const n = this.power(p, mult, v, { weapon: true, heavy, head, back }); const hx = tx - (dx / (m || 1)) * v.r, hz = tz - (dz / (m || 1)) * v.r;
      this.hit(p, v, n, { x: hx, y: ty, z: hz, dx: dx / (m || 1), dz: dz / (m || 1), push: sw.push * (heavy ? chg : 1), stagger: sw.stagger, head, back, heavy, type: 'cut', melee: true, crit: this.crit(p.sky || aloft(s)) });
      if (heavy && p.has('cleaveBleed')) this.dot(v, 'bleed', 6, 3, p.id); if (back && p.has('poison')) this.dot(v, 'poison', 6, 4, p.id); if (s.venom > 0) this.dot(v, 'poison', 7, 3, p.id);
    }
    if (last && from < 1 && heavy && s.chg > 0.6 && p.has('shock')) { const x = ex + fwdX(s.yaw) * 2, z = ez + fwdZ(s.yaw) * 2; this.ev({ k: 'boom', kind: 'shock', x, y: s.y, z, r: 2.6 }); this.areaHit(p, x, s.y, z, 2.6, 18, { type: 'holy', push: 5, stagger: 0.3, ability: true }); }
    if (from === 0 || last) this.breakNear(ex + fwdX(s.yaw) * 1.3, s.y + 0.5, ez + fwdZ(s.yaw) * 1.3, sw.reach * 0.55, 20, p.id);
  }
  private blocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number, slack: number) { const dx = bx - ax, dy = by - ay, dz = bz - az, m = Math.sqrt(dx * dx + dy * dy + dz * dz); if (m < 0.6) return false; const h = this.w.ray(ax, ay, az, dx / m, dy / m, dz / m, m - slack, 'sight'); return !!h; }
  private isBack(v: Unit, vyaw: number, dx: number, dz: number) { const m = hyp(dx, dz) || 1; if (v instanceof Mob && v.kind === 'mimic') return false; return (dx * fwdX(vyaw) + dz * fwdZ(vyaw)) / m > 0.45; }

  // ---------------------------------------------------------------- projectiles
  shoot(p: Player, kind: string, speed: number, g: number, r: number, dmg: number, o: Partial<Shot> & { yaw?: number; pitch?: number } = {}): Shot {
    const yaw = o.yaw ?? p.s.yaw, pitch = o.pitch ?? p.s.pitch, cp = Math.cos(pitch), fx = fwdX(yaw) * cp, fy = Math.sin(pitch), fz = fwdZ(yaw) * cp;
    const q: Shot = { id: this.id(), kind, x: p.s.x + fx * 0.35, y: this.eye(p) - 0.06 + fy * 0.35, z: p.s.z + fz * 0.35, vx: fx * speed, vy: fy * speed, vz: fz * speed, g, r, life: 2.4, dmg, src: p.id, team: p.team, lag: clamp(this.time - (p.last.rt || this.time), 0, 0.22), splash: 0, push: 2, stagger: 0.2, pierce: false, hit: new Set(), chg: 0, age: 0, head: true, air: !p.s.ground && p.s.air > 0.05, ...o };
    this.addShot(q); return q;
  }
  addShot(q: Shot) { this.shots.push(q); this.ev({ k: 'shot', id: q.id, kind: q.kind, x: q.x, y: q.y, z: q.z, v: [q.vx, q.vy, q.vz], g: q.g, r: q.r, src: q.src, t: this.time, chg: q.chg, life: q.life, seq: this.players.get(q.src)?.last.seq ?? 0 }); }
  private fireWeapon(p: Player, chg: number) {
    const c = CLASSES[p.j.cls];
    if (c.weapon === 'bow') { const k = clamp(chg, 0.2, 1); this.shoot(p, 'arrow', 24 + 34 * k, 7, 0.1, c.heavy.dmg * (0.28 + 0.72 * k * k), { chg: k, push: 1 + k * 3, stagger: k > 0.9 ? 0.32 : 0.08, pierce: k > 0.95 && p.has('pierce') }); if (k > 0.95 && p.has('deadeye')) this.shoot(p, 'arrow', 24 + 34 * k, 7, 0.1, c.heavy.dmg * 0.45, { yaw: p.s.yaw + 0.03, chg: k, push: 1, stagger: 0.08 }); if (k > 0.95 && p.has('triad')) for (const q of [-0.09, 0.09]) this.shoot(p, 'arrow', 24 + 34 * k, 7, 0.1, c.heavy.dmg * 0.34, { yaw: p.s.yaw + q, chg: 0.8, push: 1, stagger: 0.05 }); }
    else if (chg > 0) this.shoot(p, 'fireball', 17 + 5 * chg, 3, 0.26, c.heavy.dmg * (0.45 + 0.55 * chg), { chg, splash: (1.7 + 1.3 * chg) * (p.has('bigBall') ? 1.4 : 1), push: 7 * chg, stagger: 0.55 * chg, head: false });
    else { p.sparks++; this.shoot(p, 'ember', 27, 0, 0.16, c.light[0].dmg, { push: 1.5, stagger: 0.12, cold: p.has('winter') && p.sparks % 3 === 0 }); }
    if (p.s.veil > 0) p.s.veil = Math.min(p.s.veil, 0.05);
  }
  private stepShots(dt: number) {
    const keep: Shot[] = [];
    for (const q of this.shots) {
      let alive = true; const n = Math.max(1, Math.ceil((hyp(q.vx, q.vz) * dt) / 0.7));
      for (let i = 0; i < n && alive; i++) {
        const h = dt / n; q.vy -= q.g * h; const m = Math.sqrt(q.vx * q.vx + q.vy * q.vy + q.vz * q.vz) || 1, step = m * h, ux = q.vx / m, uy = q.vy / m, uz = q.vz / m; q.age += h;
        const wall = this.w.ray(q.x, q.y, q.z, ux, uy, uz, step + 0.05); const reach = wall ? wall.t : step; let best: Unit | null = null, bt = reach + 0.001;
        const src = this.players.get(q.src);
        for (const v of this.foes(q.team, q.src)) {
          if (q.hit.has(v.id)) continue; const e = v instanceof Mob || q.lag > 0.01 ? v.at(this.time - q.lag) : v; const rx = e.x - q.x, rz = e.z - q.z, rr = v.r + q.r; const along = clamp(rx * ux + rz * uz, 0, reach); const cx = q.x + ux * along - e.x, cz = q.z + uz * along - e.z, cy = q.y + uy * along - e.y;
          if (cx * cx + cz * cz < rr * rr && cy > -0.1 && cy < v.h + 0.12 && along < bt) { best = v; bt = along; }
        }
        if (best) {
          const x = q.x + ux * bt, y = q.y + uy * bt, z = q.z + uz * bt; const e = best.at(this.time - q.lag), head = q.head && best.h > 1.4 && y > e.y + best.h * 0.8; const back = this.isBack(best, e.yaw, ux, uz); q.hit.add(best.id);
          if (best instanceof Player && best.has('storm') && whirling(best.s, best.d)) { alive = false; this.ev({ k: 'pend', id: q.id, x, y, z, hit: 2, n: [-ux, 0, -uz] }); break; }
          this.shotHit(q, best, x, y, z, ux, uz, head, back, src); if (q.bounce) this.ricochet(q, x, y, z); if (q.kind === 'hook') { alive = false; this.ev({ k: 'pend', id: q.id, x, y, z, hit: 1, v: best.tow ? best.id : 0 }); break; }
          if (!q.pierce && best && !(best instanceof Player && best.s.inv > 0 && !q.splash)) { alive = false; this.ev({ k: 'pend', id: q.id, x, y, z, hit: 1, v: q.kind !== 'chain' || best.tow ? best.id : 0 }); break; }
        }
        if (wall && wall.t <= step + 0.05) { const x = q.x + ux * wall.t, y = q.y + uy * wall.t, z = q.z + uz * wall.t; if (wall.prop >= 0) this.hitProp(wall.prop, q.dmg, q.src, ux, uz); this.splash(q, x, y, z, src, null); this.ev({ k: 'pend', id: q.id, x, y, z, hit: 2, n: [wall.nx, wall.ny, wall.nz] }); alive = false; break; }
        q.x += ux * step; q.y += uy * step; q.z += uz * step;
      }
      if (alive && (q.life -= dt) <= 0) { alive = false; if (q.splash) this.splash(q, q.x, q.y, q.z, this.players.get(q.src), null); this.ev({ k: 'pend', id: q.id, x: q.x, y: q.y, z: q.z, hit: 0 }); }
      if (alive) keep.push(q);
    }
    this.shots = keep;
  }
  /** a thrown shield looks for the next face by itself */
  private ricochet(q: Shot, x: number, y: number, z: number) {
    let best: Unit | null = null, bd = 8.5; for (const v of this.foes(q.team, q.src)) { if (q.hit.has(v.id)) continue; const d = hyp(v.x - x, v.z - z); if (d < bd && Math.abs(v.y - y) < 4 && this.w.los(x, y, z, v.x, v.y + v.h * 0.6, v.z)) { bd = d; best = v; } }
    if (!best) return; const dx = best.x - x, dy = best.y + best.h * 0.6 - y, dz = best.z - z, m = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, sp = 24; this.addShot({ ...q, id: this.id(), x, y, z, vx: (dx / m) * sp, vy: (dy / m) * sp, vz: (dz / m) * sp, hit: new Set(q.hit), bounce: (q.bounce ?? 1) - 1, lag: 0, life: 0.6, age: 0 });
  }
  private shotHit(q: Shot, v: Unit, x: number, y: number, z: number, ux: number, uz: number, head: boolean, back: boolean, src?: Player) {
    if (q.splash) { this.splash(q, x, y, z, src, v); return; }
    const mob = !src ? this.mobs.get(q.src) : undefined; let n = q.dmg; const ab = q.kind === 'knife' || q.kind === 'hook' || q.kind === 'wave' || q.kind === 'volley' || q.kind === 'shield' || q.kind === 'spark';
    if (src) n = this.power(src, q.dmg, v, { weapon: !ab || q.kind === 'knife', ability: ab && q.kind !== 'knife', heavy: q.kind === 'arrow', head, back, air: !!q.air });
    const done = this.hit(src ?? mob ?? null, v, n, { x, y, z, dx: ux, dz: uz, push: q.push, stagger: q.stagger, head, back, type: q.kind === 'ember' || q.kind === 'orb' ? 'fire' : q.kind === 'soul' || q.kind === 'crest' ? 'hex' : 'pierce', heavy: q.chg > 0.95, crit: !!src && (!ab || q.kind === 'knife') && this.crit(!!q.air, true) });
    if (done && mob && v instanceof Player) { if (q.kind === 'chain') { this.snare(mob, v, 0.3); mob.cd = 0; } if (q.kind === 'soul') { v.s.slow = 1.6; v.s.slowK = 0.35; } this.touch(mob, v, n); }
    if (!done || !src) { if (done && q.kind === 'hex' && v instanceof Player) { v.s.slow = 2.2; v.s.slowK = 0.4; } return; }
    if (q.kind === 'ember' && src.has('burn')) this.dot(v, 'burn', 5, 3, src.id);
    if (q.cold) { if (v instanceof Player) { v.s.slow = Math.max(v.s.slow, 2); v.s.slowK = Math.max(v.s.slowK, 0.5); } else { (v as Mob).slow = Math.max((v as Mob).slow, 2); (v as Mob).slowK = Math.max((v as Mob).slowK, 0.5); } this.ev({ k: 'boom', kind: 'frost', x, y, z, r: 0.8 }); }
    if (q.kind === 'fan') this.dot(v, 'bleed', 5, 3, src.id); if (q.kind === 'knife' && src.s.venom > 0) this.dot(v, 'poison', 7, 3, src.id);
    if (head && src.has('markHead')) { v.mark = 5; this.ev({ k: 'mark', id: v.id, x: v.x, z: v.z }); }
    if (q.kind === 'hook') { if (src.has('bloodHook')) this.healP(src, 18); this.snare(src, v, 0.45); }
  }
  private splash(q: Shot, x: number, y: number, z: number, src: Player | undefined, direct: Unit | null) {
    if (!q.splash) return; const R = q.splash, crit = !!src && q.kind === 'fireball' && this.crit(!!q.air, true); this.ev({ k: 'boom', kind: q.kind, x, y, z, r: R, chg: q.chg });
    for (const v of this.foes(q.kind === 'bomb' ? -2 : q.team, q.kind === 'bomb' ? 0 : q.src)) {
      if (q.kind === 'bomb' && v instanceof Player && v.team === q.team && v.id !== q.src) continue;
      const e = v instanceof Player ? v : v.at(this.time - q.lag), dx = e.x - x, dz = e.z - z, dy = e.y + v.h * 0.5 - y, m = Math.sqrt(dx * dx + dz * dz + dy * dy); if (v !== direct && m - v.r > R) continue; if (v !== direct && this.blocked(x, y + 0.15, z, e.x, e.y + v.h * 0.6, e.z, v.r)) continue;
      const fall = v === direct ? 1 : lerp(1, 0.45, clamp(m / R, 0, 1)), hm = hyp(dx, dz) || 1; let n = q.dmg * fall; if (v.id === q.src) n *= 0.5;
      if (src) n = q.kind === 'fireball' ? this.power(src, n, v, { weapon: true, heavy: true, air: !!q.air }) : this.power(src, n, v, { ability: true });
      const ok = this.hit(src ?? this.mobs.get(q.src) ?? null, v, n, { x: e.x - (dx / hm) * v.r, y: clamp(y, e.y + 0.3, e.y + v.h), z: e.z - (dz / hm) * v.r, dx: dx / hm, dz: dz / hm, push: q.push * fall, stagger: q.stagger, type: q.kind === 'frost' ? 'frost' : 'fire', area: true, crit });
      if (ok && q.kind === 'frost') { const T = src?.has('bigFrost') ? 2.6 : 1.6; if (v instanceof Player) { v.s.root = T; } else if (!isBoss(v as Mob)) (v as Mob).root = T * 1.3; else { (v as Mob).slow = 3; (v as Mob).slowK = 0.4; } }
      if (ok && q.kind === 'fireball' && src?.has('burn')) this.dot(v, 'burn', 5, 3, src.id);
    }
    if (q.kind === 'fireball' && q.chg > 0.95 && src?.has('dragon')) this.zone({ kind: 'fire', x, y: this.floorNear(x, y, z), z, r: 2.4, delay: 0.1, life: 4, dmg: 7, src: src.id, team: src.team });
    if (q.kind === 'oil') this.zone({ kind: 'fire', x, y: this.floorNear(x, y, z), z, r: 2.7, delay: 0.1, life: 6, dmg: 7, src: q.src, team: -2 });
    if (q.kind === 'bile') { const f = this.floorNear(x, y, z); this.zone({ kind: 'acid', x, y: f, z, r: 1.25, delay: 0.05, life: 3.6, dmg: 5, src: q.src, team: -1 }); }
    this.breakNear(x, y, z, R, q.dmg, q.src);
  }
  /** what the mark of an elite adds to its blows */
  private touch(m: Mob, p: Player, n: number) { if (m.trait === 1) this.dot(p, 'burn', 4, 2.4, m.id); if (m.trait === 2) { p.s.slow = Math.max(p.s.slow, 1.8); p.s.slowK = Math.max(p.s.slowK, 0.38); } if (m.trait === 3) m.hp = Math.min(m.hpMax, m.hp + n * 1.6); if (m.trait === 6) this.ev({ k: 'fx', n: 'zap', id: p.id, x: p.x, y: p.y + 1, z: p.z }); }

  // ---------------------------------------------------------------- abilities
  private cone(p: Player, reach: number, arc: number, f: (v: Unit, dx: number, dz: number, m: number, q: Hist) => void) { for (const v of this.foes(p.team, p.id)) { const q = v.at(p.last.rt || this.time), dx = q.x - p.s.x, dz = q.z - p.s.z, m = hyp(dx, dz) || 0.01; if (m - v.r > reach || Math.abs(q.y - p.s.y) > 2.2) continue; if (arc < 3.1 && m > 0.7 && Math.abs(wrapAngle(yawTo(dx, dz) - p.s.yaw)) > arc) continue; if (this.blocked(p.s.x, p.s.y + 1.2, p.s.z, q.x, q.y + v.h * 0.6, q.z, v.r)) continue; f(v, dx / m, dz / m, m, q); } }
  private alt(p: Player) {
    const cls = p.j.cls; if (p.s.veil > 0 && cls !== 'shade') this.unveil(p);
    if (cls === 'shade') { if (p.has('ricochet')) for (let i = -1; i <= 1; i++) this.shoot(p, 'knife', 34, 4, 0.1, i ? 9 : 17, { yaw: p.s.yaw + i * 0.08, push: 1, stagger: 0.1 }); else this.shoot(p, 'knife', 34, 4, 0.1, 17, { push: 1, stagger: 0.1 }); }
    else if (cls === 'hexer') { this.ev({ k: 'fx', n: 'flash', id: p.id, x: p.s.x, y: p.s.y, z: p.s.z, yaw: p.s.yaw }); this.cone(p, 4.2, 0.85, (v, dx, dz, m, q) => { this.hit(p, v, this.power(p, 14, v, { ability: true }), { x: q.x - dx * v.r, y: q.y + 1.1, z: q.z - dz * v.r, dx, dz, push: 13 - m * 1.2, stagger: 0.35, type: 'fire', area: true }); if (p.has('burn')) this.dot(v, 'burn', 5, 3, p.id); }); this.breakNear(p.s.x + fwdX(p.s.yaw) * 2, p.s.y + 0.5, p.s.z + fwdZ(p.s.yaw) * 2, 2, 20, p.id); }
    else if (cls === 'hunter') { this.ev({ k: 'fx', n: 'kick', id: p.id, x: p.s.x, y: p.s.y, z: p.s.z, yaw: p.s.yaw }); let one = false; this.cone(p, 2.2, 0.7, (v, dx, dz, _m, q) => { if (one) return; one = true; this.hit(p, v, this.power(p, 10, v, { weapon: true }), { x: q.x - dx * v.r, y: q.y + 1, z: q.z - dz * v.r, dx, dz, push: 14.5, stagger: 0.45, type: 'blunt', melee: true }); }); this.breakNear(p.s.x + fwdX(p.s.yaw), p.s.y + 0.5, p.s.z + fwdZ(p.s.yaw), 1.2, 20, p.id); }
  }
  /** where a ground-targeted ability lands: what the crosshair touches, at most `max` metres away */
  aim(p: Player, max: number): { x: number; y: number; z: number } { return aimPoint(this.w, p.s, max); }
  private ability(p: Player, slot: number) {
    const s = p.s, fx = fwdX(s.yaw), fz = fwdZ(s.yaw); this.ev({ k: 'fire', id: p.id, slot, alt: p.d.kit[slot], x: s.x, y: s.y, z: s.z, yaw: s.yaw });
    switch (p.d.ab[slot].icon) {
      case 'bash': p.hitSet.clear(); break; // the charge itself hits in trickle()
      case 'toll': { s.ward = Math.max(s.ward, p.has('bellAlly') ? 70 : 35); if (p.has('bellAlly')) for (const q of this.players.values()) if (q !== p && q.alive && q.team === p.team && hyp(q.x - p.x, q.z - p.z) < 8) q.s.ward = Math.max(q.s.ward, 70); this.cone(p, 6, 9, (v, dx, dz, _m, q) => { this.hit(p, v, this.power(p, 10, v, { ability: true }), { x: q.x, y: q.y + 1, z: q.z, dx, dz, push: 3, stagger: 0.25, type: 'holy', area: true }); if (v instanceof Player) { v.s.slow = 3; v.s.slowK = 0.45; } else { (v as Mob).slow = 3; (v as Mob).slowK = 0.45; } }); break; }
      case 'smite': { const R = 4.4 * (p.has('quake') ? 1.4 : 1); if (p.has('quake')) s.cd0 = 0; this.ev({ k: 'boom', kind: 'smite', x: s.x + fx, y: s.y, z: s.z + fz, r: R }); this.areaHit(p, s.x + fx, s.y, s.z + fz, R, 60, { type: 'holy', push: 8, stagger: 1.15, ability: true, stun: true }); break; }
      case 'hook': this.shoot(p, 'hook', 36, 0, 0.3, 14, { life: 14 / 36, push: 0, stagger: 0.5, head: false }); break;
      case 'rage': s.rage = 6; break;
      case 'whirl': p.spinHits.clear(); break;
      case 'veil': s.veil = 5 + (p.has('veilSpeed') ? 2 : 0); break;
      case 'fan': p.volley = 2; p.volleyT = 0; break;
      case 'frost': this.shoot(p, 'frost', 21, 2, 0.24, 18, { splash: p.has('bigFrost') ? 3.6 : 2.7, push: 0, stagger: 0.1, head: false }); break;
      case 'wall': { const q = this.aim(p, 9); this.zone({ kind: 'firewall', x: q.x, y: q.y, z: q.z, yaw: s.yaw, r: 0.75, hx: 3.4, delay: 0.25, life: 5, dmg: 7, src: p.id, team: p.team }); break; }
      case 'meteor': { const q = this.aim(p, 24); this.zone({ kind: 'meteor', x: q.x, y: q.y, z: q.z, r: 4.6, delay: 1.05, life: 0.1, dmg: 90, src: p.id, team: p.team }); if (p.has('meteorTwin')) for (let i = 0; i < 2; i++) { const a = this.rng.next() * TAU; this.zone({ kind: 'meteor', x: q.x + Math.cos(a) * 3.6, y: q.y, z: q.z + Math.sin(a) * 3.6, r: 2.8, delay: 1.5 + i * 0.4, life: 0.1, dmg: 40, src: p.id, team: p.team }); } break; }
      case 'leap': if (p.has('leapVolley')) for (let i = -1; i <= 1; i++) this.shoot(p, 'volley', 42, 6, 0.1, 16, { yaw: s.yaw + i * 0.09, push: 2, chg: 0.7 }); break;
      case 'trap': { const mine = this.zones.filter((z) => z.kind === 'trap' && z.src === p.id), cap = p.has('trapTwo') ? 4 : 2; while (mine.length >= cap) { const z = mine.shift()!; z.life = 0; } const x = s.x + fx * 0.9, z = s.z + fz * 0.9, y = this.w.floorAt(x, z); const ok = y > s.y - 1.5 && y < s.y + 0.6; this.zone({ kind: 'trap', x: ok ? x : s.x, y: ok ? y : s.y, z: ok ? z : s.z, r: 0.8, delay: 0.5, life: 75, dmg: 26, src: p.id, team: p.team }); break; }
      case 'rain': { const q = this.aim(p, 26); this.zone({ kind: 'rain', x: q.x, y: q.y, z: q.z, r: 4.4, delay: 0.55, life: 3.5, dmg: 8, src: p.id, team: p.team }); break; }
      // ---- the second choices
      case 'throw': this.shoot(p, 'shield', 26, 0, 0.32, 24, { life: 0.8, push: 5, stagger: 0.45, head: false, bounce: 2 }); break;
      case 'chains': { let n = 0; this.cone(p, 7, 9, (v, dx, dz, m, q) => { n++; this.hit(p, v, this.power(p, 9, v, { ability: true }), { x: q.x, y: q.y + 1, z: q.z, dx, dz, push: 0, stagger: 0.4, type: 'holy', area: true }); this.pull(p, v, m); }); s.ward = Math.max(s.ward, Math.min(60, n * 12)); break; }
      case 'hallow': this.zone({ kind: 'hallow', x: s.x, y: s.y, z: s.z, r: 4.4, delay: 0.25, life: 7, dmg: 6, src: p.id, team: p.team }); break;
      case 'roar': { let n = 0; this.ev({ k: 'fx', n: 'roar', id: p.id, x: s.x, y: s.y, z: s.z }); this.cone(p, 6.5, 9, (v, dx, dz, _m, q) => { n++; this.hit(p, v, this.power(p, 8, v, { ability: true }), { x: q.x, y: q.y + 1, z: q.z, dx, dz, push: 5, stagger: 0.75, type: 'blunt', area: true, stun: true }); if (v instanceof Mob) this.stagger(v, 0.95); }); s.ward = Math.max(s.ward, Math.min(70, n * 14)); break; }
      case 'behead': { let killed = false; this.cone(p, 3.2, 0.6, (v, dx, dz, _m, q) => { const hp = v instanceof Player ? v.s.hp / v.d.hpMax : (v as Mob).hp / (v as Mob).hpMax; this.hit(p, v, this.power(p, 95 * (hp < 0.34 ? 1.5 : 1), v, { ability: true }), { x: q.x - dx * v.r, y: q.y + v.h * 0.75, z: q.z - dz * v.r, dx, dz, push: 6, stagger: 0.8, type: 'cut', melee: true, heavy: true }); if (v.dead) killed = true; }); if (killed) s.cd2 *= 0.5; this.breakNear(s.x + fx * 1.6, s.y + 0.5, s.z + fz * 1.6, 1.8, 60, p.id); break; }
      case 'smoke': this.zone({ kind: 'smoke', x: s.x, y: s.y, z: s.z, r: 3.8, delay: 0.05, life: 6, dmg: 0, src: p.id, team: p.team }); s.veil = Math.max(s.veil, 0.3); break;
      case 'venom': s.venom = 8; break;
      case 'doom': { let best: Unit | null = null, bs = 0.2; for (const v of this.foes(p.team, p.id)) { const q = v.at(p.last.rt || this.time), dx = q.x - s.x, dz = q.z - s.z, m = hyp(dx, dz); if (m > 18 || (m > 1.5 && this.blocked(s.x, this.eye(p), s.z, q.x, q.y + v.h * 0.6, q.z, v.r))) continue; const a = Math.abs(wrapAngle(yawTo(dx, dz) - s.yaw)) - v.r / Math.max(1, m); if (a < bs) { bs = a; best = v; } } if (best) { best.doom = { t: 4, src: p.id, sum: 0 }; this.ev({ k: 'doom', id: best.id, x: best.x, z: best.z, s: 1 }); } else { s.cd2 = Math.min(s.cd2, 1.5); this.tell(p, { k: 'toast', n: 'noaim' }); } break; }
      case 'bolt': this.bolt(p); break;
      case 'inferno': this.zone({ kind: 'inferno', x: s.x, y: s.y, z: s.z, r: 3.3, delay: 0, life: 5, dmg: 11, src: p.id, team: p.team }); break;
      case 'blast': this.shoot(p, 'blast', 44, 6, 0.14, 42, { splash: 3, push: 7, stagger: 0.4, head: false, chg: 1 }); break;
    }
  }
  private pull(p: Player, v: Unit, m: number) { const dx = p.s.x - v.x, dz = p.s.z - v.z, q = hyp(dx, dz) || 1, k = clamp((m - 1.5) * 7, 0, 46); if (v instanceof Player) { v.s.kx = (dx / q) * k; v.s.kz = (dz / q) * k; } else if (!heavyMob(v as Mob)) { (v as Mob).kx = (dx / q) * k; (v as Mob).kz = (dz / q) * k; } }
  /** lightning takes the target nearest to the crosshair and hops on */
  private bolt(p: Player) {
    const s = p.s; let from = { x: s.x + fwdX(s.yaw) * 0.6, y: this.eye(p) - 0.25, z: s.z + fwdZ(s.yaw) * 0.6 }; const pts: number[][] = [[from.x, from.y, from.z]], seen = new Set<number>(); let dmg = 26;
    for (let i = 0; i < 4; i++) {
      let best: Unit | null = null, bs = i ? 7 : 0.3; for (const v of this.foes(p.team, p.id)) { if (seen.has(v.id)) continue; const q = v.at(p.last.rt || this.time), dx = q.x - from.x, dz = q.z - from.z, m = hyp(dx, dz); if (m > (i ? 7 : 19) || Math.abs(q.y - from.y) > 6 || !this.w.los(from.x, from.y, from.z, q.x, q.y + v.h * 0.6, q.z)) continue; const a = i ? m : Math.abs(wrapAngle(yawTo(dx, dz) - s.yaw)) - v.r / Math.max(1, m); if (a < bs) { bs = a; best = v; } }
      if (!best) break; seen.add(best.id); const to = { x: best.x, y: best.y + best.h * 0.6, z: best.z }, dx = to.x - from.x, dz = to.z - from.z, m = hyp(dx, dz) || 1; pts.push([to.x, to.y, to.z]); this.hit(p, best, this.power(p, dmg, best, { ability: true }), { x: to.x, y: to.y, z: to.z, dx: dx / m, dz: dz / m, push: 2, stagger: 0.32, type: 'holy', area: true }); dmg *= 0.82; from = to;
    }
    if (pts.length === 1) { const a = this.aim(p, 16); pts.push([a.x, a.y + 0.6, a.z]); } this.ev({ k: 'bolt', id: p.id, x: s.x, z: s.z, p: pts });
  }
  floorNear(x: number, y: number, z: number) { const f = this.w.floorAt(x, z); return f > 40 ? y : f; }
  /** letting the spin go throws everyone around away */
  private whirlEnd(p: Player) {
    const s = p.s; this.ev({ k: 'fx', n: 'whirlend', id: p.id, x: s.x, y: s.y, z: s.z }); this.cone(p, 3.2 * (p.has('bigSpin') ? 1.3 : 1), 9, (v, dx, dz, _m, q) => this.hit(p, v, this.power(p, 26, v, { weapon: true }), { x: q.x - dx * v.r, y: q.y + 1.1, z: q.z - dz * v.r, dx, dz, push: 9, stagger: 0.5, type: 'cut', melee: true, area: true }));
  }
  private whirl(p: Player, t: number) {
    // faster with every turn: the gap between two bites of the axe shrinks as the spin goes on
    const gap = lerp(0.46, 0.3, clamp(t / 2.6, 0, 1));
    const R = 2.9 * (p.has('bigSpin') ? 1.3 : 1);
    if (p.has('bigSpin')) this.cone(p, 6, 9, (v, dx, dz, m) => { if (m > 1.8) { if (v instanceof Player) { v.s.kx -= dx * 0.35; v.s.kz -= dz * 0.35; } else if (!isBoss(v as Mob)) { (v as Mob).kx -= dx * 0.4; (v as Mob).kz -= dz * 0.4; } } });
    this.cone(p, R, 9, (v, dx, dz, _m, q) => { if (this.time - (p.spinHits.get(v.id) ?? -9) < gap) return; p.spinHits.set(v.id, this.time); this.hit(p, v, this.power(p, 14, v, { weapon: true }), { x: q.x - dx * v.r, y: q.y + 1.1, z: q.z - dz * v.r, dx, dz, push: 1.2, stagger: 0.18, type: 'cut', melee: true, area: true }); });
    if (this.tick % 8 === 0) this.breakNear(p.s.x, p.s.y + 0.5, p.s.z, 2.4, 20, p.id);
  }
  /** per-tick upkeep of things that hang on a player */
  private trickle(p: Player, dt: number) {
    const s = p.s;
    if (p.d.ab[0].icon === 'bash' && s.act === A.Q && s.t > 0.1 && s.t < 0.42) this.cone(p, 1.7, 0.9, (v, dx, dz, _m, q) => {
      if (p.hitSet.size) return; p.hitSet.add(v.id); let k = 1, st = 0.85;
      if (p.has('bashWall')) { const w = this.w.ray(q.x, q.y + 0.9, q.z, dx, 0, dz, 2.6); if (w) { k = 2; st = 1.5; this.ev({ k: 'fx', n: 'wallbash', x: q.x + dx * w.t, y: q.y + 1, z: q.z + dz * w.t }); } }
      this.hit(p, v, this.power(p, 22 * k, v, { ability: true }), { x: q.x - dx * v.r, y: q.y + 1.1, z: q.z - dz * v.r, dx, dz, push: 13, stagger: st, type: 'blunt', melee: true, heavy: true, stun: true }); s.t = Math.max(s.t, 0.4);
    });
    if (dashing(s) && p.has('dashCut')) this.cone(p, 0.9, 9, (v, dx, dz, _m, q) => { if (p.dashHits.has(v.id)) return; p.dashHits.add(v.id); this.hit(p, v, this.power(p, 16, v, { ability: true }), { x: q.x, y: q.y + 1.1, z: q.z, dx, dz, push: 0, stagger: 0.1, type: 'cut' }); });
    if (p.volley > 0 && (p.volleyT -= dt) <= 0) { p.volleyT = 0.24; p.volley--; const n = 7; for (let i = 0; i < n; i++) this.shoot(p, 'fan', 30, 3, 0.12, 17, { yaw: s.yaw + ((i - (n - 1) / 2) / n) * 1.15, push: 1, stagger: 0.1, life: 0.9 }); }
    if (p.heal > 0) { const n = Math.min(p.heal, 15 * dt); p.heal -= n; this.healP(p, n, true); }
    // a breather outside of combat mends the worst of it, but never the whole
    if (this.time - p.hurtT > 7 && this.time - p.lastHurt > 7 && s.hp < p.d.hpMax * 0.6) s.hp = Math.min(p.d.hpMax * 0.6, s.hp + 3.2 * dt);
    if (p.proof > 0) p.proof -= dt; if (p.mark > 0) p.mark -= dt;
    const k = this.w.kindAt(s.x, s.z), fl = this.w.floorAt(s.x, s.z);
    if (k === K.LAVA && s.y < fl + 0.25) { s.slow = 0.3; s.slowK = 0.4; if ((p.hotT -= dt) <= 0) { p.hotT = 0.4; this.hurtPlayer(p, 11, { type: 'fire', cause: 'fire', src: this.time - p.hurtT < 5 ? p.hurtBy : 0 }); this.dot(p, 'burn', 5, 1.6, 0); } }
    if (k === K.WATER && s.y < fl + 0.2 && s.slow <= 0) { s.slow = 0.12; s.slowK = 0.18; }
    if (s.ward > 0) s.ward = Math.max(0, s.ward - dt * 2.2);
  }
  areaHit(src: Player | Mob, x: number, y: number, z: number, R: number, dmg: number, o: { type: string; push: number; stagger: number; ability?: boolean; heavy?: boolean; stun?: boolean }) {
    const team = src instanceof Player ? src.team : -1;
    for (const v of this.foes(team, src.id)) { const e = src instanceof Player ? v.at(src.last.rt || this.time) : v; const dx = e.x - x, dz = e.z - z, m = hyp(dx, dz); if (m - v.r > R || Math.abs(e.y - y) > 2.4) continue; if (m > 1 && this.blocked(x, y + 0.9, z, e.x, e.y + v.h * 0.6, e.z, v.r)) continue; const k = lerp(1, 0.6, clamp(m / R, 0, 1)); const n = src instanceof Player ? this.power(src, dmg * k, v, { ability: o.ability }) : dmg * k; this.hit(src, v, n, { x: e.x, y: e.y + 1, z: e.z, dx: dx / (m || 1), dz: dz / (m || 1), push: o.push, stagger: o.stagger, type: o.type, area: true, heavy: o.heavy, stun: o.stun }); }
    this.breakNear(x, y + 0.4, z, R * 0.9, dmg, src.id);
  }

  // ---------------------------------------------------------------- damage
  /** returns false when the blow was dodged, parried or fully stopped */
  hit(src: Player | Mob | null, v: Unit, n: number, o: { x: number; y: number; z: number; dx: number; dz: number; push: number; stagger: number; head?: boolean; back?: boolean; heavy?: boolean; type: string; melee?: boolean; area?: boolean; cause?: Cause; /** an ability whose whole point is to stun: it breaks even a steady attack */ stun?: boolean; crit?: boolean }): boolean {
    if (v.dead) return false; if (o.crit) n *= CRIT.mult; if (v.mark > 0) n *= 1.2; if (this.omen === 'glass') n *= 1.33;
    if (v instanceof Player) {
      const s = v.s; if (!v.alive) return false; if (v.j.bot && (src instanceof Mob || (src instanceof Player && src.j.bot))) n *= 0.5; // bots read telegraphs worse than people do
      if (s.inv > 0) { if (v.has('evade') && s.evade < 2.5) s.evade = 3; this.ev({ k: 'dodge', id: v.id, x: v.x, y: v.y, z: v.z }); return false; }
      const facing = -(o.dx * fwdX(s.yaw) + o.dz * fwdZ(s.yaw));
      if (isBlocking(s) && (facing > 0.25 || v.has('fortress')) && o.type !== 'gloom') {
        if (isParrying(s) && !o.area) {
          s.stam = v.has('parryHeal') ? v.d.stamMax : Math.min(v.d.stamMax, s.stam + 25); s.parried = 0.5; if (v.has('parryHeal')) this.healP(v, 12); if (v.has('riposte')) s.riposte = 3;
          this.ev({ k: 'parry', id: v.id, a: src?.id ?? 0, x: o.x, y: o.y, z: o.z }); v.tally.parry = (v.tally.parry ?? 0) + 1;
          if (src instanceof Player && o.melee) { src.s.stun = Math.max(src.s.stun, 0.95 * (1 - src.d.poise * 0.5)); src.s.kx -= o.dx * 5; src.s.kz -= o.dz * 5; } else if (src instanceof Mob && o.melee) this.stagger(src, isBoss(src) ? 1.6 : 1.5, true);
          return false;
        }
        const g = CLASSES[v.j.cls].alt.guard ?? 0; const soak = o.area ? g * 0.6 : g; const cost = n * (0.42 + (o.heavy ? 0.25 : 0)) * (g < 1 ? 1.15 : 1); s.stam -= cost; s.delay = 0.7; s.kx += o.dx * o.push * 0.35; s.kz += o.dz * o.push * 0.35;
        this.ev({ k: 'block', id: v.id, a: src?.id ?? 0, x: o.x, y: o.y, z: o.z, h: o.heavy ? 1 : 0 });
        if (s.stam <= 0) { s.stam = 0; s.stun = 1.1 * (1 - v.d.poise); this.ev({ k: 'break', id: v.id, x: o.x, y: o.y, z: o.z }); n *= 0.6; } else { n *= 1 - soak; if (n < 0.5) return false; o.push *= 0.3; o.stagger = 0; }
      }
      if (v.has('cooper') && o.type === 'fire') n *= 0.5; if (v.has('martyr') && s.hp < v.d.hpMax * 0.35) n *= 0.75;
      if (o.melee && src && v.has('thorns')) { if (src instanceof Mob) this.hit(v, src, 9, { x: src.x, y: src.y + 1, z: src.z, dx: -o.dx, dz: -o.dz, push: 0, stagger: 0, type: 'pierce' }); else this.hurtPlayer(src, 9, { type: 'pierce', src: v.id, cause: 'player' }); }
      if (o.melee && src instanceof Mob && v.has('icearmor') && this.time - v.iceT > 4) { v.iceT = this.time; if (!isBoss(src)) src.root = Math.max(src.root, 1.4); this.ev({ k: 'boom', kind: 'frost', x: src.x, y: src.y + 0.6, z: src.z, r: 1.4 }); } else if (o.melee && src instanceof Player && v.has('icearmor') && this.time - v.iceT > 4) { v.iceT = this.time; src.s.root = Math.max(src.s.root, 0.9); }
      const armored = v.has('unstop') && (s.act === A.HEAVY || s.act === A.CHARGE), steady = !o.stun && this.steady(v, !!o.heavy); if (armored) n *= 0.75; const st = o.stagger * (1 - v.d.poise) * (armored || steady || s.act === A.R ? 0 : 1);
      // a light shove does not move the swing off its target either; kicks, blasts and the like still throw
      const push = o.push * (1 - v.d.poise * 0.6) * (steady && CLASSES[v.j.cls].firm && o.push < 9 ? 0.4 : 1);
      if (st > 0.16) s.stun = Math.max(s.stun, Math.min(st, 1.6)); s.kx += o.dx * push; s.kz += o.dz * push; if (o.push > 9 && s.ground) { s.vy = 2.6; s.ground = 0; }
      this.hurtPlayer(v, n, { type: o.type, src: src?.id ?? 0, cause: o.cause ?? (src instanceof Player ? 'player' : 'monster'), x: o.x, y: o.y, z: o.z, head: o.head, back: o.back, heavy: o.heavy, crit: o.crit, dx: o.dx, dz: o.dz });
      if (src instanceof Player && src.alive) { if (o.heavy && o.melee && src.has('dawn')) this.healP(src, 8); if (!v.alive && o.back && src.has('assassin')) src.s.veil = Math.max(src.s.veil, 2.5); } return true;
    }
    const m = v as Mob, c = MONSTERS[m.kind]; if (m.act === M.SPAWN && m.t < 0.4) return false;
    if (isStatue(m)) { n *= 0.4; wake(this, m, src instanceof Player ? src : undefined); }
    // the shield-bearer hides behind his board unless he swings; heavy blows and explosions break it
    if (m.kind === 'shield' && !o.area && o.type !== 'fall' && this.guarded(m) && -(o.dx * fwdX(m.yaw) + o.dz * fwdZ(m.yaw)) > 0.3) { m.poise -= n * (o.heavy ? 1.7 : 0.4); this.ev({ k: 'block', id: m.id, a: src?.id ?? 0, x: o.x, y: o.y, z: o.z, h: o.heavy ? 1 : 0, m: 1 }); if (src instanceof Player) { m.target ||= src.id; m.see = this.time; m.awake = true; } if (m.poise > 0) { n *= 0.12; o = { ...o, push: o.push * 0.3, stagger: 0 }; } else { m.poise = c.poise * (m.elite ? 1.6 : 1); this.ev({ k: 'break', id: m.id, by: src?.id ?? 0, x: o.x, y: o.y, z: o.z }); this.stagger(m, 1.7, true); n *= 0.6; } }
    if (m.ward > 0) { m.wardT = this.time; const w = Math.min(m.ward, n * (o.heavy ? 3 : 1)); m.ward -= w; if (m.ward <= 0.5) { m.ward = 0; this.ev({ k: 'fx', n: 'wardbreak', id: m.id, x: m.x, y: m.y, z: m.z }); this.stagger(m, 1); } n = Math.max(0, n - w); if (n < 0.5) { this.ev({ k: 'hit', v: m.id, a: src?.id ?? 0, d: Math.round(w), x: o.x, y: o.y, z: o.z, ty: o.type, f: 64, dx: o.dx, dz: o.dz }); if (src instanceof Player) { m.target ||= src.id; m.see = this.time; m.awake = true; } return true; } } else if (m.trait === 5) m.wardT = this.time;
    if (isBoss(m) && m.act === M.RITE && m.kind !== 'abbess') n *= 0.35; if (m.kind === 'abbess' && this.censers(m)) { n *= 0.25; this.ev({ k: 'fx', n: 'veiled', id: m.id, x: o.x, y: o.y, z: o.z }); }
    let done = n * (1 - reduction(c.armor)); if (m.stag > 0 && heavyMob(m)) { done *= 1.25; n *= 1.25; } done = Math.min(m.hp, done); m.hp -= n * (1 - reduction(c.armor));
    if (m.doom && src && m.doom.src === src.id) m.doom.sum += done;
    if (src instanceof Player && o.heavy && o.melee && src.has('guillotine') && !isBoss(m) && m.hp > 0 && m.hp < m.hpMax * 0.2) m.hp = 0;
    if (src instanceof Player && o.heavy && o.melee && src.has('dawn')) this.healP(src, 8);
    if (src instanceof Player) { src.damage += done; if (src.d.steal || src.s.rage > 0) this.healP(src, done * (src.d.steal + (src.s.rage > 0 ? 0.2 : 0)) * 0.7, true); m.hitBy.set(src.id, (m.hitBy.get(src.id) ?? 0) + done); if (!m.target || this.rng.chance(0.35)) m.target = src.id; m.see = this.time; m.awake = true; }
    const heft = isBoss(m) || m.kind === 'censer' ? 0 : heavyMob(m) ? 0.35 : m.elite ? 0.6 : 1; m.kx += o.dx * o.push * heft; m.kz += o.dz * o.push * heft; if (o.push * heft > 9) { m.vy = 2.8; m.ground = false; }
    m.poise -= n * (o.heavy ? 1.5 : 1) * (o.stagger > 0.3 ? 1.3 : 1); if (m.poise <= 0 && !isBoss(m) && m.kind !== 'censer') { this.stagger(m, Math.max(0.42, o.stagger)); m.poise = c.poise * (m.elite ? 1.6 : 1); }
    this.ev({ k: 'hit', v: m.id, a: src?.id ?? 0, d: Math.round(n * (1 - reduction(c.armor))), x: o.x, y: o.y, z: o.z, ty: o.type, f: (o.head ? 1 : 0) | (o.back ? 2 : 0) | (o.heavy ? 4 : 0) | (m.hp <= 0 ? 32 : 0) | (o.crit ? 128 : 0), dx: o.dx, dz: o.dz });
    if (m.hp <= 0) { this.killMob(m, src instanceof Player ? src : null); if (o.back && src instanceof Player && src.has('assassin')) src.s.veil = Math.max(src.s.veil, 2.5); } return true;
  }
  /** an attack once begun is carried through: warriors shrug off every blow, the others all but the heavy ones */
  private steady(v: Player, heavy: boolean) { return (busy(v.s) || v.s.dash > 0) && (!!CLASSES[v.j.cls].firm || !heavy); }
  private guarded(m: Mob) { return m.stag <= 0 && m.root <= 0 && (m.act === M.IDLE || m.act === M.WALK || m.act === M.ALERT || ((m.act === M.ATK1 || m.act === M.ATK2) && m.t < MATK.shield[m.atk]?.wind * 0.55)); }
  censers(m: Mob) { let n = 0; for (const o of this.mobs.values()) if (o.kind === 'censer' && !o.dead && hyp(o.x - m.x, o.z - m.z) < 26) n++; return n; }
  /** takes back the warnings of a blow that will not come */
  hush(m: Mob) { for (const z of [...this.zones]) if (z.src === m.id && z.t < z.delay && (z.kind === 'mark' || z.kind === 'cone' || z.kind === 'lane' || z.kind === 'knell' || z.kind === 'sector' || z.kind === 'erupt')) { this.zones.splice(this.zones.indexOf(z), 1); this.ev({ k: 'zend', id: z.id, x: z.x, z: z.z }); } for (const z of this.zones) if (z.src === m.id && z.kind === 'beams') z.life = 0; }
  /** something climbs out of the floor */
  rise(kind: MonsterKind, x: number, z: number, yaw: number, target = 0): Mob { const o = this.spawn(kind, x, this.w.floorAt(x, z), z, yaw); o.act = M.SPAWN; o.awake = true; o.target = target; o.see = this.time; this.ev({ k: 'fx', n: 'rise', x, y: o.y, z }); return o; }
  graves: { x: number; y: number; z: number; kind: MonsterKind; t: number }[] = [];
  /** the shepherd calls back whoever fell nearby; without graves he digs up plain bones */
  raise(m: Mob, n: number) {
    this.graves = this.graves.filter((g) => this.time - g.t < 40); const near = this.graves.filter((g) => hyp(g.x - m.x, g.z - m.z) < 14 && this.w.navOpen(g.x, g.z)).sort((a, b) => hyp(a.x - m.x, a.z - m.z) - hyp(b.x - m.x, b.z - m.z)).slice(0, n); this.ev({ k: 'fx', n: 'raise', id: m.id, x: m.x, y: m.y, z: m.z });
    for (const g of near) { this.graves.splice(this.graves.indexOf(g), 1); const o = this.rise(g.kind, g.x, g.z, m.yaw, m.target); o.lord = m.id; o.hp = o.hpMax * 0.65; }
    for (let i = near.length, k = 0; i < Math.min(n, 1) && k < 12; k++) { const a = this.rng.next() * TAU, x = m.x + Math.cos(a) * 2.4, z = m.z + Math.sin(a) * 2.4; if (!this.w.navOpen(x, z) || Math.abs(this.w.floorAt(x, z) - m.y) > 1) continue; this.rise('skeleton', x, z, m.yaw, m.target).lord = m.id; i++; }
  }
  /** the abbess lights new censers: while they burn, she is almost out of reach */
  light(m: Mob) { const old = [...this.mobs.values()].filter((o) => o.kind === 'censer' && !o.dead); for (let i = 0, n = old.length; i < 4 && n < 2 + m.phase; i++) { const a = (i * Math.PI) / 2, x = CENTER + Math.cos(a) * 8.2, z = CENTER + Math.sin(a) * 8.2; if (old.some((o) => hyp(o.x - x, o.z - z) < 1)) continue; const o = this.rise('censer', x, z, 0); o.act = M.IDLE; n++; } }
  /** the death-knell reaches everyone who can see the bell; stone saves */
  knell(m: Mob, dmg: number) {
    this.ev({ k: 'fx', n: 'deathknell', x: m.x, y: m.y, z: m.z }); for (const p of this.players.values()) { if (!p.alive) continue; const dx = p.s.x - m.x, dz = p.s.z - m.z, d = hyp(dx, dz) || 1; if (d > MATK.ringer[4].reach || !this.w.los(m.x, m.y + 2.2, m.z, p.s.x, p.s.y + 1.2, p.s.z)) continue; this.hit(m, p, dmg * lerp(1.1, 0.7, d / 26), { x: p.s.x, y: p.s.y + 1.2, z: p.s.z, dx: dx / d, dz: dz / d, push: 14, stagger: 1, type: 'holy', heavy: true, area: true }); }
  }
  /** a scream tears the words out of the mouth: no abilities for a few seconds */
  scream(m: Mob, a: { reach: number; arc: number; push: number }, dmg: number) { for (const p of this.players.values()) { if (!p.alive) continue; const dx = p.s.x - m.x, dz = p.s.z - m.z, d = hyp(dx, dz) || 1; if (d > a.reach || Math.abs(p.s.y - m.y) > 3 || Math.abs(wrapAngle(yawTo(dx, dz) - m.yaw)) > a.arc + 0.05 || this.blocked(m.x, m.y + 1.5, m.z, p.s.x, p.s.y + 1.2, p.s.z, 0.4)) continue; if (this.hit(m, p, dmg, { x: p.s.x, y: p.s.y + 1.2, z: p.s.z, dx: dx / d, dz: dz / d, push: a.push, stagger: 0.25, type: 'hex', heavy: true, area: true })) p.s.nocast = Math.max(p.s.nocast, 4); } }
  // ---- the butcher: comes for whoever carries the most
  private hunted = 0;
  pickPrey(m: Mob): Player | null { let best: Player | null = null, bv = -1; const busy = new Set([...this.mobs.values()].filter((o) => o !== m && o.kind === 'butcher' && !o.dead).map((o) => o.hunt)); for (const p of this.players.values()) { if (!p.alive || busy.has(p.id)) continue; const v = [...p.bag, ...SLOTS.map((q) => p.equip[q])].reduce((a, i) => a + (i ? itemValue(i) : 0), 0) + p.gold + this.rng.next() * 30; if (v > bv) { bv = v; best = p; } } m.hunt = best?.id ?? 0; m.path = null; if (best) this.global({ k: 'hunt', id: best.id, who: best.j.name }); return best; }
  private stepHunt() {
    const two = this.omen === 'hunt'; if (this.hunted >= (two ? 2 : 1) || this.time < (two ? 55 + this.hunted * 45 : RULES.huntAt) || this.tick % 15) return; const probe = new Mob('butcher', CENTER, 0, CENTER, 0, 0, -1), p = this.pickPreyQuiet(probe); if (!p) return;
    for (let k = 0; k < 40; k++) { const a = this.rng.next() * TAU, r = this.rng.range(20, 30), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!this.w.navOpen(x, z) || hyp(x - CENTER, z - CENTER) < 20 || [...this.players.values()].some((q) => q.alive && hyp(q.x - x, q.z - z) < 14) || !this.w.path(x, z, p.x, p.z, 12000)) continue; this.hunted++; const m = this.rise('butcher', x, z, yawTo(p.x - x, p.z - z)); this.pickPrey(m); return; }
  }
  private pickPreyQuiet(m: Mob) { const g = this.global; this.global = () => {}; const p = this.pickPrey(m); this.global = g; return p; }
  stagger(m: Mob, t: number, force = false) { if (m.dead || ((isBoss(m) || m.kind === 'censer') && !force)) return; if (m.act !== M.STAGGER) this.hush(m); m.act = M.STAGGER; m.t = 0; m.stag = Math.max(m.stag, t); m.atk = -1; m.lock = null; m.cd = Math.max(m.cd, 0.35); }
  hurtPlayer(v: Player, n: number, o: { type: string; src?: number; cause: Cause; x?: number; y?: number; z?: number; head?: boolean; back?: boolean; heavy?: boolean; crit?: boolean; dx?: number; dz?: number }) {
    if (!v.alive || n <= 0) return; const s = v.s, src = o.src ? this.players.get(o.src) : undefined;
    if (o.type !== 'gloom' && o.type !== 'fall') n *= 1 - reduction(v.d.armor); let w = 0; if (s.ward > 0) { w = Math.min(s.ward, n); s.ward -= w; n -= w; } const done = Math.min(s.hp, n); s.hp -= n; if (v.doom && o.src === v.doom.src) v.doom.sum += done;
    if (s.hp <= 0 && o.cause !== 'gloom' && o.cause !== 'pit' && (v.has('undying') || v.has('phoenix')) && !v.flagsUsed.has('undying')) { v.flagsUsed.add('undying'); const ph = v.has('phoenix'); s.hp = ph ? v.d.hpMax * 0.35 : 1; s.inv = Math.max(s.inv, ph ? 0.8 : 2.2); s.stun = 0; v.dots.length = 0; this.ev({ k: 'fx', n: ph ? 'phoenix' : 'undying', id: v.id, x: s.x, y: s.y, z: s.z }); if (ph) this.areaHit(v, s.x, s.y, s.z, 4.4, 40, { type: 'fire', push: 11, stagger: 0.7, ability: true }); return; }
    v.lastHurt = this.time; if (o.src) { v.hurtBy = o.src; v.hurtT = this.time; } if (src) { src.damage += done; if (src.d.steal || src.s.rage > 0) this.healP(src, done * (src.d.steal + (src.s.rage > 0 ? 0.2 : 0)), true); }
    if (s.veil > 0 && o.type !== 'gloom') s.veil = Math.min(s.veil, 0.05); if (v.chan && o.type !== 'gloom' && o.type !== 'burn' && o.type !== 'bleed') { if (v.chan.kind === 'portal') s.t = Math.max(0, s.t - 1.1); else { v.chan = null; s.act = A.NONE; s.t = 0; } }
    this.ev({ k: 'hit', v: v.id, a: o.src ?? 0, d: Math.max(1, Math.round(n + w)), x: o.x ?? s.x, y: o.y ?? s.y + 1.1, z: o.z ?? s.z, ty: o.type, f: (o.head ? 1 : 0) | (o.back ? 2 : 0) | (o.heavy ? 4 : 0) | (s.hp <= 0 ? 32 : 0) | (w > 0 ? 64 : 0) | (o.crit ? 128 : 0), dx: o.dx ?? 0, dz: o.dz ?? 0 });
    if (s.hp > 0 && s.hp < v.d.hpMax * 0.25 && v.has('secondWind') && !v.flagsUsed.has('secondWind')) { v.flagsUsed.add('secondWind'); this.healP(v, v.d.hpMax * 0.4); s.ward = Math.max(s.ward, 20); this.ev({ k: 'fx', n: 'secondwind', id: v.id, x: s.x, y: s.y, z: s.z }); }
    if (s.hp <= 0) this.kill(v, o.src ?? 0, o.cause);
  }
  healP(p: Player, n: number, quiet = false) { if (!p.alive || n <= 0) return; const b = p.s.hp; p.s.hp = Math.min(p.d.hpMax, p.s.hp + n); if (!quiet && p.s.hp - b > 1) this.ev({ k: 'heal', id: p.id, d: Math.round(p.s.hp - b), x: p.x, y: p.y, z: p.z }); }
  dot(v: Unit, kind: Dot['kind'], dps: number, left: number, src: number) { if (v.dead || (v instanceof Player && v.s.inv > 0)) return; const o = v.dots.find((d) => d.kind === kind); if (o) { o.left = Math.max(o.left, left); o.dps = Math.max(o.dps, dps); o.src = src; } else v.dots.push({ kind, dps, left, src }); }
  private stepDoom(dt: number) {
    for (const v of [...this.players.values(), ...this.mobs.values()]) { const o = v.doom; if (!o) continue; if (v.dead) { v.doom = null; continue; } if ((o.t -= dt) > 0) continue; v.doom = null; const src = this.players.get(o.src); this.ev({ k: 'doom', id: v.id, x: v.x, y: v.y, z: v.z, s: 0 }); this.hit(src ?? null, v, (src ? this.power(src, 35, v, { ability: true }) : 35) + o.sum * 0.5, { x: v.x, y: v.y + v.h * 0.6, z: v.z, dx: 0, dz: 0, push: 0, stagger: 0.4, type: 'hex', heavy: true, area: true }); }
  }
  private stepDots(dt: number) {
    const slow = this.tick % 15 === 0; const all: Unit[] = [...this.players.values()].filter((p) => p.alive); for (const m of this.mobs.values()) all.push(m);
    for (const u of all) { if (!u.dots.length) continue; for (const d of u.dots) d.left -= dt; if (slow) for (const d of [...u.dots]) { if (u.dead) break; const n = d.dps * 0.5; if (u instanceof Player) this.hurtPlayer(u, n, { type: d.kind, src: d.src, cause: d.src ? 'player' : 'fire' }); else this.dotMob(u as Mob, n, d); } u.dots = u.dots.filter((d) => d.left > 0); }
  }
  private dotMob(m: Mob, n: number, d: Dot) { m.hp -= n; const p = this.players.get(d.src); if (p) { p.damage += n; m.hitBy.set(p.id, (m.hitBy.get(p.id) ?? 0) + n); } this.ev({ k: 'hit', v: m.id, a: d.src, d: Math.round(n), x: m.x, y: m.y + m.h * 0.7, z: m.z, ty: d.kind, f: m.hp <= 0 ? 32 : 0, dx: 0, dz: 0 }); if (m.hp <= 0) this.killMob(m, p ?? null); }

  killMob(m: Mob, by: Player | null) {
    if (m.dead) return; m.dead = true; m.hp = 0; m.lost = this.time; this.hush(m); this.lastBreath(m, by); const c = MONSTERS[m.kind], luck = this.luck(by) + (this.omen === 'blood' && m.elite ? 0.5 : 0); this.ev({ k: 'mdie', id: m.id, kind: m.kind, x: m.x, y: m.y, z: m.z, kx: m.kx, kz: m.kz, yaw: m.yaw, by: by?.id ?? 0, boss: isBoss(m) ? by?.j.name ?? '' : undefined });
    if (isBoss(m)) this.global({ k: 'feed', kind: 'boss', who: by?.j.name ?? '', boss: m.kind });
    const share = new Set<Player>(); if (by) share.add(by); for (const [id, n] of m.hitBy) { const p = this.players.get(id); if (p?.alive && n > c.hp * 0.2) share.add(p); }
    for (const p of share) { p.xp += c.xp * (m.elite ? 2 : 1); p.mkills++; p.tally['m_' + m.kind] = (p.tally['m_' + m.kind] ?? 0) + 1; if (m.elite) p.tally.elite = (p.tally.elite ?? 0) + 1; if (isBoss(m)) p.boss++; }
    if (by) this.onKill(by);
    if (m.y < -4) return; const items: Item[] = [], rng = this.rng, tier = m.kind === 'butcher' ? 4 : c.tier >= 3 ? c.tier : m.elite ? 2 : c.tier;
    const gold = Math.round(rng.range(c.gold[0], c.gold[1]) * (m.elite ? 2 : 1)); if (gold > 0) items.push({ ...simple('coins'), n: gold });
    if (isBoss(m)) { for (let i = 0; i < 4; i++) items.push(rollGear(rng, 4, luck, by?.j.cls)); for (let i = 0; i < 3; i++) items.push(rollTreasure(rng, 4)); items.push(simple('shard', 4)); if (TROPHY[m.kind]) items.push(simple(TROPHY[m.kind]!)); }
    else if (rng.chance(c.loot * (m.elite ? 2 : 1))) { items.push(rng.chance(tier >= 2 ? 0.75 : 0.42) ? rollGear(rng, tier, luck, by?.j.cls) : rng.chance(0.5) ? rollUse(rng) : rollTreasure(rng, tier)); if (tier >= 3) { items.push(rollTreasure(rng, tier)); items.push(rollUse(rng)); } }
    this.spill(items, m.x, m.y, m.z);
  }
  private luck(p: Player | null) { return (p?.d.luck ?? 0) + (this.omen === 'dark' ? 0.4 : 0); }
  /** what stays behind a corpse */
  private lastBreath(m: Mob, by: Player | null) {
    const c = MONSTERS[m.kind], y = m.y, at = { x: m.x, y, z: m.z }; if (y < -4) return; void by;
    if (c.undead && c.tier <= 1 && m.kind !== 'wraith' && !m.lord) { this.graves.push({ ...at, kind: m.kind, t: this.time }); if (this.graves.length > 40) this.graves.shift(); }
    if (m.kind === 'bloat') { this.ev({ k: 'boom', kind: 'burst', ...at, r: 2.6 }); this.zone({ kind: 'gas', ...at, r: 3.1, delay: 0.3, life: 6, dmg: 6, src: 0, team: -2 }); }
    if (m.kind === 'shepherd') for (const o of this.mobs.values()) if (o.lord === m.id && !o.dead) this.later(0.3 + this.rng.next() * 0.5, () => this.killMob(o, null));
    if (m.kind === 'censer') this.ev({ k: 'boom', kind: 'censer', ...at, r: 1.6 });
    if (m.kind === 'abbess') for (const o of [...this.mobs.values()]) if (o.kind === 'censer' && !o.dead) this.killMob(o, null);
    if (m.trait === 1) { this.zone({ kind: 'mark', ...at, r: 2.8, delay: 0.8, life: 0.05, dmg: 0, src: 0, team: -2 }); this.later(0.8, () => { this.ev({ k: 'boom', kind: 'keg', x: m.x, y: y + 0.4, z: m.z, r: 2.8 }); this.explode(m.x, y + 0.4, m.z, 2.8, 30, 0); }); }
    if (m.trait === 2) this.zone({ kind: 'frostnova', ...at, r: 2.8, delay: 0.75, life: 0.2, dmg: 12, src: 0, team: -2 });
    if (m.trait === 4) this.later(0.7, () => { for (let i = 0, k = 0; i < 2 && k < 14; k++) { const a = this.rng.next() * TAU, x = m.x + Math.cos(a) * 0.9, z = m.z + Math.sin(a) * 0.9; if (!this.w.navOpen(x, z)) continue; i++; this.rise(m.kind === 'ghoul' || m.kind === 'bloat' ? 'ghoul' : 'skeleton', x, z, a, m.target).lord = -1; } });
  }
  private onKill(p: Player) { if (p.has('widow')) p.s.cd0 = 0; if (p.has('hound')) p.s.swift = Math.max(p.s.swift, 3); if (p.has('killBlink') && p.j.cls === 'shade') p.s.cd0 = 0; if (p.s.rage > 0) p.s.rage = Math.min(8, p.s.rage + 1.2); if (p.has('bloodbath')) { this.healP(p, 14); if (p.j.cls === 'reaver') p.s.rage = Math.max(p.s.rage, 2.5); } }
  private global(e: Ev) { this.ev(e); }
  kill(v: Player, by: number, cause: Cause) {
    if (!v.alive) return; const s = v.s, k = this.players.get(by), mk = this.mobs.get(by); v.out = v.left ? 'left' : 'dead'; v.dead = true; s.act = A.DEAD; s.t = 0; s.hp = 0; v.chan = null; v.cause = cause; this.endT = this.time; v.place = [...this.players.values()].filter((p) => p.alive).length + 1;
    v.by = k ? k.j.name : mk ? MONSTERS[mk.kind].name : cause === 'gloom' ? 'Мгла' : cause === 'pit' ? 'Бездна' : cause === 'fire' ? 'Лава' : cause === 'trap' ? 'Шипы' : '';
    if (k && k !== v) { k.kills++; k.xp += 90; k.tally.kill = (k.tally.kill ?? 0) + 1; this.onKill(k); }
    this.ev({ k: 'die', id: v.id, by, x: s.x, y: s.y, z: s.z, kx: s.kx, kz: s.kz }); this.global({ k: 'feed', kind: 'kill', who: v.j.name, by: v.by, cause, id: v.id, byId: by });
    if (v.has('ferry')) { const best = SLOTS.filter((q) => q !== 'amulet' && v.equip[q] && !v.equip[q]!.free).sort((a, b) => itemValue(v.equip[b]!) - itemValue(v.equip[a]!))[0]; if (best) { v.saved.push(v.equip[best]!); delete v.equip[best]; } } if (v.j.keep && v.equip[v.j.keep] && !v.equip[v.j.keep]!.free) { v.saved.push(v.equip[v.j.keep]!); v.kept = true; delete v.equip[v.j.keep]; }
    if (cause !== 'left' || this.time > 20) { const items: Item[] = []; for (const q of SLOTS) { const it = v.equip[q]; if (it && !it.free) items.push(it); } for (const it of [...v.bag, ...v.belt]) if (it && !it.free) items.push(it); if (v.gold > 0) items.push({ ...simple('coins'), n: v.gold, free: 1 }); if (v.j.bot && !items.length) items.push(rollGear(this.rng, 1, 0)); let x = s.x, y = s.y, z = s.z; if (cause === 'pit' || !this.w.navOpen(x, z)) { const n = this.w.nearestNav(x, z); if (n >= 0) { x = (n % 128) + 0.5; z = ((n / 128) | 0) + 0.5; y = this.w.floorAt(x, z); } } this.spill(items, x, y, z, 1.4); }
    if (this.omen === 'restless' && cause !== 'left' && cause !== 'pit') { const { x, z } = s; this.later(2.6, () => { if (this.w.navOpen(x, z)) this.rise('wraith', x, z, s.yaw, by); }); }
    this.finish(v, v.left ? 'left' : 'dead');
  }
  private finish(p: Player, out: Result['out']) {
    const esc = out === 'escaped'; const items = [...SLOTS.map((q) => p.equip[q]), ...p.bag, ...p.belt].filter((i): i is Item => !!i); const value = esc ? [...p.bag].reduce((a, i) => a + (i ? itemValue(i) : 0), 0) : 0; void items;
    const xp = Math.round(p.xp + p.chests * 10 + Math.min(this.time, 360) * 0.18 + (esc ? 150 + Math.min(300, value * 0.12) : 0));
    this.onFinish({ key: p.j.key, name: p.j.name, cls: p.j.cls, out, time: this.time, kills: p.kills, monsters: p.mkills, chests: p.chests, boss: p.boss, damage: Math.round(p.damage), xp, gold: esc ? p.gold : 0, value, equip: esc ? p.equip : {}, belt: esc ? p.belt : [null, null, null], bag: esc ? p.bag : [], by: p.by, cause: p.cause, tally: { ...p.tally, chest: p.chests, escape: esc ? 1 : 0, omen: esc && this.omen ? 1 : 0, boss: p.boss, value }, place: p.place, saved: p.saved, kept: p.kept }, p);
  }

  // ---------------------------------------------------------------- items
  spill(items: Item[], x: number, y: number, z: number, spread = 1) {
    items.forEach((it, i) => { let px = x, pz = z, py = y; for (let k = 0; k < 8; k++) { const a = (i / items.length) * TAU + this.rng.range(-0.4, 0.4) + k, r = (0.55 + this.rng.next() * 0.5 + Math.floor(i / 7) * 0.7) * spread, qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r, qy = this.w.floorAt(qx, qz); if (this.w.navOpen(qx, qz) && Math.abs(qy - y) < 1.2) { px = qx; pz = qz; py = qy; break; } } this.drop(it, px, py, pz, [x, y + 0.7, z]); });
  }
  drop(it: Item, x: number, y: number, z: number, from: number[]) { const d: Drop = { id: this.id(), x, y, z, it, t: this.time }; this.drops.set(d.id, d); this.global({ k: 'item', id: d.id, p: [x, y, z], it, from }); }
  private free(p: Player) { return p.bag.findIndex((i) => !i); }
  /** a fallen seeker's purse was already counted once, so greed and omens leave it alone (`free`) */
  pickup(p: Player, id: number): boolean {
    const d = this.drops.get(id); if (!d || !p.alive || hyp(d.x - p.x, d.z - p.z) > 3.1 || Math.abs(d.y - p.y) > 2.4) return false; const it = d.it, b = ITEMS[it.b]; let how = '';
    if (it.b === 'coins') { p.gold += it.free ? (it.n ?? 1) : Math.round((it.n ?? 1) * (1 + p.d.greed) * (this.omen === 'gold' ? 2 : 1)); how = 'gold'; if (p.has('usury')) this.healP(p, Math.min(14, 2 + (it.n ?? 1) * 0.6)); }
    else {
      if (b.stack) { for (const list of b.type === 'use' ? [p.belt, p.bag] : [p.bag]) for (const q of list) if (!how && q && q.b === it.b && !q.free && (q.n ?? 1) + (it.n ?? 1) <= b.stack) { q.n = (q.n ?? 1) + (it.n ?? 1); how = 'stack'; } }
      if (!how && b.type === 'use') { const i = p.belt.findIndex((q) => !q); if (i >= 0) { p.belt[i] = it; how = 'belt'; } }
      if (!how && b.type !== 'use' && b.type !== 'gem') { const slot = b.type as Slot, cur = p.equip[slot]; if ((!b.weapon || b.weapon === CLASSES[p.j.cls].weapon) && (!cur || cur.free || it.r > cur.r)) { if (cur && !cur.free) { const i = this.free(p); if (i >= 0) { p.bag[i] = cur; p.equip[slot] = it; how = 'equip'; } } else { p.equip[slot] = it; how = 'equip'; } if (how) this.reequip(p); } }
      if (!how) { const i = this.free(p); if (i < 0) { this.tell(p, { k: 'toast', n: 'full' }); return false; } p.bag[i] = it; how = 'bag'; }
      p.tally.loot = (p.tally.loot ?? 0) + 1;
    }
    this.drops.delete(id); this.global({ k: 'itemx', id, by: p.id }); this.tell(p, { k: 'got', it, how }); p.dirty = true; return true;
  }
  private reequip(p: Player) { const hp = p.s.hp / p.d.hpMax, st = p.s.stam; p.d = derive(p.j.cls, p.j.level, p.equip, p.j.skills, p.j.kit); p.s.hp = Math.max(1, hp * p.d.hpMax); p.s.stam = Math.min(st, p.d.stamMax); this.global({ k: 'gear', id: p.id, tier: p.d.tier, r: p.equip.weapon?.r ?? 0 }); p.dirty = true; }
  /** moves inside a match: bag index 0-15, belt 100-102, slots by name; 'drop' throws the item out */
  moveItem(p: Player, from: string | number, to: string | number): boolean {
    const ok = (k: unknown) => (typeof k === 'string' ? SLOTS.includes(k as Slot) : Number.isInteger(k) && ((k as number) >= 0 && (k as number) < RULES.packSize || (k as number) >= 100 && (k as number) <= 102));
    if (!p.alive || from === to || !ok(from) || (to !== 'drop' && !ok(to))) return false; const get = (k: string | number): Item | null | undefined => (typeof k === 'string' ? p.equip[k as Slot] ?? null : k >= 100 ? p.belt[k - 100] : p.bag[k]); const it = get(from); if (!it) return false;
    const fits = (q: Item | null | undefined, k: string | number) => { if (!q) return true; const b = ITEMS[q.b]; if (typeof k === 'string') return b.type === k && (!b.weapon || b.weapon === CLASSES[p.j.cls].weapon); if (k >= 100) return k <= 102 && b.type === 'use'; return Number.isInteger(k) && k >= 0 && k < RULES.packSize; };
    const set = (k: string | number, q: Item | null) => { if (typeof k === 'string') { if (q) p.equip[k as Slot] = q; else delete p.equip[k as Slot]; } else if (k >= 100) p.belt[k - 100] = q; else p.bag[k] = q; };
    if (to === 'drop') { if (from === 'weapon') return false; set(from, null); if (!it.free) { const x = p.x + fwdX(p.yaw) * 0.9, z = p.z + fwdZ(p.yaw) * 0.9, ok = this.w.navOpen(x, z); this.drop(it, ok ? x : p.x, ok ? this.w.floorAt(x, z) : p.y, ok ? z : p.z, [p.x, p.y + 1, p.z]); } }
    else { const other = get(to); if (!fits(it, to) || !fits(other, from)) return false; if (from === 'weapon' && !other) return false; if (it.free && typeof to === 'number' && to < 100) return false; if (other?.free && typeof from === 'number' && from < 100) { set(from, null); set(to, it); } else if (other && other.b === it.b && ITEMS[it.b].stack && !it.free && !other.free && (other.n ?? 1) + (it.n ?? 1) <= ITEMS[it.b].stack!) { other.n = (other.n ?? 1) + (it.n ?? 1); set(from, null); } else { set(from, other ?? null); set(to, it); } }
    if (typeof from === 'string' || (typeof to === 'string' && to !== 'drop')) this.reequip(p); p.dirty = true; return true;
  }
  private useBelt(p: Player, k: number) {
    const it = p.belt[k]; if (!it) return;
    if (it.b === 'scroll') { if (this.clock < RULES.gloomStart) { this.tell(p, { k: 'toast', n: 'early' }); return; } p.chan = { kind: 'scroll', id: 0, need: 7 * (p.has('candle') ? 0.67 : 1) }; p.s.use = SCROLL; p.s.act = A.CHANNEL; p.s.t = 0; p.s.vx = p.s.vz = 0; this.global({ k: 'chan', id: p.id, kind: 'scroll', t: 0, need: p.chan.need }); return; }
    it.n = (it.n ?? 1) - 1; if (it.n <= 0) p.belt[k] = null; p.dirty = true; p.tally.use = (p.tally.use ?? 0) + 1; this.ev({ k: 'fx', n: it.b, id: p.id, x: p.x, y: p.y, z: p.z });
    if (it.b === 'p_hp') p.heal = 45; else if (it.b === 'p_sta') { p.s.stam = p.d.stamMax; p.s.tonic = 8; } else if (it.b === 'p_ward') { p.s.ward = Math.max(p.s.ward, 40); p.proof = 10; } else if (it.b === 'p_rage') p.s.rage = Math.max(p.s.rage, 6); else if (it.b === 'eye') { const list = [...this.players.values()].filter((q) => q.alive && q.team !== p.team && hyp(q.x - p.x, q.z - p.z) < 50).map((q) => q.id); for (const id of list) p.eyed.set(id, this.time + 10); this.tell(p, { k: 'reveal', t: 10, list }); }
    else if (it.b === 'oil') this.shoot(p, 'oil', 14, 15, 0.16, 12, { splash: 2.6, push: 1, stagger: 0.1, life: 1.7, head: false, pitch: p.s.pitch + 0.16 }); else if (it.b === 'bomb') this.shoot(p, 'bomb', 15, 14, 0.16, 55, { splash: 3.4, push: 10, stagger: 0.6, life: 1.7, head: false, pitch: p.s.pitch + 0.14 });
  }
  // ---------------------------------------------------------------- interaction
  use(p: Player, kind: string, id: number) {
    if (!p.alive || p.s.stun > 0) return; if (kind === 'item') { this.pickup(p, id); return; } if (p.s.act !== A.NONE && p.s.act !== A.BLOCK) return;
    const d = this.w.d, near = (o: { x: number; z: number } | undefined, r: number) => !!o && hyp(o.x - p.x, o.z - p.z) < r; let need = 0;
    if (kind === 'chest' && near(d.chests[id], 2.6) && !this.chestOpen[id]) need = { wood: 0.7, iron: 1.1, gold: 1.7 }[d.chests[id].kind] * (p.has('quickhands') ? 0.5 : 1);
    else if (kind === 'portal' && this.portals[id]?.open && near(this.portals[id], 2.3)) need = RULES.channel * (p.has('candle') ? 0.67 : 1); else if (kind === 'shrine' && near(d.shrines[id], 2.9) && !this.shrineUsed[id]) need = 1.6; else return;
    p.chan = { kind: kind as 'chest', id, need }; p.s.use = 0; p.s.act = A.CHANNEL; p.s.t = 0; p.s.vx = p.s.vz = 0; this.ev({ k: 'chan', id: p.id, kind, t: id, need, x: p.x, z: p.z });
  }
  private channel(p: Player, dt: number) {
    if (!p.chan) return; const c = p.chan; void dt; if (p.s.act !== A.CHANNEL) { p.chan = null; return; } const d = this.w.d;
    if ((c.kind === 'portal' && !this.portals[c.id].open) || (c.kind === 'chest' && this.chestOpen[c.id]) || (c.kind === 'shrine' && this.shrineUsed[c.id])) { p.chan = null; p.s.act = A.NONE; return; }
    if (p.s.t < c.need) return; if (c.kind === 'scroll') { const k = p.belt.findIndex((i) => i?.b === 'scroll'); if (k < 0) { p.chan = null; p.s.act = A.NONE; return; } p.belt[k] = null; } p.chan = null; p.s.act = A.NONE; p.s.t = 0;
    if (c.kind === 'chest') this.openChest(c.id, p);
    else if (c.kind === 'shrine') { this.shrineUsed[c.id] = 1; const s = d.shrines[c.id]; this.healP(p, p.d.hpMax); p.s.ward = Math.max(p.s.ward, 40); p.s.stam = p.d.stamMax; p.s.cd0 = p.s.cd1 = p.s.cd2 = 0; p.s.swift = 6; p.tally.shrine = (p.tally.shrine ?? 0) + 1; this.global({ k: 'shrine', id: c.id }); this.ev({ k: 'fx', n: 'shrine', id: p.id, x: s.x, y: s.y, z: s.z }); }
    else { const o = this.portals[c.id]; if (c.kind === 'portal') { o.souls--; if (o.souls <= 0) o.open = false; } p.out = 'escaped'; p.place = [...this.players.values()].filter((q) => q.alive).length + 1; this.endT = this.time; this.ev({ k: 'escape', id: p.id, x: p.x, y: p.y, z: p.z }); if (c.kind === 'portal') this.global({ k: 'portal', p: o }); this.global({ k: 'feed', kind: 'escape', who: p.j.name, id: p.id }); this.finish(p, 'escaped'); }
  }
  openChest(id: number, p: Player | null) {
    if (this.chestOpen[id]) return; this.chestOpen[id] = 1; const c = this.w.d.chests[id];
    if (c.mimic && p) { this.w.removeChest(id); this.global({ k: 'chest', id, mimic: 1 }); const m = this.spawn('mimic', c.x, c.y, c.z, c.yaw, 0, -1); m.act = M.SPAWN; m.t = 0; m.awake = true; m.target = p.id; this.hit(m, p, 16, { x: p.x, y: p.y + 1, z: p.z, dx: (p.x - c.x) / 1.5, dz: (p.z - c.z) / 1.5, push: 6, stagger: 0.5, type: 'cut', melee: true }); return; }
    if (p) { p.chests++; p.tally['c_' + c.kind] = (p.tally['c_' + c.kind] ?? 0) + 1; } this.global({ k: 'chest', id, x0: c.x });
    const items = chestLoot(this.rng, c.kind, this.luck(p), p?.j.cls); items.push({ ...simple('coins'), n: this.rng.int(4, 12) * (c.kind === 'gold' ? 5 : c.kind === 'iron' ? 2 : 1) }); const fx = fwdX(c.yaw), fz = fwdZ(c.yaw); this.spill(items, c.x + fx * 0.95, c.y, c.z + fz * 0.95, 0.8);
  }
  // ---------------------------------------------------------------- props, zones, traps, gloom
  breakNear(x: number, y: number, z: number, R: number, dmg: number, src: number) { for (const p of this.w.d.props) { if (!this.propHp[p.id] || !this.w.alive[p.id]) continue; if (hyp(p.x - x, p.z - z) < R + 0.35 && Math.abs(p.y + 0.5 - y) < R + 0.8) this.hitProp(p.id, dmg, src, (p.x - x) || 0.01, p.z - z); } }
  hitProp(id: number, dmg: number, src: number, dx = 0, dz = 0) {
    const p = this.w.d.props[id]; if (!this.propHp[id] || !this.w.alive[id]) return; this.propHp[id] -= dmg; if (this.propHp[id] > 0) return; this.propHp[id] = 0; this.w.breakProp(id); const m = hyp(dx, dz) || 1; this.global({ k: 'prop', id, dx: dx / m, dz: dz / m });
    if (p.kind === 'keg') { this.ev({ k: 'boom', kind: 'keg', x: p.x, y: p.y + 0.4, z: p.z, r: 4 }); this.later(0.02, () => this.explode(p.x, p.y + 0.4, p.z, 4, 62, src)); this.zone({ kind: 'fire', x: p.x, y: p.y, z: p.z, r: 1.7, delay: 0.1, life: 3.5, dmg: 5, src, team: -2 }); }
    else if (this.rng.chance((p.kind as PropKind) === 'urn' ? 0.16 : 0.3)) this.spill([this.rng.chance(0.6) ? { ...simple('coins'), n: this.rng.int(2, 9) } : rollUse(this.rng)], p.x, p.y, p.z, 0.5);
  }
  private timers: { t: number; f: () => void }[] = [];
  later(t: number, f: () => void) { this.timers.push({ t: this.time + t, f }); }
  explode(x: number, y: number, z: number, R: number, dmg: number, src: number) {
    const who = this.players.get(src);
    for (const v of this.foes(-2)) this.blast(v, x, y, z, R, dmg, who); for (const m of [...this.mobs.values()]) if (!m.dead) this.blast(m, x, y, z, R, dmg, who); this.breakNear(x, y, z, R, dmg, src);
  }
  private blast(v: Unit, x: number, y: number, z: number, R: number, dmg: number, who?: Player) { const dx = v.x - x, dz = v.z - z, m = hyp(dx, dz) || 0.1; if (m - v.r > R || Math.abs(v.y - y) > 3 || this.blocked(x, y + 0.5, z, v.x, v.y + 1, v.z, v.r)) return; const k = lerp(1, 0.4, clamp(m / R, 0, 1)); this.hit(who ?? null, v, dmg * k, { x: v.x, y: v.y + 1, z: v.z, dx: dx / m, dz: dz / m, push: 13 * k, stagger: 0.7, type: 'fire', area: true, cause: who ? 'player' : 'fire' }); }
  zone(o: Partial<Zone> & { kind: string; x: number; y: number; z: number; r: number; dmg: number; src: number; team: number }): Zone { const z: Zone = { id: this.id(), yaw: 0, delay: 0, life: 1, tick: 0, hit: new Map(), armed: false, t: 0, hx: 0, ...o }; this.zones.push(z); this.ev(this.zoneEv(z)); return z; }
  zoneEv(z: Zone): Ev { return { k: 'zone', id: z.id, kind: z.kind, x: z.x, y: z.y, z: z.z, yaw: z.yaw, r: z.r, hx: z.hx, delay: z.delay, life: z.life, src: z.src, team: z.team, t: z.t }; }
  private inZone(z: Zone, v: Unit): boolean { const dx = v.x - z.x, dz = v.z - z.z; if (z.kind === 'sector') return v.y < z.y + 1.5 && hyp(dx, dz) < z.r && Math.abs(wrapAngle(Math.atan2(dz, dx) - z.yaw)) < z.hx; if (Math.abs(v.y - z.y) > (z.kind === 'trap' ? 0.7 : 1.9)) return false; if (z.kind === 'firewall') { const c = Math.cos(z.yaw), s = Math.sin(z.yaw), a = dx * c - dz * s, b = dx * s + dz * c; return Math.abs(a) < z.hx + v.r && Math.abs(b) < z.r + v.r; } return hyp(dx, dz) < z.r + v.r * 0.7; }
  private stepZones(dt: number) {
    const due = this.timers.filter((q) => q.t <= this.time); this.timers = this.timers.filter((q) => q.t > this.time); for (const q of due) q.f();
    for (const z of [...this.zones]) {
      z.t += dt; if (z.t < z.delay) continue; const src = this.players.get(z.src), mob = this.mobs.get(z.src), who = src ?? mob ?? null;
      const team = z.team, all = () => (team === -2 ? [...this.foes(-2), ...[...this.mobs.values()].filter((m) => !m.dead)] : [...this.foes(team, z.src)]);
      if (!z.armed) {
        z.armed = true;
        if (z.kind === 'meteor') { this.ev({ k: 'boom', kind: 'meteor', x: z.x, y: z.y, z: z.z, r: z.r }); if (src) this.areaHit(src, z.x, z.y, z.z, z.r, z.dmg, { type: 'fire', push: 10, stagger: 0.7, ability: true }); this.zone({ kind: 'fire', x: z.x, y: z.y, z: z.z, r: z.r * 0.6, delay: 0.1, life: 2.5, dmg: 5, src: z.src, team: z.team }); }
        if (z.kind === 'frostnova') { this.ev({ k: 'boom', kind: 'frost', x: z.x, y: z.y + 0.5, z: z.z, r: z.r }); for (const v of all()) if (this.inZone(z, v) && this.hit(who, v, src ? this.power(src, z.dmg, v, { ability: true }) : z.dmg, { x: v.x, y: v.y + 0.8, z: v.z, dx: 0, dz: 0, push: 0, stagger: 0.1, type: 'frost', area: true })) { if (v instanceof Player) v.s.root = Math.max(v.s.root, 1.2); else if (!isBoss(v as Mob)) (v as Mob).root = 1.9; } }
        if (z.kind === 'erupt') { this.ev({ k: 'boom', kind: this.mobs.get(z.src)?.kind === 'abbess' ? 'pyre' : 'erupt', x: z.x, y: z.y, z: z.z, r: z.r }); for (const v of all()) if (this.inZone(z, v)) this.hit(who, v, z.dmg, { x: v.x, y: v.y + 0.8, z: v.z, dx: 0, dz: 0, push: 0, stagger: 0.5, type: 'hex', area: true, heavy: true }); }
      }
      if (z.kind === 'fire' || z.kind === 'firewall' || z.kind === 'rain') {
        for (const v of all()) { if (this.time - (z.hit.get(v.id) ?? -9) < 0.48 || !this.inZone(z, v)) continue; z.hit.set(v.id, this.time); const n = src ? this.power(src, z.dmg, v, { ability: true }) : z.dmg; if (v instanceof Player && v.s.inv > 0) continue; const dx = v.x - z.x, dz = v.z - z.z, m = hyp(dx, dz) || 1; this.hit(who, v, n, { x: v.x, y: v.y + 0.9, z: v.z, dx: dx / m, dz: dz / m, push: 0, stagger: 0, type: z.kind === 'rain' ? 'pierce' : 'fire', area: true, cause: src ? 'player' : 'fire' }); if (z.kind === 'rain') { if (v instanceof Player) { v.s.slow = 0.8; v.s.slowK = 0.4; } else { (v as Mob).slow = 0.8; (v as Mob).slowK = 0.4; } } else this.dot(v, 'burn', 4, 1.6, z.src); }
      }
      if (z.kind === 'hallow') {
        for (const v of all()) { if (this.time - (z.hit.get(v.id) ?? -9) < 0.48 || !this.inZone(z, v)) continue; z.hit.set(v.id, this.time); this.hit(who, v, src ? this.power(src, z.dmg, v, { ability: true }) : z.dmg, { x: v.x, y: v.y + 0.9, z: v.z, dx: 0, dz: 0, push: 0, stagger: 0, type: 'holy', area: true }); }
        for (const p of this.players.values()) if (p.alive && p.team === z.team && this.inZone(z, p)) this.healP(p, 5 * dt, true);
      }
      if (z.kind === 'smoke') {
        for (const p of this.players.values()) { if (!p.alive || !this.inZone(z, p)) continue; if (p.team === z.team) { if (this.time - p.struckT > 0.9 && this.time - p.lastHurt > 0.7) p.s.veil = Math.max(p.s.veil, 0.25); } else { p.s.slow = Math.max(p.s.slow, 0.3); p.s.slowK = Math.max(p.s.slowK, 0.35); } }
        for (const m of this.mobs.values()) if (!m.dead && this.inZone(z, m)) { m.slow = 0.4; m.slowK = 0.45; }
      }
      if (z.kind === 'inferno') {
        if (!src || !src.alive) z.life = 0; else { z.x = src.s.x; z.y = src.s.y; z.z = src.s.z; for (const v of all()) { if (this.time - (z.hit.get(v.id) ?? -9) < 0.5 || !this.inZone(z, v) || this.blocked(z.x, z.y + 1.2, z.z, v.x, v.y + 1, v.z, v.r)) continue; z.hit.set(v.id, this.time); const dx = v.x - z.x, dz = v.z - z.z, m = hyp(dx, dz) || 1; this.hit(src, v, this.power(src, z.dmg, v, { ability: true }), { x: v.x, y: v.y + 0.9, z: v.z, dx: dx / m, dz: dz / m, push: 1.5, stagger: 0, type: 'fire', area: true }); this.dot(v, 'burn', 4, 1.6, z.src); } }
      }
      if (z.kind === 'gas' || z.kind === 'acid') for (const v of all()) { if (this.time - (z.hit.get(v.id) ?? -9) < 0.48 || !this.inZone(z, v) || (v instanceof Mob && (v.kind === 'bloat' || isBoss(v) || v.kind === 'censer'))) continue; z.hit.set(v.id, this.time); this.dot(v, 'poison', z.dmg, 1.4, z.src); if (v instanceof Player && v.s.inv <= 0) { v.s.slow = Math.max(v.s.slow, 0.5); v.s.slowK = Math.max(v.s.slowK, 0.25); } }
      if (z.kind === 'hands' || z.kind === 'sector') for (const v of all()) { if (!this.inZone(z, v)) continue; const p = v as Player; if (p.s.inv > 0) continue; if (z.kind === 'hands' && p.s.ground) { p.s.slow = Math.max(p.s.slow, 0.3); p.s.slowK = Math.max(p.s.slowK, 0.55); } if (this.time - (z.hit.get(v.id) ?? -9) < 0.5 || (z.kind === 'hands' && !p.s.ground)) continue; z.hit.set(v.id, this.time); this.hit(who, v, z.dmg, { x: v.x, y: v.y + 0.5, z: v.z, dx: 0, dz: 0, push: 0, stagger: 0, type: 'hex', area: true }); }
      if (z.kind === 'beams') { // two to four arms of fire turn around her; stone stops them, a jump clears them
        const m = this.mobs.get(z.src); if (!m || m.dead) z.life = 0; else if (z.t > 0.7) { const spin = z.yaw + beamTurn(z.t); for (const p of this.players.values()) { if (!p.alive || p.s.inv > 0 || p.s.y > z.y + 0.6 || this.time - (z.hit.get(p.id) ?? -9) < 0.55) continue; const dx = p.s.x - z.x, dz = p.s.z - z.z, d = hyp(dx, dz) || 1; if (d > z.r || d < 0.8) continue; const step = TAU / z.hx, off = wrapAngle(yawTo(dx, dz) - spin), near = off - Math.round(off / step) * step; if (Math.abs(near) * d > 0.42 + MOVE.r * 0.7 || this.blocked(z.x, z.y + 0.7, z.z, p.s.x, p.s.y + 0.6, p.s.z, 0.3)) continue; z.hit.set(p.id, this.time); if (this.hit(m, p, z.dmg, { x: p.s.x, y: p.s.y + 0.7, z: p.s.z, dx: dx / d, dz: dz / d, push: 4, stagger: 0.2, type: 'fire', area: true })) this.dot(p, 'burn', 4, 2, m.id); } }
      }
      if (z.kind === 'trap') for (const v of all()) if (this.inZone(z, v) && !(v instanceof Player && v.s.inv > 0) && !(v instanceof Mob && floats(v.kind))) { if (src) this.hit(src, v, this.power(src, z.dmg, v, { ability: true }), { x: v.x, y: v.y + 0.3, z: v.z, dx: 0, dz: 0, push: 0, stagger: 0.2, type: 'pierce' }); if (v instanceof Player) v.s.root = 2; else if (!isBoss(v as Mob)) (v as Mob).root = 2.4; if (src?.has('trapBleed')) this.dot(v, 'bleed', 6, 3, src.id); if (src?.has('trapBoom')) { this.ev({ k: 'boom', kind: 'blast', x: z.x, y: z.y + 0.4, z: z.z, r: 2.8 }); this.areaHit(src, z.x, z.y, z.z, 2.8, 30, { type: 'fire', push: 0, stagger: 0.2, ability: true }); } this.ev({ k: 'fx', n: 'snap', x: z.x, y: z.y, z: z.z }); z.life = 0; break; }
      if (z.kind === 'ring') { const R = (z.t - z.delay) * z.hx; for (const v of all()) { if (z.hit.has(v.id)) continue; const m = hyp(v.x - z.x, v.z - z.z); if (Math.abs(m - R) < 0.75) { const f = this.w.floorAt(v.x, v.z); if (v.y > f + 0.42) continue; z.hit.set(v.id, 1); this.hit(who, v, z.dmg, { x: v.x, y: v.y + 0.5, z: v.z, dx: (v.x - z.x) / m, dz: (v.z - z.z) / m, push: 8, stagger: 0.55, type: 'holy', area: true, heavy: true }); } } }
      if (z.t - z.delay >= z.life) { this.zones.splice(this.zones.indexOf(z), 1); this.ev({ k: 'zend', id: z.id, x: z.x, z: z.z }); }
    }
  }
  private stepTraps() {
    this.w.d.traps.forEach((t, i) => { const s = this.traps[i], dt = this.time - s.t; const on = (u: Unit) => Math.abs(u.x - t.x) < 0.85 && Math.abs(u.z - t.z) < 0.85 && Math.abs(u.y - t.y) < 0.3;
      if (dt > 4.5) { let hit = false; for (const p of this.players.values()) if (p.alive && on(p)) hit = true; for (const m of this.mobs.values()) if (!m.dead && m.awake && !floats(m.kind) && on(m) && hyp(m.kx, m.kz) > 1) hit = true; if (hit) { s.t = this.time; this.ev({ k: 'trap', id: i, x: t.x, y: t.y, z: t.z }); } }
      else if (dt >= 0.42 && dt < 0.42 + R3 * 1.5) { for (const p of this.players.values()) if (p.alive && on(p) && this.time - p.spikeT > 1) { p.spikeT = this.time; const src = this.time - p.hurtT < 3 ? p.hurtBy : 0; if (p.s.inv <= 0) { if (!this.steady(p, true)) p.s.stun = Math.max(p.s.stun, 0.35); this.hurtPlayer(p, 34, { type: 'pierce', cause: 'trap', src }); this.dot(p, 'bleed', 4, 3, src); } } for (const m of this.mobs.values()) if (!m.dead && on(m) && this.time - m.spikeT > 1) { m.spikeT = this.time; const by = [...m.hitBy.keys()].pop(); this.hit(by ? this.players.get(by) ?? null : null, m, 45, { x: m.x, y: m.y + 0.6, z: m.z, dx: 0, dz: 0, push: 0, stagger: 0.8, type: 'pierce', heavy: true }); } } });
  }
  private stepGloom(dt: number) {
    const R = gloomRadius(this.clock); if (this.tick % 15 !== 0) return; void dt;
    for (const p of this.players.values()) if (p.alive && this.clock > RULES.gloomStart && hyp(p.x - CENTER, p.z - CENTER) > R && p.proof <= 0) this.hurtPlayer(p, gloomDps(this.clock) * 0.5 * (p.has('gloomproof') ? 0.5 : 1), { type: 'gloom', cause: 'gloom', src: this.time - p.hurtT < 4 ? p.hurtBy : 0 });
    // the gloom is hungry: wraiths come for whoever lingers near its edge
    if (this.clock > RULES.portalsAt && (this.wraithT -= 0.5) <= 0) { this.wraithT = this.rng.range(7, 13); if ([...this.mobs.values()].filter((m) => m.kind === 'wraith').length < 7) { const c = [...this.players.values()].filter((p) => p.alive && hyp(p.x - CENTER, p.z - CENTER) > R - 14); if (c.length) { const p = this.rng.pick(c); for (let k = 0; k < 12; k++) { const a = this.rng.next() * TAU, x = p.x + Math.cos(a) * 11, z = p.z + Math.sin(a) * 11; if (this.w.navOpen(x, z) && hyp(x - CENTER, z - CENTER) > R - 6) { const m = this.spawn('wraith', x, this.w.floorAt(x, z), z, yawTo(p.x - x, p.z - z)); m.act = M.SPAWN; m.awake = true; m.target = p.id; m.see = this.time; this.ev({ k: 'fx', n: 'rise', x, y: m.y, z }); break; } } } } }
  }
  // ---------------------------------------------------------------- monster blows are judged in the defender's own time
  strike(m: Mob, atk: number) { const a = MATK[m.kind][atk]; this.pending.push({ id: this.id(), t: this.time, until: this.time + a.act, mob: m, atk }); }
  private resolvePending() {
    if (!this.pending.length) return;
    for (const p of this.players.values()) { if (!p.alive) continue; const rt = p.j.bot ? this.time : Math.min(p.last.rt || this.time, this.time); for (const q of this.pending) { if (p.pendSeen.has(q.id) || q.mob.dead) continue; const late = this.time > q.until + 0.36; if (rt < q.t && !late) continue; const t = clamp(rt, q.t, q.until); if (rt > q.until || late) p.pendSeen.add(q.id); if (this.mobHits(q.mob, q.atk, p, t)) p.pendSeen.add(q.id); } }
    this.pending = this.pending.filter((q) => this.time <= q.until + 0.4); if (!this.pending.length) for (const p of this.players.values()) p.pendSeen.clear();
  }
  private mobHits(m: Mob, atk: number, p: Player, t: number): boolean {
    const a = MATK[m.kind][atk], c = MONSTERS[m.kind], e = m.at(t), dx = p.s.x - e.x, dz = p.s.z - e.z, d = hyp(dx, dz) || 0.01; if (d - MOVE.r > a.reach || Math.abs(p.s.y - e.y) > 1.7 + (isBoss(m) ? 0.6 : 0)) return false; if (a.arc < 3.1 && d > m.r + 0.2 && Math.abs(wrapAngle(yawTo(dx, dz) - e.yaw)) > a.arc) return false; if (this.blocked(e.x, e.y + 1.2, e.z, p.s.x, p.s.y + 1.1, p.s.z, MOVE.r)) return false;
    this.hit(m, p, c.dmg * a.dmg * (m.elite ? 1.3 : 1), { x: p.s.x - (dx / d) * MOVE.r, y: p.s.y + 1.15, z: p.s.z - (dz / d) * MOVE.r, dx: dx / d, dz: dz / d, push: a.push, stagger: a.heavy ? 0.45 : m.kind === 'ghoul' ? 0.1 : 0.2, heavy: a.heavy, type: m.kind === 'ringer' || (a.heavy && m.kind !== 'king') ? 'blunt' : 'cut', melee: true }) && this.touch(m, p, c.dmg * a.dmg); return true;
  }
  // ---------------------------------------------------------------- snapshots
  playerFlags(p: Player) { const s = p.s; return (s.ground ? F.GROUND : 0) | (s.lamp ? F.LAMP : 0) | (s.veil > 0 ? F.VEIL : 0) | (p.dots.some((d) => d.kind === 'burn') ? F.BURN : 0) | (s.root > 0 ? F.ROOT : 0) | (s.slow > 0.15 ? F.SLOW : 0) | (s.rage > 0 ? F.RAGE : 0) | (s.ward > 0 ? F.WARD : 0) | (p.mark > 0 ? F.MARK : 0) | (p.dots.some((d) => d.kind !== 'burn') ? F.BLEED : 0) | (p.last.b & 16 ? F.SNEAK : 0) | (p.has('hush') ? F.HUSH : 0); }
  snapshot(p: Player, view?: Player): ArrayBuffer {
    const eye = view ?? p, ents: EntSnap[] = [];
    for (const q of this.players.values()) { if (q === p && p.alive) continue; if (q.out === 'escaped' || (q.out !== 'alive' && q.s.t > 6)) continue; const d = hyp(q.x - eye.x, q.z - eye.z); if (d > 50) continue; if (q.s.veil > 0 && q.team !== p.team && d > 5.5 && !((p.eyed.get(q.id) ?? 0) > this.time)) continue; const s = q.s; ents.push({ id: q.id, k: CLASS_IDS.indexOf(q.j.cls), x: s.x, y: s.y, z: s.z, yaw: wrapAngle(s.yaw), pitch: s.pitch, act: s.act, t: s.t / (s.act === A.LIGHT || s.act === A.HEAVY ? 1 : 1), ex: s.act === A.CHARGE ? s.chg * 100 : s.act >= A.Q && s.act <= A.R ? q.d.kit[s.act - A.Q] : Math.max(0, s.combo), hp: Math.max(0, s.hp / q.d.hpMax), f: this.playerFlags(q) }); }
    for (const m of this.mobs.values()) { if (m.dead || hyp(m.x - eye.x, m.z - eye.z) > 42) continue; ents.push({ id: m.id, k: 16 + MONSTER_KINDS.indexOf(m.kind), x: m.x, y: m.y, z: m.z, yaw: wrapAngle(m.yaw), pitch: 0, act: m.act, t: m.t, ex: isBoss(m) ? m.phase : m.trait, hp: m.hp / m.hpMax, f: (m.ground ? F.GROUND : 0) | (m.root > 0 ? F.ROOT : 0) | (m.slow > 0 ? F.SLOW : 0) | (m.dots.some((d) => d.kind === 'burn') ? F.BURN : 0) | (m.dots.some((d) => d.kind !== 'burn') ? F.BLEED : 0) | (m.elite ? F.ELITE : 0) | (m.mark > 0 ? F.MARK : 0) | (m.veil > 0 ? F.VEIL : 0) | (m.ward > 0 || (m.kind === 'abbess' && this.censers(m)) ? F.WARD : 0) | (m.target ? F.AGGRO : 0) }); }
    return encodeSnap(this.time, p.last.seq, gloomRadius(this.clock), p.alive ? p.s : null, ents);
  }
  inventory(p: Player): Ev { return { k: 'inv', equip: p.equip, bag: p.bag, belt: p.belt, gold: p.gold }; }
}
export function aimPoint(w: World, s: PState, max: number): { x: number; y: number; z: number } {
  const cp = Math.cos(s.pitch), dx = fwdX(s.yaw) * cp, dy = Math.sin(s.pitch), dz = fwdZ(s.yaw) * cp, ey = s.y + MOVE.eye; const h = w.ray(s.x, ey, s.z, dx, dy, dz, max, 'sight'); const t = Math.max(0.5, (h ? h.t : max) - 0.35); let x = s.x + dx * t, z = s.z + dz * t, y = w.floorAt(x, z);
  for (let k = t; (y > 40 || y < s.y - 6) && k > 0.5; k -= 0.5) { x = s.x + dx * k; z = s.z + dz * k; y = w.floorAt(x, z); } return { x, y, z };
}
void DT; void hasteOf; void UNIQUE;
