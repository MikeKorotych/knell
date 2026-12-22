import * as THREE from 'three';
import type { Light } from '../../shared/dungeon';
import { clamp, damp, hyp } from '../../shared/math';
import { DYN_LIGHTS, FACE_FOV, MAX_L, SHADOW_SLOTS, TILE, U, useTextures } from './shading';
import { bakeTextures } from './textures';
import type { LevelView } from './level';

export interface Quality { name: string; scale: number; msaa: number; ao: boolean; steps: number; shadowsPerFrame: number; far: number }
export const QUALITY: Record<string, Quality> = {
  low: { name: 'low', scale: 0.7, msaa: 0, ao: false, steps: 10, shadowsPerFrame: 1, far: 34 },
  medium: { name: 'medium', scale: 0.85, msaa: 2, ao: true, steps: 16, shadowsPerFrame: 1, far: 42 },
  high: { name: 'high', scale: 1, msaa: 4, ao: true, steps: 24, shadowsPerFrame: 2, far: 52 },
};
/** the picture never leaves the GPU larger than this; the browser stretches the rest */
const MAX_PIXELS = 1920 * 1080;
export interface DynLight { x: number; y: number; z: number; r: number; g: number; b: number; radius: number; power: number; life: number; max: number; key?: number }

const TRI = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const VS = `out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const pass = (fs: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: 'precision highp float; precision highp int; precision highp sampler3D; in vec2 vUv; layout(location = 0) out vec4 o;\n' + fs, uniforms, depthTest: false, depthWrite: false });
const DEPTH = /* glsl */ `uniform sampler2D uDepth; uniform vec2 uNF; uniform mat4 uInvP, uInvV; float lin(float d){ return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); } vec3 vpos(vec2 uv, float z){ vec4 q = uInvP * vec4(uv * 2. - 1., 1., 1.); return q.xyz / -q.z * z; } float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }\n`;

const FACES: [THREE.Vector3, THREE.Vector3][] = [
  [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)], [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)], [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
  [new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1)], [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)], [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)],
];

export class Engine {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); fx = new THREE.Scene(); cam = new THREE.PerspectiveCamera(78, 1, 0.05, 140); vmCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  q: Quality = QUALITY.high; level: LevelView | null = null; levelVisible: Uint8Array | null = null;
  lantern = { on: true, x: 0, y: 0, z: 0, r: 1, g: 0.69, b: 0.43, power: 5.2, radius: 11.5 };
  dyn: DynLight[] = []; gloom = { x: 64, z: 64, r: 999, k: 0 };
  post = { hurt: 0, low: 0, flash: new THREE.Color(0, 0, 0), aberr: 0, exposure: 1.32, desat: 0, fade: 1, /** the colour an omen lays over the shadows */ tone: new THREE.Color(1, 1, 1) };
  /** meshes that cast and must be refreshed every frame (characters, lids) */
  casters: THREE.Mesh[] = []; dynScale = 1; stats = { draws: 0, tris: 0 }; autoScale = true;
  private slots: { light: Light | null; dirty: boolean; fade: number; busy: boolean }[] = Array.from({ length: SHADOW_SLOTS }, () => ({ light: null, dirty: true, fade: 0, busy: false }));
  private atlas: THREE.WebGLRenderTarget; private fcam = new THREE.PerspectiveCamera(FACE_FOV, 1, 0.06, 24);
  private main!: THREE.WebGLRenderTarget; private hdr!: THREE.WebGLRenderTarget; private aoRT!: THREE.WebGLRenderTarget; private volRT!: THREE.WebGLRenderTarget; private bloom: THREE.WebGLRenderTarget[] = []; private ldr!: THREE.WebGLRenderTarget;
  private quad = new THREE.Mesh(TRI); private qs = new THREE.Scene(); private qc = new THREE.Camera(); private w = 0; private h = 0; private frame = 0; private ft = 16; private shadowMat: THREE.Material | null = null;
  private D = { uDepth: { value: null as THREE.Texture | null }, uNF: { value: new THREE.Vector2(0.05, 140) }, uInvP: { value: new THREE.Matrix4() }, uInvV: { value: new THREE.Matrix4() } };
  private mAO; private mVol; private mComp; private mDown; private mUp; private mFinal; private mFxaa;
  fxU = { uDepth: this.D.uDepth, uNF: this.D.uNF, uRes: { value: new THREE.Vector2() } };

  /** shaders are built off the main thread, so the loading screen stays alive meanwhile */
  static async create(canvas: HTMLCanvasElement) { const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; useTextures(await bakeTextures(r)); return new Engine(r); }
  private constructor(r: THREE.WebGLRenderer) {
    this.r = r;
    this.r.autoClear = false; this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.toneMapping = THREE.NoToneMapping; this.r.info.autoReset = false; this.r.setPixelRatio(1); this.r.setClearColor(0, 1);
    const dt = new THREE.DepthTexture(TILE * 6, TILE * SHADOW_SLOTS, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter;
    this.atlas = new THREE.WebGLRenderTarget(TILE * 6, TILE * SHADOW_SLOTS, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: dt, generateMipmaps: false }); this.atlas.scissorTest = true; U.uShadow.value = dt;
    this.quad.frustumCulled = false; this.qs.add(this.quad); this.scene.matrixWorldAutoUpdate = true;
    const T = () => ({ value: null as THREE.Texture | null });
    this.mAO = pass(DEPTH + /* glsl */ `uniform vec2 uPx; uniform float uK;
      // a half-size pixel's centre falls exactly between two depth texels, and GPUs round that differently (stripes on Apple ones): take a texel's own centre
      void main(){ vec2 uv = (floor(gl_FragCoord.xy) * 2. + .5) * uPx; float d = texture(uDepth, uv).r; if (d >= 1.) { o = vec4(1., 140., 0., 1.); return; } float z = lin(d); vec3 P = vpos(uv, z);
        vec3 r = vpos(uv + vec2(uPx.x, 0.), lin(texture(uDepth, uv + vec2(uPx.x, 0.)).r)) - P, l = P - vpos(uv - vec2(uPx.x, 0.), lin(texture(uDepth, uv - vec2(uPx.x, 0.)).r)); vec3 u = vpos(uv + vec2(0., uPx.y), lin(texture(uDepth, uv + vec2(0., uPx.y)).r)) - P, b = P - vpos(uv - vec2(0., uPx.y), lin(texture(uDepth, uv - vec2(0., uPx.y)).r));
        vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b)); float a = ign(gl_FragCoord.xy) * 6.2832, s = 0.; float R = .62; float pr = min(R / z * uK, .16);
        for (int i = 0; i < 11; i++) { float t = (float(i) + .6) / 11.; float an = a + float(i) * 2.39996; vec2 q = uv + vec2(cos(an), sin(an) * uPx.y / uPx.x) * pr * t; vec3 S = vpos(q, lin(texture(uDepth, q).r)) - P; float l2 = dot(S, S); float v = max(dot(S, N) - .018 - z * .0016, 0.) / (l2 + .012); s += v * smoothstep(R * R * 1.6, 0., l2); }
        if (isnan(s)) s = 0.; o = vec4(clamp(1. - s * .36, 0., 1.), z, 0., 1.); }`, { ...this.D, uPx: { value: new THREE.Vector2() }, uK: { value: 1 } });
    this.mVol = pass(DEPTH + /* glsl */ `uniform sampler3D uVolA, uNoise; uniform vec3 uVolMin, uVolInv, uCam; uniform float uTime, uFar; uniform int uSteps; uniform vec4 uGloom; uniform vec4 uLP[${MAX_L}]; uniform vec4 uLC[${MAX_L}]; uniform vec4 uLan;
      void main(){ float d = texture(uDepth, vUv).r; float z = d >= 1. ? uFar : lin(d); vec3 vd = vpos(vUv, 1.); vec3 wd = mat3(uInvV) * vd; float len = length(wd); wd /= len; float D = min(z * len, uFar);
        float j = ign(gl_FragCoord.xy + 3.); float T = 1.; vec3 S = vec3(0.); float prev = 0.;
        for (int i = 0; i < 32; i++) { if (i >= uSteps) break; float f = (float(i) + j) / float(uSteps); float t = D * f * (.35 + .65 * f); float dt = max(t - prev, .001); prev = t; vec3 p = uCam + wd * t;
          vec3 q = (p - uVolMin) * uVolInv; vec3 L = texture(uVolA, q).rgb; float n = texture(uNoise, p * vec3(.055, .1, .055) + vec3(uTime * .008, -uTime * .006, uTime * .005)).r; float n2 = texture(uNoise, p * .19 - vec3(0., uTime * .02, uTime * .01)).g;
          float den = .010 + .05 * smoothstep(.42, .75, n * .7 + n2 * .35) * exp(-max(p.y - .2, 0.) * .32); vec3 c = L * .42;
          for (int k = 0; k < 1; k++) { vec3 e = uLP[0].xyz - p; float d2 = dot(e, e); float x = d2 / (uLP[0].w * uLP[0].w); if (x < 1.) c += uLC[0].rgb * (1. - x) * (1. - x) / (d2 + 1.6) * .16; }
          for (int k = ${SHADOW_SLOTS}; k < ${MAX_L}; k++) { vec3 e = uLP[k].xyz - p; float d2 = dot(e, e); float x = d2 / (uLP[k].w * uLP[k].w); if (x < 1.) c += uLC[k].rgb * (1. - x) * (1. - x) / (d2 + .5) * .5; }
          if (uGloom.w > 0.) { float r = length(p.xz - uGloom.xy) - uGloom.z + (n - .5) * 7. + (n2 - .5) * 4.; float g = smoothstep(-.6, 4.5, r) * uGloom.w; den += g * .32 * (.35 + n2); c = mix(c, vec3(.028, .008, .05) * (.4 + n2 * 1.6), g * .94); c += vec3(.5, .06, .85) * exp(-abs(r - .4) * 1.5) * uGloom.w * .5 * n2; den += exp(-abs(r) * .9) * .08 * uGloom.w; }
          if (p.y < -3.) den += smoothstep(-3., -11., p.y) * .5;
          float a = 1. - exp(-den * dt); S += T * a * c; T *= 1. - a; }
        if (any(isnan(S)) || isnan(T)) { S = vec3(0.); T = 1.; } o = vec4(S, T); }`, { ...this.D, uVolA: U.uVolA, uNoise: U.uNoise, uVolMin: U.uVolMin, uVolInv: U.uVolInv, uCam: U.uCam, uTime: U.uTime, uLP: U.uLP, uLC: U.uLC, uFar: { value: 52 }, uSteps: { value: 24 }, uGloom: { value: new THREE.Vector4() }, uLan: { value: new THREE.Vector4() } });
    this.mComp = pass(DEPTH + /* glsl */ `uniform sampler2D uCol, uAO, uVol; uniform vec2 uHPx; uniform float uUseAO;
      void main(){ vec4 c = texture(uCol, vUv); float d = texture(uDepth, vUv).r, z = lin(d); float ao = 0., w = 0.; vec4 v = vec4(0.); 
        for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 q = vUv + (vec2(x, y) - .5) * uHPx; vec2 a = texture(uAO, q).rg; float k = exp(-abs(a.g - z) / (z * .03 + .04)) + 1e-4; ao += a.r * k; v += texture(uVol, q) * k; w += k; }
        ao /= w; v /= w; ao = mix(1., ao, uUseAO); if (d >= 1.) c.rgb = vec3(0.); vec3 k = c.rgb * mix(vec3(ao), vec3(1.), min(dot(c.rgb, vec3(.33)) * .12, .6)); vec3 oc = k * v.a + v.rgb; if (any(isnan(oc)) || any(isinf(oc))) oc = vec3(0.); o = vec4(oc, 1.); }`, { ...this.D, uCol: T(), uAO: T(), uVol: T(), uHPx: { value: new THREE.Vector2() }, uUseAO: { value: 1 } });
    this.mDown = pass(/* glsl */ `uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst; vec3 S(vec2 p){ vec3 c = min(texture(uT, vUv + p * uPx).rgb, vec3(40.)); return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .25) : c; }
      void main(){ vec3 c = S(vec2(0.)) * .125 + (S(vec2(-1, -1)) + S(vec2(1, -1)) + S(vec2(-1, 1)) + S(vec2(1, 1))) * .125 + (S(vec2(-2, 0)) + S(vec2(2, 0)) + S(vec2(0, -2)) + S(vec2(0, 2))) * .0625 + (S(vec2(-2, -2)) + S(vec2(2, -2)) + S(vec2(-2, 2)) + S(vec2(2, 2))) * .03125; if (uFirst > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.25, 1.3, l); } o = vec4(c, 1.); }`, { uT: T(), uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.mUp = pass(`uniform sampler2D uT; uniform vec2 uPx; void main(){ vec3 c = texture(uT, vUv).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 e = vec2(i < 2 ? -1. : 1., (i & 1) == 0 ? -1. : 1.); c += texture(uT, vUv + e * uPx).rgb; c += texture(uT, vUv + vec2(i == 0 ? -1. : i == 1 ? 1. : 0., i == 2 ? -1. : i == 3 ? 1. : 0.) * uPx).rgb * 2.; } o = vec4(c / 16., 1.); }`, { uT: T(), uPx: { value: new THREE.Vector2() } });
    this.mUp.blending = THREE.CustomBlending; this.mUp.blendSrc = THREE.OneFactor; this.mUp.blendDst = THREE.OneFactor;
    this.mFinal = pass(/* glsl */ `uniform sampler2D uT, uB; uniform float uTime, uExp, uHurt, uLow, uAb, uDes, uFade; uniform vec3 uFlash, uTone; uniform vec2 uRes;
      vec3 aces(vec3 v){ v = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777) * v; vec3 a = v * (v + .0245786) - .000090537, b = v * (.983729 * v + .4329510) + .238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * (a / b), 0., 1.); }
      void main(){ vec2 c = vUv - .5; float r2 = dot(c, c); float ab = (.0011 + uAb * .012) * (r2 * 4.); vec3 h; h.r = texture(uT, vUv - c * ab).r; h.g = texture(uT, vUv).g; h.b = texture(uT, vUv + c * ab).b; vec3 b = texture(uB, vUv).rgb; h += b * .075; h *= uExp;
        h *= mix(uTone, vec3(1.), smoothstep(.12, 1.6, dot(h, vec3(.2126, .7152, .0722)))); h += uFlash; float l = dot(h, vec3(.2126, .7152, .0722)); h = mix(h, vec3(l), uDes * .8 + uLow * .45);
        h = mix(vec3(l), h, mix(.66, .86, smoothstep(.02, .7, l))); h *= mix(vec3(.80, .97, 1.24), vec3(1.05, 1., .95), smoothstep(.0, .42, l)); vec3 t = aces(h); t = pow(t, vec3(1. / 2.2));
        t = mix(t, t * t * (3. - 2. * t), .22); float v = 1. - smoothstep(.12, .62, r2 * 1.25); t *= mix(.42, 1., v);
        float e = smoothstep(.1, .55, r2 * 1.3); float pulse = .75 + .25 * sin(uTime * 5.); t = mix(t, vec3(.42, .01, .01) * (.4 + t), e * (uHurt * .85 + uLow * .55 * pulse));
        float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5; t += g * .022 * (1. - t); o = vec4(t * uFade, dot(t, vec3(.299, .587, .114))); }`, { uT: T(), uB: T(), uTime: U.uTime, uExp: { value: 1 }, uHurt: { value: 0 }, uLow: { value: 0 }, uAb: { value: 0 }, uDes: { value: 0 }, uFade: { value: 1 }, uFlash: { value: this.post.flash }, uTone: { value: this.post.tone }, uRes: { value: new THREE.Vector2() } });
    this.mFxaa = pass(/* glsl */ `uniform sampler2D uT; uniform vec2 uPx; uniform float uSharp; void main(){ vec4 m = texture(uT, vUv); float a = texture(uT, vUv + vec2(-1, -1) * uPx).a, b = texture(uT, vUv + vec2(1, -1) * uPx).a, c = texture(uT, vUv + vec2(-1, 1) * uPx).a, d = texture(uT, vUv + vec2(1, 1) * uPx).a; float lo = min(m.a, min(min(a, b), min(c, d))), hi = max(m.a, max(max(a, b), max(c, d)));
        vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); float rd = max((a + b + c + d) * .03125, .0078); float k = 1. / (min(abs(dir.x), abs(dir.y)) + rd); dir = clamp(dir * k, -8., 8.) * uPx; vec3 A = .5 * (texture(uT, vUv + dir * (1. / 3. - .5)).rgb + texture(uT, vUv + dir * (2. / 3. - .5)).rgb); vec4 B4 = .25 * (texture(uT, vUv - dir * .5) + texture(uT, vUv + dir * .5)); vec3 B = A * .5 + B4.rgb; float lb = dot(B, vec3(.299, .587, .114)); vec3 r = (lb < lo || lb > hi) ? A : B; if (hi - lo < max(.04, hi * .1)) r = m.rgb;
        vec3 n = (texture(uT, vUv + vec2(uPx.x, 0.)).rgb + texture(uT, vUv - vec2(uPx.x, 0.)).rgb + texture(uT, vUv + vec2(0., uPx.y)).rgb + texture(uT, vUv - vec2(0., uPx.y)).rgb) * .25; r += clamp((m.rgb - n) * uSharp, -.05, .05); o = vec4(r, 1.); }`, { uT: T(), uPx: { value: new THREE.Vector2() }, uSharp: { value: 0.35 } });
  }

  setQuality(n: string) { this.q = QUALITY[n] ?? QUALITY.high; this.dynScale = 1; this.w = 0; }
  setLevel(v: LevelView | null) { if (this.level) { this.scene.remove(this.level.group); this.level.dispose(); } this.level = v; if (v) { v.bind(); this.scene.add(v.group); } for (const s of this.slots) { s.light = null; s.dirty = true; s.fade = 0; } this.casters.length = 0; }
  resize() {
    const c = this.r.domElement, dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / Math.max(1, c.clientWidth * c.clientHeight))), W = Math.max(2, Math.floor(c.clientWidth * dpr)), H = Math.max(2, Math.floor(c.clientHeight * dpr)), s = this.q.scale * this.dynScale, w = Math.max(2, Math.floor(W * s)), h = Math.max(2, Math.floor(H * s));
    if (c.width !== W || c.height !== H) this.r.setSize(W, H, false);
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; for (const t of [this.main, this.hdr, this.aoRT, this.volRT, this.ldr, ...this.bloom]) t?.dispose();
    const o = { type: THREE.HalfFloatType, generateMipmaps: false, depthBuffer: false }; const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.main = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: this.q.msaa, depthTexture: dt }); this.hdr = new THREE.WebGLRenderTarget(w, h, o);
    const hw = w >> 1, hh = h >> 1; this.aoRT = new THREE.WebGLRenderTarget(hw, hh, { ...o, format: THREE.RGFormat }); this.volRT = new THREE.WebGLRenderTarget(hw, hh, o); this.ldr = new THREE.WebGLRenderTarget(w, h, { generateMipmaps: false, depthBuffer: false });
    this.bloom = []; let bw = hw, bh = hh; for (let i = 0; i < 6 && bw > 8 && bh > 8; i++) { this.bloom.push(new THREE.WebGLRenderTarget(bw, bh, o)); bw >>= 1; bh >>= 1; }
    this.D.uDepth.value = dt; this.fxU.uRes.value.set(w, h); this.cam.aspect = this.vmCam.aspect = w / h; this.cam.updateProjectionMatrix(); this.vmCam.updateProjectionMatrix();
  }
  /** how long the GPU itself worked on a frame: a 30 Hz screen or a throttled tab must not look like a slow card */
  private tq: { ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null; wait: WebGLQuery[]; free: WebGLQuery[]; on: boolean } | null = null; gpu = 0;
  private timeIn() {
    const gl = this.r.getContext() as WebGL2RenderingContext; this.tq ??= { ext: gl.getExtension('EXT_disjoint_timer_query_webgl2') as never, wait: [], free: [], on: false }; const q = this.tq; if (!q.ext) return; const bad = gl.getParameter(q.ext.GPU_DISJOINT_EXT);
    while (q.wait.length && gl.getQueryParameter(q.wait[0], gl.QUERY_RESULT_AVAILABLE)) { const s = q.wait.shift()!, ms = (gl.getQueryParameter(s, gl.QUERY_RESULT) as number) / 1e6; q.free.push(s); if (!bad && ms > 0 && ms < 400) this.gpu = this.gpu ? this.gpu + (ms - this.gpu) * 0.06 : ms; }
    if (q.wait.length > 4) return; const n = q.free.pop() ?? gl.createQuery()!; gl.beginQuery(q.ext.TIME_ELAPSED_EXT, n); q.wait.push(n); q.on = true;
  }
  private timeOut() { const q = this.tq; if (q?.on) { (this.r.getContext() as WebGL2RenderingContext).endQuery(q.ext!.TIME_ELAPSED_EXT); q.on = false; } }
  /** times a few frames of the current view; the answer picks the starting quality */
  probe(): number { const gl = this.r.getContext(), px = new Uint8Array(4), one = () => { this.render(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; for (let i = 0; i < 5; i++) one(); const t = performance.now(); for (let i = 0; i < 6; i++) one(); return (performance.now() - t) / 6; }
  addLight(x: number, y: number, z: number, c: [number, number, number], power: number, radius: number, life = 0.25, key?: number) {
    if (key !== undefined) { const f = this.dyn.find((l) => l.key === key); if (f) { f.x = x; f.y = y; f.z = z; f.life = life; f.max = life; f.power = power; return; } }
    this.dyn.push({ x, y, z, r: c[0], g: c[1], b: c[2], power, radius, life, max: life, key });
  }

  private pickLights(dt: number) {
    const P = this.cam.position, lp = U.uLP.value, lc = U.uLC.value, L = this.lantern, t = U.uTime.value;
    lp[0].set(L.x, L.y, L.z, L.radius); const fl = 0.92 + 0.08 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1); lc[0].set(L.r * L.power * fl, L.g * L.power * fl, L.b * L.power * fl, 0); if (!L.on) lc[0].set(0, 0, 0, 0);
    if (this.level) {
      const F = new THREE.Vector3(); this.cam.getWorldDirection(F); const far = this.q.far * 0.62;
      const list = this.level.lights.map((l) => { const dx = l.x - P.x, dy = l.y - P.y, dz = l.z - P.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), back = dx * F.x + dy * F.y + dz * F.z < -l.radius * 0.7; const k = Math.floor(l.z / 2) * 64 + Math.floor(l.x / 2); const vis = !this.levelVisible || this.levelVisible[k]; return { l, s: d - l.radius * 0.45 + (back ? 9 : 0) + (vis ? 0 : 7), d }; }).filter((e) => e.d < far + e.l.radius).sort((a, b) => a.s - b.s).slice(0, SHADOW_SLOTS - 1);
      const want = new Set(list.map((e) => e.l));
      for (let i = 1; i < SHADOW_SLOTS; i++) { const s = this.slots[i]; if (s.light && !want.has(s.light)) { s.fade = damp(s.fade, 0, 9, dt); if (s.fade < 0.03) { s.light = null; s.fade = 0; } } else if (s.light) want.delete(s.light); }
      for (const l of want) { const s = this.slots.find((e, i) => i > 0 && !e.light); if (!s) break; s.light = l; s.dirty = true; s.fade = 0; }
      for (let i = 1; i < SHADOW_SLOTS; i++) {
        const s = this.slots[i], l = s.light; if (!l) { lp[i].set(0, -99, 0, 0.01); continue; }
        if (!s.dirty) { const d = hyp(l.x - P.x, l.z - P.z), target = want.has(l) || true ? clamp((far + 4 - d) / 6, 0, 1) : 0; s.fade = damp(s.fade, target, 5, dt); }
        const ph = l.x * 7.3 + l.z * 3.1, f = l.flame ? 0.86 + 0.1 * Math.sin(t * 11 + ph) * Math.sin(t * 6.7 + ph * 2) + 0.06 * Math.sin(t * 23 + ph) : 0.95 + 0.05 * Math.sin(t * 1.1 + ph), m = l.power * f * s.fade * 0.82;
        lp[i].set(l.x + (l.flame ? Math.sin(t * 7 + ph) * 0.025 : 0), l.y + (l.flame ? Math.sin(t * 9 + ph) * 0.02 : 0), l.z, l.radius); lc[i].set(l.r * m, l.g * m, l.b * m, 0);
      }
    }
    this.dyn = this.dyn.filter((l) => (l.life -= dt) > 0); this.dyn.sort((a, b) => hyp(a.x - P.x, a.z - P.z) / a.power - hyp(b.x - P.x, b.z - P.z) / b.power);
    for (let i = 0; i < DYN_LIGHTS; i++) { const l = this.dyn[i], j = SHADOW_SLOTS + i; if (!l) { lp[j].set(0, -99, 0, 0.01); lc[j].set(0, 0, 0, -1); continue; } const k = l.power * Math.min(1, (l.life / l.max) * 1.4); lp[j].set(l.x, l.y, l.z, l.radius); lc[j].set(l.r * k, l.g * k, l.b * k, -1); }
  }
  private shadows() {
    const lv = this.level; if (!lv) return;
    const r = this.r, swap: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [], hid: THREE.Object3D[] = [];
    if (!this.shadowMat) this.shadowMat = (lv.group.children.find((c) => c.userData.shadowMat)?.userData.shadowMat as THREE.Material) ?? null; const sm = (lv.group.children.find((c) => c.userData.shadowMat)?.userData.shadowMat as THREE.Material) ?? this.shadowMat!;
    const near = (l: { x: number; z: number; radius: number }) => this.casters.some((c) => { const p = c.userData.pos as THREE.Vector3 | undefined; return p && c.visible && hyp(p.x - l.x, p.z - l.z) < l.radius; });
    const todo: number[] = []; if (this.lantern.on) todo.push(0);
    const cand = this.slots.map((s, i) => ({ s, i })).filter((e) => e.i > 0 && e.s.light); const fresh = cand.filter((e) => e.s.dirty).slice(0, 2); todo.push(...fresh.map((e) => e.i));
    const P = this.cam.position; const live = cand.filter((e) => !e.s.dirty && (near(e.s.light!) || e.s.busy)).sort((a, b) => hyp(a.s.light!.x - P.x, a.s.light!.z - P.z) - hyp(b.s.light!.x - P.x, b.s.light!.z - P.z));
    for (let i = 0; i < Math.min(this.q.shadowsPerFrame, live.length); i++) { const e = i === 0 ? live[this.frame % Math.min(2, live.length)] : live[(this.frame >> 1) % live.length]; if (!todo.includes(e.i)) todo.push(e.i); }
    if (!todo.length) return;
    // what the last frame culled must be back before materials are swapped, or it would draw into the atlas while reading it
    for (const c of lv.chunks) for (const o of c.objs) o.visible = true; for (const c of this.casters) c.visible = !!c.userData.on;
    this.scene.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (m.userData.shadow) { swap.push([m, m.material]); m.material = (m.userData.shadowMat as THREE.Material | undefined) ?? sm; } else { m.visible = false; hid.push(m); } });
    const lods: [THREE.InstancedMesh, THREE.BufferGeometry][] = []; for (const c of lv.chunks) for (const e of c.inst) { lods.push([e.mesh, e.mesh.geometry]); e.mesh.geometry = e.mesh.userData.lods[1]; }
    const camFr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)); const F = new THREE.Vector3(); this.cam.getWorldDirection(F);
    for (const i of todo) {
      const l = i === 0 ? this.lantern : this.slots[i].light!, R = l.radius; for (const c of lv.chunks) { const v = hyp(c.cx - l.x, c.cz - l.z) < R + c.r * 1.35; for (const o of c.objs) if (o.userData.shadow) o.visible = v; }
      for (const c of this.casters) c.visible = !!c.userData.on && !(i === 0 && c.userData.self) && hyp((c.userData.pos as THREE.Vector3).x - l.x, (c.userData.pos as THREE.Vector3).z - l.z) < R + 3;
      for (let f = 0; f < 6; f++) {
        if (i === 0 && FACES[f][0].dot(F) < -0.62) continue;
        this.fcam.position.set(l.x, l.y, l.z); this.fcam.up.copy(FACES[f][1]); this.fcam.lookAt(l.x + FACES[f][0].x, l.y + FACES[f][0].y, l.z + FACES[f][0].z); this.fcam.updateMatrixWorld();
        this.atlas.viewport.set(f * TILE, i * TILE, TILE, TILE); this.atlas.scissor.copy(this.atlas.viewport as never); r.setRenderTarget(this.atlas); r.clear(false, true, false); r.render(this.scene, this.fcam);
      }
      if (i > 0) { this.slots[i].dirty = false; this.slots[i].busy = near(l); }
    }
    void camFr; for (const [m, g] of lods) m.geometry = g; for (const [m, k] of swap) m.material = k; for (const m of hid) m.visible = true; for (const c of this.casters) c.visible = !!c.userData.on; for (const c of lv.chunks) for (const o of c.objs) o.visible = true;
  }
  private blit(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.qs, this.qc); }

  render(dt: number) {
    this.resize(); this.frame++; this.r.info.reset(); U.uTime.value += dt; const cam = this.cam, r = this.r; cam.updateMatrixWorld(); U.uCam.value.setFromMatrixPosition(cam.matrixWorld); this.vmCam.fov = 56; this.vmCam.updateProjectionMatrix(); U.uVmProj.value.copy(this.vmCam.projectionMatrix);
    this.timeIn(); this.ft = damp(this.ft, dt * 1000, 1.5, dt); if (this.autoScale && this.frame % 45 === 0) { const b = this.dynScale, ms = this.gpu || this.ft; if (this.gpu) { if (ms > 14.6 && this.ft > 17.4) this.dynScale = Math.max(0.55, b - (ms > 21 ? 0.12 : 0.06)); else if (ms < 11 && b < 1) this.dynScale = Math.min(1, b + 0.05); } else if (this.ft > 18.6) this.dynScale = Math.max(0.55, b - (this.ft > 25 ? 0.12 : 0.06)); else if (this.ft < 14.2 && b < 1) this.dynScale = Math.min(1, b + 0.05); }
    this.pickLights(dt); this.scene.updateMatrixWorld(); this.shadows();
    const lv = this.level; if (lv) for (const c of lv.chunks) { const dd = hyp(c.cx - cam.position.x, c.cz - cam.position.z); let v = dd < this.q.far + c.r; if (v && this.levelVisible) { v = false; const x0 = Math.floor((c.cx - 8) / 2), z0 = Math.floor((c.cz - 8) / 2); for (let z = z0; z < z0 + 8 && !v; z++) for (let x = x0; x < x0 + 8; x++) if (this.levelVisible[z * 64 + x]) { v = true; break; } } for (const o of c.objs) o.visible = v; if (v) for (const e of c.inst) { const lo = dd > 20 ? 1 : 0; e.mesh.geometry = e.mesh.userData.lods[lo]; } }
    this.scene.matrixWorldAutoUpdate = false; r.setRenderTarget(this.main); r.clear(true, true, false); r.render(this.scene, cam); this.scene.matrixWorldAutoUpdate = true; this.stats.draws = r.info.render.calls; this.stats.tris = r.info.render.triangles;
    this.D.uInvP.value.copy(cam.projectionMatrixInverse); this.D.uInvV.value.copy(cam.matrixWorld); this.D.uNF.value.set(cam.near, cam.far);
    (this.mAO.uniforms.uPx.value as THREE.Vector2).set(1 / this.w, 1 / this.h); if (this.q.ao) { this.mAO.uniforms.uK.value = 0.5 / Math.tan((cam.fov * Math.PI) / 360) / cam.aspect; } this.blit(this.mAO, this.aoRT);
    const v = this.mVol.uniforms; v.uFar.value = this.q.far; v.uSteps.value = this.q.steps; (v.uGloom.value as THREE.Vector4).set(this.gloom.x, this.gloom.z, this.gloom.r, this.gloom.k); this.blit(this.mVol, this.volRT);
    const c = this.mComp.uniforms; c.uCol.value = this.main.texture; c.uAO.value = this.aoRT.texture; c.uVol.value = this.volRT.texture; (c.uHPx.value as THREE.Vector2).set(2 / this.w, 2 / this.h); c.uUseAO.value = this.q.ao ? 1 : 0; this.blit(this.mComp, this.hdr);
    r.setRenderTarget(this.hdr); r.render(this.fx, cam);
    let src = this.hdr; this.bloom.forEach((b, i) => { this.mDown.uniforms.uT.value = src.texture; (this.mDown.uniforms.uPx.value as THREE.Vector2).set(1 / src.width, 1 / src.height); this.mDown.uniforms.uFirst.value = i === 0 ? 1 : 0; this.blit(this.mDown, b); src = b; });
    for (let i = this.bloom.length - 1; i > 0; i--) { this.mUp.uniforms.uT.value = this.bloom[i].texture; (this.mUp.uniforms.uPx.value as THREE.Vector2).set(1 / this.bloom[i].width, 1 / this.bloom[i].height); this.blit(this.mUp, this.bloom[i - 1]); }
    const f = this.mFinal.uniforms, p = this.post; f.uT.value = this.hdr.texture; f.uB.value = this.bloom[0]?.texture ?? null; f.uExp.value = p.exposure; f.uHurt.value = p.hurt; f.uLow.value = p.low; f.uAb.value = p.aberr; f.uDes.value = p.desat; f.uFade.value = p.fade; this.blit(this.mFinal, this.ldr);
    this.mFxaa.uniforms.uT.value = this.ldr.texture; (this.mFxaa.uniforms.uPx.value as THREE.Vector2).set(1 / this.w, 1 / this.h); this.blit(this.mFxaa, null); this.timeOut();
  }
}
