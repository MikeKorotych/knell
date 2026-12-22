/** The crypt behind the menus: a real chapel from the generator with the chosen hero standing in it. */
import * as THREE from 'three';
import { CLASS_IDS, ClassId } from '../shared/defs';
import { CELL, N } from '../shared/dungeon';
import { makeLevel } from '../shared/level';
import { damp } from '../shared/math';
import type { World } from '../shared/world';
import { Actor, State } from './anim/actor';
import type { Engine } from './render/engine';
import { Fx } from './render/fx';
import { LevelView, buildLevel } from './render/level';
import { visibleCells } from './render/visibility';

/** where the party may stand around the hero: aside, behind, turned */
const PLACES = [[-1.15, 0.75, -0.25], [1.15, 0.75, 0.25], [0.6, 1.7, 0.1], [-0.6, 1.7, -0.1], [1.5, 2.2, 0.2], [-1.5, 2.2, -0.2], [0, 2.8, 0], [0.95, 3.2, 0.1], [-0.95, 3.2, -0.1], [0.3, 3.9, 0], [1.6, 4, 0.1]];
interface Fig { a: Actor; s: State; key: string; x: number; z: number; turn: number }
export class Stage {
  private w: World; private lv: LevelView; private fx: Fx | null = null; private vis = new Uint8Array(N * N); private figs: Fig[] = []; private spot; private places: number[][]; private t = 0; on = false; turn = 0; private shift = 0; want = 0; private flare = 0; private mx = 0; private my = 0; private sx = 0; private sy = 0; zoom = 0; private zk = 0;
  constructor(private e: Engine, seed: number, room = 'chapel') {
    const { d, w } = makeLevel(seed); this.w = w; this.lv = buildLevel(d, w); const r = d.rooms.find((o) => o.type === room) ?? d.rooms[0];
    // stand on open floor with the longest clear view behind the hero
    let best = { x: r.cx, z: r.cz, yaw: 0, s: -1 }; for (let x = r.x0 * CELL + 3; x < r.x1 * CELL - 3; x += 1) for (let z = r.z0 * CELL + 3; z < r.z1 * CELL - 3; z += 1) { const y = w.floorAt(x, z); if (y > 40 || y < -5) continue; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, bx = Math.sin(a), bz = Math.cos(a), back = w.ray(x, y + 1.2, z, bx, 0, bz, 24, 'solid')?.t ?? 24, front = w.ray(x, y + 1.2, z, -bx, 0, -bz, 6)?.t ?? 6, l = w.ray(x, y + 0.8, z, bz, 0, -bx, 3)?.t ?? 3, q = w.ray(x, y + 0.8, z, -bz, 0, bx, 3)?.t ?? 3; if (front < 4.6 || l < 1.6 || q < 1.6 || back < 7) continue; let lit = 0; for (const o of d.lights) { const dx = o.x - x, dz = o.z - z, f = dx * bx + dz * bz, sd = Math.abs(dx * bz - dz * bx); if (f > -1 && f < 14 && sd < 6 && Math.abs(o.y - y) < 5) lit += o.power / (1 + f * 0.12); } const s = Math.min(back, 16) * 0.5 + lit + Math.min(l, q); if (s > best.s) best = { x, z, yaw: a, s }; } }
    this.spot = { x: best.x, z: best.z, y: w.floorAt(best.x, best.z), yaw: best.yaw };
    // some of the places may hang over a ledge or stand in a wall
    const f = this.spot, rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw), at = (s: number, b: number) => [f.x + rx * s + Math.sin(f.yaw) * b, f.z + rz * s + Math.cos(f.yaw) * b] as const; this.places = [[0, 0, 0], ...PLACES.filter(([s, b]) => { const [x, z] = at(s, b); return w.navOpen(x, z) && Math.abs(w.floorAt(x, z) - f.y) < 0.4; })];
  }
  enter() { this.on = true; const e = this.e; e.setLevel(this.lv); this.fx = new Fx(e.fx, e.fxU); this.fx.setStatics(this.w.d.lights, this.w.d.beams); e.gloom.k = 0; e.post.fade = 0; e.dyn = []; e.lantern.on = false; e.post.exposure = 1.12; }
  leave() { if (!this.on) return; this.on = false; this.e.post.exposure = 1.32; for (const f of this.figs) f.a.dispose(); this.figs = []; this.fx?.dispose(); while (this.e.fx.children.length) this.e.fx.remove(this.e.fx.children[0]); this.e.casters.length = 0; this.fx = null; }
  /** who stands here: the hero first, then the party, beside him and behind, as many as there is room for */
  cast(l: { cls: ClassId; tier: number; id: string }[]) {
    if (!this.on) return; const f = this.spot, fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), rx = -fz, rz = fx; l = l.slice(0, this.places.length); l.forEach((o, i) => { const key = `${o.id}${o.cls}${o.tier}`, was = this.figs[i]; if (was?.key === key) return; was?.a.dispose(); const [side, back, turn] = this.places[i], x = f.x + rx * side - fx * back, z = f.z + rz * side - fz * back; const s: State = { x, y: this.w.floorAt(x, z), z, yaw: f.yaw, pitch: 0, act: 0, t: 0, ex: 0, hp: 1, f: 1, vx: 0, vz: 0, vy: 0 }; const a = new Actor(this.e, 900 + i, CLASS_IDS.indexOf(o.cls), o.tier, s); this.figs[i] = { a, s, key, x, z, turn }; if (i === 0 && was) this.flare = 1; if (i === 0) for (let k = 0; k < 46; k++) this.fx!.emit({ x: x + (Math.random() - 0.5) * 0.7, y: s.y + Math.random() * 1.8, z: z + (Math.random() - 0.5) * 0.7, vx: (Math.random() - 0.5) * 0.8, vy: 0.4 + Math.random(), vz: (Math.random() - 0.5) * 0.8, size: 0.012 + Math.random() * 0.012, life: 0.9 + Math.random(), c: [2.6, 1, 0.24], kind: 0, drag: 1.4 }); });
    while (this.figs.length > l.length) this.figs.pop()!.a.dispose();
  }
  /** a short flourish: show the first strike of the class */
  pose(act: number) { const f = this.figs[0]; if (f) { f.s.act = act; f.s.t = 0; f.s.ex = 0; } }
  pointer(x: number, y: number) { this.mx = x; this.my = y; }
  frame(dt: number) {
    if (!this.on || !this.fx) return; this.t += dt; const e = this.e, f = this.spot, c = e.cam, T = this.t; this.shift = damp(this.shift, this.want, 4, dt); this.zk = damp(this.zk, this.zoom, 3.4, dt); this.sx = damp(this.sx, this.mx, 3, dt); this.sy = damp(this.sy, this.my, 3, dt); this.flare = Math.max(0, this.flare - dt * 1.6);
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), rx = -fz, rz = fx, D = 3.55 - this.zk * 0.9, off = this.shift; const h = this.w.ray(f.x, f.y + 1.4, f.z, fx, 0, fz, D + 0.3, 'solid'), dist = h ? Math.max(1.8, h.t - 0.3) : D; c.fov = 44; c.updateProjectionMatrix();
    c.position.set(f.x + fx * dist + rx * (off + this.sx * 0.16) + rx * Math.sin(T * 0.21) * 0.03, f.y + 1.42 + this.sy * 0.07 + Math.sin(T * 0.3) * 0.02, f.z + fz * dist + rz * (off + this.sx * 0.16)); c.rotation.set(-0.045 - this.sy * 0.012, f.yaw + Math.PI + this.sx * 0.022, 0, 'YXZ'); c.updateMatrixWorld();
    visibleCells(this.w.d, c.position.x, c.position.z, this.vis); e.levelVisible = this.vis;
    // a warm key from one side, a cold rim from behind
    const k = 1 + this.flare * 2.2, fl = 1 + Math.sin(T * 9) * 0.03 + Math.sin(T * 23) * 0.02; e.addLight(f.x + fx * 1.7 + rx * 1.35, f.y + 2.05, f.z + fz * 1.7 + rz * 1.35, [1, 0.66, 0.38], 7.6 * k * fl, 6.5, 0.2, 801); e.addLight(f.x - fx * 1.5 - rx * 1.25, f.y + 2.2, f.z - fz * 1.5 - rz * 1.25, [0.42, 0.58, 1], 3.6, 3.6, 0.2, 802); e.addLight(f.x + fx * 2 - rx * 1.6, f.y + 1, f.z + fz * 2 - rz * 1.6, [0.9, 0.5, 0.3], 1.3, 5, 0.2, 803);
    for (const g of this.figs) { const s = g.s; s.t += dt; if (s.act && s.t > 1.15) { s.act = 0; s.t = 0; } s.yaw = f.yaw + g.turn + (g === this.figs[0] ? this.turn + this.sx * -0.12 : 0); g.a.update(dt, (x, z) => this.w.floorAt(x, z), 3); if (g.a.cls === 'hexer' && Math.random() < dt * 22) this.fx.emit({ x: g.a.tip.x, y: g.a.tip.y, z: g.a.tip.z, vy: 0.5, size: 0.014, life: 0.7, c: [3, 1.2, 0.3], kind: 0 }); if (g.a.cls === 'hexer') e.addLight(g.a.tip.x, g.a.tip.y, g.a.tip.z, [1, 0.45, 0.12], 1.6, 4, 0.1, 810); }
    if (Math.random() < dt * 14) { const q = Math.random(); this.fx.emit({ x: f.x + fx * (q * 3) + rx * (Math.random() - 0.5) * 4, y: f.y + Math.random() * 2.4, z: f.z + fz * (q * 3) + rz * (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 0.1, vy: 0.04, vz: (Math.random() - 0.5) * 0.1, size: 0.007, life: 4, c: [0.5, 0.36, 0.2], a: 0.8, kind: 0 }); }
    this.fx.update(dt); e.post.fade = damp(e.post.fade, 1, 2.4, dt); e.post.desat = damp(e.post.desat, 0, 3, dt); void THREE;
  }
}
