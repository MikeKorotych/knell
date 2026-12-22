import * as THREE from 'three';

export interface ModelGeo { lod: [THREE.BufferGeometry, THREE.BufferGeometry]; bb: number[]; tris: number }
export const models = new Map<string, ModelGeo>();

interface Head { nv: number; stride: number; wide: boolean; lods: number[]; bb: number[]; off: number }

export async function loadModels(base = '/assets/', onProgress?: (p: number) => void) {
  const [man, res] = await Promise.all([fetch(base + 'models.json').then((r) => r.json() as Promise<Record<string, Head>>), fetch(base + 'models.bin')]);
  const total = +(res.headers.get('content-length') ?? 0), rd = res.body!.getReader(), parts: Uint8Array[] = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) onProgress?.(Math.min(1, got / total)); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  for (const [name, h] of Object.entries(man)) {
    const vb = buf.buffer.slice(h.off, h.off + h.nv * h.stride) as ArrayBuffer;
    const f = new THREE.InterleavedBuffer(new Float32Array(vb), h.stride / 4), i8 = new THREE.InterleavedBuffer(new Int8Array(vb), h.stride), u8 = new THREE.InterleavedBuffer(new Uint8Array(vb), h.stride);
    let io = h.off + h.nv * h.stride;
    const mk = (count: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(f, 3, 0));
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(i8, 3, 12, true));
      g.setAttribute('acol', new THREE.InterleavedBufferAttribute(u8, 4, 16, true));
      g.setAttribute('asurf', new THREE.InterleavedBufferAttribute(u8, 4, 20, true));
      if (h.stride === 32) { g.setAttribute('skinIndex', new THREE.InterleavedBufferAttribute(u8, 4, 24, false)); g.setAttribute('skinWeight', new THREE.InterleavedBufferAttribute(u8, 4, 28, true)); }
      const bytes = count * (h.wide ? 4 : 2), ib = buf.buffer.slice(io, io + bytes) as ArrayBuffer; io += bytes + ((4 - (bytes % 4)) % 4);
      g.setIndex(new THREE.BufferAttribute(h.wide ? new Uint32Array(ib) : new Uint16Array(ib), 1));
      g.boundingBox = new THREE.Box3(new THREE.Vector3(h.bb[0], h.bb[1], h.bb[2]), new THREE.Vector3(h.bb[3], h.bb[4], h.bb[5]));
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      return g;
    };
    models.set(name, { lod: [mk(h.lods[0]), mk(h.lods[1])], bb: h.bb, tris: h.lods[0] / 3 });
  }
}
export const geo = (name: string, lod = 0) => { const m = models.get(name); if (!m) throw new Error('no model ' + name); return m.lod[lod]; };
