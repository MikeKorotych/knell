/** Sculpts every model and packs them into public/assets/models.bin + models.json. `npm run bake [filter]` */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { CHARACTERS, FP } from '../client/sculpt/characters';
import { ITEMS, PROPS_M } from '../client/sculpt/items';
import { HORRORS, HORROR_ITEMS, HORROR_PROPS } from '../client/sculpt/horrors';

const ALL: Record<string, { make: () => { bake: (l?: number) => import('../client/sculpt/mesh').Baked }; skin: boolean }> = {};
for (const [k, v] of Object.entries({ ...CHARACTERS, ...HORRORS })) ALL['ch_' + k] = { make: v, skin: true };
for (const [k, v] of Object.entries({ ...FP })) ALL[k] = { make: v, skin: false };
for (const [k, v] of Object.entries({ ...ITEMS, ...HORROR_ITEMS })) ALL['it_' + k] = { make: v, skin: false };
for (const [k, v] of Object.entries({ ...PROPS_M, ...HORROR_PROPS })) ALL['pr_' + k] = { make: v, skin: false };

const CACHE = 'node_modules/.cache/knell';
if (isMainThread) {
  mkdirSync(CACHE, { recursive: true }); mkdirSync('public/assets', { recursive: true });
  const filter = process.argv[2], only = process.argv.includes('--only');
  const jobs = Object.keys(ALL).filter((n) => (filter ? n.includes(filter) : true) || (!only && !existsSync(`${CACHE}/${n}.bin`)));
  const t0 = performance.now(), n = Math.min(jobs.length, Math.max(2, availableParallelism() >> 1));
  const queue = [...jobs];
  await Promise.all(Array.from({ length: n }, () => new Promise<void>((res, rej) => {
    const w = new Worker(new URL('./bake.worker.mjs', import.meta.url), { workerData: {} });
    const next = () => { const j = queue.pop(); if (j) w.postMessage(j); else { w.terminate(); res(); } };
    w.on('message', (m) => { if (m.log) console.log(m.log); if (m.bad) process.exitCode = 1; next(); }); w.on('error', rej); next();
  })));
  console.log(`${jobs.length} baked in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  if (only) process.exit(0);
  if (process.exitCode) process.exit(1);
  // pack
  const man: Record<string, unknown> = {}, chunks: Buffer[] = []; let off = 0;
  for (const name of Object.keys(ALL)) {
    const b = readFileSync(`${CACHE}/${name}.bin`), hl = b.readUInt32LE(0), head = JSON.parse(b.subarray(4, 4 + hl).toString()), body = b.subarray(4 + hl);
    man[name] = { ...head, off }; chunks.push(body); off += body.length; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
  }
  writeFileSync('public/assets/models.bin', Buffer.concat(chunks)); writeFileSync('public/assets/models.json', JSON.stringify(man));
  console.log(`${jobs.length} baked in ${((performance.now() - t0) / 1000).toFixed(1)}s, pack ${(off / 1e6).toFixed(2)} MB`);
} else {
  void workerData;
  await MeshoptSimplifier.ready;
  parentPort!.on('message', (name: string) => {
    try { one(name); } catch (e) { parentPort!.postMessage({ log: `FAILED ${name}: ${(e as Error).message}`, bad: true }); }
  });
  function one(name: string) {
    const t = performance.now(), { make, skin } = ALL[name];
    const b = make().bake(name.startsWith('ch_') ? 4 : 5);
    const nv = b.pos.length / 3, stride = skin ? 32 : 24;
    const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < b.pos.length; i++) { bb[i % 3] = Math.min(bb[i % 3], b.pos[i]); bb[(i % 3) + 3] = Math.max(bb[(i % 3) + 3], b.pos[i]); }
    const vb = Buffer.alloc(nv * stride);
    for (let i = 0; i < nv; i++) {
      const o = i * stride;
      for (let k = 0; k < 3; k++) vb.writeFloatLE(b.pos[i * 3 + k], o + k * 4);
      for (let k = 0; k < 3; k++) vb.writeInt8(Math.max(-127, Math.min(127, Math.round(b.nrm[i * 3 + k] * 127))), o + 12 + k);
      for (let k = 0; k < 4; k++) { vb[o + 16 + k] = b.col[i * 4 + k]; vb[o + 20 + k] = b.surf[i * 4 + k]; if (skin) { vb[o + 24 + k] = b.si[i * 4 + k]; vb[o + 28 + k] = b.sw[i * 4 + k]; } }
    }
    const wide = nv > 65535;
    const ib = b.lods.map((l) => (wide ? Buffer.from(l.buffer, l.byteOffset, l.byteLength) : Buffer.from(new Uint16Array(l).buffer)));
    const pad = ib.map((q) => Buffer.concat([q, Buffer.alloc((4 - (q.length % 4)) % 4)]));
    const head = Buffer.from(JSON.stringify({ nv, stride, wide, lods: b.lods.map((l) => l.length), bb: bb.map((v) => +v.toFixed(4)) }));
    const hl = Buffer.alloc(4); hl.writeUInt32LE(head.length);
    writeFileSync(`${CACHE}/${name}.bin`, Buffer.concat([hl, head, vb, ...pad]));
    parentPort!.postMessage({ log: `${name.padEnd(22)} ${String(nv).padStart(6)} v  ${b.lods.map((l) => (l.length / 3) | 0).join(' / ')} tris  ${((performance.now() - t) / 1000).toFixed(1)}s` });
  }
}
