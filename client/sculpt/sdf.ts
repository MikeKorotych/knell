/** Tiny signed-distance sculpting kit. Runs offline in tools/bake.ts, never in the browser. */
export type F = (x: number, y: number, z: number) => number;
export type BB = [number, number, number, number, number, number];

export const hash3 = (x: number, y: number, z: number) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1440670441);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const noise3 = (x: number, y: number, z: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  return L(L(L(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), L(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    L(L(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), L(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w) * 2 - 1;
};
export const fbm3 = (x: number, y: number, z: number, o = 3) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.9; a *= 0.5; } return s; };
export const smin = (a: number, b: number, k: number) => { if (k <= 0) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

export class S {
  constructor(public f: F, public b: BB) {}
  at(x: number, y: number, z: number) { const f = this.f, b = this.b; return new S((a, c, d) => f(a - x, c - y, d - z), [b[0] + x, b[1] + y, b[2] + z, b[3] + x, b[4] + y, b[5] + z]); }
  private rot(fn: (x: number, y: number, z: number, s: number) => [number, number, number]) {
    const f = this.f, b = this.b;
    const o: BB = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < 8; i++) {
      const p = fn(b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2], 1);
      for (let k = 0; k < 3; k++) { o[k] = Math.min(o[k], p[k]); o[k + 3] = Math.max(o[k + 3], p[k]); }
    }
    return new S((x, y, z) => { const p = fn(x, y, z, -1); return f(p[0], p[1], p[2]); }, o);
  }
  rx(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.rot((x, y, z, q) => [x, y * c - z * s * q, y * s * q + z * c]); }
  ry(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.rot((x, y, z, q) => [x * c + z * s * q, y, -x * s * q + z * c]); }
  rz(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.rot((x, y, z, q) => [x * c - y * s * q, x * s * q + y * c, z]); }
  sc(k: number) { const f = this.f; return new S((x, y, z) => f(x / k, y / k, z / k) * k, this.b.map((v) => v * k) as BB); }
  /** non-uniform scale, distance stays conservative */
  sc3(a: number, b: number, c: number) { const f = this.f, m = Math.min(Math.abs(a), Math.abs(b), Math.abs(c)), q = this.b, lo = (i: number, k: number) => Math.min(q[i] * k, q[i + 3] * k), hi = (i: number, k: number) => Math.max(q[i] * k, q[i + 3] * k); return new S((x, y, z) => f(x / a, y / b, z / c) * m, [lo(0, a), lo(1, b), lo(2, c), hi(0, a), hi(1, b), hi(2, c)]); }
  mx() { const f = this.f, b = this.b; return new S((x, y, z) => f(-x, y, z), [-b[3], b[1], b[2], -b[0], b[4], b[5]]); }
  add(o: S, k = 0) { const f = this.f, g = o.f, a = this.b, b = o.b; return new S((x, y, z) => smin(f(x, y, z), g(x, y, z), k), [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])]); }
  sub(o: S, k = 0) { const f = this.f, g = o.f; return new S((x, y, z) => smax(f(x, y, z), -g(x, y, z), k), this.b); }
  int(o: S, k = 0) { const f = this.f, g = o.f, a = this.b, b = o.b; return new S((x, y, z) => smax(f(x, y, z), g(x, y, z), k), [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2]), Math.min(a[3], b[3]), Math.min(a[4], b[4]), Math.min(a[5], b[5])]); }
  shell(t: number) { const f = this.f, b = this.b; return new S((x, y, z) => Math.abs(f(x, y, z)) - t, [b[0] - t, b[1] - t, b[2] - t, b[3] + t, b[4] + t, b[5] + t]); }
  grow(t: number) { const f = this.f, b = this.b; return new S((x, y, z) => f(x, y, z) - t, [b[0] - t, b[1] - t, b[2] - t, b[3] + t, b[4] + t, b[5] + t]); }
  disp(amp: number, freq: number, o = 2) { const f = this.f, b = this.b, t = amp; return new S((x, y, z) => { const d = f(x, y, z); return d > amp * 4 ? d : d + amp * fbm3(x * freq, y * freq, z * freq, o); }, [b[0] - t, b[1] - t, b[2] - t, b[3] + t, b[4] + t, b[5] + t]); }
  warp(fn: (x: number, y: number, z: number) => [number, number, number], pad = 0.1) { const f = this.f, b = this.b; return new S((x, y, z) => { const p = fn(x, y, z); return f(p[0], p[1], p[2]) * 0.8; }, [b[0] - pad, b[1] - pad, b[2] - pad, b[3] + pad, b[4] + pad, b[5] + pad]); }
  /** adds an arbitrary signed offset, e.g. grooves */
  tweak(fn: F, pad = 0.02) { const f = this.f, b = this.b; return new S((x, y, z) => { const d = f(x, y, z); return d > 0.15 ? d : d + fn(x, y, z); }, [b[0] - pad, b[1] - pad, b[2] - pad, b[3] + pad, b[4] + pad, b[5] + pad]); }
  /** repeat n copies around the y axis */
  ring(n: number, r = 0) {
    const f = this.f, b = this.b, a = (Math.PI * 2) / n;
    const R = Math.max(Math.hypot(b[0], b[2]), Math.hypot(b[3], b[5]), Math.hypot(b[0], b[5]), Math.hypot(b[3], b[2])) + r;
    return new S((x, y, z) => {
      const t = Math.atan2(z, x), q = Math.round(t / a) * a, c = Math.cos(q), s = Math.sin(q);
      return f(x * c + z * s - r, y, -x * s + z * c);
    }, [-R, b[1], -R, R, b[4], R]);
  }
}
const V = Math.hypot;
export const sph = (r: number) => new S((x, y, z) => V(x, y, z) - r, [-r, -r, -r, r, r, r]);
export const ell = (a: number, b: number, c: number) => new S((x, y, z) => { const k0 = V(x / a, y / b, z / c), k1 = V(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1; }, [-a, -b, -c, a, b, c]);
export const box = (a: number, b: number, c: number, r = 0.01) => new S((x, y, z) => { const p = Math.abs(x) - a + r, q = Math.abs(y) - b + r, s = Math.abs(z) - c + r; return V(Math.max(p, 0), Math.max(q, 0), Math.max(s, 0)) + Math.min(Math.max(p, q, s), 0) - r; }, [-a, -b, -c, a, b, c]);
export const cyl = (r: number, h: number, e = 0.01) => new S((x, y, z) => { const p = V(x, z) - r + e, q = Math.abs(y) - h + e; return Math.min(Math.max(p, q), 0) + V(Math.max(p, 0), Math.max(q, 0)) - e; }, [-r, -h, -r, r, h, r]);
export const tor = (R: number, r: number) => new S((x, y, z) => V(V(x, z) - R, y) - r, [-R - r, -r, -R - r, R + r, r, R + r]);
type P3 = [number, number, number];
/** tapered capsule from a to b */
export const cap = (a: P3, b: P3, r1: number, r2 = r1) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], bb = bx * bx + by * by + bz * bz || 1e-9;
  const R = Math.max(r1, r2);
  return new S((x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2]; const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / bb)); return V(px - bx * h, py - by * h, pz - bz * h) - (r1 + (r2 - r1) * h); },
    [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R]);
};
export type P2 = [number, number];
export const poly2 = (pts: P2[]) => (x: number, y: number) => {
  let d = 1e18, s = 1;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i, i++) {
    const a = pts[i], b = pts[j];
    const ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1];
    const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12)));
    const qx = wx - ex * t, qy = wy - ey * t;
    d = Math.min(d, qx * qx + qy * qy);
    const c1 = y >= a[1], c2 = y < b[1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
};
const bounds2 = (p: P2[]) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of p) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } return [a, b, c, d]; };
/** revolve a closed [radius, y] outline around the y axis */
export const lathe = (pts: P2[], r = 0.004) => { const f = poly2(pts), b = bounds2(pts); return new S((x, y, z) => f(V(x, z), y) - r, [-b[2] - r, b[1] - r, -b[2] - r, b[2] + r, b[3] + r, b[2] + r]); };
/** open profile given bottom to top, closed along the axis */
export const turned = (pts: P2[], r = 0.004) => lathe([[0, pts[0][1]], ...pts, [0, pts[pts.length - 1][1]]], r);
/** extrude an xy outline along z */
export const ext = (pts: P2[], h: number, r = 0.003) => { const f = poly2(pts), b = bounds2(pts); return new S((x, y, z) => { const p = f(x, y) + r, q = Math.abs(z) - h + r; return Math.min(Math.max(p, q), 0) + V(Math.max(p, 0), Math.max(q, 0)) - r; }, [b[0], b[1], -h, b[2], b[3], h]); };
/** a ground blade: thickness falls to zero at the outline */
export const blade = (pts: P2[], h: number, slope: number, fuller = 0) => { const f = poly2(pts), b = bounds2(pts); return new S((x, y, z) => { const d = f(x, y); const t = Math.min(h, -d * slope); return Math.max(d, (Math.abs(z) - t + (fuller ? fuller * Math.exp(-(x * x) / 0.00012) : 0)) * 0.9); }, [b[0], b[1], -h, b[2], b[3], h]); };
/** tube along a polyline */
export const tube = (pts: P3[], r: (t: number) => number) => { let s: S | null = null; const n = pts.length - 1; for (let i = 0; i < n; i++) { const c = cap(pts[i], pts[i + 1], r(i / n), r((i + 1) / n)); s = s ? s.add(c, 0.004) : c; } return s!; };
/** cloth-like cone shell open at both ends, with folds */
export const skirt = (y0: number, y1: number, r0: P2, r1: P2, t: number, folds = 0, amp = 0, zoff = 0) => {
  const X = Math.max(r0[0], r1[0]) + amp + t, Z = Math.max(r0[1], r1[1]) + amp + t + Math.abs(zoff);
  return new S((x, y, z) => {
    const k = Math.min(1, Math.max(0, (y1 - y) / (y1 - y0)));
    const rx = r0[0] + (r1[0] - r0[0]) * k, rz = r0[1] + (r1[1] - r0[1]) * k;
    const zz = z - zoff * k;
    const a = Math.atan2(zz / rz, x / rx);
    const w = folds ? Math.sin(a * folds + Math.sin(a * 3) * 0.7) * amp * k : 0;
    const q = V(x / rx, zz / rz), d = (q - 1) * Math.min(rx, rz) - w;
    return smax(Math.abs(d) - t, Math.max(y - y1, y0 - y), 0.01) * 0.75;
  }, [-X, y0 - 0.01, -Z, X, y1 + 0.01, Z]);
};
