import { CELL, C, Dungeon, K, N, PROPS, Prop, idx } from './dungeon';
import { hyp } from './math';

export const STEP = 0.45;
export const NAV = 128;

export interface Body { x: number; y: number; z: number }
export interface RayHit { t: number; nx: number; ny: number; nz: number; prop: number }

interface Col { id: number; box: boolean; x: number; z: number; r: number; hx: number; hz: number; y0: number; y1: number; sight: boolean }

export class World {
  d: Dungeon;
  alive: Uint8Array;
  cols: Col[] = [];
  private grid: number[][] = [];
  nav!: Uint8Array;
  navY!: Float32Array;
  private g = new Float32Array(NAV * NAV);
  private from = new Int32Array(NAV * NAV);
  private stamp = new Int32Array(NAV * NAV);
  private stampId = 0;

  constructor(d: Dungeon) {
    this.d = d;
    this.alive = new Uint8Array(d.props.length).fill(1);
    for (let i = 0; i < N * N; i++) this.grid.push([]);
    for (const p of d.props) this.addCollider(p);
    for (const c of d.chests) this.pushCol({ id: -100 - c.id, box: false, x: c.x, z: c.z, r: 0.5, hx: 0, hz: 0, y0: c.y, y1: c.y + 0.75, sight: false });
    this.buildNav();
  }

  private addCollider(p: Prop) {
    const def = PROPS[p.kind];
    if (!def.shape) return;
    const odd = Math.abs(Math.round(p.rot / (Math.PI / 2))) % 2 === 1;
    this.pushCol({
      id: p.id, box: def.shape === 2, x: p.x, z: p.z, r: (def.r ?? 0) * p.scale,
      hx: (odd ? def.hz : def.hx) ?? 0, hz: (odd ? def.hx : def.hz) ?? 0, y0: p.y, y1: p.y + def.h, sight: !!def.sight,
    });
  }
  private pushCol(c: Col) {
    const i = this.cols.length;
    this.cols.push(c);
    const ex = c.box ? c.hx : c.r, ez = c.box ? c.hz : c.r;
    for (let z = Math.floor((c.z - ez) / CELL); z <= Math.floor((c.z + ez) / CELL); z++)
      for (let x = Math.floor((c.x - ex) / CELL); x <= Math.floor((c.x + ex) / CELL); x++) this.grid[idx(x, z)]?.push(i);
  }
  colAlive(c: Col) { return c.id < 0 ? !this.gone.has(c.id) : this.alive[c.id] === 1; }
  private gone = new Set<number>();
  /** a mimic takes its chest with it */
  removeChest(id: number) { this.gone.add(-100 - id); }

  kindAt(x: number, z: number): number {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    return cx < 0 || cz < 0 || cx >= N || cz >= N ? K.SOLID : this.d.kind[idx(cx, cz)];
  }
  /** floor height of cell k at a world position */
  cellFloor(k: number, x: number, z: number): number {
    const d = this.d;
    if (d.kind[k] !== K.RAMP) return d.floor[k];
    const cx = (k % N) * CELL, cz = ((k / N) | 0) * CELL;
    const u = Math.min(1, Math.max(0, (x - cx) / CELL)), v = Math.min(1, Math.max(0, (z - cz) / CELL));
    const t = d.ramp[k] === 1 ? u : d.ramp[k] === 2 ? 1 - u : d.ramp[k] === 3 ? v : 1 - v;
    return d.floor[k] + d.rise[k] * t;
  }
  floorAt(x: number, z: number): number {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    if (cx < 0 || cz < 0 || cx >= N || cz >= N) return 50;
    const k = idx(cx, cz);
    return this.d.kind[k] === K.SOLID ? 50 : this.cellFloor(k, x, z);
  }
  /** what a body of radius r standing at height y rests on */
  ground(x: number, z: number, y: number, r: number): number {
    let g = -99;
    const f = this.floorAt(x, z);
    if (f <= y + STEP) g = f;
    // ledges: the rim of a pit still holds a boot
    const e = r * 0.55;
    for (let i = 0; i < 4; i++) {
      const q = this.floorAt(x + (i === 0 ? e : i === 1 ? -e : 0), z + (i === 2 ? e : i === 3 ? -e : 0));
      if (q <= y + STEP && q > g) g = q;
    }
    const cell = this.grid[idx(Math.floor(x / CELL), Math.floor(z / CELL))];
    if (cell) for (const i of cell) {
      const c = this.cols[i];
      if (!this.colAlive(c) || c.y1 > y + STEP || c.y1 < g) continue;
      const inside = c.box ? Math.abs(x - c.x) < c.hx + r * 0.6 && Math.abs(z - c.z) < c.hz + r * 0.6 : hyp(x - c.x, z - c.z) < c.r + r * 0.6;
      if (inside) g = c.y1;
    }
    return g;
  }

  /** slide a vertical cylinder through the level; returns true when something was hit */
  move(p: Body, dx: number, dz: number, r: number, h: number): boolean {
    let hit = false;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / (r * 0.8)));
    for (let s = 0; s < steps; s++) {
      const ox = p.x, oz = p.z; p.x += dx / steps; p.z += dz / steps;
      for (let it = 0; it < 3; it++) if (!this.push(p, r, h)) break; else hit = true;
      // two obstacles may push the centre into each other: a step that ends inside a wall never happened
      if (hit && this.floorAt(p.x, p.z) > p.y + STEP && this.floorAt(ox, oz) <= p.y + STEP) { p.x = ox; p.z = oz; }
    }
    return hit;
  }
  private push(p: Body, r: number, h: number): boolean {
    let any = false;
    const x0 = Math.floor((p.x - r) / CELL), x1 = Math.floor((p.x + r) / CELL), z0 = Math.floor((p.z - r) / CELL), z1 = Math.floor((p.z + r) / CELL);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const k = idx(x, z);
      const px = Math.max(x * CELL, Math.min(p.x, (x + 1) * CELL)), pz = Math.max(z * CELL, Math.min(p.z, (z + 1) * CELL));
      const out = x < 0 || z < 0 || x >= N || z >= N;
      if (out || this.d.kind[k] === K.SOLID || this.cellFloor(k, px, pz) > p.y + STEP) {
        if (this.resolve(p, px, pz, r, x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL)) any = true;
      }
      if (out) continue;
      for (const i of this.grid[k]) {
        const c = this.cols[i];
        if (!this.colAlive(c) || c.y1 <= p.y + STEP * 0.8 || c.y0 >= p.y + h) continue;
        if (c.box) {
          const qx = Math.max(c.x - c.hx, Math.min(p.x, c.x + c.hx)), qz = Math.max(c.z - c.hz, Math.min(p.z, c.z + c.hz));
          if (this.resolve(p, qx, qz, r, c.x - c.hx, c.z - c.hz, c.x + c.hx, c.z + c.hz)) any = true;
        } else {
          const ex = p.x - c.x, ez = p.z - c.z, m = hyp(ex, ez), min = r + c.r;
          if (m < min - 1e-5) { const q = m > 1e-4 ? (min - m) / m : 0; if (q) { p.x += ex * q; p.z += ez * q; } else p.x += min; any = true; }
        }
      }
    }
    return any;
  }
  private resolve(p: Body, qx: number, qz: number, r: number, bx0: number, bz0: number, bx1: number, bz1: number): boolean {
    const ex = p.x - qx, ez = p.z - qz, m2 = ex * ex + ez * ez;
    if (m2 >= r * r - 1e-6) return false;
    if (m2 > 1e-9) { const m = Math.sqrt(m2), q = (r - m) / m; p.x += ex * q; p.z += ez * q; return true; }
    // centre inside the box: leave through the nearest side
    const l = p.x - bx0, rr = bx1 - p.x, t = p.z - bz0, b = bz1 - p.z, m = Math.min(l, rr, t, b);
    if (m === l) p.x = bx0 - r; else if (m === rr) p.x = bx1 + r; else if (m === t) p.z = bz0 - r; else p.z = bz1 + r;
    return true;
  }

  /** first hit along a ray, or null. mode 'sight' ignores low furniture */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, mode: 'solid' | 'sight' | 'walls' = 'solid'): RayHit | null {
    const d = this.d;
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const idxX = dx !== 0 ? Math.abs(CELL / dx) : Infinity, idxZ = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
    let tx = dx !== 0 ? ((dx > 0 ? (cx + 1) * CELL : cx * CELL) - ox) / dx : Infinity;
    let tz = dz !== 0 ? ((dz > 0 ? (cz + 1) * CELL : cz * CELL) - oz) / dz : Infinity;
    let t = 0, nx = 0, nz = 0;
    let best: RayHit | null = null;
    for (let guard = 0; guard < 220; guard++) {
      if (cx < 0 || cz < 0 || cx >= N || cz >= N) return { t, nx, ny: 0, nz, prop: -1 };
      const k = idx(cx, cz);
      if (d.kind[k] === K.SOLID) return best && best.t < t ? best : { t, nx, ny: 0, nz, prop: -1 };
      const y0 = oy + dy * t;
      const hx = ox + dx * t, hz = oz + dz * t;
      const top = d.room[k] >= 0 ? d.ceil[k] + (d.rooms[d.room[k]].ceilType === C.SKY ? 16 : d.rooms[d.room[k]].rise) : d.ceil[k] + 1.2;
      if (t > 0 && (y0 < this.cellFloor(k, hx, hz) || y0 > top)) return best && best.t < t ? best : { t, nx, ny: 0, nz, prop: -1 };
      const tn = Math.min(tx, tz, max);
      if (mode !== 'walls') for (const i of this.grid[k]) {
        const c = this.cols[i];
        if (!this.colAlive(c) || (mode === 'sight' && !c.sight)) continue;
        const h = this.rayCol(c, ox, oy, oz, dx, dy, dz, best ? best.t : max);
        if (h) best = h;
      }
      if (best && best.t <= tn) return best;
      // floor or ceiling inside this cell
      const y1 = oy + dy * tn;
      const f1 = this.cellFloor(k, ox + dx * tn - dx * 1e-4, oz + dz * tn - dz * 1e-4);
      if (y1 < f1 || y1 > top) {
        let a = t, b = tn;
        for (let i = 0; i < 12; i++) { const m = (a + b) / 2, y = oy + dy * m; if (y < this.cellFloor(k, ox + dx * m, oz + dz * m) || y > top) b = m; else a = m; }
        return { t: a, nx: 0, ny: y1 < f1 ? 1 : -1, nz: 0, prop: -1 };
      }
      if (tn >= max) return best;
      if (tx < tz) { t = tx; tx += idxX; cx += sx; nx = -sx; nz = 0; } else { t = tz; tz += idxZ; cz += sz; nx = 0; nz = -sz; }
    }
    return best;
  }
  private rayCol(c: Col, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): RayHit | null {
    let t: number, nx = 0, nz = 0;
    if (c.box) {
      let a = 0, b = max;
      for (const [o, q, lo, hi, ax] of [[ox, dx, c.x - c.hx, c.x + c.hx, 0], [oz, dz, c.z - c.hz, c.z + c.hz, 1]] as const) {
        if (Math.abs(q) < 1e-7) { if (o < lo || o > hi) return null; continue; }
        let t0 = (lo - o) / q, t1 = (hi - o) / q;
        const flip = t0 > t1; if (flip) { const s = t0; t0 = t1; t1 = s; }
        if (t0 > a) { a = t0; nx = ax ? 0 : flip ? 1 : -1; nz = ax ? (flip ? 1 : -1) : 0; }
        if (t1 < b) b = t1;
        if (a > b) return null;
      }
      t = a;
    } else {
      const ex = ox - c.x, ez = oz - c.z, A = dx * dx + dz * dz;
      if (A < 1e-9) return null;
      const B = ex * dx + ez * dz, D = B * B - A * (ex * ex + ez * ez - c.r * c.r);
      if (D < 0) return null;
      t = (-B - Math.sqrt(D)) / A;
      if (t < 0) { if (ex * ex + ez * ez > c.r * c.r) return null; t = 0; }
      nx = (ex + dx * t) / c.r; nz = (ez + dz * t) / c.r;
    }
    if (t > max) return null;
    const y = oy + dy * t;
    if (y >= c.y0 && y <= c.y1) return { t, nx, ny: 0, nz, prop: c.id };
    if (y > c.y1 && dy < 0) {
      const tt = (c.y1 - oy) / dy, x = ox + dx * tt, z = oz + dz * tt;
      const inside = c.box ? Math.abs(x - c.x) <= c.hx && Math.abs(z - c.z) <= c.hz : hyp(x - c.x, z - c.z) <= c.r;
      if (inside && tt >= 0 && tt <= max) return { t: tt, nx: 0, ny: 1, nz: 0, prop: c.id };
    }
    return null;
  }
  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az, m = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (m < 0.01) return true;
    return !this.ray(ax, ay, az, dx / m, dy / m, dz / m, m, 'sight');
  }

  // ------------------------------------------------------------ navigation, 1 m grid
  private buildNav() {
    this.nav = new Uint8Array(NAV * NAV); this.navY = new Float32Array(NAV * NAV);
    for (let z = 0; z < NAV; z++) for (let x = 0; x < NAV; x++) this.navCell(x, z);
  }
  private navCell(x: number, z: number) {
    const wx = x + 0.5, wz = z + 0.5, i = z * NAV + x, k = this.kindAt(wx, wz);
    this.nav[i] = 0;
    if (k === K.SOLID || k === K.PIT || k === K.LAVA) return;
    this.navY[i] = this.floorAt(wx, wz);
    const b = { x: wx, y: this.navY[i], z: wz };
    this.push(b, 0.36, 1.6);
    if (hyp(b.x - wx, b.z - wz) > 0.3) return;
    this.nav[i] = 1;
  }
  /** call after a destructible prop disappears */
  breakProp(id: number) {
    if (!this.alive[id]) return;
    this.alive[id] = 0;
    const p = this.d.props[id];
    for (let z = Math.floor(p.z) - 1; z <= Math.floor(p.z) + 1; z++) for (let x = Math.floor(p.x) - 1; x <= Math.floor(p.x) + 1; x++) if (x >= 0 && z >= 0 && x < NAV && z < NAV) this.navCell(x, z);
  }
  navOpen(x: number, z: number) { const i = Math.floor(z) * NAV + Math.floor(x); return this.nav[i] === 1; }
  nearestNav(x: number, z: number): number {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let r = 0; r < 5; r++) {
      let best = -1, bd = 1e9;
      for (let j = cz - r; j <= cz + r; j++) for (let i = cx - r; i <= cx + r; i++) {
        if (i < 0 || j < 0 || i >= NAV || j >= NAV || Math.max(Math.abs(i - cx), Math.abs(j - cz)) !== r || !this.nav[j * NAV + i]) continue;
        const q = hyp(i + 0.5 - x, j + 0.5 - z);
        if (q < bd) { bd = q; best = j * NAV + i; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  /** A* on the nav grid; returns world waypoints without the start, or null */
  path(ax: number, az: number, bx: number, bz: number, limit = 5000): { x: number; z: number }[] | null {
    const s = this.nearestNav(ax, az), e = this.nearestNav(bx, bz);
    if (s < 0 || e < 0) return null;
    if (s === e) return [{ x: bx, z: bz }];
    const id = ++this.stampId, g = this.g, from = this.from, stamp = this.stamp;
    const ex = e % NAV, ez = (e / NAV) | 0;
    const heap: number[] = [], pri: number[] = [];
    const push = (n: number, p: number) => {
      let i = heap.length; heap.push(n); pri.push(p);
      while (i > 0) { const q = (i - 1) >> 1; if (pri[q] <= p) break; heap[i] = heap[q]; pri[i] = pri[q]; i = q; }
      heap[i] = n; pri[i] = p;
    };
    const pop = () => {
      const top = heap[0], n = heap.pop()!, p = pri.pop()!;
      const len = heap.length;
      if (len) {
        let i = 0;
        for (;;) { let c = i * 2 + 1; if (c >= len) break; if (c + 1 < len && pri[c + 1] < pri[c]) c++; if (pri[c] >= p) break; heap[i] = heap[c]; pri[i] = pri[c]; i = c; }
        heap[i] = n; pri[i] = p;
      }
      return top;
    };
    const H = (n: number) => { const dx = Math.abs((n % NAV) - ex), dz = Math.abs(((n / NAV) | 0) - ez); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    g[s] = 0; from[s] = -1; stamp[s] = id; push(s, H(s));
    let count = 0, found = false;
    while (heap.length && count++ < limit) {
      const n = pop();
      if (n === e) { found = true; break; }
      const x = n % NAV, z = (n / NAV) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const i = x + dx, j = z + dz;
        if (i < 0 || j < 0 || i >= NAV || j >= NAV) continue;
        const m = j * NAV + i;
        if (!this.nav[m]) continue;
        if (dx && dz && (!this.nav[z * NAV + i] || !this.nav[j * NAV + x])) continue;
        const dy = this.navY[m] - this.navY[n];
        if (dy > 0.6 || dy < -1.6) continue;
        const c = g[n] + (dx && dz ? 1.414 : 1);
        if (stamp[m] === id && g[m] <= c) continue;
        stamp[m] = id; g[m] = c; from[m] = n; push(m, c + H(m));
      }
    }
    if (!found) return null;
    const raw: number[] = [];
    for (let n = e; n !== s && n >= 0; n = from[n]) raw.push(n);
    raw.reverse();
    // string-pull: skip waypoints while the straight line stays walkable
    const out: { x: number; z: number }[] = [];
    let px = ax, pz = az, i = 0;
    while (i < raw.length) {
      let j = Math.min(raw.length - 1, i + 9);
      while (j > i && !this.walkable(px, pz, (raw[j] % NAV) + 0.5, ((raw[j] / NAV) | 0) + 0.5)) j--;
      px = (raw[j] % NAV) + 0.5; pz = ((raw[j] / NAV) | 0) + 0.5;
      out.push({ x: px, z: pz }); i = j + 1;
    }
    out[out.length - 1] = this.navOpen(bx, bz) ? { x: bx, z: bz } : out[out.length - 1];
    return out;
  }
  walkable(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax, dz = bz - az, m = hyp(dx, dz), n = Math.ceil(m / 0.4);
    if (!n) return true;
    const ox = (-dz / m) * 0.32, oz = (dx / m) * 0.32;
    let y = this.floorAt(ax, az);
    for (let i = 1; i <= n; i++) {
      const x = ax + (dx * i) / n, z = az + (dz * i) / n;
      if (!this.navOpen(x + ox, z + oz) || !this.navOpen(x - ox, z - oz)) return false;
      const f = this.floorAt(x, z);
      if (f - y > 0.5 || f - y < -1.2) return false;
      y = f;
    }
    return true;
  }
}
