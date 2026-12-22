/** Everything in flight and everything that burns, freezes or falls from above. Purely visual: hits are decided by the server. */
import * as THREE from 'three';
import { fwdX, fwdZ, hyp } from '../shared/math';
import type { World } from '../shared/world';
import { plain } from './anim/actor';
import type { Sound } from './audio';
import { geo } from './render/assets';
import type { Engine } from './render/engine';
import type { Fx, Trail } from './render/fx';
import { modelMaterial } from './render/shading';
import type { Things } from './things';

type RGB = [number, number, number];
interface Look { model?: string; size?: number; c: RGB; light?: number; trail?: number; spin?: number; fire?: number }
const LOOK: Record<string, Look> = {
  arrow: { model: 'it_arrow', c: [0.75, 0.8, 0.9], trail: 0.12 }, volley: { model: 'it_arrow', c: [0.6, 0.9, 0.5], trail: 0.12 }, bone: { model: 'it_arrow', c: [0.95, 0.75, 0.5], trail: 0.14 },
  knife: { model: 'it_dagger_0', size: 0.85, c: [0.7, 0.8, 1], trail: 0.1, spin: 22 }, fan: { model: 'it_dagger_0', size: 0.7, c: [0.7, 0.75, 1], trail: 0.1, spin: 26 },
  ember: { c: [1, 0.48, 0.12], light: 3.2, fire: 0.13 }, fireball: { c: [1, 0.42, 0.09], light: 8, fire: 0.3 }, frost: { c: [0.35, 0.7, 1], light: 5 }, hex: { c: [0.72, 0.16, 0.95], light: 3.4 }, orb: { c: [1, 0.45, 0.13], light: 1.9 },
  bile: { c: [0.45, 0.85, 0.12], light: 1.5 }, soul: { c: [0.3, 1.1, 0.4], light: 3.6 }, chain: { c: [0.6, 0.5, 0.42] }, crest: { c: [0.2, 0.85, 0.95], light: 3.6 },
  wave: { c: [1, 0.72, 0.3], light: 4 }, bomb: { model: 'it_bomb', size: 1.2, c: [1, 0.55, 0.15], light: 1.2, spin: 9 }, hook: { c: [0.6, 0.5, 0.42] }, oil: { model: 'it_oil', size: 1.2, c: [1, 0.5, 0.12], light: 1.4, spin: 9 },
  shield: { model: 'it_shield_0', size: 0.95, c: [1, 0.8, 0.4], trail: 0.2, spin: 20, light: 1.6 }, blast: { model: 'it_arrow', c: [1, 0.5, 0.15], trail: 0.14, light: 4.5 }, spark: { c: [0.5, 0.8, 1.6], light: 3 },
};
interface Shot { id: number; kind: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; life: number; src: number; mine: boolean; ox: number; oy: number; oz: number; mesh: THREE.Mesh | null; chain: THREE.Mesh | null; trail: Trail | null; done: boolean; age: number; chg: number; hidden: boolean; prey?: number }
export interface Zone { id: number; kind: string; x: number; y: number; z: number; yaw: number; r: number; hx: number; delay: number; life: number; src: number; team: number; t: number; mesh?: THREE.Mesh | null; own: boolean; snd: boolean }
const roped = (k: string) => k === 'hook' || k === 'chain';

let hookGeo: THREE.BufferGeometry | null = null, linkGeo: THREE.BufferGeometry | null = null, trapGeo: THREE.BufferGeometry | null = null;
const merge = (list: THREE.BufferGeometry[]) => { const o = new THREE.BufferGeometry(), idx: number[] = [], pos: number[] = [], nor: number[] = []; let n = 0; for (const g of list) { const p = g.attributes.position, q = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(q.getX(i), q.getY(i), q.getZ(i)); } for (let i = 0; i < g.index!.count; i++) idx.push(g.index!.getX(i) + n); n += p.count; } o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setIndex(idx); return o; };
const STEEL: RGB = [120, 112, 104];
const hook = () => (hookGeo ??= plain(merge([new THREE.TorusGeometry(0.13, 0.024, 7, 18, Math.PI * 1.35).rotateZ(-0.5), new THREE.ConeGeometry(0.045, 0.16, 7).translate(0.1, 0.13, 0), new THREE.CylinderGeometry(0.025, 0.03, 0.2, 7).translate(-0.03, -0.2, 0)]), STEEL, 0.42, 1));
/** two metres of chain, stretched and repeated by scaling */
const link = () => (linkGeo ??= plain(merge(Array.from({ length: 24 }, (_, i) => { const g = new THREE.TorusGeometry(0.026, 0.0085, 5, 9).scale(1, 1.5, 1); if (i & 1) g.rotateY(Math.PI / 2); return g.translate(0, (i + 0.5) / 24, 0); })), STEEL, 0.5, 1));
const trap = () => (trapGeo ??= (() => { const l: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.33, 0.022, 6, 26).rotateX(Math.PI / 2), new THREE.CylinderGeometry(0.1, 0.12, 0.03, 12), new THREE.BoxGeometry(0.7, 0.018, 0.05)]; for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; l.push(new THREE.ConeGeometry(0.022, 0.13, 4).translate(0, 0.07, 0).rotateZ(-0.35).rotateY(-a).translate(Math.cos(a) * 0.33, 0, Math.sin(a) * 0.33)); } return plain(merge(l), [92, 82, 74], 0.55, 1); })());

export class Shots {
  list: Shot[] = []; zones = new Map<number, Zone>(); private mat = modelMaterial('rigid'); private hot = modelMaterial('rigid'); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0); private nid = -1; private rains = new Map<number, number>();
  /** where a shooter's weapon is right now, for the first metres of the flight */
  muzzle: (src: number, out: THREE.Vector3) => boolean = () => false; where: (src: number, out: { x: number; y: number; z: number }) => boolean = () => false; bodies: () => Iterable<{ id: number; x: number; y: number; z: number; r: number; h: number }> = () => []; foe: (z: Zone, dt: number, on: number, key: number, clock: number) => boolean = () => false; foeEnd: (z: Zone) => void = () => {}; me = 0; team = 0; shake: (x: number, y: number, z: number, k: number, r: number) => void = () => {};
  private at = { x: 0, y: 0, z: 0 }; private by = { x: 0, y: 0, z: 0 };
  private falls: { t: number; x: number; y: number; z: number }[] = [];
  constructor(private e: Engine, private fx: Fx, private w: World, private snd: Sound, private things: Things) { this.hot.uniforms.uRim.value.set(1, 0.35, 0.08, 0.5); }

  add(o: { id?: number; kind: string; x: number; y: number; z: number; v: number[]; g: number; life: number; src: number; chg?: number }, late: number, mine: boolean) {
    const L = LOOK[o.kind] ?? LOOK.ember, s: Shot = { id: o.id ?? this.nid--, kind: o.kind, x: o.x, y: o.y, z: o.z, vx: o.v[0], vy: o.v[1], vz: o.v[2], g: o.g, life: o.life, src: o.src, mine, ox: 0, oy: 0, oz: 0, mesh: null, chain: null, trail: null, done: false, age: 0, chg: o.chg ?? 0, hidden: false };
    if (L.model || roped(o.kind)) { s.mesh = new THREE.Mesh(roped(o.kind) ? hook() : geo(L.model!), o.kind === 'bomb' || o.kind === 'oil' ? this.hot : this.mat); s.mesh.scale.setScalar(o.kind === 'chain' ? 1.6 : L.size ?? 1); s.mesh.frustumCulled = false; this.e.scene.add(s.mesh); }
    if (roped(o.kind)) { s.chain = new THREE.Mesh(link(), this.mat); s.chain.frustumCulled = false; this.e.scene.add(s.chain); }
    if (L.trail) s.trail = this.fx.trail(L.c.map((c) => c * (s.chg > 0.95 ? 1.1 : 0.5)) as RGB, L.trail);
    if (this.muzzle(o.src, this.v)) { s.ox = this.v.x - s.x; s.oy = this.v.y - s.y; s.oz = this.v.z - s.z; if (Math.hypot(s.ox, s.oy, s.oz) > 2.5) s.ox = s.oy = s.oz = 0; }
    this.list.push(s); if (late > 0) this.advance(s, Math.min(late, 0.3), false); return s;
  }
  /** the server's name for a shot we already drew ourselves */
  adopt(kind: string, id: number): boolean { const s = this.list.find((q) => q.mine && q.id < 0 && q.kind === kind); if (!s) return false; s.id = id; return true; }
  /** `prey` is the one a chain has caught: its end stays on them until they are pulled in */
  end(id: number, hit: number, x: number, y: number, z: number, n?: number[], prey = 0) { const s = this.list.find((q) => q.id === id); if (!s) return; if (hit === 1 && prey && roped(s.kind)) { s.done = true; s.x = x; s.y = y; s.z = z; s.ox = s.oy = s.oz = 0; s.prey = prey; s.life = 1.2; return; } if (!s.done) { if (hit === 2) this.impact(s, x, y, z, n ?? [0, 1, 0]); else if (hit === 1 && roped(s.kind)) { s.x = x; s.y = y; s.z = z; } } s.done = true; s.life = Math.min(s.life, roped(s.kind) ? 0.35 : 0); }

  private impact(s: Shot, x: number, y: number, z: number, n: number[]) {
    s.done = true; const f = this.w.floorAt(x, z), fl = f > 40 ? y : f, k = s.kind;
    if (k === 'shield') { this.fx.sparks(x, y, z, n[0], n[2], 18, fl, [1, 0.85, 0.5]); this.snd.play('block', { x, y, z, v: 0.8, r: 1.2 }); }
    else if (k === 'arrow' || k === 'bone' || k === 'volley' || k === 'knife' || k === 'fan') { this.things.stick(k, x, y, z, s.vx, s.vy, s.vz); this.fx.sparks(x + n[0] * 0.03, y, z + n[2] * 0.03, n[0], n[2], 5, fl, [1, 0.75, 0.45]); this.fx.dust(x, y, z, 2, 0.1); this.snd.play(k === 'knife' || k === 'fan' ? 'clank' : 'arrow_hit', { x, y, z, v: 0.5 }); }
    else if (k === 'ember') { this.fx.fire(x + n[0] * 0.1, y, z + n[2] * 0.1, 6, 0.24); this.fx.embers(x + n[0] * 0.1, y, z + n[2] * 0.1, 8, 0.15); this.e.addLight(x + n[0] * 0.3, y + 0.1, z + n[2] * 0.3, [1, 0.45, 0.12], 5, 5, 0.22); this.snd.play('fire_hit', { x, y, z, v: 0.6 }); if (Math.abs(n[1]) > 0.7) this.fx.ground.add(2, x, fl, z, 0.3, 14, [1, 0.3, 0.05]); }
    else if (k === 'orb') { this.fx.fire(x + n[0] * 0.1, y, z + n[2] * 0.1, 4, 0.2); this.fx.embers(x, y, z, 10, 0.15); this.e.addLight(x + n[0] * 0.3, y + 0.1, z + n[2] * 0.3, [1, 0.5, 0.15], 4, 5, 0.2); this.snd.play('fire_hit', { x, y, z, v: 0.45, r: 1.2 }); }
    else if (k === 'hex' || k === 'soul') { const c: RGB = k === 'soul' ? [0.5, 2, 0.7] : [1.6, 0.4, 2.2]; for (let i = 0; i < 12; i++) this.fx.emit({ x, y, z, vx: n[0] * 2 + (Math.random() - 0.5) * 3, vy: Math.random() * 2, vz: n[2] * 2 + (Math.random() - 0.5) * 3, size: 0.02 + Math.random() * 0.03, life: 0.5, c, kind: 0, drag: 2 }); this.snd.play('hex_hit', { x, y, z, v: 0.5 }); }
    else if (roped(k)) { this.fx.sparks(x, y, z, n[0], n[2], 14, fl); this.snd.play('clank', { x, y, z, v: 0.8 }); s.life = Math.min(s.life, 0.25); }
  }
  private advance(s: Shot, dt: number, local: boolean) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n && !s.done; i++) {
      s.vy -= s.g * h; const m = Math.hypot(s.vx, s.vy, s.vz) || 1, st = m * h, wall = this.w.ray(s.x, s.y, s.z, s.vx / m, s.vy / m, s.vz / m, st + 0.05);
      if (wall) { s.x += (s.vx / m) * wall.t; s.y += (s.vy / m) * wall.t; s.z += (s.vz / m) * wall.t; if (s.kind === 'fireball' || s.kind === 'frost' || s.kind === 'bomb' || s.kind === 'oil' || s.kind === 'blast' || s.kind === 'bile') { if (s.kind === 'bomb' && Math.abs(wall.ny) < 0.5) { /* the server decides */ } s.done = true; s.life = Math.min(s.life, 0.3); } else this.impact(s, s.x, s.y, s.z, [wall.nx, wall.ny, wall.nz]); return; }
      s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h; s.age += h;
      // our own shots vanish into whoever we see them reach; the server's answer brings the blood
      if (local && s.mine && s.kind !== 'wave') for (const b of this.bodies()) if (b.id !== s.src && hyp(b.x - s.x, b.z - s.z) < b.r + 0.12 && s.y > b.y - 0.1 && s.y < b.y + b.h + 0.1) { s.done = true; s.life = Math.min(s.life, s.kind === 'hook' ? 0.4 : 0.12); return; }
    }
  }
  update(dt: number, clock: number) {
    const fx = this.fx, keep: Shot[] = [];
    for (const s of this.list) {
      s.life -= dt; if (!s.done) this.advance(s, dt, true); if (s.prey && this.where(s.prey, this.at)) { s.x = this.at.x; s.y = this.at.y + 1.05; s.z = this.at.z; if (s.life > 0.12 && this.where(s.src, this.by) && hyp(this.by.x - s.x, this.by.z - s.z) < 1.9) s.life = 0.12; } const k = Math.exp(-dt * 9); s.ox *= k; s.oy *= k; s.oz *= k; const x = s.x + s.ox, y = s.y + s.oy, z = s.z + s.oz, L = LOOK[s.kind] ?? LOOK.ember, m = Math.hypot(s.vx, s.vy, s.vz) || 1; this.v.set(s.vx / m, s.vy / m, s.vz / m);
      if (s.life <= 0) { if (s.mesh) this.e.scene.remove(s.mesh); if (s.chain) this.e.scene.remove(s.chain); if (s.trail) { const t = s.trail; setTimeout(() => fx.dropTrail(t), 300); } continue; } keep.push(s);
      if (s.mesh) { s.mesh.visible = !s.done || roped(s.kind) || s.kind === 'bomb'; s.mesh.quaternion.setFromUnitVectors(this.up, this.v); if (L.spin && !s.done) s.mesh.quaternion.multiply(this.q.setFromAxisAngle(this.v.set(s.kind === 'bomb' ? 1 : 0, 0, s.kind === 'bomb' ? 0 : 1), s.age * L.spin)); s.mesh.position.set(x, y, z); this.v.set(s.vx / m, s.vy / m, s.vz / m); if (s.kind === 'arrow' || s.kind === 'bone' || s.kind === 'volley' || s.kind === 'blast') s.mesh.position.addScaledVector(this.v, -0.36); }
      if (s.trail && !s.done) { const w = s.chg > 0.95 ? 0.045 : 0.022; s.trail.push(x - this.v.z * w, y - w, z + this.v.x * w, x + this.v.z * w, y + w, z - this.v.x * w); }
      if (s.chain && this.muzzle(s.src, this.v)) { const dx = x - this.v.x, dy = y - this.v.y, dz = z - this.v.z, d = Math.hypot(dx, dy, dz) || 0.01; s.chain.position.copy(this.v); s.chain.quaternion.setFromUnitVectors(this.up, this.v.set(dx / d, dy / d, dz / d)); s.chain.scale.set(1.6, d, 1.6); }
      if (s.done) continue; if (L.light) this.e.addLight(x, y, z, L.c, L.light * (0.6 + s.chg * 0.6), 4 + L.light * 0.6, 0.1, 40000 + (Math.abs(s.id) % 9000));
      const j = () => (Math.random() - 0.5), n = Math.random() < dt * 90 ? 1 : 0;
      if (s.kind === 'blast') { fx.emit({ x, y, z, size: 0.3, life: 0.05, c: [4, 1.8, 0.5], kind: 0 }); for (let i = 0; i < 2; i++) fx.embers(x + j() * 0.1, y + j() * 0.1, z + j() * 0.1, 1, 0.08); }
      else if (s.kind === 'ember' || s.kind === 'fireball') { const r = L.fire! * (s.kind === 'fireball' ? 0.65 + s.chg * 0.75 : 1); fx.emit({ x, y, z, size: r * 1.5, life: 0.05, c: [5, 2.1, 0.5], kind: 0 }); for (let i = 0; i < (s.kind === 'fireball' ? 2 : 1); i++) fx.emit({ x: x + j() * r, y: y + j() * r, z: z + j() * r, vx: s.vx * 0.12, vy: s.vy * 0.12 + 0.6, vz: s.vz * 0.12, size: r * (0.8 + Math.random() * 0.6), grow: -r * 1.6, life: 0.26 + Math.random() * 0.14, c: [1, 1, 1], kind: 4 }); if (n) fx.embers(x, y, z, 1, r * 0.4); if (s.kind === 'fireball' && Math.random() < dt * 30) fx.emit({ x, y, z, vy: 0.4, size: r * 0.7, grow: 0.5, life: 0.7, c: [0.06, 0.05, 0.05], a: 0.35, kind: 1 }); }
      else if (s.kind === 'frost') { fx.emit({ x, y, z, size: 0.34, life: 0.05, c: [1.2, 2.6, 4.5], kind: 0 }); for (let i = 0; i < 2; i++) fx.emit({ x: x + j() * 0.2, y: y + j() * 0.2, z: z + j() * 0.2, vx: j(), vy: j() - 0.2, vz: j(), size: 0.016 + Math.random() * 0.02, life: 0.5, c: [1.2, 2.2, 3.4], kind: 0, g: 1 }); if (Math.random() < dt * 40) fx.emit({ x, y, z, size: 0.14, grow: 0.5, life: 0.5, c: [0.3, 0.45, 0.6], a: 0.25, kind: 1 }); }
      else if (s.kind === 'orb') { fx.emit({ x, y, z, size: 0.2, life: 0.05, c: [2.4, 0.85, 0.2], kind: 0 }); fx.emit({ x: x + j() * 0.1, y: y + j() * 0.1, z: z + j() * 0.1, vx: s.vx * 0.1, vy: 0.4, vz: s.vz * 0.1, size: 0.11 + Math.random() * 0.06, grow: -0.2, life: 0.3, c: [0.6, 0.5, 0.45], kind: 4 }); if (Math.random() < dt * 26) fx.emit({ x, y, z, size: 0.12, grow: 0.34, life: 0.6, c: [0.12, 0.1, 0.09], a: 0.5, kind: 1 }); }
      else if (s.kind === 'bile') { fx.emit({ x, y, z, size: 0.16, life: 0.05, c: [0.9, 1.9, 0.25], kind: 0 }); for (let i = 0; i < 2; i++) fx.emit({ x: x + j() * 0.12, y: y + j() * 0.12, z: z + j() * 0.12, vx: s.vx * 0.3, vy: s.vy * 0.3, vz: s.vz * 0.3, size: 0.02 + Math.random() * 0.02, life: 0.4, c: [0.14, 0.24, 0.03], kind: 3, g: 6 }); if (Math.random() < dt * 30) fx.emit({ x, y, z, size: 0.12, grow: 0.3, life: 0.5, c: [0.08, 0.13, 0.03], a: 0.45, kind: 1 }); }
      else if (s.kind === 'soul') { fx.emit({ x, y, z, size: 0.34, life: 0.05, c: [0.7, 2.6, 0.9], kind: 0 }); for (let i = 0; i < 2; i++) { const a = s.age * 13 + i * Math.PI, r = 0.2; fx.emit({ x: x - (s.vz / m) * Math.cos(a) * r, y: y + Math.sin(a) * r, z: z + (s.vx / m) * Math.cos(a) * r, size: 0.07, grow: -0.1, life: 0.42, c: [0.4, 1.6, 0.6], kind: 0 }); } if (Math.random() < dt * 30) fx.emit({ x, y, z, size: 0.17, grow: 0.34, life: 0.7, c: [0.04, 0.12, 0.06], a: 0.5, kind: 1 }); }
      else if (s.kind === 'crest') { const px = -s.vz / m, pz = s.vx / m; for (let i = -5; i <= 5; i++) { const a = i / 5, b = (1 - a * a) * 0.7, X = x + px * a * 1.05 + (s.vx / m) * b, Z = z + pz * a * 1.05 + (s.vz / m) * b, h = (1 - a * a) * 0.9; fx.emit({ x: X, y: y - 0.5 + Math.random() * h, z: Z, vx: s.vx * 0.2, vy: 0.6, vz: s.vz * 0.2, size: 0.17, grow: -0.2, life: 0.18, c: [0.35, 1.5, 1.7], kind: 0 }); if (Math.random() < 0.5) fx.emit({ x: X, y: y - 0.5 + h, z: Z, vx: j() * 2, vy: 1.6 + Math.random() * 2, vz: j() * 2, size: 0.02 + Math.random() * 0.02, life: 0.7, c: [0.05, 0.16, 0.18], kind: 3, g: 11 }); } fx.emit({ x, y: y - 0.4, z, size: 0.4, grow: 0.7, life: 0.7, c: [0.06, 0.11, 0.12], a: 0.4, kind: 1 }); }
      else if (s.kind === 'hex') { fx.emit({ x, y, z, size: 0.27, life: 0.05, c: [2.4, 0.5, 3.4], kind: 0 }); fx.emit({ x: x + j() * 0.12, y: y + j() * 0.12, z: z + j() * 0.12, vy: 0.2, size: 0.03 + Math.random() * 0.04, grow: -0.05, life: 0.4, c: [1.1, 0.2, 1.7], kind: 0 }); if (Math.random() < dt * 25) fx.emit({ x, y, z, size: 0.13, grow: 0.3, life: 0.5, c: [0.08, 0.02, 0.1], a: 0.5, kind: 1 }); }
      else if (s.kind === 'wave') { const px = -s.vz / m, pz = s.vx / m; for (let i = -5; i <= 5; i++) { const a = i / 5, b = (1 - a * a) * 0.5; fx.emit({ x: x + px * a * 1.1 + (s.vx / m) * b, y: y - 0.35 + Math.abs(a) * 0.1, z: z + pz * a * 1.1 + (s.vz / m) * b, vy: 0.4, size: 0.12, grow: -0.2, life: 0.16, c: [3, 1.9, 0.7], kind: 0 }); } }
      else if (s.kind === 'bomb') { if (n) fx.sparks(x, y + 0.12, z, 0, 0, 2, y - 3); }
    }
    this.list = keep; this.drawZones(dt, clock);
  }

  // ---------------------------------------------------------------- zones
  zone(z: Omit<Zone, 'own' | 'snd'>) {
    const o: Zone = { ...z, own: z.team === this.team, snd: false }; this.zones.set(z.id, o);
    if (z.kind === 'trap') { o.mesh = new THREE.Mesh(trap(), this.mat); o.mesh.position.set(z.x, z.y + 0.02, z.z); o.mesh.rotation.y = z.yaw || z.id; o.mesh.userData.shadow = true; this.e.scene.add(o.mesh); this.snd.play('trap_set', { x: z.x, y: z.y, z: z.z, v: 0.6 }); }
    if (z.kind === 'firewall') this.snd.play('wall_fire', { x: z.x, y: z.y, z: z.z }); if (z.kind === 'meteor' && z.r > 4) this.snd.play('meteor_fall', { x: z.x, y: z.y + 4, z: z.z }); if (z.kind === 'rain') for (let t = 0; t < 3; t += Math.max(1, this.snd.len('arrows_rain') - 0.3)) this.snd.play('arrows_rain', { x: z.x, y: z.y + 3, z: z.z, delay: t }); if (z.kind === 'erupt') this.snd.play('hex_charge', { x: z.x, y: z.y, z: z.z, v: 0.7 }); if (z.kind === 'frostnova') this.snd.play('frost_shot', { x: z.x, y: z.y, z: z.z, v: 0.7 });
  }
  private at0 = { x: 0, y: 0, z: 0 };
  unzone(id: number) { const z = this.zones.get(id); if (!z) return; this.foeEnd(z); if (z.kind === 'inferno') this.snd.hum('inf' + (z.id % 3), 'fire_loop', 0); if (z.mesh) this.e.scene.remove(z.mesh); this.zones.delete(id); }
  private drawZones(dt: number, clock: number) {
    const fx = this.fx, G = fx.ground, bad: RGB = [1.4, 0.16, 0.05], ours: RGB = [0.9, 0.62, 0.2], R = Math.random;
    for (const z of [...this.zones.values()]) {
      z.t += dt; const on = z.t - z.delay, c = z.own ? ours : bad, key = 70000 + z.id; if (on > z.life + 0.6 && z.kind !== 'trap') { this.unzone(z.id); continue; }
      if (this.foe(z, dt, on, key, clock)) continue;
      const ring = (col: RGB, dur: number) => { const m = G.add(1, z.x, z.y, z.z, z.r, Math.max(0.05, dur - z.t), col, key, 0); m.max = dur; };
      if (z.kind === 'hallow') {
        const k = Math.min(1, z.t * 3) * Math.min(1, Math.max(0, (z.life + z.delay - z.t) * 1.6)), g: RGB = z.own ? [1.2 * k, 0.85 * k, 0.32 * k] : [1.3 * k, 0.4 * k, 0.14 * k]; G.add(4, z.x, z.y, z.z, z.r, 0.2, g, key, clock * 0.12); if (R() < dt * 30 * k) { const a = R() * 6.28, r = Math.sqrt(R()) * z.r; fx.emit({ x: z.x + Math.cos(a) * r, y: z.y + 0.05, z: z.z + Math.sin(a) * r, vy: 0.7 + R() * 0.9, size: 0.014 + R() * 0.016, life: 1.3, c: [g[0] * 2, g[1] * 2, g[2] * 2], kind: 0 }); } this.e.addLight(z.x, z.y + 1.5, z.z, z.own ? [1, 0.78, 0.36] : [1, 0.4, 0.16], 5 * k, 8.5, 0.15, key);
      } else if (z.kind === 'smoke') {
        const k = Math.min(1, z.t * 5) * Math.min(1, Math.max(0, z.life + z.delay - z.t)); let n = dt * 46 * k; while (R() < n) { n--; const a = R() * 6.28, r = Math.sqrt(R()) * z.r * 0.92, x = z.x + Math.cos(a) * r, q = z.z + Math.sin(a) * r, f = this.w.floorAt(x, q); if (Math.abs(f - z.y) > 2.5) continue; const b = 0.045 + R() * 0.05; fx.emit({ x, y: f + 0.3 + R() * 1.5, z: q, vx: (R() - 0.5) * 0.6, vy: 0.12, vz: (R() - 0.5) * 0.6, size: 0.85, grow: 0.35, life: 1.5 + R() * 0.6, c: z.own ? [b * 0.9, b, b * 1.5] : [b, b, b * 1.1], a: z.own ? 0.42 : 0.7, kind: 1 }); } if (z.own) G.add(1, z.x, z.y, z.z, z.r, 0.2, [0.2 * k, 0.24 * k, 0.5 * k], key, 0);
      } else if (z.kind === 'inferno') {
        const o = this.at0; if (this.where(z.src, o)) { z.x = o.x; z.y = o.y; z.z = o.z; } const k = Math.min(1, z.t * 4) * Math.min(1, Math.max(0, (z.life + z.delay - z.t) * 2)); for (let i = 0; i < 3; i++) { const a = z.t * 5.4 + (i * 6.28) / 3; for (let j = 0; j < 3; j++) { if (R() > dt * 60 * k) continue; const b = a - j * 0.16 - R() * 0.1, r = z.r * (0.68 + R() * 0.2), h = 0.25 + ((z.t * 0.9 + i * 0.33) % 1) * 1.1; fx.emit({ x: z.x + Math.cos(b) * r, y: z.y + h, z: z.z + Math.sin(b) * r, vx: -Math.sin(b) * 5, vy: 1.1, vz: Math.cos(b) * 5, size: 0.34 + R() * 0.22, grow: -0.4, life: 0.34, c: [1, 1, 1], kind: 4, drag: 2 }); } if (R() < dt * 22 * k) fx.embers(z.x + Math.cos(a) * z.r * 0.8, z.y + 0.7, z.z + Math.sin(a) * z.r * 0.8, 1, 0.3); }
        G.add(3, z.x, z.y, z.z, z.r * 1.05, 0.12, [0.55 * k, 0.55 * k, 0.55 * k], key, 0); this.e.addLight(z.x, z.y + 1, z.z, [1, 0.42, 0.1], 11 * k * (0.85 + R() * 0.3), 9, 0.15, key); this.snd.hum('inf' + (z.id % 3), 'fire_loop', 0.7 * k, { x: z.x, y: z.y + 1, z: z.z });
      } else if (z.kind === 'frostnova') { if (on < 0) ring([0.4, 0.8, 1.4], z.delay); }
      else if (z.kind === 'firewall') {
        const cx = Math.cos(z.yaw), sx = -Math.sin(z.yaw), k = Math.min(1, z.t / 0.35) * Math.min(1, Math.max(0, (z.life + z.delay - z.t) * 1.5)); for (let i = 0; i < 4; i++) { if (R() > dt * 60 * k) continue; const a = (R() * 2 - 1) * z.hx, x = z.x + cx * a, q = z.z + sx * a; const f = this.w.floorAt(x, q), y = Math.abs(f - z.y) < 1.5 ? f : z.y; fx.emit({ x, y: y + 0.12, z: q, vy: 1.7 + R() * 1.4, size: 0.42 + R() * 0.34, grow: -0.25, life: 0.55 + R() * 0.3, c: [1, 1, 1], kind: 4 }); if (R() < 0.3) fx.embers(x, y + 0.5, q, 1, 0.3); if (R() < 0.16) fx.emit({ x, y: y + 1.6, z: q, vy: 1, size: 0.3, grow: 0.5, life: 1, c: [0.05, 0.045, 0.045], a: 0.35, kind: 1 }); }
        for (let i = -3; i <= 3; i++) G.add(3, z.x + cx * i * 1.1, z.y, z.z + sx * i * 1.1, 0.95, 0.2, [k, k, k], key + 100000 * (i + 4), i); for (const i of [-1, 1]) this.e.addLight(z.x + cx * i * 1.8, z.y + 0.9, z.z + sx * i * 1.8, [1, 0.42, 0.1], 6 * k * (0.85 + R() * 0.3), 8, 0.15, key * 2 + i);
      } else if (z.kind === 'fire') { const k = Math.min(1, z.t * 4) * Math.min(1, Math.max(0, z.life + z.delay - z.t)); G.add(3, z.x, z.y, z.z, z.r * 1.1, 0.2, [k, k, k], key, 0); if (R() < dt * 40 * k * z.r) { const a = R() * 6.28, r = Math.sqrt(R()) * z.r; fx.emit({ x: z.x + Math.cos(a) * r, y: z.y + 0.1, z: z.z + Math.sin(a) * r, vy: 1 + R(), size: 0.26 + R() * 0.24, grow: -0.2, life: 0.5, c: [1, 1, 1], kind: 4 }); } this.e.addLight(z.x, z.y + 0.6, z.z, [1, 0.4, 0.1], 4.5 * k, 7, 0.15, key); }
      else if (z.kind === 'meteor') { if (on < 0) { ring(c, z.delay); const f = 1 - z.t / z.delay, h = f * 17, x = z.x + f * 5, q = z.z + f * 3.2, s = z.r * 0.13; if (z.y + h < 11 || true) { fx.emit({ x, y: z.y + h, z: q, size: s * 2.6, life: 0.06, c: [6, 2.4, 0.6], kind: 0 }); for (let i = 0; i < 4; i++) fx.emit({ x: x + (R() - 0.5) * s, y: z.y + h + (R() - 0.5) * s, z: q + (R() - 0.5) * s, vx: 1.4, vy: 5, vz: 1, size: s * (1 + R()), grow: -s, life: 0.4, c: [1, 1, 1], kind: 4 }); fx.emit({ x, y: z.y + h, z: q, vx: 1, vy: 3, size: s, grow: 1.4, life: 0.9, c: [0.05, 0.045, 0.045], a: 0.5, kind: 1 }); this.e.addLight(x, z.y + h, q, [1, 0.45, 0.12], 14, 15, 0.12, key); } } }
      else if (z.kind === 'erupt') { if (on < 0) { ring([0.85, 0.12, 1.3], z.delay); if (R() < dt * 50) { const a = R() * 6.28; fx.emit({ x: z.x + Math.cos(a) * z.r * R(), y: z.y + 0.05, z: z.z + Math.sin(a) * z.r * R(), vy: 0.8 + R() * 1.6, size: 0.022, life: 0.6, c: [2, 0.5, 2.8], kind: 0 }); } } }
      else if (z.kind === 'mark') { if (on < 0) ring(bad, z.delay); }
      else if (z.kind === 'rain') {
        const k = Math.min(1, z.t * 3) * Math.min(1, Math.max(0, (z.life + z.delay - z.t) * 2)); G.add(1, z.x, z.y, z.z, z.r, 0.2, [c[0] * k, c[1] * k, c[2] * k], key, 0); let n = (this.rains.get(z.id) ?? 0) + dt * 26 * (on > -0.25 && on < z.life - 0.2 ? 1 : 0); while (n >= 1) { n--; const a = R() * 6.28, r = Math.sqrt(R()) * z.r, x = z.x + Math.cos(a) * r, q = z.z + Math.sin(a) * r; const f = this.w.floorAt(x, q); if (Math.abs(f - z.y) > 2.5) continue; const m = this.add({ kind: 'arrow', x, y: z.y + 5.4 + R(), z: q, v: [(R() - 0.5) * 3, -29, (R() - 0.5) * 3], g: 0, life: 0.6, src: 0 }, 0, false); void m; for (let i = 0; i < 2; i++) { const b = R() * 6.28, e = Math.sqrt(R()) * z.r, X = z.x + Math.cos(b) * e, Z = z.z + Math.sin(b) * e; fx.emit({ x: X, y: z.y + 4 + R() * 1.4, z: Z, vx: (R() - 0.5) * 2, vy: -26, vz: (R() - 0.5) * 2, size: 0.036, life: 0.2, c: [1.5, 1.4, 1.05], kind: 2 }); if (R() < 0.5) fx.dust(X, z.y + 0.04, Z, 1, 0.1); } this.falls.push({ t: 0.19, x, y: f, z: q }); } this.rains.set(z.id, n);
        for (const o of this.falls) if ((o.t -= dt) <= 0) this.things.stick('arrow', o.x, o.y + 0.02, o.z, (R() - 0.5) * 5, -29, (R() - 0.5) * 5); this.falls = this.falls.filter((o) => o.t > 0);
      } else if (z.kind === 'ring') { if (on >= 0) { const r = on * z.hx; for (let i = 0; i < 9; i++) { const a = R() * 6.28, x = z.x + Math.cos(a) * r, q = z.z + Math.sin(a) * r, f = this.w.floorAt(x, q); if (Math.abs(f - z.y) > 2) continue; fx.emit({ x, y: f + 0.12, z: q, vx: Math.cos(a) * 1.5, vy: 1.5 + R() * 2, vz: Math.sin(a) * 1.5, size: 0.1 + R() * 0.12, grow: -0.1, life: 0.3, c: [3, 1.5, 0.45], kind: 0 }); if (i < 2) fx.emit({ x, y: f + 0.1, z: q, vy: 0.7, size: 0.22, grow: 0.8, life: 0.5, c: [0.2, 0.17, 0.14], a: 0.35, kind: 1 }); } const m = G.add(1, z.x, z.y + 0.02, z.z, Math.max(0.3, r / 0.95), 0.12, [2.4, 1.1, 0.3], key, 0); m.r = Math.max(0.3, r / 0.95); m.max = 99; } }
      else if (z.kind === 'trap') { if (z.own) G.add(9, z.x, z.y, z.z, 0.7, 0.2, [0.28, 0.22, 0.08], key, 0); }
    }
  }
  clear() { for (const s of this.list) { if (s.mesh) this.e.scene.remove(s.mesh); if (s.chain) this.e.scene.remove(s.chain); if (s.trail) this.fx.dropTrail(s.trail); } this.list = []; for (const id of [...this.zones.keys()]) this.unzone(id); }
}
void fwdX; void fwdZ;
