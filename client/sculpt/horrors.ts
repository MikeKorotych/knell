/** The second wave of the dungeon's dwellers: elites, champions and two more lords of the arena. */
import { B, P3, RIGS, Rig } from '../anim/rig';
import { M, Model, Part } from './mesh';
import { P2, S, blade, box, cap, cyl, ell, ext, lathe, noise3, skirt, sph, tor, tube, turned } from './sdf';
import { L3, SIDES, arms, bonesBody, boots, cape, dirOf, fist, girdle, hood, legs, mandible, openHand, place, putHand, sheet, skull, sub, torso } from './characters';

const eyes = (m: Model, c: number, power: number, r: number, dx: number, y: number, z: number) => { const e = m.part(M.glow(c, power), { h: Math.max(0.0042, r * 0.55), err: 0.001 }); for (const q of [-1, 1]) e.add(sph(r).at(q * dx, y, z), B.head); return e; };
const halves = (w: S, z0 = 0): [S, S] => { const h = (s: number) => new S((x, y, z) => Math.max(w.f(x, y, z), -s * (z - z0)), w.b); return [h(-1), h(1)]; };
/** a hem torn by noise */
const torn = (w: S, y: number, amp: number, seed: number) => new S((x, yy, z) => Math.max(w.f(x, yy, z), y + amp * noise3(Math.atan2(z, x) * 3.2, seed, 1) - yy), w.b);
const fold = (h: number, base: number, s: number, amp = 0.01, f = 44) => (x: number, y: number) => s * (base + (h - y) * 0.09 + Math.sin(x * f) * amp);

/** the wall of the dead: rusted plate over bones, the rest is his shield */
function shield(): Model {
  const m = new Model(), J = RIGS.shield, c = J[B.chest], h = J[B.hips], bn = M.bone(0x93835f), hy = J[B.head][1] + 0.068;
  bonesBody(m, J, bn, 1.08);
  m.part(bn, { h: 0.0062, k: 0.004, err: 0.0013 }).add(skull(1.12).at(0, hy, -0.005), B.head); m.part(bn, { h: 0.0062, k: 0.004, err: 0.0013 }).add(mandible(1.12).at(0, hy, -0.005), B.jaw);
  eyes(m, 0xffa23a, 3, 0.0088, 0.034, hy + 0.002, -0.075);
  const st = m.part(M.metal(0x4c4d50, 0.95), { h: 0.009, k: 0.006, err: 0.002 });
  st.add(lathe([[0, 0.106], [0.06, 0.098], [0.108, 0.045], [0.12, 0.004], [0.205, -0.034], [0.208, -0.027], [0.126, 0.014], [0.115, 0.052], [0.066, 0.108], [0, 0.117]], 0.003).at(0, hy + 0.058, 0.006), B.head).add(cap([0, hy + 0.16, -0.09], [0, hy + 0.165, 0.09], 0.011), B.head, 0.02);
  st.add(ell(0.205, 0.2, 0.158).shell(0.007).int(box(0.26, 0.165, 0.26, 0.03).at(0, 0, 0), 0.012).tweak((x, y, z) => (z < 0 ? -0.014 * Math.exp(-(x * x) / 0.0014) : 0) + noise3(x * 20, y * 20, z * 20) * 0.004).at(0, c[1] + 0.045, 0), B.chest);
  st.add(lathe([[0.075, 0], [0.135, -0.05], [0.142, -0.044], [0.088, 0.012], [0.082, 0.06], [0.074, 0.058]]).at(0, J[B.neck][1] + 0.005, 0), B.chest, 0.004);
  for (let i = 0; i < 3; i++) st.add(skirt(h[1] - 0.05 - i * 0.052, h[1] + 0.045 - i * 0.05, [0.14, 0.12], [0.168 + i * 0.012, 0.146 + i * 0.012], 0.007), B.hips, 0.002);
  for (const d of SIDES) {
    const u = dirOf(J, d.arm, d.fore), out: P3 = [-u[0], -u[1], -u[2]];
    for (const [t, r, k] of [[-0.03, 0.105, 0.05], [0.16, 0.088, 0.15]] as const) st.add(place(ell(r, r * 0.9, r * 1.06).shell(0.007).sub(box(0.3, 0.3, 0.3).at(0, -0.3 - k * r, 0)), L3(J[d.arm], J[d.fore], t), out), d.arm, 0.002);
    st.add(place(turned([[0.046, -0.08], [0.042, 0], [0.052, 0.07], [0.06, 0.08]]), L3(J[d.fore], J[d.hand], 0.55), out), d.fore, 0.004);
    st.add(cap(L3(J[d.shin], J[d.foot], 0.1), L3(J[d.shin], J[d.foot], 0.86), 0.055, 0.042).shell(0.006).int(box(0.12, 0.5, 0.06).at(J[d.shin][0], 0.3, -0.055), 0.002), d.shin).add(ell(0.045, 0.05, 0.04).at(J[d.shin][0], J[d.shin][1], J[d.shin][2] - 0.025), d.shin, 0.006);
  }
  m.part(M.leather(0x2f2015), { h: 0.009 }).add(skirt(h[1] + 0.025, h[1] + 0.07, [0.13, 0.11], [0.134, 0.114], 0.01), B.hips);
  m.part(M.cloth(0x3d2a16, 1, 0.9), { h: 0.0115, k: 0, err: 0.003 }).add(sheet(h[1] - 0.46, h[1] + 0.03, 0.1, 0.1, fold(h[1], 0.15, -1), 0.006, 0.12, 21), B.skirtF).add(sheet(h[1] - 0.42, h[1] + 0.03, 0.13, 0.11, fold(h[1], 0.15, 1), 0.006, 0.14, 25), B.skirtB);
  return m;
}

/** a corpse blown up with rot, ready to burst */
function bloat(): Model {
  const m = new Model(), J = RIGS.bloat, c = J[B.chest], h = J[B.hips], p = m.part(M.skin(0x74765a, 0.35), { h: 0.0125, k: 0.05, err: 0.003 });
  p.add(ell(0.27, 0.2, 0.24).at(0, h[1] + 0.02, 0), B.hips).add(ell(0.36, 0.34, 0.34).at(0, J[B.spine][1] + 0.04, -0.07).tweak((x, y, z) => noise3(x * 7, y * 7, z * 7) * 0.018), B.spine, 0.1).add(ell(0.27, 0.22, 0.2).at(0, c[1] + 0.07, 0.01), B.chest, 0.12);
  for (const q of [-1, 1]) p.add(ell(0.13, 0.1, 0.09).at(q * 0.13, c[1] + 0.05, -0.15), B.chest, 0.05);
  p.add(cap(J[B.neck], J[B.head], 0.1, 0.085), B.neck, 0.08);
  const hy = J[B.head][1] + 0.075;
  p.add(ell(0.088, 0.1, 0.1).at(0, hy + 0.015, 0), B.head, 0.03).add(cap([-0.05, hy + 0.012, -0.075], [0.05, hy + 0.012, -0.075], 0.017), B.head, 0.02).add(ell(0.045, 0.036, 0.04).at(0.05, hy - 0.035, -0.06), B.head, 0.03).add(ell(0.045, 0.036, 0.04).at(-0.05, hy - 0.035, -0.06), B.head, 0.03);
  for (const q of [-1, 1]) p.cut(ell(0.018, 0.014, 0.03).at(q * 0.036, hy - 0.004, -0.097), 0.006);
  p.cut(ell(0.052, 0.034, 0.08).at(0, hy - 0.062, -0.1), 0.01);
  p.add(cap([-0.04, hy - 0.1, -0.04], [0.04, hy - 0.1, -0.04], 0.03).add(cap([0, hy - 0.105, -0.04], [0, hy - 0.115, -0.1], 0.036, 0.026), 0.02), B.jaw, 0.004);
  for (const d of SIDES) {
    p.add(sph(0.115).at(...J[d.arm]), d.arm, 0.08).add(cap(J[d.arm], J[d.fore], 0.092, 0.07), d.arm, 0.05).add(cap(J[d.fore], J[d.hand], 0.078, 0.052), d.fore, 0.04).add(ell(0.082, 0.1, 0.082).at(...L3(J[d.fore], J[d.hand], 0.3)), d.fore, 0.05); putHand(p, J, d, openHand(1.35, 0.03));
    p.add(cap(J[d.thigh], J[d.shin], 0.145, 0.095), d.thigh, 0.06).add(cap(J[d.shin], J[d.foot], 0.1, 0.066), d.shin, 0.05); const f = J[d.foot]; p.add(cap([f[0], 0.045, f[2] + 0.02], [f[0] + d.q * 0.02, 0.038, f[2] - 0.15], 0.052, 0.044), d.foot, 0.03);
  }
  // boils that glow from within, thickest on the belly
  const g = m.part(M.glow(0x9bd82a, 1.7, 0.35), { h: 0.0095, k: 0, err: 0.002 }), sy = J[B.spine][1] + 0.04;
  const at = (a: number, e: number, r: number, bone: number, w = 0.352, hh = 0.33, dz = 0.335, y0 = sy, z0 = -0.07) => g.add(sph(r).at(Math.sin(a) * Math.cos(e) * w, y0 + Math.sin(e) * hh, z0 - Math.cos(a) * Math.cos(e) * dz), bone);
  for (const [a, e, r] of [[0.35, 0.25, 0.052], [-0.55, -0.1, 0.064], [0.9, -0.3, 0.046], [-0.15, -0.55, 0.05], [-1.2, 0.35, 0.05], [1.35, 0.3, 0.056], [0.1, 0.62, 0.036], [0.55, -0.62, 0.032], [-0.85, 0.5, 0.034], [2.3, 0.1, 0.05], [-2.4, 0.3, 0.055], [3.0, -0.1, 0.04]]) at(a, e, r, B.spine);
  g.add(sph(0.04).at(0.17, J[B.neck][1] - 0.01, 0.09), B.chest).add(sph(0.034).at(-0.2, J[B.neck][1] - 0.03, 0.06), B.chest).add(sph(0.028).at(J[B.armR][0] + 0.05, J[B.armR][1] - 0.08, -0.07), B.armR).add(sph(0.026).at(-0.045, hy + 0.09, 0.02), B.head);
  eyes(m, 0xd6ff5a, 2.4, 0.0085, 0.036, hy - 0.004, -0.083);
  // the seam somebody sewed him up with
  const s = m.part(M.leather(0x20140d), { h: 0.0075, k: 0.002, err: 0.0015 }); s.add(tube([[0.02, sy + 0.24, -0.34], [-0.01, sy + 0.05, -0.415], [0.015, sy - 0.2, -0.345]], () => 0.009), B.spine); for (let i = 0; i < 7; i++) { const t = i / 6, y = sy + 0.22 - t * 0.38, z = -0.07 - 0.338 * Math.sqrt(Math.max(0, 1 - ((y - sy) / 0.34) ** 2)) - 0.006; s.add(cap([-0.04, y + 0.012, z + 0.006], [0.045, y - 0.008, z + 0.006], 0.0068), B.spine, 0.002); }
  m.part(M.cloth(0x2a2318, 1, 0.8), { h: 0.0135, k: 0, err: 0.0035 }).add(torn(skirt(h[1] - 0.36, h[1] - 0.02, [0.29, 0.26], [0.27, 0.25], 0.008, 8, 0.014), h[1] - 0.26, 0.1, 5), B.hips);
  m.part(M.metal(0x46403b, 1), { h: 0.0085, k: 0.002, err: 0.002 }).add(tor(0.075, 0.013).at(J[B.handL][0] * 0.95, J[B.handL][1] + 0.05, 0), B.foreL).add(tor(0.075, 0.013).at(J[B.handR][0] * 0.95, J[B.handR][1] + 0.05, 0), B.foreR);
  return m;
}

/** a mourner in a wedding dress, hair afloat, mouth torn open by the scream */
function banshee(): Model {
  const m = new Model(), J = RIGS.banshee, c = J[B.chest], h = J[B.hips], dress = M.cloth(0x6f7a80, 0.55), hy = J[B.head][1] + 0.078, sk = M.skin(0x93a0a2, 0.05);
  const b = m.part(dress, { h: 0.0115, k: 0.045, err: 0.0028 }); b.add(ell(0.13, 0.17, 0.1).at(0, c[1] + 0.02, 0.0), B.chest).add(ell(0.095, 0.15, 0.08).at(0, J[B.spine][1], 0.005), B.spine, 0.06);
  for (const q of [-1, 1]) b.add(ell(0.056, 0.052, 0.045).at(q * 0.055, c[1] + 0.05, -0.075), B.chest, 0.03);
  const [f, k] = halves(torn(skirt(0.08, h[1] + 0.1, [0.1, 0.085], [0.3, 0.34], 0.008, 11, 0.04, 0.1), 0.34, 0.3, 9), 0.04); m.part(dress, { h: 0.0142, k: 0, err: 0.004 }).add(f, B.skirtF, 0).add(k, B.skirtB, 0);
  const p = m.part(sk, { h: 0.0088, k: 0.02, err: 0.0018 }); p.add(cap(J[B.neck], J[B.head], 0.036, 0.036), B.neck).add(cap([-0.12, J[B.neck][1] - 0.045, 0.005], [0.12, J[B.neck][1] - 0.045, 0.005], 0.04), B.chest, 0.04);
  p.add(ell(0.068, 0.092, 0.082).at(0, hy + 0.012, 0), B.head, 0.02).add(cap([-0.034, hy + 0.012, -0.066], [0.034, hy + 0.012, -0.066], 0.013), B.head, 0.015).add(cap([0, hy + 0.0, -0.078], [0, hy - 0.022, -0.088], 0.007, 0.009), B.head, 0.01).add(cap([-0.05, hy - 0.02, -0.035], [0.05, hy - 0.02, -0.035], 0.03), B.head, 0.03);
  for (const q of [-1, 1]) p.cut(ell(0.017, 0.015, 0.03).at(q * 0.029, hy - 0.002, -0.082), 0.008); p.cut(ell(0.026, 0.04, 0.06).at(0, hy - 0.072, -0.07), 0.01);
  p.add(tube([[-0.05, hy - 0.05, -0.01], [-0.032, hy - 0.115, -0.055], [0, hy - 0.128, -0.075], [0.032, hy - 0.115, -0.055], [0.05, hy - 0.05, -0.01]], () => 0.014), B.jaw, 0.004);
  for (const d of SIDES) { p.add(sph(0.042).at(...J[d.arm]), d.arm, 0.03).add(cap(J[d.arm], J[d.fore], 0.032, 0.024), d.arm, 0.03).add(cap(J[d.fore], J[d.hand], 0.026, 0.017), d.fore, 0.02); putHand(p, J, d, openHand(1.12, 0.1)); const sl = m.part(dress, { h: 0.0115, k: 0, err: 0.003 }); sl.add(place(torn(turned([[0.13, -0.3], [0.085, -0.12], [0.045, 0.06], [0.04, 0.12]]).shell(0.006), -0.2, 0.09, 3 + d.q), L3(J[d.fore], J[d.hand], 0.25), sub(J[d.fore], J[d.hand])), d.fore); }
  const g = eyes(m, 0xbff6ff, 4, 0.0095, 0.029, hy - 0.002, -0.066); g.add(ell(0.017, 0.028, 0.02).at(0, hy - 0.07, -0.038), B.head);
  // hair: ropes that hang down the back and drift with the cape bones
  const hair = m.part(M.fur(0x2a3036), { h: 0.0095, k: 0.012, err: 0.0025 }); hair.add(ell(0.08, 0.085, 0.09).at(0, hy + 0.034, 0.016).sub(ell(0.062, 0.1, 0.07).at(0, hy - 0.015, -0.06), 0.012), B.head);
  for (let i = 0; i < 9; i++) { const a = -1.5 + (i / 8) * 3.0, x = Math.sin(a) * 0.076, z = 0.02 + Math.cos(a) * 0.075, l = 0.42 + ((i * 7) % 5) * 0.07, y0 = hy + 0.03; hair.add(tube([[x, y0, z], [x * 1.35, y0 - 0.13, z + 0.035], [x * 1.5, y0 - 0.25, z + 0.06]], (t) => 0.019 - t * 0.004), B.head, 0.012).add(tube([[x * 1.5, y0 - 0.24, z + 0.06], [x * 1.75, y0 - l * 0.75, z + 0.11], [x * 1.5, y0 - l - 0.12, z + 0.13]], (t) => 0.0155 * (1 - t * 0.85)), B.capeA, 0.006); }
  for (const q of [-1, 1]) hair.add(tube([[q * 0.06, hy + 0.05, -0.05], [q * 0.085, hy - 0.08, -0.06], [q * 0.095, hy - 0.24, -0.075], [q * 0.08, hy - 0.4, -0.1]], (t) => 0.015 * (1 - t * 0.7)), B.head, 0.008);
  const gold = m.part(M.gold(0x8c8a6a), { h: 0.0058, k: 0.001, err: 0.0012 }); for (let i = 0; i < 9; i++) { const a = -1.3 + (i / 8) * 2.6; gold.add(cap([Math.sin(a) * 0.078, hy + 0.075, -Math.cos(a) * 0.075 + 0.01], [Math.sin(a) * 0.088, hy + 0.105 + (i % 2) * 0.03, -Math.cos(a) * 0.083 + 0.01], 0.006, 0.0015), B.head); } gold.add(tor(0.08, 0.005).sc3(1, 1, 1.02).at(0, hy + 0.074, 0.01), B.head);
  return m;
}

/** a ram's skull under a cowl, a flock of the dead behind */
function shepherd(): Model {
  const m = new Model(), J = RIGS.shepherd, c = J[B.chest], h = J[B.hips], robe = M.cloth(0x1c261f, 0.95, 0.7), hy = J[B.head][1] + 0.085;
  const b = m.part(robe, { h: 0.012, k: 0.045 }); torso(b, J, 0.16, 0.122, 1.07); girdle(b, J, 0.06);
  for (const d of SIDES) b.add(cap(J[d.arm], J[d.fore], 0.066, 0.058), d.arm).add(place(turned([[0.13, -0.19], [0.095, -0.06], [0.06, 0.08], [0.05, 0.14]]).tweak((x, _y, z) => Math.sin(Math.atan2(z, x) * 6) * 0.006), L3(J[d.fore], J[d.hand], 0.4), sub(J[d.fore], J[d.hand])), d.fore, 0.035);
  const [f, k] = halves(skirt(0.02, h[1] + 0.06, [0.14, 0.118], [0.3, 0.29], 0.01, 9, 0.026)); m.part(robe, { h: 0.0145, k: 0, err: 0.004 }).add(f, B.skirtF, 0).add(k, B.skirtB, 0);
  m.part(M.fur(0x3b3226), { h: 0.0125, k: 0.03, err: 0.003 }).add(tor(0.155, 0.075).sc3(1.24, 0.85, 1.0).at(0, J[B.neck][1] - 0.045, 0.012).disp(0.022, 20, 3), B.chest, 0.05).add(ell(0.21, 0.13, 0.12).at(0, c[1] + 0.14, 0.075).disp(0.02, 18, 3), B.chest, 0.05);
  m.part(M.cloth(0x141a16, 0.8), { h: 0.0098, k: 0.03 }).add(hood(hy, 1.14, 0.05), B.head);
  // ram skull: long muzzle, curled horns
  const bn = m.part(M.bone(0xa1926c), { h: 0.0065, k: 0.012, err: 0.0014 });
  bn.add(ell(0.062, 0.062, 0.068).at(0, hy + 0.02, -0.055), B.head).add(cap([0, hy - 0.005, -0.09], [0, hy - 0.115, -0.19], 0.042, 0.025), B.head, 0.03).add(cap([-0.058, hy + 0.028, -0.08], [0.058, hy + 0.028, -0.08], 0.014), B.head, 0.015); for (const q of [-1, 1]) bn.cut(ell(0.017, 0.016, 0.03).at(q * 0.042, hy + 0.004, -0.1), 0.006).cut(ell(0.006, 0.014, 0.02).at(q * 0.013, hy - 0.115, -0.21), 0.004);
  const horn = m.part(M.bone(0x5a4a33), { h: 0.0075, k: 0.006, err: 0.0018 }); for (const q of [-1, 1]) { const pts: P3[] = []; for (let i = 0; i <= 13; i++) { const t = i / 13, a = 1.9 - t * 6.6, r = 0.145 * (1 - t * 0.55); pts.push([q * (0.075 + t * 0.15), hy + 0.035 + Math.sin(a) * r - 0.05, 0.045 - Math.cos(a) * r]); } horn.add(tube(pts, (t) => 0.036 * (1 - t * 0.86)).tweak((x, y, z) => Math.sin((Math.atan2(y - hy, z) * 24)) * 0.0022 + x * 0), B.head); }
  eyes(m, 0x62ff8a, 3.4, 0.0092, 0.042, hy + 0.004, -0.092);
  const hd = m.part(M.skin(0x55503f, 0.3), { h: 0.0074, k: 0.01 }); putHand(hd, J, SIDES[1], fist(1.05)); putHand(hd, J, SIDES[0], openHand(1.12, 0.06));
  // little skulls and bells on the belt
  const tr = m.part(M.bone(0x8a7a55), { h: 0.0062, k: 0.003, err: 0.0015 }); for (const [x, y, r] of [[-0.13, -0.06, 0.5], [0.05, -0.11, 0.42], [0.15, -0.05, 0.46]] as const) tr.add(skull(r).at(x, h[1] + y, -0.135 + Math.abs(x) * 0.22), B.hips);
  m.part(M.leather(0x35220f), { h: 0.009, k: 0.004 }).add(skirt(h[1] + 0.02, h[1] + 0.06, [0.15, 0.128], [0.154, 0.132], 0.01), B.hips).add(tor(0.175, 0.012).sc3(0.84, 1.6, 0.8).rz(0.72).at(0, c[1] + 0.02, 0), B.chest);
  cape(m, J, M.cloth(0x141a16, 1, 0.9), { w0: 0.42, w1: 0.22, y0: 0.2, z: 0.15, rag: 0.16, seed: 41, folds: 24 });
  return m;
}

/** half beast, half masonry. The wings hang on two spare cape bones so that they can open. */
function gargoyle(): Model {
  const m = new Model(), J = RIGS.gargoyle, c = J[B.chest], h = J[B.hips], st = M.stone(0x6a6762, 0.3), hy = J[B.head][1] + 0.065; m.aoScale = 1.2;
  const p = m.part(st, { h: 0.0115, k: 0.035, err: 0.0026 });
  p.add(ell(0.16, 0.13, 0.125).at(0, h[1] + 0.03, 0), B.hips).add(ell(0.155, 0.15, 0.12).at(0, J[B.spine][1] + 0.02, 0), B.spine, 0.06).add(ell(0.225, 0.185, 0.155).at(0, c[1] + 0.06, 0.012), B.chest, 0.07);
  for (const q of [-1, 1]) { p.add(ell(0.11, 0.075, 0.055).rz(q * 0.2).at(q * 0.095, c[1] + 0.08, -0.115), B.chest, 0.02).add(cap([q * 0.04, J[B.neck][1] + 0.03, 0.03], [q * 0.2, J[B.neck][1] - 0.03, 0.02], 0.065, 0.065), B.chest, 0.06); for (let i = 0; i < 3; i++) p.add(ell(0.04, 0.032, 0.026).at(q * 0.04, c[1] - 0.05 - i * 0.062, -0.115 + i * 0.006), i ? B.spine : B.chest, 0.012); }
  p.add(cap(J[B.neck], J[B.head], 0.085, 0.078), B.neck, 0.05);
  p.add(ell(0.082, 0.085, 0.095).at(0, hy + 0.02, 0), B.head, 0.03).add(cap([0, hy - 0.02, -0.06], [0, hy - 0.035, -0.135], 0.052, 0.04), B.head, 0.03).add(cap([-0.06, hy + 0.03, -0.072], [0.06, hy + 0.03, -0.072], 0.02), B.head, 0.016).add(cap([-0.026, hy - 0.01, -0.155], [0.026, hy - 0.01, -0.155], 0.018), B.head, 0.014);
  for (const q of [-1, 1]) { p.add(tube([[q * 0.05, hy + 0.08, -0.01], [q * 0.09, hy + 0.16, 0.03], [q * 0.085, hy + 0.23, 0.1], [q * 0.05, hy + 0.26, 0.16]], (t) => 0.027 * (1 - t * 0.85)), B.head, 0.02).add(ext([[0, 0], [0.13, 0.075], [0.055, -0.035]], 0.009).sc3(q, 1, 1).at(q * 0.066, hy + 0.012, 0.03), B.head, 0.014).cut(ell(0.017, 0.012, 0.03).at(q * 0.036, hy + 0.006, -0.1), 0.005); p.add(cap([q * 0.028, hy - 0.052, -0.155], [q * 0.03, hy - 0.092, -0.165], 0.0085, 0.002), B.head, 0.003); }
  p.cut(ell(0.044, 0.014, 0.07).at(0, hy - 0.056, -0.12), 0.006); p.add(cap([0, hy - 0.075, -0.04], [0, hy - 0.088, -0.128], 0.042, 0.03), B.jaw, 0.004); for (const q of [-1, 1]) p.add(cap([q * 0.022, hy - 0.07, -0.145], [q * 0.024, hy - 0.036, -0.152], 0.008, 0.002), B.jaw, 0.003);
  for (const d of SIDES) {
    p.add(sph(0.092).at(...J[d.arm]), d.arm, 0.06).add(cap(J[d.arm], J[d.fore], 0.074, 0.054), d.arm, 0.04).add(cap(J[d.fore], J[d.hand], 0.062, 0.042), d.fore, 0.03).add(ell(0.068, 0.09, 0.068).at(...L3(J[d.fore], J[d.hand], 0.28)), d.fore, 0.04).add(place(cap([0, 0, 0.03], [0, 0.03, 0.13], 0.026, 0.003), J[d.fore], dirOf(J, d.arm, d.fore)), d.fore, 0.012); putHand(p, J, d, openHand(1.4, 0.07));
    p.add(cap(J[d.thigh], J[d.shin], 0.105, 0.066), d.thigh, 0.05).add(cap(J[d.shin], J[d.foot], 0.064, 0.044), d.shin, 0.03).add(cap([J[d.shin][0], J[d.shin][1], -0.05], [J[d.shin][0], J[d.shin][1] + 0.05, -0.11], 0.026, 0.004), d.shin, 0.014); const f = J[d.foot]; p.add(cap([f[0], 0.045, f[2] + 0.03], [f[0], 0.036, f[2] - 0.11], 0.05, 0.042), d.foot, 0.02); for (let i = 0; i < 3; i++) p.add(cap([f[0] + (i - 1) * 0.032, 0.034, f[2] - 0.11], [f[0] + (i - 1) * 0.05, 0.014, f[2] - 0.215], 0.022, 0.003), d.foot, 0.01);
  }
  p.add(tube([[0, h[1], 0.1], [0.02, h[1] - 0.18, 0.24], [-0.03, h[1] - 0.4, 0.33], [0.05, h[1] - 0.52, 0.47]], (t) => 0.045 * (1 - t * 0.8)), B.skirtB, 0.02).add(ext([[0, 0.07], [0.055, 0], [0, -0.05], [-0.055, 0]], 0.014).at(0.05, h[1] - 0.53, 0.48), B.skirtB, 0.01);
  // wings: bones of stone with a chipped membrane between them
  const w = m.part(st, { h: 0.0125, k: 0.012, err: 0.0032 }), root = J[B.capeA];
  for (const [q, bone] of [[-1, B.capeB], [1, B.capeC]] as const) {
    const X = (x: number, y: number, z: number): P3 => [q * (0.08 + x), root[1] + 0.03 + y, root[2] + 0.02 + z];
    const tips: P3[] = [X(0.62, 0.5, 0.2), X(0.86, 0.02, 0.26), X(0.7, -0.4, 0.22), X(0.36, -0.56, 0.14)], elbow = X(0.34, 0.4, 0.14);
    w.add(tube([X(0, 0, 0), X(0.16, 0.24, 0.08), elbow], (t) => 0.042 - t * 0.012), bone, 0.02).add(cap(elbow, X(0.36, 0.52, 0.13), 0.016, 0.003), bone, 0.01); tips.forEach((t) => w.add(tube([elbow, L3(L3(elbow, t, 0.5), X(0.75, 0.1, 0.3), 0.12), t], (k) => 0.024 * (1 - k * 0.75)), bone, 0.01));
    const poly: P2[] = [[0.0, 0.0], [0.2, 0.28], [0.34, 0.4], [0.62, 0.5], [0.68, 0.26], [0.86, 0.02], [0.68, -0.1], [0.7, -0.4], [0.5, -0.34], [0.36, -0.56], [0.22, -0.3], [0.02, -0.26]];
    const flat = ext(poly.map(([x, y]) => [q * x, y] as P2), 0.0095, 0.003).tweak((x, y) => Math.max(0, noise3(x * 9, y * 9, 3) - 0.3) * 0.05).warp((x, y, z) => [x, y, z - Math.abs(x) * 0.29 + Math.sin(Math.abs(x) * 12 + y * 3) * 0.012], 0.3); w.add(flat.at(q * 0.08, root[1] + 0.03, root[2] + 0.02), bone, 0.012);
  }
  eyes(m, 0xff8a2a, 2.6, 0.0092, 0.037, hy + 0.006, -0.084);
  m.part(M.metal(0x3d3936, 0.9), { h: 0.009, k: 0.003, err: 0.002 }).add(tor(0.098, 0.016).at(0, J[B.neck][1] + 0.008, 0.0), B.neck).add(tor(0.032, 0.008).rx(Math.PI / 2).at(0, J[B.neck][1] - 0.04, -0.13), B.chest);
  return m;
}

/** the headsman who follows whoever carries the most */
function butcher(): Model {
  const m = new Model(), J = RIGS.butcher, c = J[B.chest], h = J[B.hips], hy = J[B.head][1] + 0.1; m.aoScale = 1.3;
  const p = m.part(M.skin(0x7a5f50, 0.65), { h: 0.0145, k: 0.06, err: 0.0036 });
  p.add(ell(0.27, 0.2, 0.22).at(0, h[1] + 0.04, 0), B.hips).add(ell(0.3, 0.26, 0.27).at(0, J[B.spine][1] + 0.03, -0.045), B.spine, 0.09).add(ell(0.33, 0.25, 0.23).at(0, c[1] + 0.09, 0.015), B.chest, 0.1);
  for (const q of [-1, 1]) p.add(ell(0.155, 0.105, 0.08).rz(q * 0.18).at(q * 0.14, c[1] + 0.1, -0.165), B.chest, 0.035).add(cap([q * 0.05, J[B.neck][1] + 0.05, 0.03], [q * 0.32, J[B.neck][1] - 0.03, 0.02], 0.1, 0.1), B.chest, 0.09);
  p.add(cap(J[B.neck], J[B.head], 0.12, 0.11), B.neck, 0.05);
  for (const d of SIDES) { p.add(sph(0.15).at(...J[d.arm]), d.arm, 0.07).add(cap(J[d.arm], J[d.fore], 0.118, 0.088), d.arm, 0.05).add(cap(J[d.fore], J[d.hand], 0.1, 0.066), d.fore, 0.04).add(ell(0.106, 0.14, 0.106).at(...L3(J[d.fore], J[d.hand], 0.28)), d.fore, 0.05); putHand(p, J, d, fist(1.72)); }
  legs(m.part(M.cloth(0x1d1814, 0.9), { h: 0.0145, k: 0.04, err: 0.0035 }), J, [0.165, 0.115, 0.11, 0.085]);
  boots(m.part(M.leather(0x20150e), { h: 0.0135, k: 0.03, err: 0.0035 }), J, 1.5, 0.5);
  // executioner's hood, a stitched mouth, two holes
  const hd = m.part(M.leather(0x17110f), { h: 0.0105, k: 0.03, err: 0.0024 }); hd.add(ell(0.128, 0.15, 0.142).at(0, hy + 0.015, 0), B.head).add(cap([0, hy + 0.12, 0.02], [0.02, hy + 0.24, 0.1], 0.07, 0.012), B.head, 0.06).add(lathe([[0.1, 0.02], [0.2, -0.1], [0.255, -0.17], [0.262, -0.16], [0.205, -0.085], [0.13, 0.03]], 0.004).tweak((x, _y, z) => Math.sin(Math.atan2(z, x) * 9) * 0.008).at(0, J[B.neck][1] + 0.05, 0), B.chest, 0.02).add(cap([-0.055, hy + 0.028, -0.115], [0.055, hy + 0.028, -0.115], 0.024), B.head, 0.03);
  for (const q of [-1, 1]) hd.cut(ell(0.028, 0.016, 0.05).rz(q * -0.18).at(q * 0.05, hy + 0.0, -0.14), 0.006); const thr = m.part(M.cloth(0x7a5a3a, 0.4), { h: 0.0058, k: 0.001, err: 0.0014 }); thr.add(cap([-0.055, hy - 0.075, -0.123], [0.055, hy - 0.075, -0.123], 0.005), B.head); for (let i = -3; i <= 3; i++) thr.add(cap([i * 0.017, hy - 0.056, -0.129 + Math.abs(i) * 0.003], [i * 0.017 + 0.005, hy - 0.094, -0.121 + Math.abs(i) * 0.003], 0.0046), B.head);
  eyes(m, 0xff2f1c, 3.4, 0.0125, 0.05, hy - 0.001, -0.112);
  // apron stiff with blood, straps, hooks on the belt
  const fz = (x: number, y: number) => -(0.335 + Math.max(-0.05, (h[1] + 0.05 - y)) * 0.06 + Math.sin(x * 20) * 0.01 - x * x * 1.0) + Math.max(0, y - c[1]) * 0.28; const ap = m.part(M.skin(0x4a2a1c, 1.5), { h: 0.0145, k: 0, err: 0.0036 }); ap.add(sheet(h[1] - 0.62, h[1] + 0.1, 0.25, 0.25, fz, 0.012, 0.07, 61), B.skirtF); ap.add(sheet(h[1] + 0.07, c[1] + 0.12, 0.25, 0.14, fz, 0.012, 0.02, 63), B.chest);
  const le = m.part(M.leather(0x2c1a10), { h: 0.0125, k: 0.004, err: 0.003 }); le.add(skirt(h[1] + 0.03, h[1] + 0.12, [0.3, 0.27], [0.315, 0.29], 0.016), B.hips); for (const q of [-1, 1]) le.add(tube([[q * 0.13, c[1] + 0.12, -0.24], [q * 0.17, J[B.neck][1] + 0.05, -0.05], [q * 0.16, J[B.neck][1] + 0.03, 0.12], [q * -0.1, c[1] - 0.05, 0.25], [q * -0.2, h[1] + 0.1, 0.24]], () => 0.022), B.chest, 0.004);
  const ir = m.part(M.metal(0x4b4541, 0.9), { h: 0.0105, k: 0.003, err: 0.0026 }); ir.add(cyl(0.055, 0.012).rx(Math.PI / 2).at(0, h[1] + 0.075, -0.315), B.hips); for (const [x, z] of [[-0.24, -0.2], [0.25, -0.18], [0.28, 0.02]] as const) ir.add(tube([[x, h[1] + 0.05, z], [x, h[1] - 0.1, z - 0.02], [x + 0.04, h[1] - 0.18, z - 0.02], [x + 0.08, h[1] - 0.13, z - 0.02]], (t) => 0.013 * (1 - t * 0.6)), B.hips);
  ir.add(place(ell(0.19, 0.15, 0.2).shell(0.012).sub(box(0.5, 0.5, 0.5).at(0, -0.5, 0)), J[B.armR], [0.45, 0.88, 0]), B.armR); for (let i = 0; i < 3; i++) ir.add(cap([J[B.armR][0] + 0.03 + i * 0.05, J[B.armR][1] + 0.15 - i * 0.025, 0.02], [J[B.armR][0] + 0.07 + i * 0.1, J[B.armR][1] + 0.31 - i * 0.05, 0.03], 0.026, 0.002), B.armR, 0.01);
  for (const d of SIDES) for (let i = 0; i < 2; i++) ir.add(place(tor(0.09 - i * 0.008, 0.013), L3(J[d.fore], J[d.hand], 0.6 + i * 0.2), dirOf(J, d.fore, d.hand)), d.fore, 0.001);
  return m;
}

/** she burned with her convent and has not stopped */
function abbess(): Model {
  const m = new Model(), J = RIGS.abbess, s = 1.62, c = J[B.chest], h = J[B.hips], ash = M.cloth(0x48423f, 0.6), blk = M.cloth(0x141112, 0.4), hy = J[B.head][1] + 0.12; m.aoScale = 1.4;
  const b = m.part(ash, { h: 0.016, k: 0.06, err: 0.004 }); torso(b, J, 0.23, 0.17, s * 0.98); girdle(b, J, 0.085);
  for (const d of SIDES) b.add(cap(J[d.arm], J[d.fore], 0.09, 0.075), d.arm, 0.04).add(place(torn(turned([[0.24, -0.42], [0.17, -0.18], [0.09, 0.1], [0.075, 0.2]]).tweak((x, _y, z) => Math.sin(Math.atan2(z, x) * 7) * 0.012), -0.36, 0.06, 5 + d.q), L3(J[d.fore], J[d.hand], 0.35), sub(J[d.fore], J[d.hand])), d.fore, 0.04);
  const [f, k] = halves(torn(skirt(0.02, h[1] + 0.16, [0.18, 0.15], [0.52, 0.56], 0.013, 12, 0.045, 0.16), 0.2, 0.16, 7), 0.04); m.part(ash, { h: 0.0195, k: 0, err: 0.006 }).add(f, B.skirtF, 0).add(k, B.skirtB, 0);
  // black scapular with a gold hem, embers burning along the seams
  const zf = (x: number, y: number) => -(0.19 + Math.max(0, h[1] + 0.05 - y) * 0.235 + Math.sin(x * 24) * 0.008 - x * x * 0.8); m.part(blk, { h: 0.0165, k: 0, err: 0.0045 }).add(sheet(0.24, h[1] + 0.05, 0.19, 0.13, zf, 0.01, 0.06, 71), B.skirtF).add(sheet(h[1] + 0.03, J[B.neck][1] - 0.05, 0.13, 0.15, (x, y) => -(0.185 + Math.sin(x * 24) * 0.005 - x * x * 1.2) + Math.max(0, y - c[1]) * 0.1, 0.01, 0.0, 73), B.chest);
  const em = m.part(M.glow(0xff5a12, 2.6), { h: 0.0105, k: 0, err: 0.0022 }); for (let i = 0; i < 26; i++) { const a = i * 2.399, y = 0.24 + ((i * 37) % 60) * 0.014, r = 0.5 - (y / (h[1] + 0.16)) * 0.3; em.add(ell(0.014, 0.03 + (i % 3) * 0.012, 0.014).at(Math.sin(a) * r, y, 0.08 - Math.cos(a) * r * 0.98), Math.cos(a) > 0 ? B.skirtF : B.skirtB); }
  // wimple and veil
  m.part(M.cloth(0x8a8075, 0.7), { h: 0.0125, k: 0.03, err: 0.003 }).add(ell(0.125, 0.16, 0.135).at(0, hy + 0.01, 0.01).sub(ell(0.088, 0.115, 0.1).at(0, hy - 0.005, -0.1), 0.012), B.head).add(lathe([[0.1, 0.04], [0.2, -0.09], [0.27, -0.15], [0.275, -0.14], [0.205, -0.075], [0.12, 0.05]], 0.004).tweak((x, _y, z) => Math.sin(Math.atan2(z, x) * 11) * 0.007).at(0, J[B.neck][1] + 0.05, 0), B.chest, 0.02);
  cape(m, J, blk, { w0: 0.62, w1: 0.27, y0: 0.3, z: 0.24, rag: 0.24, seed: 77, folds: 20 }); m.part(blk, { h: 0.0135, k: 0.03, err: 0.0035 }).add(ell(0.15, 0.17, 0.155).at(0, hy + 0.035, 0.03).sub(ell(0.13, 0.19, 0.16).at(0, hy - 0.02, -0.085), 0.02), B.head).add(tube([[0.0, hy + 0.1, 0.12], [0, hy - 0.12, 0.2], [0, hy - 0.42, 0.25]], (t) => 0.13 - t * 0.03).sc3(1, 1, 1), B.head, 0.06);
  // the face: charred skull behind a gold blindfold
  const bn = m.part(M.bone(0x57463a), { h: 0.0088, k: 0.006, err: 0.002 }); bn.add(skull(1.42).at(0, hy - 0.03, -0.028), B.head); m.part(M.bone(0x57463a), { h: 0.0088, k: 0.006, err: 0.002 }).add(mandible(1.42).at(0, hy - 0.035, -0.028), B.jaw);
  const g = m.part(M.gold(0xb8862f), { h: 0.0095, k: 0.003, err: 0.002 }); g.add(box(0.11, 0.024, 0.012, 0.005).at(0, hy - 0.012, -0.155).warp((x, y, z) => [x, y, z - x * x * 3.2], 0.1), B.head);
  for (const q of [-1, 1]) em.add(tube([[q * 0.045, hy - 0.03, -0.165], [q * 0.05, hy - 0.09, -0.142], [q * 0.042, hy - 0.16, -0.13]], (t) => 0.0085 * (1 - t * 0.5)), B.head);
  // halo of swords behind the head
  const R = 0.36, oy = hy + 0.06, oz = 0.13; g.add(tor(R * 0.72, 0.014).rx(Math.PI / 2).at(0, oy, oz), B.head).add(tor(R * 0.6, 0.007).rx(Math.PI / 2).at(0, oy, oz), B.head); for (let i = 0; i < 15; i++) { const a = -2.35 + (i / 14) * 4.7, l = i % 2 ? 0.13 : 0.24; g.add(cap([Math.sin(a) * R * 0.7, oy + Math.cos(a) * R * 0.7, oz], [Math.sin(a) * (R * 0.75 + l), oy + Math.cos(a) * (R * 0.75 + l), oz], 0.013, 0.002), B.head, 0.004); }
  em.add(tor(R * 0.66, 0.006).rx(Math.PI / 2).at(0, oy, oz - 0.004), B.head);
  const hd = m.part(M.bone(0x4a3a31), { h: 0.009, k: 0.008, err: 0.002 }); putHand(hd, J, SIDES[1], fist(1.6)); putHand(hd, J, SIDES[0], openHand(1.75, 0.08));
  g.add(box(0.022, 0.12, 0.012, 0.004).at(0, c[1] - 0.05, -0.215), B.chest).add(box(0.07, 0.02, 0.012, 0.004).at(0, c[1] - 0.01, -0.215), B.chest).add(skirt(h[1] + 0.13, h[1] + 0.18, [0.19, 0.16], [0.195, 0.165], 0.012), B.spine); for (let i = 0; i < 18; i++) { const a = -1.1 + (i / 17) * 2.2; g.add(sph(0.0125).at(Math.sin(a) * 0.17, c[1] + 0.18 - Math.cos(a) * 0.15, -0.16 - Math.cos(a) * 0.04), B.chest); }
  return m;
}

/** drowned in his own hall; the water has kept the crown and eaten the name */
function king(): Model {
  const m = new Model(), J = RIGS.king, s = 1.75, c = J[B.chest], h = J[B.hips], steel = M.metal(0x3c4b4c, 0.55, 0.32), brass = M.gold(0x7d7a45), hy = J[B.head][1] + 0.13; m.aoScale = 1.5;
  const und = m.part(M.cloth(0x0d1211, 0.3), { h: 0.02, k: 0.04, err: 0.0045 }); torso(und, J, 0.3, 0.22, s); arms(und, J, [0.115, 0.09, 0.088, 0.07]); legs(und, J, [0.15, 0.108, 0.104, 0.08]);
  const pl = m.part(steel, { h: 0.0145, k: 0.025, err: 0.0034 });
  pl.add(ell(0.37, 0.34, 0.285).at(0, c[1] + 0.09, -0.006).tweak((x, y, z) => (z < 0 ? -0.024 * Math.exp(-(x * x) / 0.004) + Math.abs(Math.sin(y * 24 + Math.abs(x) * 9)) * 0.008 : 0)).int(box(0.42, 0.3, 0.42, 0.06).at(0, c[1] + 0.08, 0), 0.03), B.chest);
  for (let i = 0; i < 4; i++) pl.add(skirt(h[1] - 0.09 - i * 0.085, h[1] + 0.09 - i * 0.085, [0.27, 0.225], [0.325 + i * 0.02, 0.28 + i * 0.02], 0.013, 9, 0.006), i ? B.hips : B.spine, 0.002);
  pl.add(lathe([[0.125, 0], [0.23, -0.085], [0.245, -0.07], [0.165, 0.03], [0.185, 0.17], [0.165, 0.17]]).at(0, J[B.neck][1] + 0.01, 0.015), B.chest, 0.004);
  for (const d of SIDES) {
    const a = J[d.arm], u = dirOf(J, d.arm, d.fore), out: P3 = [-u[0], -u[1], -u[2]], lam = (t: number, r: number, k: number) => place(ell(r, r * 0.95, r * 1.08).shell(0.012).sub(box(0.6, 0.6, 0.6).at(0, -0.6 - k * r, 0)), L3(a, J[d.fore], t), out);
    pl.add(lam(-0.08, 0.225, 0.08), d.arm, 0.002).add(lam(0.12, 0.185, 0.18), d.arm, 0.002).add(lam(0.3, 0.152, 0.25), d.arm, 0.002);
    // coral grown out of the shoulders
    for (let i = 0; i < 5; i++) { const w = i * 1.9, x = a[0] + d.q * (0.03 + (i % 3) * 0.07), z = Math.cos(w) * 0.09; pl.add(tube([[x, a[1] + 0.17, z], [x + d.q * 0.03, a[1] + 0.27 + (i % 2) * 0.05, z + 0.02], [x + d.q * (0.02 + 0.05 * (i % 2)), a[1] + 0.36 + (i % 3) * 0.05, z + 0.05]], (t) => 0.024 * (1 - t * 0.7)), d.arm, 0.012); }
    pl.add(place(ell(0.112, 0.09, 0.12), J[d.fore], u), d.fore, 0.006).add(place(turned([[0.088, -0.16], [0.08, -0.03], [0.105, 0.13], [0.142, 0.2], [0.13, 0.21]]), L3(J[d.fore], J[d.hand], 0.6), out), d.fore, 0.004);
    pl.add(cap(L3(J[d.thigh], J[d.shin], 0.12), L3(J[d.thigh], J[d.shin], 0.8), 0.172, 0.13), d.thigh, 0.01).add(ell(0.118, 0.125, 0.13).at(J[d.shin][0], J[d.shin][1], J[d.shin][2] - 0.03), d.shin, 0.006).add(cap(L3(J[d.shin], J[d.foot], 0.15), L3(J[d.shin], J[d.foot], 0.92), 0.124, 0.095), d.shin, 0.01); putHand(pl, J, d, fist(2.0));
  }
  boots(pl, J, 1.9, 0.12);
  // a drowned face under the crown that grew into it
  const bn = m.part(M.bone(0x74806f), { h: 0.0098, k: 0.008, err: 0.0022 }); bn.add(skull(1.62).at(0, hy - 0.02, -0.03), B.head); m.part(M.bone(0x74806f), { h: 0.0098, k: 0.008, err: 0.0022 }).add(mandible(1.62).at(0, hy - 0.025, -0.03), B.jaw);
  const cr = m.part(brass, { h: 0.0108, k: 0.006, err: 0.0024 }); cr.add(cyl(0.152, 0.036, 0.004).sub(cyl(0.136, 0.2)).at(0, hy + 0.115, -0.005), B.head); for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283, l = [0.2, 0.1, 0.15, 0.08, 0.24][i % 5]; cr.add(tube([[Math.sin(a) * 0.145, hy + 0.13, -Math.cos(a) * 0.145], [Math.sin(a) * 0.165, hy + 0.15 + l * 0.6, -Math.cos(a) * 0.165], [Math.sin(a) * 0.155, hy + 0.15 + l, -Math.cos(a) * 0.155]], (t) => 0.021 * (1 - t * 0.85)), B.head, 0.01); }
  const g = m.part(M.glow(0x3fe6d8, 3.6), { h: 0.0098, k: 0, err: 0.0022 }); for (const q of [-1, 1]) g.add(sph(0.0165).at(q * 0.05, hy - 0.016, -0.142), B.head); for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + 0.3; g.add(sph(0.0155).at(Math.sin(a) * 0.156, hy + 0.115, -Math.cos(a) * 0.156), B.head); }
  // water still runs through the cracks of the breastplate
  g.add(tube([[-0.02, c[1] + 0.22, -0.262], [0.03, c[1] + 0.1, -0.305], [-0.025, c[1] - 0.02, -0.3], [0.02, c[1] - 0.14, -0.27]], (t) => 0.0105 * (1 - t * 0.4)), B.chest).add(tube([[0.03, c[1] + 0.1, -0.305], [0.13, c[1] + 0.04, -0.285], [0.17, c[1] - 0.06, -0.25]], (t) => 0.008 * (1 - t * 0.6)), B.chest);
  // a beard of weed, a rotten surcoat and mantle
  const wd = m.part(M.fur(0x24352a), { h: 0.0115, k: 0.012, err: 0.003 }); for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.026; wd.add(tube([[x, hy - 0.13, -0.13 + Math.abs(x) * 0.5], [x * 1.3, hy - 0.26, -0.2], [x * 1.5 + Math.sin(i * 2) * 0.02, hy - 0.4 - ((i * 5) % 4) * 0.045, -0.25]], (t) => 0.02 * (1 - t * 0.75)), B.jaw, 0.006); } wd.add(tor(0.26, 0.085).sc3(1.22, 0.8, 0.95).at(0, J[B.neck][1] - 0.06, 0.03).disp(0.028, 14, 3), B.chest, 0.05);
  const fz = (q: number) => (x: number, y: number) => q * (0.3 + (h[1] - y) * 0.1 + Math.sin(x * 24) * 0.014 - x * x * 0.8); m.part(M.cloth(0x16302e, 0.9, 1.2), { h: 0.0185, k: 0, err: 0.005 }).add(sheet(h[1] - 1.0, h[1] + 0.09, 0.21, 0.2, fz(-1), 0.012, 0.2, 110), B.skirtF).add(sheet(h[1] - 0.95, h[1] + 0.09, 0.26, 0.22, fz(1), 0.012, 0.2, 117), B.skirtB); cape(m, J, M.cloth(0x122422, 1, 1.4), { w0: 0.7, w1: 0.36, y0: 0.2, z: 0.31, rag: 0.34, seed: 120, folds: 18 });
  cr.add(tor(0.24, 0.013).at(0, J[B.neck][1] - 0.075, 0.015), B.chest).add(skirt(h[1] + 0.08, h[1] + 0.14, [0.275, 0.235], [0.28, 0.24], 0.017), B.hips).add(cyl(0.062, 0.018).rx(Math.PI / 2).at(0, h[1] + 0.11, -0.265), B.hips);
  return m;
}

export const HORRORS: Record<string, () => Model> = { shield, bloat, banshee, shepherd, gargoyle, butcher, abbess, king };

// ---------------------------------------------------------------- what they carry
const O = { h: 0.0065, k: 0.003, err: 0.0014 }, mir = (r: P2[]): P2[] => [...r, ...r.slice().reverse().map(([x, y]) => [-x, y] as P2)];
const chain = (p: Part, a: P3, b: P3, n: number, r: number) => { for (let i = 0; i < n; i++) p.add(place(tor(r, r * 0.3).sc3(0.7, 1, 1.15).rx(i % 2 ? Math.PI / 2 : 0), L3(a, b, (i + 0.5) / n), [0, 0.2, -1], [1, 0, 0]), 0, 0.001); };
const tower = () => { const m = new Model(), pts = mir([[0.33, 0.56], [0.335, 0.1], [0.31, -0.4], [0.2, -0.56]]), curve = (s: S) => s.warp((x, y, z) => [x, y, z - x * x * 0.9 - 0.03], 0.13); m.part(M.wood(0x35261b), { h: 0.0125, err: 0.003 }).add(curve(ext(pts, 0.018, 0.006).tweak((x, y) => Math.max(0, 0.006 - Math.abs(((x + 0.4) % 0.13) - 0.065)) * 1.2 + y * 0))); const f = m.part(M.metal(0x4a4846, 1), { h: 0.0105, k: 0.003, err: 0.0024 }); for (const y of [0.4, 0.0, -0.38]) f.add(curve(box(0.325 - Math.max(0, -y) * 0.1, 0.034, 0.026, 0.006).at(0, y, 0))); f.add(curve(box(0.034, 0.55, 0.028, 0.006))); f.add(turned([[0.13, -0.05], [0.105, -0.03], [0.075, 0.03], [0, 0.06]]).rx(-Math.PI / 2).at(0, 0, -0.045)).add(cap([0, 0, -0.09], [0, 0, -0.2], 0.026, 0.003)); for (const x of [-0.24, 0.24]) for (const y of [0.4, 0, -0.38]) f.add(sph(0.021).at(x, y, x * x * 0.9 - 0.01)); m.part(M.leather(), O).add(tube([[0.03, 0.11, 0.035], [0.03, 0.06, 0.07], [0.03, -0.06, 0.07], [0.03, -0.11, 0.035]], () => 0.013)); return m; };
const spear = () => { const m = new Model(); m.part(M.wood(0x3a2a1d), { h: 0.0075, err: 0.0015 }).add(tube([[0, -0.62, 0], [0.005, 0, 0], [0, 0.78, 0]], () => 0.0165).disp(0.002, 24)); m.part(M.metal(0x5c5752, 0.95), { h: 0.0065, k: 0.004, err: 0.0012 }).add(blade(mir([[0.02, 0.76], [0.052, 0.86], [0.03, 1.02], [0, 1.16]]), 0.01, 0.3)).add(cyl(0.022, 0.05).at(0, 0.76, 0)).add(cap([0, -0.62, 0], [0, -0.7, 0], 0.017, 0.003)); return m; };
const crook = () => { const m = new Model(); m.part(M.wood(0x2a211a), { h: 0.0085, k: 0.015, err: 0.0018 }).add(tube([[0, -0.8, 0], [0.012, -0.2, 0], [-0.006, 0.4, 0], [0, 0.78, 0], [0.03, 0.98, -0.03], [0.02, 1.13, -0.13], [0.0, 1.13, -0.26], [0, 1.02, -0.32], [0, 0.93, -0.28]], (t) => 0.0195 - t * 0.005).disp(0.003, 18)); const ir = m.part(M.metal(0x4a443c, 0.8), { h: 0.0062, k: 0.002, err: 0.0014 }); chain(ir, [0, 0.95, -0.28], [0, 0.82, -0.28], 4, 0.013); const y = 0.69, z = -0.28; ir.add(tor(0.058, 0.006).at(0, y + 0.07, z)).add(tor(0.062, 0.007).at(0, y - 0.07, z)).add(cap([0, y + 0.075, z], [0, y + 0.13, z], 0.05, 0.008)); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; ir.add(cap([Math.cos(a) * 0.058, y + 0.07, z + Math.sin(a) * 0.058], [Math.cos(a) * 0.062, y - 0.07, z + Math.sin(a) * 0.062], 0.005)); } m.part(M.glow(0x4dff7c, 3.2), { h: 0.0065, err: 0.0012 }).add(ell(0.03, 0.045, 0.03).at(0, y - 0.01, z)); m.part(M.bone(0x978662), { h: 0.0058, k: 0.004, err: 0.0013 }).add(skull(0.55).at(0, 0.74, -0.04)); return m; };
const cleaver = () => { const m = new Model(); m.part(M.metal(0x64625f, 0.7, 0.34), { h: 0.0085, k: 0.002, err: 0.0016 }).add(blade([[-0.035, 0.12], [-0.045, 0.9], [0.02, 0.98], [0.2, 0.94], [0.235, 0.3], [0.13, 0.22], [0.045, 0.14]], 0.0125, 0.2)).cut(cyl(0.026, 0.1).rx(Math.PI / 2).at(0.03, 0.88, 0)).cut(ell(0.03, 0.02, 0.05).at(0.235, 0.62, 0)).cut(ell(0.022, 0.03, 0.05).at(0.225, 0.42, 0)); m.part(M.wood(0x2a1a12), O).add(cyl(0.026, 0.19).at(0, -0.04, 0).tweak((_x, y) => Math.sin(y * 120) * 0.002)); m.part(M.metal(0x3f3a37, 0.8), O).add(tor(0.03, 0.008).at(0, 0.13, 0)).add(tor(0.034, 0.009).rx(Math.PI / 2).at(0, -0.26, 0)); return m; };
const hook = () => { const m = new Model(), ir = m.part(M.metal(0x4c4744, 0.85), { h: 0.0075, k: 0.003, err: 0.0016 }); chain(ir, [0, 0.12, 0], [0, -0.42, 0.02], 11, 0.02); ir.add(cap([0, 0.12, 0], [0, 0.26, 0], 0.018)).add(tube([[0, 0.25, 0], [0, 0.36, -0.03], [0, 0.4, -0.13], [0, 0.32, -0.2], [0, 0.22, -0.17]], (t) => 0.021 * (1 - t * 0.85))); return m; };
const flameStaff = () => { const m = new Model(); m.aoScale = 1.2; m.part(M.wood(0x1c1512), { h: 0.0105, k: 0.01, err: 0.0024 }).add(tube([[0, -1.1, 0], [0.012, 0, 0], [0, 1.2, 0]], () => 0.026).disp(0.004, 16)); const g = m.part(M.gold(0x9c7434), { h: 0.0095, k: 0.004, err: 0.002 }); g.add(turned([[0.028, 0], [0.05, 0.03], [0.028, 0.07]]).at(0, 1.14, 0)).add(tor(0.21, 0.016).rx(Math.PI / 2).at(0, 1.44, 0)); for (let i = 0; i < 9; i++) { const a = -0.35 + (i / 8) * 3.84; g.add(cap([Math.cos(a) * 0.21, 1.44 + Math.sin(a) * 0.21, 0], [Math.cos(a) * 0.32, 1.44 + Math.sin(a) * 0.32, 0], 0.013, 0.002)); } g.add(turned([[0.02, -0.1], [0.075, -0.05], [0.09, 0.01], [0.082, 0.015], [0.06, -0.035]]).at(0, 1.42, 0)); chain(g, [0, 1.64, 0], [0, 1.5, 0], 4, 0.014); m.part(M.glow(0xff6a18, 4), { h: 0.0095, err: 0.0018 }).add(ell(0.058, 0.075, 0.058).at(0, 1.45, 0)); return m; };
const kingSword = () => { const m = new Model(); m.aoScale = 1.2; m.part(M.metal(0x3f4f50, 0.6, 0.28), { h: 0.0105, err: 0.002 }).add(blade(mir([[0.075, 0.2], [0.088, 0.3], [0.066, 0.46], [0.078, 1.2], [0.06, 1.75], [0, 2.0]]), 0.0165, 0.24, 0.004)).cut(ell(0.03, 0.05, 0.06).at(0.09, 0.92, 0)).cut(ell(0.026, 0.035, 0.06).at(-0.085, 1.34, 0)); const g = m.part(M.gold(0x6d6b40), { h: 0.011, k: 0.01, err: 0.0024 }); for (const q of [-1, 1]) g.add(tube([[0, 0.18, 0], [q * 0.18, 0.2, 0], [q * 0.27, 0.13, 0], [q * 0.24, 0.05, 0]], (t) => 0.03 * (1 - t * 0.6))); g.add(ell(0.045, 0.045, 0.036).at(0, -0.36, 0)); m.part(M.leather(0x161c1a), { h: 0.0085, err: 0.0018 }).add(cyl(0.027, 0.26).at(0, -0.08, 0).tweak((_x, y) => Math.sin(y * 150) * 0.0022)); const r = m.part(M.glow(0x3fe6d8, 2.4), { h: 0.008, k: 0, err: 0.0015 }); r.add(tube([[0, 0.34, 0.0], [0.014, 0.7, 0], [-0.012, 1.1, 0], [0.008, 1.55, 0]], (t) => 0.019 * (1 - t * 0.5))); return m; };
/** the thurible the abbess is chained to */
const censer = () => { const m = new Model(); m.aoScale = 1.3; const ir = m.part(M.metal(0x3b3734, 0.6), { h: 0.0125, k: 0.01, err: 0.0028 }); for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.4, c = Math.cos(a), s = Math.sin(a); ir.add(tube([[c * 0.42, 0.02, s * 0.42], [c * 0.3, 0.42, s * 0.3], [c * 0.34, 0.95, s * 0.34], [c * 0.16, 1.42, s * 0.16], [0, 1.52, 0]], (t) => 0.028 - t * 0.008)).add(ell(0.055, 0.025, 0.055).at(c * 0.42, 0.02, s * 0.42)); } ir.add(tor(0.32, 0.014).at(0, 0.44, 0)).add(tor(0.05, 0.012).rx(Math.PI / 2).at(0, 1.56, 0)); chain(ir, [0, 1.5, 0], [0, 1.22, 0], 6, 0.022); const g = m.part(M.gold(0x8c6a2c), { h: 0.0115, k: 0.006, err: 0.0025 }); g.add(turned([[0.03, 0.5], [0.12, 0.55], [0.205, 0.68], [0.215, 0.76], [0.2, 0.79]])).add(lathe([[0.2, 0.93], [0.21, 0.93], [0.18, 1.03], [0.1, 1.12], [0.05, 1.17], [0.03, 1.24], [0.0, 1.24], [0.0, 1.2], [0.08, 1.1], [0.16, 1.02]], 0.004)); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; g.add(cap([Math.cos(a) * 0.205, 0.77, Math.sin(a) * 0.205], [Math.cos(a) * 0.202, 0.95, Math.sin(a) * 0.202], 0.013)); } g.add(tor(0.216, 0.014).at(0, 0.78, 0)).add(tor(0.21, 0.014).at(0, 0.94, 0)); m.part(M.glow(0xff5a12, 4), { h: 0.012, err: 0.0025 }).add(ell(0.17, 0.14, 0.17).at(0, 0.84, 0)); return m; };
export const HORROR_ITEMS: Record<string, () => Model> = { sk_spear: spear, tower, crook, cleaver, hook, flame_staff: flameStaff, king_sword: kingSword };
export const HORROR_PROPS: Record<string, () => Model> = { censer };
