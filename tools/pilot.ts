/** Plays the real client for testing: presses the same keys a person would. In the browser console: (await import('/tools/pilot.ts')).pilot() */
import { A, CLASSES, MATK, MONSTER_KINDS } from '../shared/defs';
import { clamp, hyp, wrapAngle, yawTo } from '../shared/math';
import type { Game } from '../client/game';
import type { Ent } from '../client/sync';

export interface PilotLog { hits: number; loot: number; chests: number; note: string[]; goal: string; stop: () => void }
export function pilot(opt: { fight?: boolean; loot?: boolean; leave?: boolean; god?: boolean } = {}): PilotLog {
  const k = (window as never as { knell: { game: Game | null; input: { down: Set<string>; mouse: number; tap: number; enabled: boolean } } }).knell, inp = k.input as never as { down: Set<string>; mouse: number; enabled: boolean };
  let path: { x: number; z: number }[] | null = null, gx = 0, gz = 0, pt = 0, last = performance.now(), hold = 0, side = 1, sideT = 0, alive = true, stuck = 0, px = 0, pz = 0; const tried = new Map<number, number>(); const log: PilotLog = { hits: 0, loot: 0, chests: 0, note: [], goal: '', stop: () => { alive = false; inp.down.clear(); inp.mouse = 0; } };
  const key = (c: string, on: boolean) => { if (on) inp.down.add(c); else inp.down.delete(c); };
  const tick = () => {
    if (!alive) return; requestAnimationFrame(tick); const g = k.game, now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; const p = g?.sync.p; if (!g || !p || g.out !== 'alive') { inp.down.clear(); inp.mouse = 0; return; } if (!inp.enabled || g.uiOpen) return;
    for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'ShiftLeft', 'KeyQ', 'KeyE', 'KeyR', 'Digit1']) key(c, false); inp.mouse = 0; const c = CLASSES[g.cls], w = g.w, ranged = c.weapon === 'bow' || c.weapon === 'staff';
    const steer = (x: number, z: number) => { const a = wrapAngle(yawTo(x, z) - g.yaw); if (Math.abs(a) < 1.17) key('KeyW', true); if (Math.abs(a) > 1.97) key('KeyS', true); if (a > 0.39 && a < 2.75) key('KeyA', true); if (a < -0.39 && a > -2.75) key('KeyD', true); };
    const safe = (x: number, z: number) => w.navOpen(p.x + x * 0.9, p.z + z * 0.9) && w.navOpen(p.x + x * 1.7, p.z + z * 1.7); const strafe = () => { const rx = Math.cos(g.yaw), rz = -Math.sin(g.yaw); if (!safe(rx * side, rz * side)) { side = -side; if (!safe(rx * side, rz * side)) return false; } key(side > 0 ? 'KeyD' : 'KeyA', true); return true; };
    const aim = (yaw: number, pitch: number, rate: number) => { g.yaw = wrapAngle(g.yaw + clamp(wrapAngle(yaw - g.yaw), -rate * dt, rate * dt)); g.pitch += clamp(pitch - g.pitch, -rate * dt, rate * dt); };
    const go = (x: number, z: number, stop: number) => { if (hyp(x - p.x, z - p.z) < stop) return true; if (!path || hyp(x - gx, z - gz) > 1 || (pt -= dt) < 0) { gx = x; gz = z; path = w.path(p.x, p.z, x, z, 16000); pt = 2; } if (!path?.length) return false; while (path.length > 1 && hyp(path[0].x - p.x, path[0].z - p.z) < 0.7) path.shift(); const n = path[0]; steer(n.x - p.x, n.z - p.z); aim(yawTo(n.x - p.x, n.z - p.z), -0.05, 4); return false; };
    stuck = hyp(p.x - px, p.z - pz) < 0.02 ? stuck + dt : 0; px = p.x; pz = p.z; const foes: { o: Ent; d: number }[] = []; for (const o of g.sync.ents.values()) { if (o.dead || !o.shown || g.isMate(o.id) || o.id === g.me) continue; const d = hyp(o.s.x - p.x, o.s.z - p.z); if (d < (ranged ? 16 : 9) && w.los(p.x, p.y + 1.5, p.z, o.s.x, o.s.y + 1, o.s.z)) foes.push({ o, d }); } foes.sort((a, b) => a.d - b.d); const f = foes[0]; const t = g.time, hp = p.hp / g.sync.d.hpMax; if ((sideT -= dt) < 0) { side = Math.random() < 0.5 ? -1 : 1; sideT = 0.6 + Math.random(); }
    if (hp < 0.5 && g.inv.belt[0]?.b === 'p_hp' && p.act === A.NONE) key('Digit1', true);
    const open = g.portals.find((q) => q.open && (q.souls > 0 || q.final));
    if (f && opt.fight !== false && !(open && opt.leave !== false && f.d > 5)) {
      log.goal = 'fight ' + f.o.k; const s = f.o.s, dx = s.x - p.x, dz = s.z - p.z; const T = ranged ? f.d / (c.weapon === 'bow' ? 52 : 27) : 0; aim(yawTo(dx, dz), Math.atan2(s.y + f.o.h * 0.68 + (c.weapon === 'bow' ? 3.5 * T * T : 0) - (p.y + 1.62), Math.max(0.5, f.d)), 7); const face = Math.abs(wrapAngle(yawTo(dx, dz) - g.yaw)) < 0.25;
      const kind = f.o.k >= 16 ? MONSTER_KINDS[f.o.k - 16] : null; let danger = false; if (kind) { const at = MATK[kind][(s as { atk?: number }).atk ?? 0]; danger = (s.act === A.LIGHT || s.act === A.HEAVY) && !!at && at.wind - s.t < 0.2 && at.wind - s.t > 0 && f.d < at.reach + 1; } else danger = (s.act === A.LIGHT || s.act === A.HEAVY) && s.t > 0.12 && s.t < 0.35 && f.d < 3;
      const reach = c.light[0].reach + f.o.r * 0.8; if (danger && !ranged && (g.cls === 'warden' || g.cls === 'reaver')) { inp.mouse = 2; } else if (danger && p.stam > 30) { if (strafe()) key('ShiftLeft', true); }
      else if (ranged) { if (f.d < 5 && safe(Math.sin(g.yaw), Math.cos(g.yaw))) key('KeyS', true); else strafe(); hold += dt; if (face && hold < 0.95) inp.mouse = 1; if (hold > 1.05) hold = 0; } else { if (f.d > reach * 0.85) { if (safe(dx / f.d, dz / f.d)) steer(dx, dz); else go(s.x, s.z, 0.5); } else strafe(); if (face && f.d < reach && (now / 90 | 0) % 2) inp.mouse = 1; }
      if (face && f.d < 6 && Math.random() < dt * 0.5) key(['KeyQ', 'KeyE', 'KeyR'][Math.random() * 3 | 0], true); return;
    }
    if (stuck > 1.2) { key(side > 0 ? 'KeyD' : 'KeyA', true); key('Space', Math.random() < 0.2); }
    if (open && opt.leave !== false) { log.goal = 'portal'; if (go(open.x, open.z, 1.2)) { aim(yawTo(open.x - p.x, open.z - p.z), 0, 6); key('KeyF', true); } return; }
    let best = 1e9, bx = 0, bz = 0, bid = -1, by = 0; if (opt.loot !== false) { g.things.chests.forEach((q, i) => { const cc = w.d.chests[i]; if (q.want || (tried.get(i) ?? 0) > 6) return; const d = hyp(cc.x - p.x, cc.z - p.z); if (d < best) { best = d; bx = cc.x; bz = cc.z; by = cc.y + 0.5; bid = i; } }); for (const q of g.things.drops.values()) { const d = hyp(q.x - p.x, q.z - p.z); if (d < 5 && d < best && (tried.get(1000 + q.id) ?? 0) < 2) { best = d; bx = q.x; bz = q.z; by = q.y + 0.1; bid = 1000 + q.id; } } }
    if (bid >= 0) { log.goal = 'loot ' + bid; if (go(bx, bz, 1.55)) { tried.set(bid, (tried.get(bid) ?? 0) + dt); aim(yawTo(bx - p.x, bz - p.z), Math.atan2(by - p.y - 1.62, 1.4), 6); key('KeyF', true); } } else { log.goal = 'centre'; go(64, 64, 6); }
  };
  requestAnimationFrame(tick); return log;
}

/** a contact sheet of the next moments: n frames, one every `gap` ms, or whenever `when` says so */
export function sheet(n = 9, gap = 400, when?: () => boolean): Promise<string> {
  const e = (window as never as { knell: { engine: { render(d: number): void; r: { domElement: HTMLCanvasElement } } } }).knell.engine, was = e.render.bind(e), cols = Math.ceil(Math.sqrt(n)), W = 1600, w = W / cols, h = (w * 9) / 16, c = document.createElement('canvas'); c.width = W; c.height = h * Math.ceil(n / cols); const g = c.getContext('2d')!; let i = 0, last = -1e9; document.querySelector('#sheet')?.remove();
  return new Promise((ok) => { const end = () => { e.render = was; c.id = 'sheet'; c.style.cssText = 'position:fixed;inset:0;z-index:999;width:100vw;background:#000'; c.onclick = () => c.remove(); document.body.append(c); ok(`${i} кадров`); }; const t = setTimeout(end, 30000); e.render = (d) => { was(d); const now = performance.now(); if (now - last < gap || (when && !when())) return; last = now; g.drawImage(e.r.domElement, (i % cols) * w, ((i / cols) | 0) * h, w, h); if (++i >= n) { clearTimeout(t); end(); } }; });
}

/** helpers for trying the game from the console: `(await import('/tools/pilot.ts')).install()` */
export function install() {
  type K = { net: { send(o: object): void }; menu: { extra(s: string): void }; engine: { gpu: number; dynScale: number; r: { domElement: HTMLCanvasElement } }; game: null | { time: number; out: string; sync: { p?: { hp: number }; corrections: number; steps: number; ents: Map<number, { dead: boolean; shown: boolean; dist: number }> } } };
  const w = window as never as Record<string, unknown> & { knell: K; P?: ReturnType<typeof pilot> }, k = w.knell, sleep = (t: number) => new Promise((r) => setTimeout(r, t));
  const until = async (f: () => unknown, t = 24000) => { const a = performance.now(); while (performance.now() - a < t) { if (f()) return true; await sleep(30); } return false; };
  const st = () => { const g = k.game; return { t: g?.time, goal: w.P?.goal, hp: g?.sync.p?.hp, out: g?.out, corr: g?.sync.corrections, steps: g?.sync.steps, gpu: +k.engine.gpu.toFixed(1), s: k.engine.dynScale }; };
  const dive = async (i: number, o?: Parameters<typeof pilot>[0] | null) => { document.querySelector('#sheet')?.remove(); w.P?.stop(); if (k.game) { k.net.send({ t: 'leave' }); await sleep(400); k.menu.extra('crypt'); await sleep(700); } (document.querySelectorAll('.classes button')[i] as HTMLElement).click(); await sleep(900); (document.querySelector('button.go') as HTMLElement).click(); await sleep(300); k.net.send({ t: 'queue', op: 'now' }); if (o !== null) w.P = pilot(o); await until(() => k.game && k.game.time > 1); return st(); };
  const near = (d = 5) => !!k.game && [...k.game.sync.ents.values()].some((o) => !o.dead && o.shown && o.dist < d);
  const dev = async (q: string) => (await (await fetch('/__dev?' + q)).json())[0];
  const key = async (c: string, ms = 60) => { dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c, bubbles: true })); await sleep(ms); dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c, bubbles: true })); };
  const aim = (pitch = -0.1) => { const g = k.game as never as { yaw: number; pitch: number; eye: { x: number; z: number }; sync: { ents: Map<number, { dead: boolean; shown: boolean; dist: number; s: { x: number; z: number } }> } }; const b = [...g.sync.ents.values()].filter((o) => !o.dead && o.shown).sort((x, y) => x.dist - y.dist)[0]; if (b) { g.yaw = Math.atan2(-(b.s.x - g.eye.x), -(b.s.z - g.eye.z)); g.pitch = pitch; } return b?.dist; };
  type Seen = { k: number; h: number; dead: boolean; dist: number; s: { x: number; y: number; z: number } };
  /** keep the camera on the nearest creature of one of these wire kinds */
  let timer = 0; const track = (...ks: number[]) => { clearInterval(timer); if (!ks.length) return; timer = window.setInterval(() => { const g = k.game as never as { yaw: number; pitch: number; eye: { x: number; y: number; z: number }; sync: { ents: Map<number, Seen> } } | null; const b = g && [...g.sync.ents.values()].filter((o) => !o.dead && ks.includes(o.k)).sort((a, b) => a.dist - b.dist)[0]; if (!g || !b) return; g.yaw = Math.atan2(-(b.s.x - g.eye.x), -(b.s.z - g.eye.z)); g.pitch = Math.atan2(b.s.y + b.h * 0.55 - g.eye.y - 1.62, Math.hypot(b.s.x - g.eye.x, b.s.z - g.eye.z)); }, 16); };
  /** clear the room, call a creature and take a contact sheet of the fight */
  const show = async (what: string, kind: number, n = 12, gap = 420, wait = 900) => { document.querySelector('#sheet')?.remove(); await dev('i=1&hp=9999&clear'); await sleep(250); await dev('spawn=' + what); track(kind); await sleep(wait); return sheet(n, gap); };
  /** start a match in a chosen dungeon and walk into its boss */
  const boss = async (seed: number, kind: string, cls = 0, more = '') => { track(); await dev('seed=' + seed); await dive(cls, null); await until(() => k.game?.sync.p, 15000); await sleep(1500); await dev(`i=1&hp=9999&to=${kind}&r=6&${more}`); track(MONSTER_KINDS.indexOf(kind as never) + 16); };
  Object.assign(w, { track, show, boss, key, aim, sleep, until, st, dive, near, dev, sheet, wipe: () => document.querySelector('#sheet')?.remove() }); return 'ok';
}
