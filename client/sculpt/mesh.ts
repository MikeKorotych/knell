import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { BB, F, S, fbm3, noise3, smin, smax } from './sdf';

export type RGB = [number, number, number];
export interface Surf { c: RGB; rough: number; metal: number; glow: number; grain: number }
export interface Ctx { x: number; y: number; z: number; nx: number; ny: number; nz: number; ao: number; edge: number }
export type Mat = (p: Ctx) => Surf;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sat = (v: number) => Math.min(1, Math.max(0, v));
const ss = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hex = (h: number): RGB => { const f = (v: number) => Math.pow(v / 255, 2.2); return [f(h >> 16), f((h >> 8) & 255), f(h & 255)]; };

/** colours are linear. grain picks the detail texture: 0 stone, 0.25 metal, 0.5 cloth/leather, 0.75 wood, 1 bone/skin */
export const M = {
  metal: (tint = 0x6d6f76, rust = 0.35, rough = 0.42): Mat => {
    const c = hex(tint), r = hex(0x4a2614), hi = mix(c, [0.75, 0.76, 0.8], 0.55);
    return (p) => {
      const n = fbm3(p.x * 14, p.y * 14, p.z * 14, 3), k = ss(0.02, 0.42, n + (1 - p.ao) * 0.6 - 0.12) * rust * 1.6;
      const w = ss(0.12, 0.5, p.edge + n * 0.15);
      return { c: mix(mix(mix(c, [0.02, 0.02, 0.025], (1 - p.ao) * 0.7), r, sat(k)), hi, w * 0.8), rough: rough + sat(k) * 0.35 - w * 0.12, metal: 1 - sat(k) * 0.75, glow: 0, grain: 0.25 };
    };
  },
  gold: (tint = 0xb8862f): Mat => { const c = hex(tint), hi = hex(0xffe2a0); return (p) => { const w = ss(0.1, 0.5, p.edge); return { c: mix(mix(c, [0.05, 0.028, 0.012], ss(0.2, 0.9, 1 - p.ao)), hi, w * 0.7), rough: 0.36 - w * 0.1 + (1 - p.ao) * 0.3, metal: 1, glow: 0, grain: 0.25 }; }; },
  cloth: (tint: number, dirt = 0.5, frayY = -1): Mat => { const c = hex(tint), dk = mix(c, [0.012, 0.01, 0.01], 0.78), hi = mix(c, [0.4, 0.36, 0.32], 0.22); return (p) => { const n = fbm3(p.x * 9, p.y * 5, p.z * 9, 3); const g = frayY > 0 ? ss(frayY, 0, p.y) * dirt : 0; return { c: mix(mix(mix(c, hi, ss(0.08, 0.4, p.edge) * 0.8), dk, sat((1 - p.ao) * 0.9 + n * 0.35)), hex(0x231a12), sat(g + n * 0.2 * dirt)), rough: 0.92, metal: 0, glow: 0, grain: 0.5 }; }; },
  leather: (tint = 0x3b2618): Mat => { const c = hex(tint), hi = mix(c, hex(0xa07850), 0.45); return (p) => { const n = fbm3(p.x * 18, p.y * 18, p.z * 18, 2), w = ss(0.1, 0.45, p.edge + n * 0.2); return { c: mix(mix(c, hi, w * 0.8), [0.01, 0.007, 0.005], sat((1 - p.ao) * 0.85 + n * 0.25)), rough: 0.62 + n * 0.12, metal: 0, glow: 0, grain: 0.5 }; }; },
  fur: (tint = 0x4a3a2b): Mat => { const c = hex(tint), hi = mix(c, hex(0xb09a7a), 0.5); return (p) => { const n = noise3(p.x * 60, p.y * 18, p.z * 60); return { c: mix(mix(c, hi, sat(n * 0.6 + p.edge)), [0.008, 0.006, 0.005], sat((1 - p.ao) * 0.9)), rough: 1, metal: 0, glow: 0, grain: 0.5 }; }; },
  bone: (tint = 0xb9a982): Mat => { const c = hex(tint), dk = hex(0x3a2a17); return (p) => { const n = fbm3(p.x * 16, p.y * 16, p.z * 16, 3); return { c: mix(c, dk, sat((1 - p.ao) * 1.15 + n * 0.45 - 0.05)), rough: 0.62, metal: 0, glow: 0, grain: 1 }; }; },
  skin: (tint = 0x8d6a55, blood = 0): Mat => { const c = hex(tint), dk = mix(c, hex(0x2a0f0c), 0.7), bl = hex(0x3d0505); return (p) => { const n = fbm3(p.x * 12, p.y * 12, p.z * 12, 3); return { c: mix(mix(mix(c, dk, sat((1 - p.ao) * 0.95 + n * 0.25)), hex(0xcaa58c), ss(0.15, 0.5, p.edge) * 0.25), bl, sat(ss(0.05, 0.3, n) * blood)), rough: 0.58, metal: 0, glow: 0, grain: 1 }; }; },
  wood: (tint = 0x4b3220, axis: 'x' | 'y' | 'z' = 'y'): Mat => { const c = hex(tint), dk = mix(c, [0.008, 0.005, 0.003], 0.72), hi = mix(c, hex(0xa98a5e), 0.4); return (p) => { const s = 5, l = 46; const n = fbm3(p.x * (axis === 'x' ? s : l), p.y * (axis === 'y' ? s : l), p.z * (axis === 'z' ? s : l), 3); return { c: mix(mix(mix(c, dk, sat(n * 1.1 + 0.25)), hi, ss(0.12, 0.45, p.edge) * 0.8), [0.004, 0.003, 0.002], sat((1 - p.ao) * 0.85)), rough: 0.8, metal: 0, glow: 0, grain: 0.75 }; }; },
  stone: (tint = 0x67635d, moss = 0.25): Mat => { const c = hex(tint), dk = mix(c, [0.01, 0.01, 0.012], 0.75), hi = mix(c, [0.5, 0.48, 0.45], 0.4), g = hex(0x2c3818); return (p) => { const n = fbm3(p.x * 4, p.y * 4, p.z * 4, 4), m = sat(ss(0.0, 0.35, n + p.ny * 0.25 + (1 - p.ao) * 0.3) * moss); return { c: mix(mix(mix(mix(c, dk, sat(n * 0.9 + 0.15)), hi, ss(0.1, 0.5, p.edge) * 0.75), dk, sat((1 - p.ao) * 0.95)), g, m), rough: 0.86, metal: 0, glow: 0, grain: 0 }; }; },
  glow: (tint: number, power = 1, core = 0.25): Mat => { const c = hex(tint); return () => ({ c: mix(c, [1, 1, 1], core * 0.4), rough: 0.35, metal: 0, glow: power, grain: 0.25 }); },
  gem: (tint: number, glow = 0.3): Mat => { const c = hex(tint); return (p) => ({ c: mix(c, [0.9, 0.9, 0.9], ss(0.1, 0.6, p.edge) * 0.4), rough: 0.12, metal: 0.1, glow, grain: 0.25 }); },
  wax: (): Mat => (p) => ({ c: mix(hex(0xb7a27c), hex(0x5c4426), sat((1 - p.ao) * 0.9)), rough: 0.5, metal: 0, glow: 0, grain: 1 }),
  flat: (tint: number, rough = 0.9): Mat => { const c = hex(tint); return () => ({ c, rough, metal: 0, glow: 0, grain: 0.5 }); },
};

interface Prim { s: S; bone: number; k: number; op: 0 | 1 | 2 }
export class Part {
  prims: Prim[] = [];
  mat: Mat; h: number; k: number; err: number;
  constructor(mat: Mat, h: number, k: number, err: number) { this.mat = mat; this.h = h; this.k = k; this.err = err; }
  /** k is the blend radius towards everything added before in this part */
  add(s: S, bone = 0, k = this.k) { this.prims.push({ s, bone, k, op: 0 }); return this; }
  cut(s: S, k = 0.004) { this.prims.push({ s, bone: -1, k, op: 1 }); return this; }
  clip(s: S, k = 0.004) { this.prims.push({ s, bone: -1, k, op: 2 }); return this; }
  /** the same shape on both sides, with the mirrored bone */
  both(s: S, boneL: number, boneR: number, k = this.k) { this.add(s, boneL, k); this.add(s.mx(), boneR, k); return this; }
  bb(): BB { const o: BB = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const p of this.prims) if (p.op === 0) for (let i = 0; i < 3; i++) { o[i] = Math.min(o[i], p.s.b[i]); o[i + 3] = Math.max(o[i + 3], p.s.b[i + 3]); } return o; }
  eval(list: Prim[], x: number, y: number, z: number): number { let d = 1e3; for (const p of list) { const q = p.s.f(x, y, z); d = p.op === 0 ? smin(d, q, p.k) : p.op === 1 ? smax(d, -q, p.k) : smax(d, q, p.k); } return d; }
}
export interface Baked { pos: Float32Array; nrm: Float32Array; col: Uint8Array; surf: Uint8Array; si: Uint8Array; sw: Uint8Array; lods: Uint32Array[] }

const bbDist = (b: BB, x: number, y: number, z: number) => Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[1] - y, 0, y - b[4]), Math.max(b[2] - z, 0, z - b[5]));

export class Model {
  parts: Part[] = [];
  aoScale = 1;
  part(mat: Mat, o: { h?: number; k?: number; err?: number } = {}) { const p = new Part(mat, o.h ?? 0.012, o.k ?? 0.02, o.err ?? 0.0034); this.parts.push(p); return p; }

  private meshPart(part: Part) {
    const h = part.h, b = part.bb(), B = 8;
    const nx = Math.ceil((b[3] - b[0]) / h) + 5, ny = Math.ceil((b[4] - b[1]) / h) + 5, nz = Math.ceil((b[5] - b[2]) / h) + 5;
    const ox = b[0] - 2 * h, oy = b[1] - 2 * h, oz = b[2] - 2 * h;
    const val = new Float32Array(nx * ny * nz).fill(1);
    const R = B * h * 0.87;
    for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
      const cx = ox + (bx + B / 2) * h, cy = oy + (by + B / 2) * h, cz = oz + (bz + B / 2) * h;
      const near = part.prims.filter((p) => p.op !== 0 || bbDist(p.s.b, cx, cy, cz) < R + p.k + h * 2);
      if (!near.some((p) => p.op === 0)) continue;
      const d = part.eval(near, cx, cy, cz);
      const far = Math.abs(d) > R * 2.6 + 0.02;
      for (let z = bz; z < Math.min(nz, bz + B); z++) for (let y = by; y < Math.min(ny, by + B); y++) for (let x = bx; x < Math.min(nx, bx + B); x++)
        val[(z * ny + y) * nx + x] = far ? Math.sign(d) : part.eval(near, ox + x * h, oy + y * h, oz + z * h);
    }
    const pos: number[] = [], vid = new Int32Array(nx * ny * nz).fill(-1), sx = 1, sy = nx, sz = nx * ny;
    const corner = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      const i = (z * ny + y) * nx + x;
      let mask = 0;
      for (let c = 0; c < 8; c++) if (val[i + corner[c]] < 0) mask |= 1 << c;
      if (mask === 0 || mask === 255) continue;
      let px = 0, py = 0, pz = 0, n = 0;
      for (const [a, q] of E) {
        const va = val[i + corner[a]], vq = val[i + corner[q]];
        if (va < 0 === vq < 0) continue;
        const t = va / (va - vq);
        px += (a & 1) + ((q & 1) - (a & 1)) * t; py += ((a >> 1) & 1) + (((q >> 1) & 1) - ((a >> 1) & 1)) * t; pz += (a >> 2) + ((q >> 2) - (a >> 2)) * t; n++;
      }
      vid[i] = pos.length / 3;
      pos.push(ox + (x + px / n) * h, oy + (y + py / n) * h, oz + (z + pz / n) * h);
    }
    const ind: number[] = [];
    const quad = (a: number, c: number, d: number, e: number, flip: boolean) => { if (a < 0 || c < 0 || d < 0 || e < 0) return; if (flip) ind.push(a, d, c, a, e, d); else ind.push(a, c, d, a, d, e); };
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const i = (z * ny + y) * nx + x, v = val[i] < 0;
      if (v !== val[i + sx] < 0) quad(vid[i], vid[i - sy], vid[i - sy - sz], vid[i - sz], !v);
      if (v !== val[i + sy] < 0) quad(vid[i], vid[i - sz], vid[i - sz - sx], vid[i - sx], !v);
      if (v !== val[i + sz] < 0) quad(vid[i], vid[i - sx], vid[i - sx - sy], vid[i - sy], !v);
    }
    // settle vertices onto the true surface and take analytic normals
    const f: F = (x, y, z) => { let d = 1e3; for (const p of part.prims) { if (p.op === 0 && bbDist(p.s.b, x, y, z) > p.k + h * 3) continue; const q = p.s.f(x, y, z); d = p.op === 0 ? smin(d, q, p.k) : p.op === 1 ? smax(d, -q, p.k) : smax(d, q, p.k); } return d; };
    const nrm = new Float32Array(pos.length), e = h * 0.35;
    for (let i = 0; i < pos.length; i += 3) {
      for (let it = 0; it < 3; it++) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2], d = f(x, y, z);
        let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
        const m = Math.hypot(gx, gy, gz) || 1; gx /= m; gy /= m; gz /= m;
        nrm[i] = gx; nrm[i + 1] = gy; nrm[i + 2] = gz;
        if (it < 2) { const s = Math.max(-h * 0.5, Math.min(h * 0.5, d)) * 0.8; pos[i] -= gx * s; pos[i + 1] -= gy * s; pos[i + 2] -= gz * s; }
      }
    }
    return { pos: new Float32Array(pos), nrm, ind: new Uint32Array(ind) };
  }

  bake(lodErr = 5): Baked {
    const parts = this.parts.filter((p) => p.prims.some((q) => q.op === 0)).map((p) => ({ p, b: p.bb(), m: this.meshPart(p) }));
    const all: F = (x, y, z) => { let d = 1e3; for (const q of parts) { const bd = bbDist(q.b, x, y, z); if (bd > d) continue; for (const _ of [0]) { let e = 1e3; for (const p of q.p.prims) { if (p.op === 0 && bbDist(p.s.b, x, y, z) > Math.min(e, 0.6)) continue; const v = p.s.f(x, y, z); e = p.op === 0 ? smin(e, v, p.k) : p.op === 1 ? smax(e, -v, p.k) : smax(e, v, p.k); } d = Math.min(d, e); } } return d; };
    const pos: number[] = [], nrm: number[] = [], col: number[] = [], surf: number[] = [], si: number[] = [], sw: number[] = [];
    const L0: number[] = [], L1: number[] = [];
    for (const { p, m } of parts) {
      if (!m.ind.length) continue;
      const nv = m.pos.length / 3;
      // drop triangles buried inside other parts
      const buried = new Uint8Array(nv);
      if (parts.length > 1) for (let i = 0; i < nv; i++) { const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2]; for (const o of parts) { if (o.p === p || bbDist(o.b, x, y, z) > 0) continue; if (o.p.eval(o.p.prims, x, y, z) < -0.016) { buried[i] = 1; break; } } }
      const keep: number[] = [];
      for (let i = 0; i < m.ind.length; i += 3) if (!(buried[m.ind[i]] && buried[m.ind[i + 1]] && buried[m.ind[i + 2]])) keep.push(m.ind[i], m.ind[i + 1], m.ind[i + 2]);
      if (!keep.length) continue;
      const src = new Uint32Array(keep);
      const simp = (err: number) => MeshoptSimplifier.simplifyWithAttributes(src, m.pos, 3, m.nrm, 3, [0.35, 0.35, 0.35], null, 0, err, ['ErrorAbsolute'])[0];
      const a = simp(p.err), c = simp(p.err * lodErr);
      const map = new Int32Array(nv).fill(-1);
      const use = (i: number) => {
        if (map[i] >= 0) return map[i];
        const id = pos.length / 3; map[i] = id;
        const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], nx = m.nrm[i * 3], ny = m.nrm[i * 3 + 1], nz = m.nrm[i * 3 + 2];
        let occ = 0, w = 0;
        for (let q = 1; q <= 5; q++) { const s = 0.012 * this.aoScale * Math.pow(2, q); const d = all(x + nx * s, y + ny * s, z + nz * s); occ += Math.max(0, Math.min(1, d / s)) / q; w += 1 / q; }
        const ao = occ / w;
        const e = Math.max(0.006, p.h * 0.9) * this.aoScale;
        const edge = Math.max(0, (p.eval(p.prims, x - nx * e, y - ny * e, z - nz * e) + e) / e);
        const s = p.mat({ x, y, z, nx, ny, nz, ao, edge });
        pos.push(x, y, z); nrm.push(nx, ny, nz);
        const enc = (v: number) => Math.round(Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2) * 255);
        col.push(enc(s.c[0]), enc(s.c[1]), enc(s.c[2]), Math.round(ao * 255));
        surf.push(Math.round(sat(s.rough) * 255), Math.round(sat(s.metal) * 255), Math.round(sat(s.glow / 4) * 255), Math.round(sat(s.grain) * 255));
        const bw = new Map<number, number>(); let dm = 1e9;
        for (const q of p.prims) if (q.op === 0) dm = Math.min(dm, q.s.f(x, y, z));
        for (const q of p.prims) if (q.op === 0) { const v = Math.exp(-(q.s.f(x, y, z) - dm) * 42); if (v > 0.03) bw.set(q.bone, Math.max(bw.get(q.bone) ?? 0, v)); }
        const l = [...bw].sort((u, v) => v[1] - u[1]).slice(0, 4), t = l.reduce((u, v) => u + v[1], 0);
        let left = 255;
        for (let q = 0; q < 4; q++) { const v = q < l.length ? Math.round((l[q][1] / t) * 255) : 0; const g = Math.min(left, v); si.push(l[q]?.[0] ?? 0); sw.push(g); left -= g; }
        sw[sw.length - 4] += left;
        return id;
      };
      for (const i of a) L0.push(use(i));
      for (const i of c) L1.push(use(i));
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), col: new Uint8Array(col), surf: new Uint8Array(surf), si: new Uint8Array(si), sw: new Uint8Array(sw), lods: [new Uint32Array(L0), new Uint32Array(L1)] };
  }
}
