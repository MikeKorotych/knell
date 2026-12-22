import * as THREE from 'three';
import { makeLevel } from '../shared/level';
import { CENTER } from '../shared/dungeon';
import { loadModels, geo } from './render/assets';
import { Engine } from './render/engine';
import { Fx } from './render/fx';
import { buildLevel } from './render/level';
import { modelMaterial, shadowMaterial } from './render/shading';
import { visibleCells } from './render/visibility';
import { Actor, CenserActor, MimicActor, State } from './anim/actor';
import { ViewModel } from './anim/view';
import { CLASS_IDS, MONSTER_KINDS } from '../shared/defs';

let q = new URLSearchParams(location.search); const info = document.getElementById('i')!;
const t0 = performance.now(); const log = (s: string) => { info.textContent += `${s} ${(performance.now() - t0).toFixed(0)}ms\n`; };
const e = await Engine.create(document.getElementById('c') as HTMLCanvasElement); log('engine');
await loadModels(); log('models');
const { d, w } = makeLevel(+(q.get('seed') ?? 7)); log('level');
const v = buildLevel(d, w); log('mesh'); e.setLevel(v);
const fx = new Fx(e.fx, e.fxU); fx.setStatics(d.lights, d.beams); e.autoScale = false;
const type = q.get('room') ?? 'arena'; const r = d.rooms.find((o) => o.type === type) ?? d.rooms[0];
const cam = { x: r.type === 'arena' ? CENTER + 13 : (r.x0 + 0.9) * 2, z: r.type === 'arena' ? CENTER + 1 : (r.z0 + 0.9) * 2, y: 0, yaw: 0, pitch: -0.03 };
const look = (tx: number, tz: number) => { cam.yaw = Math.atan2(-(tx - cam.x), -(tz - cam.z)); }; look(r.cx, r.cz);
const list = (q.get('models') ?? '').split(',').filter(Boolean); const mats: THREE.Mesh[] = [];
list.forEach((n, i) => { const m = new THREE.Mesh(geo(n), modelMaterial('rigid')); const a = cam.yaw, s = +(q.get('gap') ?? 1.1), o = (i - (list.length - 1) / 2) * s, dist = +(q.get('dist') ?? 3); const x = cam.x - Math.sin(a) * dist + Math.cos(a) * o, z = cam.z - Math.cos(a) * dist - Math.sin(a) * o; m.position.set(x, w.floorAt(x, z) + +(q.get('lift') ?? 0), z); m.rotation.y = a + Math.PI + +(q.get('turn') ?? 0.35); m.scale.setScalar(+(q.get('ms') ?? 1)); m.userData = { shadow: true, on: true, pos: m.position }; e.scene.add(m); e.casters.push(m); mats.push(m); });
void shadowMaterial;
// actors=kind:act:t:ex:speed:tier,... poses characters in front of the camera
const actors: { a: Actor | MimicActor | CenserActor; s: State; sp: number; hold: boolean }[] = []; const setActors = (txt: string, o?: string) => { if (o) q = new URLSearchParams(o); for (const o of actors) o.a.dispose(); actors.length = 0; const l = txt.split(',').filter(Boolean); l.forEach((n, i) => { const [kind, act, t, ex, sp, tier] = n.split(':'); const ci = CLASS_IDS.indexOf(kind as never), k = ci >= 0 ? ci : 16 + MONSTER_KINDS.indexOf(kind as never); const a = cam.yaw, g = +(q.get('gap') ?? 1.3), o = (i - (l.length - 1) / 2) * g, dist = +(q.get('dist') ?? 3.4), x = cam.x - Math.sin(a) * dist + Math.cos(a) * o, z = cam.z - Math.cos(a) * dist - Math.sin(a) * o, yaw = a + Math.PI + +(q.get('turn') ?? 0.5), v = +(sp ?? 0); const s: State = { x, y: w.floorAt(x, z), z, yaw, pitch: +(q.get('pitch') ?? 0), act: +(act ?? 0), t: +(t ?? 0), ex: +(ex ?? 0), hp: 1, f: 1, vx: -Math.sin(yaw) * v, vz: -Math.cos(yaw) * v, vy: 0 }; const ac = kind === 'mimic' ? new MimicActor(e, i, k, s) : kind === 'censer' ? new CenserActor(e, i, k, s) : new Actor(e, i, k, +(tier ?? 0), s); actors.push({ a: ac, s, sp: v, hold: t !== undefined && t !== '' }); }); }; setActors(q.get('actors') ?? '');
const vm = new ViewModel(e.scene), vs = { act: 0, t: 0, ex: 0, speed: 0, ground: true, vy: 0, yaw: 0, pitch: 0, sneak: false, pinch: 0, hold: false }; if (q.get('vm')) { const [c, act, t, ex, sp] = q.get('vm')!.split(':'); vm.equip(c as never, +(q.get('tier') ?? 0)); Object.assign(vs, { act: +(act ?? 0), t: +(t ?? 0), ex: +(ex ?? 0), speed: +(sp ?? 0), hold: true }); }
let last = performance.now(), n = 0, acc = 0;
const vis = new Uint8Array(64 * 64); let vk = -1;
const frame = (dt: number) => {
  const y = w.floorAt(cam.x, cam.z); const by = y > 20 || y < -5 ? 1.7 : y + 1.66 + cam.y; e.cam.position.set(cam.x, by, cam.z); e.cam.rotation.set(cam.pitch, cam.yaw, 0, 'YXZ');
  const k = Math.floor(cam.z / 2) * 64 + Math.floor(cam.x / 2); if (k !== vk) { vk = k; visibleCells(d, cam.x, cam.z, vis); e.levelVisible = vis; }
  e.lantern.x = cam.x + Math.cos(cam.yaw) * 0.35 - Math.sin(cam.yaw) * 0.25; e.lantern.z = cam.z - Math.sin(cam.yaw) * 0.35 - Math.cos(cam.yaw) * 0.25; e.lantern.y = by - 0.35;
  if (q.get('vm')) { e.cam.updateMatrixWorld(); vs.yaw = cam.yaw; vs.pitch = cam.pitch; vm.update(dt, vs, e.cam); }
  for (const o of actors) { if (!o.hold) o.s.t += dt; o.a.update(dt, (x, z) => w.floorAt(x, z), 3); }
  fx.update(dt); e.render(dt);
};
(window as never as { lab: unknown }).lab = { e, d, w, v, fx, cam, look, frame, r, mats, actors, setActors, vm, vs, step: (k = 30) => { for (let i = 0; i < k; i++) frame(1 / 60); e.r.getContext().finish(); return e.stats; }, bench: () => { const gl = e.r.getContext(); const a = performance.now(); for (let i = 0; i < 40; i++) { frame(1 / 60); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return ((performance.now() - a) / 40).toFixed(2) + ' ms'; } };
const loop = (t: number) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; frame(dt); acc += dt; if (++n % 60 === 0) { document.title = `${(60 / acc).toFixed(0)} fps ${e.stats.draws} draws ${(e.stats.tris / 1000) | 0}k`; acc = 0; } requestAnimationFrame(loop); };
requestAnimationFrame(loop); log('ready');
