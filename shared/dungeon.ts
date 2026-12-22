import { Rng, hash2, hyp, noise2 } from './math';

export const CELL = 2;
export const N = 64;
export const WORLD = CELL * N;
export const CENTER = WORLD / 2;
export const PIT_Y = -14;

export const K = { SOLID: 0, FLOOR: 1, PIT: 2, WATER: 3, LAVA: 4, RAMP: 5 } as const;
/** ceiling shapes, only the renderer cares about the details */
export const C = { COVE: 0, VAULT: 1, CAVE: 2, SKY: 3, FLAT: 4 } as const;

export type RoomType = 'crypt' | 'chapel' | 'ossuary' | 'prison' | 'library' | 'cistern' | 'forge' | 'chasm' | 'vault' | 'shrine' | 'cave' | 'arena' | 'gallery' | 'ziggurat' | 'well';
export const ROOM_NAME: Record<RoomType, string> = { crypt: 'Усыпальница', chapel: 'Часовня', ossuary: 'Костница', prison: 'Темница', library: 'Запретная библиотека', cistern: 'Затопленный зал', forge: 'Горн', chasm: 'Провал', vault: 'Сокровищница', shrine: 'Источник', cave: 'Грибной грот', arena: 'Колокольня', gallery: 'Хоры', ziggurat: 'Жертвенная гора', well: 'Бездонный колодец' };

export interface Room {
  id: number; type: RoomType; x0: number; z0: number; x1: number; z1: number;
  floor: number; ceil: number; rise: number; bayX: number; bayZ: number; cx: number; cz: number; ceilType: number; deg: number;
}

export type PropKind =
  | 'pillar' | 'pillarS' | 'sarcophagus' | 'coffin' | 'statue' | 'brazier' | 'torch' | 'candles' | 'urn' | 'barrel' | 'crate' | 'keg'
  | 'pew' | 'altar' | 'shelf' | 'table' | 'bars' | 'bones' | 'skulls' | 'chain' | 'cage' | 'banner' | 'arch' | 'anvil' | 'mushroom'
  | 'rubble' | 'tomb' | 'fountain' | 'bell' | 'spikes' | 'plate' | 'gargoyle' | 'roots' | 'lectern' | 'gate';

interface PropDef { shape: 0 | 1 | 2; r?: number; hx?: number; hz?: number; h: number; hp?: number; sight?: boolean }
/** shape: 0 none, 1 cylinder, 2 axis-aligned box (hx/hz swap for odd quarter turns) */
export const PROPS: Record<PropKind, PropDef> = {
  pillar: { shape: 1, r: 0.62, h: 20, sight: true },
  pillarS: { shape: 1, r: 0.4, h: 20, sight: true },
  sarcophagus: { shape: 2, hx: 0.6, hz: 1.2, h: 0.95 },
  coffin: { shape: 2, hx: 0.42, hz: 1.0, h: 0.5 },
  statue: { shape: 1, r: 0.62, h: 3.2, sight: true },
  brazier: { shape: 1, r: 0.42, h: 1.0 },
  torch: { shape: 0, h: 0 },
  candles: { shape: 0, h: 0 },
  urn: { shape: 1, r: 0.3, h: 0.8, hp: 1 },
  barrel: { shape: 1, r: 0.42, h: 1.05, hp: 18 },
  crate: { shape: 2, hx: 0.45, hz: 0.45, h: 0.9, hp: 18 },
  keg: { shape: 1, r: 0.4, h: 0.95, hp: 1 },
  pew: { shape: 2, hx: 1.35, hz: 0.34, h: 0.95 },
  altar: { shape: 2, hx: 1.25, hz: 0.6, h: 1.05 },
  shelf: { shape: 2, hx: 1.0, hz: 0.3, h: 2.7, sight: true },
  table: { shape: 2, hx: 1.1, hz: 0.55, h: 0.85 },
  bars: { shape: 2, hx: 1.0, hz: 0.09, h: 3.4 },
  bones: { shape: 0, h: 0 },
  skulls: { shape: 0, h: 0 },
  chain: { shape: 0, h: 0 },
  cage: { shape: 0, h: 0 },
  banner: { shape: 0, h: 0 },
  arch: { shape: 0, h: 0 },
  anvil: { shape: 2, hx: 0.5, hz: 0.35, h: 0.9 },
  mushroom: { shape: 0, h: 0 },
  rubble: { shape: 0, h: 0 },
  tomb: { shape: 2, hx: 0.42, hz: 0.16, h: 1.1 },
  fountain: { shape: 1, r: 1.0, h: 1.0 },
  bell: { shape: 0, h: 0 },
  spikes: { shape: 0, h: 0 },
  plate: { shape: 0, h: 0 },
  gargoyle: { shape: 0, h: 0 },
  roots: { shape: 0, h: 0 },
  lectern: { shape: 1, r: 0.35, h: 1.2 },
  gate: { shape: 2, hx: 2.0, hz: 0.12, h: 4 },
};

export interface Prop { id: number; kind: PropKind; x: number; y: number; z: number; rot: number; scale: number; v: number }
export type LightKind = 'torch' | 'brazier' | 'candle' | 'moon' | 'lava' | 'mushroom' | 'shrine' | 'ritual' | 'gold';
export interface Light { x: number; y: number; z: number; r: number; g: number; b: number; power: number; radius: number; kind: LightKind; flame: number }
export interface Beam { x: number; y: number; z: number; dx: number; dy: number; dz: number; len: number; w: number }
export type MonsterKind = 'skeleton' | 'archer' | 'ghoul' | 'cultist' | 'knight' | 'mimic' | 'wraith' | 'ringer' | 'shield' | 'bloat' | 'banshee' | 'shepherd' | 'gargoyle' | 'butcher' | 'abbess' | 'king' | 'censer';
export const BOSSES = ['ringer', 'abbess', 'king'] as const;
export type BossKind = (typeof BOSSES)[number];
/** creatures that can carry the mark of an elite */
export const TRAITED = new Set<MonsterKind>(['skeleton', 'archer', 'ghoul', 'cultist', 'knight', 'shield', 'bloat', 'banshee', 'shepherd', 'gargoyle']);
export interface MonsterSpawn { kind: MonsterKind; x: number; z: number; yaw: number; room: number; trait?: number; perch?: boolean }
export type ChestKind = 'wood' | 'iron' | 'gold';
export interface Chest { id: number; kind: ChestKind; x: number; y: number; z: number; yaw: number; mimic: boolean }
export interface Trap { id: number; x: number; y: number; z: number }

export interface Dungeon {
  seed: number; boss: BossKind;
  kind: Uint8Array; floor: Float32Array; ramp: Uint8Array; rise: Float32Array; ceil: Float32Array; room: Int16Array;
  rooms: Room[]; props: Prop[]; lights: Light[]; beams: Beam[]; spawns: MonsterSpawn[]; chests: Chest[]; traps: Trap[];
  playerSpawns: { x: number; z: number; yaw: number; room: number }[];
  portals: { x: number; y: number; z: number; room: number }[];
  shrines: { id: number; x: number; y: number; z: number }[];
}

export const idx = (x: number, z: number) => z * N + x;

const LIGHTS: Record<LightKind, { c: [number, number, number]; p: number; r: number; flame: number }> = {
  torch: { c: [1.0, 0.47, 0.16], p: 9, r: 13, flame: 1 },
  brazier: { c: [1.0, 0.42, 0.12], p: 15, r: 17, flame: 1.8 },
  candle: { c: [1.0, 0.58, 0.26], p: 2.6, r: 7, flame: 0.35 },
  moon: { c: [0.38, 0.55, 1.0], p: 17, r: 18, flame: 0 },
  lava: { c: [1.0, 0.26, 0.05], p: 8, r: 11, flame: 0 },
  mushroom: { c: [0.16, 0.95, 0.75], p: 3.4, r: 8, flame: 0 },
  shrine: { c: [0.35, 0.85, 1.0], p: 7, r: 11, flame: 0 },
  ritual: { c: [1.0, 0.1, 0.12], p: 7, r: 12, flame: 0 },
  gold: { c: [1.0, 0.7, 0.28], p: 6, r: 9, flame: 0 },
};

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

export function generateDungeon(seed: number): Dungeon {
  for (let attempt = 0; attempt < 60; attempt++) {
    const d = tryGenerate((seed + attempt * 7919) >>> 0, seed);
    if (d) return d;
  }
  throw new Error('dungeon generation failed for seed ' + seed);
}

function tryGenerate(realSeed: number, seed: number): Dungeon | null {
  const rng = new Rng(realSeed);
  const d: Dungeon = {
    seed, boss: rng.pick(BOSSES), kind: new Uint8Array(N * N), floor: new Float32Array(N * N), ramp: new Uint8Array(N * N), rise: new Float32Array(N * N),
    ceil: new Float32Array(N * N), room: new Int16Array(N * N).fill(-1),
    rooms: [], props: [], lights: [], beams: [], spawns: [], chests: [], traps: [], playerSpawns: [], portals: [], shrines: [],
  };
  const G = 5, M = 12, OFF = 2;
  const grid: (Room | null)[][] = [];

  // ---- rooms on a 5x5 macro grid, the bell tower in the middle
  const inner: RoomType[] = rng.shuffle([...rng.shuffle<RoomType>(['chapel', 'forge', 'chasm', 'library', 'cistern', 'crypt', 'ossuary', 'gallery', 'gallery', 'ziggurat', 'well']).slice(0, 7), 'vault']);
  const outer: RoomType[] = rng.shuffle([...rng.shuffle<RoomType>(['crypt', 'ossuary', 'library', 'cistern', 'chapel', 'crypt', 'forge', 'chasm', 'gallery', 'ziggurat', 'well', 'ossuary']).slice(0, 10), 'prison', 'prison', 'cave', 'cave', 'shrine', 'shrine']);
  for (let j = 0; j < G; j++) {
    grid.push([]);
    for (let i = 0; i < G; i++) {
      const mid = i === 2 && j === 2;
      const ring = Math.max(Math.abs(i - 2), Math.abs(j - 2));
      const type: RoomType = mid ? 'arena' : ring === 1 ? inner.pop()! : outer.pop()!;
      const mx = OFF + i * M, mz = OFF + j * M;
      let w: number, h: number, x0: number, z0: number;
      if (mid) { w = h = 18; x0 = mx - 3; z0 = mz - 3; } else {
        const small = type === 'shrine' || type === 'vault';
        const lim = ring === 1 ? 8 : 9;
        w = small ? 6 : rng.int(7, lim); h = small ? 6 : rng.int(7, lim);
        if (type === 'chapel') { if (rng.chance(0.5)) { w = 7; h = 9; } else { w = 9; h = 7; } }
        if (type === 'chasm' || type === 'ziggurat' || type === 'well') { w = 9; h = 9; }
        if (type === 'gallery') { w = Math.max(8, w); h = Math.max(8, h); }
        // rooms in line with the arena step outward to keep a wall between them
        const cx = mx + M / 2 + (j === 2 && i === 1 ? -2 : j === 2 && i === 3 ? 2 : rng.int(-1, 1));
        const cz = mz + M / 2 + (i === 2 && j === 1 ? -2 : i === 2 && j === 3 ? 2 : rng.int(-1, 1));
        if (j === 2 && ring === 1) w = Math.min(w, 7);
        if (i === 2 && ring === 1) h = Math.min(h, 7);
        x0 = Math.max(1, Math.min(N - 1 - w, cx - (w >> 1))); z0 = Math.max(1, Math.min(N - 1 - h, cz - (h >> 1)));
      }
      const floor = mid ? 0 : ring === 1 ? rng.pick([0, 0.5, 1, 1, -1, -0.5, 2]) : rng.pick([0, 1, 1.5, 2, 2, 3, 3, -1, -1.5]);
      const r: Room = {
        id: d.rooms.length, type, x0, z0, x1: x0 + w, z1: z0 + h, floor, ceil: 4, rise: 1.6, bayX: 1, bayZ: 1,
        cx: (x0 + w / 2) * CELL, cz: (z0 + h / 2) * CELL, ceilType: C.VAULT, deg: 0,
      };
      if (type === 'chapel' || type === 'chasm') { r.ceil = 5.6; r.rise = 3.2; }
      if (type === 'library' || type === 'crypt' || type === 'forge') { r.ceil = 4; r.rise = 2.2; }
      if (type === 'prison') { r.ceil = 3.6; r.rise = 0.9; r.ceilType = C.COVE; }
      if (type === 'cave') { r.ceil = 3.4; r.rise = 2.4; r.ceilType = C.CAVE; }
      if (type === 'ossuary') { r.ceil = 3.4; r.rise = 1.7; }
      if (type === 'gallery') { r.ceil = 6.6; r.rise = 2.8; }
      if (type === 'ziggurat') { r.ceil = 6.4; r.rise = 3.4; }
      if (type === 'well') { r.ceil = 5; r.rise = 2.6; }
      if (type === 'arena') { r.ceil = 9; r.rise = 5; r.ceilType = C.SKY; }
      r.bayX = Math.max(1, Math.round(w / 4)); r.bayZ = Math.max(1, Math.round(h / 4));
      d.rooms.push(r); grid[j].push(r);
    }
  }
  // neighbours may differ only as much as the stairs between them can climb; the tower stays at zero
  for (let pass = 0; pass < 12; pass++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) for (const hor of [true, false]) {
    const a = grid[j][i]!, b = hor ? grid[j][i + 1] : grid[j + 1]?.[i]; if (!b) continue;
    const gap = hor ? b.x0 - a.x1 : b.z0 - a.z1, most = Math.max(1, gap >= 3 ? gap - 1 : gap), dh = b.floor - a.floor;
    if (Math.abs(dh) <= most) continue; const q = b.type === 'arena' || (a.type !== 'arena' && Math.abs(a.floor) > Math.abs(b.floor)) ? a : b, o = q === a ? b : a; q.floor = o.floor + Math.sign(q.floor - o.floor) * most;
  }
  for (const r of d.rooms) if (r.type === 'well') r.floor = Math.max(r.floor, -1);
  const carveRoom = (r: Room) => {
    for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) {
      const k = idx(x, z);
      if (r.type === 'arena') {
        const dist = hyp(x + 0.5 - N / 2, z + 0.5 - N / 2);
        if (dist > 8.75) continue;
      }
      if (r.type === 'cave') {
        const ex = (x + 0.5 - (r.x0 + r.x1) / 2) / ((r.x1 - r.x0) / 2), ez = (z + 0.5 - (r.z0 + r.z1) / 2) / ((r.z1 - r.z0) / 2);
        if (hyp(ex, ez) > 1.02 + (hash2(x, z, realSeed) - 0.5) * 0.35) continue;
      }
      d.kind[k] = K.FLOOR; d.floor[k] = r.floor; d.ceil[k] = r.floor + r.ceil; d.room[k] = r.id;
    }
  };
  d.rooms.forEach(carveRoom);

  // ---- corridors
  type Edge = { a: Room; b: Room; hor: boolean };
  const edges: Edge[] = [];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    if (i + 1 < G) edges.push({ a: grid[j][i]!, b: grid[j][i + 1]!, hor: true });
    if (j + 1 < G) edges.push({ a: grid[j][i]!, b: grid[j + 1][i]!, hor: false });
  }
  rng.shuffle(edges);
  const parent = d.rooms.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const chosen: Edge[] = [];
  const rest: Edge[] = [];
  for (const e of edges) {
    const a = find(e.a.id), b = find(e.b.id);
    if (a !== b) { parent[a] = b; chosen.push(e); } else rest.push(e);
  }
  for (const e of rest) if (rng.chance(0.52) || e.a.type === 'arena' || e.b.type === 'arena') chosen.push(e);

  const corridorCells: number[] = [];
  const doors: { x: number; z: number; hor: boolean; room: number; y: number }[] = [];
  const carve = (x: number, z: number, y: number, ramp = 0, rise = 0) => {
    const k = idx(x, z);
    if (d.kind[k] !== K.SOLID) return;
    d.kind[k] = ramp ? K.RAMP : K.FLOOR; d.floor[k] = y; d.ramp[k] = ramp; d.rise[k] = rise; d.ceil[k] = y + Math.max(0, rise) + 2.5;
    corridorCells.push(k);
  };
  for (const { a, b, hor } of chosen) {
    a.deg++; b.deg++;
    const lo = hor ? Math.max(a.z0, b.z0) : Math.max(a.x0, b.x0);
    const hi = hor ? Math.min(a.z1, b.z1) : Math.min(a.x1, b.x1);
    if (hi - lo < 2) return null;
    const arena = a.type === 'arena' || b.type === 'arena';
    let s0 = arena ? N / 2 - 1 : rng.int(lo, hi - 2), s1 = s0;
    const from = hor ? a.x1 : a.z1, to = hor ? b.x0 : b.z0;
    const gap = to - from;
    if (!arena && gap >= 5 && rng.chance(0.6)) {
      const la = hor ? a.z0 : a.x0, ha = hor ? a.z1 : a.x1, lb = hor ? b.z0 : b.x0, hb = hor ? b.z1 : b.x1;
      s0 = rng.int(la, ha - 2); s1 = rng.int(lb, hb - 2);
    }
    const dh = b.floor - a.floor;
    const need = Math.ceil(Math.abs(dh) - 1e-6);
    if (gap < need) return null;
    const put = (t: number, s: number, y: number, dir = 0, rise = 0) => { if (hor) carve(t, s, y, dir, rise); else carve(s, t, y, dir, rise); };
    const bend = s0 === s1 ? -1 : from + 1;
    if (s0 !== s1 && gap - 3 - need < 0) { s1 = s0; if (s0 < (hor ? b.z0 : b.x0) || s0 + 2 > (hor ? b.z1 : b.x1)) return null; }
    const zig = s0 !== s1;
    let y = a.floor;
    for (let t = from; t < to; t++) {
      const left = to - t;
      const s = zig && t > bend ? s1 : s0;
      if (left <= need) {
        const step = dh / need;
        const up = step > 0;
        // ramp value: 1 +x, 2 -x, 3 +z, 4 -z — the direction in which the floor rises
        const dir = hor ? (up ? 1 : 2) : up ? 3 : 4;
        const base = up ? y : y + step;
        put(t, s, base, dir, Math.abs(step)); put(t, s + 1, base, dir, Math.abs(step));
        y += step;
      } else {
        put(t, s, y); put(t, s + 1, y);
        if (zig && (t === bend || t === bend + 1)) for (let q = Math.min(s0, s1); q <= Math.max(s0, s1) + 1; q++) put(t, q, y);
      }
    }
    if (hor) { doors.push({ x: from, z: s0 + 1, hor, room: a.id, y: a.floor }, { x: to, z: s1 + 1, hor, room: b.id, y: b.floor }); }
    else { doors.push({ x: s0 + 1, z: from, hor, room: a.id, y: a.floor }, { x: s1 + 1, z: to, hor, room: b.id, y: b.floor }); }
  }

  // ---- helpers for decoration
  const addProp = (kind: PropKind, x: number, z: number, rot = 0, y?: number, scale = 1, v = rng.next()): Prop => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const p: Prop = { id: d.props.length, kind, x, y: y ?? d.floor[idx(cx, cz)], z, rot, scale, v };
    d.props.push(p);
    return p;
  };
  const addLight = (kind: LightKind, x: number, y: number, z: number, mul = 1) => {
    const l = LIGHTS[kind];
    d.lights.push({ x, y, z, r: l.c[0], g: l.c[1], b: l.c[2], power: l.p * mul, radius: l.r * Math.sqrt(mul), kind, flame: l.flame });
  };
  const open = (x: number, z: number) => x > 0 && z > 0 && x < N && z < N && d.kind[idx(x, z)] !== K.SOLID;
  const isFloor = (x: number, z: number) => x > 0 && z > 0 && x < N && z < N && d.kind[idx(x, z)] === K.FLOOR;
  const nearDoor = (x: number, z: number, m: number) => doors.some((q) => hyp(q.x * CELL - x, q.z * CELL - z) < m);
  const used: { x: number; z: number; r: number }[] = [];
  const free = (x: number, z: number, r: number) => !used.some((u) => hyp(u.x - x, u.z - z) < u.r + r);
  const claim = (x: number, z: number, r: number) => used.push({ x, z, r });
  type Wall = { x: number; z: number; nx: number; nz: number; cx: number; cz: number; y: number };
  const walls = (r: Room): Wall[] => {
    const out: Wall[] = [];
    for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) {
      const k = idx(x, z);
      if (d.room[k] !== r.id || d.kind[k] === K.SOLID) continue;
      for (const [dx, dz] of DIRS) if (!open(x + dx, z + dz)) {
        out.push({ x: (x + 0.5 + dx * 0.5) * CELL, z: (z + 0.5 + dz * 0.5) * CELL, nx: -dx, nz: -dz, cx: x, cz: z, y: d.floor[k] });
      }
    }
    return rng.shuffle(out);
  };
  const wallRot = (w: Wall) => Math.atan2(w.nx, w.nz);
  const torchOn = (w: Wall, mul = 1) => {
    addProp('torch', w.x, w.z, wallRot(w), w.y + 1.95);
    addLight('torch', w.x + w.nx * 0.42, w.y + 2.45, w.z + w.nz * 0.42, mul);
  };
  const scatter = (r: Room, kinds: PropKind[], count: number, rad: number, corner = 0.6) => {
    for (let i = 0; i < count * 6 && count > 0; i++) {
      const wl = rng.chance(corner);
      let x: number, z: number;
      const cx = rng.int(r.x0, r.x1 - 1), cz = rng.int(r.z0, r.z1 - 1);
      if (!isFloor(cx, cz) || d.room[idx(cx, cz)] !== r.id) continue;
      x = (cx + rng.range(0.25, 0.75)) * CELL; z = (cz + rng.range(0.25, 0.75)) * CELL;
      if (wl) {
        const side = DIRS.filter(([dx, dz]) => !open(cx + dx, cz + dz));
        if (!side.length) continue;
        const [dx, dz] = rng.pick(side);
        x = (cx + 0.5) * CELL + dx * (CELL / 2 - rad - 0.05) + (dx ? 0 : rng.range(-0.6, 0.6));
        z = (cz + 0.5) * CELL + dz * (CELL / 2 - rad - 0.05) + (dz ? 0 : rng.range(-0.6, 0.6));
      }
      if (nearDoor(x, z, 3.2) || !free(x, z, rad)) continue;
      claim(x, z, rad);
      addProp(rng.pick(kinds), x, z, rng.next() * 6.28, undefined, rng.range(0.92, 1.08));
      count--;
    }
  };
  const chest = (kind: ChestKind, x: number, z: number, yaw: number, mimicP = 0.14) => {
    claim(x, z, 1.0);
    d.chests.push({ id: d.chests.length, kind, x, y: d.floor[idx(Math.floor(x / CELL), Math.floor(z / CELL))], z, yaw, mimic: kind !== 'gold' && rng.chance(mimicP) });
  };
  const chestByWall = (r: Room, kind: ChestKind, mimicP?: number) => {
    for (const w of walls(r)) {
      const x = w.x + w.nx * 0.75, z = w.z + w.nz * 0.75;
      if (d.kind[idx(w.cx, w.cz)] !== K.FLOOR || nearDoor(x, z, 4) || !free(x, z, 1.1)) continue;
      chest(kind, x, z, Math.atan2(-w.nx, -w.nz), mimicP);
      return;
    }
  };
  const pillars = (r: Room, kind: PropKind = 'pillar') => {
    const bw = ((r.x1 - r.x0) * CELL) / r.bayX, bh = ((r.z1 - r.z0) * CELL) / r.bayZ;
    for (let i = 1; i < r.bayX; i++) for (let j = 1; j < r.bayZ; j++) {
      const x = r.x0 * CELL + i * bw, z = r.z0 * CELL + j * bh;
      if (!isFloor(Math.floor(x / CELL), Math.floor(z / CELL))) continue;
      claim(x, z, 0.9);
      addProp(kind, x, z, 0, r.floor);
    }
  };
  const roomTorches = (r: Room, count: number, mul = 1, sep = 6) => {
    const placed: Wall[] = [];
    for (const w of walls(r)) {
      if (placed.length >= count) break;
      if (nearDoor(w.x, w.z, 2.4) || placed.some((p) => hyp(p.x - w.x, p.z - w.z) < sep)) continue;
      placed.push(w); torchOn(w, mul);
    }
    return placed;
  };
  const banners = (r: Room, count: number, y = 0) => {
    for (const w of walls(r)) {
      if (count <= 0) break;
      if (nearDoor(w.x, w.z, 2.6) || d.props.some((p) => (p.kind === 'torch' || p.kind === 'banner') && hyp(p.x - w.x, p.z - w.z) < 1.9)) continue;
      addProp('banner', w.x + w.nx * 0.12, w.z + w.nz * 0.12, wallRot(w), w.y + 3.5 + y); count--;
    }
  };
  /** the closer to the tower, the more of them carry a mark */
  const spawn = (r: Room, kind: MonsterKind, n = 1, elite = false) => {
    const near = Math.max(Math.abs(r.cx - CENTER), Math.abs(r.cz - CENTER)) < 30;
    for (let i = 0; i < 80 && n > 0; i++) {
      const cx = rng.int(r.x0, r.x1 - 1), cz = rng.int(r.z0, r.z1 - 1);
      if (!isFloor(cx, cz) || d.room[idx(cx, cz)] !== r.id) continue;
      const x = (cx + rng.range(0.3, 0.7)) * CELL, z = (cz + rng.range(0.3, 0.7)) * CELL;
      if (!free(x, z, 0.7)) continue;
      claim(x, z, 0.6);
      d.spawns.push({ kind, x, z, yaw: rng.next() * 6.28, room: r.id, trait: TRAITED.has(kind) && (elite || rng.chance(near ? 0.11 : 0.055)) ? rng.int(1, 6) : 0 }); n--;
    }
  };
  const setCell = (x: number, z: number, kind: number, floor: number) => { const k = idx(x, z); d.kind[k] = kind; d.floor[k] = floor; };
  const keepClear = (x: number, z: number, m = 2) => doors.some((q) => Math.abs(q.x - (x + 0.5)) < m && Math.abs(q.z - (z + 0.5)) < m);

  // ---- relief: balconies, stepped floors, stairs
  const flatAt = (x: number, z: number, r: Room) => x >= r.x0 && z >= r.z0 && x < r.x1 && z < r.z1 && d.kind[idx(x, z)] === K.FLOOR && d.room[idx(x, z)] === r.id && d.floor[idx(x, z)] === r.floor;
  const stair = (x: number, z: number, dir: number, y: number, rise: number) => { const k = idx(x, z); d.kind[k] = K.RAMP; d.floor[k] = y; d.ramp[k] = dir; d.rise[k] = rise; };
  const high = new Map<number, [number, number][]>(), taller = (r: Room, up: number) => { r.ceil += up; for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) if (d.room[idx(x, z)] === r.id) d.ceil[idx(x, z)] += up; };
  /** a balcony along one wall; its stair climbs beside the same wall */
  const balcony = (r: Room, up: number, not = -1): boolean => {
    const n = Math.ceil(up / 0.9), rise = up / n;
    for (const side of rng.shuffle([0, 1, 2, 3])) {
      if (side === not) continue; const vert = side < 2, len = vert ? r.z1 - r.z0 : r.x1 - r.x0;
      const at = (i: number, q: number): [number, number] => (vert ? [side === 0 ? r.x0 + q : r.x1 - 1 - q, r.z0 + i] : [r.x0 + i, side === 2 ? r.z0 + q : r.z1 - 1 - q]);
      const fit = (i: number) => i >= 0 && i < len && [0, 1].every((q) => flatAt(...at(i, q), r) && !keepClear(...at(i, q), 2)), land = (i: number) => i >= 0 && i < len && [0, 1].every((q) => flatAt(...at(i, q), r));
      let best: { a: number; b: number; up: boolean } | null = null;
      for (let a = 0; a < len; a++) { let b = a; while (fit(b)) b++; const size = b - a; if (size < n + 2 || (best && size <= best.b - best.a)) continue; const ups = [true, false].filter((q) => land(q ? a - 1 : b)); if (ups.length) best = { a, b, up: rng.pick(ups) }; }
      if (!best) continue; const { a, b, up: fwd } = best, cells: [number, number][] = [];
      for (let i = a; i < b; i++) for (const q of [0, 1]) { const [x, z] = at(i, q), s = fwd ? i - a : b - 1 - i; if (s < n) stair(x, z, vert ? (fwd ? 3 : 4) : fwd ? 1 : 2, r.floor + s * rise, rise); else { d.floor[idx(x, z)] = r.floor + up; cells.push([x, z]); } }
      high.set(r.id, [...(high.get(r.id) ?? []), ...cells]); return true;
    }
    return false;
  };
  const rim = (r: Room, x: number, z: number) => Math.min(x - r.x0, r.x1 - 1 - x, z - r.z0, r.z1 - 1 - z);
  const terrace = (r: Room, f: (e: number) => number) => { for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) if (flatAt(x, z, r)) d.floor[idx(x, z)] = r.floor + f(rim(r, x, z)); };
  /** a two-cell stair in the middle of one side, crossing ring `e`; `out` when it climbs towards the wall */
  const step = (r: Room, side: number, e: number, y: number, rise: number, out: boolean) => { const mx = (r.x0 + r.x1) >> 1, mz = (r.z0 + r.z1) >> 1; for (const o of [0, -1]) { const x = side === 0 ? r.x0 + e : side === 1 ? r.x1 - 1 - e : mx + o, z = side === 2 ? r.z0 + e : side === 3 ? r.z1 - 1 - e : mz + o; if (rim(r, x, z) !== e) continue; const inward = side === 0 ? 1 : side === 1 ? 2 : side === 2 ? 3 : 4; stair(x, z, out ? [0, 2, 1, 4, 3][inward] : inward, r.floor + y, rise); } };
  for (const r of d.rooms) {
    const rot = rng.int(0, 3), turn = [0, 2, 1, 3], sd = (i: number) => turn[(rot + i) % 4], big = Math.min(r.x1 - r.x0, r.z1 - r.z0);
    if ((r.type === 'crypt' && rng.chance(0.6)) || (r.type === 'library' && rng.chance(0.8)) || (r.type === 'forge' && rng.chance(0.65))) { if (balcony(r, 2.4)) taller(r, 1.8); }
    else if (r.type === 'chapel' && rng.chance(0.7)) balcony(r, 2.4, r.x1 - r.x0 > r.z1 - r.z0 ? 1 : 3);
    else if (r.type === 'gallery') { balcony(r, 2.6); balcony(r, 2.6); if (!high.has(r.id)) balcony(r, 1.8); }
    else if (r.type === 'ossuary' && big >= 7 && rng.chance(0.7)) terrace(r, (e) => (e < 2 ? 0 : e === 2 ? -0.4 : e === 3 ? -0.8 : -1.2));
    else if (r.type === 'vault' || r.type === 'shrine') terrace(r, (e) => (e >= 2 ? 0.4 : 0));
    else if (r.type === 'ziggurat') { terrace(r, (e) => (e < 2 ? 0 : (e - 1) * 1.1)); step(r, sd(0), 1, 0, 1.1, false); step(r, sd(2), 2, 1.1, 1.1, false); if (big >= 9) step(r, sd(1), 3, 2.2, 1.1, false); high.set(r.id, [[(r.x0 + r.x1) >> 1, (r.z0 + r.z1) >> 1]]); }
    else if (r.type === 'well') { terrace(r, (e) => (e < 2 ? 0 : e === 2 ? -1.1 : -2.2)); step(r, sd(0), 2, -1.1, 1.1, true); step(r, sd(2), 3, -2.2, 1.1, true); }
    else if (r.type === 'cave') {
      const h = new Map<number, number>(), of = (x: number, z: number) => h.get(idx(x, z)); for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) if (flatAt(x, z, r)) h.set(idx(x, z), keepClear(x, z, 2.6) ? 0 : Math.round(Math.max(0, noise2(x * 0.42, z * 0.42, realSeed) * 1.5 - 0.35) * 6) * 0.4);
      for (let q = 0; q < 8; q++) for (const [k, v] of h) { const x = k % N, z = (k / N) | 0; for (const [dx, dz] of DIRS) { const o = of(x + dx, z + dz); if (o !== undefined && v > o + 0.4) h.set(k, Math.min(h.get(k)!, o + 0.4)); } } for (const [k, v] of h) d.floor[k] = r.floor + v;
    } else if (r.type === 'arena') {
      // four balconies over the moat, a stair at each end of every one
      for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) {
        const k = idx(x, z); if (d.room[k] !== r.id) continue; const dx = x + 0.5 - N / 2, dz = z + 0.5 - N / 2, ax = Math.abs(dx), az = Math.abs(dz); if (hyp(dx, dz) <= 6.75) continue;
        if (ax > 4 && az > 4) { d.floor[k] = 2.2; high.set(r.id, [...(high.get(r.id) ?? []), [x, z]]); } else if (az > 6 && ax > 2 && ax < 4) stair(x, z, dx > 0 ? 1 : 2, (ax - 2.5) * 1.1, 1.1); else if (ax > 6 && az > 2 && az < 4) stair(x, z, dz > 0 ? 3 : 4, (az - 2.5) * 1.1, 1.1);
      }
    }
  }
  const yAt = (x: number, z: number) => d.floor[idx(Math.floor(x / CELL), Math.floor(z / CELL))];
  /** somebody or something waits on the high ground */
  const perched = (r: Room, kind: MonsterKind, n = 1) => { for (const [x, z] of rng.shuffle([...(high.get(r.id) ?? [])])) { if (n <= 0) return; const px = (x + 0.5) * CELL, pz = (z + 0.5) * CELL; if (!free(px, pz, 0.7)) continue; claim(px, pz, 0.7); d.spawns.push({ kind, x: px, z: pz, yaw: Math.atan2(-(r.cx - px), -(r.cz - pz)), room: r.id, perch: true }); n--; } };
  const highChest = (r: Room, kind: ChestKind) => { for (const [x, z] of rng.shuffle([...(high.get(r.id) ?? [])])) { const wall = DIRS.find(([dx, dz]) => !open(x + dx, z + dz)); if (!wall) continue; const px = (x + 0.5 + wall[0] * 0.12) * CELL, pz = (z + 0.5 + wall[1] * 0.12) * CELL; if (!free(px, pz, 1)) continue; chest(kind, px, pz, Math.atan2(wall[0], wall[1]), 0.08); return; } };

  // ---- doorway arches
  for (const q of doors) {
    if (d.rooms[q.room].type === 'arena') continue;
    addProp('arch', q.x * CELL, q.z * CELL, q.hor ? Math.PI / 2 : 0, q.y);
    claim(q.x * CELL, q.z * CELL, 1.6);
  }

  // ---- themed rooms
  for (const r of d.rooms) {
    const cx = r.cx, cz = r.cz, w = r.x1 - r.x0, h = r.z1 - r.z0;
    const ring = Math.max(Math.abs(cx - CENTER), Math.abs(cz - CENTER)) < 30 ? 1 : 0;
    switch (r.type) {
      case 'arena': {
        for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) {
          const k = idx(x, z);
          if (d.room[k] !== r.id) continue;
          const dx = x + 0.5 - N / 2, dz = z + 0.5 - N / 2, dist = hyp(dx, dz);
          const bridge = Math.abs(dx) < 1.01 || Math.abs(dz) < 1.01;
          if (dist > 5.3 && dist < 6.75 && !bridge) { if (d.boss === 'ringer') { d.kind[k] = K.PIT; d.floor[k] = PIT_Y; } else if (d.boss === 'abbess') { d.kind[k] = K.LAVA; d.floor[k] = -0.5; if ((x + z) % 3 === 0) addLight('lava', (x + 0.5) * CELL, 0.4, (z + 0.5) * CELL, 0.8); } else { d.kind[k] = K.WATER; d.floor[k] = -0.45; } }
        }
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) / 8) * Math.PI * 2;
          const f = i % 2 ? 1 : -1, q = i >> 1, ux = [1, 0, -1, 0][q], uz = [0, 1, 0, -1][q], px = CENTER + ux * 16.9 - uz * f * 3.05, pz = CENTER + uz * 16.9 + ux * f * 3.05;
          if (open(Math.floor(px / CELL), Math.floor(pz / CELL))) { addProp('pillar', px, pz, 0, 0); claim(px, pz, 1); }
          const bx = CENTER + Math.cos(a) * 9.3, bz = CENTER + Math.sin(a) * 9.3;
          if (i % 2 === 0) { addProp('brazier', bx, bz, 0, 0); addLight('brazier', bx, 1.55, bz); claim(bx, bz, 1); }
          else { addProp('statue', bx, bz, Math.atan2(CENTER - bx, CENTER - bz), 0); claim(bx, bz, 1); }
        }
        // four slim columns on the island: something to hide behind when the bell or the fire speaks
        for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (Math.PI / 2), x = CENTER + Math.cos(a) * 6.7, z = CENTER + Math.sin(a) * 6.7; addProp('pillarS', x, z, 0, 0); claim(x, z, 0.9); }
        for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (Math.PI / 2), qx = CENTER + Math.cos(a) * 15.7, qz = CENTER + Math.sin(a) * 15.7; addProp('pillar', CENTER + Math.cos(a) * 14.1, CENTER + Math.sin(a) * 14.1, 0, 0); claim(CENTER + Math.cos(a) * 14.1, CENTER + Math.sin(a) * 14.1, 1); addProp('brazier', qx + Math.sin(a) * 2.2, qz - Math.cos(a) * 2.2); addLight('brazier', qx + Math.sin(a) * 2.2, 3.75, qz - Math.cos(a) * 2.2, 0.75); claim(qx + Math.sin(a) * 2.2, qz - Math.cos(a) * 2.2, 0.9); }
        for (const kind of ['iron', 'wood'] as const) highChest(r, kind); perched(r, 'archer', 2); perched(r, 'gargoyle', 2);
        addProp('bell', CENTER, CENTER, 0, 7.2);
        d.beams.push({ x: CENTER, y: 15, z: CENTER, dx: 0.12, dy: -1, dz: 0.08, len: 16, w: 4.2 });
        addLight('moon', CENTER + 3.4, 11.5, CENTER + 2.6, 2.1);
        d.spawns.push({ kind: d.boss, x: CENTER, z: CENTER, yaw: 0, room: r.id });
        if (d.boss === 'abbess') for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; d.spawns.push({ kind: 'censer', x: CENTER + Math.cos(a) * 8.2, z: CENTER + Math.sin(a) * 8.2, yaw: 0, room: r.id }); }
        break;
      }
      case 'crypt': {
        pillars(r);
        const along = w >= h;
        for (let i = 0; i < (along ? w : h) - 2; i += 2) for (const s of [-1, 1]) {
          if (rng.chance(0.15)) continue;
          const x = along ? (r.x0 + 1.5 + i) * CELL : cx + s * (w * 0.5 - 1.6) * CELL * 0.62;
          const z = along ? cz + s * (h * 0.5 - 1.6) * CELL * 0.62 : (r.z0 + 1.5 + i) * CELL;
          if (!free(x, z, 1.1) || nearDoor(x, z, 3.4)) continue;
          claim(x, z, 1.25); addProp(rng.chance(0.75) ? 'sarcophagus' : 'coffin', x, z, along ? 0 : Math.PI / 2);
          if (rng.chance(0.4)) { const ox = x + rng.range(-1, 1) * 1.3, oz = z + 1.5; if (free(ox, oz, 0.2) && open(Math.floor(ox / CELL), Math.floor(oz / CELL))) { addProp('candles', ox, oz, rng.next() * 6); addLight('candle', ox, yAt(ox, oz) + 0.55, oz); } }
        }
        roomTorches(r, 3, 1, 7); banners(r, 2);
        scatter(r, ['urn', 'urn', 'bones', 'skulls', 'rubble'], 8, 0.4);
        chestByWall(r, rng.chance(0.3) ? 'iron' : 'wood');
        highChest(r, rng.chance(0.5) ? 'iron' : 'wood'); if (high.has(r.id)) perched(r, 'archer', 1); else if (rng.chance(0.6)) spawn(r, 'archer', 1);
        spawn(r, 'skeleton', 2); if (rng.chance(0.3 + ring * 0.3)) spawn(r, 'shield', 1); else if (ring) spawn(r, 'skeleton', 1); if (rng.chance(0.14 + ring * 0.16)) spawn(r, 'shepherd', 1);
        break;
      }
      case 'chapel': {
        const alongX = w > h;
        const len = alongX ? w : h;
        for (let i = 2; i < len - 3; i++) for (const s of [-1, 1]) {
          const u = (i + 0.4) * CELL, v = s * 2.35;
          const x = alongX ? r.x0 * CELL + u : cx + v, z = alongX ? cz + v : r.z0 * CELL + u;
          if (rng.chance(0.18) || nearDoor(x, z, 3.2)) continue;
          claim(x, z, 1.0); addProp('pew', x, z, alongX ? Math.PI / 2 : 0);
        }
        const end = 1.15 * CELL;
        const ax = alongX ? r.x1 * CELL - end : cx, az = alongX ? cz : r.z1 * CELL - end;
        if (!nearDoor(ax, az, 3)) {
          addProp('altar', ax, az, alongX ? Math.PI / 2 : 0); claim(ax, az, 1.7);
          addProp('candles', ax + (alongX ? 0 : 0.8), az + (alongX ? 0.8 : 0), 1, r.floor + 1.05); addLight('candle', ax, r.floor + 1.75, az, 1.6);
        }
        for (const s of [-1, 1]) {
          const x = alongX ? r.x1 * CELL - 1.2 : cx + s * 4.6, z = alongX ? cz + s * 4.6 : r.z1 * CELL - 1.2;
          if (open(Math.floor(x / CELL), Math.floor(z / CELL)) && !nearDoor(x, z, 3) && free(x, z, 0.8)) { addProp('statue', x, z, alongX ? -Math.PI / 2 : Math.PI); claim(x, z, 1); }
        }
        for (let i = 0; i < 2; i++) {
          const bx = alongX ? r.x0 * CELL + (0.32 + i * 0.36) * w * CELL : cx, bz = alongX ? cz : r.z0 * CELL + (0.32 + i * 0.36) * h * CELL;
          d.beams.push({ x: bx - 2.6, y: r.floor + 8.4, z: bz - 1.2, dx: 0.33, dy: -1, dz: 0.16, len: 9.5, w: 1.25 });
          addLight('moon', bx - 0.6, r.floor + 3.4, bz - 0.3, 0.75);
        }
        roomTorches(r, 2, 0.8, 9); banners(r, 4, 0.8);
        scatter(r, ['candles', 'bones', 'rubble'], 4, 0.3);
        chestByWall(r, 'iron');
        highChest(r, 'wood'); if (high.has(r.id)) perched(r, rng.chance(0.4) ? 'gargoyle' : 'cultist', 1); spawn(r, 'cultist', 1 + ring); spawn(r, 'skeleton', 1); if (rng.chance(0.4)) spawn(r, rng.chance(0.55) ? 'banshee' : 'shepherd', 1);
        break;
      }
      case 'ossuary': {
        pillars(r, 'pillarS');
        roomTorches(r, 2, 0.9, 8);
        scatter(r, ['bones', 'skulls', 'bones', 'skulls', 'coffin', 'urn'], 14, 0.45, 0.7);
        for (let i = 0; i < 2; i++) { const x = cx + rng.range(-3, 3), z = cz + rng.range(-3, 3); if (free(x, z, 0.4) && isFloor(Math.floor(x / CELL), Math.floor(z / CELL))) { addProp('candles', x, z); claim(x, z, 0.4); addLight('candle', x, r.floor + 0.5, z); } }
        chestByWall(r, 'wood');
        spawn(r, 'ghoul', 2 + ring * 2); if (rng.chance(0.55)) spawn(r, 'bloat', 1);
        break;
      }
      case 'prison': {
        const alongX = w >= h;
        const len = alongX ? w : h;
        for (const side of [0, 1]) for (let i = 0; i < len; i++) {
          const c = alongX ? r.x0 + i : (side ? r.x1 - 1 : r.x0), e = alongX ? (side ? r.z1 - 1 : r.z0) : r.z0 + i;
          const bx = alongX ? (c + 0.5) * CELL : (side ? r.x1 - 2 : r.x0 + 2) * CELL, bz = alongX ? (side ? r.z1 - 2 : r.z0 + 2) * CELL : (e + 0.5) * CELL;
          if (keepClear(c, e, 3)) continue;
          if (i % 3 !== 1) { addProp('bars', bx, bz, alongX ? 0 : Math.PI / 2); claim(bx, bz, 1.0); }
          if (i % 3 === 0 && i > 0) {
            const qx = alongX ? c * CELL : (c + (side ? 0.5 : 0.5)) * CELL, qz = alongX ? (e + 0.5) * CELL : e * CELL;
            for (const o of [-0.5, 0.5]) addProp('bars', alongX ? qx : qx, alongX ? qz : qz, alongX ? Math.PI / 2 : 0).y += o * 0;
          }
        }
        roomTorches(r, 3, 0.8, 7);
        scatter(r, ['bones', 'chain', 'rubble', 'crate', 'barrel', 'bones'], 7, 0.45, 0.8);
        addProp('cage', cx, cz, rng.next() * 6, r.floor + 3.2);
        chestByWall(r, rng.chance(0.5) ? 'iron' : 'wood', 0.25);
        spawn(r, 'skeleton', 1); spawn(r, 'archer', 1 + ring); spawn(r, rng.chance(0.6) ? 'shield' : 'bloat', 1);
        break;
      }
      case 'library': {
        const alongX = w >= h;
        for (let row = 0; row < 2; row++) for (let i = 0; i < (alongX ? w : h) - 3; i++) {
          if (i % 4 === 3) continue;
          const u = (1.9 + i) * CELL, v = ((alongX ? h : w) * (row ? 0.68 : 0.32)) * CELL;
          const x = alongX ? r.x0 * CELL + u : r.x0 * CELL + v, z = alongX ? r.z0 * CELL + v : r.z0 * CELL + u;
          if (nearDoor(x, z, 3.4)) continue;
          claim(x, z, 1.0); addProp('shelf', x, z, (alongX ? 0 : Math.PI / 2) + (rng.chance(0.5) ? Math.PI : 0));
        }
        for (const q of walls(r).slice(0, 9)) { const x = q.x + q.nx * 0.34, z = q.z + q.nz * 0.34; if (!nearDoor(x, z, 3.2) && free(x, z, 0.95)) { claim(x, z, 0.95); addProp('shelf', x, z, wallRot(q)); } }
        if (free(cx, cz, 0.8)) { addProp('lectern', cx, cz, rng.next() * 6); claim(cx, cz, 0.7); addProp('candles', cx + 0.7, cz + 0.2); addLight('candle', cx + 0.7, r.floor + 0.6, cz + 0.2, 1.8); }
        roomTorches(r, 2, 0.9, 8);
        scatter(r, ['candles', 'table', 'urn', 'rubble'], 3, 0.6);
        for (const p of d.props) if (p.kind === 'table') p.rot = Math.round(p.rot / (Math.PI / 2)) * (Math.PI / 2);
        chestByWall(r, 'iron');
        highChest(r, 'iron'); if (high.has(r.id)) perched(r, 'cultist', 1); else spawn(r, 'cultist', 1); spawn(r, 'cultist', 1); spawn(r, rng.chance(0.4) ? 'banshee' : 'wraith', 1);
        break;
      }
      case 'cistern': {
        for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) {
          const edge = x === r.x0 || z === r.z0 || x === r.x1 - 1 || z === r.z1 - 1;
          const cross = x === Math.floor((r.x0 + r.x1) / 2) || z === Math.floor((r.z0 + r.z1) / 2);
          if (!edge && !cross) setCell(x, z, K.WATER, r.floor - 0.45);
        }
        for (let i = 1; i < r.bayX; i++) for (let j = 1; j < r.bayZ; j++) {
          const x = r.x0 * CELL + (i * w * CELL) / r.bayX, z = r.z0 * CELL + (j * h * CELL) / r.bayZ;
          claim(x, z, 0.8); addProp('pillarS', x, z, 0, r.floor - 0.45);
        }
        roomTorches(r, 2, 0.8, 8);
        for (let i = 0; i < 5; i++) { const q = walls(r)[0]; const x = q.x + q.nx * 0.35, z = q.z + q.nz * 0.35; if (free(x, z, 0.5) && !nearDoor(x, z, 2)) { addProp('mushroom', x, z, rng.next() * 6); claim(x, z, 0.6); addLight('mushroom', x + q.nx * 0.3, q.y + 0.5, z + q.nz * 0.3, 0.8); } }
        scatter(r, ['barrel', 'urn', 'chain', 'bones'], 5, 0.42, 1);
        chestByWall(r, 'wood');
        spawn(r, 'ghoul', 2 + ring); if (rng.chance(0.5)) spawn(r, 'bloat', 1); if (ring) spawn(r, 'wraith', 1);
        break;
      }
      case 'forge': {
        const alongX = w >= h;
        for (let i = 1; i < (alongX ? w : h) - 1; i++) {
          const mid = Math.floor((alongX ? w : h) / 2);
          if (Math.abs(i - mid) < 1) continue;
          const x = alongX ? r.x0 + i : Math.floor((r.x0 + r.x1) / 2), z = alongX ? Math.floor((r.z0 + r.z1) / 2) : r.z0 + i;
          if (keepClear(x, z, 2) || !flatAt(x, z, r)) continue;
          setCell(x, z, K.LAVA, r.floor - 0.35);
          if (i % 2 === 1) addLight('lava', (x + 0.5) * CELL, r.floor + 0.5, (z + 0.5) * CELL);
        }
        scatter(r, ['anvil', 'barrel', 'crate', 'table'], 5, 0.7, 0.4);
        for (const p of d.props) if (p.kind === 'anvil' || p.kind === 'crate' || p.kind === 'table') p.rot = Math.round(p.rot / (Math.PI / 2)) * (Math.PI / 2);
        scatter(r, ['keg', 'keg', 'chain'], 3, 0.45);
        roomTorches(r, 2, 1, 8); banners(r, 2);
        chestByWall(r, 'iron');
        highChest(r, 'iron'); if (high.has(r.id)) perched(r, 'archer', 1); spawn(r, rng.chance(0.7) ? 'knight' : 'gargoyle', 1); spawn(r, rng.chance(0.5) ? 'shield' : 'skeleton', 1 + ring);
        break;
      }
      case 'chasm': {
        for (let z = r.z0 + 1; z < r.z1 - 1; z++) for (let x = r.x0 + 1; x < r.x1 - 1; x++) {
          const mx = x - (r.x0 + 4), mz = z - (r.z0 + 4);
          const bridge = mx === 0 || mz === 0;
          const isle = Math.abs(mx) <= 1 && Math.abs(mz) <= 1;
          if (!bridge && !isle) setCell(x, z, K.PIT, PIT_Y);
        }
        for (const [sx, sz] of [[-1, -1], [1, 1]] as const) { const x = cx + sx * 1.9, z = cz + sz * 1.9; addProp('brazier', x, z); claim(x, z, 0.8); addLight('brazier', x, r.floor + 1.55, z); }
        d.beams.push({ x: cx - 2.5, y: r.floor + 9, z: cz + 1, dx: 0.26, dy: -1, dz: -0.1, len: 11, w: 1.8 });
        roomTorches(r, 2, 0.8, 9);
        chest(rng.chance(0.45) ? 'gold' : 'iron', cx, cz + 0.2, 0);
        spawn(r, 'archer', 1 + ring); spawn(r, 'gargoyle', 1); spawn(r, 'skeleton', 1);
        break;
      }
      case 'vault': {
        roomTorches(r, 2, 0.8, 7);
        for (const [sx, sz] of [[-1, -1], [1, 1], [-1, 1], [1, -1]] as const) { const x = cx + sx * 3.4, z = cz + sz * 3.4; if (free(x, z, 0.8) && !nearDoor(x, z, 3)) { addProp('statue', x, z, Math.atan2(cx - x, cz - z)); claim(x, z, 0.9); } }
        chest('gold', cx, cz, rng.pick([0, 1, 2, 3]) * (Math.PI / 2)); addLight('gold', cx, r.floor + 1.8, cz);
        chestByWall(r, 'iron', 0.3); chestByWall(r, 'wood', 0.3);
        scatter(r, ['urn', 'urn', 'crate', 'candles'], 5, 0.42);
        if (rng.chance(0.6)) spawn(r, 'knight', 1, true); else { spawn(r, 'gargoyle', 1, true); spawn(r, 'gargoyle', 1); } spawn(r, 'shield', 1);
        break;
      }
      case 'shrine': {
        addProp('fountain', cx, cz); claim(cx, cz, 1.8); addLight('shrine', cx, r.floor + 1.8, cz);
        d.shrines.push({ id: d.shrines.length, x: cx, y: yAt(cx, cz), z: cz });
        roomTorches(r, 1, 0.7);
        scatter(r, ['urn', 'candles', 'mushroom', 'rubble', 'roots'], 6, 0.4, 0.9);
        chestByWall(r, 'wood', 0);
        if (rng.chance(0.5)) spawn(r, 'ghoul', 1);
        break;
      }
      case 'cave': {
        for (let i = 0; i < 7; i++) {
          const q = walls(r)[0]; const x = q.x + q.nx * 0.5, z = q.z + q.nz * 0.5;
          if (free(x, z, 0.6) && !nearDoor(x, z, 2.4)) { addProp('mushroom', x, z, rng.next() * 6, undefined, rng.range(0.9, 1.5)); claim(x, z, 0.7); addLight('mushroom', x + q.nx * 0.4, q.y + 0.6, z + q.nz * 0.4); }
        }
        roomTorches(r, 1, 0.8);
        scatter(r, ['rubble', 'roots', 'bones', 'tomb', 'tomb', 'rubble'], 12, 0.5, 0.5);
        for (const p of d.props) if (p.kind === 'tomb') p.rot = Math.round(p.rot / (Math.PI / 2)) * (Math.PI / 2);
        chestByWall(r, 'wood');
        spawn(r, 'ghoul', 2); if (rng.chance(0.5)) spawn(r, 'bloat', 1); else spawn(r, rng.chance(0.5) ? 'cultist' : 'skeleton', 1);
        break;
      }
      case 'gallery': {
        roomTorches(r, 4, 1, 6); banners(r, 5, 1.6); d.beams.push({ x: cx - 2.2, y: r.floor + 9, z: cz + 1, dx: 0.24, dy: -1, dz: -0.1, len: 10, w: 1.5 }); addLight('moon', cx - 0.4, r.floor + 4.6, cz + 0.4, 0.8);
        highChest(r, 'iron'); highChest(r, 'wood'); perched(r, 'archer', 1 + ring); if (rng.chance(0.6)) perched(r, 'gargoyle', 1);
        scatter(r, ['crate', 'barrel', 'rubble', 'urn', 'statue', 'bones'], 7, 0.5, 0.5);
        spawn(r, 'shield', 1 + ring); spawn(r, 'skeleton', 2);
        break;
      }
      case 'ziggurat': {
        const top = high.get(r.id)![0], tx = (top[0] + 0.5) * CELL, tz = (top[1] + 0.5) * CELL; chest(rng.chance(0.3 + ring * 0.25) ? 'gold' : 'iron', tx, tz, rng.pick([0, 1, 2, 3]) * (Math.PI / 2), 0); addLight('ritual', tx, yAt(tx, tz) + 1.9, tz, 0.9);
        roomTorches(r, 3, 1, 8); for (const [sx, sz] of [[-1, -1], [1, 1], [-1, 1], [1, -1]] as const) { const x = cx + sx * 6.9, z = cz + sz * 6.9; if (!nearDoor(x, z, 3) && free(x, z, 0.7) && isFloor(Math.floor(x / CELL), Math.floor(z / CELL))) { addProp('brazier', x, z); claim(x, z, 0.8); addLight('brazier', x, r.floor + 1.55, z, 0.7); } }
        scatter(r, ['candles', 'skulls', 'bones', 'skulls'], 9, 0.35, 0.3);
        spawn(r, 'shepherd', 1); spawn(r, 'skeleton', 2 + ring); if (rng.chance(0.5)) spawn(r, 'gargoyle', 1);
        break;
      }
      case 'well': {
        const kind = rng.chance(0.25 + ring * 0.25) ? 'gold' : 'iron'; chest(kind, cx, cz, rng.pick([0, 1, 2, 3]) * (Math.PI / 2), 0); addLight('mushroom', cx, yAt(cx, cz) + 1.5, cz, 1.8);
        roomTorches(r, 3, 0.9, 8); scatter(r, ['mushroom', 'bones', 'roots', 'skulls', 'rubble'], 9, 0.4, 0.4);
        spawn(r, 'ghoul', 2 + ring); spawn(r, 'bloat', 1); if (rng.chance(0.6)) spawn(r, 'banshee', 1);
        break;
      }
    }
  }

  // furniture that would hang over a ledge or stand on a stair goes away
  const LOOSE = new Set<PropKind>(['torch', 'banner', 'arch', 'bell', 'cage', 'chain', 'pillar', 'pillarS', 'gargoyle']);
  d.props = d.props.filter((p) => { if (LOOSE.has(p.kind)) return true; const f = PROPS[p.kind], odd = Math.abs(Math.round(p.rot / (Math.PI / 2))) % 2 === 1, hx = f.shape === 2 ? (odd ? f.hz! : f.hx!) : f.r ?? 0.1, hz = f.shape === 2 ? (odd ? f.hx! : f.hz!) : f.r ?? 0.1, k0 = idx(Math.floor(p.x / CELL), Math.floor(p.z / CELL)); return [[0, 0], [hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]].every(([ox, oz]) => { const x = Math.floor((p.x + ox * 0.9) / CELL), z = Math.floor((p.z + oz * 0.9) / CELL), k = idx(x, z); return d.kind[k] === K.SOLID || (d.kind[k] !== K.RAMP && Math.abs(d.floor[k] - d.floor[k0]) < 0.05); }); });
  d.props.forEach((p, i) => (p.id = i));

  // ---- corridors: torches, clutter, traps
  const lit: { x: number; z: number }[] = [];
  for (const k of rng.shuffle([...corridorCells])) {
    const x = k % N, z = (k / N) | 0;
    const wx = (x + 0.5) * CELL, wz = (z + 0.5) * CELL;
    const sides = DIRS.filter(([dx, dz]) => !open(x + dx, z + dz));
    if (sides.length && d.kind[k] === K.FLOOR && !lit.some((l) => hyp(l.x - wx, l.z - wz) < 8.5) && !nearDoor(wx, wz, 1.6)) {
      const [dx, dz] = sides[0];
      lit.push({ x: wx, z: wz });
      if (rng.chance(0.82)) torchOn({ x: wx + dx, z: wz + dz, nx: -dx, nz: -dz, cx: x, cz: z, y: d.floor[k] }, 0.85);
      continue;
    }
    if (d.kind[k] !== K.FLOOR) continue;
    if (d.traps.length < 9 && rng.chance(0.05) && !nearDoor(wx, wz, 2.5) && free(wx, wz, 0.9)) {
      claim(wx, wz, 1.2); d.traps.push({ id: d.traps.length, x: wx, y: d.floor[k], z: wz });
    } else if (sides.length && rng.chance(0.16) && !nearDoor(wx, wz, 2.4)) {
      const [dx, dz] = rng.pick(sides);
      const px = wx + dx * 0.55, pz = wz + dz * 0.55;
      if (free(px, pz, 0.45)) { claim(px, pz, 0.45); addProp(rng.pick(['barrel', 'crate', 'urn', 'bones', 'skulls', 'rubble', 'keg'] as PropKind[]), px, pz, rng.pick([0, 1, 2, 3]) * (Math.PI / 2)); }
    }
  }

  // ---- players start in the outer ring, spread evenly
  const ringRooms: Room[] = [];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) if (Math.max(Math.abs(i - 2), Math.abs(j - 2)) === 2) ringRooms.push(grid[j][i]!);
  ringRooms.sort((a, b) => Math.atan2(a.cz - CENTER, a.cx - CENTER) - Math.atan2(b.cz - CENTER, b.cx - CENTER));
  const start = rng.int(0, 1);
  for (let i = 0; i < 8; i++) {
    const r = ringRooms[(start + i * 2) % 16];
    let best: { x: number; z: number; s: number } | null = null;
    for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) {
      if (!isFloor(x, z)) continue;
      const wx = (x + 0.5) * CELL, wz = (z + 0.5) * CELL;
      if (!free(wx, wz, 0.6)) continue;
      const s = hyp(wx - CENTER, wz - CENTER);
      if (!best || s > best.s) best = { x: wx, z: wz, s };
    }
    if (!best) return null;
    d.playerSpawns.push({ x: best.x, z: best.z, yaw: Math.atan2(-(r.cx - best.x), -(r.cz - best.z)), room: r.id });
    // no monsters breathing down the neck of a fresh spawn
    d.spawns = d.spawns.filter((s) => hyp(s.x - best!.x, s.z - best!.z) > 12);
  }

  // ---- extraction portals: inner ring rooms, never the arena
  const cand = rng.shuffle(d.rooms.filter((r) => r.type !== 'arena' && r.type !== 'vault' && Math.max(Math.abs(r.cx - CENTER), Math.abs(r.cz - CENTER)) < 36));
  for (const r of cand) {
    if (d.portals.length >= 4) break;
    for (let i = 0; i < 60; i++) {
      const cx = rng.int(r.x0, r.x1 - 1), cz = rng.int(r.z0, r.z1 - 1);
      const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL;
      if (isFloor(cx, cz) && d.room[idx(cx, cz)] === r.id && free(x, z, 1.2)) { claim(x, z, 1.4); d.portals.push({ x, y: d.floor[idx(cx, cz)], z, room: r.id }); break; }
    }
  }
  if (d.portals.length < 3) return null;
  if (!connected(d)) return null;
  return d;
}

/** every room must be reachable on foot from the arena */
function connected(d: Dungeon): boolean {
  const seen = new Uint8Array(N * N);
  const s = idx(N / 2, N / 2);
  const q = [s]; seen[s] = 1;
  const edge = (k: number, dx: number, dz: number) => {
    if (d.kind[k] !== K.RAMP) return d.floor[k];
    const r = d.ramp[k];
    if (r === 1) return dx > 0 ? d.floor[k] + d.rise[k] : dx < 0 ? d.floor[k] : NaN;
    if (r === 2) return dx < 0 ? d.floor[k] + d.rise[k] : dx > 0 ? d.floor[k] : NaN;
    if (r === 3) return dz > 0 ? d.floor[k] + d.rise[k] : dz < 0 ? d.floor[k] : NaN;
    return dz < 0 ? d.floor[k] + d.rise[k] : dz > 0 ? d.floor[k] : NaN;
  };
  while (q.length) {
    const k = q.pop()!;
    const x = k % N, z = (k / N) | 0;
    for (const [dx, dz] of DIRS) {
      const n = idx(x + dx, z + dz);
      if (seen[n] || d.kind[n] === K.SOLID || d.kind[n] === K.PIT || d.kind[n] === K.LAVA) continue;
      const a = edge(k, dx, dz), b = edge(n, -dx, -dz);
      if (Number.isNaN(a) || Number.isNaN(b)) { if (d.kind[k] !== K.RAMP || d.kind[n] !== K.RAMP || d.ramp[k] !== d.ramp[n]) continue; }
      else if (Math.abs(a - b) > 0.5) continue;
      seen[n] = 1; q.push(n);
    }
  }
  return d.rooms.every((r) => {
    let any = false;
    for (let z = r.z0; z < r.z1 && !any; z++) for (let x = r.x0; x < r.x1; x++) if (seen[idx(x, z)] && d.room[idx(x, z)] === r.id) { any = true; break; }
    return any;
  }) && d.playerSpawns.every((p) => seen[idx(Math.floor(p.x / CELL), Math.floor(p.z / CELL))]) && d.portals.every((p) => seen[idx(Math.floor(p.x / CELL), Math.floor(p.z / CELL))]);
}

/** distance from a point to the nearest solid cell border, capped at `max` */
export function wallDistance(d: Dungeon, x: number, z: number, max: number): number {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), R = Math.ceil(max / CELL);
  let best = max * max;
  for (let j = cz - R; j <= cz + R; j++) for (let i = cx - R; i <= cx + R; i++) {
    if (i >= 0 && j >= 0 && i < N && j < N && d.kind[idx(i, j)] !== K.SOLID) continue;
    const px = Math.max(i * CELL, Math.min(x, (i + 1) * CELL)), pz = Math.max(j * CELL, Math.min(z, (j + 1) * CELL));
    const q = (px - x) * (px - x) + (pz - z) * (pz - z);
    if (q < best) best = q;
  }
  return Math.sqrt(best);
}

/** ceiling height seen from cell k at a world position on or inside it */
export function ceilAt(d: Dungeon, k: number, x: number, z: number): number {
  const id = d.room[k];
  if (id < 0) {
    const t = 1 - wallDistance(d, x, z, 2) / 2;
    return d.ceil[k] + 1.25 * Math.sqrt(Math.max(0, 1 - t * t));
  }
  const r = d.rooms[id];
  if (r.ceilType === C.COVE) { const t = 1 - wallDistance(d, x, z, 2) / 2; return d.ceil[k] + r.rise * Math.sqrt(Math.max(0, 1 - t * t)); }
  if (r.ceilType === C.CAVE) { const t = 1 - wallDistance(d, x, z, 4) / 4; return d.ceil[k] - 0.6 + r.rise * Math.sqrt(Math.max(0, 1 - t * t)) + (noise2(x * 0.7, z * 0.7, 3) - 0.5) * 1.5; }
  if (r.ceilType === C.SKY) { const q = hyp(x - CENTER, z - CENTER); return q < 5.5 ? 30 : r.ceil + r.rise * (1 - Math.min(1, Math.max(0, (q - 5.5) / 12)) ** 2); }
  const bw = ((r.x1 - r.x0) * CELL) / r.bayX, bh = ((r.z1 - r.z0) * CELL) / r.bayZ;
  const fx = (x - r.x0 * CELL) / bw, fz = (z - r.z0 * CELL) / bh;
  const u = (fx - Math.min(r.bayX - 1, Math.max(0, Math.floor(fx + 1e-5)))) * 2 - 1, v = (fz - Math.min(r.bayZ - 1, Math.max(0, Math.floor(fz + 1e-5)))) * 2 - 1;
  // pointed gothic groin vault: the higher of two crossing pointed barrels
  const arc = (t: number) => { const a = Math.min(1, Math.abs(t)); const R = 1.35, c = R - 1; return Math.sqrt(Math.max(0, R * R - (a + c) * (a + c))) / Math.sqrt(R * R - c * c); };
  return d.ceil[k] + r.rise * Math.max(arc(u), arc(v));
}
