/** Effect recipes for abilities: what a spell looks and sounds like, whoever casts it. */
import { fwdX, fwdZ } from '../shared/math';
import type { World } from '../shared/world';
import type { Sound } from './audio';
import type { Engine } from './render/engine';
import type { Fx } from './render/fx';

type RGB = [number, number, number];
const R = Math.random, TAU = Math.PI * 2;
export class Magic {
  constructor(private e: Engine, private fx: Fx, private snd: Sound, private w: World, private quake: (x: number, y: number, z: number, k: number, r: number) => void) {}
  private s(n: string, x: number, y: number, z: number, v = 1, r = 1) { this.snd.play(n, { x, y, z, v, r }); }
  private ring(x: number, y: number, z: number, size: number, grow: number, life: number, c: RGB) { this.fx.emit({ x, y, z, size, grow, life, c, kind: 6 }); }
  private spray(x: number, y: number, z: number, n: number, sp: number, up: number, c: RGB, size = 0.022, life = 0.7) { for (let i = 0; i < n; i++) { const a = R() * TAU, v = sp * (0.4 + R() * 0.8); this.fx.emit({ x, y, z, vx: Math.cos(a) * v, vy: up * R(), vz: Math.sin(a) * v, size: size * (0.6 + R() * 0.9), life: life * (0.6 + R() * 0.7), c, kind: 0, drag: 1.8 }); } }

  /** the wind around a spinning body, called every frame; `t` is how long it has been turning */
  whirl(x: number, y: number, z: number, t: number, dt: number, wide: boolean, storm: boolean) {
    const fx = this.fx, k = Math.min(1, t / 1.4), rad = (wide ? 3.3 : 2.5) * (0.85 + 0.15 * k), n = dt * (26 + 40 * k); let q = n; while (R() < q) { q--; const a = R() * TAU, r = rad * (0.7 + R() * 0.45), sp = 6 + 7 * k; fx.emit({ x: x + Math.cos(a) * r, y: y + 0.12 + R() * 0.35, z: z - Math.sin(a) * r, vx: -Math.sin(a) * sp * 0.5, vy: 0.3 + R() * 0.8, vz: -Math.cos(a) * sp * 0.5, size: 0.26, grow: 0.9, life: 0.45 + R() * 0.25, c: [0.21, 0.19, 0.17], a: 0.26, kind: 1, drag: 2.2 }); }
    q = n * 1.1; while (R() < q) { q--; const a = R() * TAU, r = rad * (0.82 + R() * 0.3), sp = 9 + 8 * k; fx.emit({ x: x + Math.cos(a) * r, y: y + 0.55 + R() * 0.9, z: z - Math.sin(a) * r, vx: -Math.sin(a) * sp, vy: (R() - 0.4) * 1.2, vz: -Math.cos(a) * sp, size: 0.008 + R() * 0.008, life: 0.16 + R() * 0.12, c: storm ? [0.7, 0.9, 1.4] : [1, 0.55 - 0.25 * k, 0.32 - 0.2 * k], kind: 2, drag: 1 }); }
    if (R() < dt * (3 + 3 * k)) fx.emit({ x, y: y + 0.07, z, size: rad * 0.55, grow: rad * 1.6, life: 0.24, c: [0.3, 0.2, 0.14], kind: 6, a: 0.26 });
  }
  whirlEnd(x: number, y: number, z: number) { this.ring(x, y + 0.9, z, 0.8, 11, 0.24, [1.1, 0.5, 0.25]); this.fx.dust(x, y, z, 14, 0.5); this.fx.sparks(x, y + 0.9, z, 0, 0, 16, y); this.s('swing_heavy', x, y + 1, z, 1, 0.8); this.s('slam', x, y + 0.4, z, 0.5, 1.3); this.quake(x, y, z, 0.4, 9); }
  /** lightning hops from body to body along the points the server gives */
  bolt(p: number[][]) {
    const fx = this.fx; for (let i = 0; i + 1 < p.length; i++) {
      const [ax, ay, az] = p[i], [bx, by, bz] = p[i + 1], n = Math.max(5, Math.min(20, Math.round(Math.hypot(bx - ax, by - ay, bz - az) * 1.8))), line = (j: number) => Array.from({ length: n + 1 }, (_, q) => { const k = q / n, w = q === 0 || q === n ? 0 : j; return [ax + (bx - ax) * k + (R() - 0.5) * w, ay + (by - ay) * k + (R() - 0.5) * w, az + (bz - az) * k + (R() - 0.5) * w]; });
      fx.arc(line(0.5), [2.4, 4.2, 9], 0.05, 0.22); fx.arc(line(0.75), [1.2, 2.4, 6], 0.026, 0.3); for (const [x, y, z] of line(0.35)) fx.emit({ x, y, z, size: 0.13, grow: -0.4, life: 0.16, c: [0.7, 1.3, 3], kind: 0 });
      fx.sparks(bx, by, bz, 0, 0, 10, by - 1.2, [0.5, 0.8, 1.6]); this.e.addLight(bx, by, bz, [0.45, 0.7, 1.4], 12, 8, 0.2); this.s('zap', bx, by, bz, i ? 0.55 : 0.8, 1 + i * 0.12);
    }
    this.e.addLight(p[0][0], p[0][1], p[0][2], [0.45, 0.7, 1.4], 10, 8, 0.16); this.s('zap', p[0][0], p[0][1], p[0][2], 0.9);
  }
  roar(x: number, y: number, z: number) { for (let i = 0; i < 3; i++) this.ring(x, y + 0.5 + i * 0.5, z, 0.5, 14 - i * 2.4, 0.42, [0.85, 0.24, 0.12]); this.fx.dust(x, y, z, 20, 0.7); this.fx.embers(x, y + 1.2, z, 24, 0.7, [1, 0.12, 0.05]); this.e.addLight(x, y + 1.4, z, [1, 0.2, 0.08], 12, 11, 0.4); this.s('roar', x, y + 1.4, z, 1.15); this.quake(x, y, z, 0.6, 12); }
  doomed(x: number, y: number, z: number) { this.spray(x, y + 1, z, 18, 1.6, 1.4, [0.9, 0.12, 0.35]); this.s('doom', x, y + 1.2, z, 0.9); }
  doomOver(x: number, y: number, z: number) { this.ring(x, y + 1, z, 0.4, 8, 0.35, [1.6, 0.1, 0.3]); this.spray(x, y + 1.1, z, 44, 4.4, 3, [2.6, 0.16, 0.5], 0.03); for (let i = 0; i < 6; i++) this.fx.emit({ x: x + (R() - 0.5) * 0.4, y: y + 0.4 + i * 0.35, z: z + (R() - 0.5) * 0.4, vy: 1.6, size: 0.4, grow: 1, life: 0.7, c: [0.08, 0.01, 0.02], a: 0.6, kind: 1 }); this.e.addLight(x, y + 1.2, z, [1.3, 0.1, 0.25], 20, 10, 0.45); this.s('doom', x, y + 1.2, z, 1, 1.5); this.s('explosion', x, y + 1, z, 0.4, 1.6); this.quake(x, y, z, 0.45, 10); }
  /** returns false when the kind is not one of ours */
  boom(kind: string, x: number, y: number, z: number, r: number, fl: number): boolean {
    const fx = this.fx;
    if (kind === 'pounce') { fx.debris(x, fl, z, 22, fl, [0.2, 0.17, 0.14]); fx.dust(x, fl, z, 18, 0.7); fx.ground.add(2, x, fl, z, r * 0.6, 20, [0.6, 0.25, 0.12]); this.ring(x, fl + 0.08, z, 0.5, r * 4.4, 0.3, [1.1, 0.42, 0.2]); this.e.addLight(x, y + 1, z, [1, 0.35, 0.15], 9, 9, 0.3); this.s('slam', x, y, z, 1.2, 0.95); this.s('grunt', x, y + 1, z, 0.5, 0.8); this.quake(x, y, z, 0.85, 14); }
    else if (kind === 'shock') { fx.ground.add(2, x, fl, z, r * 0.7, 16, [1, 0.75, 0.3]); this.ring(x, fl + 0.07, z, 0.4, r * 4, 0.3, [1.6, 1.1, 0.45]); this.spray(x, fl + 0.2, z, 22, 5, 1.4, [2.4, 1.6, 0.6]); fx.debris(x, fl, z, 10, fl, [0.2, 0.18, 0.15]); this.e.addLight(x, y + 1, z, [1, 0.75, 0.35], 12, 9, 0.3); this.s('smite', x, y, z, 0.6, 1.3); this.quake(x, y, z, 0.5, 11); }
    else if (kind === 'blast') { fx.explosion(x, y, z, r * 0.85, fl); fx.ground.add(2, x, fl, z, r * 0.7, 22, [1, 0.32, 0.06]); this.e.addLight(x, y + 0.5, z, [1, 0.5, 0.15], 28, 12, 0.45); this.s('explosion', x, y, z, 0.8, 1.2); this.quake(x, y, z, 0.6, 14); }
    else return false; return true;
  }
  misc(n: string, x: number, y: number, z: number): boolean {
    const fx = this.fx;
    if (n === 'whirlend') this.whirlEnd(x, y, z); else if (n === 'roar') this.roar(x, y, z);
    else if (n === 'undying') { this.ring(x, y + 1, z, 0.4, 9, 0.5, [1.6, 1.2, 0.5]); fx.embers(x, y + 1, z, 50, 0.7, [1, 0.8, 0.35]); this.e.addLight(x, y + 1.3, z, [1, 0.8, 0.4], 20, 12, 0.7); this.s('holy', x, y + 1, z, 1); }
    else if (n === 'phoenix') { fx.explosion(x, y + 0.9, z, 2.6, y); fx.fire(x, y + 0.4, z, 46, 1.6); this.e.addLight(x, y + 1.3, z, [1, 0.5, 0.15], 40, 15, 0.8); this.s('explosion', x, y + 1, z, 0.9, 0.9); this.s('flash', x, y + 1, z); this.quake(x, y, z, 0.7, 14); }
    else return false; return true;
  }
  /** the moment an ability leaves the hands; `mine` keeps sounds that we already made from doubling */
  cast(k: string, x: number, y: number, z: number, yaw: number) {
    const fx = this.fx, X = fwdX(yaw), Z = fwdZ(yaw), s = (n: string, v = 1, r = 1) => this.s(n, x, y + 1.2, z, v, r);
    switch (k) {
      case 'throw': s('shield_throw'); break;
      case 'chains': s('chains', 1, 1.4); s('hook_throw', 0.9); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + R() * 0.4; fx.arc(Array.from({ length: 8 }, (_, q) => { const d = 6.6 * (1 - q / 7) + 0.5; return [x + Math.cos(a) * d, y + 0.35 + Math.sin((q / 7) * Math.PI) * 0.5, z + Math.sin(a) * d]; }), [1.8, 1.2, 0.5], 0.035, 0.42); } this.ring(x, y + 0.1, z, 7, -13, 0.42, [1.1, 0.75, 0.3]); this.e.addLight(x, y + 1.2, z, [1, 0.72, 0.3], 10, 11, 0.4); break;
      case 'hallow': s('holy', 1.1); this.ring(x, y + 0.08, z, 0.5, 9, 0.45, [1.7, 1.2, 0.5]); this.spray(x, y + 0.2, z, 30, 5, 2, [2.4, 1.7, 0.7]); this.e.addLight(x, y + 1.6, z, [1, 0.78, 0.36], 18, 13, 0.6); break;
      case 'pounce': s('grunt', 0.8, 0.85); s('dash', 0.8); fx.dust(x, y, z, 10, 0.4); break;
      case 'behead': s('swing_heavy', 1.1, 0.72); s('grunt', 0.7, 0.75); this.quake(x, y, z, 0.25, 5); break;
      case 'smoke': s('smoke_pop'); for (let i = 0; i < 34; i++) { const a = R() * TAU, q = 2 + R() * 4; fx.emit({ x, y: y + 0.2 + R() * 0.9, z, vx: Math.cos(a) * q, vy: 0.4 + R(), vz: Math.sin(a) * q, size: 0.5, grow: 1.1, life: 1.2 + R() * 0.7, c: [0.07, 0.07, 0.09], a: 0.75, kind: 1, drag: 2.6 }); } break;
      case 'venom': s('equip', 0.7, 0.8); s('drink', 0.5, 0.7); fx.embers(x + X * 0.5, y + 1.1, z + Z * 0.5, 22, 0.35, [0.3, 1.1, 0.15]); break;
      case 'inferno': s('wall_fire', 1.1); s('flash', 0.6); fx.fire(x, y + 0.2, z, 40, 2.4); fx.embers(x, y + 0.6, z, 40, 2); this.e.addLight(x, y + 1.2, z, [1, 0.45, 0.12], 26, 13, 0.6); this.quake(x, y, z, 0.35, 9); break;
      case 'blast': s('bow_shot', 0.9, 0.8); s('ember_shot', 0.7, 0.8); break;
      case 'grapple': s('grapple'); break;
    }
  }
}
