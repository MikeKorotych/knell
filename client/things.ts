/** Furniture that reacts: chests, portals, loot on the floor, spikes, shrines, breakable props, arrows stuck in walls. */
import * as THREE from 'three';
import { ITEMS, Item, RARITY } from '../shared/defs';
import { damp, hyp } from '../shared/math';
import type { World } from '../shared/world';
import type { Portal } from '../sim/match';
import { geo } from './render/assets';
import type { Engine } from './render/engine';
import type { Fx } from './render/fx';
import type { LevelView } from './render/level';
import { modelMaterial } from './render/shading';

export const tierOf = (r: number) => (r >= 4 ? 2 : r >= 2 ? 1 : 0);
const TIERED = new Set(['it_sword', 'it_axe', 'it_dagger', 'it_staff', 'it_bow', 'it_ring', 'it_amulet']);
export const itemModel = (it: Item) => { const m = ITEMS[it.b].model; return TIERED.has(m) ? `${m}_${tierOf(it.r)}` : m; };
type RGB = [number, number, number];
interface Drop { id: number; it: Item; m: THREE.Mesh; x: number; y: number; z: number; from: number[]; t: number; base: number; lie: boolean; ray?: THREE.Mesh }
interface Chest { base: THREE.Mesh; lid: THREE.Mesh; open: number; want: number; x: number; y: number; z: number; id: number; kind: string }
const X = new THREE.Vector3(1, 0, 0);

export class Things {
  group = new THREE.Group(); drops = new Map<number, Drop>(); chests: Chest[] = []; portals: (Portal & { mesh: THREE.Mesh; k: number })[] = []; shrineUsed: boolean[] = []; private mats: THREE.ShaderMaterial[]; private mat = modelMaterial('rigid'); private spikes: { m: THREE.Mesh; t: number; x: number; z: number; y: number }[] = []; private stuck: { m: THREE.Mesh; t: number }[] = []; private clock = 0; bell: THREE.Object3D | null; private bellA = 0; private bellV = 0;
  constructor(private e: Engine, private fx: Fx, private w: World, private lv: LevelView) {
    e.scene.add(this.group); this.bell = lv.bell; this.mats = RARITY.map((r, i) => { const m = modelMaterial('rigid'); m.uniforms.uRim.value.set(r.rgb[0], r.rgb[1], r.rgb[2], [0.05, 0.35, 0.6, 0.9, 1.2][i]); return m; });
    for (const c of w.d.chests) { const base = new THREE.Mesh(geo('pr_chest_' + c.kind), this.mat), lid = new THREE.Mesh(geo(`pr_chest_${c.kind}_lid`), this.mat); base.position.set(c.x, c.y, c.z); base.rotation.y = c.yaw; lid.position.set(0, 0.45, 0.29); base.add(lid); base.userData.shadow = lid.userData.shadow = true; this.group.add(base); this.chests.push({ base, lid, open: 0, want: 0, x: c.x, y: c.y, z: c.z, id: c.id, kind: c.kind }); }
    for (const t of w.d.traps) { const m = new THREE.Mesh(geo('pr_spikes'), this.mat); m.position.set(t.x, t.y - 1.2, t.z); m.userData.shadow = true; m.visible = false; this.group.add(m); this.spikes.push({ m, t: 99, x: t.x, z: t.z, y: t.y }); }
    this.shrineUsed = w.d.shrines.map(() => false);
  }
  // ---- portals
  portal(p: Portal, fresh: boolean) { let o = this.portals.find((q) => q.id === p.id); if (!o) { const mesh = new THREE.Mesh(geo('pr_portal'), this.mat); mesh.position.set(p.x, p.y + 0.02, p.z); mesh.userData.shadow = true; this.group.add(mesh); o = { ...p, mesh, k: 0 }; this.portals.push(o); } else Object.assign(o, p); if (fresh && p.open) o.k = 0; return o; }
  // ---- chests and shrines
  chest(id: number, mimic: boolean, now = false) { const c = this.chests[id]; if (!c) return; if (mimic) { c.base.visible = false; c.base.userData.gone = true; this.w.removeChest(id); return; } c.want = 1.75; if (now) c.open = c.want; }
  shrine(id: number) { this.shrineUsed[id] = true; const s = this.w.d.shrines[id]; for (const l of this.lv.lights) if (l.kind === 'shrine' && hyp(l.x - s.x, l.z - s.z) < 3) l.power *= 0.12; }
  trap(id: number) { this.spikes[id].t = 0; }
  // ---- loot
  drop(id: number, it: Item, x: number, y: number, z: number, from?: number[]) {
    if (this.drops.has(id)) return; const m = new THREE.Mesh(geo(itemModel(it)), this.mats[ITEMS[it.b].type === 'gem' ? (it.b === 'coins' ? 0 : ITEMS[it.b].value > 100 ? 4 : 1) : it.r]); const long = m.geometry.boundingBox!.max.y > 0.6; const s = long ? 0.8 : ITEMS[it.b].type === 'ring' || ITEMS[it.b].type === 'amulet' ? 1.3 : 1.15; m.scale.setScalar(s); m.userData.shadow = false; m.frustumCulled = true; this.group.add(m); this.drops.set(id, { id, it, m, x, y, z, from: from ?? [x, y, z], t: from ? 0 : 9, base: Math.random() * 6.28, lie: long, ray: this.ray(it) });
  }
  private ray(it: Item) { const b = ITEMS[it.b], r = b.type === 'gem' ? (it.b !== 'coins' && b.value > 180 ? 3 : 0) : b.type === 'use' ? 0 : it.r; if (r < 3) return undefined; const c = RARITY[r].rgb, k = r === 4 ? 0.62 : 0.5; return this.fx.pillar([c[0] * k, c[1] * k, c[2] * k], r === 4 ? 5.2 : 3.1, r === 4 ? 0.3 : 0.2); }
  take(id: number) { const d = this.drops.get(id); if (!d) return null; if (d.ray) this.fx.dropPillar(d.ray); this.group.remove(d.m); this.drops.delete(id); return d; }
  // ---- walls and floors
  breakProp(id: number, dx: number, dz: number, quiet = false) {
    const p = this.w.d.props[id]; if (!p) return; this.w.breakProp(id); for (const r of this.lv.props.get(id) ?? []) { r.mesh.setMatrixAt(r.index, new THREE.Matrix4().makeScale(0, 0, 0)); r.mesh.instanceMatrix.needsUpdate = true; } if (quiet) return;
    const c: RGB = p.kind === 'urn' ? [0.24, 0.15, 0.09] : p.kind === 'keg' ? [0.2, 0.06, 0.04] : [0.2, 0.12, 0.06]; this.fx.debris(p.x, p.y + 0.2, p.z, p.kind === 'urn' ? 16 : 24, p.y, c); void dx; void dz;
  }
  stick(kind: string, x: number, y: number, z: number, vx: number, vy: number, vz: number) { const arrow = kind !== 'knife' && kind !== 'fan', m = new THREE.Mesh(geo(arrow ? 'it_arrow' : 'it_dagger_0'), this.mats[0]); const d = new THREE.Vector3(vx, vy, vz).normalize(); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); m.position.set(x, y, z).addScaledVector(d, arrow ? -0.26 : -0.16); this.group.add(m); this.stuck.push({ m, t: 14 }); if (this.stuck.length > 60) this.group.remove(this.stuck.shift()!.m); }
  ring(k = 1) { this.bellV += 0.9 * k; }

  update(dt: number, px: number, py: number, pz: number, sees: (x: number, z: number) => boolean) {
    this.clock += dt; const T = this.clock;
    for (const c of this.chests) { const near = hyp(c.x - px, c.z - pz) < 34 && sees(c.x, c.z); if (!c.base.userData.gone) c.base.visible = near; if (c.open < c.want) { c.open = damp(c.open, c.want + 0.05, 7, dt); } c.lid.rotation.x = Math.min(c.open, c.want); if (near && !c.want && c.kind === 'gold' && Math.random() < dt * 3) this.fx.emit({ x: c.x + (Math.random() - 0.5), y: c.y + 0.5 + Math.random() * 0.4, z: c.z + (Math.random() - 0.5) * 0.7, vy: 0.25, size: 0.012, life: 1.2, c: [2.4, 1.6, 0.5], kind: 0 }); }
    for (const s of this.spikes) { if (s.t > 6) { s.m.visible = false; continue; } s.t += dt; s.m.visible = true; const k = s.t < 0.42 ? -1.02 + Math.sin(s.t * 80) * 0.02 : s.t < 0.5 ? -1.02 + ((s.t - 0.42) / 0.08) * 1.02 : s.t < 2 ? 0 : -Math.min(1.2, (s.t - 2) * 0.6); s.m.position.y = s.y + k; }
    for (const p of this.portals) { const near = hyp(p.x - px, p.z - pz) < 46; p.mesh.visible = near && sees(p.x, p.z); p.k = damp(p.k, p.open ? 1 : 0, 2.2, dt); if (!near || p.k < 0.03) continue; const c: RGB = p.final ? [1.2, 0.5, 0.12] : [0.2, 0.75, 1.1]; this.fx.ground.add(5, p.x, p.y + 0.1, p.z, 1.55 * p.k, 0.2, c, 50000 + p.id, 0); this.e.addLight(p.x, p.y + 1.2, p.z, c, 5.5 * p.k, 9, 0.25, 50000 + p.id);
      for (let i = 0; i < 2; i++) if (Math.random() < dt * 34) { const a = Math.random() * 6.28, r = 0.35 + Math.random() * 1.1; this.fx.emit({ x: p.x + Math.cos(a) * r, y: p.y + 0.1, z: p.z + Math.sin(a) * r, vx: -Math.sin(a) * 0.9, vy: 1.1 + Math.random() * 1.6, vz: Math.cos(a) * 0.9, size: 0.018 + Math.random() * 0.02, life: 1.4, c: [c[0] * 2.6, c[1] * 2.6, c[2] * 2.6], kind: 0, drag: 0.4 }); } if (Math.random() < dt * 5) this.fx.emit({ x: p.x, y: p.y + 0.5, z: p.z, vy: 1.4, size: 0.7, grow: 0.5, life: 1.3, c: [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], a: 0.32, kind: 0 }); }
    for (const d of this.drops.values()) {
      const m = hyp(d.x - px, d.z - pz), v = m < 26 && Math.abs(d.y - py) < 9 && (m < 4 || sees(d.x, d.z)); d.m.visible = v; if (d.ray) d.ray.visible = v && d.t > 0.45; if (d.t < 1) d.t += dt; if (!v) continue; const k = Math.min(1, d.t / 0.48), a = d.base + (d.lie ? 0 : T * 0.9), h = (d.lie ? 0.09 : 0.16 + Math.sin(T * 2 + d.base) * 0.03) + (1 - k) * k * 4.4; const e = k * (2 - k);
      d.m.position.set(d.from[0] + (d.x - d.from[0]) * e, d.from[1] * (1 - k) + d.y * k + h, d.from[2] + (d.z - d.from[2]) * e); d.m.rotation.set(d.lie ? Math.PI / 2 - 0.06 : 0, a, 0, 'YXZ'); if (d.lie) d.m.rotation.set(Math.PI / 2, 0, a, 'XYZ');
      if (k >= 1 && d.it.b !== 'coins') { const r = ITEMS[d.it.b].type === 'gem' ? (ITEMS[d.it.b].value > 100 ? 4 : ITEMS[d.it.b].value > 40 ? 1 : 0) : d.it.r, c = RARITY[r].rgb; if (m < 16) this.fx.ground.add(9, d.x, d.y, d.z, 0.42 + r * 0.06, 0.2, [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55], 1e6 + d.id, 0); if (d.ray) { d.ray.position.set(d.x, d.y, d.z); const u = (d.ray.material as THREE.ShaderMaterial).uniforms.uK; u.value = damp(u.value as number, 1, 4, dt); } if (r >= 2) { this.beam(d.x, d.y, d.z, [c[0], c[1], c[2]], r, dt); } }
    }
    for (const s of this.stuck) s.t -= dt; while (this.stuck.length && this.stuck[0].t <= 0) this.group.remove(this.stuck.shift()!.m);
    if (this.bell) { this.bellV += (-this.bellA * 5 - this.bellV * 0.25) * dt; this.bellA += this.bellV * dt; this.bell.rotation.x = this.bellA; }
    void X;
  }
  private beam(x: number, y: number, z: number, c: RGB, r: number, dt: number) { if (Math.random() < dt * (3 + r * 4)) this.fx.emit({ x: x + (Math.random() - 0.5) * 0.3, y: y + 0.1, z: z + (Math.random() - 0.5) * 0.3, vy: 0.7 + Math.random() * 0.8, size: 0.013 + r * 0.003, life: 1.5, c: [c[0] * 3, c[1] * 3, c[2] * 3], kind: 0 }); if (r >= 3) this.e.addLight(x, y + 0.5, z, c, r === 4 ? 1.6 : 0.9, 4, 0.2, 60000 + Math.round(x * 31 + z * 57)); }
  dispose() { this.e.scene.remove(this.group); this.mat.dispose(); for (const m of this.mats) m.dispose(); }
}
