/** What the player sees of themselves: two hands, two sleeves and whatever they hold, driven by the same choreography as the bodies. */
import * as THREE from 'three';
import { A, ClassId } from '../../shared/defs';
import { clamp, clamp01, damp, lerp } from '../../shared/math';
import { geo } from '../render/assets';
import { modelMaterial } from '../render/shading';
import { HELD, LEN, PALM, bowString, gripQ, setString } from './actor';
import { Body, STYLE_OF, classPose, newBody, toView } from './poses';

const V = THREE.Vector3, Q = THREE.Quaternion, AX = new V(1, 0, 0), AZ = new V(0, 0, 1), ONE = new V(1, 1, 1);
const m4 = new THREE.Matrix4(), root = new THREE.Matrix4(), v0 = new V(), v1 = new V(), v2 = new V(), q0 = new Q(), q1 = new Q(), q2 = new Q(), e0 = new THREE.Euler();
export interface ViewIn { act: number; t: number; ex: number; speed: number; ground: boolean; vy: number; yaw: number; pitch: number; sneak: boolean; pinch: number }

/** the same motion, reframed so that it reads from behind the eyes and leaves the middle of the screen clear */
function reframe(o: Body, st: string, act: number, t: number) {
  if (st === 'sword') { if (act === A.BLOCK) { o.L.p.set(-0.17, -0.3, -0.52); o.L.q.setFromEuler(e0.set(-0.1, 0.12, 0.05)); o.R.p.x += 0.05; o.R.p.y -= 0.12; } else if (act !== A.Q && act !== A.E) { o.L.p.x -= 0.2; o.L.p.y -= 0.27; o.L.p.z -= 0.1; o.L.q.multiply(q2.setFromEuler(e0.set(-0.2, 0.42, 0.24))); if (act === A.NONE) { o.R.p.x += 0.045; o.R.p.y -= 0.045; o.R.q.premultiply(q2.setFromEuler(e0.set(-0.06, 0, -0.1))); } } }
  else if (st === 'staff') { const k = act === A.NONE || act === A.DASH || act === A.DRINK ? 1 : 0.55; o.R.p.y -= 0.24 * k; o.R.p.z -= 0.12 * k; o.R.p.x += 0.03; o.R.q.premultiply(q2.setFromEuler(e0.set(-0.42 * k, 0, 0.17 * k))); }
  else if (st === 'bow' && o.draw > 0) { const d = o.draw * 0.62; o.draw = d; o.L.p.set(0.02, -0.12, -0.66); o.L.q.setFromEuler(e0.set(0.03, 0.05, -0.62)); o.R.p.set(0, 0, 0.17 + 0.42 * d).applyQuaternion(o.L.q).add(o.L.p); o.R.q.copy(o.L.q); }
  else if (st === 'axe') { o.R.p.y -= 0.03; }
  void t;
}

export class ViewModel {
  mat = modelMaterial('vm'); group = new THREE.Group(); tip = new V(); hilt = new V(); tipL = new V(); hiltL = new V(); hand = new V(); cls: ClassId = 'warden'; stop = 0; /** how much blood is on the blade, 0..1 */ gore = 0; pose: Body = newBody(); swayX = 0; swayY = 0; use: string | null = null; visible = true; private fov = 78;
  private hands: THREE.Mesh[] = []; private arms: THREE.Mesh[] = []; private items: (THREE.Mesh | null)[] = [null, null]; private extra: THREE.Mesh | null = null; private extraName = ''; private arrow: THREE.Mesh | null = null; private str: THREE.Mesh[] = [];
  private p = [new V(), new V()]; private q = [new Q(), new Q()]; private first = true; private clock = 0; private phase = 0; private bob = 0; private yaw = 0; private pitch = 0; private dip = 0; private dipV = 0; private raise = 0; private lt = 0; private lact = -1; private kx = 0; private kz = 0; private kvx = 0; private kvz = 0; private roll = 0; private low = 0;
  constructor(scene: THREE.Scene) { scene.add(this.group); }
  private mesh(name: string, parent: THREE.Object3D = this.group) { const m = new THREE.Mesh(geo(name), this.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = -1; parent.add(m); return m; }
  equip(cls: ClassId, tier: number) {
    this.group.clear(); this.cls = cls; this.hands = [this.mesh('fph_' + cls), this.mesh('fph_' + cls)]; this.arms = [this.mesh('fpa_' + cls), this.mesh('fpa_' + cls)]; this.items = [null, null]; this.extra = null; this.extraName = ''; this.arrow = null; this.str = [];
    const st = STYLE_OF[cls]; if (st === 'sword') { this.items[1] = this.mesh(`it_sword_${tier}`); this.items[0] = this.mesh(`it_shield_${tier ? 1 : 0}`); } else if (st === 'dagger') { this.items[1] = this.mesh(`it_dagger_${tier}`); this.items[0] = this.mesh(`it_dagger_${tier}`); }
    else if (st === 'bow') { this.items[0] = this.mesh(`it_bow_${tier}`); this.arrow = this.mesh('it_arrow'); for (let i = 0; i < 2; i++) { const s = new THREE.Mesh(bowString(), this.mat); s.frustumCulled = false; this.items[0].add(s); this.str.push(s); } } else this.items[1] = this.mesh(`it_${st}_${tier}`);
    this.first = true; this.raise = 1;
  }
  land(v: number) { this.dipV -= clamp(v, 0, 14) * 0.09; }
  /** the weapon jolts when it bites; `k` is about 0..1 */
  stain(k: number) { this.gore = Math.min(1, this.gore + k); }
  jolt(k: number, side = 0) { this.kvz += k * 2.2; this.kvx += side * k * 1.6; }

  update(dt: number, i: ViewIn, cam: THREE.PerspectiveCamera) {
    this.group.visible = this.visible; if (!this.hands.length) return; this.gore = Math.max(0, this.gore - dt * 0.022); this.mat.uniforms.uGore.value = this.gore; const first = this.first; this.first = false; this.fov = cam.fov; const o = this.pose, st = STYLE_OF[this.cls];
    // hit-stop: time inside the hands freezes for a few frames, the world goes on
    let t = i.t; if (this.stop > 0) { this.stop -= dt; if (this.lact === i.act) t = this.lt; } this.lt = t; this.lact = i.act; const ad = this.stop > 0 ? dt * 0.08 : dt;
    this.clock += dt; const run = i.ground ? clamp01((i.speed - 0.4) / 4.2) : 0; const heavy = i.act === A.NONE ? clamp01((i.speed - 4.4) / 1.2) * 0.4 : 0; classPose(o, this.cls, i.act, t, i.ex, heavy, this.clock); reframe(o, st, i.act, t);
    const rate = first ? 1 : 1 - Math.exp(-Math.min(o.rate * 1.12, 64) * ad);
    this.phase += dt * i.speed * 0.29; this.bob = damp(this.bob, run * (i.act === A.NONE ? 1 : 0.45), 8, dt); const ph = this.phase * Math.PI * 2;
    // the hands trail behind the eyes a little
    const dy = clamp(((i.yaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.4, 0.4), dp = clamp(i.pitch - this.pitch, -0.3, 0.3); this.yaw = i.yaw; this.pitch = i.pitch; if (first) { this.swayX = this.swayY = 0; } else { this.swayX = clamp(this.swayX * Math.exp(-11 * dt) + dy * 0.42, -0.11, 0.11); this.swayY = clamp(this.swayY * Math.exp(-11 * dt) - dp * 0.42, -0.1, 0.1); }
    this.dipV += (-this.dip * 150 - this.dipV * 15) * dt; this.dip += this.dipV * dt; this.kvx += (-this.kx * 260 - this.kvx * 20) * dt; this.kvz += (-this.kz * 260 - this.kvz * 20) * dt; this.kx += this.kvx * dt; this.kz += this.kvz * dt; this.raise = damp(this.raise, 0, 6, dt); this.low = damp(this.low, i.pinch, 10, dt); this.roll = damp(this.roll, o.twist * 0.05, 14, ad);
    const bx = Math.sin(ph) * 0.013 * this.bob, by = -Math.abs(Math.cos(ph)) * 0.017 * this.bob + Math.sin(this.clock * 1.5) * 0.003;
    root.compose(v0.set(bx + this.swayX * 0.5 + this.kx * 0.12, by + this.swayY * 0.45 + this.dip * 0.5 - clamp(i.vy * 0.004, -0.04, 0.03) - this.raise * 0.5 - this.low * 0.1, this.kz * 0.1 + this.low * 0.16), q0.setFromEuler(e0.set(-this.swayY * 0.7 - this.low * 0.35 + this.dip * 0.25, this.swayX * 0.9, this.roll - this.swayX * 0.6 + Math.sin(ph) * 0.012 * this.bob)), ONE).premultiply(cam.matrixWorld);
    const kf = Math.tan((cam.fov * Math.PI) / 360) / Math.tan((56 * Math.PI) / 360);
    const toWorld = (v: THREE.Vector3, out: THREE.Vector3) => { out.copy(v).applyMatrix4(root).applyMatrix4(cam.matrixWorldInverse); out.x *= kf; out.y *= kf; return out.applyMatrix4(cam.matrixWorld); };
    const drinking = i.act === A.DRINK && !!this.use, want = drinking && i.t < 0.6 ? this.use! : ''; if (want !== this.extraName) { this.extraName = want; if (this.extra) this.group.remove(this.extra); this.extra = want ? this.mesh(want) : null; }
    for (let k = 0; k < 2; k++) {
      const right = k === 1, h = right ? o.R : o.L, g = right ? o.gR : o.gL, sd = right ? 1 : -1; toView(h.p, st, v0); if (st === 'staff' && !right && i.act === A.NONE) { v0.y -= 0.1; }
      if (st === 'axe' && o.spinV > 0) v0.x += 0.05; q0.copy(h.q).multiply(gripQ(right, g)); if (first) { this.p[k].copy(v0); this.q[k].copy(q0); } else { this.p[k].lerp(v0, rate); this.q[k].slerp(q0, rate); }
      const grip = this.p[k], f = this.q[k], wrist = v1.set(0, 0, PALM).applyQuaternion(f).add(grip);
      m4.compose(wrist, f, v2.set(right ? 1 : -1, 1, 1)); this.hands[k].matrix.multiplyMatrices(root, m4);
      // the sleeve runs from the wrist towards an elbow that stays low at the side
      v0.set(sd * (st === 'bow' && !right ? 0.42 : 0.4), -0.6, lerp(0.06, 0.2, clamp01(-grip.z - 0.3))).sub(wrist).normalize(); q1.setFromUnitVectors(AZ, v0); m4.compose(wrist, q1, v2.set(right ? 1 : -1, 1, 1)); this.arms[k].matrix.multiplyMatrices(root, m4);
      const it = this.items[k]; if (it) { q1.copy(f).multiply(HELD[g === 2 ? 0 : g]); v0.copy(grip); if (st === 'sword' && !right) v0.add(v2.set(0, 0, -0.05).applyQuaternion(f)); m4.compose(v0, q1, ONE); it.matrix.multiplyMatrices(root, m4); it.visible = !(drinking && !right && i.t < 0.62); const len = LEN[this.cls]; const a = right ? this.tip : this.tipL, b = right ? this.hilt : this.hiltL; toWorld(v2.set(0, len, 0).applyQuaternion(q1).add(v0), a); toWorld(v2.set(0, len * 0.3, 0).applyQuaternion(q1).add(v0), b); }
      if (!right) { toWorld(grip, this.hand); if (this.extra) { v0.copy(grip).add(v2.set(0, -0.09, 0).applyQuaternion(f)); m4.compose(v0, f, ONE); this.extra.matrix.multiplyMatrices(root, m4); } }
    }
    if (this.arrow && this.items[0]) { const d = o.draw, nock = d > 0.01; this.arrow.visible = nock; setString(this.str[0], this.str[1], d); if (nock) { m4.compose(v0.set(0.012, 0.012, 0.1 + 0.42 * d - 0.363), q2.setFromAxisAngle(AX, -Math.PI / 2), ONE); this.arrow.matrix.multiplyMatrices(this.items[0].matrix, m4); } }
    for (const m of this.group.children) m.matrixWorldNeedsUpdate = true;
  }
}
