/** Shared humanoid skeleton. Characters face -z, their right hand is on +x. */
export type P3 = [number, number, number];
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'capeA', 'capeB', 'capeC', 'skirtF', 'skirtB', 'jaw'] as const;
export type BoneName = (typeof BONES)[number];
export const B = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<BoneName, number>;
export const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15, 2, 17, 18, 0, 0, 4];

export interface RigOpts { s?: number; shoulder?: number; arm?: number; leg?: number; torso?: number; hipW?: number; armDrop?: number }
export type Rig = P3[];

export function makeRig(o: RigOpts = {}): Rig {
  const s = o.s ?? 1, leg = (o.leg ?? 1) * s, ar = (o.arm ?? 1) * s, tr = (o.torso ?? 1) * s, sh = (o.shoulder ?? 0.2) * s, hw = (o.hipW ?? 0.1) * s;
  const a = o.armDrop ?? 0.92, dx = Math.cos(a), dy = -Math.sin(a);
  const hip = 0.96 * leg, J: P3[] = [];
  const set = (b: BoneName, x: number, y: number, z: number) => { J[B[b]] = [x, y, z]; };
  set('hips', 0, hip, 0); set('spine', 0, hip + 0.14 * tr, 0); set('chest', 0, hip + 0.32 * tr, 0); set('neck', 0, hip + 0.55 * tr, 0); set('head', 0, hip + 0.64 * tr, -0.01 * s);
  set('jaw', 0, hip + 0.68 * tr, -0.02 * s);
  for (const [n, q] of [['L', -1], ['R', 1]] as const) {
    const sy = hip + 0.49 * tr, U = 0.285 * ar, F = 0.265 * ar;
    set(('arm' + n) as BoneName, q * sh, sy, 0);
    set(('fore' + n) as BoneName, q * (sh + dx * U), sy + dy * U, 0.0);
    set(('hand' + n) as BoneName, q * (sh + dx * (U + F)), sy + dy * (U + F), -0.02 * s);
    set(('thigh' + n) as BoneName, q * hw, hip - 0.03 * leg, 0);
    set(('shin' + n) as BoneName, q * hw * 1.12, hip * 0.53, -0.012 * leg);
    set(('foot' + n) as BoneName, q * hw * 1.2, 0.085 * leg, 0.012 * leg);
  }
  set('capeA', 0, hip + 0.47 * tr, 0.13 * s); set('capeB', 0, hip + 0.1 * tr, 0.17 * s); set('capeC', 0, hip - 0.32 * leg, 0.2 * s);
  set('skirtF', 0, hip, -0.12 * s); set('skirtB', 0, hip, 0.12 * s);
  return J;
}

/** body proportions per character model, used by the baker and the animator alike */
export const RIGS: Record<string, Rig> = {
  warden: makeRig({ s: 1.03, shoulder: 0.215 }),
  reaver: makeRig({ s: 1.07, shoulder: 0.235, arm: 1.03 }),
  shade: makeRig({ s: 0.95, shoulder: 0.178, hipW: 0.088 }),
  hexer: makeRig({ s: 0.97, shoulder: 0.172, hipW: 0.088 }),
  hunter: makeRig({ s: 1.0, shoulder: 0.19 }),
  skeleton: makeRig({ s: 1.0, shoulder: 0.185 }),
  ghoul: makeRig({ s: 0.98, shoulder: 0.19, arm: 1.22, leg: 0.92 }),
  cultist: makeRig({ s: 1.02, shoulder: 0.18 }),
  knight: makeRig({ s: 1.24, shoulder: 0.235, arm: 1.04 }),
  wraith: makeRig({ s: 1.15, shoulder: 0.19, arm: 1.25 }),
  shield: makeRig({ s: 1.06, shoulder: 0.2 }),
  bloat: makeRig({ s: 1.08, shoulder: 0.25, arm: 0.98, leg: 0.86, torso: 1.05, hipW: 0.14 }),
  banshee: makeRig({ s: 1.08, shoulder: 0.158, arm: 1.16, hipW: 0.085 }),
  shepherd: makeRig({ s: 1.08, shoulder: 0.185, arm: 1.05 }),
  gargoyle: makeRig({ s: 1.05, shoulder: 0.24, arm: 1.16, leg: 0.8, torso: 0.96, hipW: 0.12 }),
  butcher: makeRig({ s: 1.42, shoulder: 0.27, arm: 1.1, leg: 0.88, torso: 1.08, hipW: 0.13 }),
  abbess: makeRig({ s: 1.62, shoulder: 0.165, arm: 1.12, torso: 1.05, hipW: 0.09 }),
  king: makeRig({ s: 1.75, shoulder: 0.235, arm: 1.05, torso: 1.05, leg: 0.95, hipW: 0.105 }),
  ringer: makeRig({ s: 1.85, shoulder: 0.29, arm: 1.2, leg: 0.88, torso: 1.12, hipW: 0.125 }),
};
