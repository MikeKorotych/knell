/** Mixer, space and score. Sounds come from synth.ts or, where a recording exists, from public/assets/audio; walls muffle them, halls answer. */
import { clamp, damp } from '../shared/math';
import { LOOPS, RECIPES, impulse } from './synth';
export interface PlayOpts { x?: number; y?: number; z?: number; v?: number; r?: number; delay?: number; near?: number }
/** recordings by sound name: files, loudness against the computed sound, for a loop the seconds of crossfade, for a swelling sound the second of its loudest moment */
export interface Take { f: string[]; v?: number; loop?: number; top?: number }
const DIR = '/assets/audio/', SONGS = ['lobby', 'explore', 'combat', 'final'] as const;
/** what a menu needs is made first, voices of beasts last */
const turn = (n: string) => (/^(ui_|gate_|lobby_|descend|bell_ui|coin|equip|pick|level|music_lobby)/.test(n) ? 0 : /^(growl|music_)/.test(n) ? 2 : 1);
/** sounds that come from a place in the world need one channel */
const placed = (n: string) => turn(n) > 0 && !/^(music_|wind|drone|whisper)/.test(n);
interface Loop { g: GainNode; f: BiquadFilterNode; p: PannerNode | null; src: AudioBufferSourceNode; v: number; want: number; song: string; from: number }
const LOUD = new Set(['bell_far', 'explosion', 'smite', 'slam', 'growl_ringer', 'growl_abbess', 'growl_king', 'growl_butcher', 'portal_open', 'meteor_fall', 'scream', 'knell_rise', 'flood', 'stone_crack', 'burst', 'chant']);
type Mood = 'off' | 'lobby' | 'explore' | 'combat' | 'final';
/** minor chords as semitones from A */
const PROG = [[5, 8, 12, 17], [1, 5, 8, 13], [-2, 5, 10, 14], [0, 4, 7, 12]];

/** generators sometimes hand out an empty take: below -50 dB there is only hiss */
export const mute = (b: AudioBuffer) => { for (let j = 0; j < b.numberOfChannels; j++) for (const v of b.getChannelData(j)) if (v > 0.003 || v < -0.003) return false; return true; };
/** cuts what comes before a recorded hit and brings all recordings to one loudness; a loop gets its tail folded into its head. With `top` the loudest moment falls on that second, so a swelling sound meets its blow */
export function tidy(c: BaseAudioContext, b: AudioBuffer, fade: number, top1 = 0, mono = false): AudioBuffer {
  const sr = b.sampleRate, n = b.length; let ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)); if (mono && ch.length > 1) { const [l, r] = ch, one = new Float32Array(n); for (let i = 0; i < n; i++) one[i] = (l[i] + r[i]) * 0.5; ch = [one]; }
  const loop = fade > 0, w = Math.max(1, Math.floor(sr * 0.005)), m = Math.ceil(n / w), env = new Float32Array(m); let peak = 1e-6, top = 1e-6;
  // loudness in steps of 5 ms, without the rumble that ears hardly hear
  const r = Math.exp((-2 * Math.PI * 150) / sr); for (const d of ch) { let y = 0, px = 0; for (let i = 0; i < n; i++) { const v = d[i], q = v < 0 ? -v : v; if (q > peak) peak = q; y = r * (y + v - px); px = v; env[(i / w) | 0] += y * y; } }
  for (let i = 0; i < m; i++) { env[i] = Math.sqrt(env[i] / (w * ch.length)); if (env[i] > top) top = env[i]; }
  // a hit starts at once, whatever rustles before it; its tail may ring out
  let a = 0, z = m; while (a < m - 1 && env[a] < top * (loop ? 0.02 : 0.13)) a++; while (z > a + 1 && env[z - 1] < top * (loop ? 0.02 : 0.016)) z--;
  // the loudest 50 ms of every sound, and the whole of a loop, come to one level
  let best = 1e-6, sum = 1e-12, hi = a; for (let i = a; i < z; i++) { let s = 0; sum += env[i] * env[i]; for (let k = i; k < i + 10 && k < m; k++) s += env[k] * env[k]; if (s / 10 > best) { best = s / 10; hi = i; } }
  const swell = !loop && top1 > 0, start = swell ? hi * w - Math.floor(top1 * sr) : a * w - (loop ? 0 : Math.floor(sr * 0.006)), pad = swell ? Math.max(0, -start) : 0, from = Math.max(0, start), to = Math.min(n, z * w + (loop ? 0 : Math.floor(sr * 0.03))), x = Math.min(Math.floor(fade * sr), Math.floor((to - from) / 3)), len = Math.max(1, to - from - x);
  const k = Math.min(loop ? 0.1 / Math.sqrt(sum / (z - a)) : 0.178 / Math.sqrt(best), (loop ? 0.95 : 1.9) / peak), soft = (v: number) => { const q = Math.abs(v); return q < 0.6 ? v : Math.sign(v) * (0.6 + 0.35 * Math.tanh((q - 0.6) / 0.35)); };
  const o = c.createBuffer(ch.length, len + pad, sr), up = Math.min(len, Math.floor(sr * (swell ? Math.min(0.04, top1 * 0.3) : 0.003))), down = Math.min(Math.floor(len * 0.3), Math.floor(sr * 0.15));
  ch.forEach((d, j) => { const q = o.getChannelData(j).subarray(pad); for (let i = 0; i < len; i++) q[i] = soft(d[from + i] * k); for (let i = 0; i < x; i++) { const u = i / x; q[i] = q[i] * Math.sqrt(u) + soft(d[from + len + i] * k) * Math.sqrt(1 - u); } if (!x) { for (let i = 0; i < up; i++) q[i] *= i / up; for (let i = 0; i < down; i++) q[len - 1 - i] *= i / down; } }); return o;
}

export class Sound {
  ctx: AudioContext | null = null; private master!: GainNode; private sfx!: GainNode; private mus!: GainNode; private rev!: ConvolverNode; private wet!: GainNode; private bufs = new Map<string, AudioBuffer[]>(); private loops = new Map<string, Loop>(); private voices = 0; private L = { x: 0, y: 0, z: 0 }; vol = { master: 0.8, sfx: 1, music: 0.55 }; hall = 0.3; private ready = false; private last = new Map<string, number>();
  occluded: (x: number, y: number, z: number) => boolean = () => false; mood: Mood = 'off'; private layer: Record<string, GainNode> = {}; private nextBar = 0; private bar = 0; private worker: Worker | null = null; loading: Promise<void> | null = null; onLoad: (k: number) => void = () => {};

  /** from a click or a key press: the browser lets nothing sound before one */
  async start() { this.prepare(); try { if (this.ctx?.state === 'suspended') await this.ctx.resume(); } catch { /* the next click tries again */ } }
  get awake() { return this.ctx?.state === 'running'; }
  /** builds the mixer and makes every sound while the context still sleeps */
  prepare() {
    if (this.ctx) return; let c: AudioContext; try { c = this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18; this.master = c.createGain(); this.master.gain.value = this.vol.master; this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.master); this.mus = c.createGain(); this.mus.gain.value = this.vol.music; this.mus.connect(this.master);
    this.rev = c.createConvolver(); this.wet = c.createGain(); this.wet.gain.value = 0.5; const ir = impulse(c.sampleRate, 2.8, 5200), b = c.createBuffer(2, ir[0].length, c.sampleRate); b.copyToChannel(ir[0] as Float32Array<ArrayBuffer>, 0); b.copyToChannel(ir[1] as Float32Array<ArrayBuffer>, 1); this.rev.buffer = b; this.rev.connect(this.wet); this.wet.connect(this.master);
    for (const n of ['pad', 'war', 'soft']) { const g = c.createGain(); g.gain.value = 0; g.connect(this.mus); const s = c.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(this.rev); this.layer[n] = g; } this.load(); void this.records();
  }
  /** recordings take the place of computed sounds; a missing or broken file changes nothing */
  private async records() {
    const c = this.ctx!; let list: Record<string, Take>; try { const r = await fetch(`${DIR}index.json`); if (!r.ok) return; list = (await r.json()) as Record<string, Take>; } catch { return; }
    const one = async (n: string, t: Take, f: string) => { try { const r = await fetch(DIR + f); if (!r.ok) return null; const b = await c.decodeAudioData(await r.arrayBuffer()); return mute(b) ? null : tidy(c, b, t.loop ?? 0, t.top ?? 0, placed(n)); } catch { return null; } };
    // a few at a time and the menu first: a slow line must not hold the lobby back for the sake of the dungeon
    const queue = Object.entries(list).sort((a, b) => turn(a[0]) - turn(b[0])), next = async (): Promise<void> => { for (let e = queue.shift(); e; e = queue.shift()) { const [n, t] = e, l = (await Promise.all(t.f.map((f) => one(n, t, f)))).filter((b) => b !== null); if (l.length) { this.taken.set(n, t.v ?? 1); this.bufs.set(n, l); } } };
    await Promise.all(Array.from({ length: 6 }, next));
  }
  private taken = new Map<string, number>(); private spot = new Map<string, number>();
  /** synthesis runs in a worker so the first seconds stay smooth */
  private load() {
    const c = this.ctx!, names = Object.keys(RECIPES).sort((a, b) => turn(a) - turn(b)); let got = 0; const put = (n: string, l: Float32Array[]) => { if (!this.taken.has(n)) this.bufs.set(n, l.map((a) => { const b = c.createBuffer(1, a.length, c.sampleRate); b.copyToChannel(a as Float32Array<ArrayBuffer>, 0); return b; })); this.onLoad(++got / names.length); };
    this.loading = new Promise((ok) => { const w = (this.worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' })); w.onmessage = (e: MessageEvent<{ n: string; l: Float32Array[] } | 'done'>) => { if (e.data === 'done') { this.ready = true; this.worker?.terminate(); this.worker = null; ok(); return; } put(e.data.n, e.data.l); }; w.onerror = () => { this.ready = true; ok(); }; w.postMessage({ names, sr: c.sampleRate }); });
  }
  volume(k: 'master' | 'sfx' | 'music', v: number) { this.vol[k] = v; if (!this.ctx) return; const g = k === 'master' ? this.master : k === 'sfx' ? this.sfx : this.mus; g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); if (k === 'sfx') this.wet.gain.setTargetAtTime(0.5 * v, this.ctx.currentTime, 0.05); }
  listener(x: number, y: number, z: number, fx: number, fy: number, fz: number) { this.L = { x, y, z }; const c = this.ctx; if (!c) return; const l = c.listener; if (l.positionX) { const t = c.currentTime + 0.02; l.positionX.linearRampToValueAtTime(x, t); l.positionY.linearRampToValueAtTime(y, t); l.positionZ.linearRampToValueAtTime(z, t); l.forwardX.linearRampToValueAtTime(fx, t); l.forwardY.linearRampToValueAtTime(fy, t); l.forwardZ.linearRampToValueAtTime(fz, t); l.upY.value = 1; } else { (l as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(x, y, z); (l as unknown as { setOrientation(...n: number[]): void }).setOrientation(fx, fy, fz, 0, 1, 0); } }
  private panner(x: number, y: number, z: number, loud: boolean, d: number) { const p = this.ctx!.createPanner(); p.panningModel = d < 20 ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = loud ? 7 : 2.2; p.rolloffFactor = loud ? 0.8 : 1.25; p.maxDistance = 90; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; return p; }

  /** the same sound twice at once only gets louder, and a pack that growls in one voice turns to noise: such repeats are dropped */
  play(name: string, o: PlayOpts = {}) {
    const c = this.ctx, l = this.bufs.get(name); if (!c || !l || c.state !== 'running') return; const pos = o.x !== undefined, d = pos ? Math.hypot(o.x! - this.L.x, (o.y ?? this.L.y) - this.L.y, o.z! - this.L.z) : 0, loud = LOUD.has(name); if (d > (loud ? 90 : 42) || (this.voices > 42 && d > 8)) return;
    const n = c.currentTime, prev = this.last.get(name) ?? -1; if (n - prev < (name.startsWith('growl_') ? 0.3 : 0.022) && !o.delay) return; this.last.set(name, n);
    const s = c.createBufferSource(); s.buffer = l[Math.floor(Math.random() * l.length)]; s.playbackRate.value = (o.r ?? 1) * (0.95 + Math.random() * 0.1); const g = c.createGain(); g.gain.value = (o.v ?? 1) * (this.taken.get(name) ?? 1); const f = c.createBiquadFilter(); f.type = 'lowpass'; const occ = pos && d > 1.5 && this.occluded(o.x!, (o.y ?? 0) + 0.6, o.z!); f.frequency.value = occ ? 750 : clamp(20000 / (1 + d * 0.06), 2600, 20000); if (occ) g.gain.value *= 0.62;
    s.connect(f); f.connect(g); if (pos && d > 0.6) { const p = this.panner(o.x!, o.y ?? this.L.y, o.z!, loud, d); g.connect(p); p.connect(this.sfx); } else g.connect(this.sfx); const w = c.createGain(); w.gain.value = this.hall * (pos ? clamp(0.35 + d * 0.035, 0.35, 1) / (1 + d * 0.05) : 0.4) * (loud ? 1.6 : 1); g.connect(w); w.connect(this.rev);
    this.voices++; s.onended = () => { this.voices--; g.disconnect(); w.disconnect(); }; s.start(n + (o.delay ?? 0));
  }
  /** seconds the sound lasts, 0 while it is not made yet */
  len(name: string) { return this.bufs.get(name)?.[0].duration ?? 0; }
  /** a standing sound: call every frame with the volume it should have now */
  hum(key: string, name: string, v: number, at?: { x: number; y: number; z: number }, bus?: GainNode) {
    const c = this.ctx, l = this.bufs.get(name); if (!c || !l) return; let o = this.loops.get(key);
    // a recording that came late takes over: the old sound fades out while the new one rises
    if (o && o.src.buffer !== l[0]) { o.want = 0; this.loops.set(`${key}~`, o); this.loops.delete(key); o = undefined; }
    if (!o) { if (v < 0.01) return; const src = c.createBufferSource(); src.buffer = l[0]; src.loop = true; const g = c.createGain(); g.gain.value = 0; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 16000; src.connect(f); f.connect(g); let p: PannerNode | null = null; if (at) { p = this.panner(at.x, at.y, at.z, false, 5); g.connect(p); p.connect(this.sfx); } else g.connect(bus ?? this.sfx); const at0 = bus ? (this.spot.get(name) ?? 0) % l[0].duration : Math.random() * l[0].duration; src.start(0, at0); o = { g, f, p, src, v: 0, want: 0, song: bus ? name : '', from: c.currentTime - at0 }; this.loops.set(key, o); }
    o.want = v * (this.taken.get(name) ?? 1); if (at && o.p) { o.p.positionX.value = at.x; o.p.positionY.value = at.y; o.p.positionZ.value = at.z; o.f.frequency.setTargetAtTime(this.occluded(at.x, at.y, at.z) ? 600 : 9000, c.currentTime, 0.2); }
  }
  update(dt: number) { const c = this.ctx; if (!c) return; for (const [k, o] of this.loops) { const up = o.want > o.v; o.v = damp(o.v, o.want, !o.song ? 3.5 : up && /combat|final/.test(o.song) ? 3 : 0.9, dt); o.g.gain.value = o.v; if (o.v < 0.002 && o.want < 0.002) { if (o.song) this.spot.set(o.song, c.currentTime - o.from); o.src.stop(); o.g.disconnect(); this.loops.delete(k); } } this.score(); }
  quiet() { for (const o of this.loops.values()) o.want = 0; }

  // ---------------------------------------------------------------- score
  private note(name: string, semi: number, t: number, v: number, to: GainNode, base = 1) { const c = this.ctx!, b = this.bufs.get(name)?.[0]; if (!b) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = base * 2 ** (semi / 12); g.gain.value = v; s.connect(g); g.connect(to); s.start(Math.max(t, c.currentTime)); s.onended = () => g.disconnect(); }
  private score() {
    const c = this.ctx!, m = this.mood, song = this.bufs.has(`music_${m}`), set = (n: string, v: number) => this.layer[n].gain.setTargetAtTime(song ? 0 : v, c.currentTime, 1.1); for (const s of SONGS) this.hum(`song_${s}`, `music_${s}`, s === m ? 0.8 : 0, undefined, this.mus); set('pad', m === 'off' ? 0 : m === 'lobby' ? 0.42 : m === 'explore' ? 0.26 : 0.34); set('soft', m === 'lobby' ? 0.5 : m === 'explore' ? 0.2 : 0); set('war', m === 'combat' ? 0.5 : m === 'final' ? 0.62 : 0);
    if (!this.ready || m === 'off') return; if (this.nextBar < c.currentTime) this.nextBar = c.currentTime + 0.1; if (this.nextBar - c.currentTime > 0.35) return;
    const T = this.nextBar, ch = PROG[(this.bar >> 1) % 4], P = this.layer.pad, W = this.layer.war, S = this.layer.soft, B = 60 / 100, len = B * 4, R = Math.random;
    if (this.bar % 2 === 0) { this.note('m_str', ch[0] - 12, T, 0.55, P, 1); for (const [i, s] of [ch[0], ch[1], ch[2]].entries()) this.note('m_choir', s, T + i * 0.12, 0.26, P); if (R() < 0.45) this.note('m_choir', ch[3], T + len, 0.17, P); }
    for (let i = 0; i < 8; i++) { if (R() < (m === 'lobby' ? 0.34 : 0.16)) this.note('m_harp', ch[Math.floor(R() * 4)] + (R() < 0.35 ? 12 : 0), T + i * B * 0.5 + R() * 0.02, 0.2 + R() * 0.24, S); }
    // the war layer always plays under silence, so a fight joins it on the beat
    const D = m === 'final' ? [1, 0, 0, 0.7, 0, 0.6, 0.9, 0, 1, 0, 0.6, 0.6, 0, 0.7, 0.9, 0.8] : [1, 0, 0, 0.55, 0, 0, 0.8, 0, 0.9, 0, 0, 0.5, 0, 0.5, 0.7, 0]; D.forEach((v, i) => { const t = T + (i * len) / 16; if (v) this.note('m_drum', v > 0.75 ? 0 : 4, t, v * 0.8, W); if (i % 2 === 0) this.note('m_ost', ch[0] - 12 + (i % 8 === 6 ? 1 : i % 8 === 4 ? 7 : 0), t, 0.42, W); if (i % 4 === 2) this.note('m_tick', 0, t, 0.3, W); });
    this.nextBar = T + len; this.bar++;
  }
}
void LOOPS;
