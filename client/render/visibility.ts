import { C, CELL, Dungeon, K, N, idx } from '../../shared/dungeon';

/** cells that can be seen from a point: fan of grid rays, dilated by one so corners never pop */
export function visibleCells(d: Dungeon, x: number, z: number, out = new Uint8Array(N * N)): Uint8Array {
  out.fill(0); const R = 640, cx0 = Math.floor(x / CELL), cz0 = Math.floor(z / CELL);
  for (let i = 0; i < R; i++) {
    const a = (i / R) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(CELL / dx), iz = Math.abs(CELL / dz);
    let cx = cx0, cz = cz0, tx = (dx > 0 ? (cx + 1) * CELL - x : x - cx * CELL) / Math.abs(dx), tz = (dz > 0 ? (cz + 1) * CELL - z : z - cz * CELL) / Math.abs(dz);
    for (let g = 0; g < 48; g++) { if (cx < 1 || cz < 1 || cx >= N - 1 || cz >= N - 1) break; const k = idx(cx, cz); if (d.kind[k] === K.SOLID) break; out[k] = 2; if (tx < tz) { tx += ix; cx += sx; } else { tz += iz; cz += sz; } }
  }
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) if (out[idx(i, j)] === 2) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = idx(i + a, j + b); if (!out[q]) out[q] = 1; }
  void C; return out;
}
