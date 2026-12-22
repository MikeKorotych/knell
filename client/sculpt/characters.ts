import { B, RIGS, Rig, P3 } from '../anim/rig';
import { M, Mat, Model, Part } from './mesh';
import { S, P2, blade, box, cap, cyl, ell, ext, lathe, noise3, skirt, smax, sph, tor, tube, turned } from './sdf';

export const L3 = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: P3): P3 => { const m = Math.hypot(...a) || 1; return [a[0] / m, a[1] / m, a[2] / m]; };
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** put a shape modelled around the y axis so that +y runs along `up` and -z faces `front` as closely as possible */
export const place = (s: S, o: P3, up: P3, front: P3 = [0, 0, -1]) => {
  const y = norm(up); let z = norm([-front[0], -front[1], -front[2]]); const x = norm(cross(y, z)); z = cross(x, y);
  const f = s.f, b = s.b; const n: [number, number, number, number, number, number] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < 8; i++) { const p = [b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]; for (let k = 0; k < 3; k++) { const v = o[k] + x[k] * p[0] + y[k] * p[1] + z[k] * p[2]; n[k] = Math.min(n[k], v); n[k + 3] = Math.max(n[k + 3], v); } }
  return new S((a, c, d) => { a -= o[0]; c -= o[1]; d -= o[2]; return f(a * x[0] + c * x[1] + d * x[2], a * y[0] + c * y[1] + d * y[2], a * z[0] + c * z[1] + d * z[2]); }, n);
};

/** right fist around the y axis; wrist at the origin, knuckles towards -z */
export function fist(s = 1, claw = 0): S {
  let q = box(0.02, 0.043, 0.036, 0.016).at(0.022, 0, -0.05).add(cap([0.004, 0, 0], [0.012, 0, -0.035], 0.028, 0.03), 0.02);
  for (let i = 0; i < 4; i++) {
    const y = 0.032 - i * 0.0215, l = i === 3 ? 0.85 : 1;
    q = q.add(tube([[0.026, y, -0.08], [0.008, y, -0.1 * l], [-0.02, y, -0.094 * l], [-0.03, y, -0.07], [-0.018, y, -0.056]], () => 0.0112), 0.005);
  }
  q = q.add(tube([[0.012, 0.03, -0.025], [-0.018, 0.042, -0.045], [-0.03, 0.03, -0.078]], (t) => 0.0135 - t * 0.003), 0.008);
  if (claw) for (let i = 0; i < 4; i++) q = q.add(cap([-0.02, 0.032 - i * 0.0215, -0.092], [-0.05, 0.03 - i * 0.024, -0.14 - claw], 0.008, 0.002), 0.004);
  return q.sc(s);
}
export function openHand(s = 1, claw = 0.05): S {
  let q = box(0.018, 0.042, 0.042, 0.016).at(0.004, 0, -0.055).add(cap([0, 0, 0], [0, 0, -0.03], 0.024, 0.026), 0.02);
  for (let i = 0; i < 4; i++) { const y = 0.036 - i * 0.024; q = q.add(tube([[0.004, y, -0.09], [-0.004, y * 1.25, -0.135], [-0.022, y * 1.35, -0.17], [-0.05, y * 1.35, -0.185 - claw]], (t) => 0.0115 * (1 - t * (claw ? 0.85 : 0.2))), 0.005); }
  q = q.add(tube([[0.0, 0.036, -0.03], [-0.02, 0.066, -0.06], [-0.045, 0.07, -0.09 - claw * 0.4]], (t) => 0.0135 * (1 - t * (claw ? 0.8 : 0.2))), 0.008);
  return q.sc(s);
}
/** skull centred between the ears, facing -z; about 0.22 tall at s = 1 */
export function skull(s = 1): S {
  let q = ell(0.074, 0.076, 0.09).at(0, 0.045, 0.012).add(box(0.05, 0.05, 0.045, 0.03).at(0, -0.012, -0.045), 0.04);
  q = q.add(cap([-0.055, 0.022, -0.062], [0.055, 0.022, -0.062], 0.014), 0.02).add(cap([-0.062, -0.012, -0.03], [-0.03, -0.022, -0.075], 0.012), 0.012).add(cap([0.062, -0.012, -0.03], [0.03, -0.022, -0.075], 0.012), 0.012);
  q = q.sub(ell(0.021, 0.019, 0.04).at(-0.031, 0.002, -0.088), 0.008).sub(ell(0.021, 0.019, 0.04).at(0.031, 0.002, -0.088), 0.008).sub(ell(0.009, 0.017, 0.03).at(0, -0.022, -0.1), 0.005);
  q = q.sub(ell(0.03, 0.03, 0.03).at(-0.074, -0.03, -0.045), 0.012).sub(ell(0.03, 0.03, 0.03).at(0.074, -0.03, -0.045), 0.012);
  q = q.add(box(0.032, 0.016, 0.02, 0.012).at(0, -0.05, -0.07), 0.01);
  for (let i = -3; i <= 3; i++) q = q.add(box(0.0042, 0.012, 0.005, 0.003).at(i * 0.0098, -0.066, -0.086 + Math.abs(i) * 0.0028), 0.002);
  return q.sc(s);
}
export function mandible(s = 1): S {
  let q = tube([[-0.055, -0.015, -0.005], [-0.052, -0.062, -0.015], [-0.026, -0.088, -0.072], [0, -0.092, -0.084], [0.026, -0.088, -0.072], [0.052, -0.062, -0.015], [0.055, -0.015, -0.005]], () => 0.0115);
  for (let i = -3; i <= 3; i++) q = q.add(box(0.004, 0.01, 0.0048, 0.003).at(i * 0.0098, -0.078, -0.083 + Math.abs(i) * 0.0035), 0.002);
  return q.sc(s);
}

export interface Side { n: 'L' | 'R'; q: 1 | -1; arm: number; fore: number; hand: number; thigh: number; shin: number; foot: number }
export const SIDES: Side[] = [
  { n: 'L', q: -1, arm: B.armL, fore: B.foreL, hand: B.handL, thigh: B.thighL, shin: B.shinL, foot: B.footL },
  { n: 'R', q: 1, arm: B.armR, fore: B.foreR, hand: B.handR, thigh: B.thighR, shin: B.shinR, foot: B.footR },
];
export const dirOf = (J: Rig, a: number, b: number) => norm(sub(J[b], J[a]));
/** hand shapes are modelled for the right side; mirror in x for the left one */
export const putHand = (p: Part, J: Rig, d: Side, h: S) => { const s = d.q > 0 ? h : h.mx(); p.add(new S(place(s, J[d.hand], [0, 0, -1], dirOf(J, d.fore, d.hand)).f, place(s, J[d.hand], [0, 0, -1], dirOf(J, d.fore, d.hand)).b), d.hand); };

/** cloth panel hanging in the xy plane */
export const sheet = (y0: number, y1: number, w0: number, w1: number, z: (x: number, y: number) => number, t: number, rag = 0.03, seed = 0): S => {
  const w = Math.max(w0, w1) + 0.03;
  let zmin = 1e9, zmax = -1e9;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const v = z(-w + (2 * w * i) / 8, y0 + ((y1 - y0) * j) / 8); zmin = Math.min(zmin, v); zmax = Math.max(zmax, v); }
  return new S((x, y, zz) => {
    const k = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))), ww = w0 + (w1 - w0) * k;
    const e = y0 + rag * (noise3(x * 26 + seed, seed, 0) + noise3(x * 70 + seed, 3, seed) * 0.6 + 1);
    return smax(Math.abs(zz - z(x, y)) - t, Math.max(Math.abs(x) - ww + rag * 0.4 * noise3(y * 20, seed, x > 0 ? 1 : 5), y - y1, e - y), 0.008) * 0.72;
  }, [-w, y0, zmin - t - 0.01, w, y1, zmax + t + 0.01]);
};
/** three stacked strips so the runtime can swing the cape in segments */
export function cape(m: Model, J: Rig, mat: Mat, o: { w0: number; w1: number; y0: number; z?: number; folds?: number; rag?: number; seed?: number }) {
  const y1 = J[B.capeA][1] + 0.03, ya = J[B.capeB][1], yb = J[B.capeC][1], z0 = (o.z ?? 0.135);
  const f = (x: number, y: number) => { const k = (y1 - y) / (y1 - o.y0); return z0 + k * 0.09 + Math.sin(x * (o.folds ?? 34) + Math.sin(y * 4) * 0.6) * 0.017 * (0.25 + k) - x * x * (0.9 - k * 0.6); };
  const p = m.part(mat, { h: 0.012, k: 0.0, err: 0.004 });
  const whole = sheet(o.y0, y1, o.w0, o.w1, f, 0.007, o.rag ?? 0.05, o.seed ?? 1);
  const band = (a: number, b: number) => new S((x, y, z) => { const d = whole.f(x, y, z); const c = Math.max(a - y, y - b); return Math.max(d, c); }, [whole.b[0], Math.max(a, whole.b[1]), whole.b[2], whole.b[3], Math.min(b, whole.b[4]), whole.b[5]]);
  p.add(band(ya, 9), B.capeA, 0.0).add(band(yb, ya + 0.001), B.capeB, 0.0).add(band(-1, yb + 0.001), B.capeC, 0.0);
}
export const legs = (p: Part, J: Rig, r: number[]) => { for (const d of SIDES) p.add(cap(J[d.thigh], J[d.shin], r[0], r[1]), d.thigh).add(cap(J[d.shin], J[d.foot], r[2], r[3]), d.shin); };
export const arms = (p: Part, J: Rig, r: number[]) => { for (const d of SIDES) p.add(cap(J[d.arm], J[d.fore], r[0], r[1]), d.arm).add(cap(J[d.fore], J[d.hand], r[2], r[3]), d.fore); };
/** ties the arms to the ribs: trapezius, chest and shoulder-blade muscle under the cloth, and a deltoid that follows the arm */
export const girdle = (p: Part, J: Rig, r: number) => { const c = J[B.chest]; for (const d of SIDES) { const [x, y, z] = J[d.arm], sx = Math.sign(x); p.add(cap([sx * 0.04, y + 0.045, 0.02], [x * 0.93, y + 0.004, z + 0.005], r * 0.86, r * 0.92), B.chest, 0.05).add(cap([sx * 0.07, c[1] + 0.03, -0.045], [x * 0.9, y - 0.022, z - 0.012], r * 0.9, r * 0.86), B.chest, 0.05).add(cap([sx * 0.075, c[1] + 0.02, 0.05], [x * 0.9, y - 0.022, z + 0.016], r * 0.9, r * 0.86), B.chest, 0.05).add(sph(r * 1.16).at(x, y - 0.004, z), d.arm, 0.04); } };
export const boots = (p: Part, J: Rig, s = 1, top = 0.45) => {
  for (const d of SIDES) {
    const a = J[d.foot], x = a[0];
    p.add(cap([x, 0.035 * s, a[2] + 0.02 * s], [x + d.q * 0.012, 0.03 * s, a[2] - 0.155 * s], 0.043 * s, 0.036 * s), d.foot, 0.03).add(box(0.044 * s, 0.012 * s, 0.115 * s, 0.01).at(x, 0.012 * s, a[2] - 0.062 * s), d.foot, 0.01);
    p.add(cap([x, 0.04 * s, a[2]], L3(a, J[d.shin], top), 0.046 * s, 0.058 * s), d.shin, 0.04);
  }
};
export const torso = (p: Part, J: Rig, w: number, dp: number, s = 1) => {
  const h = J[B.hips], c = J[B.chest];
  p.add(ell(w * 0.82, 0.13 * s, dp * 0.95).at(0, h[1], 0), B.hips, 0.05).add(ell(w * 0.74, 0.13 * s, dp * 0.85).at(0, J[B.spine][1] + 0.02, 0), B.spine, 0.06).add(ell(w, 0.17 * s, dp).at(0, c[1] + 0.03 * s, 0), B.chest, 0.06);
  p.add(cap(J[B.neck], J[B.head], 0.055 * s, 0.05 * s), B.neck, 0.03);
};

function warden(): Model {
  const m = new Model(), J = RIGS.warden, steel = M.metal(0x5d6069, 0.4), brass = M.gold(0x9c7434);
  const und = m.part(M.cloth(0x1d1a1c, 0.4), { k: 0.03 });
  torso(und, J, 0.18, 0.125, 1.03); arms(und, J, [0.066, 0.052, 0.05, 0.04]); legs(und, J, [0.088, 0.062, 0.06, 0.045]);
  const c = J[B.chest], h = J[B.hips];
  const pl = m.part(steel, { h: 0.009, k: 0.018 });
  pl.add(ell(0.215, 0.2, 0.165).at(0, c[1] + 0.045, -0.005).tweak((x, _y, z) => (z < 0 ? -0.016 * Math.exp(-(x * x) / 0.0016) : 0)).int(box(0.24, 0.17, 0.24, 0.03).at(0, c[1] + 0.045, 0), 0.02), B.chest);
  for (let i = 0; i < 3; i++) pl.add(skirt(h[1] - 0.045 - i * 0.05, h[1] + 0.055 - i * 0.05, [0.158, 0.13], [0.188 + i * 0.012, 0.158 + i * 0.012], 0.008), i === 0 ? B.spine : B.hips, 0.002);
  pl.add(lathe([[0.07, 0], [0.13, -0.045], [0.142, -0.04], [0.088, 0.012], [0.084, 0.055], [0.074, 0.055]]).at(0, J[B.neck][1] + 0.012, 0), B.chest, 0.004);
  for (const d of SIDES) {
    const a = J[d.arm], u = dirOf(J, d.arm, d.fore), out: P3 = [-u[0], -u[1], -u[2]];
    const lam = (t: number, r: number, k: number) => place(ell(r, r * 0.92, r * 1.06).shell(0.007).sub(box(0.3, 0.3, 0.3).at(0, -0.3 - k * r, 0)), L3(a, J[d.fore], t), out);
    pl.add(lam(-0.02, 0.112, 0.12), d.arm, 0.002).add(lam(0.16, 0.096, 0.2), d.arm, 0.002).add(lam(0.32, 0.084, 0.25), d.arm, 0.002);
    pl.add(place(ell(0.062, 0.05, 0.066), J[d.fore], u), d.fore, 0.006);
    pl.add(place(turned([[0.05, -0.085], [0.046, -0.02], [0.058, 0.07], [0.078, 0.115], [0.07, 0.118]]), L3(J[d.fore], J[d.hand], 0.62), out), d.fore, 0.004);
    pl.add(cap(L3(J[d.thigh], J[d.shin], 0.12), L3(J[d.thigh], J[d.shin], 0.8), 0.1, 0.076), d.thigh, 0.01).add(ell(0.066, 0.07, 0.074).at(J[d.shin][0], J[d.shin][1], J[d.shin][2] - 0.014), d.shin, 0.006);
    pl.add(cap(L3(J[d.shin], J[d.foot], 0.15), L3(J[d.shin], J[d.foot], 0.92), 0.07, 0.054).tweak((x, _y, z) => (z < 0 ? -0.01 * Math.exp(-((x - J[d.shin][0]) ** 2) / 0.0005) : 0)), d.shin, 0.01);
    putHand(pl, J, d, fist(1.14));
  }
  boots(pl, J, 1.08, 0.12);
  // great helm
  const hd = J[B.head], hy = hd[1] + 0.085;
  const helm = m.part(steel, { h: 0.007, k: 0.006, err: 0.0015 });
  helm.add(turned([[0.098, -0.15], [0.118, -0.08], [0.122, 0.05], [0.108, 0.115], [0.05, 0.142], [0.0, 0.146]], 0.004).sc3(0.96, 1, 1.12).tweak((x, y, z) => (z < 0 && y < 0.1 ? -0.012 * Math.exp(-(x * x) / 0.0007) : 0)).at(0, hy, 0), B.head);
  helm.cut(box(0.1, 0.0085, 0.06, 0.003).at(0, hy + 0.022, -0.13)).add(box(0.013, 0.03, 0.02, 0.004).at(0, hy + 0.022, -0.128), B.head, 0.004);
  for (const q of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) helm.cut(cap([q * (0.03 + i * 0.018), hy - 0.032 - j * 0.02, -0.2], [q * (0.025 + i * 0.016), hy - 0.032 - j * 0.02, -0.08], 0.0042), 0.001);
  const trim = m.part(brass, { h: 0.006, k: 0.002, err: 0.0012 });
  trim.add(box(0.015, 0.115, 0.012, 0.003).at(0, hy - 0.03, -0.142), B.head).add(tor(0.119, 0.0065).sc3(0.96, 1, 1.12).at(0, hy + 0.052, 0), B.head).add(tor(0.1, 0.0065).sc3(0.96, 1, 1.12).at(0, hy - 0.148, 0), B.head);
  trim.add(box(0.108, 0.008, 0.01, 0.003).at(0, hy + 0.042, -0.125), B.head);
  // bell emblem on the breastplate
  trim.add(turned([[0.042, -0.035], [0.034, -0.026], [0.024, 0.01], [0.014, 0.03], [0, 0.034]]).sc3(1, 1, 0.5).at(0, c[1] + 0.07, -0.178), B.chest).add(sph(0.009).at(0, c[1] + 0.028, -0.184), B.chest);
  m.part(M.leather(0x2f1d12), { h: 0.009 }).add(skirt(h[1] + 0.045, h[1] + 0.085, [0.158, 0.135], [0.162, 0.139], 0.011), B.spine).add(box(0.045, 0.05, 0.03, 0.014).at(-0.15, h[1] + 0.02, -0.08), B.hips);
  const tab = M.cloth(0x4b0d11, 0.8, 0.9);
  const fz = (s: number) => (x: number, y: number) => s * (0.165 + (h[1] - y) * 0.09 + Math.sin(x * 46) * 0.008 * (h[1] - y) * 3 - x * x * 1.6);
  m.part(tab, { h: 0.011, k: 0, err: 0.003 }).add(sheet(h[1] - 0.52, h[1] + 0.06, 0.125, 0.115, fz(-1), 0.006, 0.035, 3), B.skirtF).add(sheet(h[1] - 0.5, h[1] + 0.06, 0.15, 0.13, fz(1), 0.006, 0.035, 8), B.skirtB);
  cape(m, J, M.cloth(0x3a0b0f, 0.8, 0.8), { w0: 0.36, w1: 0.2, y0: 0.24, z: 0.165, seed: 4 });
  return m;
}

function reaver(): Model {
  const m = new Model(), J = RIGS.reaver, c = J[B.chest], h = J[B.hips], sk = M.skin(0x84614c, 0.12);
  const b = m.part(sk, { h: 0.01, k: 0.035 });
  b.add(ell(0.165, 0.12, 0.115).at(0, h[1] + 0.05, 0), B.hips).add(ell(0.16, 0.14, 0.112).at(0, J[B.spine][1] + 0.03, -0.005), B.spine, 0.05).add(ell(0.205, 0.165, 0.13).at(0, c[1] + 0.055, 0), B.chest, 0.05);
  for (const q of [-1, 1]) {
    b.add(ell(0.105, 0.072, 0.052).rz(q * 0.18).at(q * 0.086, c[1] + 0.085, -0.092), B.chest, 0.02).add(ell(0.06, 0.13, 0.05).at(q * 0.13, c[1] + 0.03, 0.07), B.chest, 0.04);
    for (let i = 0; i < 3; i++) b.add(ell(0.036, 0.03, 0.022).at(q * 0.036, c[1] - 0.045 - i * 0.062, -0.104 + i * 0.004), i === 0 ? B.chest : B.spine, 0.012);
    b.add(cap([q * 0.03, J[B.neck][1] + 0.03, 0.015], [q * 0.17, J[B.neck][1] - 0.03, 0.01], 0.05, 0.05), B.chest, 0.05);
  }
  b.add(cap(J[B.neck], J[B.head], 0.068, 0.062), B.neck).add(ell(0.078, 0.1, 0.092).at(0, J[B.head][1] + 0.07, -0.005), B.head, 0.02).add(box(0.05, 0.035, 0.04, 0.024).at(0, J[B.head][1] + 0.005, -0.05), B.head, 0.03).add(cap([0, J[B.head][1] + 0.07, -0.09], [0, J[B.head][1] + 0.035, -0.105], 0.012, 0.016), B.head, 0.012);
  for (const d of SIDES) {
    b.add(sph(0.088).at(...J[d.arm]), d.arm, 0.03).add(cap(J[d.arm], J[d.fore], 0.07, 0.05), d.arm).add(ell(0.055, 0.075, 0.06).at(...L3(J[d.arm], J[d.fore], 0.52)), d.arm, 0.03);
    b.add(cap(J[d.fore], J[d.hand], 0.057, 0.036), d.fore, 0.02).add(ell(0.057, 0.08, 0.057).at(...L3(J[d.fore], J[d.hand], 0.28)), d.fore, 0.03);
    putHand(b, J, d, fist(1.16));
  }
  legs(m.part(M.cloth(0x2a211b, 0.7, 0.6), { k: 0.03 }), J, [0.098, 0.072, 0.066, 0.05]);
  boots(m.part(M.leather(0x2e1c10), { h: 0.01, k: 0.02 }), J, 1.12, 0.55);
  const fur = m.part(M.fur(0x3e3022), { h: 0.012, k: 0.03, err: 0.003 });
  fur.add(tor(0.155, 0.068).sc3(1.25, 0.95, 0.9).rx(0.16).at(0, J[B.neck][1] - 0.025, 0.02).disp(0.032, 24, 2), B.chest).add(ell(0.15, 0.12, 0.1).at(-0.24, J[B.armL][1] + 0.02, 0.015).disp(0.03, 24, 2), B.armL, 0.05);
  for (const d of SIDES) fur.add(place(cyl(0.085, 0.045, 0.03), L3(J[d.shin], J[d.foot], 0.34), dirOf(J, d.shin, d.foot)).disp(0.024, 26, 2), d.shin, 0.02);
  const lea = m.part(M.leather(0x38200f), { h: 0.009, k: 0.006 });
  lea.add(skirt(h[1] + 0.005, h[1] + 0.085, [0.166, 0.122], [0.172, 0.128], 0.013), B.hips);
  lea.add(tor(0.22, 0.016).sc3(0.82, 1.6, 0.68).rz(0.72).at(0, c[1] + 0.02, 0), B.chest);
  for (const d of SIDES) lea.add(place(cyl(0.062, 0.075, 0.012), L3(J[d.fore], J[d.hand], 0.56), dirOf(J, d.fore, d.hand)), d.fore);
  const kz = (s: number) => (x: number, y: number) => s * (0.14 + (h[1] - y) * 0.14 + Math.sin(x * 40) * 0.006 - x * x * 1.1);
  m.part(M.leather(0x2b1b12), { h: 0.012, k: 0, err: 0.003 }).add(sheet(h[1] - 0.42, h[1] + 0.05, 0.17, 0.15, kz(-1), 0.008, 0.05, 11), B.skirtF).add(sheet(h[1] - 0.46, h[1] + 0.05, 0.2, 0.16, kz(1), 0.008, 0.05, 17), B.skirtB);
  // horned skull helm
  const hy = J[B.head][1] + 0.075;
  const bone = m.part(M.bone(0x9d8c68), { h: 0.0075, k: 0.012, err: 0.0016 });
  bone.add(ell(0.095, 0.092, 0.115).at(0, hy + 0.042, 0).sub(box(0.2, 0.2, 0.2).at(0, hy - 0.21, 0), 0.01).sub(ell(0.022, 0.018, 0.05).at(-0.036, hy + 0.012, -0.105), 0.006).sub(ell(0.022, 0.018, 0.05).at(0.036, hy + 0.012, -0.105), 0.006), B.head);
  bone.add(cap([0, hy + 0.03, -0.11], [0, hy - 0.035, -0.142], 0.024, 0.014), B.head, 0.02);
  for (const q of [-1, 1]) bone.add(tube([[q * 0.085, hy + 0.08, -0.01], [q * 0.16, hy + 0.1, -0.02], [q * 0.215, hy + 0.165, -0.05], [q * 0.21, hy + 0.25, -0.1], [q * 0.17, hy + 0.31, -0.13]], (t) => 0.034 * (1 - t * 0.86)).tweak((x, y, z) => Math.sin((Math.abs(x) + y * 1.4 - z) * 120) * 0.0022), B.head, 0.02);
  const ir = m.part(M.metal(0x4e4a48, 0.7), { h: 0.009, k: 0.004 });
  ir.add(box(0.05, 0.04, 0.014, 0.008).at(0, h[1] + 0.045, -0.142), B.hips);
  ir.add(place(ell(0.115, 0.09, 0.115).shell(0.007).sub(box(0.3, 0.3, 0.3).at(0, -0.3, 0)), J[B.armR], [0.5, 0.85, 0]), B.armR);
  for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.45; ir.add(cap([J[B.armR][0] + 0.06 + Math.cos(a) * 0.05, J[B.armR][1] + 0.07 + i * 0.002, Math.sin(a) * 0.1], [J[B.armR][0] + 0.11 + Math.cos(a) * 0.07, J[B.armR][1] + 0.16, Math.sin(a) * 0.14], 0.014, 0.001), B.armR); }
  return m;
}

/** deep hood with an open face, tip pulled back */
export const hood = (hy: number, s = 1, tip = 0.06, open = 1): S => ell(0.125, 0.145, 0.14).at(0, 0.02, 0.012).add(cap([0, 0.1, 0.06], [0, 0.08 + tip, 0.15 + tip * 0.6], 0.06, 0.02), 0.08).add(cap([-0.08, -0.12, 0.02], [0.08, -0.12, 0.02], 0.06), 0.06).sub(ell(0.082 * open, 0.115 * open, 0.12).at(0, -0.012, -0.135), 0.012).sub(ell(0.1, 0.12, 0.112).at(0, -0.015, -0.03), 0.01).sc(s).at(0, hy, 0);

function shade(): Model {
  const m = new Model(), J = RIGS.shade, c = J[B.chest], h = J[B.hips];
  const und = m.part(M.cloth(0x141519, 0.3), { k: 0.03 });
  torso(und, J, 0.148, 0.105, 0.95); girdle(und, J, 0.052); arms(und, J, [0.052, 0.042, 0.041, 0.032]); legs(und, J, [0.076, 0.054, 0.05, 0.038]);
  const lea = m.part(M.leather(0x231c20), { h: 0.009, k: 0.012 });
  lea.add(ell(0.166, 0.185, 0.124).at(0, c[1] + 0.02, 0).tweak((x, y) => Math.abs(Math.sin((y + Math.abs(x) * 0.6) * 62)) * 0.004).int(box(0.2, 0.17, 0.2, 0.02).at(0, c[1] + 0.02, 0), 0.02), B.chest).add(skirt(h[1] - 0.1, h[1] + 0.05, [0.128, 0.1], [0.166, 0.138], 0.009), B.hips, 0.01);
  for (const d of SIDES) {
    lea.add(place(ell(0.076, 0.068, 0.08).shell(0.007).sub(box(0.3, 0.3, 0.3).at(0, -0.31, 0)), J[d.arm], [d.q * 0.5, 0.85, 0]), d.arm, 0.004);
    lea.add(place(turned([[0.043, -0.09], [0.042, 0], [0.052, 0.08], [0.045, 0.09]]), L3(J[d.fore], J[d.hand], 0.6), sub(J[d.fore], J[d.hand])), d.fore, 0.006);
    putHand(lea, J, d, fist(1.0));
    lea.add(ell(0.054, 0.058, 0.058).at(J[d.shin][0], J[d.shin][1], J[d.shin][2] - 0.01), d.shin, 0.01);
  }
  boots(lea, J, 0.96, 0.8);
  const hy = J[B.head][1] + 0.08, cl = M.cloth(0x1b1a26, 0.7, 0.7);
  m.part(cl, { h: 0.009, k: 0.02 }).add(hood(hy, 1, 0.05), B.head).add(tor(0.125, 0.05).sc3(1.2, 0.8, 0.95).at(0, J[B.neck][1] - 0.025, 0.005).disp(0.012, 12, 2), B.chest, 0.05);
  m.part(M.flat(0x050507), { h: 0.012 }).add(ell(0.075, 0.095, 0.075).at(0, hy - 0.01, -0.01), B.head);
  // porcelain half mask in the shadow of the hood
  m.part(M.bone(0x77756f), { h: 0.006, k: 0.008, err: 0.0012 }).add(ell(0.068, 0.088, 0.072).at(0, hy - 0.014, -0.032).shell(0.004).int(box(0.1, 0.034, 0.06, 0.01).at(0, hy + 0.0, -0.1), 0.004).sub(ell(0.019, 0.008, 0.05).rz(0.22).at(0.03, hy + 0.002, -0.11), 0.002).sub(ell(0.019, 0.008, 0.05).rz(-0.22).at(-0.03, hy + 0.002, -0.11), 0.002), B.head);
  m.part(M.cloth(0x3b1f2b, 0.4), { h: 0.009 }).add(ell(0.078, 0.06, 0.084).at(0, hy - 0.072, -0.02).disp(0.007, 20, 2), B.head, 0.02);
  m.part(M.glow(0x7fd8d0, 1.6), { h: 0.004, err: 0.001 }).add(ell(0.0085, 0.0035, 0.004).rz(0.22).at(0.03, hy + 0.002, -0.094), B.head).add(ell(0.0085, 0.0035, 0.004).rz(-0.22).at(-0.03, hy + 0.002, -0.094), B.head);
  const st = m.part(M.metal(0x7d8088, 0.15), { h: 0.006, k: 0.001, err: 0.0014 });
  for (let i = 0; i < 4; i++) { const x = -0.09 + i * 0.05, y = c[1] + 0.055 - i * 0.052; st.add(box(0.006, 0.026, 0.007, 0.002).rz(0.75).at(x, y, -0.128 + Math.abs(x) * 0.12), B.chest); }
  m.part(M.leather(0x40281a), { h: 0.008 }).add(tor(0.178, 0.012).sc3(0.8, 1.6, 0.66).rz(0.78).at(0, c[1] + 0.02, 0), B.chest).add(skirt(h[1] + 0.025, h[1] + 0.06, [0.135, 0.108], [0.138, 0.112], 0.01), B.hips).add(box(0.035, 0.04, 0.025, 0.01).at(0.125, h[1] - 0.005, -0.06), B.hips);
  cape(m, J, cl, { w0: 0.33, w1: 0.17, y0: 0.32, z: 0.125, rag: 0.12, seed: 21, folds: 40 });
  return m;
}

function hexer(): Model {
  const m = new Model(), J = RIGS.hexer, c = J[B.chest], h = J[B.hips], robe = M.cloth(0x241a1c, 0.9, 0.55), gold = M.gold(0xa8792c);
  const b = m.part(robe, { h: 0.011, k: 0.04 });
  torso(b, J, 0.146, 0.11, 0.97); girdle(b, J, 0.055);
  for (const d of SIDES) b.add(cap(J[d.arm], J[d.fore], 0.055, 0.052), d.arm).add(place(turned([[0.09, -0.16], [0.07, -0.06], [0.052, 0.06], [0.045, 0.12]]), L3(J[d.fore], J[d.hand], 0.42), sub(J[d.fore], J[d.hand])).tweak((x, y, z) => Math.sin(Math.atan2(z, x) * 7) * 0.004), d.fore, 0.03);
  const sk = m.part(robe, { h: 0.013, k: 0.05, err: 0.004 });
  const whole = skirt(0.03, h[1] + 0.05, [0.128, 0.105], [0.3, 0.29], 0.009, 11, 0.026);
  const half = (s: number) => new S((x, y, z) => Math.max(whole.f(x, y, z), -s * z), [whole.b[0], whole.b[1], s > 0 ? -0.001 : whole.b[2], whole.b[3], whole.b[4], s > 0 ? whole.b[5] : 0.001]);
  sk.add(half(-1), B.skirtF, 0).add(half(1), B.skirtB, 0);
  boots(m.part(M.leather(0x1f1512), { h: 0.011 }), J, 0.95, 0.4);
  const hands = m.part(M.skin(0x6b4d41, 0), { h: 0.007, k: 0.01 });
  for (const d of SIDES) putHand(hands, J, d, fist(0.92));
  const hy = J[B.head][1] + 0.08;
  // tall pointed witch hood with a golden halo behind it
  m.part(M.cloth(0x3a1512, 0.6), { h: 0.009, k: 0.03 }).add(hood(hy, 1.0, 0.03, 0.95), B.head).add(tube([[0, hy + 0.08, 0.03], [0, hy + 0.2, 0.06], [0, hy + 0.32, 0.12], [0.012, hy + 0.4, 0.21]], (t) => 0.085 * (1 - t * 0.88)), B.head, 0.07).add(tor(0.13, 0.05).sc3(1.18, 0.9, 1).at(0, J[B.neck][1] - 0.03, 0).disp(0.01, 14, 2), B.chest, 0.05);
  m.part(M.flat(0x060404), { h: 0.012 }).add(ell(0.07, 0.09, 0.07).at(0, hy - 0.01, -0.005), B.head);
  const g = m.part(gold, { h: 0.006, k: 0.004, err: 0.0013 });
  g.add(ell(0.066, 0.092, 0.07).at(0, hy - 0.016, -0.036).shell(0.004).int(box(0.1, 0.084, 0.06, 0.01).at(0, hy - 0.016, -0.1), 0.004).sub(ell(0.018, 0.0065, 0.05).rz(-0.15).at(0.028, hy + 0.004, -0.11), 0.002).sub(ell(0.018, 0.0065, 0.05).rz(0.15).at(-0.028, hy + 0.004, -0.11), 0.002).add(cap([0, hy + 0.014, -0.106], [0, hy - 0.024, -0.12], 0.006, 0.009), 0.012), B.head);
  g.add(tor(0.17, 0.0075).rx(Math.PI / 2).at(0, hy + 0.11, 0.12), B.head);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r = i % 2 ? 0.2 : 0.235; g.add(cap([Math.cos(a) * 0.172, hy + 0.11 + Math.sin(a) * 0.172, 0.12], [Math.cos(a) * r, hy + 0.11 + Math.sin(a) * r, 0.12], 0.007, 0.0015), B.head, 0.001); }
  g.add(skirt(h[1] + 0.03, h[1] + 0.07, [0.132, 0.11], [0.138, 0.116], 0.009), B.hips).add(ell(0.03, 0.036, 0.014).at(0, h[1] + 0.045, -0.13), B.hips);
  g.add(tor(0.105, 0.007).sc3(1, 1, 0.9).rx(0.55).at(0, c[1] + 0.12, -0.035), B.chest);
  m.part(M.glow(0xff7a22, 2.2), { h: 0.005, err: 0.001 }).add(sph(0.017).at(0, c[1] + 0.055, -0.128), B.chest).add(ell(0.012, 0.0045, 0.006).at(0.028, hy + 0.004, -0.09), B.head).add(ell(0.012, 0.0045, 0.006).at(-0.028, hy + 0.004, -0.09), B.head);
  const tb = M.cloth(0x55180f, 0.7, 0.8), fz = (s: number) => (x: number, y: number) => s * (0.125 + (h[1] - y) * 0.215 + 0.02);
  m.part(tb, { h: 0.012, k: 0, err: 0.003 }).add(sheet(0.16, h[1] + 0.05, 0.085, 0.06, fz(-1), 0.007, 0.03, 30), B.skirtF);
  return m;
}

function hunter(): Model {
  const m = new Model(), J = RIGS.hunter, c = J[B.chest], h = J[B.hips], coat = M.leather(0x2c2520);
  const und = m.part(M.cloth(0x25231f, 0.5), { k: 0.03 });
  torso(und, J, 0.156, 0.112, 1); legs(und, J, [0.08, 0.058, 0.054, 0.042]);
  const co = m.part(coat, { h: 0.01, k: 0.028 });
  co.add(ell(0.176, 0.2, 0.132).at(0, c[1] + 0.02, 0.004).int(box(0.22, 0.19, 0.2, 0.03).at(0, c[1] + 0.02, 0), 0.02), B.chest).add(ell(0.15, 0.12, 0.118).at(0, J[B.spine][1], 0.002), B.spine, 0.05); girdle(co, J, 0.06);
  for (const d of SIDES) co.add(cap(J[d.arm], J[d.fore], 0.062, 0.05), d.arm).add(cap(J[d.fore], L3(J[d.fore], J[d.hand], 0.9), 0.05, 0.044), d.fore).add(place(cyl(0.056, 0.035, 0.01), L3(J[d.fore], J[d.hand], 0.76), dirOf(J, d.fore, d.hand)), d.fore, 0.005);
  const w = skirt(0.36, h[1] + 0.06, [0.142, 0.115], [0.27, 0.25], 0.009, 9, 0.02);
  m.part(coat, { h: 0.012, k: 0, err: 0.004 }).add(new S((x, y, z) => Math.max(w.f(x, y, z), -z - 0.03), [w.b[0], w.b[1], -0.04, w.b[3], w.b[4], w.b[5]]), B.skirtB, 0);
  boots(m.part(M.leather(0x1c130d), { h: 0.01 }), J, 1.0, 0.85);
  const gl = m.part(M.leather(0x4a2f1c), { h: 0.0075, k: 0.01 });
  for (const d of SIDES) putHand(gl, J, d, fist(1.02));
  const hy = J[B.head][1] + 0.08;
  // tall collar, scarf over the mouth, wide battered hat
  co.add(lathe([[0.075, -0.03], [0.1, -0.03], [0.118, 0.085], [0.106, 0.09], [0.09, 0.02]]).at(0, J[B.neck][1] - 0.005, 0.005).sub(box(0.05, 0.2, 0.1).at(0, J[B.neck][1] + 0.12, -0.12), 0.01), B.chest, 0.01);
  m.part(M.skin(0x7b5a49, 0), { h: 0.008, k: 0.02 }).add(ell(0.07, 0.095, 0.082).at(0, hy - 0.005, 0), B.head).add(cap([0, hy + 0.0, -0.078], [0, hy - 0.03, -0.094], 0.01, 0.013), B.head, 0.01);
  m.part(M.cloth(0x4b1a16, 0.5), { h: 0.009, k: 0.02 }).add(ell(0.082, 0.058, 0.09).at(0, hy - 0.062, -0.008).disp(0.008, 18, 2), B.head).add(tor(0.085, 0.032).at(0, J[B.neck][1] + 0.035, 0).disp(0.01, 16, 2), B.neck, 0.03);
  const hat = m.part(M.leather(0x1d1714), { h: 0.009, k: 0.02 });
  hat.add(turned([[0.095, 0], [0.092, 0.05], [0.078, 0.11], [0.04, 0.125]], 0.006).at(0, hy + 0.045, 0.005), B.head);
  hat.add(new S((x, y, z) => { const r = Math.hypot(x, z * 0.95), lift = 0.06 * Math.pow(Math.abs(x) / 0.2, 2) * (1 - 0.3 * Math.cos(z * 5)) - 0.12 * Math.max(0, r - 0.1); return smax(Math.abs(y - lift) - 0.006, r - 0.225 - noise3(x * 12, 0, z * 12) * 0.008, 0.006) * 0.7; }, [-0.25, -0.05, -0.25, 0.25, 0.13, 0.25]).rx(-0.06).at(0, hy + 0.05, 0), B.head, 0.015);
  m.part(M.gold(0x86672f), { h: 0.006, err: 0.0013 }).add(tor(0.094, 0.0055).at(0, hy + 0.068, 0.005), B.head).add(box(0.016, 0.018, 0.006, 0.002).at(0, hy + 0.066, -0.092), B.head).add(box(0.03, 0.024, 0.008, 0.004).at(0, h[1] + 0.045, -0.128), B.hips);
  const lea = m.part(M.leather(0x45291a), { h: 0.009, k: 0.004 });
  lea.add(skirt(h[1] + 0.025, h[1] + 0.065, [0.146, 0.12], [0.15, 0.124], 0.01), B.hips).add(tor(0.195, 0.013).sc3(0.82, 1.7, 0.68).rz(-0.75).at(0, c[1] + 0.02, 0), B.chest);
  // quiver
  lea.add(cap([0.1, c[1] - 0.16, 0.16], [-0.12, c[1] + 0.2, 0.175], 0.048, 0.056).sub(cap([-0.12, c[1] + 0.2, 0.175], [-0.2, c[1] + 0.33, 0.18], 0.045), 0.004), B.chest);
  const ar = m.part(M.wood(0x6a5238), { h: 0.0055, k: 0, err: 0.0015 }), fe = m.part(M.cloth(0x7a6f62, 0.3), { h: 0.0055, k: 0, err: 0.0015 });
  for (let i = 0; i < 5; i++) { const ox = Math.cos(i * 2.2) * 0.022, oz = Math.sin(i * 2.2) * 0.022; ar.add(cap([-0.1 + ox, c[1] + 0.17, 0.175 + oz], [-0.185 + ox, c[1] + 0.31 + (i % 3) * 0.015, 0.18 + oz], 0.0045), B.chest); fe.add(ext([[-0.013, 0], [0.013, 0], [0.013, 0.05], [0, 0.06], [-0.013, 0.05]], 0.0016, 0.001).rz(0.545).at(-0.168 + ox, c[1] + 0.275 + (i % 3) * 0.015, 0.18 + oz), B.chest); }
  return m;
}

export function bonesBody(m: Model, J: Rig, mat: Mat, s = 1) {
  const c = J[B.chest], h = J[B.hips], p = m.part(mat, { h: 0.0075, k: 0.008, err: 0.0018 });
  const sy0 = h[1], sy1 = J[B.neck][1] + 0.02;
  for (let i = 0; i <= 11; i++) { const t = i / 11, y = sy0 + (sy1 - sy0) * t, b = t < 0.25 ? B.hips : t < 0.5 ? B.spine : t < 0.95 ? B.chest : B.neck, z = 0.045 - Math.sin(t * Math.PI) * 0.02; p.add(ell(0.024, 0.015, 0.02).sc(s).at(0, y, z), b, 0.012).add(cap([0, y, z + 0.015], [0, y - 0.012, z + 0.04], 0.007, 0.004), b, 0.004); }
  for (let i = 0; i < 7; i++) {
    const y = c[1] + 0.145 - i * 0.043, w = (0.09 + Math.sin(((i + 1.2) / 7.6) * Math.PI) * 0.062) * s, dz = 0.1 * s, drop = 0.03 + i * 0.006;
    for (const q of [-1, 1]) {
      const pts: P3[] = [[q * 0.015, y, 0.045], [q * w * 0.7, y + 0.004, 0.062], [q * w, y - drop * 0.4, 0.0], [q * w * 0.82, y - drop, -dz * 0.72]];
      if (i < 5) pts.push([q * 0.02, y - drop - 0.004, -dz]);
      p.add(tube(pts, (t) => 0.0085 * s * (1 - t * 0.2)), B.chest, 0.003);
    }
  }
  p.add(cap([0, c[1] + 0.115, -0.1 * s], [0, c[1] - 0.09, -0.108 * s], 0.014, 0.009), B.chest, 0.006);
  for (const q of [-1, 1]) {
    p.add(tube([[q * 0.02, c[1] + 0.13, -0.09], [q * 0.1, c[1] + 0.165, -0.06], [J[B.armR][0] * q, J[B.armR][1] + 0.02, 0]], () => 0.0095), B.chest, 0.006).add(box(0.05, 0.062, 0.006, 0.006).rx(0.1).rz(q * 0.25).at(q * 0.1, c[1] + 0.07, 0.085), B.chest, 0.01);
    p.add(ell(0.062, 0.066, 0.022).rx(-0.35).ry(q * 0.55).at(q * 0.068, h[1] + 0.03, 0.015), B.hips, 0.015).add(tube([[q * 0.095, h[1] - 0.02, 0], [q * 0.05, h[1] - 0.07, -0.03], [0, h[1] - 0.05, -0.05]], () => 0.013), B.hips, 0.01);
  }
  for (const d of SIDES) {
    const lb = (a: P3, b: P3, r: number, k0: number, bn: number) => p.add(cap(L3(a, b, 0.03), L3(a, b, 0.97), r), bn, 0.01).add(sph(k0).at(...L3(a, b, 0.03)), bn, 0.015).add(ell(k0 * 1.15, k0 * 0.8, k0).at(...L3(a, b, 0.96)), bn, 0.015);
    lb(J[d.arm], J[d.fore], 0.0125 * s, 0.021 * s, d.arm); lb(J[d.fore], J[d.hand], 0.009 * s, 0.015 * s, d.fore);
    p.add(cap([J[d.fore][0], J[d.fore][1], 0.016], [J[d.hand][0], J[d.hand][1], J[d.hand][2] + 0.016], 0.0075 * s), d.fore, 0.004);
    lb(J[d.thigh], J[d.shin], 0.0165 * s, 0.028 * s, d.thigh); lb(J[d.shin], J[d.foot], 0.013 * s, 0.023 * s, d.shin);
    p.add(ell(0.02, 0.022, 0.012).at(J[d.shin][0], J[d.shin][1], J[d.shin][2] - 0.028), d.shin, 0.005).add(cap([J[d.shin][0] + d.q * 0.022, J[d.shin][1] - 0.03, 0.01], [J[d.foot][0] + d.q * 0.018, J[d.foot][1], 0.01], 0.006), d.shin, 0.004);
    const f = J[d.foot]; p.add(ell(0.026, 0.026, 0.036).at(f[0], 0.04, f[2] + 0.015), d.foot, 0.01);
    for (let i = 0; i < 4; i++) p.add(tube([[f[0], 0.055, f[2] - 0.01], [f[0] + (i - 1.5) * 0.013, 0.032, f[2] - 0.08], [f[0] + (i - 1.5) * 0.018, 0.012, f[2] - 0.155 + Math.abs(i - 1) * 0.01]], () => 0.0085), d.foot, 0.006);
    putHand(p, J, d, fist(0.95));
  }
  return p;
}

function skeleton(archer = false): Model {
  const m = new Model(), J = RIGS.skeleton, c = J[B.chest], h = J[B.hips], bn = M.bone(archer ? 0x9c8f70 : 0xa8986f);
  bonesBody(m, J, bn);
  const hy = J[B.head][1] + 0.065;
  m.part(bn, { h: 0.006, k: 0.004, err: 0.0013 }).add(skull(1.08).at(0, hy, -0.005), B.head);
  m.part(bn, { h: 0.006, k: 0.004, err: 0.0013 }).add(mandible(1.08).at(0, hy, -0.005), B.jaw);
  const eye = m.part(M.glow(archer ? 0x6fe3a0 : 0x57b8ff, 3), { h: 0.0045, err: 0.001 });
  for (const q of [-1, 1]) eye.add(sph(0.0085).at(q * 0.033, hy + 0.002, -0.072), B.head);
  const rust = m.part(M.metal(0x514a45, 1), { h: 0.0085, k: 0.004 });
  const rag = M.cloth(archer ? 0x2a2e22 : 0x2b2320, 1, 0.9), fz = (s: number) => (x: number, y: number) => s * (0.075 + (h[1] - y) * 0.09 + Math.sin(x * 50) * 0.01);
  m.part(rag, { h: 0.011, k: 0, err: 0.003 }).add(sheet(h[1] - 0.36, h[1] + 0.05, 0.1, 0.085, fz(-1), 0.005, 0.12, 40), B.skirtF).add(sheet(h[1] - 0.4, h[1] + 0.05, 0.12, 0.095, fz(1), 0.005, 0.14, 47), B.skirtB);
  m.part(M.leather(0x33241a), { h: 0.008 }).add(skirt(h[1] + 0.015, h[1] + 0.055, [0.1, 0.08], [0.104, 0.084], 0.008), B.hips);
  if (archer) {
    m.part(M.cloth(0x242a22, 0.9), { h: 0.009, k: 0.02 }).add(hood(hy - 0.005, 1.0, 0.04), B.head).add(tor(0.115, 0.042).sc3(1.25, 0.8, 0.95).at(0, J[B.neck][1] - 0.02, 0.01).disp(0.014, 16, 2), B.chest, 0.04);
    m.part(M.leather(0x3a271a), { h: 0.009 }).add(cap([0.08, c[1] - 0.12, 0.12], [-0.1, c[1] + 0.2, 0.135], 0.04, 0.048), B.chest).add(tor(0.17, 0.011).sc3(0.82, 1.6, 0.72).rz(-0.75).at(0, c[1] + 0.03, 0), B.chest);
  } else {
    rust.add(ell(0.1, 0.098, 0.115).at(0, hy + 0.045, 0.008).shell(0.005).sub(box(0.3, 0.2, 0.3).at(0, hy - 0.152, 0)).sub(ell(0.05, 0.03, 0.04).at(0.07, hy + 0.11, 0.05), 0.006), B.head).add(tor(0.105, 0.007).sc3(0.97, 1, 1.1).at(0, hy + 0.05, 0.008), B.head).add(cap([0, hy + 0.055, -0.112], [0, hy - 0.02, -0.112], 0.008, 0.005), B.head);
    rust.add(place(ell(0.09, 0.075, 0.095).shell(0.006).sub(box(0.3, 0.3, 0.3).at(0, -0.3, 0)), J[B.armL], [-0.5, 0.85, 0]), B.armL).add(place(ell(0.075, 0.066, 0.08).shell(0.006).sub(box(0.3, 0.3, 0.3).at(0, -0.31, 0)), L3(J[B.armL], J[B.foreL], 0.2), [-0.64, 0.77, 0]), B.armL);
    for (const d of SIDES) rust.add(cap(L3(J[d.shin], J[d.foot], 0.16), L3(J[d.shin], J[d.foot], 0.75), 0.042, 0.034).shell(0.005).int(box(0.1, 0.4, 0.05).at(J[d.shin][0], 0.3, -0.05), 0.002), d.shin);
  }
  return m;
}

function ghoul(): Model {
  const m = new Model(), J = RIGS.ghoul, c = J[B.chest], h = J[B.hips], p = m.part(M.skin(0x6f6f5c, 0.35), { h: 0.0095, k: 0.025, err: 0.002 });
  p.add(ell(0.115, 0.09, 0.08).at(0, h[1] + 0.01, 0), B.hips).add(ell(0.085, 0.12, 0.07).at(0, J[B.spine][1] + 0.02, 0.01), B.spine, 0.05).add(ell(0.142, 0.15, 0.115).at(0, c[1] + 0.05, 0.012), B.chest, 0.05);
  for (let i = 0; i < 5; i++) for (const q of [-1, 1]) p.add(tube([[q * 0.03, c[1] + 0.1 - i * 0.042, 0.11], [q * 0.135, c[1] + 0.09 - i * 0.042, 0.03], [q * 0.105, c[1] + 0.06 - i * 0.043, -0.075], [q * 0.03, c[1] + 0.045 - i * 0.04, -0.1]], () => 0.0075), B.chest, 0.014);
  for (let i = 0; i < 9; i++) { const t = i / 8, y = h[1] + 0.02 + t * 0.52; p.add(cap([0, y, 0.085 + Math.sin(t * 3) * 0.035], [0, y + 0.012, 0.115 + Math.sin(t * 3) * 0.045], 0.014, 0.005), t < 0.3 ? B.hips : t < 0.5 ? B.spine : B.chest, 0.012); }
  p.add(cap(J[B.neck], [0, J[B.head][1] + 0.03, -0.02], 0.042, 0.04), B.neck);
  const hy = J[B.head][1] + 0.07;
  p.add(ell(0.075, 0.088, 0.1).at(0, hy + 0.02, 0), B.head, 0.02).add(cap([-0.045, hy + 0.012, -0.075], [0.045, hy + 0.012, -0.075], 0.015), B.head, 0.02).add(cap([0, hy - 0.03, -0.05], [0, hy - 0.035, -0.09], 0.045, 0.034), B.head, 0.03);
  for (const q of [-1, 1]) p.add(ext([[0, 0], [0.09, 0.05], [0.03, -0.03]], 0.006).sc3(q, 1, 1).at(q * 0.065, hy + 0.01, 0.02), B.head, 0.012).cut(ell(0.017, 0.013, 0.03).at(q * 0.033, hy - 0.004, -0.095), 0.006);
  p.cut(ell(0.04, 0.02, 0.06).at(0, hy - 0.056, -0.1), 0.006);
  p.add(cap([-0.03, hy - 0.075, -0.05], [0.03, hy - 0.075, -0.05], 0.022).add(cap([0, hy - 0.08, -0.05], [0, hy - 0.09, -0.1], 0.028, 0.02), 0.02), B.jaw, 0.004);
  for (const d of SIDES) {
    const sx = Math.sign(J[d.arm][0]);
    // a starved shoulder girdle: collarbone, trapezius and a stringy chest muscle tie the long arms to the ribs
    p.add(tube([[sx * 0.02, c[1] + 0.15, -0.055], [sx * 0.1, c[1] + 0.165, -0.045], [J[d.arm][0], J[d.arm][1] + 0.015, -0.005]], () => 0.014), B.chest, 0.03).add(cap([sx * 0.035, c[1] + 0.19, 0.03], [J[d.arm][0] * 0.96, J[d.arm][1] + 0.005, 0.01], 0.044, 0.046), B.chest, 0.05).add(cap([sx * 0.05, c[1] + 0.07, -0.055], [J[d.arm][0] * 0.95, J[d.arm][1] - 0.02, -0.01], 0.036, 0.04), B.chest, 0.045).add(cap([sx * 0.08, c[1] + 0.02, 0.05], [J[d.arm][0] * 0.95, J[d.arm][1] - 0.03, 0.02], 0.034, 0.038), B.chest, 0.045);
    p.add(sph(0.056).at(...J[d.arm]), d.arm, 0.04).add(cap(J[d.arm], J[d.fore], 0.04, 0.027), d.arm, 0.03).add(ell(0.041, 0.075, 0.041).at((J[d.arm][0] * 0.62 + J[d.fore][0] * 0.38), (J[d.arm][1] * 0.62 + J[d.fore][1] * 0.38), (J[d.arm][2] * 0.62 + J[d.fore][2] * 0.38)), d.arm, 0.03).add(sph(0.033).at(...J[d.fore]), d.fore, 0.02).add(cap(J[d.fore], J[d.hand], 0.032, 0.022), d.fore);
    putHand(p, J, d, openHand(1.2, 0.05));
    p.add(cap(J[d.thigh], J[d.shin], 0.062, 0.038), d.thigh).add(sph(0.043).at(...J[d.shin]), d.shin, 0.02).add(cap(J[d.shin], J[d.foot], 0.036, 0.025), d.shin);
    const f = J[d.foot]; p.add(cap([f[0], 0.04, f[2] + 0.02], [f[0], 0.028, f[2] - 0.12], 0.034, 0.03), d.foot); for (let i = 0; i < 3; i++) p.add(cap([f[0] + (i - 1) * 0.022, 0.024, f[2] - 0.12], [f[0] + (i - 1) * 0.034, 0.012, f[2] - 0.2], 0.014, 0.003), d.foot, 0.008);
  }
  const t = m.part(M.bone(0xa39468), { h: 0.0048, k: 0.001, err: 0.001 });
  for (let i = -3; i <= 3; i++) { t.add(cap([i * 0.0105, hy - 0.046, -0.112 + Math.abs(i) * 0.005], [i * 0.0108, hy - 0.067, -0.114 + Math.abs(i) * 0.005], 0.0045, 0.001), B.head); t.add(cap([i * 0.0105 + 0.004, hy - 0.076, -0.104 + Math.abs(i) * 0.005], [i * 0.0108 + 0.004, hy - 0.058, -0.106 + Math.abs(i) * 0.005], 0.0045, 0.001), B.jaw); }
  const e = m.part(M.glow(0xffc23a, 2.4), { h: 0.0045, err: 0.001 }); for (const q of [-1, 1]) e.add(sph(0.0078).at(q * 0.033, hy - 0.004, -0.079), B.head);
  const fz = (s: number) => (x: number, y: number) => s * (0.088 + (h[1] - y) * 0.12 + Math.sin(x * 44) * 0.01);
  m.part(M.cloth(0x2c241d, 1, 0.9), { h: 0.011, k: 0, err: 0.003 }).add(sheet(h[1] - 0.3, h[1] + 0.03, 0.09, 0.1, fz(-1), 0.006, 0.13, 60), B.skirtF).add(sheet(h[1] - 0.33, h[1] + 0.03, 0.11, 0.1, fz(1), 0.006, 0.14, 66), B.skirtB);
  return m;
}

function cultist(): Model {
  const m = new Model(), J = RIGS.cultist, c = J[B.chest], h = J[B.hips], robe = M.cloth(0x2f0f10, 0.9, 0.7);
  const b = m.part(robe, { h: 0.0115, k: 0.045 });
  torso(b, J, 0.155, 0.118, 1.02);
  for (const d of SIDES) b.add(cap(J[d.arm], J[d.fore], 0.062, 0.058), d.arm).add(place(turned([[0.105, -0.17], [0.08, -0.06], [0.056, 0.07], [0.048, 0.13]]), L3(J[d.fore], J[d.hand], 0.42), sub(J[d.fore], J[d.hand])).tweak((x, _y, z) => Math.sin(Math.atan2(z, x) * 6) * 0.005), d.fore, 0.035);
  const w = skirt(0.02, h[1] + 0.05, [0.135, 0.112], [0.29, 0.27], 0.01, 10, 0.024);
  const half = (s: number) => new S((x, y, z) => Math.max(w.f(x, y, z), -s * z), [w.b[0], w.b[1], s > 0 ? -0.001 : w.b[2], w.b[3], w.b[4], s > 0 ? w.b[5] : 0.001]);
  m.part(robe, { h: 0.014, k: 0, err: 0.004 }).add(half(-1), B.skirtF, 0).add(half(1), B.skirtB, 0);
  const hy = J[B.head][1] + 0.08;
  m.part(M.cloth(0x240a0c, 0.7), { h: 0.0095, k: 0.03 }).add(hood(hy, 1.12, 0.12), B.head).add(tor(0.135, 0.058).sc3(1.22, 0.85, 1).at(0, J[B.neck][1] - 0.035, 0).disp(0.012, 12, 2), B.chest, 0.06);
  // antlered bone mask
  const bn = m.part(M.bone(0x978662), { h: 0.0065, k: 0.008, err: 0.0014 });
  bn.add(ell(0.056, 0.1, 0.06).at(0, hy - 0.03, -0.06).sub(ell(0.018, 0.015, 0.05).at(-0.026, hy - 0.002, -0.115), 0.005).sub(ell(0.018, 0.015, 0.05).at(0.026, hy - 0.002, -0.115), 0.005).add(cap([0, hy - 0.04, -0.105], [0, hy - 0.115, -0.115], 0.024, 0.014), 0.02), B.head);
  for (const q of [-1, 1]) { bn.add(tube([[q * 0.05, hy + 0.09, -0.03], [q * 0.11, hy + 0.17, -0.02], [q * 0.13, hy + 0.27, 0.0], [q * 0.1, hy + 0.36, 0.0]], (t) => 0.014 * (1 - t * 0.75)), B.head).add(cap([q * 0.115, hy + 0.19, -0.015], [q * 0.19, hy + 0.27, -0.05], 0.01, 0.002), B.head, 0.006).add(cap([q * 0.13, hy + 0.26, 0], [q * 0.2, hy + 0.35, 0.02], 0.009, 0.002), B.head, 0.006); }
  const gl = m.part(M.glow(0xff2a1a, 2.6), { h: 0.0045, err: 0.001 }); for (const q of [-1, 1]) gl.add(sph(0.0085).at(q * 0.026, hy - 0.002, -0.098), B.head);
  const hd = m.part(M.skin(0x4b3b38, 0.4), { h: 0.0072, k: 0.01 }); putHand(hd, J, SIDES[1], fist(1)); putHand(hd, J, SIDES[0], openHand(1, 0.02));
  const ir = m.part(M.metal(0x4b4540, 0.6), { h: 0.006, k: 0.001, err: 0.0015 });
  for (let i = 0; i < 16; i++) { const a = -0.95 + (i / 15) * 1.9; ir.add(tor(0.0125, 0.0035).rx(i % 2 ? 1.57 : 0).rz(i * 0.2).at(Math.sin(a) * 0.15, c[1] + 0.0 + (1 - Math.cos(a)) * 0.24, -0.128 - Math.cos(a) * 0.015), B.chest); }
  ir.add(skirt(h[1] + 0.02, h[1] + 0.05, [0.144, 0.122], [0.147, 0.125], 0.008), B.hips);
  m.part(M.leather(0x3b2414), { h: 0.008 }).add(box(0.05, 0.066, 0.02, 0.006).at(0.1, h[1] - 0.05, -0.12), B.hips);
  return m;
}

function knight(): Model {
  const m = new Model(), J = RIGS.knight, s = 1.24, c = J[B.chest], h = J[B.hips], steel = M.metal(0x50545d, 0.45, 0.36);
  const und = m.part(M.cloth(0x0e0d0f, 0.2), { h: 0.016, k: 0.03, err: 0.003 });
  torso(und, J, 0.22, 0.155, s); arms(und, J, [0.082, 0.064, 0.062, 0.05]); legs(und, J, [0.108, 0.078, 0.074, 0.056]);
  const pl = m.part(steel, { h: 0.0115, k: 0.02, err: 0.0026 });
  pl.add(ell(0.27, 0.25, 0.205).at(0, c[1] + 0.06, -0.006).tweak((x, y, z) => (z < 0 ? -0.02 * Math.exp(-(x * x) / 0.002) + Math.abs(Math.sin(y * 34 + Math.abs(x) * 12)) * 0.006 : 0)).int(box(0.3, 0.21, 0.3, 0.04).at(0, c[1] + 0.05, 0), 0.02), B.chest);
  for (let i = 0; i < 4; i++) pl.add(skirt(h[1] - 0.06 - i * 0.062, h[1] + 0.065 - i * 0.062, [0.195, 0.16], [0.236 + i * 0.014, 0.198 + i * 0.014], 0.01, 9, 0.004), i === 0 ? B.spine : B.hips, 0.002);
  pl.add(lathe([[0.09, 0], [0.165, -0.06], [0.178, -0.05], [0.12, 0.02], [0.125, 0.1], [0.11, 0.1]]).at(0, J[B.neck][1] + 0.01, 0.01), B.chest, 0.004);
  for (const d of SIDES) {
    const a = J[d.arm], u = dirOf(J, d.arm, d.fore), out: P3 = [-u[0], -u[1], -u[2]];
    const lam = (t: number, r: number, k: number) => place(ell(r, r * 0.95, r * 1.08).shell(0.009).sub(box(0.4, 0.4, 0.4).at(0, -0.4 - k * r, 0)), L3(a, J[d.fore], t), out);
    pl.add(lam(-0.06, 0.155, 0.1), d.arm, 0.002).add(lam(0.13, 0.13, 0.2), d.arm, 0.002).add(lam(0.3, 0.108, 0.25), d.arm, 0.002);
    for (let i = 0; i < 3; i++) pl.add(cap([a[0] + d.q * (0.03 + i * 0.045), a[1] + 0.13 - i * 0.02, 0.01], [a[0] + d.q * (0.07 + i * 0.075), a[1] + 0.27 - i * 0.05, 0.03], 0.022, 0.002), d.arm, 0.01);
    pl.add(place(ell(0.078, 0.062, 0.084), J[d.fore], u), d.fore, 0.006).add(place(cap([0, 0, 0.05], [0, 0.03, 0.14], 0.025, 0.003), J[d.fore], u), d.fore, 0.01);
    pl.add(place(turned([[0.062, -0.11], [0.057, -0.02], [0.074, 0.09], [0.1, 0.145], [0.09, 0.15]]), L3(J[d.fore], J[d.hand], 0.6), out), d.fore, 0.004);
    pl.add(cap(L3(J[d.thigh], J[d.shin], 0.12), L3(J[d.thigh], J[d.shin], 0.8), 0.124, 0.094), d.thigh, 0.01).add(ell(0.084, 0.088, 0.094).at(J[d.shin][0], J[d.shin][1], J[d.shin][2] - 0.02), d.shin, 0.006).add(cap([J[d.shin][0], J[d.shin][1] + 0.02, -0.09], [J[d.shin][0], J[d.shin][1] + 0.08, -0.15], 0.03, 0.003), d.shin, 0.012);
    pl.add(cap(L3(J[d.shin], J[d.foot], 0.15), L3(J[d.shin], J[d.foot], 0.92), 0.088, 0.068), d.shin, 0.01);
    putHand(pl, J, d, fist(1.42));
  }
  boots(pl, J, 1.34, 0.12);
  const hy = J[B.head][1] + 0.1;
  const helm = m.part(steel, { h: 0.0085, k: 0.012, err: 0.0018 });
  helm.add(ell(0.125, 0.155, 0.15).at(0, hy + 0.02, 0).add(cap([0, hy - 0.02, -0.1], [0, hy - 0.12, -0.15], 0.07, 0.03), 0.05).tweak((x, y, z) => (z < 0.05 ? -0.014 * Math.exp(-(x * x) / 0.0006) : 0) + (y < hy - 0.03 && z < 0 ? Math.abs(Math.sin(x * 90)) * 0.004 : 0)), B.head);
  helm.cut(box(0.05, 0.011, 0.08, 0.004).rz(-0.22).at(0.052, hy + 0.018, -0.15)).cut(box(0.05, 0.011, 0.08, 0.004).rz(0.22).at(-0.052, hy + 0.018, -0.15));
  for (const q of [-1, 1]) helm.add(tube([[q * 0.1, hy + 0.1, 0], [q * 0.19, hy + 0.16, 0.03], [q * 0.235, hy + 0.27, 0.03], [q * 0.2, hy + 0.4, -0.03]], (t) => 0.036 * (1 - t * 0.9)), B.head, 0.03);
  for (let i = 0; i < 5; i++) helm.add(cap([0, hy + 0.15 - i * 0.02, -0.06 + i * 0.045], [0, hy + 0.24 - i * 0.028, -0.05 + i * 0.07], 0.016, 0.003), B.head, 0.01);
  m.part(M.glow(0xff5a1c, 3.4), { h: 0.006, err: 0.0014 }).add(box(0.04, 0.0065, 0.004, 0.002).rz(-0.22).at(0.05, hy + 0.018, -0.118), B.head).add(box(0.04, 0.0065, 0.004, 0.002).rz(0.22).at(-0.05, hy + 0.018, -0.118), B.head);
  m.part(M.gold(0x6c5128), { h: 0.0075, k: 0.002, err: 0.0016 }).add(tor(0.171, 0.009).at(0, J[B.neck][1] - 0.045, 0.01), B.chest).add(skirt(h[1] + 0.05, h[1] + 0.09, [0.2, 0.168], [0.204, 0.172], 0.012), B.hips).add(ext([[0, 0.06], [0.045, 0], [0, -0.07], [-0.045, 0]], 0.012, 0.004).at(0, h[1] + 0.065, -0.185), B.hips);
  const fz = (q: number) => (x: number, y: number) => q * (0.205 + (h[1] - y) * 0.1 + Math.sin(x * 34) * 0.01 - x * x * 1.1);
  m.part(M.cloth(0x141018, 0.8, 1), { h: 0.014, k: 0, err: 0.004 }).add(sheet(h[1] - 0.72, h[1] + 0.06, 0.15, 0.14, fz(-1), 0.008, 0.12, 70), B.skirtF).add(sheet(h[1] - 0.7, h[1] + 0.06, 0.18, 0.16, fz(1), 0.008, 0.12, 77), B.skirtB);
  cape(m, J, M.cloth(0x18121c, 0.8, 1), { w0: 0.46, w1: 0.25, y0: 0.22, z: 0.21, rag: 0.22, seed: 80, folds: 28 });
  return m;
}

function wraith(): Model {
  const m = new Model(), J = RIGS.wraith, c = J[B.chest], h = J[B.hips], robe = M.cloth(0x2a3440, 0.3);
  const b = m.part(robe, { h: 0.0125, k: 0.05, err: 0.003 });
  b.add(ell(0.16, 0.2, 0.12).at(0, c[1] + 0.03, 0.01), B.chest).add(ell(0.13, 0.16, 0.1).at(0, J[B.spine][1], 0.02), B.spine, 0.08);
  for (const d of SIDES) b.add(cap(J[d.arm], J[d.fore], 0.058, 0.05), d.arm).add(place(sheetSleeve(), L3(J[d.fore], J[d.hand], 0.4), sub(J[d.fore], J[d.hand])), d.fore, 0.03);
  const w = skirt(0.1, h[1] + 0.12, [0.13, 0.1], [0.27, 0.3], 0.009, 9, 0.045, 0.1);
  const rag = new S((x, y, z) => Math.max(w.f(x, y, z), 0.42 + 0.34 * noise3(Math.atan2(z, x) * 3.2, 4, 1) - y), w.b);
  const half = (s: number) => new S((x, y, z) => Math.max(rag.f(x, y, z), -s * (z - 0.05)), rag.b);
  m.part(robe, { h: 0.0145, k: 0, err: 0.004 }).add(half(-1), B.skirtF, 0).add(half(1), B.skirtB, 0);
  const hy = J[B.head][1] + 0.08;
  m.part(robe, { h: 0.0095, k: 0.03 }).add(hood(hy, 1.16, 0.14), B.head).add(tor(0.13, 0.055).sc3(1.25, 0.9, 1).at(0, J[B.neck][1] - 0.03, 0.01).disp(0.014, 12, 2), B.chest, 0.06);
  m.part(M.bone(0x8fa3a8), { h: 0.0065, err: 0.0014 }).add(skull(1.06).at(0, hy - 0.02, -0.035), B.head); m.part(M.bone(0x8fa3a8), { h: 0.0065, err: 0.0014 }).add(mandible(1.06).at(0, hy - 0.03, -0.035), B.jaw);
  const e = m.part(M.glow(0x9ff0ff, 4), { h: 0.005, err: 0.001 }); for (const q of [-1, 1]) e.add(sph(0.011).at(q * 0.032, hy - 0.018, -0.102), B.head);
  const hd = m.part(M.bone(0x8fa3a8), { h: 0.0065, k: 0.006, err: 0.0014 }); for (const d of SIDES) putHand(hd, J, d, openHand(1.25, 0.09));
  cape(m, J, robe, { w0: 0.4, w1: 0.2, y0: 0.35, z: 0.13, rag: 0.3, seed: 90, folds: 26 });
  return m;
}
const sheetSleeve = () => turned([[0.12, -0.26], [0.085, -0.08], [0.05, 0.08], [0.042, 0.14]]).tweak((x, y, z) => Math.sin(Math.atan2(z, x) * 5) * 0.008 + (y < -0.1 ? Math.max(0, noise3(Math.atan2(z, x) * 3, 1, 1)) * 0.06 : 0));

function ringer(): Model {
  const m = new Model(), J = RIGS.ringer, s = 1.85, c = J[B.chest], h = J[B.hips];
  m.aoScale = 1.6;
  const p = m.part(M.skin(0x6b5348, 0.45), { h: 0.017, k: 0.07, err: 0.0045 });
  p.add(ell(0.36, 0.26, 0.3).at(0, h[1] + 0.04, 0.0), B.hips).add(ell(0.37, 0.27, 0.33).at(0, J[B.spine][1] + 0.02, -0.03), B.spine, 0.1).add(ell(0.46, 0.33, 0.3).at(0, c[1] + 0.1, 0.02), B.chest, 0.12);
  for (const q of [-1, 1]) p.add(ell(0.2, 0.13, 0.1).rz(q * 0.2).at(q * 0.18, c[1] + 0.13, -0.2), B.chest, 0.05).add(cap([q * 0.08, J[B.neck][1] + 0.02, 0.06], [q * 0.42, J[B.neck][1] - 0.03, 0.04], 0.13, 0.13), B.chest, 0.12);
  p.add(cap(J[B.neck], J[B.head], 0.15, 0.13), B.neck, 0.06);
  for (const d of SIDES) {
    p.add(sph(0.2).at(...J[d.arm]), d.arm, 0.08).add(cap(J[d.arm], J[d.fore], 0.155, 0.115), d.arm, 0.06).add(cap(J[d.fore], J[d.hand], 0.13, 0.082), d.fore, 0.05).add(ell(0.135, 0.17, 0.135).at(...L3(J[d.fore], J[d.hand], 0.28)), d.fore, 0.06);
    putHand(p, J, d, fist(2.25));
    p.add(cap(J[d.thigh], J[d.shin], 0.2, 0.14), d.thigh, 0.06).add(cap(J[d.shin], J[d.foot], 0.14, 0.09), d.shin, 0.05);
  }
  boots(m.part(M.leather(0x24170f), { h: 0.018, k: 0.04, err: 0.005 }), J, 1.95, 0.5);
  // the bell that swallowed his head
  const hy = J[B.head][1] + 0.12;
  const bell = m.part(M.gold(0x6e5226), { h: 0.012, k: 0.01, err: 0.0026 });
  bell.add(lathe([[0.285, -0.24], [0.31, -0.235], [0.255, -0.12], [0.215, 0.05], [0.19, 0.17], [0.12, 0.235], [0.0, 0.25], [0.0, 0.225], [0.105, 0.21], [0.165, 0.15], [0.19, 0.04], [0.23, -0.13]], 0.006).at(0, hy, -0.02).tweak((x, y, z) => { const a = Math.atan2(z, x); return Math.max(0, 0.03 - Math.abs(a + 1.35 + 0.18 * Math.sin((y - hy) * 24) + (y - hy) * 0.6)) * (y < hy + 0.12 ? 1.1 : 0); }), B.head);
  for (const y of [-0.19, 0.06, 0.13]) bell.add(tor(y < -0.1 ? 0.29 : y < 0.1 ? 0.216 : 0.203, 0.009).at(0, hy + y, -0.02), B.head);
  bell.add(tor(0.06, 0.02).rx(Math.PI / 2).at(0, hy + 0.29, -0.02), B.head);
  m.part(M.glow(0xff6a1a, 3), { h: 0.014, err: 0.003 }).add(ell(0.17, 0.2, 0.17).at(0, hy - 0.02, -0.02), B.head);
  // apron, belts, chains
  const fz = (q: number) => (x: number, y: number) => q * (0.33 + (h[1] - y) * 0.12 + Math.sin(x * 18) * 0.014 - x * x * 0.8);
  m.part(M.leather(0x2b1a10), { h: 0.02, k: 0, err: 0.005 }).add(sheet(h[1] - 0.85, h[1] + 0.12, 0.29, 0.27, fz(-1), 0.016, 0.14, 100), B.skirtF).add(sheet(h[1] - 0.75, h[1] + 0.12, 0.33, 0.29, fz(1), 0.016, 0.16, 107), B.skirtB);
  const ir = m.part(M.metal(0x46403c, 0.9), { h: 0.0125, k: 0.004, err: 0.003 });
  ir.add(skirt(h[1] + 0.06, h[1] + 0.15, [0.37, 0.32], [0.38, 0.33], 0.02), B.hips);
  const links = (n: number, fn: (t: number) => P3, bone: (t: number) => number, r = 0.036) => { for (let i = 0; i < n; i++) { const t = i / (n - 1), a = fn(t), b = t < 0.5 ? fn(t + 0.02) : L3(fn(t - 0.02), a, 2); ir.add(place(tor(r, 0.0105).sc3(0.72, 1, 1.15).rx(i % 2 ? Math.PI / 2 : 0).ry(0), a, i % 2 ? cross(norm(sub(b, a)), [0, 1, 0.01]) : [0, 0.3, -1]), bone(t), 0.001); } };
  links(26, (t) => { const a = -2.4 + t * 4.8; return [Math.sin(a) * 0.47 * (1 - 0.1 * t), c[1] + 0.26 - Math.cos(a * 0.5) * 0.36, -Math.cos(a) * 0.33 - 0.01]; }, () => B.chest);
  for (const d of SIDES) for (let i = 0; i < 4; i++) ir.add(place(tor(0.122 - i * 0.008, 0.016), L3(J[d.fore], J[d.hand], 0.42 + i * 0.15), dirOf(J, d.fore, d.hand)), d.fore, 0.001);
  ir.add(place(ell(0.25, 0.2, 0.26).shell(0.014).sub(box(0.6, 0.6, 0.6).at(0, -0.6, 0)), J[B.armL], [-0.4, 0.9, 0]), B.armL);
  for (let i = 0; i < 4; i++) ir.add(cap([J[B.armL][0] - 0.05 - i * 0.05, J[B.armL][1] + 0.2 - i * 0.03, 0.04 - i * 0.02], [J[B.armL][0] - 0.1 - i * 0.09, J[B.armL][1] + 0.4 - i * 0.06, 0.05 - i * 0.03], 0.03, 0.002), B.armL, 0.01);
  void s; void cyl;
  return m;
}

/** first-person hand and forearm, modelled at the origin. Forearm runs from the wrist towards +z. */
function fpHand(cls: string): Model {
  const m = new Model();
  const o = { h: 0.0045, k: 0.008, err: 0.0009 };
  if (cls === 'warden') { m.part(M.metal(0x5d6069, 0.35), o).add(fist(1.12)); const p = m.part(M.metal(0x6b6e77, 0.25), { h: 0.0045, k: 0.002, err: 0.0009 }); for (let i = 0; i < 4; i++) p.add(ell(0.013, 0.0125, 0.016).at(0.034, 0.036 - i * 0.024, -0.09)); p.add(ell(0.03, 0.05, 0.036).at(0.034, 0, -0.05).shell(0.004).int(box(0.03, 0.06, 0.05).at(0.06, 0, -0.05), 0.002)); }
  else if (cls === 'reaver') { m.part(M.skin(0x84614c, 0.3), o).add(fist(1.16)); m.part(M.leather(0x38200f), o).add(box(0.012, 0.05, 0.02, 0.006).at(0.036, 0, -0.045)).add(cyl(0.04, 0.012, 0.005).rx(Math.PI / 2).at(0.006, 0, 0.002)); }
  else if (cls === 'shade') { m.part(M.leather(0x231c20), o).add(fist(1.02)); m.part(M.metal(0x7d8088, 0.2), o).add(box(0.006, 0.036, 0.016, 0.004).at(0.044, 0, -0.06)); }
  else if (cls === 'hexer') { m.part(M.skin(0x6b4d41, 0), o).add(fist(0.96)); const g = m.part(M.gold(0xa8792c), { h: 0.0035, k: 0.001, err: 0.0007 }); g.add(tor(0.0135, 0.003).rz(Math.PI / 2).at(-0.006, 0.0095, -0.096)).add(tor(0.0135, 0.003).rz(Math.PI / 2).at(-0.006, -0.0118, -0.094)); m.part(M.glow(0xff7a22, 1.2), { h: 0.0035, err: 0.0007 }).add(sph(0.0055).at(-0.006, 0.0095, -0.112)); }
  else { m.part(M.leather(0x4a2f1c), o).add(fist(1.03)); m.part(M.leather(0x2c1a10), o).add(cyl(0.037, 0.008, 0.004).rx(Math.PI / 2).at(0.004, 0, 0.0)); }
  return m;
}
function fpArm(cls: string): Model {
  const m = new Model(), o = { h: 0.006, k: 0.01, err: 0.0012 }, L = 0.42;
  const along = (pts: P2[]) => turned(pts).rx(Math.PI / 2);
  if (cls === 'warden') { m.part(M.cloth(0x1d1a1c, 0.4), o).add(cap([0, 0, 0.02], [0, 0, L], 0.042, 0.056)); m.part(M.metal(0x5d6069, 0.35), { h: 0.005, k: 0.003, err: 0.001 }).add(along([[0.045, 0.005], [0.049, 0.05], [0.062, 0.15], [0.075, 0.19], [0.068, 0.194]])).add(along([[0.055, 0.2], [0.062, 0.21], [0.066, 0.3], [0.06, 0.31]])); m.part(M.gold(0x9c7434), { h: 0.0045, err: 0.0009 }).add(tor(0.0755, 0.0045).rx(Math.PI / 2).at(0, 0, 0.189)).add(tor(0.047, 0.004).rx(Math.PI / 2).at(0, 0, 0.012)); }
  else if (cls === 'reaver') { m.part(M.skin(0x84614c, 0.2), o).add(cap([0, 0, 0], [0, 0, L], 0.036, 0.062)).add(ell(0.058, 0.055, 0.09).at(0.004, 0, 0.22), 0, 0.03); m.part(M.leather(0x38200f), o).add(along([[0.043, 0.04], [0.05, 0.05], [0.062, 0.18], [0.057, 0.19]])); const s = m.part(M.metal(0x4e4a48, 0.7), { h: 0.005, k: 0.002, err: 0.001 }); for (let i = 0; i < 3; i++) s.add(tor(0.05 + i * 0.0045, 0.005).rx(Math.PI / 2).at(0, 0, 0.066 + i * 0.048)); }
  else if (cls === 'shade') { m.part(M.cloth(0x141519, 0.3), o).add(cap([0, 0, 0.02], [0, 0, L], 0.034, 0.047)); m.part(M.leather(0x231c20), o).add(along([[0.036, 0.0], [0.04, 0.05], [0.05, 0.17], [0.045, 0.18]])); const s = m.part(M.leather(0x4a2f1c), { h: 0.0045, err: 0.0009 }); for (let i = 0; i < 4; i++) s.add(tor(0.041 + i * 0.003, 0.0038).rx(Math.PI / 2 + 0.12).at(0, 0, 0.03 + i * 0.038)); }
  else if (cls === 'hexer') { m.part(M.skin(0x6b4d41, 0), o).add(cap([0, 0, 0], [0, 0, L], 0.029, 0.045)); m.part(M.cloth(0x6a2c22, 0.55), { h: 0.0055, k: 0.01, err: 0.0012 }).add(along([[0.0, 0.052], [0.07, 0.052], [0.084, 0.06], [0.075, 0.12], [0.068, 0.3], [0.066, L], [0, L]]).tweak((x, y, z) => Math.sin(Math.atan2(y, x) * 5 + z * 14) * 0.0042 + Math.sin(z * 46 + Math.atan2(y, x) * 2) * 0.0024).sub(along([[0.0, 0.03], [0.07, 0.03], [0.066, 0.085], [0, 0.095]]), 0.006)); m.part(M.gold(0xa8792c), { h: 0.0045, err: 0.0009 }).add(tor(0.086, 0.004).rx(Math.PI / 2).at(0, 0, 0.062)).add(tor(0.032, 0.0045).rx(Math.PI / 2).at(0, 0, 0.02)); }
  else { m.part(M.leather(0x2c2520), o).add(cap([0, 0, 0.05], [0, 0, L], 0.045, 0.055).disp(0.004, 22, 2)); m.part(M.leather(0x45291a), o).add(along([[0.036, 0.0], [0.043, 0.03], [0.053, 0.09], [0.05, 0.095]])).add(along([[0.055, 0.12], [0.058, 0.13], [0.058, 0.16], [0.055, 0.17]])); m.part(M.gold(0x86672f), { h: 0.0045, err: 0.0009 }).add(box(0.012, 0.004, 0.014, 0.002).at(0, 0.059, 0.145)); }
  return m;
}
void blade;
export const CHARACTERS: Record<string, () => Model> = {
  warden, reaver, shade, hexer, hunter, skeleton: () => skeleton(false), archer: () => skeleton(true), ghoul, cultist, knight, wraith, ringer,
};
export const FP: Record<string, () => Model> = Object.fromEntries(['warden', 'reaver', 'shade', 'hexer', 'hunter'].flatMap((c) => [['fph_' + c, () => fpHand(c)], ['fpa_' + c, () => fpArm(c)]]));
