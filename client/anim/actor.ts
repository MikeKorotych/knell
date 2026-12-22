/**
 * Third-person bodies. No clips and no bone hierarchy: every frame the pose is solved in the body's own space
 * (feet at the origin, facing -z) and written straight into the skinning matrices.
 */
import * as THREE from 'three';
import { A, CLASS_IDS, ClassId, M, MATK, MONSTERS } from '../../shared/defs';
import type { MonsterKind } from '../../shared/dungeon';
import { clamp, clamp01, damp, lerp, wrapAngle } from '../../shared/math';
import { F } from '../../sim/wire';
import { geo } from '../render/assets';
import type { Engine } from '../render/engine';
import { modelMaterial, shadowMaterial } from '../render/shading';
import { Body, Grip, classPose, mobPose, newBody } from './poses';
import { B, BONES, RIGS, Rig } from './rig';

const V = THREE.Vector3, Q = THREE.Quaternion, NB = BONES.length;
export interface State { x: number; y: number; z: number; yaw: number; pitch: number; act: number; t: number; ex: number; hp: number; f: number; vx: number; vz: number; vy: number }
export const isMob = (k: number) => k >= 16;

const AX = new V(1, 0, 0), AY = new V(0, 1, 0), AZ = new V(0, 0, 1);
const m4 = new THREE.Matrix4(), bx = new V(), by = new V(), bz = new V();
const basis = (q: THREE.Quaternion, X: THREE.Vector3, Y: THREE.Vector3) => { bx.copy(X); by.copy(Y); bz.crossVectors(bx, by); return q.setFromRotationMatrix(m4.makeBasis(bx, by, bz)); };
/** fist axes written in the frame of the held thing */
const fromAxes = (x: number[], y: number[]) => basis(new Q(), new V(...(x as [number, number, number])), new V(...(y as [number, number, number])));
const GRIP_R = [fromAxes([0, 0, 1], [0, 1, 0]), new Q(), fromAxes([-1, 0, 0], [0, 0, -1])], GRIP_L = [fromAxes([0, 0, 1], [0, 1, 0]), new Q(), fromAxes([1, 0, 0], [0, 0, 1])];
export const gripQ = (right: boolean, g: Grip) => (right ? GRIP_R : GRIP_L)[g];
/** the held thing seen from the fist */
export const HELD = GRIP_R.map((q) => q.clone().invert());
export const PALM = 0.075;

interface Seg { len: number; inv: THREE.Quaternion }
interface Bind { J: THREE.Vector3[]; up: Seg[]; lo: Seg[]; hand: THREE.Quaternion[]; s: number; sy: number }
const binds = new Map<string, Bind>();
function bindOf(name: string): Bind {
  const have = binds.get(name); if (have) return have; const rig: Rig = RIGS[name], J = rig.map((p) => new V(...p));
  const seg = (a: number, b: number, pole: THREE.Vector3): Seg => { const d = J[b].clone().sub(J[a]), len = d.length(); d.normalize(); const n = d.clone().cross(pole).normalize(); return { len, inv: basis(new Q(), n, d).invert() }; };
  const back = AZ, front = new V(0, 0, -1);
  const up = [seg(B.armL, B.foreL, back), seg(B.armR, B.foreR, back), seg(B.thighL, B.shinL, front), seg(B.thighR, B.shinR, front)], lo = [seg(B.foreL, B.handL, back), seg(B.foreR, B.handR, back), seg(B.shinL, B.footL, front), seg(B.shinR, B.footR, front)];
  const hand = ([[B.foreL, B.handL], [B.foreR, B.handR]] as const).map(([a, b]) => { const f = J[b].clone().sub(J[a]).normalize(), y = new V(0, 0, -1), z = f.negate(); const x = new V().crossVectors(y, z).normalize(); return basis(new Q(), x, y).invert(); });
  const b: Bind = { J, up, lo, hand, s: J[B.hips].y / 0.96, sy: J[B.armR].y - J[B.chest].y }; binds.set(name, b); return b;
}

const smatShared: { m: THREE.Material | null } = { m: null };
const skinShadow = () => (smatShared.m ??= shadowMaterial());
const WEAPON: Partial<Record<MonsterKind, string>> = { skeleton: 'it_sk_sword', cultist: 'it_cult_staff', knight: 'it_knight_sword', ringer: 'it_bell_hammer', archer: 'it_bow_0', shield: 'it_sk_spear', shepherd: 'it_crook', butcher: 'it_cleaver', abbess: 'it_flame_staff', king: 'it_king_sword' };
/** what the left hand carries */
const OFFHAND: Partial<Record<MonsterKind, string>> = { shield: 'it_tower', butcher: 'it_hook' };
const FLOAT: Partial<Record<MonsterKind, number>> = { wraith: 0.12, banshee: 0.16, abbess: 0.14 };

/** a bow string and anything else too thin to sculpt */
export function plain(g: THREE.BufferGeometry, c: [number, number, number], rough = 0.7, metal = 0, glow = 0): THREE.BufferGeometry {
  const n = g.attributes.position.count, a = new Uint8Array(n * 4), b = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { a.set([c[0], c[1], c[2], 255], i * 4); b.set([rough * 255, metal * 255, glow * 64, 255], i * 4); }
  g.setAttribute('acol', new THREE.BufferAttribute(a, 4, true)); g.setAttribute('asurf', new THREE.BufferAttribute(b, 4, true)); return g;
}
let stringGeo: THREE.BufferGeometry | null = null;
export const bowString = () => (stringGeo ??= plain(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 5).translate(0, 0.5, 0), [196, 184, 160], 0.8));
/** two halves of the string from the limb tips to the nock */
export function setString(a: THREE.Object3D, b: THREE.Object3D, draw: number) { const z = 0.1 + 0.42 * draw; [a, b].forEach((o, i) => { const y = i ? -0.7 : 0.7; o.position.set(0, y, 0.1); by.set(0, -y, z - 0.1); o.scale.set(1, by.length(), 1); o.quaternion.setFromUnitVectors(AY, by.normalize()); }); }

export class Actor {
  group = new THREE.Group(); body: THREE.SkinnedMesh; held: THREE.Mesh[] = []; mat: THREE.ShaderMaterial; hmat: THREE.ShaderMaterial; pose: Body = newBody(); st: State; cls: ClassId | null; kind: MonsterKind | null; dead = false; deadT = 0; fallYaw = 0; clock = Math.random() * 40; phase = Math.random();
  /** world positions other systems hook into */
  tip = new V(); hilt = new V(); chest = new V(); head = new V(); handL = new V(); handR = new V(); step = 0; ghost = 0; hit = 0; near = true;
  private bd: Bind; private skel: THREE.Skeleton; private P: THREE.Vector3[]; private R: THREE.Quaternion[]; private hq = [new Q(), new Q()]; private hp = [new V(), new V()]; private first = true;
  private vl = 0; private vf = 0; private sp = 0; private lean = 0; private roll = 0; private cape = [0, 0, 0]; private capeV = [0, 0, 0]; private capeS = 0; private twist = 0; private bend = 0; private drop = 0; private hipYaw = 0; private flX = 0; private flZ = 0; private flVX = 0; private flVZ = 0; private jaw = 0; private air = 0; private lod = 0; private name: string; private arrow: THREE.Mesh | null = null; private str: THREE.Mesh[] = []; private yawV = 0; private wing = 0.7; private lastYaw = 0; private foot = [0, 0]; private turn = 0;

  constructor(private e: Engine, public id: number, public k: number, tier = 0, st: State) {
    this.st = st; this.cls = isMob(k) ? null : CLASS_IDS[k]; this.kind = isMob(k) ? (Object.keys(MONSTERS)[k - 16] as MonsterKind) : null; const who = this.cls ?? this.kind!; this.name = 'ch_' + who; const rig = who === 'archer' ? 'skeleton' : who; this.bd = bindOf(rig);
    this.P = this.bd.J.map((p) => p.clone()); this.R = this.bd.J.map(() => new Q()); this.lastYaw = st.yaw;
    this.mat = modelMaterial('skin'); this.hmat = modelMaterial('rigid'); for (const u of ['uFx', 'uHit', 'uGhost', 'uRim']) this.hmat.uniforms[u] = this.mat.uniforms[u];
    this.skel = new THREE.Skeleton(this.bd.J.map(() => new THREE.Bone())); this.skel.update = () => {}; this.body = new THREE.SkinnedMesh(geo(this.name), this.mat); this.body.bind(this.skel, new THREE.Matrix4()); this.body.frustumCulled = false; this.body.boundingSphere = new THREE.Sphere(new V(), 2); this.body.matrixAutoUpdate = false; this.add(this.body); this.body.userData.shadowMat = skinShadow();
    this.arm(tier); e.scene.add(this.group);
  }
  private add(m: THREE.Mesh) { m.userData = { shadow: true, on: true, pos: this.chest, ...m.userData }; this.group.add(m); this.e.casters.push(m); }
  private drop1(m: THREE.Mesh) { this.group.remove(m); const i = this.e.casters.indexOf(m); if (i >= 0) this.e.casters.splice(i, 1); }
  /** puts weapons into hands; called again when better gear is picked up */
  arm(tier: number) {
    for (const h of this.held) this.drop1(h); this.held = []; this.str = []; this.arrow = null; const names: string[] = [];
    if (this.cls === 'warden') names.push(`it_sword_${tier}`, `it_shield_${tier ? 1 : 0}`); else if (this.cls === 'shade') names.push(`it_dagger_${tier}`, `it_dagger_${tier}`); else if (this.cls) names.push(`it_${{ reaver: 'axe', hexer: 'staff', hunter: 'bow' }[this.cls as 'reaver']}_${tier}`); else { if (WEAPON[this.kind!]) names.push(WEAPON[this.kind!]!); if (OFFHAND[this.kind!]) names.push(OFFHAND[this.kind!]!); }
    for (const n of names) { const m = new THREE.Mesh(geo(n), this.hmat); m.matrixAutoUpdate = false; m.frustumCulled = false; this.add(m); this.held.push(m); }
    if (names[0]?.startsWith('it_bow')) { this.arrow = new THREE.Mesh(geo('it_arrow'), this.hmat); this.arrow.matrixAutoUpdate = false; this.arrow.frustumCulled = false; this.add(this.arrow); for (let i = 0; i < 2; i++) { const s = new THREE.Mesh(bowString(), this.hmat); this.held[0].add(s); this.str.push(s); } }
  }
  /** knocks the upper body about; direction is world space */
  flinch(dx: number, dz: number, k: number) { const c = Math.cos(this.st.yaw), s = Math.sin(this.st.yaw); this.flVX += (dx * c - dz * s) * k; this.flVZ += (dx * s + dz * c) * k; this.hit = Math.max(this.hit, Math.min(1, 0.35 + k * 0.05)); }
  die(kx: number, kz: number) { if (this.dead) return; this.dead = true; this.deadT = 0; const m = Math.hypot(kx, kz); const fx = Math.sin(this.st.yaw), fz = Math.cos(this.st.yaw); this.fallYaw = m > 0.8 ? Math.atan2(kx, kz) : Math.atan2(fx, fz); }

  update(dt: number, floor: (x: number, z: number, y: number) => number, dist: number) {
    const s = this.st, bd = this.bd, J = bd.J, P = this.P, R = this.R, k = bd.s, o = this.pose, first = this.first; this.first = false; this.clock += dt; this.near = dist < 26;
    const lod = dist > 15 ? 1 : 0; if (lod !== this.lod) { this.lod = lod; this.body.geometry = geo(this.name, lod); }
    this.yawV = damp(this.yawV, clamp(wrapAngle(s.yaw - this.lastYaw) / Math.max(dt, 1e-3), -9, 9), 12, dt); this.lastYaw = s.yaw;
    if (this.dead) this.deadT += dt; const lying = this.dead ? clamp01(this.deadT / 0.62) : 0;
    // ---- how the body travels in its own frame
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), gx = this.dead ? 0 : s.vx, gz = this.dead ? 0 : s.vz, lat = gx * cy - gz * sy, fwd = -(gx * sy + gz * cy); this.vl = damp(this.vl, lat, 14, dt); this.vf = damp(this.vf, fwd, 14, dt); const sp = Math.hypot(this.vl, this.vf); this.sp = sp;
    const hover = this.kind ? FLOAT[this.kind] ?? 0 : 0, statue = this.kind === 'gargoyle' && s.act === M.RITE; const ground = (s.f & F.GROUND) !== 0 || hover > 0, sneak = (s.f & F.SNEAK) !== 0; this.air = damp(this.air, ground ? 0 : 1, 14, dt); const run = clamp01((sp - 1) / 3.4), moving = clamp01(sp / 1.2);
    if (this.cls) classPose(o, this.cls, this.dead ? A.DEAD : s.act, s.t, s.ex, run, this.clock); else mobPose(o, this.kind!, this.dead ? M.IDLE : s.act, s.t, run, this.clock, s.ex);
    const rate = first ? 1 : 1 - Math.exp(-Math.min(o.rate, 60) * dt), soft = first ? 1 : 1 - Math.exp(-Math.min(o.rate * 0.8, 26) * dt); this.twist += (o.twist - this.twist) * soft; this.bend += (o.bend - this.bend) * soft; this.drop += (o.drop - this.drop) * soft;
    // flinch spring
    this.flVX += (-this.flX * 130 - this.flVX * 13) * dt; this.flVZ += (-this.flZ * 130 - this.flVZ * 13) * dt; this.flX = clamp(this.flX + this.flVX * dt, -0.6, 0.6); this.flZ = clamp(this.flZ + this.flVZ * dt, -0.6, 0.6);
    this.lean = damp(this.lean, clamp(this.vf * 0.034, -0.1, 0.24), 8, dt); this.roll = damp(this.roll, clamp(-this.vl * 0.022 + this.yawV * 0.012 * run, -0.14, 0.14), 8, dt);
    const back = this.vf < -0.4; this.hipYaw = damp(this.hipYaw, sp > 0.8 ? clamp(Math.atan2(-this.vl * (back ? -1 : 1), Math.abs(this.vf) + 0.4), -0.75, 0.75) : 0, 9, dt);

    // ---- gait
    const leg = J[B.hips].y, wraith = hover > 0, big = this.kind === 'ringer' || this.kind === 'king', stride = lerp(0.95, 2.1, clamp01(sp / 6.2)) * leg * (big ? 0.95 : 1), before = this.phase; this.phase = (this.phase + (sp * dt) / stride) % 1; this.step = 0; if (ground && sp > 1 && (Math.floor(before * 2) !== Math.floor(this.phase * 2))) this.step = 1;
    const bob = Math.abs(Math.sin(this.phase * Math.PI * 2)) * 0.05 * run * leg, crouch = (sneak ? 0.26 : 0.035) * k + this.drop * k + this.air * 0.02;
    const hipY = J[B.hips].y - crouch - 0.03 * run * leg + bob + (wraith ? hover + Math.sin(this.clock * 1.8) * 0.06 : 0);
    // a whirl keeps its own angle and winds down to the nearest full turn
    if (o.spinV > 0) this.turn += o.spinV * dt; else if (this.turn > 0) { const full = Math.ceil(this.turn / (Math.PI * 2) - 0.03) * Math.PI * 2; this.turn = damp(this.turn, full, 10, dt); if (full - this.turn < 0.03) this.turn = 0; }
    const spin = o.spin + (this.turn % (Math.PI * 2)); const yq = new Q().setFromAxisAngle(AY, spin);
    // ---- trunk
    const breathe = statue ? 0 : Math.sin(this.clock * 1.7) * (this.kind === 'bloat' ? 0.03 : 0.012); const bendAll = this.bend + this.lean + (sneak ? 0.3 : 0) + this.flZ * -0.6; const pit = this.dead ? 0 : s.pitch;
    P[B.hips].set(this.vl * 0.004 + Math.sin(this.phase * Math.PI * 2) * 0.018 * run, hipY, 0.1 * bendAll * leg);
    R[B.hips].setFromAxisAngle(AY, this.hipYaw * 0.75 + this.twist * 0.22 + Math.sin(this.phase * Math.PI * 2) * 0.12 * run).multiply(q1.setFromAxisAngle(AX, -bendAll * 0.3)).multiply(q2.setFromAxisAngle(AZ, this.roll * 0.6 + Math.sin(this.phase * Math.PI * 2) * 0.045 * run)); R[B.hips].premultiply(yq);
    const cy2 = this.twist + this.flX * 0.5 - Math.sin(this.phase * Math.PI * 2) * 0.1 * run;
    R[B.chest].setFromAxisAngle(AY, cy2).multiply(q1.setFromAxisAngle(AX, -bendAll * 0.95 + pit * 0.32 + breathe)).multiply(q2.setFromAxisAngle(AZ, this.roll + this.flX * -0.45)); R[B.chest].premultiply(yq); R[B.spine].slerpQuaternions(R[B.hips], R[B.chest], 0.55);
    const chain = (c: number, p: number, r: number) => P[c].copy(J[c]).sub(J[p]).applyQuaternion(R[r]).add(P[p]);
    chain(B.spine, B.hips, B.hips); chain(B.chest, B.spine, B.spine); chain(B.neck, B.chest, B.chest);
    const hunch = this.kind === 'ghoul' ? 0.35 : this.kind === 'gargoyle' && !statue ? 0.9 : 0; R[B.head].setFromAxisAngle(AY, this.twist * 0.25).multiply(q1.setFromAxisAngle(AX, pit * 0.8 - bendAll * 0.12 + hunch * 0.3 + (this.dead ? 0.3 : 0))).multiply(q2.setFromAxisAngle(AZ, this.flX * -0.5 + (wraith && !big ? Math.sin(this.clock * 1.3) * (this.kind === 'abbess' ? 0.05 : 0.1) : 0))); R[B.head].premultiply(yq); R[B.neck].slerpQuaternions(R[B.chest], R[B.head], 0.5); chain(B.head, B.neck, B.neck);
    const mobAtk = this.kind && (s.act === M.ATK1 || s.act === M.ATK2 || s.act === M.ATK3 || s.act === M.ATK4 || s.act === M.ATK5 || s.act === M.ALERT || (s.act === M.RITE && !statue)); this.jaw = damp(this.jaw, statue ? 0 : mobAtk ? (this.kind === 'banshee' || this.kind === 'bloat') && s.act === M.ATK2 ? 0.8 : 0.42 : 0.05 + Math.max(0, Math.sin(this.clock * 2.3)) * 0.05, 10, dt); chain(B.jaw, B.head, B.head); R[B.jaw].copy(R[B.head]).multiply(q1.setFromAxisAngle(AX, -this.jaw));

    // ---- arms: hands go where the weapon wants them, elbows hang down and out
    c0.set(0, bd.sy, 0).applyQuaternion(R[B.chest]).add(P[B.chest]); hq.setFromAxisAngle(AX, pit * 0.72 - bendAll * 0.42); hq.premultiply(yq);
    for (let i = 0; i < 2; i++) {
      const right = i === 1, h = right ? o.R : o.L, g = right ? o.gR : o.gL, sh = right ? B.armR : B.armL, fo = right ? B.foreR : B.foreL, ha = right ? B.handR : B.handL, sd = right ? 1 : -1;
      t0.copy(h.q).multiply(gripQ(right, g)); if (first) { this.hq[i].copy(t0); this.hp[i].copy(h.p); } else { this.hq[i].slerp(t0, rate); this.hp[i].lerp(h.p, rate); }
      chain(sh, B.chest, B.chest); const qf = t1.copy(hq).multiply(this.hq[i]); v0.copy(this.hp[i]).multiplyScalar(k).applyQuaternion(hq).add(c0); v0.add(v1.set(0, 0, PALM * k).applyQuaternion(qf));
      v2.set(0.62 * sd, -0.85, 0.42).applyQuaternion(yq); this.limb(i, sh, fo, ha, v0, v2); R[ha].copy(qf).multiply(bd.hand[i]); this.fist[i].copy(qf);
    }
    // ---- legs
    const dirX = sp > 0.05 ? this.vl / sp : 0, dirZ = sp > 0.05 ? -this.vf / sp : -1, reach = stride * 0.27 * moving, stance = this.cls && !run ? 1 : this.kind ? 0.7 : 0.25;
    let fT = 0, bT = 0;
    for (let i = 0; i < 2; i++) {
      const th = i ? B.thighR : B.thighL, sn = i ? B.shinR : B.shinL, ft = i ? B.footR : B.footL, sd = i ? 1 : -1; chain(th, B.hips, B.hips); const c = (this.phase + (i ? 0.5 : 0)) % 1, duty = lerp(0.62, 0.42, run); let along: number, up = 0, toe = 0;
      if (c < duty) { const q = c / duty; along = 1 - 2 * q; toe = -Math.max(0, q - 0.7) * 1.6; } else { const q = (c - duty) / (1 - duty); along = -1 + 2 * (q * q * (3 - 2 * q)); up = Math.sin(q * Math.PI) * lerp(0.1, 0.3, run); toe = -0.75 * (1 - q) * run + 0.25 * q; }
      const rx = (J[ft].x + sd * 0.02 * k) * (1 + (1 - moving) * 0.12 * stance + this.drop * 0.5), rz = (1 - moving) * (i ? 0.13 : -0.11) * stance * k;
      v0.set(rx + dirX * along * reach, J[ft].y + up * leg * moving, rz + dirZ * along * reach); toe *= moving;
      if (this.air > 0.02) { v0.y = lerp(v0.y, J[ft].y + (i ? 0.34 : 0.16) * leg, this.air); v0.z = lerp(v0.z, i ? 0.22 : -0.14, this.air); toe = lerp(toe, -0.5, this.air); }
      if (o.lift && i) { v0.set(0.06, lerp(v0.y, 0.78, o.lift), lerp(v0.z, -0.92, o.lift)); toe = 0.7 * o.lift; }
      if (this.dead) { v0.x = rx * 1.4; v0.z = (i ? -0.08 : 0.1) * lying; v0.y = J[ft].y + 0.02; toe = -0.5 * lying; }
      if (this.near && ground && !this.dead && !wraith) { const wx = s.x + v0.x * cy + v0.z * sy, wz = s.z - v0.x * sy + v0.z * cy, h = clamp(floor(wx, wz, s.y) - s.y, -0.34, 0.34); this.foot[i] = damp(this.foot[i], h, 18, dt); v0.y += this.foot[i]; }
      v0.applyQuaternion(yq); v2.set(sd * 0.16 + Math.sin(-this.hipYaw) * 0.5, 0.05, -1).applyQuaternion(yq); this.limb(2 + i, th, sn, ft, v0, v2); R[ft].setFromAxisAngle(AY, this.hipYaw * 0.6 - sd * 0.12).multiply(q1.setFromAxisAngle(AX, toe)); R[ft].premultiply(yq);
      const tz = (P[sn].z - P[th].z) / bd.up[2].len; fT = Math.max(fT, -tz, -(P[ft].z - P[th].z) * 0.72); bT = Math.max(bT, tz, (P[ft].z - P[th].z) * 0.72);
    }
    // ---- cloth
    const push = clamp(this.vf * 0.1 + Math.max(0, -s.vy) * 0.05, -0.12, 1.05); const chestBack = bendAll * 0.95 - pit * 0.2;
    for (let i = 0; i < 3; i++) { const want = Math.max(chestBack * (1 - i * 0.25) + 0.05, push * (0.55 + i * 0.3)) + Math.sin(this.clock * (2.1 + run * 7) + i * 1.1) * (0.02 + 0.05 * run) * (i + 1) * 0.6; this.capeV[i] += ((want - this.cape[i]) * (90 - i * 22) - this.capeV[i] * (12 - i * 2.4)) * dt; this.cape[i] = clamp(this.cape[i] + this.capeV[i] * dt, chestBack - 0.05, 1.5); }
    this.capeS = damp(this.capeS, clamp(this.vl * 0.05 - this.yawV * 0.05, -0.5, 0.5), 7, dt); const ids = [B.capeA, B.capeB, B.capeC]; ids.forEach((b, i) => { R[b].setFromAxisAngle(AY, cy2 * (1 - i * 0.2)).multiply(q1.setFromAxisAngle(AX, -this.cape[i])).multiply(q2.setFromAxisAngle(AZ, -this.capeS * (0.4 + i * 0.4))); R[b].premultiply(yq); });
    chain(B.capeA, B.chest, B.chest); chain(B.capeB, B.capeA, B.capeA); chain(B.capeC, B.capeB, B.capeB);
    if (this.kind === 'gargoyle') { // a pair of wings instead of a cape
      const m2 = MATK.gargoyle[1], fly = s.act === M.ATK2 && s.t > m2.wind - 0.1 && s.t < m2.wind + m2.act, want = statue ? 1.15 : this.dead ? 0.9 : fly ? -0.35 + Math.sin(this.clock * 26) * 0.3 : s.act === M.ATK2 && s.t < m2.wind ? 0.2 : 0.75 - run * 0.2 + Math.sin(this.clock * 2.2) * 0.07; this.wing = first || statue ? want : damp(this.wing, want, 14, dt);
      for (const [b, q] of [[B.capeB, -1], [B.capeC, 1]] as const) { R[b].copy(R[B.chest]).multiply(q1.setFromAxisAngle(AY, -q * this.wing)).multiply(q2.setFromAxisAngle(AZ, -q * (this.wing - 0.4) * 0.35)); v0.copy(J[B.capeA]).setX(q * 0.08); v1.copy(v0).sub(J[B.chest]).applyQuaternion(R[B.chest]).add(P[B.chest]); P[b].copy(J[b]).sub(v0).applyQuaternion(R[b]).add(v1); }
    }
    const robe = wraith ? 0.25 : 0; for (const [b, a] of [[B.skirtF, Math.asin(clamp(fT, 0, 0.95)) * 0.92 + 0.03], [B.skirtB, -Math.asin(clamp(bT, 0, 0.95)) * 0.9 - 0.03 - run * 0.08 - robe * (0.6 + 0.4 * Math.sin(this.clock * 2))]] as const) { R[b].copy(R[B.hips]).multiply(q1.setFromAxisAngle(AX, a)); chain(b, B.hips, B.hips); }

    // ---- root: position, heading and the fall
    const rq = r0.setFromAxisAngle(AY, s.yaw); root.set(s.x, s.y, s.z);
    if (this.dead) { const a = lying < 1 ? lying * lying * 1.5 : 1.5 + Math.exp(-(this.deadT - 0.62) * 9) * Math.sin((this.deadT - 0.62) * 24) * 0.05; v1.set(Math.cos(this.fallYaw), 0, -Math.sin(this.fallYaw)); rq.premultiply(q1.setFromAxisAngle(v1, a)); root.y += Math.sin(Math.min(a, 1.57)) * 0.14 * k; const fx = clamp01((this.deadT - 1.9) / 1.9); this.mat.uniforms.uFx.value = fx; }
    const bm = this.skel.boneMatrices as Float32Array; for (let i = 0; i < NB; i++) { q1.copy(rq).multiply(R[i]); v0.copy(P[i]).applyQuaternion(rq).add(root); v1.copy(J[i]).applyQuaternion(q1); v0.sub(v1); m4.compose(v0, q1, ONE); m4.toArray(bm, i * 16); } if (this.skel.boneTexture) this.skel.boneTexture.needsUpdate = true;
    const out = (v: THREE.Vector3, b: number) => v.copy(P[b]).applyQuaternion(rq).add(root); out(this.chest, B.chest); out(this.head, B.head); out(this.handL, B.handL); out(this.handR, B.handR); this.body.boundingSphere!.center.copy(this.chest);
    // ---- what the hands hold
    this.held.forEach((h, n) => {
      const left = n === 1 || (this.str.length > 0 && n === 0), i = left ? 0 : 1, g = left ? o.gL : o.gR, ha = left ? B.handL : B.handR; q1.copy(rq).multiply(this.fist[i]); v0.set(0, 0, -PALM * k).applyQuaternion(this.fist[i]).add(P[ha]); if (left && (this.cls === 'warden' || this.kind === 'shield')) v0.add(v1.set(0, 0, -0.05).applyQuaternion(this.fist[i]));
      v0.applyQuaternion(rq).add(root); q2.copy(q1).multiply(HELD[g === 2 ? 0 : g]); h.matrix.compose(v0, q2, ONE); h.matrixWorldNeedsUpdate = true;
      if (n === 0) { const len = LEN[this.cls ?? this.kind!] ?? 0.8; this.hilt.copy(v0).add(v1.set(0, len * 0.28, 0).applyQuaternion(q2)); this.tip.copy(v0).add(v1.set(0, len, 0).applyQuaternion(q2)); }
    });
    if (!this.held.length) { this.tip.copy(this.handR); this.hilt.copy(this.handR); }
    if (this.arrow) { const d = o.draw, nock = d > 0.02 && !this.dead; this.arrow.userData.on = nock; if (nock) { setString(this.str[0], this.str[1], d); m4.compose(v0.set(0.012, 0.01, 0.1 + 0.42 * d - 0.363), q1.setFromAxisAngle(AX, -Math.PI / 2), ONE); this.arrow.matrix.multiplyMatrices(this.held[0].matrix, m4); this.arrow.matrixWorldNeedsUpdate = true; } else setString(this.str[0], this.str[1], 0); }
    this.hit = damp(this.hit, 0, 13, dt); this.mat.uniforms.uHit.value = this.hit * 0.55; this.ghost = damp(this.ghost, s.f & F.VEIL ? 0.93 : this.kind === 'wraith' ? 0.28 : this.kind === 'banshee' ? 0.18 : 0, 8, dt); this.mat.uniforms.uGhost.value = this.ghost < 0.02 ? 0 : this.ghost;
  }
  private fist = [new Q(), new Q()];
  private limb(i: number, a: number, m: number, b: number, target: THREE.Vector3, pole: THREE.Vector3) {
    const P = this.P, u = this.bd.up[i], l = this.bd.lo[i]; dir.copy(target).sub(P[a]); let d = dir.length(); const max = (u.len + l.len) * 0.996; dir.divideScalar(d || 1); d = clamp(d, Math.abs(u.len - l.len) + 0.03, max);
    pl.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize(); const c = clamp((u.len * u.len + d * d - l.len * l.len) / (2 * u.len * d), -1, 1), s = Math.sqrt(1 - c * c); P[m].copy(P[a]).addScaledVector(dir, u.len * c).addScaledVector(pl, u.len * s); P[b].copy(P[a]).addScaledVector(dir, d);
    hin.crossVectors(dir, pl).normalize(); sg.copy(P[m]).sub(P[a]).normalize(); basis(this.R[a], hin, sg).multiply(u.inv); sg.copy(P[b]).sub(P[m]).normalize(); basis(this.R[m], hin, sg).multiply(l.inv);
  }
  show(v: boolean) { for (const m of [this.body, ...this.held]) { m.userData.on = v; m.visible = v; } if (this.arrow) this.arrow.visible = this.arrow.userData.on = v && !!this.arrow.userData.on; for (const s of this.str) s.visible = v; }
  dispose() { for (const m of [this.body, ...this.held, ...(this.arrow ? [this.arrow] : [])]) this.drop1(m); this.e.scene.remove(this.group); this.skel.dispose(); this.mat.dispose(); this.hmat.dispose(); }
}
export const LEN: Record<string, number> = { warden: 0.8, reaver: 0.98, shade: 0.28, hexer: 1.08, skeleton: 0.7, cultist: 0.95, knight: 1.3, ringer: 1.5, hunter: 0.5, archer: 0.5, shield: 1.1, shepherd: 1, butcher: 0.9, abbess: 1.45, king: 1.9 };
const ONE = new V(1, 1, 1), q1 = new Q(), q2 = new Q(), r0 = new Q(), hq = new Q(), t0 = new Q(), t1 = new Q(), v0 = new V(), v1 = new V(), v2 = new V(), c0 = new V(), dir = new V(), pl = new V(), hin = new V(), sg = new V(), root = new V();

/** the chest that bites: three rigid pieces and a lot of hopping */
export class MimicActor {
  group = new THREE.Group(); mat = modelMaterial('rigid'); st: State; dead = false; deadT = 0; tip = new V(); hilt = new V(); chest = new V(); head = new V(); step = 0; hit = 0; kind: MonsterKind = 'mimic'; cls = null; held: THREE.Mesh[] = []; ghost = 0; near = true; clock = 0; private ms: THREE.Mesh[]; private open = 0; private hop = 0; private sq = 0;
  constructor(private e: Engine, public id: number, public k: number, st: State) { this.st = st; this.ms = ['pr_mimic', 'pr_mimic_lid', 'pr_mimic_tongue'].map((n) => { const m = new THREE.Mesh(geo(n), this.mat); m.userData = { shadow: true, on: true, pos: this.chest }; m.frustumCulled = false; e.casters.push(m); return m; }); this.group.add(this.ms[0]); this.ms[0].add(this.ms[1], this.ms[2]); this.ms[1].position.set(0, 0.45, 0.29); this.ms[2].position.set(0, 0.42, -0.05); this.group.rotation.order = 'YXZ'; e.scene.add(this.group); }
  arm() {} flinch(_x: number, _z: number, k: number) { this.hit = 1; this.sq = Math.min(0.5, k * 0.05); } die() { this.dead = true; }
  update(dt: number) {
    const s = this.st; this.clock += dt; if (this.dead) this.deadT += dt; const sp = Math.hypot(s.vx, s.vz); this.step = 0; const b = this.hop; this.hop = (this.hop + dt * (sp > 0.6 ? 2.1 : 0)) % 1; if (this.hop < b) this.step = 1; if (sp <= 0.6) this.hop = 0; const j = Math.sin(this.hop * Math.PI);
    let want = 0.25 + Math.sin(this.clock * 5) * 0.08, tilt = 0, y = j * 0.34, tongue = 0.1; if (s.act === M.ATK1) { want = s.t < 0.42 ? 1.25 : s.t < 0.6 ? 0.02 : 0.4; tilt = s.t < 0.42 ? 0.35 * (s.t / 0.42) : s.t < 0.6 ? -0.45 : 0; tongue = s.t < 0.42 ? 0.7 : 0; } else if (s.act === M.ATK2) { want = 1.35; tilt = s.t < 0.6 ? 0.3 : -0.35; y = s.t > 0.6 && s.t < 1.05 ? Math.sin(((s.t - 0.6) / 0.45) * Math.PI) * 0.8 : 0; tongue = 1; } else if (s.act === M.SPAWN) { want = 1.5 * Math.min(1, s.t * 6); tongue = 1; } else if (s.act === M.STAGGER) { want = 0.9; tilt = 0.4; }
    if (this.dead) { want = 1.7; tilt = 0.12; y = 0; tongue = 0.5; this.mat.uniforms.uFx.value = clamp01((this.deadT - 1.2) / 1.6); }
    this.open = damp(this.open, want, 26, dt); this.sq = damp(this.sq, 0, 9, dt); this.group.position.set(s.x, s.y + y, s.z); this.group.rotation.set(damp(this.group.rotation.x, tilt, 18, dt), s.yaw, Math.sin(this.hop * Math.PI * 2) * 0.12); this.group.scale.set(1.12 + this.sq * 0.3, 1.12 - this.sq * 0.4 + (j - 0.4) * 0.12 * (sp > 0.6 ? 1 : 0), 1.12 + this.sq * 0.3);
    this.ms[1].rotation.x = this.open; this.ms[2].rotation.set(-0.2 + Math.sin(this.clock * 7) * 0.16, Math.sin(this.clock * 4.3) * 0.35, 0); this.ms[2].scale.setScalar(0.4 + tongue * 0.8); this.chest.set(s.x, s.y + y + 0.5, s.z); this.head.copy(this.chest); this.head.y += 0.4; this.tip.copy(this.chest); this.hilt.copy(this.chest); this.hit = damp(this.hit, 0, 13, dt); this.mat.uniforms.uHit.value = this.hit * 0.55;
  }
  show(v: boolean) { for (const m of this.ms) { m.userData.on = v; m.visible = v; } }
  dispose() { for (const m of this.ms) { const i = this.e.casters.indexOf(m); if (i >= 0) this.e.casters.splice(i, 1); } this.e.scene.remove(this.group); this.mat.dispose(); }
}
/** a thurible on a tripod: it swings, burns and falls apart */
export class CenserActor {
  group = new THREE.Group(); mat = modelMaterial('rigid'); st: State; dead = false; deadT = 0; tip = new V(); hilt = new V(); chest = new V(); head = new V(); step = 0; hit = 0; kind: MonsterKind = 'censer'; cls = null; held: THREE.Mesh[] = []; ghost = 0; near = true; clock = Math.random() * 9; private m: THREE.Mesh; private sw = 0; private sv = 0; private seen = 0;
  constructor(private e: Engine, public id: number, public k: number, st: State) { this.st = st; this.m = new THREE.Mesh(geo('pr_censer'), this.mat); this.m.userData = { shadow: true, on: true, pos: this.chest }; this.m.frustumCulled = false; e.casters.push(this.m); this.group.add(this.m); this.group.rotation.order = 'YXZ'; e.scene.add(this.group); }
  arm() {} flinch(_x: number, _z: number, k: number) { this.hit = 1; this.sv += Math.min(3, k * 0.4); } die() { this.dead = true; }
  update(dt: number) { const s = this.st; this.clock += dt; this.seen = Math.min(1, this.seen + dt * 1.6); if (this.dead) this.deadT += dt; this.sv += (-this.sw * 60 - this.sv * 5) * dt; this.sw += this.sv * dt; const q = this.dead ? Math.min(1, this.deadT / 0.4) : 0; this.group.position.set(s.x, s.y - q * 0.1 - (1 - this.seen) ** 2 * 1.5, s.z); this.group.rotation.set(this.sw * 0.3 + q * 1.35, s.yaw, Math.sin(this.clock * 1.7) * 0.012); if (this.dead) this.mat.uniforms.uFx.value = clamp01((this.deadT - 0.8) / 1.2); this.chest.set(s.x, s.y + 0.9, s.z); this.head.set(s.x, s.y + 1.4, s.z); this.tip.copy(this.chest); this.hilt.copy(this.chest); this.hit = damp(this.hit, 0, 13, dt); this.mat.uniforms.uHit.value = this.hit * 0.55; }
  show(v: boolean) { this.m.userData.on = v; this.m.visible = v; }
  dispose() { const i = this.e.casters.indexOf(this.m); if (i >= 0) this.e.casters.splice(i, 1); this.e.scene.remove(this.group); this.mat.dispose(); }
}
export type AnyActor = Actor | MimicActor | CenserActor;
