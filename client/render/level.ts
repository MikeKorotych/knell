import * as THREE from 'three';
import { C, CELL, Dungeon, K, Light, N, PIT_Y, Prop, RoomType, ceilAt, idx, wallDistance } from '../../shared/dungeon';
import { World } from '../../shared/world';
import { clamp01, hash2, smooth } from '../../shared/math';
import { geo } from './assets';
import { LIGHTING, U, VOL_DIM, VOL_MIN, VOL_SIZE, levelMaterial, modelMaterial, shadowMaterial } from './shading';
import { TEX } from './textures';

type Look = { wall: number; wallAlt: number; floor: number; floorAlt: number; ceil: number; ceilAlt: number };
const T = TEX;
const LOOK: Record<RoomType | 'hall', Look> = {
  hall: { wall: T.ashlar, wallAlt: T.brick, floor: T.flag, floorAlt: T.dirt, ceil: T.brick, ceilAlt: T.plaster },
  crypt: { wall: T.ashlar, wallAlt: T.plaster, floor: T.flag, floorAlt: T.dirt, ceil: T.trim, ceilAlt: T.plaster },
  chapel: { wall: T.ashlar, wallAlt: T.plaster, floor: T.marble, floorAlt: T.dirt, ceil: T.plaster, ceilAlt: T.brick },
  ossuary: { wall: T.brick, wallAlt: T.rock, floor: T.cobble, floorAlt: T.dirt, ceil: T.brick, ceilAlt: T.rock },
  prison: { wall: T.brick, wallAlt: T.ashlar, floor: T.cobble, floorAlt: T.dirt, ceil: T.brick, ceilAlt: T.plaster },
  library: { wall: T.plaster, wallAlt: T.brick, floor: T.planks, floorAlt: T.dirt, ceil: T.plaster, ceilAlt: T.brick },
  cistern: { wall: T.brick, wallAlt: T.rock, floor: T.flag, floorAlt: T.cobble, ceil: T.brick, ceilAlt: T.rock },
  forge: { wall: T.brick, wallAlt: T.ashlar, floor: T.cobble, floorAlt: T.flag, ceil: T.brick, ceilAlt: T.plaster },
  chasm: { wall: T.ashlar, wallAlt: T.rock, floor: T.flag, floorAlt: T.cobble, ceil: T.trim, ceilAlt: T.rock },
  vault: { wall: T.trim, wallAlt: T.ashlar, floor: T.marble, floorAlt: T.flag, ceil: T.trim, ceilAlt: T.plaster },
  shrine: { wall: T.ashlar, wallAlt: T.rock, floor: T.flag, floorAlt: T.cobble, ceil: T.trim, ceilAlt: T.rock },
  cave: { wall: T.rock, wallAlt: T.rock, floor: T.dirt, floorAlt: T.rock, ceil: T.rock, ceilAlt: T.rock },
  gallery: { wall: T.ashlar, wallAlt: T.brick, floor: T.flag, floorAlt: T.marble, ceil: T.trim, ceilAlt: T.plaster },
  ziggurat: { wall: T.rock, wallAlt: T.ashlar, floor: T.cobble, floorAlt: T.flag, ceil: T.brick, ceilAlt: T.rock },
  well: { wall: T.brick, wallAlt: T.rock, floor: T.cobble, floorAlt: T.dirt, ceil: T.brick, ceilAlt: T.rock },
  arena: { wall: T.ashlar, wallAlt: T.trim, floor: T.flag, floorAlt: T.cobble, ceil: T.trim, ceilAlt: T.ashlar },
};
const CH = 8, NC = N / CH, SUB = 4;

class Buf {
  p: number[] = []; n: number[] = []; uv: number[] = []; m: number[] = []; i: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, a: number, b: number, bias: number, ao: number) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.m.push(a, b, bias, ao); return this.p.length / 3 - 1; }
  q(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }
  /** quad that always faces the vertex normals */
  face(a: number, b: number, c: number, d: number) {
    const P = this.p, n = this.n; const e = (i: number, j: number, k: number) => P[i * 3 + k] - P[j * 3 + k];
    const ux = e(b, a, 0), uy = e(b, a, 1), uz = e(b, a, 2), vx = e(c, a, 0), vy = e(c, a, 1), vz = e(c, a, 2);
    const d0 = (uy * vz - uz * vy) * n[a * 3] + (uz * vx - ux * vz) * n[a * 3 + 1] + (ux * vy - uy * vx) * n[a * 3 + 2];
    if (d0 >= 0) this.q(a, b, c, d); else this.q(a, d, c, b);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('auv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('amat', new THREE.Float32BufferAttribute(this.m, 4)); g.setIndex(this.i); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

export interface PropRef { mesh: THREE.InstancedMesh; index: number }
export interface LevelView {
  group: THREE.Group; chunks: { cx: number; cz: number; r: number; objs: THREE.Object3D[]; inst: { mesh: THREE.InstancedMesh; name: string }[] }[];
  props: Map<number, PropRef[]>; lights: Light[]; bell: THREE.Object3D | null; bind(): void; dispose(): void; seeAll(v: boolean): void;
}

const wind = /* glsl */ `vec3 sway(vec3 p, float t){ float k = clamp(-p.y, 0., 3.) / 2.6; return vec3(p.x + sin(t * .7 + p.y * 1.3 + p.x) * .02 * k, p.y, p.z + (sin(t * 1.1 + p.y * 2.4 + modelMatrix[3].x) * .07 + sin(t * 1.9 + p.x * 5. + p.y * 3.) * .025 + .05) * k); }`;
function bannerMesh(): THREE.InstancedMesh | null { return null; }
void bannerMesh;

export function bannerMaterial() {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U as never, side: THREE.DoubleSide,
    vertexShader: `uniform float uTime; out vec3 vP; out vec3 vN; out vec2 vUv; ${wind} void main(){ mat4 m = modelMatrix * instanceMatrix; float ph = instanceMatrix[3].x * 3. + instanceMatrix[3].z; vec3 p = sway(position, uTime + ph), q = sway(position + vec3(.02, 0., 0.), uTime + ph), r = sway(position + vec3(0., -.02, 0.), uTime + ph); vec3 n = normalize(cross(r - p, q - p)); vP = (m * vec4(p, 1.)).xyz; vN = mat3(m) * n; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
    fragmentShader: LIGHTING + `uniform sampler2DArray uDet; in vec3 vP; in vec3 vN; in vec2 vUv; layout(location = 0) out vec4 o;
      float bell(vec2 p){ float w = mix(.36, .15, smoothstep(-.32, .3, p.y)) + .1 * smoothstep(-.2, -.36, p.y); float b = max(abs(p.x) - w, max(p.y - .34, -.34 - p.y)); b = min(b, length(p - vec2(0., .36)) - .09); b = min(b, length(p - vec2(0., -.42)) - .07); return b; }
      void main(){ vec2 p = vUv; float rag = texture(uNoise, vec3(p.x * .9 + vP.x * .1, .5, vP.z * .13)).r; float bot = abs(p.x - .5) * .22 + rag * .22 - .06; if (p.y < bot) discard; if (texture(uNoise, vec3(p * vec2(.7, 1.6), vP.x * .2)).g > .74) discard;
        vec3 N = normalize(vN) * (gl_FrontFacing ? 1. : -1.); vec4 d = texture(uDet, vec3(p * vec2(1.2, 2.8) * 2.4, 2.));
        float em = smoothstep(.012, -.012, bell((p - vec2(.5, .6)) * vec2(1.15, 2.6))), bd = smoothstep(.012, 0., abs(abs(p.x - .5) - .42) - .012);
        vec3 c = mix(vec3(.13, .008, .012), vec3(.35, .2, .06), max(em, bd)) * mix(.45, 1.5, d.b); c *= .55 + .6 * texture(uNoise, vP * .4).r;
        Surf s; s.alb = c; s.gn = N; s.n = normalize(N + vec3(d.r - .5, d.g - .5, 0.) * .8); s.rough = .9; s.metal = 0.; s.ao = mix(.6, 1., p.y); s.emis = vec3(0.); vec3 lit = shade(s, vP); s.n = -s.n; s.gn = -s.gn; o = vec4(lit + shade(s, vP) * .25, 1.); }` });
}
const waterMat = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U as never,
  vertexShader: `in vec4 amat; out vec3 vP; out float vK; void main(){ vP = position; vK = amat.x; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
  fragmentShader: LIGHTING + `in vec3 vP; in float vK; layout(location = 0) out vec4 o;
    void main(){ Surf s; s.gn = vec3(0., 1., 0.); s.metal = 0.; s.ao = 1.; s.emis = vec3(0.);
      if (vK > .5) { vec2 q = vP.xz * .16; float a = texture(uNoise, vec3(q, uTime * .012)).r, b = texture(uNoise, vec3(q * 2.7 + a * .6, uTime * .03 + 2.)).g; float crust = smoothstep(.42, .62, a * .55 + b * .5); float hot = pow(1. - crust, 2.);
        s.alb = vec3(.02, .015, .013); s.rough = .8; s.n = normalize(vec3((a - .5) * 1.4, 1., (b - .5) * 1.4)); s.emis = mix(vec3(.5, .02, .0), vec3(9., 2.3, .25), hot) * (.12 + hot) * (.85 + .15 * sin(uTime * 1.3 + a * 12.)); }
      else { vec3 g = vec3(0.); for (int i = 0; i < 3; i++) { float f = float(i); vec2 q = vP.xz * (.22 + f * .31) + vec2(uTime * .018 * (1. + f), -uTime * .013 * (f - 1.)); float e = .012; float c = texture(uNoise, vec3(q, f * .3 + uTime * .02)).r; g.x += (texture(uNoise, vec3(q + vec2(e, 0.), f * .3 + uTime * .02)).r - c) / e * .035; g.z += (texture(uNoise, vec3(q + vec2(0., e), f * .3 + uTime * .02)).r - c) / e * .035; }
        s.n = normalize(vec3(-g.x, 1., -g.z)); s.alb = vec3(.012, .02, .017); s.rough = .06; }
      o = vec4(shade(s, vP), 1.); }` });

export function buildLevel(d: Dungeon, w: World): LevelView {
  const group = new THREE.Group(), mat = levelMaterial(), wmat = waterMat(), pmat = modelMaterial('inst'), smat = shadowMaterial();
  const chunks: LevelView['chunks'] = [];
  const bufs = Array.from({ length: NC * NC }, () => new Buf()), wet = Array.from({ length: NC * NC }, () => new Buf());
  const look = (k: number) => LOOK[d.room[k] < 0 ? 'hall' : d.rooms[d.room[k]].type];
  const ceilCache = new Map<number, number>();
  const ceil = (k: number, x: number, z: number) => { const key = k * 4096 + Math.round((x - (k % N) * CELL) * 16) * 64 + Math.round((z - ((k / N) | 0) * CELL) * 16); let v = ceilCache.get(key); if (v === undefined) { v = ceilAt(d, k, x, z); ceilCache.set(key, v); } return v; };
  const solid = (x: number, z: number) => x < 0 || z < 0 || x >= N || z >= N || d.kind[idx(x, z)] === K.SOLID;

  for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
    const k = idx(cx, cz), kind = d.kind[k];
    if (kind === K.SOLID) continue;
    const ci = Math.floor(cz / CH) * NC + Math.floor(cx / CH), b = bufs[ci], L = look(k), x0 = cx * CELL, z0 = cz * CELL, st = CELL / SUB;
    const room = d.room[k] >= 0 ? d.rooms[d.room[k]] : null;
    const rough = room?.type === 'cave' ? 0.22 : 0;
    const bump = (x: number, z: number) => (rough ? (hash2(Math.round(x * 2), Math.round(z * 2), 5) - 0.5) * rough : 0);
    // floor
    if (kind === K.RAMP) {
      const steps = Math.max(2, Math.round(d.rise[k] / 0.22)), dir = d.ramp[k];
      const P = (t: number, s: number): [number, number] => (dir === 1 ? [x0 + t * CELL, z0 + s * CELL] : dir === 2 ? [x0 + (1 - t) * CELL, z0 + s * CELL] : dir === 3 ? [x0 + s * CELL, z0 + t * CELL] : [x0 + s * CELL, z0 + (1 - t) * CELL]);
      const nn = dir === 1 ? [-1, 0] : dir === 2 ? [1, 0] : dir === 3 ? [0, -1] : [0, 1];
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps, t1 = (s + 1) / steps, y0 = d.floor[k] + (d.rise[k] * s) / steps, y1 = d.floor[k] + (d.rise[k] * (s + 1)) / steps;
        const lip = 0.03 / CELL;
        const [ax, az] = P(t0 - lip, 0), [bx, bz] = P(t0 - lip, 1), [ex, ez] = P(t1, 1), [fx, fz] = P(t1, 0);
        const A = b.v(ax, y1, az, 0, 1, 0, ax / 4, az / 4, T.trim, L.floorAlt, -0.35, 1), B = b.v(bx, y1, bz, 0, 1, 0, bx / 4, bz / 4, T.trim, L.floorAlt, -0.35, 1), Cc = b.v(ex, y1, ez, 0, 1, 0, ex / 4, ez / 4, T.trim, L.floorAlt, -0.35, 0.45), D = b.v(fx, y1, fz, 0, 1, 0, fx / 4, fz / 4, T.trim, L.floorAlt, -0.35, 0.45);
        b.face(A, B, Cc, D);
        // open flanks of a stair
        for (const q of [0, 1]) { const [px, pz] = P(t0, q), [rx, rz] = P(t1, q), o = q ? 1 : -1, sx = nn[0] ? 0 : o, sz = nn[0] ? o : 0, u = (nn[0] ? px : pz) / 4, u2 = (nn[0] ? rx : rz) / 4; b.face(b.v(px, y0, pz, sx, 0, sz, u, y0 / 4, T.trim, -1, 0, 0.8), b.v(rx, y1, rz, sx, 0, sz, u2, y1 / 4, T.trim, -1, 0, 0.8), b.v(rx, y1, rz, sx, 0, sz, u2, y1 / 4, T.trim, -1, 0, 0.8), b.v(px, y1, pz, sx, 0, sz, u, y1 / 4, T.trim, -1, 0, 0.8)); }
        const u0 = (nn[0] ? az : ax) / 4, u1 = (nn[0] ? bz : bx) / 4;
        const [gx, gz] = P(t0, 0), [hx, hz] = P(t0, 1);
        b.face(b.v(gx, y0, gz, nn[0], 0, nn[1], u0, y0 / 4, T.trim, -1, 0, 0.35), b.v(hx, y0, hz, nn[0], 0, nn[1], u1, y0 / 4, T.trim, -1, 0, 0.35), b.v(hx, y1, hz, nn[0], 0, nn[1], u1, y1 / 4, T.trim, -1, 0, 0.9), b.v(gx, y1, gz, nn[0], 0, nn[1], u0, y1 / 4, T.trim, -1, 0, 0.9));
      }
    } else if (kind !== K.PIT) {
      const y = d.floor[k], ids: number[] = [];
      for (let j = 0; j <= SUB; j++) for (let i = 0; i <= SUB; i++) { const x = x0 + i * st, z = z0 + j * st, wd = wallDistance(d, x, z, 2); ids.push(b.v(x, y + bump(x, z) * smooth(0, 0.5, wd), z, 0, 1, 0, x / 4, z / 4, L.floor, L.floorAlt, room?.type === 'vault' || room?.type === 'chapel' ? -0.32 : -0.12 + (1 - smooth(0, 1.4, wd)) * 0.3, 0.42 + 0.58 * smooth(0, 1.0, wd))); }
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const a = j * (SUB + 1) + i; b.face(ids[a], ids[a + 1], ids[a + SUB + 2], ids[a + SUB + 1]); }
      if (kind === K.WATER || kind === K.LAVA) { const q = wet[ci], yy = y + (kind === K.WATER ? 0.36 : 0.14), f = kind === K.LAVA ? 1 : 0; q.face(q.v(x0, yy, z0, 0, 1, 0, 0, 0, f, 0, 0, 1), q.v(x0 + CELL, yy, z0, 0, 1, 0, 0, 0, f, 0, 0, 1), q.v(x0 + CELL, yy, z0 + CELL, 0, 1, 0, 0, 0, f, 0, 0, 1), q.v(x0, yy, z0 + CELL, 0, 1, 0, 0, 0, f, 0, 0, 1)); }
    }
    // ceiling
    {
      const ids: number[] = [], e = 0.04;
      for (let j = 0; j <= SUB; j++) for (let i = 0; i <= SUB; i++) {
        const x = x0 + i * st, z = z0 + j * st, y = ceil(k, x, z), ix = Math.min(Math.max(x, x0 + e), x0 + CELL - e), iz = Math.min(Math.max(z, z0 + e), z0 + CELL - e);
        const gx = (ceilAt(d, k, ix + e, iz) - ceilAt(d, k, ix - e, iz)) / (2 * e), gz = (ceilAt(d, k, ix, iz + e) - ceilAt(d, k, ix, iz - e)) / (2 * e), m = Math.hypot(gx, 1, gz), steep = Math.hypot(gx, gz) > 1.6;
        ids.push(b.v(x, y, z, gx / m, -1 / m, gz / m, (steep && Math.abs(gx) > Math.abs(gz) ? y : x) / 4, (steep && Math.abs(gz) >= Math.abs(gx) ? y : z) / 4, L.ceil, L.ceilAlt, -0.05, 0.55 + 0.45 * smooth(0, 1.2, wallDistance(d, x, z, 2))));
      }
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const a = j * (SUB + 1) + i; b.face(ids[a], ids[a + 1], ids[a + SUB + 2], ids[a + SUB + 1]); }
    }
    // walls, risers and lintels
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = -dx, nz = -dz, s = solid(cx + dx, cz + dz), nk = s ? -1 : idx(cx + dx, cz + dz);
      const ex = dx > 0 ? x0 + CELL : x0, ez = dz > 0 ? z0 + CELL : z0;
      const at = (i: number): [number, number] => (dx ? [ex, z0 + i * st] : [x0 + i * st, ez]);
      const strip = (lo: (i: number) => number, hi: (i: number) => number, layer: number, alt: number, wall: boolean) => {
        let any = false; for (let i = 0; i <= SUB; i++) if (hi(i) - lo(i) > 0.02) any = true;
        if (!any) return;
        const maxH = Math.max(...[0, 1, 2, 3, 4].map((i) => hi(i) - lo(i))), rows = wall ? Math.max(3, Math.round(maxH / 0.9)) : Math.max(1, Math.round(maxH / 1.2));
        let prev: number[] = [];
        for (let r = 0; r <= rows; r++) {
          const row: number[] = [];
          for (let i = 0; i <= SUB; i++) {
            const [px, pz] = at(i), a = lo(i), h = Math.max(0, hi(i) - a), y = a + (h * r) / rows;
            const side = wallDistance(d, px + nx * 0.55, pz + nz * 0.55, 0.55) / 0.55;
            const ao = (wall ? (0.45 + 0.55 * smooth(0, 0.8, y - a)) * (0.7 + 0.3 * smooth(0, 0.9, a + h - y)) : 0.85) * (0.55 + 0.45 * clamp01(side));
            const jx = rough ? nx * bump(px + y, pz) * 1.6 : 0, jz = rough ? nz * bump(px, pz + y) * 1.6 : 0;
            row.push(b.v(px + (i % SUB && r % rows ? jx : 0), y, pz + (i % SUB && r % rows ? jz : 0), nx, 0, nz, (dx ? pz : px) / 4, y / 4, layer, alt, -0.1 + (1 - smooth(0, 1.6, y - a)) * 0.12, ao));
          }
          if (prev.length) for (let i = 0; i < SUB; i++) b.face(prev[i], prev[i + 1], row[i + 1], row[i]);
          prev = row;
        }
      };
      const lowK = kind === K.PIT ? () => PIT_Y : (i: number) => { const [x, z] = at(i); return w.cellFloor(k, x, z); };
      if (s) {
        strip(lowK, (i) => { const [x, z] = at(i); return ceil(k, x, z); }, L.wall, L.wallAlt, true);
        // plinth course along the wall
        if (room?.type !== 'cave' && kind !== K.PIT && kind !== K.RAMP) {
          const y = d.floor[k], h = 0.3, o = 0.07, [ax, az] = at(0), [bx, bz] = at(SUB); const V = (x: number, yy: number, z: number, n: number[], v: number, ao: number) => b.v(x, yy, z, n[0], n[1], n[2], (dx ? z : x) / 4, v, T.trim, -1, 0, ao);
          const f = [nx, 0, nz], u = [0, 1, 0], q = nx * o, r = nz * o;
          b.face(V(ax + q, y, az + r, f, y / 4, 0.45), V(bx + q, y, bz + r, f, y / 4, 0.45), V(bx + q, y + h, bz + r, f, (y + h) / 4, 1), V(ax + q, y + h, az + r, f, (y + h) / 4, 1));
          b.face(V(ax + q, y + h, az + r, u, 0.1, 1), V(bx + q, y + h, bz + r, u, 0.1, 1), V(bx, y + h, bz, u, 0.12, 0.5), V(ax, y + h, az, u, 0.12, 0.5));
        }
      } else {
        // a stone lip along every drop, so an edge reads from afar
        if (kind === K.FLOOR && room && room.type !== 'cave' && d.kind[nk] !== K.WATER && d.kind[nk] !== K.LAVA && d.floor[k] - (d.kind[nk] === K.PIT ? PIT_Y : Math.max(...[0, SUB].map((i) => w.cellFloor(nk, ...at(i))))) > 0.3) {
          const y = d.floor[k], h = 0.17, o = 0.07, [ax, az] = at(0), [bx, bz] = at(SUB), V = (x: number, yy: number, z: number, n: number[], v: number, ao: number) => b.v(x, yy, z, n[0], n[1], n[2], (dx ? z : x) / 4, v, T.trim, -1, -0.3, ao), f = [dx, 0, dz], u = [0, 1, 0], q = dx * o, r = dz * o, s = -dx * 0.24, t = -dz * 0.24;
          b.face(V(ax + q, y - h, az + r, f, 0, 0.7), V(bx + q, y - h, bz + r, f, 0, 0.7), V(bx + q, y + 0.025, bz + r, f, h / 4, 1), V(ax + q, y + 0.025, az + r, f, h / 4, 1)); b.face(V(ax + q, y + 0.025, az + r, u, 0.1, 1), V(bx + q, y + 0.025, bz + r, u, 0.1, 1), V(bx + s, y + 0.025, bz + t, u, 0.18, 1), V(ax + s, y + 0.025, az + t, u, 0.18, 1)); b.face(V(ax + q, y - h, az + r, [0, -1, 0], 0.1, 0.4), V(bx + q, y - h, bz + r, [0, -1, 0], 0.1, 0.4), V(bx, y - h, bz, [0, -1, 0], 0.12, 0.4), V(ax, y - h, az, [0, -1, 0], 0.12, 0.4));
        }
        const nf = d.kind[nk] === K.PIT ? PIT_Y : 0;
        strip(lowK, (i) => { const [x, z] = at(i); return Math.max(lowK(i), d.kind[nk] === K.PIT ? nf : w.cellFloor(nk, x, z)); }, kind === K.PIT ? T.rock : T.trim, kind === K.PIT ? T.ashlar : -1, false);
        strip((i) => { const [x, z] = at(i); return Math.min(ceil(k, x, z), Math.max(ceil(nk, x, z), lowK(i))); }, (i) => { const [x, z] = at(i); return ceil(k, x, z); }, L.wall, L.wallAlt, false);
      }
    }
  }

  // gothic ribs along bay borders and diagonals
  for (const r of d.rooms) {
    if (r.ceilType !== C.VAULT) continue;
    const bw = ((r.x1 - r.x0) * CELL) / r.bayX, bh = ((r.z1 - r.z0) * CELL) / r.bayZ;
    const inside = (x: number, z: number) => idx(Math.min(r.x1 - 1, Math.max(r.x0, Math.floor(x / CELL))), Math.min(r.z1 - 1, Math.max(r.z0, Math.floor(z / CELL))));
    const rib = (ax: number, az: number, bx: number, bz: number, wd: number, dp: number) => {
      const b = bufs[Math.floor(((az + bz) / 2 / CELL) / CH) * NC + Math.floor(((ax + bx) / 2 / CELL) / CH)], S = 16, L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, sx = -tz, sz = tx;
      let prev: number[] | null = null;
      for (let i = 0; i <= S; i++) {
        const t = i / S, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ceilAt(d, inside(x, z), x, z) + 0.05, u = (t * L) / 4;
        const v = (o: number, yy: number, nx: number, ny: number, nz: number, vv: number, ao: number) => b.v(x + sx * o, yy, z + sz * o, nx, ny, nz, u, vv, T.trim, -1, 0, ao);
        const cur = [v(-wd, y, -sx, 0, -sz, 0, 0.6), v(-wd * 0.7, y - dp, -sx, 0, -sz, 0.06, 1), v(-wd * 0.7, y - dp, 0, -1, 0, 0.07, 1), v(wd * 0.7, y - dp, 0, -1, 0, 0.13, 1), v(wd * 0.7, y - dp, sx, 0, sz, 0.14, 1), v(wd, y, sx, 0, sz, 0.2, 0.6)];
        if (prev) { b.face(prev[0], prev[1], cur[1], cur[0]); b.face(prev[2], prev[3], cur[3], cur[2]); b.face(prev[4], prev[5], cur[5], cur[4]); }
        prev = cur;
      }
    };
    for (let i = 0; i < r.bayX; i++) for (let j = 0; j < r.bayZ; j++) { const x = r.x0 * CELL + i * bw, z = r.z0 * CELL + j * bh; rib(x, z, x + bw, z + bh, 0.13, 0.26); rib(x + bw, z, x, z + bh, 0.13, 0.26); }
    for (let i = 1; i < r.bayX; i++) for (let j = 0; j < r.bayZ; j++) rib(r.x0 * CELL + i * bw, r.z0 * CELL + j * bh, r.x0 * CELL + i * bw, r.z0 * CELL + (j + 1) * bh, 0.2, 0.34);
    for (let j = 1; j < r.bayZ; j++) for (let i = 0; i < r.bayX; i++) rib(r.x0 * CELL + i * bw, r.z0 * CELL + j * bh, r.x0 * CELL + (i + 1) * bw, r.z0 * CELL + j * bh, 0.2, 0.34);
  }

  // ---- props: one InstancedMesh per model per chunk
  const inst = new Map<string, { ci: number; name: string; m: THREE.Matrix4[]; ids: number[] }>();
  const M4 = (x: number, y: number, z: number, rot: number, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(sx, sy, sz));
  const put = (name: string, x: number, z: number, m: THREE.Matrix4, id = -1) => { const ci = Math.min(NC - 1, Math.floor(z / CELL / CH)) * NC + Math.min(NC - 1, Math.floor(x / CELL / CH)), key = ci + name; let e = inst.get(key); if (!e) inst.set(key, (e = { ci, name, m: [], ids: [] })); e.m.push(m); e.ids.push(id); };
  const banners: THREE.Matrix4[] = []; let bell: THREE.Object3D | null = null;
  const column = (p: { x: number; z: number; y: number }, top: number, pre: string, bH: number, cH: number, rot: number) => { const len = Math.max(0.2, top - p.y - bH - cH); put(`pr_${pre}_base`, p.x, p.z, M4(p.x, p.y, p.z, rot)); put(`pr_${pre}_shaft`, p.x, p.z, M4(p.x, p.y + bH + len / 2, p.z, rot, 1, len, 1)); put(`pr_${pre}_cap`, p.x, p.z, M4(p.x, top - cH, p.z, rot)); };
  const cellTop = (x: number, z: number) => { const k = idx(Math.floor(x / CELL), Math.floor(z / CELL)); return d.room[k] >= 0 && d.rooms[d.room[k]].ceilType === C.SKY ? ceilAt(d, k, x, z) : d.ceil[k]; };
  const single = (p: Prop) => {
    if (p.kind === 'pillar') column(p, cellTop(p.x, p.z) + 0.05, 'pillar', 0.6, 0.58, 0);
    else if (p.kind === 'pillarS') column(p, cellTop(p.x, p.z) + 0.05, 'pillarS', 0.33, 0.36, 0);
    else if (p.kind === 'banner') banners.push(M4(p.x, p.y, p.z, p.rot));
    else if (p.kind === 'bell') { const g = new THREE.Mesh(geo('pr_bell'), modelMaterial('rigid')); g.position.set(p.x, p.y, p.z); g.userData.shadow = true; bell = g; group.add(g); }
    else if (p.kind === 'spikes' || p.kind === 'plate') { /* traps are dynamic */ }
    else put('pr_' + p.kind, p.x, p.z, M4(p.x, p.y, p.z, p.rot, p.scale, p.scale, p.scale), p.id);
  };
  d.props.forEach(single);
  for (const t of d.traps) put('pr_plate', t.x, t.z, M4(t.x, t.y, t.z, 0));
  // engaged half-columns carry the vaults on the walls
  for (const r of d.rooms) {
    if (r.ceilType !== C.VAULT) continue;
    const bw = ((r.x1 - r.x0) * CELL) / r.bayX, bh = ((r.z1 - r.z0) * CELL) / r.bayZ;
    const tryAt = (x: number, z: number, nx: number, nz: number) => {
      const c = (o: number) => [Math.floor((x - nx * 0.5 + (nz ? o : 0)) / CELL), Math.floor((z - nz * 0.5 + (nx ? o : 0)) / CELL)] as const, q = (o: number) => [Math.floor((x + nx * 0.5 + (nz ? o : 0)) / CELL), Math.floor((z + nz * 0.5 + (nx ? o : 0)) / CELL)] as const;
      for (const o of [-0.5, 0.5]) { const [a, b] = c(o), [e, f] = q(o); if (!solid(a, b) || solid(e, f) || d.kind[idx(e, f)] !== K.FLOOR) return; }
      if (d.props.some((p) => (p.kind === 'torch' || p.kind === 'shelf' || p.kind === 'banner' || p.kind === 'gargoyle') && Math.hypot(p.x - x, p.z - z) < 1.25)) return;
      column({ x: x + nx * 0.06, z: z + nz * 0.06, y: r.floor }, r.floor + r.ceil + 0.05, 'half', 0.47, 0.27, Math.atan2(nx, nz));
    };
    for (let i = 1; i < r.bayX; i++) { const x = r.x0 * CELL + i * bw; tryAt(x, r.z0 * CELL, 0, 1); tryAt(x, r.z1 * CELL, 0, -1); }
    for (let j = 1; j < r.bayZ; j++) { const z = r.z0 * CELL + j * bh; tryAt(r.x0 * CELL, z, 1, 0); tryAt(r.x1 * CELL, z, -1, 0); }
  }

  const props: LevelView['props'] = new Map(), byChunk = new Map<number, THREE.Object3D[]>(), byInst = new Map<number, { mesh: THREE.InstancedMesh; name: string }[]>();
  for (const e of inst.values()) {
    const g0 = geo(e.name), im = new THREE.InstancedMesh(g0.clone(), pmat, e.m.length);
    im.geometry.setAttribute('ifx', new THREE.InstancedBufferAttribute(new Float32Array(e.m.length), 1));
    const lo = geo(e.name, 1).clone(); lo.setAttribute('ifx', im.geometry.getAttribute('ifx')); im.userData.lods = [im.geometry, lo];
    e.m.forEach((m, i) => { im.setMatrixAt(i, m); if (e.ids[i] >= 0) { const a = props.get(e.ids[i]) ?? []; a.push({ mesh: im, index: i }); props.set(e.ids[i], a); } });
    im.computeBoundingSphere(); im.userData.shadow = true; im.userData.shadowMat = smat; im.matrixAutoUpdate = false; group.add(im);
    (byChunk.get(e.ci) ?? byChunk.set(e.ci, []).get(e.ci)!).push(im); (byInst.get(e.ci) ?? byInst.set(e.ci, []).get(e.ci)!).push({ mesh: im, name: e.name });
  }
  if (banners.length) { const g = new THREE.PlaneGeometry(1.05, 2.7, 8, 16); g.translate(0, -1.35, 0); const im = new THREE.InstancedMesh(g, bannerMaterial(), banners.length); banners.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); im.frustumCulled = false; group.add(im); }
  for (let i = 0; i < NC * NC; i++) {
    const objs = byChunk.get(i) ?? [];
    if (bufs[i].i.length) { const m = new THREE.Mesh(bufs[i].geo(), mat); m.userData.shadow = true; m.userData.shadowMat = smat; m.matrixAutoUpdate = false; group.add(m); objs.push(m); }
    if (wet[i].i.length) { const m = new THREE.Mesh(wet[i].geo(), wmat); m.matrixAutoUpdate = false; group.add(m); objs.push(m); }
    if (objs.length) chunks.push({ cx: ((i % NC) + 0.5) * CH * CELL, cz: (Math.floor(i / NC) + 0.5) * CH * CELL, r: CH * CELL * 0.75, objs, inst: byInst.get(i) ?? [] });
  }
  const [volA, volB] = bakeVolume(d, w);
  return { group, chunks, props, lights: d.lights, bell, seeAll(v) { for (const c of chunks) for (const o of c.objs) o.visible = v; }, bind() { U.uVolA.value = volA; U.uVolB.value = volB; }, dispose() { for (const c of chunks) for (const e of c.inst) for (const g of e.mesh.userData.lods as THREE.BufferGeometry[]) g.dispose(); group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && !m.userData.keep) m.geometry.dispose(); if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); }); mat.dispose(); wmat.dispose(); pmat.dispose(); smat.dispose(); volA.dispose(); volB.dispose(); } };
}

/** direct light with wall and pillar occlusion on a 1 m grid, then a few diffusion bounces */
export function bakeVolume(d: Dungeon, w: World): [THREE.Data3DTexture, THREE.Data3DTexture] {
  const [X, Y, Z] = VOL_DIM, n = X * Y * Z, sx = VOL_SIZE.x / X, sy = VOL_SIZE.y / Y, sz = VOL_SIZE.z / Z;
  const open = new Uint8Array(n), E = new Float32Array(n * 3), D = new Float32Array(n * 3), at = (x: number, y: number, z: number) => (z * Y + y) * X + x;
  for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) {
    const wx = (x + 0.5) * sx, wz = (z + 0.5) * sz, k = idx(Math.floor(wx / CELL), Math.floor(wz / CELL));
    if (d.kind[k] === K.SOLID) continue;
    const f = d.kind[k] === K.PIT ? -9 : w.cellFloor(k, wx, wz), c = ceilAt(d, k, wx, wz);
    for (let y = 0; y < Y; y++) { const wy = VOL_MIN.y + (y + 0.5) * sy; if (wy > f - 0.55 && wy < c + 0.3) open[at(x, y, z)] = 1; }
  }
  for (const l of d.lights) {
    const R = l.radius * 1.15;
    for (let z = Math.max(0, Math.floor((l.z - R) / sz)); z <= Math.min(Z - 1, (l.z + R) / sz); z++) for (let x = Math.max(0, Math.floor((l.x - R) / sx)); x <= Math.min(X - 1, (l.x + R) / sx); x++) for (let y = 0; y < Y; y++) {
      const i = at(x, y, z); if (!open[i]) continue;
      const k = idx(Math.floor(((x + 0.5) * sx) / CELL), Math.floor(((z + 0.5) * sz) / CELL)), fl = d.kind[k] === K.PIT ? -99 : w.cellFloor(k, (x + 0.5) * sx, (z + 0.5) * sz);
      const px = (x + 0.5) * sx, py = Math.max(fl + 0.12, VOL_MIN.y + (y + 0.5) * sy), pz = (z + 0.5) * sz, dx = px - l.x, dy = py - l.y, dz = pz - l.z, m = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (m > R) continue;
      if (m > 0.5 && w.ray(l.x, l.y, l.z, dx / m, dy / m, dz / m, m - 0.05, 'sight')) continue;
      const q = (m * m) / (R * R), att = ((1 - q) * (1 - q) * l.power) / (m * m + 1.6);
      E[i * 3] += l.r * att; E[i * 3 + 1] += l.g * att; E[i * 3 + 2] += l.b * att;
      const lum = (l.r * 0.3 + l.g * 0.59 + l.b * 0.11) * att; if (m > 0.01) { D[i * 3] -= (dx / m) * lum; D[i * 3 + 1] -= (dy / m) * lum; D[i * 3 + 2] -= (dz / m) * lum; }
    }
  }
  let I = new Float32Array(n * 3); const nb = [1, -1, X, -X, X * Y, -X * Y];
  for (let it = 0; it < 9; it++) {
    const O = new Float32Array(n * 3);
    for (let z = 1; z < Z - 1; z++) for (let y = 0; y < Y; y++) for (let x = 1; x < X - 1; x++) {
      const i = at(x, y, z); if (!open[i]) continue;
      for (let c = 0; c < 3; c++) { let s = 0; for (let q = 0; q < 6; q++) { const j = i + nb[q]; s += (q === 2 && y === Y - 1) || (q === 3 && y === 0) || !open[j] ? (E[i * 3 + c] * 0.24 + I[i * 3 + c] * 0.32) : I[j * 3 + c] + E[j * 3 + c] * 0.05; } O[i * 3 + c] = (s / 6) * 0.965; }
    }
    I = O;
  }
  const A = new Float32Array(n * 4), B = new Uint8Array(n * 4), fill = new Uint8Array(open);
  for (let i = 0; i < n; i++) if (open[i]) {
    const r = E[i * 3] * 0.3 + I[i * 3], g = E[i * 3 + 1] * 0.3 + I[i * 3 + 1], b = E[i * 3 + 2] * 0.3 + I[i * 3 + 2], lum = (E[i * 3] * 0.3 + E[i * 3 + 1] * 0.59 + E[i * 3 + 2] * 0.11) + 1e-5, tot = r * 0.3 + g * 0.59 + b * 0.11 + 1e-5, k = Math.min(1, (lum * 0.45) / tot) / lum;
    A[i * 4] = r; A[i * 4 + 1] = g; A[i * 4 + 2] = b; A[i * 4 + 3] = 1; for (let c = 0; c < 3; c++) B[i * 4 + c] = 127.5 + 127.5 * Math.max(-1, Math.min(1, D[i * 3 + c] * k));
  } else { B[i * 4] = B[i * 4 + 1] = B[i * 4 + 2] = 128; }
  // bleed into solid voxels so trilinear lookups at walls stay bright
  for (let it = 0; it < 2; it++) { const src = fill.slice(); for (let z = 1; z < Z - 1; z++) for (let y = 0; y < Y; y++) for (let x = 1; x < X - 1; x++) { const i = at(x, y, z); if (src[i]) continue; let c = 0, r = 0, g = 0, b = 0, p = 0, q = 0, s = 0; for (let e = 0; e < 6; e++) { if ((e === 2 && y === Y - 1) || (e === 3 && y === 0)) continue; const j = i + nb[e]; if (!src[j]) continue; c++; r += A[j * 4]; g += A[j * 4 + 1]; b += A[j * 4 + 2]; p += B[j * 4]; q += B[j * 4 + 1]; s += B[j * 4 + 2]; } if (c) { A[i * 4] = r / c; A[i * 4 + 1] = g / c; A[i * 4 + 2] = b / c; B[i * 4] = p / c; B[i * 4 + 1] = q / c; B[i * 4 + 2] = s / c; fill[i] = 1; } } }
  const H = new Uint16Array(n * 4); for (let i = 0; i < n * 4; i++) H[i] = THREE.DataUtils.toHalfFloat(A[i]);
  const mk = (data: Uint16Array | Uint8Array, type: THREE.TextureDataType) => { const t = new THREE.Data3DTexture(data as never, X, Y, Z); t.format = THREE.RGBAFormat; t.type = type; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  return [mk(H, THREE.HalfFloatType), mk(B, THREE.UnsignedByteType)];
}
