/** Photographs every item model once under warm studio light. */
import * as THREE from 'three';
import { ITEMS, Item, RARITY } from '../../shared/defs';
import type { MonsterKind } from '../../shared/dungeon';
import { geo, models } from '../render/assets';
import { itemModel } from '../things';

const S = 144; const cache = new Map<string, string>(); let kit: { r: THREE.WebGLRenderer; rt: THREE.WebGLRenderTarget; scene: THREE.Scene; cam: THREE.OrthographicCamera; mat: THREE.ShaderMaterial; m: THREE.Mesh; cv: HTMLCanvasElement } | null = null;
export function initIcons(r: THREE.WebGLRenderer) {
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: 'in vec4 acol; in vec4 asurf; out vec3 vN; out vec4 vC; out vec4 vS; out vec3 vP; void main(){ vN = mat3(modelMatrix) * normal; vC = acol; vS = asurf; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `precision highp float; in vec3 vN; in vec4 vC; in vec4 vS; in vec3 vP; layout(location = 0) out vec4 o;
      float spec(vec3 N, vec3 L, vec3 V, float r){ vec3 H = normalize(L + V); return pow(max(dot(N, H), 0.), mix(90., 6., r)) * mix(2.4, .25, r); }
      vec3 env(vec3 R, float r){ float h = R.y * .5 + .5; vec3 a = mix(vec3(.05, .035, .025), vec3(.5, .42, .34), smoothstep(.35, .95, h)); a += vec3(1.5, 1.1, .7) * smoothstep(mix(.93, .55, r), 1., dot(R, normalize(vec3(.6, .7, .5)))); a += vec3(.3, .42, .7) * smoothstep(.5, 1., dot(R, normalize(vec3(-.9, .1, .3)))); return a; }
      void main(){ vec3 N = normalize(vN), V = vec3(0., 0., 1.); if (N.z < 0.) N = -N; vec3 alb = pow(vC.rgb, vec3(2.2)); float r = vS.x, m = vS.y, ao = vC.a; vec3 A = normalize(vec3(.6, .75, .7)), B = normalize(vec3(-.9, .15, .35));
        vec3 f0 = mix(vec3(.04), alb, m), c = alb * (1. - m) * (max(dot(N, A), 0.) * vec3(2.5, 2.1, 1.65) + max(dot(N, B), 0.) * vec3(.45, .6, .95) + .3) * ao;
        c += f0 * (spec(N, A, V, r) * vec3(3., 2.5, 1.9) + spec(N, B, V, r) * vec3(.7, .95, 1.5)); c += f0 * env(reflect(-V, N), r) * (1.9 - r) * ao; c += pow(1. - N.z, 3.) * vec3(.32, .3, .3) * .4; c += alb * vS.z * 4. * 1.5;
        c *= 1.25; c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); o = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.); }`,
  });
  const m = new THREE.Mesh(new THREE.BufferGeometry(), mat), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10); m.frustumCulled = false; scene.add(m); const cv = document.createElement('canvas'); cv.width = cv.height = S; kit = { r, rt: new THREE.WebGLRenderTarget(S * 2, S * 2, { samples: 4 }), scene, cam, mat, m, cv };
}
export function itemIcon(it: Item): string {
  const long = !!ITEMS[it.b].weapon; const v = long && it.b.endsWith('_h') ? 1.3 : long && it.b.endsWith('_f') ? 0.7 : 1; return shoot(itemModel(it), long ? new THREE.Euler(0, ITEMS[it.b].weapon === 'bow' ? 1.25 : 0.5, -0.78, 'ZYX') : it.b === 'coins' || it.b === 'tome' || it.b === 'crown' ? new THREE.Euler(0.75, 0.6, 0) : new THREE.Euler(0.28, 0.55 + Math.PI, 0), 0, v);
}
/** head and shoulders of a creature */
export const portrait = (kind: MonsterKind) => kind === 'mimic' ? shoot('pr_mimic', new THREE.Euler(0.3, 0.5 + Math.PI, 0)) : kind === 'censer' ? shoot('pr_censer', new THREE.Euler(0.12, 0.4, 0)) : shoot('ch_' + kind, new THREE.Euler(0.06, 0.42 + Math.PI, 0), kind === 'gargoyle' ? 0.62 : 0.46);
function shoot(name: string, turn: THREE.Euler, bust = 0, wide = 1): string {
  const key = name + wide, have = cache.get(key); if (have) return have; if (!kit || !models.has(name)) return ''; const { r, rt, scene, cam, m, cv } = kit; m.geometry = geo(name); const b = m.geometry.boundingBox!, c = b.getCenter(new THREE.Vector3());
  const q = new THREE.Quaternion().setFromEuler(turn); m.quaternion.copy(q); m.scale.set(wide, 1, wide); m.position.copy(c).applyQuaternion(q).negate(); m.updateMatrixWorld();
  const p = m.geometry.attributes.position, v = new THREE.Vector3(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  const tall = y1 - y0, h = bust ? tall * bust * 0.5 : Math.max(x1 - x0, tall) * 0.56, cx = (x0 + x1) / 2, cy = bust ? y1 - h * 0.94 : (y0 + y1) / 2; cam.left = cx - h; cam.right = cx + h; cam.top = cy + h; cam.bottom = cy - h; cam.updateProjectionMatrix();
  const old = r.getRenderTarget(), ac = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(true, true, false); r.autoClear = false; r.render(scene, cam); const n = S * 2, px = new Uint8Array(n * n * 4); r.readRenderTargetPixels(rt, 0, 0, n, n, px); r.setRenderTarget(old); r.autoClear = ac; r.setClearColor(cc, ca);
  const t = document.createElement('canvas'); t.width = t.height = n; const g = t.getContext('2d')!, im = g.createImageData(n, n); for (let y = 0; y < n; y++) im.data.set(px.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4); g.putImageData(im, 0, 0);
  const o = cv.getContext('2d')!; o.clearRect(0, 0, S, S); o.imageSmoothingQuality = 'high'; o.drawImage(t, 0, 0, S, S); const url = cv.toDataURL('image/png'); cache.set(key, url); return url;
}
export const itemColor = (it: Item) => { const b = ITEMS[it.b]; return b.type === 'gem' ? (b.value > 200 ? RARITY[4].color : b.value > 80 ? RARITY[3].color : b.value > 40 ? RARITY[2].color : RARITY[0].color) : b.type === 'use' ? '#cdbd98' : RARITY[it.r].color; };
