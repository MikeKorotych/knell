/**
 * One 60 Hz step of an adventurer. The client predicts with it, the server decides with it, bots are driven through it.
 * Everything that affects motion or timing lives in PState as plain numbers, so a snapshot can restore it exactly.
 */
import { A, BARRAGE, BTN, CLASSES, MOVE, PARRY, Swing, WHIRL } from './defs';
import type { Derived } from './derive';
import { K, PIT_Y } from './dungeon';
import { clamp, damp, fwdX, fwdZ, hyp, lerp } from './math';
import type { World } from './world';

export const DT = 1 / 60;
/** value of PState.use while the scroll of leaving is being read */
export const SCROLL = 9;
export interface Input { seq: number; b: number; yaw: number; pitch: number; mx: number; mz: number; /** server time of the world this player was looking at */ rt: number }

export const PFIELDS = [
  'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'hp', 'ward', 'stam', 'act', 't', 'combo', 'buf', 'held', 'chg', 'prev', 'ground', 'air', 'jbuf', 'fall',
  'dcd', 'dx', 'dz', 'inv', 'delay', 'cd0', 'cd1', 'cd2', 'stun', 'root', 'slow', 'slowK', 'rage', 'veil', 'swift', 'tonic', 'guard', 'parried', 'kx', 'kz', 'lamp', 'float', 'use', 'riposte', 'evade', 'nocast', 'venom', 'gx', 'gy', 'gz', 'jumps', 'dash',
] as const;
export type PField = (typeof PFIELDS)[number];
export type PState = Record<PField, number>;

export const newPState = (x: number, y: number, z: number, yaw: number, d: Derived): PState => {
  const p = Object.fromEntries(PFIELDS.map((k) => [k, 0])) as PState;
  p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.hp = d.hpMax; p.stam = d.stamMax; p.ground = 1; p.lamp = 1; p.combo = -1; return p;
};
export const packState = (p: PState, out: Float32Array, o = 0) => { for (let i = 0; i < PFIELDS.length; i++) out[o + i] = p[PFIELDS[i]]; };
export const unpackState = (p: PState, src: ArrayLike<number>, o = 0) => { for (let i = 0; i < PFIELDS.length; i++) p[PFIELDS[i]] = src[o + i]; };

/** what a step reports. The client turns it into motion and sound, the server into hits. */
export type PEvent = 'swing' | 'sweep' | 'heavy' | 'shot' | 'charge' | 'alt' | 'cast' | 'fire' | 'spin' | 'dash' | 'jump' | 'land' | 'guard' | 'drink' | 'lamp' | 'pit' | 'cancel' | 'blink' | 'spinend' | 'slam' | 'burst' | 'hooked' | 'unhook' | 'loose' | 'leap';
export interface Hooks {
  ev(e: PEvent, a: number, b: number): void;
  /** push out of other bodies; both sides implement it with what they know */
  separate?(p: PState): void;
  /** free metres before the nearest body in this direction, so that a leaping blow stops at its target */
  ahead?(p: PState, dx: number, dz: number): number;
}
export const cooldown = (d: Derived, slot: number) => { const a = d.ab[slot]; return a.cd * (1 - d.cdr) * (a.icon === 'trap' && d.f.has('trapTwo') ? 0.5 : 1); };
const CD = ['cd0', 'cd1', 'cd2'] as const;
/** the ability being used right now, by its identity, or '' */
export const casting = (p: PState, d: Derived): string => (p.act >= A.Q && p.act <= A.R ? d.ab[p.act - A.Q].icon : '');
/** turning on the spot by itself: from the end of the wind-up until the wind-down */
export const whirling = (p: PState, d: Derived) => casting(p, d) === 'whirl' && p.t > d.ab[2].wind && p.t < d.ab[2].wind + WHIRL.max;
const flying = (p: PState, d: Derived) => casting(p, d) === 'grapple' && p.t > d.ab[0].wind;
export const hasteOf = (p: PState, d: Derived) => 1 + d.haste + (p.rage > 0 ? 0.25 : 0) + (d.f.has('lowRage') && p.hp < d.hpMax * 0.4 ? 0.2 : 0);
export const swingOf = (p: PState, d: Derived): Swing => { const c = CLASSES[d.cls]; return p.act === A.HEAVY ? c.heavy : c.light[Math.max(0, p.combo) % c.light.length]; };
/** in the middle of a blow, a charge or an ability */
export const busy = (p: PState) => p.act === A.LIGHT || p.act === A.CHARGE || p.act === A.HEAVY || p.act === A.ALT || (p.act >= A.Q && p.act <= A.R);
/** the quick step under Shift, both as an action of its own and in the middle of a blow */
export const dashing = (p: PState) => p.act === A.DASH || p.dash > 0;
const swinging = (p: PState) => p.act === A.LIGHT || p.act === A.CHARGE || p.act === A.HEAVY;
/** speed of a leaping heavy blow at this moment; over the whole leap it adds up to the distance the charge has earned */
export const leapOf = (p: PState, d: Derived): number => {
  const c = CLASSES[d.cls]; if (!c.leap || p.act !== A.HEAVY) return 0;
  const T = c.heavy.wind + c.heavy.act, q = p.t / T; return q >= 1 ? 0 : (lerp(c.leap[0], c.leap[1], p.chg) / T) * 1.5 * (1 - q * q);
};
export const canAct = (p: PState) => p.stun <= 0 && p.act !== A.DEAD && p.hp > 0;
export const isBlocking = (p: PState) => p.act === A.BLOCK;
export const isParrying = (p: PState) => p.act === A.BLOCK && p.t < PARRY;
const pressed = (b: number, prev: number, k: number) => (b & k) !== 0 && (prev & k) === 0;

function start(p: PState, act: number) { p.act = act; p.t = 0; }

export function stepPlayer(p: PState, i: Input, d: Derived, w: World, h: Hooks) {
  const c = CLASSES[d.cls], dt = DT, prev = p.prev, b = i.b;
  p.prev = b;
  if (p.act === A.DEAD) { p.vx = damp(p.vx, 0, 6, dt); p.vz = damp(p.vz, 0, 6, dt); physics(p, d, w, h, dt); return; }
  p.yaw = i.yaw; p.pitch = clamp(i.pitch, -1.5, 1.5);

  // ---- timers
  const dec = (k: PField) => { if (p[k] > 0) p[k] = Math.max(0, p[k] - dt); };
  dec('dcd'); dec('inv'); dec('delay'); dec('cd0'); dec('cd1'); dec('cd2'); dec('root'); dec('slow'); dec('rage'); dec('veil'); dec('swift'); dec('tonic'); dec('parried'); dec('jbuf'); dec('buf'); dec('float'); dec('riposte'); dec('evade'); dec('nocast'); dec('venom'); dec('dash');
  if (p.slow <= 0) p.slowK = 0;
  if (p.stun > 0) { p.stun = Math.max(0, p.stun - dt); p.dash = 0; if (p.act !== A.STUN) { h.ev('cancel', p.act, 0); start(p, A.STUN); } else p.t += dt; if (p.stun <= 0) start(p, A.NONE); }
  if (p.delay <= 0) p.stam = Math.min(d.stamMax, p.stam + (p.act === A.BLOCK ? 9 : 30) * (1 + d.regen) * (p.tonic > 0 ? 1.8 : 1) * dt);
  const spend = (n: number) => { p.stam = Math.max(0, p.stam - n); p.delay = 0.45; };
  if (b & BTN.LMB) p.held += dt; else p.held = 0;
  if (pressed(b, prev, BTN.LMB)) p.buf = 0.28;
  if (pressed(b, prev, BTN.JUMP)) p.jbuf = 0.14;
  if (pressed(b, prev, BTN.LAMP)) { p.lamp = p.lamp ? 0 : 1; h.ev('lamp', p.lamp, 0); }

  const hs = hasteOf(p, d);
  let mul = 1;

  if (p.stun <= 0) {
    // ---- a dash drops whatever the hands do, except a blow or a charge: those go on, and the step costs more
    const mid = swinging(p), cost = MOVE.dashStam * (d.f.has('windstep') ? 0.6 : 1) * (mid ? MOVE.dashSwing : 1);
    const free = mid || p.act === A.NONE || p.act === A.BLOCK || p.act === A.DRINK || p.act === A.CHANNEL || p.act === A.ALT;
    if (pressed(b, prev, BTN.DASH) && free && p.dcd <= 0 && p.stam >= (mid ? cost * 0.6 : 12) && p.root <= 0) {
      if (p.act !== A.NONE && !mid) h.ev('cancel', p.act, 0);
      const m = hyp(i.mx, i.mz); let lx = i.mx, lz = i.mz; if (m < 0.1) { lx = 0; lz = -1; } const n = hyp(lx, lz);
      const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); lx /= n; lz /= n;
      p.dx = lx * cy + lz * sy; p.dz = -lx * sy + lz * cy; spend(cost); p.inv = MOVE.dashInv; p.dcd = MOVE.dashTime + MOVE.dashCd; if (mid) p.dash = MOVE.dashTime; else { start(p, A.DASH); p.combo = -1; } h.ev('dash', p.dx, p.dz);
    }
    act(p, i, d, w, h, hs, spend, prev);
    mul = moveMul(p, d, b);
  } else mul = 0.12;

  // ---- velocity
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); let mx = clamp(i.mx, -1, 1), mz = clamp(i.mz, -1, 1); const ml = hyp(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  let sp = d.run * mul * (mz > 0.1 ? 0.82 : 1) * (Math.abs(mx) > 0.7 && mz > -0.3 ? 0.94 : 1);
  if (b & BTN.SNEAK) sp *= MOVE.sneak;
  if (p.slow > 0) sp *= 1 - p.slowK;
  if (p.rage > 0) sp *= 1.15; if (p.swift > 0) sp *= 1.3; if (p.venom > 0) sp *= 1.12; if (d.f.has('storm') && whirling(p, d)) sp *= 1.25; if (p.veil > 0 && d.f.has('veilSpeed')) sp *= 1.25;
  if (p.root > 0) sp = 0;
  const wx = (mx * cy + mz * sy) * sp, wz = (-mx * sy + mz * cy) * sp;
  const doing = casting(p, d);
  const leap = p.stun <= 0 && p.root <= 0 && p.dash <= 0 ? leapOf(p, d) : 0;
  if (dashing(p)) { const k = 1 - ((p.dash > 0 ? MOVE.dashTime - p.dash : p.t) / MOVE.dashTime) * 0.45; p.vx = p.dx * MOVE.dashSpeed * k; p.vz = p.dz * MOVE.dashSpeed * k; }
  else if (leap > 0) {
    const fx = fwdX(p.yaw), fz = fwdZ(p.yaw), v = Math.min(leap * hs * (p.slow > 0 ? 1 - p.slowK : 1), Math.max(0, h.ahead?.(p, fx, fz) ?? 99) / dt);
    // it carries up to the target and up to the edge, never past them; whoever leaps from the air has chosen to fly
    if (v > 1.5 && !(p.ground && brink(p, w, fx, fz))) { p.vx = fx * v; p.vz = fz * v; } else { p.vx = wx; p.vz = wz; }
  }
  else if (doing === 'bash' && p.t > d.ab[0].wind && p.t < 0.4) { p.vx = p.dx * 13; p.vz = p.dz * 13; }
  else if (doing === 'pounce' && p.t > d.ab[0].wind && !p.ground) { p.vx = p.dx * 11.5; p.vz = p.dz * 11.5; }
  else if (flying(p, d)) { const ex = p.gx - p.x, ey = p.gy - p.y, ez = p.gz - p.z, e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1; p.vx = (ex / e) * 19; p.vy = (ey / e) * 19; p.vz = (ez / e) * 19; }
  else { const a = (p.ground ? MOVE.accel : MOVE.air) * dt, ex = wx - p.vx, ez = wz - p.vz, e = hyp(ex, ez); if (e <= a) { p.vx = wx; p.vz = wz; } else { p.vx += (ex / e) * a; p.vz += (ez / e) * a; } }
  if (p.jbuf > 0 && (p.ground || p.air < 0.1) && p.root <= 0 && p.stun <= 0 && !dashing(p) && mul > 0.3) { p.jbuf = 0; p.vy = MOVE.jump; p.ground = 0; p.air = 0.2; h.ev('jump', 0, 0); }
  else if (p.jbuf > 0 && !p.ground && p.jumps < 1 && (d.f.has('doubleJump') || d.f.has('feather')) && p.root <= 0 && p.stun <= 0 && !dashing(p) && !flying(p, d)) { p.jbuf = 0; p.jumps = 1; p.vy = MOVE.jump * 0.95; p.fall = p.y; h.ev('jump', 1, 0); }
  if (p.ground) p.jumps = 0;
  physics(p, d, w, h, dt);
  h.separate?.(p);
}

/** is there a hole, lava or a long drop right in front of the feet */
const brink = (p: PState, w: World, fx: number, fz: number) => { const x = p.x + fx * 0.65, z = p.z + fz * 0.65, k = w.kindAt(x, z); return k === K.PIT || k === K.LAVA || w.floorAt(x, z) < p.y - 1.6; };

function moveMul(p: PState, d: Derived, b: number): number {
  const c = CLASSES[d.cls]; void b;
  switch (p.act) {
    case A.LIGHT: case A.HEAVY: return swingOf(p, d).move;
    case A.CHARGE: return c.ranged === 'bow' ? 0.62 : c.ranged ? 0.55 : 0.6;
    case A.BLOCK: return d.f.has('fortress') ? 0.85 : 0.5; case A.DASH: return 1;
    case A.Q: case A.E: case A.R: return d.ab[p.act - A.Q].move;
    case A.ALT: return 0.75; case A.DRINK: return 0.55; case A.CHANNEL: return 0;
    default: return 1;
  }
}

function act(p: PState, i: Input, d: Derived, w: World, h: Hooks, hs: number, spend: (n: number) => void, was: number) {
  const c = CLASSES[d.cls], b = i.b;
  const t0 = p.t; p.t += DT * (p.act === A.LIGHT || p.act === A.HEAVY || p.act === A.CHARGE ? hs : 1) * (p.act === A.CHARGE && !p.ground && d.f.has('skyshot') ? 1.8 : 1);
  const crossed = (x: number) => t0 < x && p.t >= x;
  switch (p.act) {
    case A.DASH: if (p.t >= MOVE.dashTime) start(p, A.NONE); break;
    case A.LIGHT: case A.HEAVY: {
      const s = swingOf(p, d);
      // holding through the wind-up turns a light blow into a charged one
      if (p.act === A.LIGHT && t0 < s.wind && p.t >= s.wind && (b & BTN.LMB)) { if (p.held > 0.19) { start(p, A.CHARGE); p.chg = 0; h.ev('charge', 0, 0); } else p.t = s.wind - 1e-4; break; }
      if (crossed(s.wind)) {
        if (c.ranged) h.ev('shot', p.act === A.HEAVY ? p.chg : 0, p.combo);
        else if (p.act === A.HEAVY) h.ev('heavy', p.chg, 0); else h.ev('swing', p.combo, 1);
        if (s.lunge && p.ground) { p.vx += fwdX(p.yaw) * s.lunge; p.vz += fwdZ(p.yaw) * s.lunge; }
      }
      if (!c.ranged && p.t > s.wind && t0 < s.wind + s.act) h.ev('sweep', clamp((t0 - s.wind) / s.act, 0, 1), clamp((p.t - s.wind) / s.act, 0, 1));
      const end = s.wind + s.act + s.rec;
      if (p.t >= end - s.rec * 0.35 && p.buf > 0 && p.act === A.LIGHT) { attack(p, d, h, spend); break; }
      if (p.t >= s.wind + s.act + s.rec * 0.3 && (b & BTN.RMB) && c.alt.guard) { start(p, A.BLOCK); h.ev('guard', 1, 0); break; }
      if (p.t >= end) { const was = p.act; start(p, A.NONE); if (was === A.HEAVY) p.combo = -1; p.guard = 0.35; if (p.buf > 0) attack(p, d, h, spend); }
      break;
    }
    case A.CHARGE: {
      p.chg = Math.min(1, p.t / c.charge);
      if (!(b & BTN.LMB) && p.t > 0.05) { const min = c.ranged === 'bow' ? 0.2 : c.ranged ? 0.25 : 0.0; if (p.chg < min) { start(p, A.NONE); h.ev('cancel', A.CHARGE, 0); break; } spend(c.heavy.stam * (c.ranged ? 0.5 + p.chg * 0.5 : 1)); start(p, A.HEAVY); h.ev('loose', p.chg, 0); if (c.leap) h.ev('leap', p.chg, 0); break; }
      if ((b & BTN.RMB) && c.alt.guard) { start(p, A.BLOCK); h.ev('guard', 1, 0); break; }
      if (c.ranged === 'bow' && p.t > 3.2) { spend(18 * DT); if (p.stam <= 1) { spend(6); start(p, A.HEAVY); } }
      break;
    }
    case A.BLOCK: if (!(b & BTN.RMB) || p.stam <= 0) { start(p, A.NONE); h.ev('guard', 0, 0); } else if (p.buf > 0 && p.t > 0.08) { attack(p, d, h, spend); } break;
    case A.ALT: if (crossed(c.alt.wind)) h.ev('alt', 0, 0); if (p.t >= c.alt.dur) start(p, A.NONE); break;
    case A.Q: case A.E: case A.R: {
      const slot = p.act - A.Q, ab = d.ab[slot], k = ab.icon, again = pressed(b, was, slot === 0 ? BTN.Q : slot === 1 ? BTN.E : BTN.R);
      if (crossed(ab.wind)) {
        if (k === 'blink') blink(p, w, h, fwdX(p.yaw), fwdZ(p.yaw), 8);
        if (k === 'icestep') { const m = hyp(i.mx, i.mz), lx = m > 0.1 ? i.mx / m : 0, lz = m > 0.1 ? i.mz / m : -1, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); blink(p, w, h, lx * cy + lz * sy, -lx * sy + lz * cy, 7); }
        if (k === 'grapple' && !anchor(p, w)) { p[CD[slot]] = Math.min(p[CD[slot]], 0.8); start(p, A.NONE); h.ev('cancel', A.Q, 1); break; }
        h.ev('fire', slot, 0);
        if (k === 'grapple') { p.ground = 0; h.ev('hooked', p.gx, p.gz); }
        if (k === 'pounce') { p.dx = fwdX(p.yaw); p.dz = fwdZ(p.yaw); p.vy = 6.8; p.ground = 0; }
      }
      if (k === 'whirl') {
        const end = ab.wind + WHIRL.max;
        // the same key stops the spin at any moment; the sooner, the more of the cooldown comes back
        if (again && p.t > ab.wind + WHIRL.min && p.t < end) { p[CD[slot]] *= 1 - (WHIRL.refund * (end - p.t)) / WHIRL.max; p.t = end; }
        if (p.t > ab.wind && p.t < end) h.ev('spin', p.t - ab.wind, p.t); else if (t0 < end && p.t >= end) h.ev('spinend', 0, 0);
      }
      if (k === 'barrage' && p.t > ab.wind) {
        if (again && p.t > ab.wind + 0.25) { p[CD[slot]] *= 1 - (WHIRL.refund * (ab.dur - p.t)) / ab.dur; start(p, A.NONE); h.ev('cancel', A.R, 0); break; }
        const n = Math.floor((p.t - ab.wind) / BARRAGE.gap); if (n > Math.floor((t0 - ab.wind) / BARRAGE.gap) && p.t < ab.dur - 0.1) h.ev('burst', n, 0);
      }
      if (k === 'pounce' && p.t > ab.wind) { if (!p.ground) p.t = Math.min(p.t, ab.dur - 0.32); else if (p.t > ab.wind + 0.1 && t0 < ab.dur - 0.3) { p.t = ab.dur - 0.3; h.ev('slam', 0, 0); } }
      if (k === 'grapple' && p.t > ab.wind) {
        const e = hyp(p.gx - p.x, p.gz - p.z) + Math.abs(p.gy - p.y), jump = pressed(b, was, BTN.JUMP);
        // let go: at the end of the rope, stuck against something, or by choice with all the momentum
        if (e < 1.1 || jump || p.t >= ab.dur || (p.t > ab.wind + 0.18 && p.combo > 5)) { start(p, A.NONE); p.combo = -1; p.jbuf = 0; p.vy = jump ? Math.max(p.vy * 0.4, 5.6) : 5.4; if (!jump) { p.vx *= 0.3; p.vz *= 0.3; } p.fall = p.y; h.ev('unhook', 0, 0); break; }
      }
      if (k === 'smite' && crossed(0.12) && p.ground) { p.vy = 7.2; p.ground = 0; p.vx += fwdX(p.yaw) * 4; p.vz += fwdZ(p.yaw) * 4; }
      if (k === 'leap' && crossed(ab.wind)) { p.vy = 5.4; p.ground = 0; p.float = 0.7; p.vx = -fwdX(p.yaw) * 11.5; p.vz = -fwdZ(p.yaw) * 11.5; p.inv = Math.max(p.inv, 0.2); if (d.f.has('swift')) p.swift = 3; }
      if (p.t >= ab.dur) start(p, A.NONE);
      break;
    }
    case A.DRINK: if (crossed(0.55)) h.ev('drink', p.use, 1); if (p.t >= 0.72) start(p, A.NONE); break;
    // a scroll is read with both hands and needs no key, but the first step tears it
    case A.CHANNEL: if (p.use === SCROLL ? Math.abs(i.mx) + Math.abs(i.mz) > 0.3 && p.t > 0.25 : !(b & BTN.USE)) start(p, A.NONE); break;
  }
  if (p.guard > 0 && p.act === A.NONE) { p.guard -= DT; if (p.guard <= 0) p.combo = -1; }

  // ---- new intentions
  if (p.act === A.NONE || p.act === A.BLOCK) {
    const ab = [BTN.Q, BTN.E, BTN.R];
    for (let k = 0; k < 3; k++) {
      const key = k === 0 ? 'cd0' : k === 1 ? 'cd1' : 'cd2';
      if ((b & ab[k]) && p[key] <= 0 && p.nocast <= 0) {
        if (p.act === A.BLOCK) h.ev('guard', 0, 0);
        start(p, A.Q + k); p.dash = 0; p[key] = cooldown(d, k); p.combo = -1; p.dx = fwdX(p.yaw); p.dz = fwdZ(p.yaw); h.ev('cast', k, 0); return;
      }
    }
  }
  if (p.act === A.NONE) {
    for (let k = 0; k < 3; k++) if (b & (BTN.C1 << k) && p.nocast <= 0) { p.use = k; start(p, A.DRINK); h.ev('drink', k, 0); p.nocast = 0.9; return; }
    if (p.buf > 0) { attack(p, d, h, spend); return; }
    if (b & BTN.RMB) {
      if (c.alt.guard) { if (p.stam > 6) { start(p, A.BLOCK); h.ev('guard', 1, 0); } }
      else if (p.stam >= c.alt.stam * 0.6 && p.nocast <= 0) { spend(c.alt.stam); start(p, A.ALT); p.nocast = c.alt.dur + 0.12; h.ev('cast', 3, 0); }
    }
  }
}
function attack(p: PState, d: Derived, h: Hooks, spend: (n: number) => void) {
  const c = CLASSES[d.cls]; p.buf = 0; if (p.stam < 3) return; if (p.act === A.BLOCK) h.ev('guard', 0, 0);
  if (c.ranged === 'bow') { start(p, A.CHARGE); p.chg = 0; h.ev('charge', 0, 0); return; }
  p.combo = (p.combo + 1) % c.light.length; const s = c.light[p.combo]; spend(s.stam); start(p, A.LIGHT); p.guard = 0; h.ev('swing', p.combo, 0);
}
/** the grapple bites what the crosshair touches; at the lip of a ledge it aims a little higher so the climber ends up on top */
function anchor(p: PState, w: World): boolean {
  const cp = Math.cos(p.pitch), dx = fwdX(p.yaw) * cp, dy = Math.sin(p.pitch), dz = fwdZ(p.yaw) * cp, ey = p.y + MOVE.eye, hit = w.ray(p.x, ey, p.z, dx, dy, dz, 18, 'solid');
  if (!hit || hit.t < 2.2) return false;
  const t = hit.t - 0.45, x = p.x + dx * hit.t, y = ey + dy * hit.t, z = p.z + dz * hit.t;
  p.gx = p.x + dx * t; p.gz = p.z + dz * t; p.gy = Math.max(y - 1.1, w.floorAt(p.gx, p.gz) > 40 ? y - 1.1 : w.floorAt(p.gx, p.gz)); p.combo = 0;
  if (hit.ny === 0) { const top = w.floorAt(x - hit.nx * 0.5, z - hit.nz * 0.5); if (top < 40 && top > y - 0.3 && top - y < 2.6) p.gy = top + 0.35; }
  return true;
}
function blink(p: PState, w: World, h: Hooks, fx: number, fz: number, reach: number) {
  const ox = p.x, oz = p.z; let best = 0;
  const hit = w.ray(p.x, p.y + 0.95, p.z, fx, 0, fz, reach, 'solid'); const max = Math.max(0, (hit ? hit.t : reach) - 0.5);
  // land on the farthest solid ground along the line; gaps may be crossed, walls may not
  for (let t = max; t > 0.6; t -= 0.4) { const x = p.x + fx * t, z = p.z + fz * t, g = w.floorAt(x, z); if (g < p.y + 1.6 && g > p.y - 4) { best = t; break; } }
  if (best > 0) { const q = { x: p.x + fx * best, y: Math.max(p.y, w.floorAt(p.x + fx * best, p.z + fz * best)), z: p.z + fz * best }; w.move(q, 0, 0, MOVE.r, MOVE.h); p.x = q.x; p.y = q.y; p.z = q.z; p.vy = 0; }
  p.inv = Math.max(p.inv, 0.15); h.ev('blink', ox, oz);
}

function physics(p: PState, d: Derived, w: World, h: Hooks, dt: number) {
  // knockback is its own velocity so that running against it does not erase it at once
  const kf = Math.exp(-(p.ground ? 7 : 1.6) * dt); p.kx *= kf; p.kz *= kf; if (hyp(p.kx, p.kz) < 0.15) p.kx = p.kz = 0;
  if (flying(p, d)) {
    // on the rope: straight to the anchor, no gravity; `combo` counts the steps that got nowhere
    const ox = p.x, oy = p.y, oz = p.z; p.y += p.vy * dt; const f = w.ground(p.x, p.z, p.y, MOVE.r); if (p.y < f) p.y = f;
    w.move(p, p.vx * dt, p.vz * dt, MOVE.r, MOVE.h); if (p.y < w.floorAt(p.x, p.z) && w.floorAt(p.x, p.z) < p.y + 0.6) p.y = w.floorAt(p.x, p.z);
    if (Math.abs(p.x - ox) + Math.abs(p.y - oy) + Math.abs(p.z - oz) < 0.12) p.combo++; p.ground = 0; p.fall = p.y; p.kx = p.kz = 0; return;
  }
  const vx = p.vx + p.kx, vz = p.vz + p.kz; const bx = p.x, bz = p.z;
  if (w.move(p, vx * dt, vz * dt, MOVE.r, MOVE.h)) { const ax = (p.x - bx) / dt, az = (p.z - bz) / dt; const f = hyp(vx, vz) || 1, along = clamp((ax * vx + az * vz) / (f * f), 0, 1); if (along < 0.7) { p.kx *= 0.6; p.kz *= 0.6; } }
  const g = w.ground(p.x, p.z, p.y, MOVE.r);
  if (p.ground) {
    if (g >= p.y - 0.5 && p.vy <= 0) { p.y = g > p.y ? Math.min(g, p.y + Math.max(5.5 * dt, (g - p.y) * 0.35)) : Math.max(g, p.y - 7 * dt); p.vy = 0; p.air = 0; p.fall = p.y; return; }
    p.ground = 0; p.air = 0; p.fall = p.y;
  }
  p.air += dt; p.vy -= MOVE.gravity * (p.float > 0 && p.vy < 0 ? 0.32 : 1) * dt; if (p.vy < -24) p.vy = -24; p.y += p.vy * dt;
  if (p.y > p.fall) p.fall = p.y;
  if (p.vy <= 0 && p.y <= g) { const drop = p.fall - g, v = p.vy; p.y = g; p.vy = 0; p.ground = 1; p.air = 0; p.float = 0; h.ev('land', drop, v); }
  if (p.y < PIT_Y * 0.55 && p.act !== A.DEAD) h.ev('pit', 0, 0);
}
