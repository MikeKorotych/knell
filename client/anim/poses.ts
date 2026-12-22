/**
 * Weapon choreography shared by third-person bodies and the first-person view.
 * A hand pose is a grip position relative to the shoulder line (x right, y up, -z ahead), the direction of the
 * weapon's length (its +y) and of its cutting edge (its +x).
 */
import * as THREE from 'three';
import { A, Ability, BARRAGE, CLASSES, ClassId, M, MATK, Swing, WHIRL } from '../../shared/defs';
import type { MonsterKind } from '../../shared/dungeon';
import { clamp01 } from '../../shared/math';

export type Style = 'sword' | 'axe' | 'dagger' | 'staff' | 'bow' | 'blade' | 'great' | 'claw' | 'maul';
type N3 = [number, number, number];
export interface Hand { p: N3; d: N3; e: N3 }
const h = (p: N3, d: N3, e: N3): Hand => ({ p, d, e });
const mir = (a: Hand): Hand => ({ p: [-a.p[0], a.p[1], a.p[2]], d: [-a.d[0], a.d[1], a.d[2]], e: [-a.e[0], a.e[1], a.e[2]] });
interface Arc { cock: Hand; s1: Hand; mid: Hand; end: Hand; twist: [number, number]; bend: [number, number]; lunge?: number }
interface Set3 { idle: Hand; run: Hand; left: Hand; A: Arc; B: Arc; O: Arc; T: Arc; guard: Hand; two: number; leftGuard?: Hand }

const SW: Set3 = {
  idle: h([0.3, -0.33, -0.36], [-0.1, 0.74, -0.66], [0, -0.66, -0.74]), run: h([0.34, -0.42, -0.2], [0.05, 0.55, -0.83], [0, -0.83, -0.55]), left: h([-0.3, -0.3, -0.32], [0, 1, 0], [0.94, 0, -0.34]), two: 0,
  A: { cock: h([0.5, 0.06, 0.02], [0.66, 0.6, 0.45], [-0.6, 0.1, 0.7]), s1: h([0.4, -0.04, -0.46], [0.62, 0.28, -0.73], [-0.75, 0, -0.65]), mid: h([0.04, -0.12, -0.62], [-0.08, 0.05, -1], [-1, -0.1, 0.08]), end: h([-0.34, -0.3, -0.34], [-0.86, -0.3, -0.4], [-0.42, -0.1, 0.9]), twist: [-0.62, 0.62], bend: [0.02, 0.12] },
  B: { cock: h([-0.24, 0.05, -0.2], [-0.78, 0.55, 0.3], [0.4, 0.1, -0.9]), s1: h([-0.2, -0.05, -0.46], [-0.72, 0.22, -0.66], [0.68, 0, -0.73]), mid: h([0.12, -0.12, -0.62], [0.06, 0.05, -1], [1, -0.1, 0.06]), end: h([0.5, -0.26, -0.28], [0.9, -0.22, -0.36], [0.38, -0.1, 0.92]), twist: [0.55, -0.5], bend: [0.02, 0.1] },
  O: { cock: h([0.24, 0.4, 0.04], [0.12, 0.66, 0.74], [0, 0.74, -0.66]), s1: h([0.2, 0.32, -0.3], [0.04, 0.86, -0.5], [0, -0.5, -0.86]), mid: h([0.1, 0.02, -0.58], [0, 0.2, -0.98], [0, -0.98, -0.2]), end: h([0, -0.46, -0.48], [-0.1, -0.52, -0.84], [0, -0.84, 0.52]), twist: [-0.35, 0.3], bend: [-0.22, 0.42] },
  T: { cock: h([0.38, -0.08, 0.05], [-0.06, 0.1, -1], [0, -1, -0.1]), s1: h([0.32, -0.06, -0.24], [-0.06, 0.08, -1], [0, -1, -0.1]), mid: h([0.16, -0.05, -0.6], [-0.05, 0.05, -1], [0, -1, -0.05]), end: h([0.1, -0.05, -0.82], [-0.04, 0.03, -1], [0, -1, -0.03]), twist: [-0.7, 0.55], bend: [0, 0.2] },
  guard: h([0.38, -0.22, -0.12], [0.2, 0.9, -0.36], [0, -0.36, -0.9]), leftGuard: h([-0.1, -0.06, -0.48], [0, 1, 0.05], [1, 0, -0.04]),
};
const AX: Set3 = {
  idle: h([0.2, -0.3, -0.38], [0.4, 0.78, -0.48], [-0.2, -0.45, -0.87]), run: h([0.24, -0.34, -0.3], [0.5, 0.8, -0.3], [-0.1, -0.3, -0.95]), left: h([0, 0, 0], [0, 1, 0], [1, 0, 0]), two: -0.36,
  A: { cock: h([0.46, 0.1, 0.02], [0.72, 0.56, 0.42], [-0.6, 0.1, 0.75]), s1: h([0.4, -0.02, -0.4], [0.78, 0.16, -0.6], [-0.6, 0, -0.8]), mid: h([0.02, -0.14, -0.56], [-0.12, 0.03, -1], [-1, -0.05, 0.12]), end: h([-0.36, -0.22, -0.26], [-0.94, -0.16, -0.26], [-0.28, 0, 0.96]), twist: [-0.95, 0.9], bend: [0.04, 0.16] },
  B: { cock: h([-0.26, 0.05, -0.12], [-0.8, 0.5, 0.34], [0.4, 0.1, -0.9]), s1: h([-0.26, -0.04, -0.4], [-0.82, 0.14, -0.55], [0.55, 0, -0.82]), mid: h([0.06, -0.14, -0.56], [0.1, 0.03, -1], [1, -0.05, 0.1]), end: h([0.46, -0.22, -0.2], [0.95, -0.16, -0.22], [0.24, 0, 0.97]), twist: [0.8, -0.8], bend: [0.04, 0.16] },
  O: { cock: h([0.12, 0.42, 0.1], [0.06, 0.5, 0.86], [0, 0.86, -0.5]), s1: h([0.1, 0.36, -0.24], [0.02, 0.92, -0.38], [0, -0.38, -0.92]), mid: h([0.06, 0.04, -0.56], [0, 0.22, -0.97], [0, -0.97, -0.22]), end: h([0.02, -0.46, -0.46], [-0.04, -0.5, -0.86], [0, -0.86, 0.5]), twist: [-0.2, 0.12], bend: [-0.32, 0.55] },
  T: { cock: h([0.3, -0.1, 0.05], [0.2, 0.2, -0.95], [0, -0.95, -0.2]), s1: h([0.26, -0.1, -0.2], [0.1, 0.15, -1], [0, -1, -0.1]), mid: h([0.14, -0.1, -0.5], [0, 0.1, -1], [0, -1, 0]), end: h([0.08, -0.1, -0.7], [0, 0.05, -1], [0, -1, 0]), twist: [-0.6, 0.4], bend: [0, 0.2] },
  guard: h([0.3, 0.06, -0.42], [0.86, 0.48, -0.14], [-0.14, -0.1, -0.98]),
};
const DG: Set3 = {
  idle: h([0.27, -0.26, -0.4], [-0.32, 0.36, -0.88], [-0.2, -0.9, -0.3]), run: h([0.32, -0.36, -0.12], [0.1, 0.1, -1], [0, -1, -0.1]), left: h([-0.27, -0.3, -0.36], [0.3, 0.3, -0.9], [0.2, -0.9, -0.25]), two: 0,
  A: { cock: h([0.46, 0.06, -0.1], [0.5, 0.75, 0.2], [-0.8, 0.4, 0.4]), s1: h([0.36, 0, -0.44], [0.45, 0.35, -0.82], [-0.85, 0, -0.5]), mid: h([0.04, -0.06, -0.6], [-0.15, 0.1, -1], [-1, -0.2, 0.1]), end: h([-0.26, -0.22, -0.38], [-0.82, -0.2, -0.5], [-0.5, -0.1, 0.85]), twist: [-0.5, 0.5], bend: [0.05, 0.16] },
  B: { cock: h([0, 0, 0], [0, 1, 0], [1, 0, 0]), s1: h([0, 0, 0], [0, 1, 0], [1, 0, 0]), mid: h([0, 0, 0], [0, 1, 0], [1, 0, 0]), end: h([0, 0, 0], [0, 1, 0], [1, 0, 0]), twist: [0.5, -0.5], bend: [0.05, 0.16] },
  O: { cock: h([0.32, 0.3, -0.05], [0.1, 0.9, 0.4], [0, 0.4, -0.9]), s1: h([0.26, 0.2, -0.36], [0.1, 0.7, -0.7], [0, -0.7, -0.7]), mid: h([0.14, 0, -0.6], [0, 0.1, -1], [0, -1, -0.1]), end: h([0.12, -0.3, -0.5], [-0.05, -0.55, -0.84], [0, -0.84, 0.55]), twist: [-0.3, 0.2], bend: [-0.1, 0.35] },
  T: { cock: h([0.36, -0.12, 0.02], [-0.1, 0.05, -1], [0, -1, 0]), s1: h([0.3, -0.1, -0.28], [-0.1, 0.05, -1], [0, -1, 0]), mid: h([0.16, -0.08, -0.62], [-0.08, 0.05, -1], [0, -1, 0]), end: h([0.1, -0.07, -0.86], [-0.05, 0.03, -1], [0, -1, 0]), twist: [-0.55, 0.45], bend: [0.05, 0.28] },
  guard: h([0.2, -0.05, -0.45], [-0.6, 0.6, -0.5], [0, -0.5, -0.8]),
};
const ST: Set3 = {
  idle: h([0.3, -0.36, -0.36], [0.05, 0.97, -0.24], [0, -0.24, -0.97]), run: h([0.36, -0.42, -0.2], [0.1, 0.85, -0.5], [0, -0.5, -0.85]), left: h([-0.26, -0.34, -0.3], [0, 1, 0], [1, 0, 0]), two: 0,
  A: { cock: h([0.42, -0.08, -0.08], [0.3, 0.88, 0.36], [0, 0.3, -0.9]), s1: h([0.36, -0.1, -0.34], [0.15, 0.85, -0.5], [0, -0.5, -0.85]), mid: h([0.24, -0.14, -0.58], [0, 0.6, -0.8], [0, -0.8, -0.6]), end: h([0.16, -0.18, -0.62], [-0.1, 0.5, -0.86], [0, -0.86, -0.5]), twist: [-0.45, 0.35], bend: [0, 0.1] },
  B: { cock: h([0.18, -0.02, -0.14], [-0.35, 0.88, 0.3], [0, 0.3, -0.9]), s1: h([0.22, -0.06, -0.38], [-0.2, 0.84, -0.5], [0, -0.5, -0.85]), mid: h([0.3, -0.12, -0.58], [0.05, 0.62, -0.78], [0, -0.78, -0.62]), end: h([0.36, -0.18, -0.6], [0.15, 0.52, -0.84], [0, -0.84, -0.52]), twist: [0.2, -0.2], bend: [0, 0.08] },
  O: { cock: h([0.26, 0.16, -0.14], [0.05, 0.95, 0.3], [0, 0.3, -0.95]), s1: h([0.24, 0.12, -0.4], [0, 0.85, -0.5], [0, -0.5, -0.85]), mid: h([0.2, -0.04, -0.62], [0, 0.45, -0.9], [0, -0.9, -0.45]), end: h([0.18, -0.14, -0.7], [0, 0.32, -0.95], [0, -0.95, -0.32]), twist: [-0.4, 0.35], bend: [-0.12, 0.2] },
  T: { cock: h([0.26, 0.0, -0.3], [0, 1, 0], [0, 0, -1]), s1: h([0.26, 0.1, -0.34], [0, 1, 0], [0, 0, -1]), mid: h([0.26, 0.0, -0.4], [0, 1, 0], [0, 0, -1]), end: h([0.26, -0.24, -0.42], [0, 1, 0], [0, 0, -1]), twist: [0, 0], bend: [-0.05, 0.18] },
  guard: h([0.24, -0.1, -0.42], [-0.3, 0.9, -0.2], [0, -0.2, -0.9]),
};
const BW: Set3 = { ...ST, idle: h([0.24, -0.34, -0.26], [0, 1, 0], [1, 0, 0]), run: h([0.34, -0.36, -0.1], [0, 1, 0], [1, 0, 0]), left: h([-0.2, -0.24, -0.46], [0.45, 0.88, -0.12], [0.88, -0.45, 0]) };
/** the bow raised to shoot; the string hand is computed from the draw */
const BOW_UP = h([-0.07, -0.06, -0.62], [0.17, 0.985, 0.02], [0.985, -0.17, 0]);
const CL: Set3 = { ...DG, idle: h([0.28, -0.2, -0.42], [0, 0, -1], [0, -1, 0]), left: h([-0.28, -0.24, -0.4], [0, 0, -1], [0, -1, 0]), run: h([0.3, -0.16, -0.44], [0, 0, -1], [0, -1, 0]) };
const GR: Set3 = { ...AX, two: -0.26, idle: h([0.22, -0.34, -0.36], [0.16, 0.86, -0.5], [-0.1, -0.5, -0.86]), run: h([0.28, -0.36, -0.3], [0.45, 0.85, -0.25], [-0.1, -0.3, -0.95]) };
const ML: Set3 = { ...AX, two: -0.5, idle: h([0.26, -0.22, -0.34], [0.5, 0.82, -0.2], [0.8, -0.5, 0]), run: h([0.3, -0.2, -0.28], [0.55, 0.82, 0.1], [0.8, -0.55, 0]) };
export const SETS: Record<Style, Set3> = { sword: SW, axe: AX, dagger: DG, staff: ST, bow: BW, blade: SW, great: GR, claw: CL, maul: ML };
export const STYLE_OF: Record<string, Style> = { warden: 'sword', reaver: 'axe', shade: 'dagger', hexer: 'staff', hunter: 'bow', skeleton: 'blade', archer: 'bow', ghoul: 'claw', cultist: 'staff', knight: 'great', wraith: 'claw', ringer: 'maul', mimic: 'claw', shield: 'sword', bloat: 'claw', banshee: 'claw', shepherd: 'staff', gargoyle: 'claw', butcher: 'sword', abbess: 'staff', king: 'great', censer: 'claw' };
/** arms longer or shoulders thicker than the rig alone would give */
const REACH: Partial<Record<MonsterKind, number>> = { ringer: 1.75, knight: 1.2, butcher: 1.4, abbess: 1.12, king: 1.3, bloat: 1.18, shield: 1.04, gargoyle: 1.16 };

export interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
/** how a fist sits on what it holds: the edge leads, the item frame is the fist frame, or claws reach along the length */
export type Grip = 0 | 1 | 2;
export interface Body { gR: Grip; gL: Grip; R: Pose; L: Pose; twist: number; bend: number; drop: number; spin: number; spinV: number; draw: number; rate: number; shield: boolean; lift: number }
const pose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() });
export const newBody = (): Body => ({ gR: 0, gL: 1, R: pose(), L: pose(), twist: 0, bend: 0, drop: 0, spin: 0, spinV: 0, draw: 0, rate: 14, shield: false, lift: 0 });
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M4 = new THREE.Matrix4();
export function put(o: Pose, a: Hand) { o.p.set(...a.p); Y.set(...a.d).normalize(); X.set(...a.e); X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y); o.q.setFromRotationMatrix(M4.makeBasis(X, Y, Z)); }
const qa = pose(), qb = pose();
function mix(o: Pose, a: Hand, b: Hand, t: number) { put(qa, a); put(qb, b); o.p.lerpVectors(qa.p, qb.p, t); o.q.slerpQuaternions(qa.q, qb.q, t); }
const eo = (t: number) => 1 - (1 - t) ** 3, ei = (t: number) => t * t, sm = (t: number) => t * t * (3 - 2 * t);

/** drives one hand along idle, cocked, strike and back; returns the strike progress for twist and lean */
function swing(o: Pose, S: Set3, a: Arc, w: number, act: number, end: number, t: number, flip = false): number {
  const g = flip ? mir : (q: Hand) => q; const idle = flip ? S.left : S.idle; const c = g(a.cock), s1 = g(a.s1), m = g(a.mid), e = g(a.end);
  if (t < w) { const k = clamp01(t / (w * 0.8)); mix(o, idle, c, sm(eo(k) * 0.6 + k * 0.4)); return -eo(k); }
  const p = clamp01((t - w + 0.02) / (act + 0.02)); if (p < 1) { if (p < 0.3) mix(o, c, s1, ei(p / 0.3) * 0.5 + (p / 0.3) * 0.5); else if (p < 0.62) mix(o, s1, m, (p - 0.3) / 0.32); else mix(o, m, e, eo((p - 0.62) / 0.38)); return -1 + 2 * sm(p); }
  const r = clamp01((t - w - act) / Math.max(0.05, end - w - act)); if (r < 0.28) { mix(o, e, e, 0); o.p.x += (e.p[0] - m.p[0]) * r * 0.18; return 1; } const k = sm((r - 0.28) / 0.72); mix(o, e, idle, k); return 1 - k;
}
const arcFor = (S: Set3, s: Swing | { dir: number }) => (s.dir > 0 ? S.A : s.dir < 0 ? S.B : S.O);
const lerpArr = (a: [number, number], k: number) => (k < 0 ? -k * a[0] : k * a[1]);

/** pose of an adventurer for a given action time */
export function classPose(o: Body, cls: ClassId, act: number, t: number, ex: number, move: number, clock: number) {
  const st = STYLE_OF[cls], S = SETS[st], c = CLASSES[cls]; const run = clamp01(move); o.twist = o.bend = o.drop = o.spin = o.spinV = o.draw = o.lift = 0; o.rate = 15; o.shield = cls === 'warden'; o.gR = st === 'bow' ? 1 : 0; o.gL = st === 'dagger' || st === 'axe' ? 0 : 1;
  mix(o.R, S.idle, S.run, run); put(o.L, S.left); const br = Math.sin(clock * 1.7) * 0.008; o.R.p.y += br; o.L.p.y += br * 0.8;
  if (S.two) fromTwo(o, S.two); if (st === 'bow') { put(o.L, S.left); o.L.p.y -= run * 0.08; }
  if (st === 'dagger' && run > 0.5) { o.L.p.set(-0.32, -0.36, -0.12); }
  const blow = (a: Arc, w: number, ac: number, end: number, flip = false, both = false) => { o.rate = 46; const k = swing(flip ? o.L : o.R, S, a, w, ac, end, t, flip); if (both) swing(o.L, S, a, w, ac, end, t, true); o.twist = lerpArr(a.twist, k) * (flip ? -1 : 1); o.bend = lerpArr(a.bend, k); if (S.two) fromTwo(o, S.two); if (cls === 'warden' && k !== 0) { o.L.p.x -= 0.08 * Math.abs(k); o.L.p.z += 0.16 * Math.abs(k); } };
  switch (act) {
    case A.LIGHT: {
      const i = Math.round(ex) % c.light.length, s = c.light[i], end = s.wind + s.act + s.rec;
      if (st === 'dagger') { if (i === 1) blow(S.A, s.wind, s.act, end, true); else if (i === 3) blow(S.T, s.wind, s.act, end, false, true); else blow(S.A, s.wind, s.act, end); }
      else if (st === 'sword' && i === 2) blow(S.T, s.wind, s.act, end); else blow(arcFor(S, s), s.wind, s.act, end);
      break;
    }
    case A.CHARGE: {
      const k = clamp01(ex / 100), sh = Math.sin(clock * 46) * 0.004 * k; o.rate = 16;
      if (st === 'bow') { bow(o, sm(k)); o.twist = -0.5; o.R.p.x += sh; }
      else if (st === 'staff') { mix(o.R, S.idle, S.O.cock, sm(clamp01(k * 1.6))); o.R.p.x += sh; put(o.L, h([-0.12, 0.0, -0.46], [0, 1, 0], [1, 0, 0])); o.twist = -0.25; }
      else { const a = st === 'axe' ? S.A : st === 'dagger' ? S.T : S.O; const q = sm(clamp01(k * 2.4)); mix(o.R, S.idle, a.cock, q); if (st === 'dagger') { const m = mir(a.cock); put(o.L, m); } o.R.p.x += sh; o.R.p.y += sh; o.twist = a.twist[0] * q * 1.15; o.bend = a.bend[0] * q; o.drop = 0.05 * q; if (S.two) fromTwo(o, S.two); }
      break;
    }
    case A.HEAVY: {
      const s = c.heavy, end = s.wind + s.act + s.rec;
      if (st === 'bow') { const k = clamp01(t / 0.05), b = clamp01((t - 0.12) / 0.16); bow(o, Math.max(0, 1 - k * 4)); o.R.p.z += 0.1 * k * (1 - b); o.twist = -0.5 * (1 - b); if (b > 0) { put(qa, S.left); o.L.p.lerp(qa.p, sm(b)); o.L.q.slerp(qa.q, sm(b)); put(qa, S.idle); o.R.p.lerp(qa.p, sm(b)); } o.rate = 34; }
      else if (st === 'staff') blow(S.O, 0.1, s.act + 0.08, end); else if (st === 'dagger') blow(S.T, s.wind, s.act, end, false, true); else if (st === 'axe') { blow(S.A, s.wind, s.act, end); } else blow(S.O, s.wind, s.act, end);
      // the whole body goes after the blade
      if (c.leap) { const k = Math.sin(clamp01(t / (s.wind + s.act)) * Math.PI); o.bend += 0.26 * k; o.drop += 0.12 * k; }
      break;
    }
    case A.BLOCK: { o.rate = 26; if (st === 'sword') { put(o.R, S.guard); put(o.L, S.leftGuard!); } else { put(o.R, S.guard); fromTwo(o, S.two); } o.drop = 0.07; o.bend = 0.1; o.twist = st === 'sword' ? 0.24 : 0; const k = clamp01(1 - t / 0.16); o.L.p.z -= 0.1 * k; o.R.p.z -= S.two ? 0.1 * k : 0; break; }
    case A.DASH: { const k = Math.sin(clamp01(t / 0.25) * Math.PI); o.bend = 0.36 * k; o.drop = 0.16 * k; o.R.p.y -= 0.06 * k; o.R.p.z += 0.12 * k; break; }
    case A.STUN: { o.rate = 18; o.bend = 0.32 + Math.sin(clock * 6) * 0.05; o.drop = 0.1; o.twist = Math.sin(clock * 3.4) * 0.12; o.R.p.y -= 0.12; o.R.p.z += 0.1; o.L.p.y -= 0.1; o.L.p.x -= 0.08; break; }
    case A.DRINK: { if (ex === 9) { const T = 0.55, q = t < T ? sm(clamp01(t / 0.4)) : 1; if (t < T) { put(qa, h([-0.42, 0.24, -0.02], [0, 1, 0], [1, 0, 0])); o.L.p.lerp(qa.p, q); } else { const f = eo(clamp01((t - T) / 0.12)), b = sm(clamp01((t - T - 0.1) / 0.1)); put(qb, h([-0.42, 0.24, -0.02], [0, 1, 0], [1, 0, 0])); put(qa, h([-0.05, -0.05, -0.72], [0, 1, 0], [1, 0, 0])); qb.p.lerp(qa.p, f); o.L.p.lerpVectors(qb.p, o.L.p, b); } o.rate = 40; o.twist = t < T ? 0.3 * q : -0.3; break; } const k = sm(clamp01(t / 0.2)) * (1 - sm(clamp01((t - 0.56) / 0.16))); put(qa, h([-0.05, 0.16, -0.2], [0.1, 0.2, 0.97], [1, 0, 0])); o.L.p.lerp(qa.p, k); o.L.q.slerp(qa.q, k); o.bend = -0.12 * k; break; }
    case A.CHANNEL: { put(o.L, h([-0.1, -0.36 + Math.sin(clock * 5) * 0.03, -0.56], [0, 1, 0], [1, 0, 0])); o.bend = 0.34; o.drop = 0.16; break; }
    case A.ALT:
      if (cls === 'shade') { const k = swing(o.L, S, { ...S.A, cock: S.O.cock, s1: S.O.s1 }, c.alt.wind, 0.08, c.alt.dur, t, true); o.rate = 46; o.twist = k * 0.5; o.bend = Math.max(0, k) * 0.12; }
      else if (cls === 'hexer') { const k = sm(clamp01(t / 0.12)) * (1 - sm(clamp01((t - 0.26) / 0.2))); put(qa, h([-0.06, -0.02, -0.72], [0.3, 0.95, 0], [0.95, -0.3, 0])); o.L.p.lerp(qa.p, k); o.twist = -0.45 * k; o.rate = 40; }
      else { const k = Math.sin(clamp01(t / c.alt.dur) * Math.PI); o.lift = k; o.bend = -0.22 * k; o.rate = 34; }
      break;
    case A.Q: case A.E: case A.R: { const ab = abilityOf(cls, act - A.Q, ex); if (cls === 'reaver' && ONE_HAND.has(ab.icon)) o.gL = 1; ability(o, ab, t, S); break; }
    case A.DEAD: o.R.p.set(0.4, -0.4, 0.1); o.L.p.set(-0.4, -0.4, 0.05); o.rate = 6; break;
  }
}
const TWO_Q = new THREE.Vector3();
/** left hand follows the haft of a two-handed weapon */
function fromTwo(o: Body, off: number) { TWO_Q.set(0, off, 0).applyQuaternion(o.R.q); o.L.p.copy(o.R.p).add(TWO_Q); o.L.q.copy(o.R.q); }
function bow(o: Body, k: number) { put(o.L, BOW_UP); o.draw = k; const z = 0.17 + 0.42 * k; TWO_Q.set(0, 0, z).applyQuaternion(o.L.q); o.R.p.copy(o.L.p).add(TWO_Q); o.R.q.copy(o.L.q); }
/** the ability in a slot; `alt` is the hero's choice, 0 or 1 */
export const abilityOf = (cls: ClassId, slot: number, alt: number): Ability => { const c = CLASSES[cls]; return alt ? c.alts[slot] : slot === 0 ? c.q : slot === 1 ? c.e : c.r; };
const ONE_HAND = new Set(['hook', 'rage', 'roar']);
function ability(o: Body, ab: Ability, t: number, S: Set3) {
  o.rate = 34; const up = sm(clamp01(t / Math.max(0.06, ab.wind * 0.85))), down = sm(clamp01((t - ab.wind) / 0.1)), back = sm(clamp01((t - ab.wind - 0.16) / Math.max(0.08, ab.dur - ab.wind - 0.16)));
  const two = (a: Hand, b: Hand, hand: Pose) => { const base = pose(); base.p.copy(hand.p); base.q.copy(hand.q); if (t < ab.wind) { put(qa, a); hand.p.lerp(qa.p, up); hand.q.slerp(qa.q, up); } else { mix(hand, a, b, down); hand.p.lerp(base.p, back); hand.q.slerp(base.q, back); } };
  const k = up * (1 - back);
  switch (ab.icon) {
    case 'bash': two(h([-0.22, -0.1, -0.24], [0, 1, 0], [0.98, 0, 0.1]), h([-0.02, -0.04, -0.76], [0, 1, 0], [1, 0, 0]), o.L); o.bend = 0.3 * k; o.twist = -0.45 * down * (1 - back); o.drop = 0.1 * k; break;
    case 'toll': two(h([-0.34, 0.12, -0.36], [0, 1, 0], [0.8, 0, -0.6]), h([-0.12, -0.02, -0.5], [0, 1, 0], [1, 0, 0]), o.L); two(h([0.42, 0.3, -0.1], [0.5, 0.86, 0.1], [-0.8, 0.5, 0]), h([0.12, 0, -0.56], [-0.5, 0.3, -0.8], [-0.8, -0.2, 0.5]), o.R); break;
    case 'smite': two(S.O.cock, S.O.end, o.R); o.bend = t < ab.wind ? -0.2 * up : 0.5 * (1 - back); o.drop = t > ab.wind ? 0.26 * (1 - back) : 0; break;
    case 'hook': two(h([-0.4, 0.05, 0], [0, 1, 0], [1, 0, 0]), h([-0.02, -0.02, -0.8], [0, 1, 0], [1, 0, 0]), o.L); o.twist = -0.4 * down * (1 - back) + 0.4 * up * (1 - down); break;
    case 'rage': put(qa, h([0.36, 0.12, -0.3], [0.6, 0.8, 0.1], [-0.8, 0.5, 0])); o.R.p.lerp(qa.p, k); o.R.q.slerp(qa.q, k); put(qa, h([-0.42, 0.02, -0.28], [0, 1, 0], [1, 0, 0])); o.L.p.lerp(qa.p, k); o.bend = -0.3 * k; break;
    // the body turns by itself: only the speed is given here, so stopping early never snaps it back
    case 'whirl': { const end = ab.wind + WHIRL.max, w = t < end ? up : 1 - sm(clamp01((t - end) / WHIRL.out)); put(qa, h([0.34, -0.12, -0.5], [0.62, 0.06, -0.78], [-0.78, 0, -0.62])); o.R.p.lerp(qa.p, w); o.R.q.slerp(qa.q, w); fromTwo(o, S.two); if (t < ab.wind) o.twist = -0.95 * up; else if (t < end) { o.spinV = 9 + 9 * clamp01((t - ab.wind) / 2.4); o.bend = 0.14; } else { o.spinV = 13 * (1 - clamp01((t - end) / (WHIRL.out * 0.7))); o.twist = 0.5 * w; } o.drop = 0.14 * w; o.rate = 40; break; }
    case 'fan': two(h([0.1, 0.05, -0.25], [-0.7, 0.5, -0.5], [0, -0.5, -0.8]), h([0.5, 0, -0.42], [0.8, 0.1, -0.6], [0.6, 0, 0.8]), o.R); two(h([-0.1, 0.05, -0.25], [0.7, 0.5, -0.5], [0, -0.5, -0.8]), h([-0.5, 0, -0.42], [-0.8, 0.1, -0.6], [-0.6, 0, 0.8]), o.L); break;
    case 'veil': case 'venom': { put(qa, h([-0.04, 0.06, -0.34], [0.8, 0.5, 0], [0, 0, -1])); o.R.p.lerp(qa.p, k); o.L.p.lerp(qa.p, k); o.bend = 0.2 * k; break; }
    case 'frost': case 'wall': case 'bolt': two(h([-0.3, 0.05, -0.1], [0, 1, 0], [1, 0, 0]), ab.icon !== 'wall' ? h([-0.04, 0, -0.78], [0.2, 1, 0], [1, -0.2, 0]) : h([0.2, 0.12, -0.6], [0, 1, 0], [0.8, 0, 0.6]), o.L); o.twist = (0.3 * up - 0.7 * down) * (1 - back); break;
    case 'meteor': case 'inferno': two(h([0.26, 0.36, -0.2], [0, 1, 0.1], [0, 0.1, -1]), h([0.24, -0.3, -0.42], [0, 1, -0.1], [0, -0.1, -1]), o.R); put(qa, h([-0.3, 0.4, -0.2], [0, 1, 0], [1, 0, 0])); o.L.p.lerp(qa.p, k * (1 - down * 0.6)); o.bend = -0.25 * up * (1 - down) + 0.25 * down * (1 - back); break;
    case 'trap': put(qa, h([-0.05, -0.62, -0.5], [0, 1, 0], [1, 0, 0])); o.R.p.lerp(qa.p, k); o.bend = 0.6 * k; o.drop = 0.34 * k; break;
    case 'rain': put(o.L, h([-0.1, 0.2, -0.5], [0, 0.55, 0.83], [1, 0, 0])); { const d = up * (1 - down); o.draw = d; TWO_Q.set(0, 0, 0.17 + 0.42 * d).applyQuaternion(o.L.q); o.R.p.copy(o.L.p).add(TWO_Q); o.bend = -0.25 * (1 - back); } break;
    case 'throw': two(h([-0.46, 0.08, 0.06], [0.1, 1, 0.2], [0.3, 0, -0.95]), h([-0.04, 0, -0.78], [0.2, 0.9, 0], [1, 0, 0]), o.L); o.twist = (0.5 * up - 1 * down) * (1 - back); break;
    case 'chains': two(h([-0.16, 0.06, -0.78], [0, 1, 0], [1, 0, 0]), h([-0.4, -0.16, -0.12], [0, 1, 0], [1, 0, 0]), o.L); two(h([0.2, 0.06, -0.72], [0.1, 0.5, -0.86], [0, -0.86, -0.5]), h([0.44, -0.14, -0.1], [0.3, 0.8, -0.5], [0, -0.5, -0.8]), o.R); o.bend = (0.25 * up - 0.5 * down) * (1 - back); o.drop = 0.12 * k; break;
    case 'hallow': two(h([0.14, 0.34, -0.34], [0, -1, 0.05], [1, 0, 0]), h([0.12, -0.4, -0.46], [0, -1, 0], [1, 0, 0]), o.R); o.bend = (t < ab.wind ? -0.16 * up : 0.42) * (1 - back); o.drop = t > ab.wind ? 0.34 * (1 - back) : 0; break;
    case 'pounce': { const slam = sm(clamp01((t - ab.dur + 0.3) / 0.09)), out = sm(clamp01((t - ab.dur + 0.14) / 0.14)); if (t < ab.wind) { mix(o.R, S.idle, S.O.cock, up); o.drop = 0.34 * up; o.bend = 0.3 * up; } else { mix(o.R, S.O.cock, S.O.end, slam); if (out > 0) { put(qa, S.idle); o.R.p.lerp(qa.p, out); o.R.q.slerp(qa.q, out); } o.bend = (-0.3 + 0.85 * slam) * (1 - out); o.drop = 0.3 * slam * (1 - out); } fromTwo(o, S.two); o.rate = 44; break; }
    case 'roar': put(qa, h([0.62, -0.02, -0.12], [0.75, 0.6, 0.1], [-0.6, 0.7, 0])); o.R.p.lerp(qa.p, k); o.R.q.slerp(qa.q, k); put(qa, h([-0.62, -0.06, -0.12], [0, 1, 0], [1, 0, 0])); o.L.p.lerp(qa.p, k); o.bend = -0.42 * up * (1 - down) + 0.3 * down * (1 - back); o.drop = 0.12 * k; break;
    case 'behead': two(h([0.3, 0.44, 0.16], [0.3, 0.3, 0.9], [0, 0.9, -0.3]), S.O.end, o.R); fromTwo(o, S.two); o.twist = (-0.5 * up + 0.7 * down) * (1 - back); o.bend = (t < ab.wind ? -0.3 * up : 0.6) * (1 - back); o.drop = 0.2 * k; o.rate = 48; break;
    case 'smoke': two(h([-0.22, 0.16, -0.3], [0, 1, 0], [1, 0, 0]), h([-0.1, -0.5, -0.42], [0, 1, 0], [1, 0, 0]), o.L); o.bend = 0.3 * down * (1 - back); break;
    case 'doom': two(h([0.36, 0.1, -0.06], [0.2, 0.9, 0.3], [0, 0.3, -0.9]), h([0.06, 0.05, -0.8], [0, 0.12, -1], [0, -1, -0.12]), o.R); o.twist = (-0.4 * up + 0.7 * down) * (1 - back); break;
    case 'grapple': { const f = t > ab.wind ? 1 : 0; two(h([-0.42, 0.05, 0.02], [0, 1, 0], [1, 0, 0]), h([-0.06, 0.12, -0.76], [0, 1, 0], [1, 0, 0]), o.L); if (f) { put(qa, h([-0.06, 0.16, -0.74], [0, 1, 0], [1, 0, 0])); o.L.p.copy(qa.p); o.bend = -0.12; } break; }
    case 'blast': bow(o, up * (1 - sm(clamp01((t - ab.wind) / 0.04)))); o.twist = -0.5 * (1 - back); break;
    case 'barrage': { const q = t < ab.wind ? up : t < ab.dur - 0.12 ? 0.25 + 0.6 * ((((t - ab.wind) / BARRAGE.gap) % 1 + 1) % 1) : 0; bow(o, q); o.twist = -0.5; o.rate = 60; break; }
  }
}

/** monsters use the same sets with their own timing */
/** eases one hand from where it is towards a pose */
const toward = (p: Pose, a: Hand, k: number) => { if (k <= 0) return; put(qa, a); p.p.lerp(qa.p, k); p.q.slerp(qa.q, k); };
const hump = (t: number, a: number, b: number, c: number, d: number) => sm(clamp01((t - a) / (b - a))) * (1 - sm(clamp01((t - c) / (d - c))));
const HIGH = h([0.34, 0.5, -0.24], [0.05, 1, -0.05], [0, -0.05, -1]), WIDE = h([0.62, 0.05, -0.1], [0.35, 0.94, 0], [0, 0, -1]), PLANT = h([0.22, -0.42, -0.42], [0, 1, -0.06], [0, -0.06, -1]);
const claw = (x: number, y: number, z: number, dx = 0, dy = 0, dz = -1): Hand => h([x, y, z], [dx, dy, dz], [0, -1, 0]);
export function mobPose(o: Body, kind: MonsterKind, act: number, t: number, move: number, clock: number, phase: number) {
  const st = STYLE_OF[kind], S = SETS[st], run = clamp01(move); o.twist = o.bend = o.drop = o.spin = o.spinV = o.draw = o.lift = 0; o.rate = 13; o.shield = false; o.gR = st === 'claw' ? 2 : st === 'bow' ? 1 : 0; o.gL = st === 'claw' ? 2 : S.two ? 0 : 1; mix(o.R, S.idle, S.run, run); put(o.L, S.left); const br = Math.sin(clock * 1.5) * 0.014; o.R.p.y += br; o.L.p.y += br;
  if (S.two) fromTwo(o, S.two); const big = REACH[kind] ?? 1;
  switch (kind) {
    case 'ghoul': o.bend = 0.52; o.drop = 0.16; o.R.p.y -= 0.12; o.L.p.y -= 0.12; o.R.p.z -= 0.05 + Math.sin(clock * 9) * 0.1 * run; o.L.p.z -= 0.05 - Math.sin(clock * 9) * 0.1 * run; break;
    case 'wraith': o.bend = 0.16; o.R.p.y += 0.12 + Math.sin(clock * 2) * 0.05; o.L.p.y += 0.1 + Math.cos(clock * 2.3) * 0.05; break;
    case 'skeleton': o.R.p.y -= 0.08; o.L.p.set(-0.32, -0.4, -0.2 + Math.sin(clock * 5) * 0.08 * run); o.bend = 0.1; break;
    case 'knight': o.bend = 0.08; break;
    case 'ringer': o.bend = 0.16; break;
    case 'king': o.bend = 0.1; break;
    case 'shield': o.bend = 0.16; o.drop = 0.1; o.shield = true; put(o.L, S.leftGuard!); o.L.p.y += br; o.R.p.set(0.36, -0.2, -0.16 + br); toward(o.R, h([0.36, -0.12, -0.12], [-0.08, 0.22, -0.97], [0, -0.97, -0.22]), 1); break;
    case 'bloat': o.bend = -0.1; put(o.R, claw(0.46, -0.32, -0.3 + Math.sin(clock * 4) * 0.08 * run, 0.12, -0.35)); put(o.L, claw(-0.46, -0.3, -0.3 - Math.sin(clock * 4) * 0.08 * run, -0.12, -0.35)); o.twist = Math.sin(clock * 4) * 0.12 * run; break;
    case 'banshee': o.bend = 0.1; put(o.R, claw(0.3, -0.34 + Math.sin(clock * 1.9) * 0.05, -0.2 - 0.18 * run, 0.1, -0.7, -0.7)); put(o.L, claw(-0.3, -0.32 + Math.cos(clock * 2.1) * 0.05, -0.22 - 0.18 * run, -0.1, -0.7, -0.7)); break;
    case 'shepherd': o.bend = 0.1; o.L.p.set(-0.24, -0.4, -0.24); break;
    case 'gargoyle': o.bend = 0.36; o.drop = 0.16; put(o.R, claw(0.36, -0.36, -0.3 - Math.sin(clock * 7) * 0.12 * run, 0, -0.5, -0.85)); put(o.L, claw(-0.36, -0.36, -0.3 + Math.sin(clock * 7) * 0.12 * run, 0, -0.5, -0.85)); break;
    case 'butcher': o.bend = 0.12; o.twist = Math.sin(clock * 5) * 0.08 * run; put(o.R, h([0.42, -0.42, -0.14 - 0.06 * run], [0.1, 0.12, -1], [0, -1, -0.12])); put(o.L, h([-0.42, -0.42, -0.16], [0, 1, 0], [1, 0, 0])); break;
    case 'abbess': o.bend = 0.02; o.L.p.set(-0.2, -0.24, -0.42); toward(o.L, h([-0.2, -0.2 + br, -0.44], [0.2, 0.85, -0.45], [0.9, -0.1, 0.4]), 1); break;
  }
  const i = act === M.ATK1 ? 0 : act === M.ATK2 ? 1 : act === M.ATK3 ? 2 : act === M.ATK4 ? 3 : act === M.ATK5 ? 4 : -1, base = o.bend;
  if (i >= 0 && MATK[kind][i]) {
    const a = MATK[kind][i], w = a.wind, end = a.dur; o.rate = 34; const go = (arc: Arc, flip = false, both = false, ac = a.act) => { const k = swing(flip ? o.L : o.R, S, arc, w, ac, end, t, flip); if (both) swing(o.L, S, arc, w, ac, end, t, true); if (S.two) fromTwo(o, S.two); o.twist = lerpArr(arc.twist, k) * (flip ? -1 : 1); o.bend = base + lerpArr(arc.bend, k); o.drop += Math.max(0, k) * 0.06; };
    /** 0..1 while winding up, 1 at the blow, back to 0 in the recovery */
    const up = sm(clamp01(t / (w * 0.85))), hit = sm(clamp01((t - w + 0.03) / Math.max(0.09, a.act * 0.8))), rec = sm(clamp01((t - w - a.act - 0.1) / Math.max(0.2, end - w - a.act - 0.1)));
    if (st === 'bow') { if (i === 0) { const k = clamp01(t / (w * 0.85)), b = clamp01((t - w - 0.1) / 0.3); if (t < w) bow(o, sm(k)); else { bow(o, 0); o.R.p.z += 0.08; if (b > 0) { put(qa, S.left); o.L.p.lerp(qa.p, sm(b)); o.L.q.slerp(qa.q, sm(b)); } } o.twist = -0.5 * (1 - b); } else go(S.A); }
    else if (kind === 'cultist') { if (i === 0) go(S.A, false, false, 0.12); else { const k = sm(clamp01(t / w)) * (1 - sm(clamp01((t - w - 0.2) / 0.6))); put(qa, S.O.cock); o.R.p.lerp(qa.p, k); o.R.q.slerp(qa.q, k); put(qa, h([-0.32, 0.34, -0.2], [0, 1, 0], [1, 0, 0])); o.L.p.lerp(qa.p, k); o.bend = -0.2 * k; } }
    else if (kind === 'ghoul') { if (i === 0) go(S.A, false); else { const k = t < w ? sm(clamp01(t / w)) : 1 - clamp01((t - w - a.act) / 0.4); o.bend = base + (t < w ? 0.25 * k : -0.15 * k); o.drop = t < w ? 0.16 + 0.22 * k : 0; o.R.p.set(0.24, 0.2 * k, -0.4 - 0.4 * k); o.L.p.set(-0.24, 0.2 * k, -0.4 - 0.4 * k); } }
    else if (kind === 'wraith') go(S.A, false, true);
    else if (kind === 'shield') {
      if (i === 0) { const c = up * (1 - hit), x = hit * (1 - rec); toward(o.L, h([-0.16, -0.1, -0.24], [0.1, 1, 0.2], [1, -0.1, 0.1]), c); toward(o.L, h([-0.02, -0.02, -0.74], [0, 0.98, -0.2], [1, 0, 0]), x); o.twist = 0.5 * c - 0.42 * x; o.bend = base + 0.12 * c + 0.18 * x; o.drop += 0.14 * c; }
      else { go(S.T); toward(o.L, h([-0.36, -0.12, -0.34], [-0.1, 1, 0.05], [0.94, 0.1, 0.32]), hump(t, 0, w * 0.8, end - 0.35, end)); o.bend = base + 0.12 * hit * (1 - rec); }
    }
    else if (kind === 'bloat') {
      if (i === 0) { go(S.A, false, true); const c = up * (1 - hit), x = hit * (1 - rec); toward(o.R, claw(0.62, 0.3, 0.02, 0.2, 0.7, 0), c); toward(o.L, claw(-0.62, 0.3, 0.02, -0.2, 0.7, 0), c); toward(o.R, claw(0.14, -0.2, -0.68, -0.4, -0.3), x); toward(o.L, claw(-0.14, -0.2, -0.68, 0.4, -0.3), x); o.twist = 0; o.bend = base - 0.28 * c + 0.42 * x; }
      else { const c = up * (1 - hit), x = hit * (1 - rec), sh = Math.sin(clock * 34) * 0.02 * c; o.bend = base - 0.42 * c + 0.72 * x + sh; o.drop = 0.12 * c; toward(o.R, claw(0.34, -0.3, -0.42, -0.9, 0, -0.4), Math.max(c, x)); toward(o.L, claw(-0.34, -0.3, -0.42, 0.9, 0, -0.4), Math.max(c, x)); }
    }
    else if (kind === 'banshee') {
      if (i === 0) go(S.A, false, true);
      else { const c = up * (1 - hit), x = hit * (1 - rec), sh = Math.sin(clock * 40) * 0.018 * (c * 0.5 + x); toward(o.R, claw(0.24, 0.12, -0.12, -0.5, 0.86, 0), c); toward(o.L, claw(-0.24, 0.12, -0.12, 0.5, 0.86, 0), c); toward(o.R, claw(0.66, -0.12 + sh, 0.2, 0.8, 0.3, 0.4), x); toward(o.L, claw(-0.66, -0.12 - sh, 0.2, -0.8, 0.3, 0.4), x); o.bend = base - 0.5 * c + 0.36 * x; o.twist = sh; }
    }
    else if (kind === 'shepherd') {
      if (i === 0) { go(S.A, false, false, 0.12); }
      else if (i === 1) { const k = up * (1 - rec), sh = Math.sin(clock * 22) * 0.012 * k; toward(o.R, HIGH, k); toward(o.L, h([-0.44, 0.22 + sh, -0.32], [-0.2, 0.9, -0.3], [0.95, 0.2, 0]), k); o.bend = base - 0.3 * k + 0.4 * hit * (1 - rec); }
      else { const c = up * (1 - hit), x = hit * (1 - rec); toward(o.L, claw(-0.2, -0.5, -0.5, 0, -1, -0.2), c); toward(o.L, h([-0.24, 0.3, -0.52], [0, 1, 0], [1, 0, 0]), x); o.bend = base + 0.3 * c - 0.18 * x; o.drop = 0.14 * c; }
    }
    else if (kind === 'gargoyle') {
      if (i === 0) go(S.A); else if (i === 2) go(S.A, true);
      else { const c = up * (1 - sm(clamp01((t - w) / 0.12))), fly = hump(t, w, w + 0.16, w + a.act - 0.16, w + a.act), x = sm(clamp01((t - w - a.act + 0.12) / 0.12)) * (1 - sm(clamp01((t - w - a.act - 0.35) / 0.6))); toward(o.R, claw(0.34, -0.5, -0.36, 0, -1, -0.2), c); toward(o.L, claw(-0.34, -0.5, -0.36, 0, -1, -0.2), c); toward(o.R, claw(0.6, 0.42, -0.2, 0.3, 0.6, -0.5), fly); toward(o.L, claw(-0.6, 0.42, -0.2, -0.3, 0.6, -0.5), fly); toward(o.R, claw(0.26, -0.62, -0.5, 0, -1, -0.1), x); toward(o.L, claw(-0.26, -0.62, -0.5, 0, -1, -0.1), x); o.bend = base + 0.3 * c - 0.3 * fly + 0.4 * x; o.drop = 0.16 + 0.34 * c - 0.16 * fly + 0.34 * x; }
    }
    else if (kind === 'butcher') {
      if (i === 0) go(S.A); else if (i === 1) { go(S.O); toward(o.L, h([-0.1, 0.32, -0.1], [0, 1, 0], [1, 0, 0]), up * (1 - hit)); }
      else if (i === 2) { const c = up * (1 - hit), x = hit * (1 - rec), wh = clock * 13; toward(o.L, h([-0.5 + Math.cos(wh) * 0.06, 0.26 + Math.sin(wh) * 0.06, 0.1], [0.1, 0.9, 0.4], [1, 0, 0]), c); toward(o.L, h([-0.1, -0.02, -0.8], [0, 0.1, -1], [1, 0, 0]), x); o.twist = 0.62 * c - 0.62 * x; o.bend = base - 0.08 * c + 0.2 * x; }
      else { const c = up * (1 - rec), sc = t < w ? Math.sin(t * 16) * 0.05 : 0; toward(o.R, h([0.46, -0.3, 0.12], [0.4, 0.3, 0.86], [0, -0.9, 0.3]), c); toward(o.L, h([-0.18, -0.12, -0.42], [0.8, 0.5, -0.2], [0, 0, -1]), c); o.bend = base + 0.46 * c; o.twist = -0.5 * c + sc; o.drop = 0.16 * c; }
    }
    else if (kind === 'abbess') {
      if (i === 0) { go(S.A, false, false, 0.12); toward(o.L, h([-0.5, 0.1, -0.3], [-0.3, 0.9, -0.2], [0.9, 0.2, 0]), up * (1 - rec)); }
      else if (i === 1) { const k = up; toward(o.R, HIGH, k); toward(o.L, h([-0.62, 0.3, -0.1], [-0.5, 0.86, 0], [0.86, 0.5, 0]), k); o.bend = -0.16 * k; }
      else if (i === 2) { const c = up * (1 - hit), x = hit * (1 - rec); toward(o.L, h([-0.3, -0.45, -0.5], [0, -0.8, -0.6], [1, 0, 0]), c); toward(o.L, h([-0.34, 0.46, -0.46], [0, 1, -0.1], [1, 0, 0]), x); o.bend = base + 0.22 * c - 0.16 * x; o.twist = 0.24 * c; }
      else { const c = up * (1 - hit), x = hit * (1 - rec); toward(o.R, h([0.1, -0.1, -0.4], [0, 1, 0], [0, 0, -1]), c); toward(o.L, h([-0.1, -0.12, -0.38], [0.5, 0.8, 0], [0.8, -0.5, 0]), c); toward(o.R, WIDE, x); toward(o.L, h([-0.66, 0.14, -0.06], [-0.7, 0.7, 0], [0.7, 0.7, 0]), x); o.bend = 0.34 * c - 0.24 * x; o.drop = 0.12 * c; }
    }
    else if (kind === 'ringer') {
      if (i === 0) go(S.O); else if (i === 1) go(S.A);
      else if (i === 4) { const c = sm(clamp01(t / 0.9)), sh = Math.sin(clock * 38) * 0.012 * c * clamp01(t / w), d = sm(clamp01((t - w + 0.05) / 0.1)), b = sm(clamp01((t - w - 0.35) / 0.6)); toward(o.R, h([0.22 + sh, 0.52, 0.02], [0, 0.9, 0.42], [1, 0, 0]), c * (1 - d)); toward(o.R, h([0.18, -0.42, -0.5], [0, -0.1, -1], [1, 0, 0]), d * (1 - b)); fromTwo(o, S.two); o.bend = base - 0.34 * c * (1 - d) + 0.42 * d * (1 - b); }
      else if (i === 2) { const k = sm(clamp01(t / (w * 0.8))), d = sm(clamp01((t - w + 0.05) / 0.12)), b = sm(clamp01((t - w - 0.5) / 0.6)); mix(o.R, S.idle, h([0.3, 0.1, -0.3], [0.1, 1, 0], [1, 0, 0]), k); if (d > 0) { mix(o.R, h([0.3, 0.1, -0.3], [0.1, 1, 0], [1, 0, 0]), h([0.24, -0.5, -0.34], [0, 1, -0.1], [1, 0, 0]), d); } if (b > 0) { put(qa, S.idle); o.R.p.lerp(qa.p, b); o.R.q.slerp(qa.q, b); } fromTwo(o, S.two); o.bend = base + 0.2 * d * (1 - b) - 0.14 * k * (1 - d); }
      else { if (t < w) { const k = sm(clamp01(t / w)); mix(o.R, S.idle, S.O.cock, k); o.drop = 0.4 * k; o.bend = base + 0.25 * k; } else { const q = clamp01((t - w) / a.act), e = clamp01((t - w - a.act) / 0.8); mix(o.R, S.O.cock, S.O.end, q < 0.82 ? 0 : sm((q - 0.82) / 0.18)); o.bend = base + (q < 0.82 ? -0.2 : 0.5 * (1 - e)); o.drop = q < 1 ? 0 : 0.4 * (1 - e); } fromTwo(o, S.two); }
    }
    else if (kind === 'king') {
      if (i === 0) go(S.A); else if (i === 1) go(S.B); else if (i === 2) go(S.O);
      else if (i === 3) { const c = up * (1 - hit), x = hit * (1 - rec); toward(o.R, h([0.4, -0.36, 0.12], [0.3, -0.5, 0.8], [0, -0.8, -0.5]), c); toward(o.R, h([0.16, 0.24, -0.56], [-0.2, 0.86, -0.46], [-0.6, 0, -0.8]), x); fromTwo(o, S.two); o.twist = -0.6 * c + 0.4 * x; o.bend = base + 0.26 * c - 0.2 * x; o.drop = 0.16 * c; }
      else { const c = up * (1 - rec); toward(o.R, h([0.06, hit > 0 ? -0.16 : 0.2, -0.46], [0, -1, -0.04], [1, 0, 0]), c); fromTwo(o, S.two); o.bend = base + 0.2 * c * hit; o.drop = 0.16 * hit * (1 - rec); }
    }
    else if (kind === 'knight') go(i === 0 ? S.A : i === 1 ? S.O : S.B); else go(i === 1 ? S.O : S.A);
  }
  else if (act === M.STAGGER) { const k = 1 - clamp01((t - 0.2) / 0.6) * 0.4; o.bend = -0.34 * k * clamp01(t / 0.08); o.twist = 0.4 * k; o.drop = 0.12 * k; o.R.p.y -= 0.1; o.R.p.x += 0.14 * k; o.L.p.x -= 0.16 * k; o.L.p.y += 0.06 * k; o.rate = 24; }
  else if (act === M.ALERT) { const k = Math.sin(clamp01(t / 0.5) * Math.PI); o.bend = base - 0.24 * k; o.R.p.y += 0.14 * k; o.L.p.y += 0.14 * k; }
  else if (act === M.SPAWN) { const k = 1 - clamp01(t / 0.9); o.drop = 0.7 * k; o.bend = base + 0.7 * k; }
  else if (act === M.RITE) {
    if (kind === 'gargoyle') { o.bend = 0.62; o.drop = 0.42; o.rate = 40; put(o.R, claw(0.2, -0.66, -0.36, 0, -1, -0.12)); put(o.L, claw(-0.2, -0.66, -0.36, 0, -1, -0.12)); }
    else if (kind === 'abbess') { const k = sm(clamp01(t / 0.4)), s = Math.sin(clock * 2.6) * 0.03; toward(o.R, h([0.6, 0.26 + s, -0.14], [0.12, 1, 0], [0, 0, -1]), k); toward(o.L, h([-0.68, 0.24 - s, -0.12], [-0.7, 0.7, 0], [0.7, 0.7, 0]), k); o.bend = -0.2 * k; }
    else { const k = hump(t, 0, 0.35, 1.05, 1.5), sh = Math.sin(clock * 36) * 0.02 * k; toward(o.R, h([0.44, 0.2 + sh, -0.1], [0.5, 0.8, 0.2], [0.8, -0.5, 0]), k); if (S.two) fromTwo(o, S.two); o.bend = base - 0.42 * k; o.twist = sh; }
  }
  if (big !== 1) { o.R.p.multiplyScalar(big); o.L.p.multiplyScalar(big); } void phase;
}
/** first-person offsets: the same motion, brought in front of the eyes */
export const toView = (v: THREE.Vector3, w: Style, o: THREE.Vector3) => o.set(v.x * 0.86, v.y * 0.72 - 0.085, v.z * 0.86 - 0.2 - (w === 'bow' ? 0.02 : 0));
