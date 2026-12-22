import * as THREE from 'three';

/** Every surface texture is computed on the GPU at start-up: no image files, no seams, exact control over the look. */
export const TEX = { ashlar: 0, brick: 1, flag: 2, cobble: 3, rock: 4, marble: 5, plaster: 6, planks: 7, trim: 8, dirt: 9 } as const;
const LAYERS = 10;

const NOISE = /* glsl */ `
precision highp float;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  vec2 a = mod(i, per), b = mod(i + 1., per);
  return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y); }
float fbm(vec2 p, float per, int o){ float s = 0., a = .5, t = 0.; for (int i = 0; i < 8; i++) { if (i >= o) break; s += a * vn(p, per); t += a; p = p * 2. + 17.; per *= 2.; a *= .5; } return s / t; }
float ridge(vec2 p, float per, int o){ float s = 0., a = .5, t = 0.; for (int i = 0; i < 8; i++) { if (i >= o) break; s += a * (1. - abs(vn(p, per) * 2. - 1.)); t += a; p = p * 2. + 31.; per *= 2.; a *= .5; } return s / t; }
vec3 voro(vec2 p, float per){ vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9.; vec2 id = vec2(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 c = mod(i + g, per); vec2 o = h22(c + 3.7) * .8 + .1; float d = length(g + o - f); if (d < d1) { d2 = d1; d1 = d; id = c; } else if (d < d2) d2 = d; }
  return vec3(d2 - d1, h21(id + 9.1), h21(id + 41.3)); }
`;
const HEIGHT = NOISE + /* glsl */ `
in vec2 vUv; uniform int uLayer; layout(location = 0) out vec4 o;
// returns edge distance (0 at the joint), id noise
vec4 blocks(vec2 uv, vec2 n, float stag, float wob){
  vec2 p = uv * n; float row = floor(p.y);
  p.x += mod(row, 2.) * stag + (h21(vec2(mod(row, n.y), 5.)) - .5) * .35;
  p += (vec2(vn(uv * 24., 24.), vn(uv * 24. + 9., 24.)) - .5) * wob;
  vec2 c = floor(p); c.x = mod(c.x, n.x); c.y = mod(c.y, n.y); vec2 f = fract(p);
  float split = step(.72, h21(c + 21.)) ; if (split > .5) { f.x = fract(f.x * 2.); c += vec2(100., 0.) * step(.5, fract(p.x)); }
  vec2 e = min(f, 1. - f) / n * vec2(split > .5 ? .5 : 1., 1.);
  return vec4(min(e.x, e.y), h21(c + 1.3), h21(c + 7.7), h21(c + 13.1)); }
void main(){
  vec2 uv = vUv; float h = 0., rough = .85, id = 0., cav = 0.; vec3 a = vec3(.2);
  float big = fbm(uv * 4., 4., 5), fine = fbm(uv * 48., 48., 4), med = fbm(uv * 14., 14., 5);
  if (uLayer == 0 || uLayer == 1 || uLayer == 8) {
    vec4 b = uLayer == 0 ? blocks(uv, vec2(5., 8.), .5, .035) : uLayer == 1 ? blocks(uv, vec2(10., 20.), .5, .09) : blocks(uv, vec2(4., 4.), .5, .01);
    float rnd = uLayer == 8 ? .010 : uLayer == 0 ? .016 : .011;
    float chip = smoothstep(.45, .8, fbm(uv * 20. + b.y * 13., 20., 4)) * .012;
    float e = b.x - chip; float body = smoothstep(.0015, rnd, e);
    body = pow(body, .6);
    float crack = smoothstep(.93, .985, ridge(uv * 5. + 3., 5., 4)) * step(.45, b.w);
    float pits = smoothstep(.62, .82, fbm(uv * 36. + 5., 36., 3));
    h = body * (.55 + .3 * b.y) + (med - .5) * .16 * body + (fine - .5) * .1 - crack * .22 - pits * .08;
    float mortar = 1. - smoothstep(.0, rnd * .55, e);
    vec3 s1 = uLayer == 1 ? vec3(.205,.158,.128) : vec3(.215,.205,.195), s2 = uLayer == 1 ? vec3(.115,.085,.074) : vec3(.125,.122,.126);
    a = mix(s2, s1, b.y * .8 + (med - .5) * .7 + .1); a *= mix(vec3(1.), mix(vec3(1.1, 1., .86), vec3(.86, .95, 1.1), b.z), .6);
    a = mix(a, a * .42, smoothstep(.5, .8, big) * .6); a = mix(a, vec3(.055,.05,.046), mortar * .85);
    a *= 1. - crack * .7; a = mix(a, a * 1.5, smoothstep(.55, .95, h) * .35);
    float moss = smoothstep(.56, .74, fbm(uv * 6. + 11., 6., 5) + mortar * .12 - body * .03);
    if (uLayer != 8) { a = mix(a, vec3(.04,.046,.028) * (.6 + fine), moss * .6); h += moss * .05; }
    rough = mix(.82, .95, mortar) - smoothstep(.5, .9, big) * .22 + (fine - .5) * .2; id = b.y; cav = mortar;
  } else if (uLayer == 2 || uLayer == 5) {
    vec4 b = uLayer == 2 ? blocks(uv, vec2(4., 4.), .5, .03) : blocks(uv, vec2(4., 4.), 0., .006);
    float chip = smoothstep(.5, .85, fbm(uv * 16. + b.z * 9., 16., 4)) * (uLayer == 2 ? .02 : .008);
    float e = b.x - chip, body = pow(smoothstep(.001, uLayer == 2 ? .013 : .006, e), .55);
    float crack = smoothstep(.945, .99, ridge(uv * 4. + 7. + b.y * 3., 4., 5)) * step(.35, b.w);
    float wear = smoothstep(.35, .7, med);
    h = body * (.6 + .18 * b.y) + (med - .5) * .12 * body + (fine - .5) * .06 - crack * .2;
    float mortar = 1. - smoothstep(0., .006, e);
    if (uLayer == 2) a = mix(vec3(.095,.09,.088), vec3(.19,.178,.162), b.y * .65 + wear * .4);
    else { float ck = mod(floor(uv.x * 4.) + floor(uv.y * 4.), 2.); float vein = smoothstep(.86, .99, ridge(uv * 3. + vn(uv * 8., 8.) * .6, 3., 5)); a = mix(vec3(.045,.043,.05), vec3(.27,.25,.225), ck * .85); a = mix(a, ck > .5 ? a * .45 : vec3(.2,.17,.12), vein * .7); }
    a = mix(a, a * .4, smoothstep(.52, .8, big) * .65); a = mix(a, vec3(.035,.03,.026), mortar * .9); a *= 1. - crack * .75;
    rough = (uLayer == 2 ? .8 : .42) - wear * .16 + mortar * .3 + (fine - .5) * .22; id = b.y; cav = mortar;
  } else if (uLayer == 3) {
    vec2 q = uv + (vec2(vn(uv * 20., 20.), vn(uv * 20. + 4., 20.)) - .5) * .02; vec3 v = voro(q * 14., 14.);
    float body = pow(smoothstep(.0, .42, v.x), .55);
    h = body * (.5 + v.y * .4) + (fine - .5) * .1; a = mix(vec3(.08,.073,.066), vec3(.2,.185,.165), v.z * .7 + med * .3); a = mix(vec3(.045,.036,.028), a, smoothstep(.05, .25, v.x)); a *= .65 + .6 * med;
    rough = .82 - .25 * smoothstep(.4, .7, big); id = v.y; cav = 1. - body;
  } else if (uLayer == 4) {
    float r1 = ridge(uv * 4. + vn(uv * 6., 6.) * .7, 4., 7), r2 = fbm(uv * 10. + r1, 10., 5); vec3 v = voro(uv * 7. + (r2 - .5) * .9, 7.);
    h = r1 * .55 + r2 * .35 + smoothstep(0., .3, v.x) * .22 * v.y; a = mix(vec3(.062,.06,.064), vec3(.2,.19,.175), h * h * 1.25); a = mix(a, vec3(.05,.07,.045), smoothstep(.55, .75, big) * .55); a *= .75 + fine * .5;
    rough = .86 - smoothstep(.5, .75, fbm(uv * 5. + 2., 5., 4)) * .4; cav = 1. - h;
  } else if (uLayer == 6) {
    float peel = smoothstep(.5, .53, fbm(uv * 5. + 1., 5., 6)); vec4 b = blocks(uv, vec2(8., 16.), .5, .08); float body = pow(smoothstep(.001, .012, b.x), .6);
    float plaster = .78 + (med - .5) * .12 + (fine - .5) * .04; h = mix(plaster, body * .55 + (fine - .5) * .1, peel);
    a = mix(vec3(.2,.185,.165) * (.65 + med * .5), mix(vec3(.09,.07,.06), vec3(.17,.13,.11), b.y) * (.4 + .6 * body), peel); a = mix(a, a * .4, smoothstep(.45, .8, big) * .7);
    rough = .92 - (fine - .5) * .1; cav = peel;
  } else if (uLayer == 7) {
    float n = 7.; float row = floor(uv.x * n); float f = fract(uv.x * n); float yy = uv.y + h21(vec2(row, 3.)); float seg = floor(yy * 2.); float r = h21(vec2(row, mod(seg, 2.)) + 4.);
    float e = min(min(f, 1. - f) / n, min(fract(yy * 2.), 1. - fract(yy * 2.)) * .5); float body = pow(smoothstep(.0005, .006, e), .6);
    float g = fbm(vec2(uv.x * 90. + r * 40., uv.y * 5.) + vec2(vn(uv * 6., 6.) * 2.5, 0.), 90., 4); float knot = smoothstep(.8, .95, vn(vec2(uv.x * n * 1.5, uv.y * 6.) + r * 9., 6.));
    h = body * (.65 + r * .2) - g * .22 - knot * .1; a = mix(vec3(.045,.028,.018), vec3(.17,.11,.068), g * .7 + r * .3); a *= .4 + .6 * body; a = mix(a, a * .35, knot * .7); a *= .7 + med * .5;
    rough = .72 + g * .2; id = r; cav = 1. - body;
  } else {
    float s = smoothstep(.62, .8, fbm(uv * 22., 22., 3)); vec3 v = voro(uv * 26., 26.); float peb = smoothstep(.25, .5, v.x) * step(.72, v.y);
    h = big * .5 + med * .3 + fine * .15 + peb * .22; a = mix(vec3(.05,.037,.026), vec3(.13,.1,.074), med * .7 + fine * .4); a = mix(a, vec3(.17,.16,.15), peb * .7); a *= .7 + big * .5; rough = .95 - smoothstep(.55, .75, big) * .45 * (1. - peb); cav = s;
  }
  o = vec4(pow(clamp(a, 0., 1.), vec3(1. / 2.2)), clamp(h, 0., 1.));
  if (uLayer < 0) o = vec4(rough, id, cav, 1.);
  ROUGH
}`;
const FS_COLOR = HEIGHT.replace('ROUGH', '');
const FS_ROUGH = HEIGHT.replace('ROUGH', 'o = vec4(clamp(rough, .08, 1.), id, cav, clamp(h, 0., 1.));');
const FS_NORMAL = /* glsl */ `
precision highp float; precision highp sampler2DArray; in vec2 vUv; uniform sampler2DArray uSrc; uniform float uL; uniform float uStr; layout(location = 0) out vec4 o;
float H(vec2 p){ return textureLod(uSrc, vec3(p, uL), 0.).a; }
void main(){ float e = 1. / 1024.; float c = H(vUv);
  vec2 g = vec2(H(vUv + vec2(e, 0.)) - H(vUv - vec2(e, 0.)), H(vUv + vec2(0., e)) - H(vUv - vec2(0., e)));
  g += .5 * vec2(H(vUv + vec2(2.*e, 0.)) - H(vUv - vec2(2.*e, 0.)), H(vUv + vec2(0., 2.*e)) - H(vUv - vec2(0., 2.*e)));
  float ao = 0.; for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996, r = (2. + float(i) * 2.2) * e; ao += clamp((H(vUv + vec2(cos(a), sin(a)) * r) - c) * 2.6, 0., 1.); }
  ao = 1. - clamp(ao / 16. * 1.7, 0., .92);
  vec2 n = clamp(-g * uStr, -1., 1.); o = vec4(n * .5 + .5, textureLod(uSrc, vec3(vUv, uL), 0.).r, ao); }`;
/** small tiling detail for sculpted models: rg slope, b tint, a roughness */
const FS_DETAIL = NOISE + /* glsl */ `
in vec2 vUv; uniform int uLayer; layout(location = 0) out vec4 o;
float H(vec2 uv){
  if (uLayer == 0) return fbm(uv * 12., 12., 6) * .8 + ridge(uv * 7., 7., 5) * .5 - smoothstep(.6, .8, fbm(uv * 30., 30., 3)) * .25;
  if (uLayer == 1) { float s = 0.; for (int i = 0; i < 3; i++) { float a = float(i); s += smoothstep(.8, .97, vn(vec2(uv.x * (4. + a * 3.) , uv.y * 130.) + a * 7. + uv.x * a * 2., 130.)) * .22; } vec2 q = uv.yx; s += smoothstep(.82, .98, vn(vec2(q.x * 5., q.y * 110.), 110.)) * .2; return fbm(uv * 16., 16., 4) * .45 - s + smoothstep(.62, .75, fbm(uv * 9., 9., 4)) * .1; }
  if (uLayer == 2) { vec2 p = uv * 56.; float w = sin(p.x * 6.2832) * sin(p.y * 6.2832); return (max(sin(p.x * 6.2832 + step(0., sin(p.y * 3.1416)) * 3.14), 0.) * .3 + w * .12) + fbm(uv * 10., 10., 5) * .7; }
  if (uLayer == 3) return fbm(vec2(uv.x * 70., uv.y * 5.) + vn(uv * 5., 5.) * 1.5, 70., 4) * .9 + fine_(uv);
  return fbm(uv * 26., 26., 5) * .6 + smoothstep(.5, .8, fbm(uv * 60., 60., 2)) * .25; }
void main(){ float e = 1. / 512.; float c = H(vUv); vec2 g = vec2(H(vUv + vec2(e, 0.)) - H(vUv - vec2(e, 0.)), H(vUv + vec2(0., e)) - H(vUv - vec2(0., e)));
  o = vec4(clamp(g * 1.6, -.5, .5) + .5, clamp(.5 + (c - .45) * .9, 0., 1.), clamp(.5 + (fbm(vUv * 9. + 5., 9., 5) - .5) * 1.4, 0., 1.)); }`.replace('float H(vec2 uv){', 'float fine_(vec2 uv){ return fbm(uv * 40., 40., 2) * .1; }\nfloat H(vec2 uv){');

const VS = `out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

export interface WorldTextures { albedo: THREE.Texture; normal: THREE.Texture; detail: THREE.Texture; noise: THREE.Texture }

/** Every layer gets a program of its own, built side by side: one program with all the branches keeps a new player waiting for six seconds on a frozen page. */
export async function bakeTextures(r: THREE.WebGLRenderer, size = 1024): Promise<WorldTextures> {
  const scene = new THREE.Scene(), cam = new THREE.Camera();
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
  quad.frustumCulled = false; scene.add(quad);
  const mk = (s: number, l: number, mips = true, type: THREE.TextureDataType = THREE.UnsignedByteType) => {
    const rt = new THREE.WebGLArrayRenderTarget(s, s, l, { depthBuffer: false, type, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter });
    rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; rt.texture.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return rt;
  };
  const mat = (fs: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
  const draw = (rt: THREE.WebGLArrayRenderTarget, l: number, m: THREE.ShaderMaterial) => { quad.material = m; r.setRenderTarget(rt, l); r.render(scene, cam); };
  const each = (fs: string, n: number) => Array.from({ length: n }, (_, i) => mat(fs.replace('uniform int uLayer;', `const int uLayer = ${i};`), {}));
  const albedo = mk(size, LAYERS), data = mk(size, LAYERS, false, THREE.HalfFloatType), normal = mk(size, LAYERS), detail = mk(512, 5);
  const mc = each(FS_COLOR, LAYERS), mr = each(FS_ROUGH, LAYERS), md = each(FS_DETAIL, 5), mn = mat(FS_NORMAL, { uSrc: { value: data.texture }, uL: { value: 0 }, uStr: { value: 5 } });
  const all = [...mc, ...mr, ...md, mn], kit = new THREE.Scene(); for (const m of all) { const q = new THREE.Mesh(quad.geometry, m); q.frustumCulled = false; kit.add(q); } r.setRenderTarget(albedo, 0); const ready = r.compileAsync(kit, cam); r.setRenderTarget(null); await ready;
  for (let i = 0; i < LAYERS; i++) { draw(albedo, i, mc[i]); draw(data, i, mr[i]); }
  for (let i = 0; i < LAYERS; i++) { mn.uniforms.uL.value = i; mn.uniforms.uStr.value = [5.5, 4.5, 4.5, 4.5, 6, 2.4, 4, 3.6, 4, 3.2][i]; draw(normal, i, mn); }
  for (let i = 0; i < 5; i++) draw(detail, i, md[i]);
  r.setRenderTarget(null);
  data.dispose(); for (const m of all) m.dispose();
  // tiling 3D noise for fog and gloom
  const n = 48, buf = new Uint8Array(n * n * n * 2);
  const lat = (p: number, seed: number) => { const g = new Float32Array(p * p * p); let s = seed; for (let i = 0; i < g.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; g[i] = (s >>> 8) / 16777216; } return g; };
  const samp = (g: Float32Array, p: number, x: number, y: number, z: number) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let u = x - xi, v = y - yi, w = z - zi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const q = (a: number, b: number, c: number) => g[((c % p) * p + (b % p)) * p + (a % p)]; const L = (a: number, b: number, t: number) => a + (b - a) * t; return L(L(L(q(xi, yi, zi), q(xi + 1, yi, zi), u), L(q(xi, yi + 1, zi), q(xi + 1, yi + 1, zi), u), v), L(L(q(xi, yi, zi + 1), q(xi + 1, yi, zi + 1), u), L(q(xi, yi + 1, zi + 1), q(xi + 1, yi + 1, zi + 1), u), v), w); };
  const A = [lat(4, 7), lat(8, 11), lat(16, 13)], B = [lat(6, 17), lat(12, 23), lat(24, 29)];
  let k = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const f = 1 / n; buf[k++] = 255 * (0.55 * samp(A[0], 4, x * 4 * f, y * 4 * f, z * 4 * f) + 0.3 * samp(A[1], 8, x * 8 * f, y * 8 * f, z * 8 * f) + 0.15 * samp(A[2], 16, x * 16 * f, y * 16 * f, z * 16 * f)); buf[k++] = 255 * (0.55 * samp(B[0], 6, x * 6 * f, y * 6 * f, z * 6 * f) + 0.3 * samp(B[1], 12, x * 12 * f, y * 12 * f, z * 12 * f) + 0.15 * samp(B[2], 24, x * 24 * f, y * 24 * f, z * 24 * f)); }
  const noise = new THREE.Data3DTexture(buf, n, n, n);
  noise.format = THREE.RGFormat; noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping; noise.minFilter = noise.magFilter = THREE.LinearFilter; noise.unpackAlignment = 1; noise.needsUpdate = true;
  return { albedo: albedo.texture, normal: normal.texture, detail: detail.texture, noise };
}
