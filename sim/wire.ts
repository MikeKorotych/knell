/** Binary snapshots: 30 a second, so they are packed by hand. Everything rare travels as JSON. */
import { PFIELDS, PState, packState, unpackState } from '../shared/player';

export const F = { GROUND: 1, LAMP: 2, VEIL: 4, BURN: 8, ROOT: 16, SLOW: 32, RAGE: 64, WARD: 128, ELITE: 256, MARK: 512, BLEED: 1024, HOT: 2048, SNEAK: 4096, AGGRO: 8192, HUSH: 16384 } as const;
export interface EntSnap { id: number; k: number; x: number; y: number; z: number; yaw: number; pitch: number; act: number; t: number; ex: number; hp: number; f: number }
export interface Snap { time: number; ack: number; ring: number; self: PState | null; ents: EntSnap[] }
const HEAD = 1 + 4 + 4 + 4 + 1, SELF = PFIELDS.length * 4, ENT = 19;
const tmp = new Float32Array(PFIELDS.length);
/** entity kinds: 0-4 classes, 16+ monsters */
export function encodeSnap(time: number, ack: number, ring: number, self: PState | null, ents: EntSnap[]): ArrayBuffer {
  const b = new ArrayBuffer(HEAD + (self ? SELF : 0) + 2 + ents.length * ENT), v = new DataView(b); let o = 0;
  v.setUint8(o, 1); v.setFloat32(o + 1, time, true); v.setUint32(o + 5, ack, true); v.setFloat32(o + 9, ring, true); v.setUint8(o + 13, self ? 1 : 0); o = HEAD;
  if (self) { packState(self, tmp); for (let i = 0; i < tmp.length; i++) v.setFloat32(o + i * 4, tmp[i], true); o += SELF; }
  v.setUint16(o, ents.length, true); o += 2;
  const c16 = (n: number) => Math.max(-32767, Math.min(32767, Math.round(n)));
  for (const e of ents) {
    v.setUint16(o, e.id, true); v.setUint8(o + 2, e.k); v.setInt16(o + 3, c16(e.x * 200), true); v.setInt16(o + 5, c16(e.y * 200), true); v.setInt16(o + 7, c16(e.z * 200), true); v.setInt16(o + 9, c16(e.yaw * 10000), true);
    v.setInt8(o + 11, Math.round(e.pitch * 80)); v.setUint8(o + 12, e.act); v.setUint16(o + 13, Math.max(0, Math.min(65535, Math.round(e.t * 240))), true); v.setUint8(o + 15, Math.round(e.ex)); v.setUint8(o + 16, e.hp <= 0 ? 0 : Math.max(1, Math.round(e.hp * 255))); v.setUint16(o + 17, e.f, true); o += ENT;
  }
  return b;
}
export function decodeSnap(b: ArrayBuffer): Snap {
  const v = new DataView(b); let o = HEAD; let self: PState | null = null;
  if (v.getUint8(13)) { const a = new Float32Array(PFIELDS.length); for (let i = 0; i < a.length; i++) a[i] = v.getFloat32(o + i * 4, true); self = {} as PState; unpackState(self, a); o += SELF; }
  const n = v.getUint16(o, true); o += 2; const ents: EntSnap[] = [];
  for (let i = 0; i < n; i++, o += ENT) ents.push({ id: v.getUint16(o, true), k: v.getUint8(o + 2), x: v.getInt16(o + 3, true) / 200, y: v.getInt16(o + 5, true) / 200, z: v.getInt16(o + 7, true) / 200, yaw: v.getInt16(o + 9, true) / 10000, pitch: v.getInt8(o + 11) / 80, act: v.getUint8(o + 12), t: v.getUint16(o + 13, true) / 240, ex: v.getUint8(o + 15), hp: v.getUint8(o + 16) / 255, f: v.getUint16(o + 17, true) });
  return { time: v.getFloat32(1, true), ack: v.getUint32(5, true), ring: v.getFloat32(9, true), self, ents };
}
/** inputs go up in bundles; each one repeats a few previous steps so a stall never eats a dash */
export interface WireInput { seq: number; b: number; yaw: number; pitch: number; mx: number; mz: number; rt: number }
export function encodeInputs(list: WireInput[]): ArrayBuffer {
  const b = new ArrayBuffer(2 + list.length * 24), v = new DataView(b); v.setUint8(0, 2); v.setUint8(1, list.length); let o = 2;
  for (const i of list) { v.setUint32(o, i.seq, true); v.setUint16(o + 4, i.b, true); v.setFloat32(o + 6, i.yaw, true); v.setFloat32(o + 10, i.pitch, true); v.setInt8(o + 14, Math.round(i.mx * 100)); v.setInt8(o + 15, Math.round(i.mz * 100)); v.setFloat64(o + 16, i.rt, true); o += 24; }
  return b;
}
export function decodeInputs(b: ArrayBuffer): WireInput[] {
  const v = new DataView(b); if (b.byteLength < 2 || v.getUint8(0) !== 2) return []; const n = v.getUint8(1); if (b.byteLength !== 2 + n * 24) return []; const out: WireInput[] = []; let o = 2;
  for (let k = 0; k < n; k++, o += 24) { const q = { seq: v.getUint32(o, true), b: v.getUint16(o + 4, true), yaw: v.getFloat32(o + 6, true), pitch: v.getFloat32(o + 10, true), mx: v.getInt8(o + 14) / 100, mz: v.getInt8(o + 15) / 100, rt: v.getFloat64(o + 16, true) }; if (!Number.isFinite(q.yaw + q.pitch + q.rt)) return []; out.push(q); }
  return out;
}
