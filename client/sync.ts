/**
 * Keeps the player's own body ahead of the server and everybody else slightly behind it.
 * Own steps run at once and are replayed on top of every confirmed state; others are drawn between two snapshots.
 */
import { A, CLASS_IDS } from '../shared/defs';
import type { Derived } from '../shared/derive';
import { clamp, clamp01, damp, hyp, lerp, lerpAngle } from '../shared/math';
import { DT, Hooks, PState, dashing, stepPlayer } from '../shared/player';
import type { World } from '../shared/world';
import { EntSnap, Snap, WireInput, decodeSnap, encodeInputs } from '../sim/wire';
import { Actor, AnyActor, CenserActor, MimicActor, State, isMob } from './anim/actor';
import type { Engine } from './render/engine';

export interface Ent { id: number; k: number; a: AnyActor; s: State; buf: { t: number; e: EntSnap }[]; dead: boolean; seen: boolean; shown: boolean; name: string; r: number; h: number; dist: number; lastAct: number; glint: number; f: number }
const now = () => performance.now() / 1000;

export class Sync {
  p: PState | null = null; prev = { x: 0, y: 0, z: 0 }; err = { x: 0, y: 0, z: 0 }; pending: WireInput[] = []; private out: WireInput[] = []; seq = 0; acc = 0; alpha = 0; steps = 0;
  /** `srv` is our best guess of the server's present, `rt` is the moment other bodies are drawn at */
  srv = 0; rt = 0; private off = 0; private jit = 0.01; delay = 0.08; ready = false; ring = 999; last = 0; lastAt = 0; snaps = 0;
  ents = new Map<number, Ent>(); private latest = new Set<number>(); corrections = 0;
  onSpawn: (e: Ent) => void = () => {}; onGone: (e: Ent) => void = () => {}; onAct: (e: Ent, was: number) => void = () => {}; tierOf: (id: number) => number = () => 0; sizeOf: (k: number) => [number, number] = () => [0.36, 1.75];
  constructor(private e: Engine, private w: World, public d: Derived, private send: (b: ArrayBuffer) => void) {}
  private quiet: Hooks = { ev: () => {}, separate: (p) => this.separate(p), ahead: (p, dx, dz) => this.ahead(p, dx, dz) };
  /** whom a leaping blow must not run through; friends do not stand in its way */
  friend: (id: number) => boolean = () => false;
  private ahead(p: PState, dx: number, dz: number): number {
    let best = 99; for (const e of this.ents.values()) { if (e.dead || this.friend(e.id)) continue; const ex = e.s.x - p.x, ez = e.s.z - p.z, along = ex * dx + ez * dz; if (along <= 0 || along > 9 || Math.abs(e.s.y - p.y) > 1.6 || Math.abs(ex * dz - ez * dx) > (e.r + 0.36) * 0.95) continue; best = Math.min(best, along - e.r - 0.36 - 0.45); } return best;
  }
  /** bodies are soft: lean out of whoever we are standing in, the server does the same */
  separate(p: PState) {
    if (dashing(p) || p.veil > 0 || p.act === A.DEAD) return;
    for (const e of this.ents.values()) { if (e.dead || (e.f & 4) !== 0 || Math.abs(e.s.y - p.y) > 1.4) continue; const dx = p.x - e.s.x, dz = p.z - e.s.z, min = (0.36 + e.r) * 0.92, m = hyp(dx, dz); if (m >= min || m < 1e-3) continue; const k = (min - m) * 0.3 * (isMob(e.k) ? (e.r > 0.8 ? 1.9 : e.r > 0.45 ? 1.3 : 0.75) : 1); this.w.move(p, (dx / m) * k, (dz / m) * k, 0.36, 1.75); }
  }
  /** one 60 Hz step of our own body */
  step(i: Omit<WireInput, 'seq' | 'rt'>, hooks: Hooks) {
    const p = this.p; if (!p) return; const q: WireInput = { seq: ++this.seq, b: i.b, yaw: Math.fround(i.yaw), pitch: Math.fround(i.pitch), mx: Math.round(i.mx * 100) / 100, mz: Math.round(i.mz * 100) / 100, rt: this.rt };
    this.prev.x = p.x; this.prev.y = p.y; this.prev.z = p.z; stepPlayer(p, q, this.d, this.w, { ev: hooks.ev, separate: this.quiet.separate, ahead: this.quiet.ahead }); this.pending.push(q); if (this.pending.length > 90) this.pending.shift(); this.out.push(q); this.steps++;
    if (hyp(p.x - this.prev.x, p.z - this.prev.z) > 1.5) { this.prev.x = p.x; this.prev.y = p.y; this.prev.z = p.z; }
    if (this.out.length >= 2) { this.send(encodeInputs(this.out)); this.out = []; }
  }
  /** where the eyes are between two steps */
  pos(out: { x: number; y: number; z: number }) { const p = this.p!, a = this.alpha; out.x = lerp(this.prev.x, p.x, a) + this.err.x; out.y = lerp(this.prev.y, p.y, a) + this.err.y; out.z = lerp(this.prev.z, p.z, a) + this.err.z; return out; }

  onSnap(b: ArrayBuffer): Snap {
    const s = decodeSnap(b), n = now(), sample = s.time - n; this.snaps++; this.ring = s.ring; this.last = s.time; this.lastAt = n;
    if (!this.ready || Math.abs(sample - this.off) > 0.6) { this.off = sample; this.jit = 0.01; this.srv = s.time; this.rt = s.time - this.delay; this.ready = true; } else { const e = sample - this.off; this.jit = this.jit * 0.96 + Math.abs(e) * 0.04; this.off += e * (e > 0 ? 0.12 : 0.03); }
    if (s.self) {
      const old = this.p; while (this.pending.length && this.pending[0].seq <= s.ack) this.pending.shift(); const q = s.self; for (const i of this.pending) stepPlayer(q, i, this.d, this.w, this.quiet);
      if (old) { const dx = q.x - old.x, dy = q.y - old.y, dz = q.z - old.z, m = Math.sqrt(dx * dx + dy * dy + dz * dz); if (m > 0.02) this.corrections++; if (m > 3.2) { this.err.x = this.err.y = this.err.z = 0; this.prev.x = q.x; this.prev.y = q.y; this.prev.z = q.z; } else { this.prev.x += dx; this.prev.y += dy; this.prev.z += dz; this.err.x -= dx; this.err.y -= dy; this.err.z -= dz; } } else { this.prev.x = q.x; this.prev.y = q.y; this.prev.z = q.z; }
      this.p = q;
    } else this.p = null;
    this.latest.clear();
    for (const e of s.ents) {
      this.latest.add(e.id); let o = this.ents.get(e.id); if (o?.dead && e.act !== A.DEAD) continue;
      if (!o) { const st: State = { x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, act: e.act, t: e.t, ex: e.ex, hp: e.hp, f: e.f, vx: 0, vz: 0, vy: 0 }; const a = e.k === 21 ? new MimicActor(this.e, e.id, e.k, st) : e.k === 32 ? new CenserActor(this.e, e.id, e.k, st) : new Actor(this.e, e.id, e.k, this.tierOf(e.id), st); const [r, h] = this.sizeOf(e.k); o = { id: e.id, k: e.k, a, s: st, buf: [], dead: false, seen: true, shown: true, name: '', r, h, dist: 0, lastAct: -1, glint: 0, f: e.f }; this.ents.set(e.id, o); this.onSpawn(o); }
      o.buf.push({ t: s.time, e }); if (o.buf.length > 24) o.buf.shift();
    }
    return s;
  }
  kill(id: number, kx: number, kz: number) { const o = this.ents.get(id); if (!o || o.dead) return o; o.dead = true; o.a.die(kx, kz); return o; }
  drop(o: Ent) { this.ents.delete(o.id); this.onGone(o); o.a.dispose(); }

  /** advances clocks and every visible body */
  update(dt: number, eye: { x: number; y: number; z: number }, sees: (x: number, z: number) => boolean) {
    const n = now(), want = clamp(0.036 + this.jit * 2.6, 0.045, 0.2); this.delay = damp(this.delay, want, 1.2, dt); this.srv = n + this.off; const target = this.srv - this.delay; this.rt += dt; if (Math.abs(target - this.rt) > 0.4) this.rt = target; else this.rt += (target - this.rt) * Math.min(1, dt * 4);
    const k = Math.exp(-dt * 11); this.err.x *= k; this.err.y *= k; this.err.z *= k;
    for (const o of this.ents.values()) {
      const b = o.buf, s = o.s; let i = b.length - 1; while (i > 0 && b[i].t > this.rt) i--; const p = b[i], q = b[Math.min(i + 1, b.length - 1)];
      if (!o.dead || (!isMob(o.k) && this.latest.has(o.id))) {
        const span = q.t - p.t, u = span > 0 ? clamp01((this.rt - p.t) / span) : 0, far = hyp(q.e.x - p.e.x, q.e.z - p.e.z) > 2.6 || span > 0.5; const v = far ? (u < 0.5 ? 0 : 1) : u;
        s.x = lerp(p.e.x, q.e.x, v); s.y = lerp(p.e.y, q.e.y, v); s.z = lerp(p.e.z, q.e.z, v); s.yaw = lerpAngle(p.e.yaw, q.e.yaw, v); s.pitch = lerp(p.e.pitch, q.e.pitch, v); s.hp = lerp(p.e.hp, q.e.hp, v); if (span > 0 && !far) { s.vx = damp(s.vx, (q.e.x - p.e.x) / span, 16, dt); s.vz = damp(s.vz, (q.e.z - p.e.z) / span, 16, dt); s.vy = (q.e.y - p.e.y) / span; } else if (this.rt > p.t + 0.12) { s.vx *= 0.9; s.vz *= 0.9; }
        // an action that began between the two snapshots starts at its own moment, not at the next packet
        const began = q.t - q.e.t; if (q.e.act !== p.e.act && this.rt >= began) { s.act = q.e.act; s.t = this.rt - began; s.ex = q.e.ex; s.f = q.e.f; } else { s.act = p.e.act; s.t = q.e.act === p.e.act && q.e.t >= p.e.t ? lerp(p.e.t, q.e.t, u) : p.e.t + (this.rt - p.t); s.ex = p.e.ex; s.f = p.e.f; } o.f = s.f;
        while (b.length > 2 && b[1].t < this.rt - 0.1) b.shift();
        if (s.act !== o.lastAct) { const was = o.lastAct; o.lastAct = s.act; if (was !== -1 || s.act) this.onAct(o, was); if (!isMob(o.k) && s.act === A.DEAD && !o.dead) { o.dead = true; o.a.die(0, 0); } }
      }
      const live = this.latest.has(o.id); if (o.dead ? o.a.deadT > 4.4 && (!live || isMob(o.k)) : !live && this.rt > (b[b.length - 1]?.t ?? 0) + 0.12) { this.drop(o); continue; }
      o.dist = Math.hypot(s.x - eye.x, s.y + 1 - eye.y, s.z - eye.z); o.seen = o.dist < 5 || sees(s.x, s.z); const show = o.seen && o.dist < 50; if (show !== o.shown) { o.shown = show; o.a.show(show); } if (show) o.a.update(dt, (x, z) => this.w.floorAt(x, z), o.dist); else if (o.dead) o.a.deadT += dt;
    }
  }
  clear() { for (const o of [...this.ents.values()]) { this.ents.delete(o.id); o.a.dispose(); } this.pending = []; this.out = []; }
}
export const classOf = (k: number) => CLASS_IDS[k];
export { DT };
