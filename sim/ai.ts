/**
 * Monster brains. Every blow is announced by a wind-up, only a couple of them may swing at one victim at once,
 * and every kind asks a different question: flank the shield, silence the banshee, bury the shepherd, bait the butcher into a wall.
 */
import { A, M, MATK, MONSTERS } from '../shared/defs';
import { CENTER, K, MonsterKind, PIT_Y } from '../shared/dungeon';
import { TAU, clamp, fwdX, fwdZ, hyp, lerp, lerpAngle, wrapAngle, yawTo } from '../shared/math';
import { isBoss, type Match, type Mob, type Player } from './match';

const atkAct = [M.ATK1, M.ATK2, M.ATK3, M.ATK4, M.ATK5];
export const isAttack = (act: number) => (atkAct as number[]).includes(act);
/** those who would rather stay away, and how far */
const KEEP: Partial<Record<MonsterKind, number>> = { archer: 9, cultist: 9, shepherd: 10.5, abbess: 8.5 };
/** leaps to a marked spot: attack index, height, radius of the landing */
const LEAP: Partial<Record<MonsterKind, { atk: number; up: number; r: number; push: number }>> = { ringer: { atk: 3, up: 3.6, r: 4.6, push: 11 }, gargoyle: { atk: 1, up: 2.6, r: 2.7, push: 9 } };
const CHARGE = 3, LEASH = 19.5;
const TURN: Partial<Record<MonsterKind, number>> = { ringer: 3.4, king: 4.4, butcher: 5, bloat: 4, abbess: 5 };
const armR = (m: Mob) => (m.elite ? 1.3 : 1);
const floor = (mt: Match, x: number, z: number, y: number) => { const f = mt.w.floorAt(x, z); return f > 40 || f < PIT_Y * 0.5 ? y : f; };

function visible(mt: Match, m: Mob, p: Player): boolean {
  const c = MONSTERS[m.kind], dx = p.x - m.x, dz = p.z - m.z, d = hyp(dx, dz); if (Math.abs(p.y - m.y) > 5) return false; if (mt.time < 7 && !m.target && d > 4) return false; // a breath to look around after the descent
  if (isBoss(m) && hyp(p.x - CENTER, p.z - CENTER) > LEASH) return false;
  let r = c.sight * (m.target ? 1.35 : 1); if (p.s.veil > 0) r = 1.6; else { if (!p.s.lamp) r *= 0.62; if (p.last.b & 16) r *= 0.6; }
  if (d > r) return false; const loud = p.noise > 4 && d < 6.5 && p.s.veil <= 0;
  if (!m.target && !loud && d > 2.4 && Math.abs(wrapAngle(yawTo(dx, dz) - m.yaw)) > 1.35) return false;
  return mt.w.los(m.x, m.y + m.h * 0.85, m.z, p.x, p.s.y + 1.3, p.z);
}
function begin(mt: Match, m: Mob, i: number, tp?: Player) { m.act = atkAct[i]; m.t = 0; m.atk = i; m.done = false; m.lock = null; if (tp) announce(mt, m, i, tp); }
function rouse(mt: Match, m: Mob, p: Player) {
  m.target = p.id; m.see = mt.time; m.awake = true; if (m.act === M.IDLE || m.act === M.WALK) { m.act = M.ALERT; m.t = 0; }
  mt.ev({ k: 'growl', id: m.id, kind: m.kind, x: m.x, z: m.z });
  for (const o of mt.mobs.values()) if (o !== m && !o.dead && !o.target && !isStatue(o) && o.kind !== 'censer' && (o.room === m.room || o.kind === 'ghoul') && hyp(o.x - m.x, o.z - m.z) < 9 && !isBoss(o)) { o.target = p.id; o.see = mt.time; o.awake = true; o.act = M.ALERT; o.t = -mt.rng.next() * 0.35; }
}
export const isStatue = (m: Mob) => m.kind === 'gargoyle' && m.perch;
/** a statue comes alive: from a hit, or when somebody walks under it */
export function wake(mt: Match, m: Mob, p?: Player) { if (!isStatue(m)) return; m.perch = false; m.awake = true; m.act = M.IDLE; m.t = 0; m.cd = 0; m.cd2 = 0; mt.ev({ k: 'fx', n: 'crack', x: m.x, y: m.y, z: m.z, id: m.id }); if (p) { m.target = p.id; m.see = mt.time; mt.ev({ k: 'growl', id: m.id, kind: m.kind, x: m.x, z: m.z }); const d = hyp(p.x - m.x, p.z - m.z); if (d > 2.6) { m.cd2 = mt.rng.range(4, 7); begin(mt, m, 1, p); } } }

export function thinkMonster(mt: Match, m: Mob, dt: number) {
  if (m.dead || m.kind === 'censer') return; const c = MONSTERS[m.kind], w = mt.w, boss = isBoss(m), leap = LEAP[m.kind]; let nd = 1e9; for (const p of mt.players.values()) if (p.alive) nd = Math.min(nd, hyp(p.x - m.x, p.z - m.z)); if (nd > 46 && !m.hunt && m.ground && !m.dots.length && hyp(m.kx, m.kz) < 0.1) { m.vx = m.vz = 0; if (m.target && nd > 60) m.target = 0; return; }
  if (isStatue(m)) { m.act = M.RITE; m.t = 0; m.vx = m.vz = 0; if (mt.time > 8 && (m.think -= dt) <= 0) { m.think = 0.2; for (const p of mt.players.values()) if (p.alive && p.s.veil <= 0 && hyp(p.x - m.x, p.z - m.z) < (p.last.b & 16 ? 3.4 : 8.5) && Math.abs(p.y - m.y) < 4 && w.los(m.x, m.y + 1.3, m.z, p.x, p.s.y + 1.3, p.z)) { wake(mt, m, p); break; } } return; }
  m.t += dt; m.cd = Math.max(0, m.cd - dt); m.cd2 = Math.max(0, m.cd2 - dt); m.cd3 = Math.max(0, m.cd3 - dt); if (m.stag > 0) m.stag -= dt; if (m.root > 0) m.root -= dt; if (m.slow > 0) m.slow -= dt; if (m.mark > 0) m.mark -= dt; if (m.poise < c.poise) m.poise += dt * c.poise * 0.12;
  let wx = 0, wz = 0, face = m.yaw, turn = 7; const slow = m.slow > 0 ? 1 - m.slowK : 1, sp = m.speed * slow * (m.trait === 3 && m.hp < m.hpMax * 0.5 ? 1.25 : 1);
  let tp = m.target ? mt.players.get(m.target) : undefined; if (tp && (!tp.alive || (boss && hyp(tp.x - CENTER, tp.z - CENTER) > LEASH + 4) || (tp.s.veil > 0 && hyp(tp.x - m.x, tp.z - m.z) > 1.8 && mt.time - m.see > 0.6))) { tp = undefined; m.target = 0; if (m.act === M.WALK) m.act = M.IDLE; }
  if (m.trait) traits(mt, m, dt, tp);

  if (m.act === M.SPAWN) { if (m.t > (m.kind === 'mimic' ? 0.55 : 0.9)) { m.act = M.IDLE; m.t = 0; } }
  else if (m.act === M.STAGGER) { if (m.stag <= 0) { m.act = M.IDLE; m.t = 0; m.cd = Math.max(m.cd, 0.15); } }
  else if (m.act === M.RITE) {
    if (tp) { face = yawTo(tp.x - m.x, tp.z - m.z); turn = 2; } if (m.kind === 'king' || m.kind === 'ringer') turn = 0.5;
    if (m.t > m.hold) { m.act = M.IDLE; m.t = 0; m.cd = 0.4; if (m.kind === 'ringer' && m.phase && !m.done && tp) { m.cd3 = 24; begin(mt, m, 4, tp); } else if (m.kind === 'king' && !m.done && tp) { m.cd3 = 15; begin(mt, m, 4, tp); } }
  } else if (isAttack(m.act)) {
    const a = MATK[m.kind][m.atk], pr = m.t / a.wind;
    if (m.lock !== null) { face = m.lock; turn = 10; } else if (tp) { face = yawTo(tp.x - m.x, tp.z - m.z); turn = pr < 0.72 ? TURN[m.kind] ?? 6 : pr < 1 ? 0.7 : m.kind === 'ghoul' && m.atk === 1 ? 0.4 : 0; if (a.arc === 0) turn = pr < 1 ? 9 : 2; }
    if (!m.done && m.t >= a.wind) { m.done = true; fireAttack(mt, m, m.atk, tp); if (m.act === M.RITE) return; }
    const charging = m.kind === 'butcher' && m.atk === CHARGE, lungeOn = leap?.atk === m.atk ? 0 : a.lunge;
    if (lungeOn && m.t > a.wind - (charging ? 0 : 0.14) && m.t < a.wind + a.act) { const d = tp ? hyp(tp.x - m.x, tp.z - m.z) : 9; if (charging || d > m.r + 0.75) { wx = fwdX(m.yaw) * lungeOn * 1.25; wz = fwdZ(m.yaw) * lungeOn * 1.25; } if (charging) { turn = 0; m.vx = wx; m.vz = wz; } }
    if (leap?.atk === m.atk && m.t >= a.wind && m.t < a.wind + a.act) { // fly to the marked spot
      const q = Math.min(1, (m.t - a.wind) / a.act), k = q * (2 - q) * 0.5 + q * 0.5; m.x = lerp(m.sx, m.ax, k); m.z = lerp(m.sz, m.az, k); m.y = lerp(m.sy, m.ay, k) + Math.sin(q * Math.PI) * leap.up; m.ground = false; m.vy = 0;
      if (q >= 0.94 && !m.phaseHit) { m.phaseHit = true; m.x = m.ax; m.z = m.az; m.y = m.ay; m.ground = true; mt.ev({ k: 'boom', kind: 'slam', x: m.x, y: m.y, z: m.z, r: leap.r + 0.4 }); mt.areaHit(m, m.x, m.y, m.z, leap.r, c.dmg * a.dmg * armR(m), { type: 'blunt', push: leap.push, stagger: 0.7, heavy: true }); mt.breakNear(m.x, m.y + 0.5, m.z, leap.r, 60, m.id); m.t = a.wind + a.act; }
      m.remember(mt.time); return;
    }
    if (m.t >= a.dur) {
      const near = tp && hyp(tp.x - m.x, tp.z - m.z), chain = tp && near! < (m.kind === 'king' ? 6 : 4) ? ({ knight: m.atk === 0 && mt.rng.chance(0.6) ? 2 : -1, gargoyle: m.atk === 0 && mt.rng.chance(0.65) ? 2 : -1, king: m.atk === 0 && mt.rng.chance(0.85) ? 1 : m.atk === 1 && mt.rng.chance(m.phase ? 0.65 : 0.4) ? 2 : -1, butcher: m.atk === 0 && mt.rng.chance(0.35) ? 1 : -1 } as Partial<Record<MonsterKind, number>>)[m.kind] ?? -1 : -1;
      if (chain >= 0) begin(mt, m, chain, tp); else { m.act = M.IDLE; m.t = 0; m.atk = -1; m.lock = null; m.cd = mt.rng.range(0.35, 0.9) * (m.elite ? 0.7 : 1) * (boss ? (m.phase ? 0.5 : 0.85) : m.kind === 'archer' ? 1.3 : 1); m.side = mt.rng.chance(0.5) ? 1 : -1; }
    }
  } else {
    // ---- senses, a few times a second
    if ((m.think -= dt) <= 0) { m.think = 0.18 + mt.rng.next() * 0.12; let best: Player | null = null, bd = 1e9; for (const p of mt.players.values()) { if (!p.alive || p.out !== 'alive') continue; const d = hyp(p.x - m.x, p.z - m.z) * (p.id === m.target ? 0.72 : p.id === m.hunt ? 0.6 : 1); if (d < bd && d < 30 && visible(mt, m, p)) { best = p; bd = d; } } if (best) { if (!m.target) rouse(mt, m, best); else { m.target = best.id; m.see = mt.time; } tp = best; } else if (m.target && mt.time - m.see > (boss ? 14 : 6)) { m.target = 0; tp = undefined; m.path = null; } }
    if (m.act === M.ALERT) { if (tp) face = yawTo(tp.x - m.x, tp.z - m.z); if (m.t > 0.5) { m.act = M.IDLE; m.t = 0; } }
    else if (tp) {
      const dx = tp.x - m.x, dz = tp.z - m.z, d = hyp(dx, dz) || 0.01, sees = mt.time - m.see < 0.45; face = yawTo(dx, dz);
      const act = m.cd <= 0 && sees ? choose(mt, m, tp, d) : -1;
      if (act >= 0) { begin(mt, m, act, tp); if (boss || MATK[m.kind][act].heavy || m.kind === 'archer') mt.ev({ k: 'tell', id: m.id, x: m.x, z: m.z, a: act }); }
      else {
        const far = KEEP[m.kind], ranged = far !== undefined; let keep = far ?? MATK[m.kind][0].reach * 0.72; if (!ranged && busy(mt, tp, m) >= 2) keep = 3.6; if (m.kind === 'banshee' && m.cd > 0) keep = 4.4;
        const hold = m.perch && ranged && Math.abs(tp.y - m.y) > 0.8; // keeps the high ground
        if (ranged && d < far * 0.6 && sees && !hold) { const q = { x: m.x - dx / d, z: m.z - dz / d }; if (w.navOpen(q.x, q.z)) { wx = (-dx / d) * sp * 0.8; wz = (-dz / d) * sp * 0.8; } else { wx = (-dz / d) * sp * m.side; wz = (dx / d) * sp * m.side; } }
        else if ((d > keep || !sees) && !hold) { const g = steer(mt, m, tp.x, tp.z, sees); if (g) { wx = g.x * sp; wz = g.z * sp; if (!sees || d > 6) face = yawTo(g.x, g.z); } }
        else { const k = (m.kind === 'banshee' ? 0.8 : m.kind === 'shield' ? 0.2 : 0.34) * m.side; wx = (-dz / d) * sp * k; wz = (dx / d) * sp * k; if (!w.navOpen(m.x + wx * 0.4, m.z + wz * 0.4)) { m.side = -m.side; wx = wz = 0; } if (d < keep * 0.6 && !ranged) { wx -= (dx / d) * sp * 0.4; wz -= (dz / d) * sp * 0.4; } }
      }
    } else if (m.hunt) { // the butcher needs no eyes to follow his prey
      const q = mt.players.get(m.hunt); if (!q?.alive) mt.pickPrey(m); else { const g = steer(mt, m, q.x, q.z, false); if (g) { wx = g.x * sp * 0.92; wz = g.z * sp * 0.92; face = yawTo(g.x, g.z); } }
    } else {
      // ---- nobody around: drift back home, look about
      const hd = hyp(m.home.x - m.x, m.home.z - m.z); if (hd > (m.perch ? 0.6 : 2.5)) { const g = steer(mt, m, m.home.x, m.home.z, false); if (g) { wx = g.x * sp * 0.45; wz = g.z * sp * 0.45; face = yawTo(g.x, g.z); turn = 4; } } else { m.wander -= dt; if (m.wander <= 0) { m.wander = mt.rng.range(2.5, 6); m.home.yaw = m.yaw + mt.rng.range(-1.6, 1.6); } face = m.home.yaw; turn = boss ? 0.4 : 1.2; }
      if (m.hp < m.hpMax && hd < 3) m.hp = Math.min(m.hpMax, m.hp + m.hpMax * 0.06 * dt);
    }
    const mv = hyp(wx, wz) > 0.3; if (m.act === M.IDLE || m.act === M.WALK) { const n = mv ? M.WALK : M.IDLE; if (n !== m.act) { m.act = n; m.t = 0; } }
  }
  if (boss) bossPhase(mt, m);
  if (m.kind === 'wraith') { m.veil = m.target && !isAttack(m.act) && m.stag <= 0 && !lit(mt, m) ? 1 : 0; }

  // ---- body
  if (m.root > 0) { wx = wz = 0; m.vx = m.vz = 0; } if (turn) m.yaw = wrapAngle(lerpAngle(m.yaw, face, 1 - Math.exp(-turn * slow * dt))); const kf = Math.exp(-(m.ground ? 6.5 : 1.4) * dt); m.kx *= kf; m.kz *= kf; if (hyp(m.kx, m.kz) < 0.2) m.kx = m.kz = 0;
  const a = 1 - Math.exp(-11 * dt); m.vx += (wx - m.vx) * a; m.vz += (wz - m.vz) * a; const charge = m.kind === 'butcher' && m.act === M.ATK4 && m.done && m.t < MATK.butcher[CHARGE].wind + MATK.butcher[CHARGE].act;
  // walking monsters never step off a ledge by themselves; thrown ones do
  if (m.ground && hyp(m.kx, m.kz) < 1.5 && hyp(m.vx, m.vz) > 0.1) { const q = hyp(m.vx, m.vz), fx = m.x + (m.vx / q) * 0.5, fz = m.z + (m.vz / q) * 0.5, k = w.kindAt(fx, fz), f = w.floorAt(fx, fz); if (k === K.PIT || k === K.LAVA || f < m.y - 1.7) { if (charge) m.vx = m.vz = 0; else if (w.navOpen(m.x + Math.sign(m.vx) * 0.5, m.z)) m.vz = 0; else if (w.navOpen(m.x, m.z + Math.sign(m.vz) * 0.5)) m.vx = 0; else m.vx = m.vz = 0; } }
  const px = m.x, pz = m.z; w.move(m, (m.vx + m.kx) * dt, (m.vz + m.kz) * dt, m.r * 0.9, Math.min(m.h, 2)); const g = w.ground(m.x, m.z, m.y, m.r * 0.8);
  if (charge) { mt.breakNear(m.x + fwdX(m.yaw), m.y + 0.5, m.z + fwdZ(m.yaw), 1.2, 60, m.id); if (m.t > MATK.butcher[CHARGE].wind + 0.12 && hyp(m.x - px, m.z - pz) < 0.12) { m.lock = null; mt.ev({ k: 'boom', kind: 'crash', x: m.x + fwdX(m.yaw) * 0.8, y: m.y, z: m.z + fwdZ(m.yaw) * 0.8, r: 2 }); mt.stagger(m, 2.2, true); } }
  if (m.ground) { if (g >= m.y - 0.55) m.y = g > m.y ? Math.min(g, m.y + Math.max(5 * dt, (g - m.y) * 0.4)) : Math.max(g, m.y - 6 * dt); else { m.ground = false; m.vy = 0; m.fallFrom = m.y; } } else { m.vy -= 21 * dt; m.y += m.vy * dt; if (m.vy <= 0 && m.y <= g) { m.y = g; m.ground = true; m.vy = 0; const drop = m.fallFrom - g; if (drop > 3) mt.hit(null, m, (drop - 2) * 14, { x: m.x, y: m.y, z: m.z, dx: 0, dz: 0, push: 0, stagger: 0.6, type: 'fall' }); } if (m.y < PIT_Y * 0.5) { const id = [...m.hitBy.keys()].pop(); mt.killMob(m, id ? mt.players.get(id) ?? null : null); return; } }
  if (w.kindAt(m.x, m.z) === K.LAVA && m.y < w.floorAt(m.x, m.z) + 0.3 && (m.hot -= dt) <= 0) { m.hot = 0.4; const id = [...m.hitBy.keys()].pop(); mt.hit(id ? mt.players.get(id) ?? null : null, m, 22, { x: m.x, y: m.y + 0.4, z: m.z, dx: 0, dz: 0, push: 0, stagger: 0.1, type: 'fire' }); mt.dot(m, 'burn', 6, 2, id ?? 0); }
}
/** what the mark of an elite does on its own */
function traits(mt: Match, m: Mob, dt: number, tp?: Player) {
  if (m.trait === 1 && tp && (m.traitT -= dt) <= 0 && m.ground) { m.traitT = 0.85; mt.zone({ kind: 'fire', x: m.x, y: m.y, z: m.z, r: 0.95, delay: 0.35, life: 2.6, dmg: 4, src: m.id, team: -1 }); }
  if (m.trait === 5 && m.ward <= 0 && mt.time - m.wardT > 7) { m.ward = m.hpMax * 0.3; mt.ev({ k: 'fx', n: 'mobward', id: m.id, x: m.x, y: m.y, z: m.z }); }
  if (m.trait === 6 && tp && (m.traitT -= dt) <= 0 && m.ground && hyp(tp.x - m.x, tp.z - m.z) < 7) { m.traitT = mt.rng.range(4.5, 6); mt.zone({ kind: 'mark', x: m.x, y: m.y, z: m.z, r: 1.3, delay: 0.7, life: 0.05, dmg: 0, src: m.id, team: -1 }); mt.later(0.7, () => { if (!m.dead) mt.zone({ kind: 'ring', x: m.x, y: m.y, z: m.z, r: 8, hx: 7.5, delay: 0, life: 1.05, dmg: 13, src: m.id, team: -1 }); }); }
}
const lit = (mt: Match, m: Mob) => { for (const p of mt.players.values()) if (p.alive && p.s.lamp && hyp(p.x - m.x, p.z - m.z) < 4.2) return true; return false; };
const busy = (mt: Match, p: Player, me: Mob) => { let n = 0; for (const o of mt.mobs.values()) if (o !== me && !o.dead && o.target === p.id && isAttack(o.act) && KEEP[o.kind] === undefined) n++; return n; };

function steer(mt: Match, m: Mob, tx: number, tz: number, sees: boolean): { x: number; z: number } | null {
  const w = mt.w; const dx = tx - m.x, dz = tz - m.z, d = hyp(dx, dz) || 1; m.pathT -= 1 / 30;
  if (sees && d < 14 && w.walkable(m.x, m.z, tx, tz)) { m.path = null; return { x: dx / d, z: dz / d }; }
  if (!m.path || m.pathT <= 0) { m.path = w.path(m.x, m.z, tx, tz, m.hunt ? 12000 : 2600); m.pathT = (m.hunt ? 1.5 : 0.7) + mt.rng.next() * 0.5; if (!m.path) m.pathT = 1.6; }
  while (m.path && m.path.length && hyp(m.path[0].x - m.x, m.path[0].z - m.z) < 0.55) m.path.shift(); const n = m.path?.[0]; if (!n) return null; const ex = n.x - m.x, ez = n.z - m.z, e = hyp(ex, ez) || 1; return { x: ex / e, z: ez / e };
}
function choose(mt: Match, m: Mob, p: Player, d: number): number {
  const r = mt.rng, S = MATK[m.kind], near = d - 0.36, clear = () => mt.w.los(m.x, m.y + 1.45, m.z, p.x, p.s.y + 1.1, p.z), ready = (lo: number, hi: number) => (m.cd2 <= 0 ? ((m.cd2 = r.range(lo, hi)), true) : false);
  if (Math.abs(p.y - m.y) > 1.9 && KEEP[m.kind] === undefined && !['ringer', 'king', 'gargoyle', 'butcher', 'bloat'].includes(m.kind)) return -1;
  switch (m.kind) {
    case 'archer': return d < 2 ? 1 : d < S[0].reach && clear() ? 0 : -1;
    case 'cultist': return d < 17 ? (m.cd2 <= 0 && r.chance(0.6) ? ((m.cd2 = 4.5), 1) : 0) : -1;
    case 'ghoul': if (d > 3.4 && d < 6.6 && m.cd2 <= 0 && mt.w.walkable(m.x, m.z, p.x, p.z)) { m.cd2 = r.range(2.5, 4.5); return 1; } break;
    case 'mimic': if (d > 3 && d < 6 && ready(3.4, 3.4)) return 1; break;
    case 'bloat': if (d > 3 && d < 9 && clear() && ready(5, 7.5)) return 1; if (Math.abs(p.y - m.y) > 1.9) return -1; break;
    case 'banshee': if (d > 2.5 && d < 8.6 && clear() && ready(8, 11)) return 1; break;
    case 'shepherd': { if (d < 18 && m.cd2 <= 0 && [...mt.mobs.values()].filter((o) => !o.dead && o.lord === m.id).length < 4) { m.cd2 = r.range(8, 11); return 1; } if (d < 15 && m.cd3 <= 0) { m.cd3 = r.range(5.5, 8); return 2; } return d < 19 && clear() ? 0 : -1; }
    case 'gargoyle': if (d > 3.6 && d < 13 && clear() && ready(5, 8)) return 1; if (Math.abs(p.y - m.y) > 1.9) return -1; break;
    case 'butcher': if (d > 4.2 && d < 13.5 && m.cd2 <= 0) { const level = Math.abs(p.y - m.y) < 1.2; if (level && mt.w.walkable(m.x, m.z, p.x, p.z) && r.chance(0.55)) { m.cd2 = r.range(5, 7); return CHARGE; } if (clear()) { m.cd2 = r.range(4.5, 6.5); return 2; } } if (Math.abs(p.y - m.y) > 1.9 || near > S[0].reach - 0.4) return -1; return r.chance(0.36) ? 1 : 0;
    case 'ringer': { if (m.phase && m.cd3 <= 0) { m.cd3 = r.range(22, 28); return 4; } if (d > 6.5 && d < 17 && m.cd2 <= 0) { m.cd2 = r.range(4.5, 7); return r.chance(0.6) ? 3 : 2; } if (d < 7 && m.cd2 <= 0 && r.chance(0.35)) { m.cd2 = r.range(5, 8); return 2; } if (near < 4) return r.chance(0.55) ? 1 : 0; return -1; }
    case 'abbess': { if (d < 3.9 && m.cd3 <= 0) { m.cd3 = r.range(6, 8); return 3; } if (m.cd2 <= 0 && d < 17) { m.cd2 = r.range(15, 19); return 1; } return r.chance(0.42) ? 2 : clear() ? 0 : 2; }
    case 'king': { if (m.phase && m.cd3 <= 0) { m.cd3 = r.range(15, 19); return 4; } if (d > 5 && d < 18 && ready(4, 6.5)) return 3; if (near < 4.2 && Math.abs(p.y - m.y) < 1.9) return r.chance(0.62) ? 0 : 2; return -1; }
  }
  if (busy(mt, p, m) >= 2 && MONSTERS[m.kind].tier < 3) return -1; if (near > S[0].reach - 0.35) return (m.kind === 'skeleton' && near < 3.6 && m.cd2 <= 0 && r.chance(0.3)) || (m.kind === 'shield' && near < 2.6) ? ((m.cd2 = 3), 1) : -1;
  if (m.kind === 'knight') return r.chance(0.42) ? 1 : 0; if (m.kind === 'skeleton') return r.chance(0.3) ? 1 : 0; if (m.kind === 'shield') return r.chance(0.5) ? 1 : 0; return 0;
}
/** paints the danger on the floor the moment a heavy blow begins */
function announce(mt: Match, m: Mob, i: number, p: Player) {
  const a = MATK[m.kind][i], c = MONSTERS[m.kind], yaw = yawTo(p.x - m.x, p.z - m.z), sign = (kind: string, x: number, z: number, r: number, o: object = {}) => mt.zone({ kind, x, y: floor(mt, x, z, m.y), z, r, delay: a.wind, life: 0.05, dmg: 0, src: m.id, team: -1, ...o }), lock = () => { m.lock = yaw; };
  const leap = LEAP[m.kind]; if (leap?.atk === i) {
    const d = hyp(p.x - m.x, p.z - m.z), k = Math.min(1, 15 / d); let x = p.x + p.s.vx * 0.3, z = p.z + p.s.vz * 0.3; const n = mt.w.nearestNav(m.x + (x - m.x) * k, m.z + (z - m.z) * k); if (n >= 0) { x = (n % 128) + 0.5; z = ((n / 128) | 0) + 0.5; }
    m.sx = m.x; m.sy = m.y; m.sz = m.z; m.ax = x; m.az = z; m.ay = floor(mt, x, z, p.y); m.phaseHit = false; mt.zone({ kind: 'mark', x, y: m.ay, z, r: leap.r, delay: a.wind + a.act, life: 0.05, dmg: 0, src: m.id, team: -1 }); return;
  }
  switch (m.kind) {
    case 'ringer': if (i === 0) sign('mark', m.x + fwdX(yaw) * 3.4, m.z + fwdZ(yaw) * 3.4, 2.9); if (i === 4) { sign('knell', m.x, m.z, a.reach); mt.ev({ k: 'fx', n: 'knell', id: m.id, x: m.x, y: m.y, z: m.z }); } break;
    case 'banshee': if (i === 1) { lock(); sign('cone', m.x, m.z, a.reach, { yaw, hx: a.arc }); mt.ev({ k: 'fx', n: 'inhale', id: m.id, x: m.x, y: m.y, z: m.z }); } break;
    case 'butcher': if (i === 1) { lock(); sign('cone', m.x, m.z, a.reach + 0.4, { yaw, hx: a.arc }); } if (i === CHARGE) { lock(); sign('lane', m.x, m.z, 0.95, { yaw, hx: Math.min(a.lunge * 1.25 * a.act, (mt.w.ray(m.x, m.y + 1, m.z, fwdX(yaw), 0, fwdZ(yaw), 13)?.t ?? 13)) }); } break;
    case 'king': if (i === 2) { lock(); sign('cone', m.x, m.z, a.reach + 0.5, { yaw, hx: a.arc }); } if (i === 4) flood(mt, m, a.wind); break;
    case 'abbess': if (i === 3) sign('mark', m.x, m.z, a.reach); if (i === 2) { const n = 2 + m.phase; for (let k = 0; k < n; k++) mt.later(k * 0.42, () => { if (m.dead || !p.alive || m.act === M.STAGGER) return; const x = p.x + p.s.vx * 0.3, z = p.z + p.s.vz * 0.3; mt.zone({ kind: 'erupt', x, y: floor(mt, x, z, p.y), z, r: 2.2, delay: 0.95, life: 0.1, dmg: c.dmg * a.dmg, src: m.id, team: -1 }); }); } break;
    case 'shepherd': if (i === 2) { const x = p.x + p.s.vx * 0.4, z = p.z + p.s.vz * 0.4; mt.zone({ kind: 'hands', x, y: floor(mt, x, z, p.y), z, r: 2.5, delay: 0.85, life: 4, dmg: c.dmg * 0.28 * armR(m), src: m.id, team: -1 }); } break;
  }
}
/** the king calls black water into some of the eight sectors of his hall; the balconies stay dry */
function flood(mt: Match, m: Mob, delay: number) {
  const turns = m.phase >= 2 ? 2 : 1, first = mt.rng.int(0, 7), odd = mt.rng.chance(0.5);
  for (let q = 0; q < turns; q++) for (let i = 0; i < 8; i++) { const on = odd ? (i + q) % 2 === 0 : (i - first + 8 + q * 4) % 8 < (turns > 1 ? 4 : 5); if (on) mt.zone({ kind: 'sector', x: CENTER, y: 0, z: CENTER, yaw: (i + 0.5) * (TAU / 8), r: 17.6, hx: TAU / 16, delay: delay + q * 2.3, life: 1.9, dmg: MONSTERS.king.dmg * 0.42, src: m.id, team: -1 }); }
}
function fireAttack(mt: Match, m: Mob, i: number, tp?: Player) {
  const a = MATK[m.kind][i], c = MONSTERS[m.kind], k = armR(m), fx = fwdX(m.yaw), fz = fwdZ(m.yaw);
  if (LEAP[m.kind]?.atk === i) return;
  switch (m.kind) {
    case 'archer': if (i === 0) { if (tp) shootAt(mt, m, tp, 'bone', 27, 3.5, 0.1, c.dmg * k, 0.02); return; } break;
    case 'cultist': { if (!tp) return; if (i === 0) for (let j = -1; j <= 1; j++) shootAt(mt, m, tp, 'hex', 13.5, 0, 0.22, c.dmg * 0.62 * k, 0, j * 0.17); else { const px = tp.x + tp.s.vx * 0.35, pz = tp.z + tp.s.vz * 0.35; mt.zone({ kind: 'erupt', x: px, y: floor(mt, px, pz, tp.y), z: pz, r: 2.1, delay: 0.95, life: 0.1, dmg: c.dmg * a.dmg * k, src: m.id, team: -1 }); } return; }
    case 'bloat': if (i === 1) { if (tp) for (let j = 0; j < 5; j++) mt.later(j * 0.055, () => { if (!m.dead && tp.alive) shootAt(mt, m, tp, 'bile', 11 + j * 0.5, 11, 0.16, c.dmg * a.dmg * k, 0.05, (j - 2) * 0.09); }); return; } break;
    case 'banshee': if (i === 1) { mt.ev({ k: 'boom', kind: 'scream', x: m.x, y: m.y + 1.5, z: m.z, r: a.reach, yaw: m.yaw, arc: a.arc }); mt.scream(m, a, c.dmg * a.dmg * k); return; } break;
    case 'shepherd': if (i === 0) { if (tp) shootAt(mt, m, tp, 'soul', 11, 0, 0.26, c.dmg * a.dmg * k, 0); } else if (i === 1) mt.raise(m, 2); return;
    case 'butcher': if (i === 2) { if (tp) shootAt(mt, m, tp, 'chain', 30, 0, 0.28, c.dmg * a.dmg, 0); return; } if (i === 1) { mt.ev({ k: 'boom', kind: 'slam', x: m.x + fx * 2.3, y: m.y, z: m.z + fz * 2.3, r: 1.9 }); mt.breakNear(m.x + fx * 2.2, m.y + 0.5, m.z + fz * 2.2, 2, 60, m.id); } break;
    case 'ringer': {
      if (i === 4) { mt.knell(m, c.dmg * a.dmg); return; }
      if (i === 2) { mt.ev({ k: 'fx', n: 'toll', x: m.x, y: m.y, z: m.z }); for (let q = 0; q <= (m.phase >= 2 ? 1 : 0); q++) mt.zone({ kind: 'ring', x: m.x, y: m.y, z: m.z, r: 16, hx: 9, delay: q * 0.75, life: 1.8, dmg: c.dmg * a.dmg, src: m.id, team: -1 }); return; }
      if (i === 0) { const x = m.x + fx * 3.4, z = m.z + fz * 3.4; mt.ev({ k: 'boom', kind: 'slam', x, y: m.y, z, r: 3 }); mt.breakNear(x, m.y + 0.5, z, 3, 60, m.id); } break;
    }
    case 'abbess': {
      if (i === 0) { if (tp) for (let q = 0; q <= m.phase; q++) mt.later(q * 0.3, () => { if (m.dead || !tp.alive || m.act === M.STAGGER) return; for (let j = -2; j <= 2; j++) shootAt(mt, m, tp, 'orb', 12.5, 0, 0.24, c.dmg * a.dmg, 0, (j + (q % 2 ? 0.5 : 0)) * 0.21); }); return; }
      if (i === 1) { const life = 5.2 + m.phase * 0.8; mt.zone({ kind: 'beams', x: m.x, y: m.y, z: m.z, yaw: m.yaw + Math.PI / (2 + m.phase), r: a.reach, hx: 2 + m.phase, delay: 0, life, dmg: c.dmg * 0.5, src: m.id, team: -1 }); m.act = M.RITE; m.t = 0; m.hold = life; m.done = true; m.vx = m.vz = 0; return; }
      if (i === 3) { mt.ev({ k: 'boom', kind: 'nova', x: m.x, y: m.y + 0.4, z: m.z, r: a.reach }); mt.areaHit(m, m.x, m.y, m.z, a.reach, c.dmg * a.dmg, { type: 'fire', push: a.push, stagger: 0.4, heavy: true }); mt.later(0.35, () => { if (!m.dead && m.act !== M.STAGGER) glide(mt, m, tp); }); return; }
      return;
    }
    case 'king': {
      if (i === 3) { const n = 3 + m.phase; for (let j = 0; j < n; j++) { const yaw = m.yaw + (j - (n - 1) / 2) * 0.34; mt.addShot({ id: mt.id(), kind: 'crest', x: m.x + fwdX(yaw) * 1.2, y: m.y + 0.6, z: m.z + fwdZ(yaw) * 1.2, vx: fwdX(yaw) * 11.5, vy: 0, vz: fwdZ(yaw) * 11.5, g: 0, r: 0.6, life: 1.6, dmg: c.dmg * a.dmg, src: m.id, team: -1, lag: 0, splash: 0, push: 7, stagger: 0.4, pierce: true, hit: new Set(), chg: 0, age: 0, head: false }); } return; }
      if (i === 4) { mt.ev({ k: 'fx', n: 'flood', x: m.x, y: m.y, z: m.z }); return; }
      if (i === 2) { const x = m.x + fx * 3, z = m.z + fz * 3; mt.ev({ k: 'boom', kind: 'slam', x, y: m.y, z, r: 2.6 }); mt.breakNear(x, m.y + 0.5, z, 2.6, 60, m.id); if (m.phase) mt.zone({ kind: 'ring', x, y: m.y, z, r: 9, hx: 8, delay: 0.05, life: 1.1, dmg: c.dmg * 0.55, src: m.id, team: -1 }); } break;
    }
    case 'knight': if (i === 1) { const x = m.x + fx * 2.2, z = m.z + fz * 2.2; mt.ev({ k: 'boom', kind: 'slam', x, y: m.y, z, r: 1.6 }); mt.breakNear(x, m.y + 0.5, z, 1.8, 40, m.id); } break;
  }
  mt.strike(m, i);
}
/** the abbess slips to the far side of the hall */
function glide(mt: Match, m: Mob, p?: Player) {
  const base = p ? yawTo(m.x - p.x, m.z - p.z) : mt.rng.next() * TAU; for (let k = 0; k < 14; k++) { const a = base + mt.rng.range(-0.5, 0.5) * (1 + k * 0.4), x = CENTER + fwdX(a) * mt.rng.range(4.5, 9), z = CENTER + fwdZ(a) * mt.rng.range(4.5, 9); if (!mt.w.navOpen(x, z) || (p && hyp(p.x - x, p.z - z) < 7)) continue; mt.ev({ k: 'fx', n: 'ashstep', x: m.x, y: m.y, z: m.z, x2: x, z2: z }); m.x = x; m.z = z; m.y = floor(mt, x, z, m.y); m.vx = m.vz = 0; m.hist.length = 0; m.path = null; return; }
}
function shootAt(mt: Match, m: Mob, p: Player, kind: string, speed: number, g: number, r: number, dmg: number, spread: number, off = 0) {
  const ox = m.x + fwdX(m.yaw) * 0.6, oy = m.y + (isBoss(m) ? 1.9 : 1.42), oz = m.z + fwdZ(m.yaw) * 0.6; const d0 = hyp(p.x - ox, p.z - oz), T = d0 / speed, lead = kind === 'bone' ? 0.55 : 0.2; const tx = p.x + p.s.vx * T * lead, tz = p.z + p.s.vz * T * lead, ty = p.s.y + (p.last.b & 16 ? 0.7 : 1.05); const dx = tx - ox, dz = tz - oz, d = hyp(dx, dz) || 1, yaw = yawTo(dx, dz) + off + mt.rng.range(-spread, spread) * 2; const t = d / speed, vy = (ty - oy) / t + 0.5 * g * t, splash = kind === 'bile' ? 1.3 : 0;
  mt.addShot({ id: mt.id(), kind, x: ox, y: oy, z: oz, vx: fwdX(yaw) * speed, vy: clamp(vy, -18, 18), vz: fwdZ(yaw) * speed, g, r, life: kind === 'chain' ? 14 / speed : kind === 'soul' ? 3 : 2.2, dmg, src: m.id, team: -1, lag: 0, splash, push: kind === 'chain' ? 0 : 3, stagger: kind === 'chain' ? 0.4 : 0.12, pierce: false, hit: new Set(), chg: 0, age: 0, head: false });
}
function bossPhase(mt: Match, m: Mob) {
  const hp = m.hp / m.hpMax, want = hp < 0.33 ? 2 : hp < 0.66 ? 1 : 0; if (want <= m.phase || m.act === M.STAGGER) return; m.phase = want; m.speed *= 1.12; m.act = M.RITE; m.t = 0; m.hold = 1.5; m.done = false; m.atk = -1; m.lock = null; mt.hush(m); mt.ev({ k: 'fx', n: 'enrage', id: m.id, x: m.x, y: m.y, z: m.z, p: want });
  if (m.kind === 'abbess') { m.done = true; mt.light(m); return; }
  const adds: MonsterKind[] = m.kind === 'king' ? (want === 1 ? ['shield', 'shield'] : ['shield', 'knight']) : want === 1 ? ['skeleton', 'skeleton', 'archer'] : ['skeleton', 'skeleton', 'shield', 'archer'];
  for (let i = 0, n = 0; i < 30 && n < adds.length; i++) { const a = mt.rng.next() * TAU, x = CENTER + Math.cos(a) * 8, z = CENTER + Math.sin(a) * 8; if (!mt.w.navOpen(x, z)) continue; mt.rise(adds[n++], x, z, a, m.target); }
}
void A;
