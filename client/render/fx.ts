import * as THREE from 'three';
import type { Beam, Light } from '../../shared/dungeon';
import { MAX_L, U } from './shading';

type RGB = [number, number, number];
/** particle looks: 0 glow, 1 smoke, 2 spark streak, 3 blood drop, 4 flame, 5 shard, 6 ring, 7 rune */
export interface Puff { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; size: number; grow?: number; life: number; c: RGB; a?: number; kind?: number; g?: number; drag?: number; add?: number; floor?: number; spin?: number; fadeIn?: number }

const MAXP = 5000;
const SOFT = /* glsl */ `uniform sampler2D uDepth; uniform vec2 uNF, uRes; float lin(float d){ return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); } float soft(float vz, float k){ float s = lin(texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r); return clamp((s - vz) * k, 0., 1.); }\n`;
const FRAG = 'precision highp float; precision highp int; precision highp sampler3D; layout(location = 0) out vec4 o; uniform sampler3D uNoise; uniform float uTime;\n';
type FU = Record<string, THREE.IUniform>;
const blend = (m: THREE.ShaderMaterial) => { m.transparent = true; m.depthTest = false; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.side = THREE.DoubleSide; return m; };

export class Fx {
  scene: THREE.Scene; private n = 0; private P = new Float32Array(MAXP * 16); private geo: THREE.InstancedBufferGeometry; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute;
  private flames: THREE.Mesh | null = null; private beams: THREE.Mesh | null = null; private statics = new THREE.Group();
  ground: GroundFx; trails: Trail[] = []; private u: FU;
  /** optional hook so droplets can leave stains */
  onLand: ((x: number, y: number, z: number, s: number) => void) | null = null;

  private mesh!: THREE.Mesh;
  constructor(scene: THREE.Scene, fxU: FU) {
    this.scene = scene; this.u = { ...fxU, uNoise: U.uNoise, uTime: U.uTime, uVolA: U.uVolA, uVolMin: U.uVolMin, uVolInv: U.uVolInv, uCam: U.uCam, uLP: U.uLP, uLC: U.uLC };
    const g = (this.geo = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n: string) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); return q; };
    this.a = at('ia'); this.b = at('ib'); this.c = at('ic');
    const m = blend(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u,
      vertexShader: `precision highp sampler3D; in vec4 ia; in vec4 ib; in vec4 ic; out vec2 vQ; out vec4 vC; flat out vec4 vK; out float vZ; uniform sampler3D uVolA; uniform vec3 uVolMin, uVolInv; uniform vec4 uLP[${MAX_L}], uLC[${MAX_L}];
        // the lantern and passing flashes; still lights are already in the volume
        vec3 near(vec3 p){ vec3 c = vec3(0.); for (int i = 0; i < ${MAX_L}; i++) { if (i > 0 && uLC[i].w >= 0.) continue; vec3 d = uLP[i].xyz - p; float d2 = dot(d, d), x = d2 / (uLP[i].w * uLP[i].w); if (x < 1.) c += uLC[i].rgb * (1. - x) * (1. - x) / (d2 + 2.4); } return c; }
        void main(){ float kind = floor(ib.w); float seed = fract(ib.w); vec4 v = viewMatrix * vec4(ia.xyz, 1.); vec2 q = position.xy; vec2 s = vec2(ia.w);
          if (kind == 2. || kind == 3.) { vec2 d = (mat3(viewMatrix) * ib.xyz).xy; float l = length(d); vec2 t = l > .001 ? d / l : vec2(0., 1.); float k = 1. + min(l * (kind == 2. ? .55 : .3), 7.); v.xy += (t * q.y * k + vec2(-t.y, t.x) * q.x) * s; }
          else if (kind == 6. || kind == 7.) { v = viewMatrix * vec4(ia.xyz + vec3(q.x, 0., q.y) * s.x, 1.); }
          else { float a = seed * 6.28 + ib.x; float c = cos(a), n = sin(a); if (kind == 4.) { c = 1.; n = 0.; } v.xy += mat2(c, n, -n, c) * q * s; }
          vQ = q; vK = vec4(kind, seed, ic.w, ib.y); vC = vec4(ic.rgb, 1.); if (kind == 1. || kind == 3. || kind == 5.) { vec3 E = texture(uVolA, (ia.xyz - uVolMin) * uVolInv).rgb; if (kind != 1. || ib.z < .5) vC.rgb *= E * 2.4 + near(ia.xyz) * (kind == 1. ? .2 : .45) + .035; } vZ = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: FRAG + SOFT + `in vec2 vQ; in vec4 vC; flat in vec4 vK; in float vZ; void main(){ float r = length(vQ), k = vK.x, al = vK.z; vec3 c = vC.rgb; float a;
        if (k == 0.) { a = pow(max(1. - r, 0.), 2.2) * al; o = vec4(c * a, 0.); }
        else if (k == 1.) { float n = texture(uNoise, vec3(vQ * .32 + vK.y * 7., uTime * .09 + vK.y * 3.)).r; a = smoothstep(1., .15, r + (n - .5) * .9) * al; o = vec4(c * a, a); }
        else if (k == 2.) { a = pow(max(1. - r, 0.), 1.2) * al; o = vec4(c * a * 2.4, 0.); }
        else if (k == 3.) { a = smoothstep(1., .55, r) * al * smoothstep(.35, 1.3, vZ); o = vec4(c * a, a); }
        else if (k == 4.) { vec2 p = vQ; float y = p.y * .5 + .5; float n = texture(uNoise, vec3(p.x * .5 + vK.y * 5., y * .7 - uTime * 1.25, vK.y * 9. + uTime * .2)).g, n2 = texture(uNoise, vec3(p.x * 1.1, y * 1.5 - uTime * 2.1, vK.y * 3.)).r; p.x += (n - .5) * y * 1.5 + (n2 - .5) * y * .5; float w = mix(.52, .04, pow(y, .85)) * smoothstep(-.02, .16, y); float f = smoothstep(w, w * .15, abs(p.x)) * smoothstep(1., .55, y + (n2 - .5) * .5); vec3 h = mix(vec3(3.2, .55, .05), vec3(6., 3.4, 1.05), smoothstep(.35, 1., f) * (1. - y * .7)); a = f * al; o = vec4(h * c * a, a * .15); }
        else if (k == 5.) { float s = vK.y, d = max(abs(vQ.x) * (1.2 + s) + vQ.y * (s - .3), max(abs(vQ.y) * (1. + s * .6), abs(vQ.x * .7 - vQ.y * .8) + s * .2)); a = step(d, .8) * smoothstep(.3, .8, vZ) * al; float fc = vQ.x * (s - .5) * 2. + vQ.y * .7; o = vec4(c * (fc > .08 ? 1.25 : .55) * (.8 + s * .4) * a, a); }
        else { float an = atan(vQ.y, vQ.x) * .1592, n = texture(uNoise, vec3(abs(an) * 3., r * .5, vK.y * 5.)).r, n2 = texture(uNoise, vec3(vQ * 1.6, vK.y * 3.)).g; float b = k == 6. ? smoothstep(.055, 0., abs(r - .9 - (n - .5) * .05)) * (.35 + n2 * 1.3) + .3 * pow(clamp(r / .9, 0., 1.), 5.) * step(r, .9) * smoothstep(.3, .75, n * .5 + n2 * .55) : 0.; a = b * al; o = vec4(c * a * 1.7, 0.); }
        if (k == 1.) o *= smoothstep(.15, .9, vZ); o *= soft(vZ, k == 1. ? 1.6 : 6.); if (o.a + o.r + o.g + o.b < .002) discard; }` }));
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; this.mesh = mesh; scene.add(mesh); scene.add(this.statics); this.ground = new GroundFx(scene, this.u);
  }

  emit(p: Puff) {
    if (this.n >= MAXP) return; const i = this.n++ * 16, P = this.P;
    P[i] = p.x; P[i + 1] = p.y; P[i + 2] = p.z; P[i + 3] = p.vx ?? 0; P[i + 4] = p.vy ?? 0; P[i + 5] = p.vz ?? 0; P[i + 6] = p.size; P[i + 7] = p.grow ?? 0; P[i + 8] = p.life; P[i + 9] = p.life; P[i + 10] = p.c[0]; P[i + 11] = p.c[1]; P[i + 12] = p.c[2]; P[i + 13] = p.a ?? 1;
    P[i + 14] = (p.kind ?? 0) + Math.random() * 0.98; P[i + 15] = this.pack(p.g ?? 0, p.drag ?? 0, p.floor);
  }
  // gravity, drag and a floor flag share one float: g in [-32, 31.75], drag in [0, 15.75]
  private floors = new Map<number, number>();
  private pack(g: number, drag: number, floor?: number) { const a = Math.round((Math.max(-32, Math.min(31.75, g)) + 32) * 4), b = Math.round(Math.min(15.75, drag) * 4); let f = 0; if (floor !== undefined) { f = Math.round((floor + 20) * 16) + 1; } return a + b * 256 + f * 16384; }
  update(dt: number) {
    const P = this.P, A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array; let w = 0;
    for (let r = 0; r < this.n; r++) {
      const i = r * 16; const life = P[i + 9] - dt; if (life <= 0) continue; const q = P[i + 15], g = (q % 256) / 4 - 32, dr = (Math.floor(q / 256) % 64) / 4, fl = Math.floor(q / 16384), k = Math.exp(-dr * dt);
      let vx = P[i + 3] * k, vy = P[i + 4] * k - g * dt, vz = P[i + 5] * k, y = P[i + 1] + vy * dt, lf = life; const x = P[i] + vx * dt, z = P[i + 2] + vz * dt, kind = Math.floor(P[i + 14]);
      if (fl > 0) { const f = (fl - 1) / 16 - 20; if (y < f + 0.02) { y = f + 0.02; if (kind === 3) { if (this.onLand && Math.random() < 0.55) this.onLand(x, f, z, P[i + 6] * 5); continue; } vy = -vy * 0.32; vx *= 0.6; vz *= 0.6; } }
      const j = w * 16; if (j !== i) for (let e = 6; e < 16; e++) P[j + e] = P[i + e]; P[j] = x; P[j + 1] = y; P[j + 2] = z; P[j + 3] = vx; P[j + 4] = vy; P[j + 5] = vz; P[j + 9] = lf; P[j + 6] = Math.max(0.001, P[i + 6] + P[i + 7] * dt);
      const t = lf / P[j + 8], o = w * 4; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = P[j + 6]; if (kind === 2 || kind === 3) { B[o] = vx; B[o + 1] = vy; B[o + 2] = vz; } else { B[o] = (1 - t) * 1.2; B[o + 1] = t; B[o + 2] = kind === 1 && P[j + 10] > 1 ? 1 : 0; } B[o + 3] = P[j + 14];
      C[o] = P[j + 10]; C[o + 1] = P[j + 11]; C[o + 2] = P[j + 12]; C[o + 3] = P[j + 13] * (kind === 1 ? Math.min(1, (1 - t) * 6) * t : kind === 5 ? Math.min(1, t * 4) : Math.min(1, t * 1.6)); w++;
    }
    this.n = w; this.geo.instanceCount = w; for (const e of [this.a, this.b, this.c]) { e.clearUpdateRanges(); e.addUpdateRange(0, w * 4); e.needsUpdate = true; }
    for (const t of [...this.trails]) { t.update(dt); if (t.auto && t.empty) this.dropTrail(t); } this.ground.update(dt);
  }
  clear() { this.n = 0; this.ground.clear(); this.dropStatics(); for (const t of [...this.trails]) this.dropTrail(t); }
  private dropStatics() { for (const o of this.statics.children) (o as THREE.Mesh).geometry?.dispose(); this.statics.clear(); }
  /** frees the buffers; materials stay out of it on purpose, because dropping the last one would throw away its compiled program and the next match would stutter */
  dispose() { this.clear(); this.geo.dispose(); this.scene.remove(this.mesh, this.statics); this.ground.dispose(this.scene); }

  /** torch flames, candle tips and moonbeams that never move */
  setStatics(lights: Light[], beams: Beam[]) {
    this.dropStatics(); const fl = lights.filter((l) => l.flame > 0);
    if (fl.length) {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const a = new Float32Array(fl.length * 4), b = new Float32Array(fl.length); fl.forEach((l, i) => { const s = l.kind === 'torch' ? 0.62 : l.kind === 'brazier' ? 1.15 : 0.13; a.set([l.x, l.y - (l.kind === 'torch' ? 0.16 : l.kind === 'brazier' ? 0.6 : 0.16), l.z, s], i * 4); b[i] = (i * 0.618) % 1; }); g.setAttribute('ia', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('is', new THREE.InstancedBufferAttribute(b, 1)); g.instanceCount = fl.length;
      const m = blend(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: `in vec4 ia; in float is; out vec2 vQ; flat out float vS; flat out float vH; out float vZ; uniform vec3 uCam; void main(){ vec3 d = uCam - ia.xyz; vec3 r = normalize(vec3(d.z, 0., -d.x)); vec3 w = ia.xyz + r * position.x * ia.w * .55 + vec3(0., position.y * ia.w * 1.25, 0.); vec4 v = viewMatrix * vec4(w, 1.); vQ = vec2(position.x, position.y); vS = is; vH = ia.w; vZ = -v.z; gl_Position = projectionMatrix * v; }`,
        fragmentShader: FRAG + SOFT + `in vec2 vQ; flat in float vS; flat in float vH; in float vZ; void main(){ float y = vQ.y; vec2 p = vQ; float t = uTime * (vH < .2 ? .6 : 1.); float n = texture(uNoise, vec3(p.x * .35 + vS * 5., y * .55 - t * .95, vS * 9. + t * .15)).g, n2 = texture(uNoise, vec3(p.x * .9 + vS, y * 1.3 - t * 1.7, vS * 3.)).r, n3 = texture(uNoise, vec3(p.x * 2., y * 2.6 - t * 2.6, vS * 7.)).g;
          float am = vH < .2 ? .35 : 1.; p.x += ((n - .5) * 1.9 + (n2 - .5) * .9) * y * am; float w = .62 * pow(max(1. - y, 0.), .75) * smoothstep(-.03, .22, y); float f = 1. - smoothstep(0., max(w, .001), abs(p.x)); f = f * smoothstep(1., .3, y + (n3 - .5) * .75 * am); float core = smoothstep(.35, .95, f) * (1. - y * .85);
          vec3 c = mix(vec3(2.6, .32, .02), vec3(5.5, 2.1, .32), smoothstep(.1, .55, f)); c = mix(c, vec3(8., 5.6, 2.5), core); float a = smoothstep(.02, .3, f); float base = smoothstep(.16, .0, y) * smoothstep(.5, .0, abs(vQ.x)); c += vec3(.1, .25, .9) * base * .5; a *= soft(vZ, 8.); if (a < .004) discard; o = vec4(c * a, a * .25); }` }));
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; this.statics.add(mesh); this.flames = mesh;
    }
    for (const b of beams) {
      const d = new THREE.Vector3(b.dx, b.dy, b.dz).normalize(), g = new THREE.CylinderGeometry(b.w * 0.8, b.w * 1.25, b.len, 28, 1, true); g.translate(0, -b.len / 2, 0);
      const m = blend(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: `out vec3 vP; out vec3 vN; out float vY; out float vZ; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vY = uv.y; vec4 v = viewMatrix * w; vZ = -v.z; gl_Position = projectionMatrix * v; }`,
        fragmentShader: FRAG + SOFT + `in vec3 vP; in vec3 vN; in float vY; in float vZ; uniform vec3 uCam; void main(){ vec3 V = normalize(uCam - vP); float f = abs(dot(normalize(vN), V)); float a = smoothstep(.0, .85, f); a *= a; float n = texture(uNoise, vP * vec3(.22, .05, .22) + vec3(uTime * .01)).r; float d = texture(uNoise, vP * .5 + vec3(0., uTime * .02, 0.)).g; a *= smoothstep(0., .4, vY) * (.35 + n * .9) * (.7 + .5 * d); a *= soft(vZ, .8) * smoothstep(.6, 3.5, vZ); o = vec4(vec3(.32, .5, 1.) * a * .16, 0.); }` }));
      const mesh = new THREE.Mesh(g, m); mesh.position.set(b.x, b.y, b.z); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d); mesh.renderOrder = 2; this.statics.add(mesh);
    }
  }
  /** a thin column of light over a precious thing */
  pillar(c: RGB, h: number, w: number): THREE.Mesh {
    const g = new THREE.CylinderGeometry(w * 0.55, w, h, 18, 1, true); g.translate(0, h / 2, 0);
    const m = blend(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...this.u, uC: { value: new THREE.Vector3(...c) }, uK: { value: 0 } } as never, vertexShader: `out vec3 vP; out vec3 vN; out float vY; out float vZ; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vY = uv.y; vec4 v = viewMatrix * w; vZ = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: FRAG + SOFT + `in vec3 vP; in vec3 vN; in float vY; in float vZ; uniform vec3 uCam, uC; uniform float uK; void main(){ vec3 V = uCam - vP; V.y = 0.; float f = abs(dot(normalize(vN), normalize(V))); float a = f * f * f; float n = texture(uNoise, vec3(vP.x * .8, vP.y * .35 - uTime * .22, vP.z * .8)).r; a *= (.45 + n * 1.1) * pow(1. - vY, 1.6) * smoothstep(0., .04, vY + .02); a *= soft(vZ, 3.) * smoothstep(.5, 2.2, vZ) * uK; o = vec4(uC * a, 0.); }` }));
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.frustumCulled = false; this.scene.add(mesh); return mesh;
  }
  dropPillar(m: THREE.Mesh) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  trail(c: RGB, life = 0.16) { const t = new Trail(this.u, c, life); this.trails.push(t); this.scene.add(t.mesh); return t; }
  /** a ribbon through fixed points that fades by itself: lightning, chains of light */
  arc(p: number[][], c: RGB, w: number, life: number) { const t = this.trail(c, life); t.auto = true; for (const [x, y, z] of p) t.push(x, y - w, z, x, y + w, z); return t; }
  dropTrail(t: Trail) { this.trails = this.trails.filter((e) => e !== t); this.scene.remove(t.mesh); t.mesh.geometry.dispose(); }

  // ---------------------------------------------------------------- recipes
  blood(x: number, y: number, z: number, dx: number, dz: number, n: number, floor: number, c: RGB = [0.26, 0.007, 0.006]) {
    for (let i = 0; i < n * 1.6; i++) { const s = 1.5 + Math.random() * 4.2; this.emit({ x, y, z, vx: dx * s + (Math.random() - 0.5) * 3, vy: 0.6 + Math.random() * 3.6, vz: dz * s + (Math.random() - 0.5) * 3, size: 0.006 + Math.random() ** 2 * 0.02, life: 1.4, c, kind: 3, g: 13, drag: 0.4, floor }); }
    for (let i = 0; i < Math.min(5, n / 4); i++) this.emit({ x: x + dx * 0.1, y, z: z + dz * 0.1, vx: dx * 1.1 + (Math.random() - 0.5), vy: 0.35, vz: dz * 1.1 + (Math.random() - 0.5), size: 0.13, grow: 0.75, life: 0.42, c: [c[0] * 0.75, c[1], c[2]], a: 0.55, kind: 1, drag: 3 });
  }
  sparks(x: number, y: number, z: number, nx: number, nz: number, n: number, floor: number, c: RGB = [1, 0.62, 0.24]) { for (let i = 0; i < n; i++) { const s = 2 + Math.random() * 6; this.emit({ x, y, z, vx: nx * s + (Math.random() - 0.5) * 5, vy: Math.random() * 4.6 - 0.6, vz: nz * s + (Math.random() - 0.5) * 5, size: 0.011 + Math.random() * 0.012, life: 0.25 + Math.random() * 0.45, c, kind: 2, g: 11, drag: 1.2, floor }); } this.emit({ x, y, z, size: 0.42, grow: -1.8, life: 0.12, c: [c[0] * 2.2, c[1] * 2.2, c[2] * 2.2], kind: 0 }); }
  dust(x: number, y: number, z: number, n: number, s = 0.3, c: RGB = [0.22, 0.2, 0.18]) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; this.emit({ x: x + Math.cos(a) * 0.12, y: y + Math.random() * 0.12, z: z + Math.sin(a) * 0.12, vx: Math.cos(a) * s * 3, vy: 0.25 + Math.random() * 0.5, vz: Math.sin(a) * s * 3, size: s * (0.35 + Math.random() * 0.4), grow: s * 1.3, life: 0.7 + Math.random() * 0.7, c, a: 0.32, kind: 1, drag: 3.2 }); } }
  debris(x: number, y: number, z: number, n: number, floor: number, c: RGB) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 3.4; this.emit({ x, y: y + Math.random() * 0.5, z, vx: Math.cos(a) * s, vy: 1.6 + Math.random() * 3.4, vz: Math.sin(a) * s, size: 0.014 + Math.random() ** 2 * 0.05, life: 1.1 + Math.random() * 1.1, c, kind: 5, g: 13, drag: 0.4, floor }); } this.dust(x, y + 0.3, z, 7, 0.5); }
  fire(x: number, y: number, z: number, n: number, s: number, c: RGB = [1, 1, 1]) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * s; this.emit({ x: x + Math.cos(a) * r, y: y + Math.random() * s * 0.5, z: z + Math.sin(a) * r, vx: Math.cos(a) * s * 1.1, vy: 0.8 + Math.random() * 1.8, vz: Math.sin(a) * s * 1.1, size: s * (0.32 + Math.random() * 0.4), grow: -s * 0.3, life: 0.35 + Math.random() * 0.4, c, kind: 4, drag: 2.6 }); } }
  embers(x: number, y: number, z: number, n: number, s: number, c: RGB = [1, 0.4, 0.1]) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * s; this.emit({ x: x + Math.cos(a) * r, y: y + Math.random() * s, z: z + Math.sin(a) * r, vx: (Math.random() - 0.5) * 1.5, vy: 0.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 1.5, size: 0.011 + Math.random() * 0.014, life: 0.9 + Math.random() * 1.5, c: [c[0] * 2.4, c[1] * 2.4, c[2] * 2.4], kind: 0, g: -0.6, drag: 0.7 }); } }
  explosion(x: number, y: number, z: number, r: number, floor: number, c: RGB = [1, 0.5, 0.16]) {
    this.emit({ x, y, z, size: r * 0.9, grow: r * 3, life: 0.16, c: [c[0] * 5, c[1] * 5, c[2] * 5], kind: 0 }); this.fire(x, y, z, 22, r * 0.5, [c[0], c[1] * 1.6, c[2] * 3]); this.embers(x, y, z, 34, r * 0.6, c); this.sparks(x, y, z, 0, 0, 26, floor, c);
    for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28; this.emit({ x, y, z, vx: Math.cos(a) * r * 1.6, vy: 0.6 + Math.random() * 1.6, vz: Math.sin(a) * r * 1.6, size: r * 0.28, grow: r * 0.42, life: 1.2 + Math.random() * 0.8, c: [0.075, 0.066, 0.062], a: 0.6, kind: 1, drag: 2.6 }); }
    this.emit({ x, y: floor + 0.06, z, size: r * 0.3, grow: r * 3.4, life: 0.32, c, kind: 6, a: 0.8 });
  }
}

/** weapon ribbon: feed it the blade's hilt and tip every frame */
export class Trail {
  mesh: THREE.Mesh; private pts: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; t: number }[] = []; private pos = new Float32Array(192 * 6); private k = new Float32Array(192 * 4); on = false; auto = false;
  get empty() { return !this.pts.length; }
  constructor(u: FU, c: RGB, private life: number) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('k', new THREE.BufferAttribute(this.k, 2).setUsage(THREE.DynamicDrawUsage)); const ix: number[] = []; for (let i = 0; i < 191; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(ix);
    const m = blend(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...u, uC: { value: new THREE.Vector3(...c) } }, vertexShader: `in vec2 k; out vec2 vK; out float vZ; void main(){ vec4 v = viewMatrix * vec4(position, 1.); vK = k; vZ = -v.z; gl_Position = projectionMatrix * v; }`, fragmentShader: FRAG + SOFT + `in vec2 vK; in float vZ; uniform vec3 uC; void main(){ float y = vK.y, st = texture(uNoise, vec3(y * 1.7, vK.x * .1, .37)).r, st2 = texture(uNoise, vec3(y * 5.1, vK.x * .16, .71)).g; float a = pow(vK.x, 2.4) * smoothstep(.15, .85, y) * smoothstep(1., .8, y) * smoothstep(.32, .72, st * .6 + st2 * .5) * .42; a += pow(vK.x, 3.2) * smoothstep(.84, .95, y) * smoothstep(1., .95, y) * .5; a *= smoothstep(1., .86, vK.x) * .75 + .25; a *= soft(vZ, 12.) * smoothstep(.25, .7, vZ); o = vec4(uC * a, a * .1); }` }));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  color(c: RGB) { ((this.mesh.material as THREE.ShaderMaterial).uniforms.uC.value as THREE.Vector3).set(...c); }
  push(ax: number, ay: number, az: number, bx: number, by: number, bz: number) { this.pts.unshift({ ax, ay, az, bx, by, bz, t: this.life }); if (this.pts.length > 48) this.pts.pop(); }
  update(dt: number) { for (const p of this.pts) p.t -= dt; while (this.pts.length && this.pts[this.pts.length - 1].t <= 0) this.pts.pop(); const m = this.pts.length; this.mesh.visible = m > 1; if (m < 2) return;
    // a curve through the blade's positions, so a fast swing stays an arc at any frame rate
    const sub = m < 24 ? 8 : 4, n = Math.min(192, (m - 1) * sub + 1), cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i < n; i++) { const s = Math.min(m - 2, (i / sub) | 0), f = i / sub - s, p0 = this.pts[Math.max(0, s - 1)], p1 = this.pts[s], p2 = this.pts[s + 1], p3 = this.pts[Math.min(m - 1, s + 2)], o = i * 6, q = i * 4, t = Math.max(0, (p1.t + (p2.t - p1.t) * f) / this.life); this.pos[o] = cr(p0.ax, p1.ax, p2.ax, p3.ax, f); this.pos[o + 1] = cr(p0.ay, p1.ay, p2.ay, p3.ay, f); this.pos[o + 2] = cr(p0.az, p1.az, p2.az, p3.az, f); this.pos[o + 3] = cr(p0.bx, p1.bx, p2.bx, p3.bx, f); this.pos[o + 4] = cr(p0.by, p1.by, p2.by, p3.by, f); this.pos[o + 5] = cr(p0.bz, p1.bz, p2.bz, p3.bz, f); this.k[q] = t; this.k[q + 1] = 0; this.k[q + 2] = t; this.k[q + 3] = 1; } this.mesh.geometry.setDrawRange(0, (n - 1) * 6); this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.k.needsUpdate = true; }
}

/** flat things on the floor: 0 blood stain, 1 danger circle, 2 scorch, 3 fire patch, 4 rune circle, 5 portal swirl, 6 frost, 7 danger cone, 8 soft shadow, 9 loot glow, 10 danger lane, 11 danger sector, 12 black water, 13 line of fire, 14 acid; 7 and 10-13 keep their half-angle or half-width in the seed */
export interface Mark { kind: number; x: number; y: number; z: number; r: number; c: RGB; life: number; max: number; seed: number; rot: number; t: number; key?: number; age: number }
const MAXG = 420;
export class GroundFx {
  marks: Mark[] = []; private mesh: THREE.Mesh; private g: THREE.InstancedBufferGeometry; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute;
  constructor(scene: THREE.Scene, u: FU) {
    const g = (this.g = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    const at = (n: string) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(MAXG * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); return q; }; this.a = at('ia'); this.b = at('ib'); this.c = at('ic');
    const m = blend(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: `in vec4 ia; in vec4 ib; in vec4 ic; out vec2 vQ; out vec3 vP; flat out vec4 vB; flat out vec4 vC; out float vZ; void main(){ float c = cos(ib.w), s = sin(ib.w); vec2 q = mat2(c, s, -s, c) * position.xz; vP = ia.xyz + vec3(q.x, 0., q.y) * ia.w; vQ = position.xz; vB = ib; vC = ic; vec4 v = viewMatrix * vec4(vP, 1.); v.xyz *= .994; vZ = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: FRAG + SOFT + `in vec2 vQ; in vec3 vP; flat in vec4 vB; flat in vec4 vC; in float vZ; uniform sampler3D uVolA; uniform vec3 uVolMin, uVolInv; float seg(float a, float n, float w){ return smoothstep(w, w * .5, abs(fract(a * n) - .5)); }
        void main(){ float z = lin(texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r); if (vZ > z + .05 + vZ * .004) discard; float k = vB.x, sd = vB.y, t = vB.z, r = length(vQ), an = atan(vQ.y, vQ.x) / 6.2832 + .5; vec3 c = vC.rgb; float al = vC.a; float n = texture(uNoise, vec3(vP.xz * .55, sd * 9.)).r, m = texture(uNoise, vec3(vP.xz * 1.9, sd * 5.)).g; vec3 E = texture(uVolA, (vP + vec3(0., .5, 0.) - uVolMin) * uVolInv).rgb;
          if (k == 0.) { // a splat: a ragged pool with fingers thrown outwards and a few satellite drops
            float f1 = texture(uNoise, vec3(vQ * .34 + sd * 3., sd * 7.)).r, f2 = texture(uNoise, vec3(normalize(vQ + 1e-4) * .55 + sd * 5., sd * 3.)).g, f3 = texture(uNoise, vec3(vQ * 1.1 + sd * 9., sd)).r;
            float d = r * (1.35 - f2 * .9) + (f1 - .5) * 1.1 + .18; float a = smoothstep(.62, .5, d); a = max(a, smoothstep(.76, .82, f3) * smoothstep(1., .75, r)); a *= smoothstep(1., .9, r) * al * .9; float wet = smoothstep(.62, .3, d); o = vec4(vec3(.12, .004, .004) * (E * 1.6 + .02) * a * (.55 + wet * .6), a); }
          else if (k == 1.) { float e = smoothstep(.05, .0, abs(r - .95)); float f = step(r, .95) * (smoothstep(.02, -.34, r - t * .95) * .15 + smoothstep(.03, 0., abs(r - t * .95)) * .16 + .035) * (.35 + n * 1.2); float a = (e * 1.2 + f) * al; o = vec4(c * a, a * .2); }
          else if (k == 2.) { // soot with cracks running out from the middle; the cracks glow and cool down in a couple of seconds
            float a = smoothstep(1., .25, r + (n - .5) * .7) * al * .7, w1 = texture(uNoise, vec3(vQ * .8, sd * 5.)).r - .5, w2 = texture(uNoise, vec3(vQ * 2.6, sd * 3.)).g - .5;
            float q = an * 9. + w1 * 1.5 + w2 * .5, id = floor(q), len = .55 + .45 * fract(sin((mod(id, 9.) + sd * 40.) * 12.9898) * 43758.5); float d = abs(fract(q) - .5) * r * .7, w = .017 * max(0., 1. - r / len) + .0008;
            float cr = smoothstep(w * 1.6, w * .5, d) * step(r, len); float ring = smoothstep(.022, .006, abs(w2 + w1 * .3)) * smoothstep(.62, .3, r); cr = max(cr, ring * .7);
            float hot = pow(t, 24.); vec3 h = c * (cr * 1.5 + exp(-r * r * 9.) * .16) * hot; a = max(a, cr * .92 * al); o = vec4(vec3(.005) * a + h * al, a); }
          else if (k == 3.) { float f = smoothstep(1., .35, r + (texture(uNoise, vec3(vP.xz * .5, uTime * .5)).g - .5) * .9); float h = texture(uNoise, vec3(vP.xz * 1.2, uTime * .7)).r; o = vec4(mix(vec3(2., .22, .02), vec3(5., 2., .3), h * f) * c * f * al * .55, f * .5 * al); }
          else if (k == 4. || k == 5.) { float a2 = fract(an + uTime * .02 * (k == 5. ? 4. : 1.)), a3 = fract(an - uTime * .03); float s = smoothstep(.03, 0., abs(r - .95)) + smoothstep(.02, 0., abs(r - .74)) + seg(a2, 24., .16) * step(.77, r) * step(r, .92) * step(.35, fract(floor(a2 * 24.) * .618)) + smoothstep(.02, 0., abs(r - .42)) + seg(a3, 6., .05) * step(.42, r) * step(r, .74); if (k == 5.) { float sw = texture(uNoise, vec3(vQ * mat2(cos(uTime * .5 + r * 4.), sin(uTime * .5 + r * 4.), -sin(uTime * .5 + r * 4.), cos(uTime * .5 + r * 4.)) * .8, uTime * .1)).r; s += smoothstep(.42, .75, sw) * smoothstep(1., .1, r) * 1.6; } float a = s * al * (1. - smoothstep(.97, 1., r)); o = vec4(c * a * (k == 5. ? .95 : 1.6), 0.); }
          else if (k == 6.) { float a = smoothstep(1., .5, r + (n - .5) * .6) * al; float cr = smoothstep(.45, .7, m); o = vec4(vec3(.25, .5, .75) * (E * 1.2 + .06) * a * (.5 + cr) , a * .55); }
          else if (k == 7. || k == 11.) { float ang = abs(atan(vQ.x, vQ.y)); float w = sd; float in1 = step(ang, w) * step(r, .96); float ed = smoothstep(.035, 0., abs(r - .95)) * step(ang, w + .01) + smoothstep(.02, 0., abs(ang - w) * r) * step(r, .96); float wave = smoothstep(.5, .0, abs(fract(r * (k == 7. ? 7. : 5.) - uTime * 1.6) - .5)); float a = (ed * 1.1 + in1 * (smoothstep(.02, -.2, r - t) * (k == 7. ? .24 : .12) + smoothstep(.03, 0., abs(r - t)) * .3 + .04 + wave * .05) * (.35 + n * 1.2)) * al; o = vec4(c * a, a * .2); }
          else if (k == 10.) { float x = abs(vQ.x) / sd, y = vQ.y * .5 + .5; if (x > 1.05) discard; float e = smoothstep(.14, 0., abs(x - .93)) + smoothstep(.02, 0., abs(y - .985)) * step(x, .95); float chev = smoothstep(.22, .08, abs(fract(y / sd * .55 + x * .3 - uTime * 1.5) - .5)) * step(x, .8); float a = (e + step(x, .95) * (step(y, t) * .22 + .05) * (.4 + n) + chev * .3) * al; o = vec4(c * a, a * .2); }
          else if (k == 12.) { // black water with a skin of cold light
            float ang = abs(atan(vQ.x, vQ.y)); float w1 = texture(uNoise, vec3(vP.xz * .22 + uTime * .06, uTime * .12)).r, w2 = texture(uNoise, vec3(vP.xz * .7 - uTime * .09, uTime * .2)).g; float in1 = smoothstep(.0, .06, (sd - ang) * r + (w2 - .5) * .12) * smoothstep(.985, .955, r + (w1 - .5) * .03) * smoothstep(.1, .16, r); float rim = in1 * (1. - smoothstep(.04, .13, (sd - ang) * r + (w2 - .5) * .1)); float foam = smoothstep(.06, .0, abs(w1 - .5 + (w2 - .5) * .5)); o = vec4((vec3(.002, .012, .014) + vec3(.12, .55, .62) * (foam * .55 + rim * .5) + vec3(.02, .12, .14) * w2) * in1 * al, in1 * al * .9); }
          else if (k == 13.) { float x = abs(vQ.x) / sd, y = vQ.y * .5 + .5; if (x > 1.) discard; float w1 = texture(uNoise, vec3(vP.xz * .9, uTime * .9)).r, w2 = texture(uNoise, vec3(vP.xz * 2.4, uTime * 1.6)).g; float f = smoothstep(1., .1, x + (w1 - .5) * 1.1) * smoothstep(1., .96, y); float h = smoothstep(.55, .05, x + (w2 - .5) * .8); o = vec4(mix(vec3(2.4, .28, .02), vec3(4., 1.5, .26), h) * f * al * (.2 + w2 * .55), f * .4 * al); }
          else if (k == 14.) { float f2 = texture(uNoise, vec3(normalize(vQ + 1e-4) * .5 + sd * 5., sd * 3.)).g, f1 = texture(uNoise, vec3(vQ * .4 + sd * 3., sd * 7.)).r; float d = r * (1.3 - f2 * .8) + (f1 - .5) * .8 + .12; float a = smoothstep(.72, .6, d) * smoothstep(1., .9, r) * al; float b = texture(uNoise, vec3(vP.xz * 1.6, uTime * .45)).r; o = vec4((vec3(.05, .1, .012) + vec3(.32, .75, .06) * (smoothstep(.72, .62, d) - smoothstep(.62, .45, d)) * .8 + vec3(.3, .7, .08) * smoothstep(.56, .68, b) * .7) * a, a * .75); }
          else if (k == 8.) { float a = smoothstep(1., 0., r) * al * .7; o = vec4(0., 0., 0., a); }
          else { float a = pow(max(1. - r, 0.), 1.6) * al * (.75 + .25 * sin(uTime * 3. + sd * 20.)); o = vec4(c * a, 0.); }
          if (o.a + o.r + o.g + o.b < .002) discard; }` }));
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 1; this.mesh = mesh; scene.add(mesh);
  }
  add(kind: number, x: number, y: number, z: number, r: number, life: number, c: RGB = [1, 1, 1], key?: number, rot = Math.random() * 6.28): Mark { if (key !== undefined) { const f = this.marks.find((m) => m.key === key); if (f) { f.x = x; f.y = y; f.z = z; f.r = r; f.life = life; f.c = c; return f; } } const m: Mark = { kind, x, y: y + 0.015 + Math.random() * 0.012, z, r, c, life, max: life, seed: Math.random(), rot, t: 0, key, age: 0 }; this.marks.push(m); if (this.marks.length > MAXG) { const i = this.marks.findIndex((q) => q.kind === 0 || q.kind === 2); this.marks.splice(Math.max(0, i), 1); } return m; }
  update(dt: number) {
    this.marks = this.marks.filter((m) => (m.life -= dt) > 0); const A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array; let i = 0;
    for (const m of this.marks) { const o = i++ * 4, t = 1 - m.life / m.max; m.t = t; m.age += dt; A[o] = m.x; A[o + 1] = m.y; A[o + 2] = m.z; A[o + 3] = m.kind === 0 ? m.r * Math.min(1, 0.35 + t * m.max * 5) : m.r; B[o] = m.kind; B[o + 1] = m.seed; B[o + 2] = m.kind === 2 ? 1 - t : t; B[o + 3] = m.rot; C[o] = m.c[0]; C[o + 1] = m.c[1]; C[o + 2] = m.c[2]; C[o + 3] = m.key !== undefined ? Math.min(1, m.age * 5) * Math.min(1, m.life * 12) : Math.min(1, m.life * (m.kind === 0 ? 0.25 : 3)) * Math.min(1, 0.2 + t * m.max * 6); }
    this.g.instanceCount = i; for (const e of [this.a, this.b, this.c]) { e.clearUpdateRanges(); e.addUpdateRange(0, i * 4); e.needsUpdate = true; }
  }
  clear() { this.marks = []; }
  dispose(scene: THREE.Scene) { this.clear(); this.g.dispose(); scene.remove(this.mesh); }
}
