/** How the inhabitants of the crypt look, sound and warn: per-kind tables, attack effects, danger zones and the marks of elites. */
import * as THREE from 'three';
import { M, MONSTERS, MONSTER_KINDS, TRAITS, beamTurn } from '../shared/defs';
import type { MonsterKind } from '../shared/dungeon';
import { clamp01, fwdX, fwdZ, hyp, wrapAngle, yawTo } from '../shared/math';
import type { World } from '../shared/world';
import type { Ev } from '../sim/match';
import { F } from '../sim/wire';
import { plain } from './anim/actor';
import type { Sound } from './audio';
import type { Engine } from './render/engine';
import type { Fx } from './render/fx';
import { modelMaterial } from './render/shading';
import type { Zone } from './shots';
import type { Ent } from './sync';

type RGB = [number, number, number];
type Flesh = 'blood' | 'bone' | 'metal' | 'ghost' | 'stone' | 'ash';
export interface Look { flesh: Flesh; gore?: RGB; step: [string, number, number]; big?: boolean; growl?: string; die: [string, number]; trail?: RGB }
const DULL: RGB = [0.62, 0.6, 0.56], HOT: RGB = [0.95, 0.42, 0.16];
/** flesh decides the sound and the spray of a hit; the rest is the voice and the gait */
export const LOOKS: Record<MonsterKind, Look> = {
  skeleton: { flesh: 'bone', step: ['step', 0.5, 1], die: ['die_bone', 1] }, archer: { flesh: 'bone', step: ['step', 0.5, 1], growl: 'growl_skeleton', die: ['die_bone', 1] }, ghoul: { flesh: 'blood', gore: [0.17, 0.05, 0.02], step: ['step', 0.35, 1.25], die: ['die_mob', 1.35] }, cultist: { flesh: 'blood', step: ['step', 0.55, 1], die: ['die_mob', 1] },
  knight: { flesh: 'metal', step: ['step_metal', 0.9, 1], big: true, die: ['die_mob', 0.7], trail: HOT }, mimic: { flesh: 'blood', gore: [0.17, 0.05, 0.02], step: ['wood_break', 0.12, 1], die: ['die_mob', 1] }, wraith: { flesh: 'ghost', step: ['', 0, 1], die: ['die_mob', 1.2] }, ringer: { flesh: 'blood', step: ['step_big', 1.3, 1], big: true, die: ['growl_ringer', 1], trail: HOT },
  shield: { flesh: 'bone', step: ['step_metal', 0.6, 0.9], die: ['die_bone', 0.9] }, bloat: { flesh: 'blood', gore: [0.13, 0.17, 0.03], step: ['step_wet', 0.8, 0.8], die: ['burst', 1] }, banshee: { flesh: 'ghost', step: ['', 0, 1], die: ['growl_banshee', 0.7] }, shepherd: { flesh: 'blood', gore: [0.1, 0.03, 0.03], step: ['step', 0.5, 0.9], die: ['die_mob', 0.8] },
  gargoyle: { flesh: 'stone', step: ['stone_step', 0.7, 1], die: ['stone_crack', 0.8] }, butcher: { flesh: 'blood', step: ['step_big', 0.75, 1.25], big: true, die: ['growl_butcher', 0.7], trail: [0.9, 0.2, 0.12] }, abbess: { flesh: 'ash', step: ['', 0, 1], big: true, die: ['growl_abbess', 0.7], trail: [1.3, 0.55, 0.16] }, king: { flesh: 'metal', step: ['step_big', 1.0, 0.85], big: true, die: ['growl_king', 0.8], trail: [0.3, 0.95, 1.05] }, censer: { flesh: 'metal', step: ['', 0, 1], die: ['clank', 0.6] },
};
export const trailOf = (k: MonsterKind) => LOOKS[k].trail ?? DULL;
export const growlOf = (k: MonsterKind) => LOOKS[k].growl ?? 'growl_' + k;
/** index of the attack an action stands for, -1 for anything else */
export const attackOf = (act: number) => (act === M.ATK1 ? 0 : act === M.ATK2 ? 1 : act === M.ATK3 ? 2 : act === M.ATK4 ? 3 : act === M.ATK5 ? 4 : -1);
export const kindOf = (k: number): MonsterKind => MONSTER_KINDS[k - 16];
export const bossKind = (k: number) => k >= 16 && MONSTERS[kindOf(k)].tier === 4;
/** a statue that nobody has woken yet */
export const asleep = (o: Ent) => o.k === 28 && o.s.act === M.RITE;
export const EPITHET: Partial<Record<MonsterKind, string>> = { ringer: 'Он всё ещё держит верёвку', abbess: 'Пока горят кадила, пламя её хранит', king: 'Чёрная вода помнит его трон', butcher: 'Он идёт на запах золота' };
export const FALL: Partial<Record<MonsterKind, [string, string]>> = { ringer: ['Звонарь умолк', 'Звонарь пал'], abbess: ['Аббатиса погасла', 'Аббатиса Пепла пала'], king: ['Король снова мёртв', 'Король без имени пал'] };

/** eight dead arms reaching out of the floor, one mesh */
let handGeo: THREE.BufferGeometry | null = null;
function hands(): THREE.BufferGeometry {
  if (handGeo) return handGeo; const parts: THREE.BufferGeometry[] = [], bone = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number) => { const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g; };
  const arm = () => { const l = [bone(0, -0.5, 0, 0.02, 0.42, 0, 0.042, 0.03), bone(0.035, -0.5, 0, 0.045, 0.42, 0.01, 0.026, 0.022), new THREE.SphereGeometry(0.052, 7, 5).scale(1.2, 1, 0.6).translate(0.03, 0.49, 0)]; for (let i = 0; i < 4; i++) { const a = (i - 1.5) * 0.3, x = 0.03 + Math.sin(a) * 0.07, y = 0.53 + Math.cos(a) * 0.05; l.push(bone(x, y, 0, x + Math.sin(a) * 0.09, y + 0.1, 0.03, 0.013, 0.011), bone(x + Math.sin(a) * 0.09, y + 0.1, 0.03, x + Math.sin(a) * 0.1, y + 0.14, 0.11, 0.011, 0.006)); } l.push(bone(-0.03, 0.48, 0, -0.1, 0.54, 0.05, 0.013, 0.008)); return l; };
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = Math.sqrt((i + 0.4) / 9), s = 0.85 + ((i * 37) % 10) * 0.05; for (const g of arm()) parts.push(g.scale(s, s, s).rotateX(0.18 * Math.sin(i * 5)).rotateZ(0.22 * Math.cos(i * 3)).rotateY(i * 1.9).translate(Math.cos(a) * r * 2.1, 0, Math.sin(a) * r * 2.1)); }
  const pos: number[] = [], nor: number[] = [], idx: number[] = []; let n = 0; for (const g of parts) { const p = g.attributes.position, q = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(q.getX(i), q.getY(i), q.getZ(i)); } for (let i = 0; i < g.index!.count; i++) idx.push(g.index!.getX(i) + n); n += p.count; }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setIndex(idx); return (handGeo = plain(o, [104, 108, 84], 0.75, 0));
}

const R = Math.random, TAU = Math.PI * 2, BAD: RGB = [1.4, 0.16, 0.05];
export class Foes {
  private mat = modelMaterial('rigid'); private wetT = 0;
  constructor(private e: Engine, private fx: Fx, private snd: Sound, private w: World, private ents: Map<number, Ent>, private quake: (x: number, y: number, z: number, k: number, r: number) => void) { this.mat.uniforms.uRim.value.set(0.1, 0.4, 0.16, 0.8); }
  private s(n: string, x: number, y: number, z: number, v = 1, r = 1) { this.snd.play(n, { x, y, z, v, r }); }
  private ring(x: number, y: number, z: number, size: number, grow: number, life: number, c: RGB, a = 1) { this.fx.emit({ x, y, z, size, grow, life, c, a, kind: 6 }); }
  private spray(x: number, y: number, z: number, n: number, sp: number, up: number, c: RGB, size = 0.022, life = 0.7) { for (let i = 0; i < n; i++) { const a = R() * TAU, v = sp * (0.4 + R() * 0.8); this.fx.emit({ x, y, z, vx: Math.cos(a) * v, vy: up * R(), vz: Math.sin(a) * v, size: size * (0.6 + R() * 0.9), life: life * (0.6 + R() * 0.7), c, kind: 0, drag: 1.8 }); } }
  private smoke(x: number, y: number, z: number, n: number, sp: number, size: number, c: RGB, a = 0.6, life = 1.2) { for (let i = 0; i < n; i++) { const b = R() * TAU, v = sp * (0.4 + R()); this.fx.emit({ x, y: y + R() * 0.6, z, vx: Math.cos(b) * v, vy: 0.3 + R() * 0.7, vz: Math.sin(b) * v, size, grow: size * 1.6, life: life * (0.7 + R() * 0.6), c, a, kind: 1, drag: 2.4 }); } }

  /** what flies out of a body when it is struck */
  wound(k: MonsterKind, x: number, y: number, z: number, dx: number, dz: number, n: number, floor: number) {
    const L = LOOKS[k], fx = this.fx; if (L.flesh === 'bone') fx.debris(x, y - 0.2, z, 4 + (n >> 2), floor, [0.44, 0.4, 0.32]); else if (L.flesh === 'metal') fx.sparks(x, y, z, -dx, -dz, 9 + (n >> 1), floor); else if (L.flesh === 'stone') { fx.debris(x, y - 0.1, z, 5 + (n >> 2), floor, [0.2, 0.19, 0.17]); fx.sparks(x, y, z, -dx, -dz, 6, floor); }
    else if (L.flesh === 'ghost') for (let i = 0; i < 10; i++) fx.emit({ x, y, z, vx: dx * 2 + (R() - 0.5) * 3, vy: R() * 2, vz: dz * 2 + (R() - 0.5) * 3, size: 0.03, life: 0.5, c: [0.4, 1, 1.5], kind: 0, drag: 2 });
    else if (L.flesh === 'ash') { fx.embers(x, y, z, 8 + (n >> 1), 0.2); this.smoke(x, y - 0.2, z, 4, 1.2, 0.16, [0.12, 0.1, 0.09], 0.5, 0.7); } else fx.blood(x, y, z, dx * 0.7, dz * 0.7, n, floor, L.gore);
  }
  hitSound(k: MonsterKind) { const f = LOOKS[k].flesh; return f === 'bone' ? 'hit_bone' : f === 'metal' ? 'hit_armor' : f === 'stone' ? 'hit_stone' : 'hit_flesh'; }
  death(k: MonsterKind, o: Ent, kx: number, kz: number) {
    const c = o.a.chest, L = LOOKS[k], fx = this.fx, y = o.s.y; if (k === 'gargoyle') { fx.debris(c.x, c.y, c.z, 30, y, [0.2, 0.19, 0.17]); fx.dust(c.x, y, c.z, 12, 0.5); } else if (k === 'censer') { fx.debris(c.x, c.y, c.z, 14, y, [0.3, 0.2, 0.09]); fx.embers(c.x, c.y, c.z, 34, 0.4); } else if (L.flesh === 'bone') fx.debris(c.x, c.y, c.z, 12, y, [0.42, 0.38, 0.3]);
    else if (L.flesh === 'ghost') { this.smoke(o.s.x, y + 0.6, o.s.z, 14, 1.4, 0.24, [0.05, 0.09, 0.13], 0.6); this.spray(o.s.x, y + 1, o.s.z, 22, 3, 2, [0.4, 1, 1.6]); } else if (L.flesh === 'ash') { this.smoke(c.x, c.y - 0.6, c.z, 26, 2.4, 0.4, [0.14, 0.12, 0.11], 0.7, 2); fx.embers(c.x, c.y, c.z, 80, 1.2); } else fx.blood(c.x, c.y, c.z, kx * 0.1, kz * 0.1, 18, y, L.gore);
    if (k === 'king') for (let i = 0; i < 60; i++) { const a = R() * TAU, v = 1 + R() * 4; fx.emit({ x: c.x, y: c.y, z: c.z, vx: Math.cos(a) * v, vy: 2 + R() * 4, vz: Math.sin(a) * v, size: 0.02 + R() * 0.03, life: 1.4, c: [0.02, 0.07, 0.08], kind: 3, g: 12, floor: y }); }
  }

  // ---------------------------------------------------------------- blows
  boom(e: Ev, fl: number): boolean {
    const kind = e.kind as string, x = e.x as number, y = e.y as number, z = e.z as number, r = e.r as number, fx = this.fx, yaw = (e.yaw as number) ?? 0, arc = (e.arc as number) ?? 0.5;
    if (kind === 'crash') { fx.debris(x, fl + 0.4, z, 34, fl, [0.22, 0.2, 0.17]); fx.dust(x, fl, z, 22, 0.8); fx.sparks(x, y + 1.2, z, 0, 0, 26, fl); this.ring(x, fl + 0.07, z, 0.4, 9, 0.3, [1.1, 0.6, 0.3]); this.s('slam', x, y, z, 1.2, 0.8); this.s('stone_crack', x, y + 1, z, 1); this.quake(x, y, z, 1, 18); }
    else if (kind === 'scream') {
      for (let k = 0; k < 4; k++) for (let i = 0; i < 26; i++) { const a = yaw + (R() * 2 - 1) * arc, v = 9 + k * 3.4 + R() * 1.4, q = 0.6 + k * 0.35; fx.emit({ x: x + fwdX(a) * q, y: y - 0.4 + (R() - 0.4) * 1.1, z: z + fwdZ(a) * q, vx: fwdX(a) * v, vy: (R() - 0.5) * 0.9, vz: fwdZ(a) * v, size: 0.1 + R() * 0.1, grow: 0.5, life: 0.5 + R() * 0.16, c: k & 1 ? [0.5, 0.95, 1.5] : [0.24, 0.5, 0.9], a: 0.7, kind: 0, drag: 0.9 }); if (i % 3 === 0) fx.emit({ x: x + fwdX(a) * q, y: y - 0.6 + R() * 0.8, z: z + fwdZ(a) * q, vx: fwdX(a) * v * 0.8, vy: 0.2, vz: fwdZ(a) * v * 0.8, size: 0.3, grow: 1.3, life: 0.6, c: [0.1, 0.16, 0.24], a: 0.35, kind: 1, drag: 1.4 }); }
      this.e.addLight(x + fwdX(yaw) * 2, y, z + fwdZ(yaw) * 2, [0.4, 0.8, 1.3], 16, 12, 0.5); this.s('scream', x, y, z, 1.25); this.quake(x, y, z, 0.7, 13);
    } else if (kind === 'nova') { fx.explosion(x, y + 0.6, z, r * 0.62, fl); fx.fire(x, fl + 0.2, z, 24, r * 0.6, [0.7, 0.6, 0.52]); this.ring(x, fl + 0.08, z, 0.6, r * 5, 0.32, [2, 0.9, 0.3]); fx.ground.add(2, x, fl, z, r * 0.8, 18, [1, 0.35, 0.08]); this.e.addLight(x, y + 1, z, [1, 0.5, 0.16], 30, 14, 0.5); this.s('explosion', x, y, z, 0.8, 1.15); this.s('flash', x, y + 1, z); this.quake(x, y, z, 0.7, 15); }
    else if (kind === 'burst') { fx.blood(x, y + 1, z, 0, 0, 46, fl, [0.13, 0.17, 0.03]); this.smoke(x, y + 0.4, z, 16, 3.4, 0.5, [0.1, 0.15, 0.04], 0.75, 1.5); this.spray(x, y + 1, z, 34, 5, 4, [0.7, 1.5, 0.2], 0.03, 0.8); this.ring(x, fl + 0.07, z, 0.4, r * 5, 0.3, [0.5, 0.95, 0.15]); this.e.addLight(x, y + 1, z, [0.5, 1, 0.15], 12, 9, 0.4); this.s('burst', x, y + 1, z, 1.1); this.quake(x, y, z, 0.5, 11); }
    else if (kind === 'bile') { fx.blood(x, y + 0.1, z, 0, 0, 12, fl, [0.16, 0.24, 0.03]); this.spray(x, y + 0.1, z, 10, 2.6, 2, [0.6, 1.3, 0.15], 0.022, 0.5); this.s('splat', x, y, z, 0.7); }
    else if (kind === 'censer') { this.spray(x, y + 1, z, 40, 4.4, 4, [2.6, 1.1, 0.3], 0.03, 0.9); this.smoke(x, y + 0.6, z, 10, 1.8, 0.4, [0.13, 0.11, 0.1], 0.6, 1.6); this.ring(x, y + 1, z, 0.4, 7, 0.35, [1.8, 0.9, 0.3]); this.e.addLight(x, y + 1, z, [1, 0.55, 0.18], 16, 10, 0.5); this.s('ward_break', x, y + 1, z, 1); this.s('toll', x, y + 1, z, 0.5, 1.6); this.quake(x, y, z, 0.35, 10); }
    else if (kind === 'pyre') { fx.fire(x, fl + 0.1, z, 12, r * 0.5, [0.6, 0.52, 0.46]); for (let i = 0; i < 26; i++) { const a = R() * TAU, q = (0.55 + R() * 0.4) * r; fx.emit({ x: x + Math.cos(a) * q, y: fl + 0.1, z: z + Math.sin(a) * q, vy: 3 + R() * 5, size: 0.2 + R() * 0.18, grow: -0.3, life: 0.42, c: [0.7, 0.6, 0.52], kind: 4, drag: 1.4 }); } fx.embers(x, fl + 0.6, z, 26, r * 0.6); fx.ground.add(2, x, fl, z, r * 0.8, 12, [1, 0.35, 0.08]); this.e.addLight(x, y + 1.2, z, [1, 0.5, 0.15], 22, 10, 0.45); this.s('fire_hit', x, y, z, 1.1, 0.7); this.s('explosion', x, y, z, 0.35, 1.4); this.quake(x, y, z, 0.35, 9); }
    else return false; return true;
  }
  /** named moments; returns false when the name is not ours */
  misc(e: Ev): boolean {
    const n = e.n as string, x = e.x as number, y = e.y as number, z = e.z as number, fx = this.fx, o = this.ents.get(e.id as number), k = o && o.k >= 16 ? kindOf(o.k) : null;
    if (n === 'crack') { fx.debris(x, y + 0.6, z, 30, y, [0.22, 0.21, 0.19]); fx.dust(x, y + 0.5, z, 16, 0.6); this.s('stone_crack', x, y + 1, z, 1.1); this.quake(x, y, z, 0.4, 10); }
    else if (n === 'mobward') { const c = TRAITS[5].rgb; this.ring(x, y + 1, z, 1.8, -3.4, 0.4, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6]); this.spray(x, y + 1, z, 16, 1.6, 2, [1.5, 0.8, 2.4]); this.s('ward', x, y + 1, z, 0.8, 0.8); }
    else if (n === 'wardbreak') { this.ring(x, y + 1.1, z, 0.5, 9, 0.3, [1.6, 0.9, 2.4]); for (let i = 0; i < 30; i++) { const a = R() * TAU, v = 2 + R() * 4; fx.emit({ x: x + Math.cos(a) * 0.5, y: y + 0.4 + R() * 1.4, z: z + Math.sin(a) * 0.5, vx: Math.cos(a) * v, vy: 1 + R() * 3, vz: Math.sin(a) * v, size: 0.02 + R() * 0.03, life: 0.8, c: [1.3, 0.7, 2.1], kind: 5, g: 9, floor: y }); } this.e.addLight(x, y + 1.2, z, [0.8, 0.45, 1.2], 12, 9, 0.35); this.s('ward_break', x, y + 1, z, 1.1); }
    else if (n === 'veiled') { for (let i = 0; i < 8; i++) fx.emit({ x, y, z, vx: (R() - 0.5) * 4, vy: (R() - 0.5) * 3, vz: (R() - 0.5) * 4, size: 0.022, life: 0.35, c: [2.6, 1.3, 0.4], kind: 0, drag: 3 }); this.ring(x, y, z, 0.2, 4, 0.2, [1.6, 0.8, 0.25], 0.7); this.s('clank', x, y, z, 0.35, 1.5); }
    else if (n === 'inhale') { const h = o?.a.head; if (!h) return true; for (let i = 0; i < 40; i++) { const a = R() * TAU, q = 1.6 + R() * 2.4, u = R() * 1.6 - 0.8, l = 0.5 + R() * 0.55; fx.emit({ x: h.x + Math.cos(a) * q, y: h.y + u, z: h.z + Math.sin(a) * q, vx: (-Math.cos(a) * q) / l, vy: -u / l, vz: (-Math.sin(a) * q) / l, size: 0.025, life: l, c: [0.6, 1.1, 1.7], kind: 0 }); } this.s('inhale', x, y + 1.6, z, 1); }
    else if (n === 'knell') { this.s('knell_rise', x, y + 2.4, z, 1.3); for (let i = 0; i < 3; i++) this.ring(x, y + 0.1, z, 24 - i * 6, -(24 - i * 6) / 2.8, 2.8, [0.9, 0.5, 0.16], 0.7); }
    else if (n === 'deathknell') { this.s('bell_far', x, y + 2, z, 1.4, 0.8); this.s('smite', x, y + 2, z, 1.2, 0.7); for (let i = 0; i < 4; i++) this.ring(x, y + 0.3 + i * 0.9, z, 1, 34 - i * 5, 0.75, [2.2, 1.4, 0.5]); this.spray(x, y + 2, z, 70, 16, 3, [2.6, 1.7, 0.6], 0.035, 1); fx.dust(x, y, z, 30, 1.2); this.e.addLight(x, y + 2.4, z, [1, 0.75, 0.35], 60, 30, 0.8); this.quake(x, y, z, 1, 36); }
    else if (n === 'raise') { this.s('raise', x, y + 1.6, z, 1.1); this.ring(x, y + 0.08, z, 0.5, 14, 0.55, [0.3, 1.2, 0.4]); this.spray(x, y + 0.3, z, 40, 6, 2, [0.4, 1.7, 0.5], 0.026, 0.9); const t = o?.a.tip; if (t) this.e.addLight(t.x, t.y, t.z, [0.3, 1.1, 0.4], 18, 12, 0.7); }
    else if (n === 'rise') { fx.debris(x, y + 0.1, z, 12, y, [0.13, 0.11, 0.08]); fx.dust(x, y, z, 12, 0.45, [0.14, 0.13, 0.1]); for (let i = 0; i < 18; i++) { const a = R() * TAU, q = R() * 0.5; fx.emit({ x: x + Math.cos(a) * q, y: y + 0.05, z: z + Math.sin(a) * q, vy: 1 + R() * 2.4, size: 0.03, life: 0.8, c: [0.4, 1.4, 0.5], kind: 0, drag: 1 }); } this.e.addLight(x, y + 0.6, z, [0.3, 1, 0.4], 7, 6, 0.6); this.s('rise', x, y + 0.4, z, 0.8); }
    else if (n === 'flood') { this.s('flood', x, y + 1, z, 1.3); this.ring(x, y + 0.1, z, 0.6, 26, 0.7, [0.2, 0.9, 1]); this.water(x, y, z, 50, 2.2, 7); this.e.addLight(x, y + 1.4, z, [0.2, 0.9, 1], 24, 18, 0.7); this.quake(x, y, z, 0.7, 24); }
    else if (n === 'ashstep') { const X = e.x2 as number, Z = e.z2 as number; for (const [a, b] of [[x, z], [X, Z]]) { this.smoke(a, y + 0.4, b, 16, 1.8, 0.4, [0.14, 0.12, 0.11], 0.75, 1.3); fx.embers(a, y + 1, b, 34, 0.8); this.e.addLight(a, y + 1.3, b, [1, 0.5, 0.16], 14, 9, 0.4); } const d = hyp(X - x, Z - z); for (let i = 0; i < d * 5; i++) { const q = R(); fx.emit({ x: x + (X - x) * q, y: y + 0.4 + R() * 1.4, z: z + (Z - z) * q, vy: 0.4, size: 0.02, life: 0.5 + q * 0.6, c: [2.4, 1, 0.3], kind: 0 }); } this.s('ashstep', x, y + 1, z, 1); this.s('ashstep', X, y + 1, Z, 0.9, 1.1); }
    else if (n === 'zap') { for (let i = 0; i < 3; i++) { const p = Array.from({ length: 5 }, (_, q) => [x + (R() - 0.5) * 0.9, y - 0.7 + q * 0.35, z + (R() - 0.5) * 0.9]); fx.arc(p, [1.6, 2, 3.2], 0.018, 0.16); } this.e.addLight(x, y, z, [0.8, 0.9, 1.4], 6, 5, 0.12); this.s('zap', x, y, z, 0.4, 1.2); }
    else if (n === 'enrage') { const c: RGB = k === 'king' ? [0.2, 0.9, 1] : [1, 0.25, 0.06]; this.s(k ? growlOf(k) : 'roar', x, y + 2, z, 1.25, 0.85); fx.embers(x, y + 2, z, 60, 1.6, c); this.ring(x, y + 0.1, z, 0.6, 18, 0.55, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6]); this.quake(x, y, z, 0.8, 24); this.e.addLight(x, y + 2, z, c, 26, 16, 0.9); if (o && !o.dead) (o.a.mat.uniforms.uRim.value as THREE.Vector4).set(c[0] * 1.3, c[1] * 1.15, c[2], 1); }
    else return false; return true;
  }
  private water(x: number, y: number, z: number, n: number, r: number, up: number) { for (let i = 0; i < n; i++) { const a = R() * TAU, q = Math.sqrt(R()) * r; this.fx.emit({ x: x + Math.cos(a) * q, y: y + 0.05, z: z + Math.sin(a) * q, vx: (R() - 0.5) * 2, vy: up * (0.3 + R() * 0.8), vz: (R() - 0.5) * 2, size: 0.018 + R() * 0.03, life: 1, c: [0.05, 0.16, 0.18], kind: 3, g: 12, floor: y }); } }

  // ---------------------------------------------------------------- what surrounds a body all the time
  aura(o: Ent, dt: number, clock: number) {
    const k = kindOf(o.k), s = o.s, a = o.a, c = a.chest, fx = this.fx, e = this.e, near = o.dist < 26; if (asleep(o)) return;
    const boss = bossKind(o.k), trait = boss ? 0 : s.ex, key = 34000 + o.id;
    if (trait > 0 && trait < TRAITS.length && s.act !== M.SPAWN) {
      const rgb = TRAITS[trait].rgb, U = a.mat.uniforms.uRim.value as THREE.Vector4, b = 0.8 + 0.2 * Math.sin(clock * 3 + o.id); U.set(rgb[0] * 1.1, rgb[1] * 1.1, rgb[2] * 1.1, b); e.addLight(c.x, c.y + 0.3, c.z, [rgb[0], rgb[1], rgb[2]], 1.7, 4.2, 0.12, key);
      if (near) switch (trait) {
        case 1: if (R() < dt * 26) fx.emit({ x: c.x + (R() - 0.5) * 0.5, y: s.y + 0.4 + R() * (o.h - 0.4), z: c.z + (R() - 0.5) * 0.5, vy: 1.2, size: 0.09 + R() * 0.1, grow: -0.1, life: 0.42, c: [1, 1, 1], kind: 4 }); break;
        case 2: if (R() < dt * 16) fx.emit({ x: c.x + (R() - 0.5) * 0.7, y: s.y + R() * o.h, z: c.z + (R() - 0.5) * 0.7, vy: -0.4, size: 0.014, life: 0.9, c: [1, 2, 3], kind: 0 }); if (R() < dt * 7) fx.emit({ x: s.x, y: s.y + 0.15, z: s.z, vx: (R() - 0.5), vz: R() - 0.5, size: 0.3, grow: 0.5, life: 1.1, c: [0.22, 0.32, 0.42], a: 0.3, kind: 1 }); break;
        case 3: if (R() < dt * 12) fx.emit({ x: c.x + (R() - 0.5) * 0.4, y: c.y + (R() - 0.5) * 0.5, z: c.z + (R() - 0.5) * 0.4, vy: 0.3, size: 0.02, life: 1.1, c: [0.4, 0.008, 0.012], kind: 3, g: 12, floor: s.y }); if (R() < dt * 9) fx.emit({ x: c.x + (R() - 0.5) * 0.6, y: s.y + R() * o.h, z: c.z + (R() - 0.5) * 0.6, vy: 0.5, size: 0.02, life: 0.7, c: [2.4, 0.1, 0.16], kind: 0 }); break;
        case 4: if (R() < dt * 14) fx.emit({ x: s.x + (R() - 0.5) * 0.8, y: s.y + 0.05, z: s.z + (R() - 0.5) * 0.8, vy: 1 + R(), size: 0.024, life: 1, c: [0.5, 1.8, 0.6], kind: 0 }); if (R() < dt * 6) fx.emit({ x: s.x, y: s.y + 0.1, z: s.z, vx: (R() - 0.5), vy: 0.2, vz: R() - 0.5, size: 0.26, grow: 0.5, life: 1, c: [0.04, 0.12, 0.05], a: 0.4, kind: 1 }); break;
        case 5: if (s.f & F.WARD) for (let i = 0; i < 2; i++) { const q = clock * 2.2 + i * Math.PI + o.id, y = s.y + o.h * (0.5 + 0.4 * Math.sin(clock * 1.3 + i * 2)); fx.emit({ x: s.x + Math.cos(q) * (o.r + 0.4), y, z: s.z + Math.sin(q) * (o.r + 0.4), size: 0.055, grow: -0.08, life: 0.34, c: [1.7, 0.9, 2.6], kind: 0 }); } break;
        case 6: if (R() < dt * 7) { const h = o.h; fx.arc(Array.from({ length: 5 }, (_, i) => [c.x + (R() - 0.5) * 0.9, s.y + (h * i) / 4, c.z + (R() - 0.5) * 0.9]), [2.4, 2.1, 0.8], 0.012, 0.12); } break;
      }
      if (trait === 5 && s.f & F.WARD) fx.ground.add(4, s.x, s.y, s.z, o.r + 0.75, 0.2, [0.6, 0.32, 0.95], key, clock * 0.6);
    }
    if (!near) return;
    if ((k === 'wraith' || k === 'banshee') && R() < dt * 12) fx.emit({ x: s.x + (R() - 0.5) * 0.5, y: s.y + 0.3 + R(), z: s.z + (R() - 0.5) * 0.5, vy: 0.2, size: 0.16, grow: 0.3, life: 0.8, c: k === 'banshee' ? [0.13, 0.17, 0.22] : [0.05, 0.12, 0.17], a: 0.3, kind: 1 });
    else if (k === 'shepherd') { const t = a.tip; fx.emit({ x: t.x, y: t.y, z: t.z, size: 0.13, life: 0.05, c: [0.6, 2.4, 0.8], kind: 0 }); e.addLight(t.x, t.y, t.z, [0.3, 1.1, 0.4], 2.6, 6.5, 0.12, key + 1); if (R() < dt * 14) fx.emit({ x: t.x + (R() - 0.5) * 0.2, y: t.y, z: t.z + (R() - 0.5) * 0.2, vy: 0.4, size: 0.018, life: 0.8, c: [0.5, 1.9, 0.6], kind: 0 }); if (s.act === M.ATK2) this.channel(o, dt, [0.5, 1.9, 0.6]); }
    else if (k === 'bloat') { if (R() < dt * 6) fx.emit({ x: c.x + (R() - 0.5) * 0.5, y: c.y + (R() - 0.3) * 0.5, z: c.z + (R() - 0.5) * 0.5, vy: 0.35, size: 0.16, grow: 0.4, life: 1, c: [0.09, 0.13, 0.03], a: 0.35, kind: 1 }); if (s.act === M.ATK2 && R() < dt * 40) fx.emit({ x: a.head.x, y: a.head.y, z: a.head.z, vx: (R() - 0.5), vy: 0.6, vz: R() - 0.5, size: 0.03, life: 0.4, c: [0.8, 1.7, 0.2], kind: 0 }); }
    else if (k === 'butcher') { if (R() < dt * 8) fx.emit({ x: a.tip.x, y: a.tip.y, z: a.tip.z, size: 0.018, life: 1.2, c: [0.3, 0.01, 0.01], kind: 3, g: 12, floor: s.y }); }
    else if (k === 'abbess') this.abbess(o, dt, clock); else if (k === 'king') this.king(o, dt);
    else if (k === 'censer') { if (R() < dt * 16) fx.embers(c.x, c.y - 0.05, c.z, 1, 0.16); if (R() < dt * 9) fx.emit({ x: c.x, y: c.y + 0.1, z: c.z, vy: 0.7, size: 0.13, grow: 0.36, life: 1.7, c: [0.13, 0.115, 0.105], a: 0.42, kind: 1 }); e.addLight(c.x, c.y, c.z, [1, 0.46, 0.13], 4.2 + Math.sin(clock * 9 + o.id) * 0.5, 7.5, 0.12, key); }
  }
  private channel(o: Ent, dt: number, c: RGB) { if (R() > dt * 60) return; const a = R() * TAU, q = 1.5 + R() * 2, t = o.a.tip, l = 0.6; this.fx.emit({ x: o.s.x + Math.cos(a) * q, y: o.s.y + 0.05, z: o.s.z + Math.sin(a) * q, vx: (t.x - o.s.x - Math.cos(a) * q) / l, vy: (t.y - o.s.y) / l, vz: (t.z - o.s.z - Math.sin(a) * q) / l, size: 0.03, life: l, c, kind: 0 }); }
  private abbess(o: Ent, dt: number, clock: number) {
    const s = o.s, a = o.a, fx = this.fx; if (R() < dt * 26) fx.embers(a.head.x, a.head.y + 0.3, a.head.z, 1, 0.45); if (R() < dt * 12) fx.emit({ x: s.x + (R() - 0.5) * 0.9, y: s.y + 0.2, z: s.z + (R() - 0.5) * 0.9, vy: 0.15, size: 0.3, grow: 0.4, life: 1.2, c: [0.1, 0.088, 0.08], a: 0.5, kind: 1 }); this.e.addLight(a.head.x, a.head.y + 0.4, a.head.z, [1, 0.52, 0.18], 5, 10, 0.12, 34000 + o.id);
    if (s.f & F.WARD) { // the censers feed her veil
      for (const q of this.ents.values()) if (q.k === 32 && !q.dead) { const c = q.a.chest, d = hyp(c.x - a.chest.x, c.z - a.chest.z); if (R() < dt * 50) { const l = 0.5 + d * 0.05; fx.emit({ x: c.x, y: c.y, z: c.z, vx: (a.chest.x - c.x) / l, vy: (a.chest.y - c.y) / l + (R() - 0.5), vz: (a.chest.z - c.z) / l, size: 0.035, life: l, c: [2.8, 1.2, 0.35], kind: 0 }); } }
      const q = clock * 1.6; for (let i = 0; i < 3; i++) { const b = q + (i * TAU) / 3; fx.emit({ x: s.x + Math.cos(b) * 1.15, y: s.y + 1.2 + Math.sin(q * 1.3 + i * 2) * 0.9, z: s.z + Math.sin(b) * 1.15, size: 0.08, grow: -0.1, life: 0.4, c: [2.6, 1.2, 0.4], kind: 0 }); } fx.ground.add(4, s.x, s.y, s.z, 1.7, 0.2, [0.9, 0.42, 0.12], 34500 + o.id, clock * 0.4); }
  }
  private king(o: Ent, dt: number) {
    const s = o.s, a = o.a, fx = this.fx; if (R() < dt * 22) fx.emit({ x: a.chest.x + (R() - 0.5) * 0.9, y: a.chest.y + (R() - 0.6) * 0.8, z: a.chest.z + (R() - 0.5) * 0.9, size: 0.018, life: 1.2, c: [0.03, 0.1, 0.11], kind: 3, g: 11, floor: s.y }); if (R() < dt * 11) fx.emit({ x: s.x + (R() - 0.5) * 1.2, y: s.y + 0.1, z: s.z + (R() - 0.5) * 1.2, vx: (R() - 0.5) * 0.6, vz: (R() - 0.5) * 0.6, size: 0.4, grow: 0.6, life: 1.4, c: [0.05, 0.1, 0.11], a: 0.4, kind: 1 });
    this.e.addLight(a.head.x + fwdX(s.yaw) * 0.4, a.head.y, a.head.z + fwdZ(s.yaw) * 0.4, [0.2, 0.9, 1], 3.6, 8, 0.12, 34000 + o.id); if (s.act === M.ATK5 && R() < dt * 90) { const b = R() * TAU, q = 1 + R() * 5; fx.emit({ x: s.x + Math.cos(b) * q, y: s.y + 0.04, z: s.z + Math.sin(b) * q, vy: 1.4 + R() * 1.6, size: 0.03, life: 0.7, c: [0.3, 1.4, 1.6], kind: 0 }); }
  }

  // ---------------------------------------------------------------- zones
  /** draws a zone if it belongs to the monsters' vocabulary; `on` is the time since it became dangerous */
  zone(z: Zone, dt: number, on: number, key: number, clock: number): boolean {
    const fx = this.fx, G = fx.ground, out = (b: number) => Math.min(1, z.t * b) * Math.min(1, Math.max(0, (z.life + z.delay - z.t) * 2)), aim = (kind: number, x: number, y: number, q: number, r: number, c: RGB, seed: number, rot: number) => { const m = G.add(kind, x, y, q, r, Math.max(0.05, z.delay - z.t), c, key, rot); m.max = z.delay; m.seed = seed; m.rot = rot; return m; };
    switch (z.kind) {
      case 'cone': if (on < 0) aim(7, z.x, z.y, z.z, z.r / 0.96, BAD, z.hx, Math.PI - z.yaw); return true;
      case 'lane': if (on < 0) { const h = z.hx / 2; aim(10, z.x + fwdX(z.yaw) * h, z.y, z.z + fwdZ(z.yaw) * h, h, BAD, z.r / h, Math.PI - z.yaw); } return true;
      case 'knell': { const k = clamp01(z.t / z.delay); if (on < 0) { const m = G.add(1, z.x, z.y, z.z, z.r * (1 - k * 0.92), 0.2, [1.3, 0.72, 0.2], key, 0); m.r = z.r * (1 - k * 0.92); this.e.addLight(z.x, z.y + 2.6, z.z, [1, 0.7, 0.3], 6 + k * 26, 14 + k * 10, 0.12, key); } return true; }
      case 'sector': {
        const rot = z.yaw - Math.PI / 2; if (on < 0) { aim(11, z.x, z.y, z.z, z.r, [0.2, 0.85, 1], z.hx, rot); if (R() < dt * 16) this.inSector(z, (x, q) => fx.emit({ x, y: z.y + 0.05, z: q, vy: 0.8 + R(), size: 0.03, life: 0.8, c: [0.25, 1.1, 1.3], kind: 0 })); return true; }
        if (!z.snd) { z.snd = true; if (clock - this.wetT > 0.4) { this.wetT = clock; this.s('flood', z.x, z.y + 0.5, z.z, 1, 1.15); this.quake(z.x, z.y, z.z, 0.35, 24); } for (let i = 0; i < 26; i++) this.inSector(z, (x, q) => fx.emit({ x, y: z.y + 0.05, z: q, vx: (R() - 0.5) * 2, vy: 3 + R() * 4, vz: (R() - 0.5) * 2, size: 0.02 + R() * 0.035, life: 1, c: [0.05, 0.16, 0.18], kind: 3, g: 12, floor: z.y })); }
        const k = Math.min(1, on * 6) * Math.min(1, Math.max(0, (z.life - on) * 2.5)); { const m = G.add(12, z.x, z.y + 0.03, z.z, z.r, 0.2, [k, k, k], key + 500000, rot); m.seed = z.hx; m.max = 9; } if (R() < dt * 34 * k) this.inSector(z, (x, q) => { fx.emit({ x, y: z.y + 0.05, z: q, vy: 2 + R() * 2.4, size: 0.02 + R() * 0.03, life: 0.8, c: [0.04, 0.14, 0.16], kind: 3, g: 11, floor: z.y }); if (R() < 0.4) fx.emit({ x, y: z.y + 0.15, z: q, vy: 0.5, size: 0.3, grow: 0.7, life: 0.9, c: [0.06, 0.11, 0.12], a: 0.4, kind: 1 }); });
        this.e.addLight(z.x + Math.cos(z.yaw) * 9, z.y + 0.7, z.z + Math.sin(z.yaw) * 9, [0.15, 0.75, 0.85], 4 * k, 9, 0.12, key); return true;
      }
      case 'beams': {
        const warn = z.t < 0.7, spin = z.yaw + beamTurn(z.t), k = Math.min(1, Math.max(0, (z.life + z.delay - z.t) * 2.5)) * (warn ? 0.35 : 1); if (!warn && !z.snd) { z.snd = true; this.s('wall_fire', z.x, z.y + 1, z.z, 1.2, 0.8); this.quake(z.x, z.y, z.z, 0.4, 20); }
        for (let i = 0; i < z.hx; i++) {
          const a = spin + (i * TAU) / z.hx, X = fwdX(a), Z = fwdZ(a), h = this.w.ray(z.x + X * 0.6, z.y + 0.7, z.z + Z * 0.6, X, 0, Z, z.r, 'solid'), len = Math.min(z.r, h ? h.t + 0.6 : z.r), m = G.add(warn ? 10 : 13, z.x + X * len * 0.5, z.y + 0.03, z.z + Z * len * 0.5, len / 2, 0.2, warn ? BAD : [k, k, k], key + 100000 * (i + 1) + (warn ? 0 : 50000), 0); m.x = z.x + X * len * 0.5; m.z = z.z + Z * len * 0.5; m.r = len / 2; m.seed = (warn ? 0.4 : 0.8) / (len / 2); m.rot = Math.PI - a; m.max = 9; if (warn) { m.max = 0.7; m.life = Math.max(0.05, 0.7 - z.t); continue; }
          for (let q = 0; q < 5; q++) { if (R() > dt * 60 * k) continue; const d = 0.7 + R() * (len - 0.7), sd = (R() - 0.5) * 0.3; fx.emit({ x: z.x + X * d - Z * sd, y: z.y + 0.12, z: z.z + Z * d + X * sd, vx: -Z * 1.4, vy: 1.3 + R() * 1.1, vz: X * 1.4, size: 0.26 + R() * 0.18, grow: -0.3, life: 0.36, c: [0.62, 0.55, 0.5], kind: 4 }); if (R() < 0.12) fx.embers(z.x + X * d, z.y + 0.4, z.z + Z * d, 1, 0.2); }
          for (const d of [0.32, 0.72]) this.e.addLight(z.x + X * len * d, z.y + 0.8, z.z + Z * len * d, [1, 0.42, 0.1], 3.6 * k, 6, 0.12, key * 4 + i * 2 + (d > 0.5 ? 1 : 0)); if (h && R() < dt * 30 * k) fx.sparks(z.x + X * (h.t + 0.5), z.y + 0.7, z.z + Z * (h.t + 0.5), h.nx, h.nz, 2, z.y, [1, 0.5, 0.15]);
        }
        this.snd.hum('beams', 'fire_loop', 0.95 * k, { x: z.x, y: z.y + 1, z: z.z }); return true;
      }
      case 'gas': { const k = out(3); let n = dt * 26 * k; while (R() < n) { n--; const a = R() * TAU, r = Math.sqrt(R()) * z.r * 0.9, x = z.x + Math.cos(a) * r, q = z.z + Math.sin(a) * r, f = this.w.floorAt(x, q); if (Math.abs(f - z.y) > 2) continue; const b = 0.7 + R() * 0.6; fx.emit({ x, y: f + 0.25 + R() * 0.9, z: q, vx: (R() - 0.5) * 0.5, vy: 0.12, vz: (R() - 0.5) * 0.5, size: 0.7, grow: 0.3, life: 1.3 + R() * 0.6, c: [0.09 * b, 0.13 * b, 0.028 * b], a: 0.5, kind: 1 }); } if (R() < dt * 12 * k) { const a = R() * TAU, r = Math.sqrt(R()) * z.r; fx.emit({ x: z.x + Math.cos(a) * r, y: z.y + 0.1, z: z.z + Math.sin(a) * r, vy: 0.5, size: 0.02, life: 1, c: [0.7, 1.5, 0.2], kind: 0 }); } G.add(1, z.x, z.y, z.z, z.r, 0.2, [0.24 * k, 0.42 * k, 0.06 * k], key, 0).max = 9; this.e.addLight(z.x, z.y + 0.8, z.z, [0.45, 0.8, 0.12], 2.2 * k, 6, 0.12, key); return true; }
      case 'acid': { const k = out(4), m = G.add(14, z.x, z.y, z.z, z.r * 1.15, 0.2, [k, k, k], key); m.max = 9; if (R() < dt * 9 * k) { const a = R() * TAU, r = Math.sqrt(R()) * z.r * 0.8; fx.emit({ x: z.x + Math.cos(a) * r, y: z.y + 0.05, z: z.z + Math.sin(a) * r, vy: 0.5 + R() * 0.5, size: 0.03, life: 0.6, c: [0.6, 1.3, 0.16], kind: 0 }); } return true; }
      case 'hands': {
        if (on < 0) { const m = G.add(1, z.x, z.y, z.z, z.r, z.delay - z.t, [0.4, 1.1, 0.35], key, 0); m.max = z.delay; if (R() < dt * 34) { const a = R() * TAU, r = Math.sqrt(R()) * z.r; fx.emit({ x: z.x + Math.cos(a) * r, y: z.y + 0.05, z: z.z + Math.sin(a) * r, vy: 0.8, size: 0.022, life: 0.7, c: [0.5, 1.8, 0.6], kind: 0 }); } return true; }
        if (!z.mesh) { z.mesh = new THREE.Mesh(hands(), this.mat); z.mesh.frustumCulled = false; z.mesh.rotation.y = z.id * 1.7; z.mesh.scale.setScalar(z.r / 2.5); this.e.scene.add(z.mesh); this.s('hands', z.x, z.y + 0.4, z.z, 1); fx.debris(z.x, z.y + 0.1, z.z, 24, z.y, [0.13, 0.11, 0.08]); fx.dust(z.x, z.y, z.z, 16, 0.8, [0.15, 0.14, 0.11]); this.quake(z.x, z.y, z.z, 0.3, 8); }
        const k = Math.min(1, on * 5) * Math.min(1, Math.max(0, (z.life - on) * 2)); z.mesh.position.set(z.x, z.y - (1 - k) * 0.95, z.z); z.mesh.rotation.set(Math.sin(clock * 5.2 + z.id) * 0.09, z.id * 1.7 + Math.sin(clock * 3.1) * 0.05, Math.cos(clock * 6.3 + z.id) * 0.09); G.add(4, z.x, z.y, z.z, z.r, 0.2, [0.22 * k, 0.62 * k, 0.2 * k], key + 500000, clock * 0.2).max = 9; if (R() < dt * 16 * k) { const a = R() * TAU, r = Math.sqrt(R()) * z.r; fx.emit({ x: z.x + Math.cos(a) * r, y: z.y + 0.05, z: z.z + Math.sin(a) * r, vy: 1, size: 0.02, life: 0.9, c: [0.5, 1.8, 0.6], kind: 0 }); } this.e.addLight(z.x, z.y + 0.8, z.z, [0.3, 1, 0.35], 3.4 * k, 6.5, 0.12, key); return true;
      }
      case 'erupt': if (this.ents.get(z.src)?.k !== 30) return false; if (on < 0) { const m = G.add(1, z.x, z.y, z.z, z.r, z.delay - z.t, [1.5, 0.5, 0.1], key, 0); m.max = z.delay; if (R() < dt * 60) { const a = R() * TAU, r = Math.sqrt(R()) * z.r; fx.embers(z.x + Math.cos(a) * r, z.y + 0.05, z.z + Math.sin(a) * r, 1, 0.1); } } return true;
    }
    return false;
  }
  private inSector(z: Zone, f: (x: number, q: number) => void) { const a = z.yaw + (R() * 2 - 1) * z.hx, r = 3 + Math.sqrt(R()) * (z.r - 3.4), x = z.x + Math.cos(a) * r, q = z.z + Math.sin(a) * r; if (Math.abs(this.w.floorAt(x, q) - z.y) < 0.4) f(x, q); }
  endZone(z: Zone) { if (z.kind === 'beams') this.snd.hum('beams', 'fire_loop', 0); }
  /** true when a breath of stone stands between the bell and the listener */
  sheltered(z: Zone, x: number, y: number, q: number) { return hyp(x - z.x, q - z.z) > z.r || !this.w.los(z.x, z.y + 2.2, z.z, x, y + 1.2, q); }
  /** inside the cone of a scream that is about to come */
  inCone(z: Zone, x: number, q: number) { return hyp(x - z.x, q - z.z) < z.r && Math.abs(wrapAngle(yawTo(x - z.x, q - z.z) - z.yaw)) < z.hx + 0.05; }
}
