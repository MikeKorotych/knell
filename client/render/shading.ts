import * as THREE from 'three';
import type { WorldTextures } from './textures';

export const SHADOW_SLOTS = 14, DYN_LIGHTS = 8, MAX_L = SHADOW_SLOTS + DYN_LIGHTS, TILE = 320, FACE_FOV = 94;
export const VOL_MIN = new THREE.Vector3(0, -3.5, 0), VOL_SIZE = new THREE.Vector3(128, 18, 128), VOL_DIM = [128, 12, 128] as const;

/** one uniform block shared by every material in the world */
export const U = {
  uVolA: { value: null as THREE.Texture | null }, uVolB: { value: null as THREE.Texture | null },
  uVolMin: { value: VOL_MIN }, uVolInv: { value: new THREE.Vector3(1 / VOL_SIZE.x, 1 / VOL_SIZE.y, 1 / VOL_SIZE.z) },
  uLP: { value: Array.from({ length: MAX_L }, () => new THREE.Vector4(0, -99, 0, 0.01)) }, uLC: { value: Array.from({ length: MAX_L }, () => new THREE.Vector4()) },
  uShadow: { value: null as THREE.Texture | null },
  uAlb: { value: null as THREE.Texture | null }, uNrm: { value: null as THREE.Texture | null }, uDet: { value: null as THREE.Texture | null }, uNoise: { value: null as THREE.Texture | null },
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Vector3(0.0045, 0.006, 0.0095) }, uDbg: { value: 0 },
  uVmProj: { value: new THREE.Matrix4() },
};
export function useTextures(t: WorldTextures) { U.uAlb.value = t.albedo; U.uNrm.value = t.normal; U.uDet.value = t.detail; U.uNoise.value = t.noise; }

export const LIGHTING = /* glsl */ `
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DArray; precision highp sampler2DShadow;
uniform sampler3D uVolA, uVolB, uNoise; uniform vec3 uVolMin, uVolInv, uCam, uAmb; uniform float uTime;
uniform vec4 uLP[${MAX_L}]; uniform vec4 uLC[${MAX_L}]; uniform sampler2DShadow uShadow;
vec4 safe(vec3 c){ return vec4(dot(c, c) < 1e8 ? max(c, vec3(0.)) : vec3(0.), 1.); }
struct Surf { vec3 alb; vec3 n; vec3 gn; float rough; float metal; float ao; vec3 emis; };
float shadowAt(int slot, vec3 L, float dist, float ndl){
  vec3 a = abs(L); int f; vec2 uv; float m;
  if (a.x >= a.y && a.x >= a.z) { m = a.x; f = L.x > 0. ? 0 : 1; uv = vec2(L.x > 0. ? L.z : -L.z, L.y); }
  else if (a.y >= a.z) { m = a.y; f = L.y > 0. ? 2 : 3; uv = vec2(L.x, L.y > 0. ? L.z : -L.z); }
  else { m = a.z; f = L.z > 0. ? 4 : 5; uv = vec2(L.z > 0. ? -L.x : L.x, L.y); }
  const float k = ${(1 / Math.tan((FACE_FOV * Math.PI) / 360)).toFixed(6)};
  uv = uv / m * k * .5 + .5;
  const float N = .06, F = 24.;
  float bias = .03 + .05 * (1. - ndl) ; float z = m - bias * (1. + m * .22); float d = (F + N - 2. * F * N / z) / (F - N) * .5 + .5;
  vec2 t = vec2(1. / 6., 1. / ${SHADOW_SLOTS}.), px = 1. / vec2(${TILE * 6}., ${TILE * SHADOW_SLOTS}.);
  vec2 lo = vec2(float(f), float(slot)) * t + px * 1.5, hi = vec2(float(f) + 1., float(slot) + 1.) * t - px * 1.5; vec2 c = (vec2(float(f), float(slot)) + uv) * t;
  float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832; vec2 r = vec2(cos(ang), sin(ang)) * 1.7;
  float s = 0.;
  s += texture(uShadow, vec3(clamp(c + r * px, lo, hi), d)); s += texture(uShadow, vec3(clamp(c - r * px, lo, hi), d));
  s += texture(uShadow, vec3(clamp(c + vec2(-r.y, r.x) * px, lo, hi), d)); s += texture(uShadow, vec3(clamp(c + vec2(r.y, -r.x) * px, lo, hi), d));
  return s * .25; }
vec3 brdf(Surf s, vec3 V, vec3 L, vec3 f0, float ndl){
  vec3 H = normalize(V + L); float nh = max(dot(s.n, H), 0.), nv = max(dot(s.n, V), .04), vh = clamp(dot(V, H), 0., 1.);
  float a = max(s.rough * s.rough, .012), a2 = a * a, q = nh * nh * (a2 - 1.) + 1.; float D = a2 / (3.1416 * q * q);
  float k = a * .5; float G = .25 / ((ndl * (1. - k) + k) * (nv * (1. - k) + k));
  vec3 F = f0 + (1. - f0) * pow(1. - vh, 5.);
  return (s.alb * (1. - s.metal) * (1. - F) * .3183 + min(D * G, 24.) * F) * ndl; }
vec3 volume(vec3 p, vec3 n, out vec3 dir){ vec3 q = (p + n * .55 - uVolMin) * uVolInv; vec4 b = texture(uVolB, q); dir = b.xyz * 2. - 1.; return texture(uVolA, q).rgb; }
vec3 shade(Surf s, vec3 P){
  vec3 V = normalize(uCam - P); vec3 f0 = mix(vec3(.035), s.alb, s.metal); vec3 c = vec3(0.);
  for (int i = 0; i < ${MAX_L}; i++) {
    vec4 lp = uLP[i]; vec3 d = lp.xyz - P; float d2 = dot(d, d); if (d2 > lp.w * lp.w) continue;
    float dist = sqrt(d2); vec3 L = d / dist; float ndl = dot(s.n, L); float g = dot(s.gn, L); if (ndl <= 0. || g < -.15) continue;
    float x = d2 / (lp.w * lp.w); float att = (1. - x * x); att = att * att / (d2 + (i == 0 ? 2. : .35));
    if (i < ${SHADOW_SLOTS} && uLC[i].w >= 0.) { att *= shadowAt(i, -d, dist, max(g, 0.)); if (att <= 0.) continue; }
    c += brdf(s, V, L, f0, ndl) * uLC[i].rgb * att * 3.1416; }
  vec3 dir; vec3 E = volume(P, s.gn, dir); float len = length(dir);
  float wrap = max(0., 1. + 1.4 * dot(dir, s.n)) ; vec3 ind = E * wrap * mix(.35, 1., s.ao) + uAmb * (1.2 + s.n.y * .5);
  c += ind * s.alb * (1. - s.metal) * s.ao;
  vec3 R = reflect(-V, s.n); float ga = max(1. - s.rough, .0); vec3 rd; vec3 Er = volume(P + R * (1.2 * ga), s.gn, rd);
  vec3 Fr = f0 + (max(vec3(1. - s.rough), f0) - f0) * pow(clamp(1. - dot(s.n, V), 0., 1.), 5.);
  vec3 Ls = len > .02 ? dir / len : s.n; float hs = pow(max(dot(R, Ls), 0.), mix(3., 60., ga * ga)) * mix(1., 7., ga);
  c += (Er * .75 + E * hs * len * 1.4 + uAmb) * Fr * s.ao;
  return c + s.emis; }
`;

const VS_COMMON = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
`;

/** architecture: texture arrays, derivative tangent frame, damp and puddled floors */
export function levelMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: U as never, side: THREE.FrontSide,
    vertexShader: /* glsl */ `in vec2 auv; in vec4 amat; out vec3 vP; out vec3 vN; out vec2 vUv; out vec4 vM;
      void main(){ vP = position; vN = normal; vUv = auv; vM = amat; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: LIGHTING + /* glsl */ `
      uniform sampler2DArray uAlb, uNrm; in vec3 vP; in vec3 vN; in vec2 vUv; in vec4 vM; layout(location = 0) out vec4 o;
      void main(){
        vec3 N = normalize(vN), V = normalize(uCam - vP);
        vec3 dp1 = dFdx(vP), dp2 = dFdy(vP); vec2 d1 = dFdx(vUv), d2 = dFdy(vUv);
        vec3 p1 = cross(dp2, N), p2 = cross(N, dp1); vec3 T = p1 * d1.x + p2 * d2.x, B = p1 * d1.y + p2 * d2.y; float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12)); T *= im; B *= im;
        float layer = floor(vM.x + .5), alt = floor(vM.y + .5); vec2 uv = vUv;
        float vd = length(uCam - vP);
        // short parallax march gives joints real depth up close
        if (vd < 9.) { vec3 vt = vec3(dot(V, T), dot(V, B), dot(V, N)); float fade = 1. - vd / 9.; vec2 st = vt.xy / max(vt.z, .28) * .0105 * fade / 7.; float hh = 1.; vec2 q = uv; float prev = 0.; for (int i = 0; i < 7; i++) { float h = textureGrad(uAlb, vec3(q, layer), d1, d2).a; if (h >= hh) { float b = h - hh, a = prev; q += st * (b / max(b + a, 1e-3)); break; } prev = hh - h; hh -= 1. / 7.; q -= st; } uv = q; }
        vec4 a = textureGrad(uAlb, vec3(uv, layer), d1, d2), n = textureGrad(uNrm, vec3(uv, layer), d1, d2);
        float big = texture(uNoise, vP * .021).r, md = texture(uNoise, vP * .083 + .3).g;
        if (alt >= 0.) { vec4 a2 = textureGrad(uAlb, vec3(uv * 1.13 + .37, alt), d1, d2), n2 = textureGrad(uNrm, vec3(uv * 1.13 + .37, alt), d1, d2);
          float w = smoothstep(.44, .6, big * .65 + md * .5 + vM.z * .5 - a.a * .16); a = mix(a, a2, w); n = mix(n, n2, w); }
        Surf s; s.alb = pow(a.rgb, vec3(2.2)); s.rough = n.b; s.metal = 0.; s.emis = vec3(0.); s.gn = N;
        s.alb *= mix(.72, 1.28, md) * mix(vec3(1.06, 1., .92), vec3(.92, .98, 1.08), big);
        float up = max(N.y, 0.), ao = n.a * vM.w;
        // grime climbs from the floor line and gathers in occluded corners
        s.alb *= mix(.42, 1., smoothstep(.1, .95, vM.w + (md - .5) * .35));
        vec2 tn = n.xy * 2. - 1.;
        float damp = smoothstep(.47, .66, big * .6 + texture(uNoise, vP * .05 + 7.).g * .55 - .04);
        s.rough = mix(s.rough, s.rough * .52, damp); s.alb *= mix(1., .7, damp);
        if (up > .8) { float pud = smoothstep(.56, .64, texture(uNoise, vec3(vP.x * .06, vP.y * .3, vP.z * .06) + 3.1).r * .8 + md * .25 - a.a * .12); s.rough = mix(s.rough, .07, pud); tn *= 1. - pud * .92; s.alb *= 1. - pud * .55; ao = mix(ao, 1., pud * .6); }
        if (abs(N.y) < .4) { float drip = smoothstep(.55, .8, texture(uNoise, vec3(vP.x * .22, vP.y * .018, vP.z * .22)).g); s.alb *= 1. - drip * .45; s.rough *= 1. - drip * .35; }
        s.n = normalize(T * tn.x + B * tn.y + N * sqrt(max(1. - dot(tn, tn), .12)));
        s.ao = clamp(ao, 0., 1.); s.rough = clamp(s.rough, .05, 1.); o = safe(shade(s, vP)); }`,
  });
}

const MODEL_VS = (vm: boolean) => VS_COMMON + /* glsl */ `
in vec4 acol; in vec4 asurf; out vec3 vP; out vec3 vN; out vec3 vB; out vec3 vBN; out vec4 vC; out vec4 vS; out vec3 vR0; out vec3 vR1; out vec3 vR2; out float vFx;
#ifdef USE_INSTANCING
in float ifx;
#endif
uniform mat4 uVmProj; uniform float uFx;
void main(){
  vec3 transformed = position; vec3 objectNormal = normal; mat4 m = modelMatrix; vFx = uFx;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix; vFx = ifx;
  #endif
  #ifdef USE_SKINNING
  mat4 sk = getBoneMatrix(skinIndex.x) * skinWeight.x + getBoneMatrix(skinIndex.y) * skinWeight.y + getBoneMatrix(skinIndex.z) * skinWeight.z + getBoneMatrix(skinIndex.w) * skinWeight.w;
  m = m * sk;
  #endif
  vec4 w = m * vec4(position, 1.); vP = ${vm ? 'mix(cameraPosition, w.xyz, .45)' : 'w.xyz'}; mat3 r = mat3(m); vec3 sc = vec3(1. / dot(r[0], r[0]), 1. / dot(r[1], r[1]), 1. / dot(r[2], r[2]));
  vN = normalize(r * (normal * sc)); vR0 = normalize(r[0]); vR1 = normalize(r[1]); vR2 = normalize(r[2]);
  vB = position; vBN = normal; vC = acol; vS = asurf;
  ${vm ? 'vec4 v = viewMatrix * w; gl_Position = uVmProj * v; gl_Position.z = (gl_Position.z / gl_Position.w * .06 - .93) * gl_Position.w;' : 'gl_Position = projectionMatrix * viewMatrix * w;'}
}`;
/** sculpted models. uFx.x>0 dissolves into embers, uHit flashes, uTint recolours by rarity */
export function modelMaterial(kind: 'inst' | 'skin' | 'vm' | 'rigid'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...U, uFx: { value: 0 }, uHit: { value: 0 }, uGlow: { value: 1 }, uGhost: { value: 0 }, uGore: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uRim: { value: new THREE.Vector4(0, 0, 0, 0) } } as never,
    vertexShader: MODEL_VS(kind === 'vm'),
    fragmentShader: LIGHTING + /* glsl */ `
      uniform sampler2DArray uDet; uniform float uHit, uGlow, uGhost, uGore; uniform vec3 uTint; uniform vec4 uRim;
      in vec3 vP; in vec3 vN; in vec3 vB; in vec3 vBN; in vec4 vC; in vec4 vS; in vec3 vR0; in vec3 vR1; in vec3 vR2; in float vFx; layout(location = 0) out vec4 o;
      void main(){
        vec4 vC_ = clamp(vC, 0., 1.), vS_ = clamp(vS, 0., 1.);
        vec3 edge = vec3(0.);
        if (vFx > .001) { float n = texture(uNoise, vB * .9).r * .6 + texture(uNoise, vB * 3.1).g * .4; float k = n - mix(.2, .82, vFx); if (k < 0.) discard; edge = vec3(4., 1.1, .16) * smoothstep(.055, 0., k); }
        if (uGhost > 0.) { float d = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); float a = uGhost * (.55 + .45 * texture(uNoise, vP * .25 + vec3(0., -uTime * .12, 0.)).r); if (d < a) discard; }
        vec3 N = normalize(vN), bn = normalize(vBN); float layer = floor(vS_.w * 4. + .5);
        vec3 w = pow(abs(bn), vec3(4.)); w /= w.x + w.y + w.z; float sc = layer < .5 ? .7 : layer < 1.5 ? 2.6 : layer < 2.5 ? 4.2 : layer < 3.5 ? 1.7 : 4.;
        vec4 tx = texture(uDet, vec3(vB.zy * sc, layer)), ty = texture(uDet, vec3(vB.xz * sc, layer)), tz = texture(uDet, vec3(vB.xy * sc, layer));
        vec3 g = vec3(0., tx.y - .5, tx.x - .5) * w.x + vec3(ty.x - .5, 0., ty.y - .5) * w.y + vec3(tz.x - .5, tz.y - .5, 0.) * w.z; vec2 dt = tx.zw * w.x + ty.zw * w.y + tz.zw * w.z;
        g = vR0 * g.x + vR1 * g.y + vR2 * g.z; float str = layer < .5 ? 2.6 : layer < 1.5 ? 1.1 : layer < 2.5 ? 1.5 : 1.7;
        Surf s; s.gn = N; s.n = normalize(N - (g - N * dot(g, N)) * str); s.alb = pow(vC_.rgb, vec3(2.2)) * mix(.55, 1.5, dt.x); s.alb *= mix(vec3(1.), uTint, step(.02, vS_.y));
        s.rough = clamp(vS_.x + (dt.y - .5) * .45, .1, 1.); s.metal = vS_.y; s.ao = vC_.a; ${kind === 'vm' ? 'if (uGore > .01) { float bn = texture(uNoise, vB * 2.1).r * .62 + texture(uNoise, vB * vec3(9., 3., 9.)).g * .38; float bl = smoothstep(bn - .05, bn + .05, uGore * .62) * step(.02, vS_.y); s.alb = mix(s.alb, vec3(.085, .0035, .003), bl * .92); s.rough = mix(s.rough, .2, bl); s.metal = mix(s.metal, .0, bl); }' : ''} float gl = vS_.z * 4.; s.emis = pow(vC_.rgb, vec3(2.2)) * gl * uGlow * 2.2;
        vec3 V = normalize(uCam - vP); float fr = pow(clamp(1. - dot(s.n, V), 0., 1.), 3.);
        vec3 c = shade(s, vP); ${kind === 'vm' ? 'c += (s.alb * .75 + .012 * s.metal) * vec3(1., .86, .72) * s.ao * (.3 + .7 * clamp(dot(s.n, normalize(V + vec3(0., .9, 0.))), 0., 1.)); c += vec3(.05, .04, .032) * fr;' : ''} c += uRim.rgb * uRim.a * fr; c = mix(c, vec3(2.6, .5, .3) * (.25 + fr), uHit); c += edge;
        if (uGhost > 0.) c = c * .7 + vec3(.1, .28, .4) * (fr * 2.2 + .12);
        o = safe(c); }`,
  });
}
/** depth-only variant for the shadow atlas */
export function shadowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide, colorWrite: false,
    vertexShader: VS_COMMON + `void main(){ mat4 m = modelMatrix;
      #ifdef USE_INSTANCING
      m = m * instanceMatrix;
      #endif
      #ifdef USE_SKINNING
      m = m * (getBoneMatrix(skinIndex.x) * skinWeight.x + getBoneMatrix(skinIndex.y) * skinWeight.y + getBoneMatrix(skinIndex.z) * skinWeight.z + getBoneMatrix(skinIndex.w) * skinWeight.w);
      #endif
      gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.); }`,
    fragmentShader: `precision highp float; layout(location = 0) out vec4 o; void main(){ o = vec4(1.); }`,
  });
}
