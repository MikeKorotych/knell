import { BTN } from '../shared/defs';

/** physical keys, so the layout (Russian or Latin) never matters */
export const KEYS: Record<string, number> = { Space: BTN.JUMP, ShiftLeft: BTN.DASH, ShiftRight: BTN.DASH, ControlLeft: BTN.SNEAK, KeyC: BTN.SNEAK, KeyF: BTN.USE, KeyQ: BTN.Q, KeyE: BTN.E, KeyR: BTN.R, Digit1: BTN.C1, Digit2: BTN.C2, Digit3: BTN.C3, KeyT: BTN.LAMP };
export class Input {
  down = new Set<string>(); private tap = 0; private mouse = 0; dx = 0; dy = 0; locked = false; enabled = false; onKey: (code: string, down: boolean) => boolean | void = () => {}; onLock: (v: boolean) => void = () => {}; private lastUnlock = 0; private retry = 0; private wanted = 0;
  /** true: the system pointer speed and acceleration apply; false: raw counts from the mouse */
  accel = false;
  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement)?.tagName === 'INPUT') return; if (e.repeat) { if (this.enabled) e.preventDefault(); return; } if (this.onKey(e.code, true)) { e.preventDefault(); return; } this.down.add(e.code); const k = KEYS[e.code]; if (k && this.enabled) this.tap |= k; if (this.enabled && (e.code === 'Tab' || e.code === 'Space' || e.ctrlKey || e.code.startsWith('F') === false && e.altKey)) e.preventDefault(); });
    addEventListener('keyup', (e) => { this.down.delete(e.code); this.onKey(e.code, false); });
    addEventListener('blur', () => { this.down.clear(); this.mouse = 0; this.tap = 0; });
    el.addEventListener('mousedown', (e) => { if (!this.enabled) return; if (!this.locked) { this.lock(); return; } const k = e.button === 0 ? BTN.LMB : e.button === 2 ? BTN.RMB : 0; this.mouse |= k; this.tap |= k; e.preventDefault(); });
    addEventListener('mouseup', (e) => { this.mouse &= ~(e.button === 0 ? BTN.LMB : e.button === 2 ? BTN.RMB : 0); });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (!this.locked) return; const x = e.movementX, y = e.movementY; if (Math.abs(x) > 600 || Math.abs(y) > 600) return; this.dx += x; this.dy += y; });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; if (this.locked && !this.wanted) { this.locked = false; document.exitPointerLock(); return; } if (!this.locked) { this.mouse = 0; this.lastUnlock = performance.now(); } this.onLock(this.locked); });
  }
  lock() { clearTimeout(this.retry); if (this.locked) return; const mine = (this.wanted = performance.now() || 1), still = () => mine === this.wanted && this.enabled && !this.locked; const go = () => { try { const p = (this.el as HTMLElement & { requestPointerLock(o?: object): Promise<void> | void }).requestPointerLock({ unadjustedMovement: !this.accel }); if (p) p.catch(() => { if (!still()) return; const q = this.el.requestPointerLock() as unknown as Promise<void> | undefined; q?.catch?.(() => {}); }); } catch { /* the browser asks for a click first */ } }; const wait = 1300 - (performance.now() - this.lastUnlock); if (this.lastUnlock && wait > 0) this.retry = window.setTimeout(() => { if (still()) go(); }, wait); go(); }
  unlock() { this.wanted = 0; clearTimeout(this.retry); if (document.pointerLockElement) document.exitPointerLock(); }
  /** the buttons for one step; short taps between two steps still count once */
  buttons(ui: boolean): number { let b = this.tap; this.tap = 0; for (const c of this.down) b |= KEYS[c] ?? 0; if (!ui) b |= this.mouse; else b &= ~(BTN.LMB | BTN.RMB); return this.enabled ? b : 0; }
  move(): [number, number] { if (!this.enabled) return [0, 0]; const d = this.down, x = (d.has('KeyD') || d.has('ArrowRight') ? 1 : 0) - (d.has('KeyA') || d.has('ArrowLeft') ? 1 : 0), z = (d.has('KeyS') || d.has('ArrowDown') ? 1 : 0) - (d.has('KeyW') || d.has('ArrowUp') ? 1 : 0); return [x, z]; }
  look(): [number, number] { const o: [number, number] = [this.dx, this.dy]; this.dx = this.dy = 0; return o; }
}
