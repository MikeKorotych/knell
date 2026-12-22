import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Sound, Take, mute, tidy } from '../client/audio';
import { RECIPES } from '../client/synth';
import { CLASS_IDS } from '../shared/defs';
import { HALL_IDS } from '../shared/beasts';
import { gather, known, orders } from '../tools/sounds';

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const code = walk('client').filter((f) => /\.(ts|css)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n') + readFileSync('index.html', 'utf8');

describe('pictures', () => {
  it('every class and every hall has its painting', () => { for (const n of [...CLASS_IDS.map((c) => `face-${c}`), ...HALL_IDS.map((h) => `hall-${h}`)]) expect(existsSync(`public/assets/art/${n}.webp`), n).toBe(true); });
  it('every picture named in the code exists', () => { const l = new Set([...code.matchAll(/\b((?:art|hall|face)-[a-z]+)(?:\.webp|')/g)].map((m) => m[1])); expect(l.size).toBeGreaterThan(11); for (const n of l) expect(existsSync(`public/assets/art/${n}.webp`), n).toBe(true); });
});

describe('sounds', () => {
  it('the game asks only for sounds that exist', () => { const l = new Set([...code.matchAll(/(?:snd|S)\.play\('([a-z_]+)'/g)].map((m) => m[1])); expect(l.size).toBeGreaterThan(40); for (const n of l) expect(n in RECIPES, n).toBe(true); });
  it('recordings in the game are known and complete', () => { const l = JSON.parse(readFileSync('public/assets/audio/index.json', 'utf8')) as Record<string, Take>; for (const [n, t] of Object.entries(l)) { expect(known(n), n).toBe(true); expect(t.f.length, n).toBeGreaterThan(0); for (const f of t.f) expect(existsSync(`public/assets/audio/${f}`), f).toBe(true); } });
  it('every order is for a sound the game plays', () => { for (const [n, o] of Object.entries(orders())) { expect(known(n), n).toBe(true); expect(o.text.length, n).toBeGreaterThan(20); expect(o.sec).toBeGreaterThanOrEqual(0.5); if (o.top) expect(o.top, n).toBeLessThan(o.sec); } });
  it('new takes replace the old ones and strangers stay out', () => {
    const a = mkdtempSync(join(tmpdir(), 'knell-a-')), b = mkdtempSync(join(tmpdir(), 'knell-b-')), to = mkdtempSync(join(tmpdir(), 'knell-c-')); for (const f of ['ui_click.mp3', 'ui_click_2.mp3', 'cat.mp3', 'note.txt']) writeFileSync(join(a, f), 'x'); writeFileSync(join(b, 'ui_click.wav'), 'y'); writeFileSync(join(b, 'lobby_air.mp3'), 'z');
    const one = gather(a, to); expect(one.index.ui_click.f).toEqual(['ui_click.mp3', 'ui_click_2.mp3']); expect(one.odd).toEqual(['cat.mp3']); const two = gather(b, to); expect(two.index.ui_click.f).toEqual(['ui_click.wav']); expect(two.index.lobby_air.loop).toBe(1.5); expect(readdirSync(to).sort()).toEqual(['index.json', 'lobby_air.mp3', 'ui_click.wav']);
  });
  const buf = (ch: number, length: number, sampleRate: number) => { const d = Array.from({ length: ch }, () => new Float32Array(length)); return { numberOfChannels: ch, length, sampleRate, duration: length / sampleRate, getChannelData: (i: number) => d[i] } as unknown as AudioBuffer; };
  const ctx = { createBuffer: buf } as unknown as BaseAudioContext;
  it('a recording loses its silence and gets the common level', () => { const b = buf(2, 48000, 48000), d = b.getChannelData(1); for (let i = 20000; i < 24000; i++) d[i] = 0.2 * Math.sin(i / 9); const o = tidy(ctx, b, 0); expect(o.length).toBeLessThan(7000); expect(Math.max(...o.getChannelData(1))).toBeCloseTo(0.356, 1); expect(o.getChannelData(1)[o.length - 1]).toBeCloseTo(0, 5); });
  it('quiet and loud takes come out alike, and nothing clips', () => { const make = (v: number) => { const b = buf(1, 24000, 48000), d = b.getChannelData(0); for (let i = 4800; i < 14400; i++) d[i] = v * Math.sin(i / 9) * Math.exp((4800 - i) / 3000); return Math.max(...tidy(ctx, b, 0).getChannelData(0)); }; expect(make(0.02)).toBeCloseTo(make(0.9), 2); const click = buf(1, 4800, 48000); click.getChannelData(0)[2000] = 0.01; expect(Math.max(...tidy(ctx, click, 0).getChannelData(0))).toBeLessThan(0.96); });
  it('silence around a loop does not make it louder', () => { const make = (n: number) => { const b = buf(1, n, 48000), d = b.getChannelData(0); for (let i = 0; i < 48000; i++) d[i] = 0.2 * Math.sin(i / 7); const q = tidy(ctx, b, 0.1).getChannelData(0); return Math.sqrt(q.reduce((s, v) => s + v * v, 0) / q.length); }; expect(make(480000)).toBeCloseTo(make(48000), 2); });
  it('a hit sounds at once, whatever rustles before it', () => { const b = buf(1, 48000, 48000), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (i < 20000 ? 0.02 : 0.6 * Math.exp((20000 - i) / 4000)) * Math.sin(i / 7); const q = tidy(ctx, b, 0).getChannelData(0); let at = 0; while (Math.abs(q[at]) < 0.2) at++; expect(at / 48000).toBeLessThan(0.02); });
  it('a swelling sound meets its blow on the promised second', () => { const at = (peak: number, top: number) => { const b = buf(1, 96000, 48000), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.exp(-(((i / 48000 - peak) / 0.08) ** 2)) * Math.sin(i / 7); const q = tidy(ctx, b, 0, top).getChannelData(0); let hi = 0; q.forEach((v, i) => { if (Math.abs(v) > Math.abs(q[hi])) hi = i; }); expect(q[0]).toBeCloseTo(0, 5); return hi / 48000; }; expect(at(1.2, 0.5)).toBeCloseTo(0.525, 1); expect(at(0.3, 0.9)).toBeCloseTo(0.925, 1); });
  it('a sound from a place becomes one channel', () => { const b = buf(2, 9600, 48000); for (let i = 0; i < 9600; i++) b.getChannelData(1)[i] = Math.sin(i / 9); expect(tidy(ctx, b, 0, 0, true).numberOfChannels).toBe(1); expect(tidy(ctx, b, 0).numberOfChannels).toBe(2); });
  it('a song goes on from where a fight broke it off', () => {
    const starts: [AudioBuffer, number][] = [], node = () => ({ gain: { value: 0 }, frequency: { value: 0 }, connect() {}, disconnect() {} }), c = { currentTime: 0, createGain: node, createBiquadFilter: node, createBufferSource: () => { const s = { buffer: null as unknown as AudioBuffer, loop: false, connect() {}, start(_: number, off: number) { starts.push([s.buffer, off]); }, stop() {} }; return s; } };
    const s = new Sound(), q = s as unknown as { ctx: unknown; mus: unknown; bufs: Map<string, AudioBuffer[]>; score: () => void }; q.ctx = c; q.mus = node(); q.score = () => {}; const song = { duration: 80 } as AudioBuffer; q.bufs.set('music_explore', [song]); const run = (v: number, sec: number) => { for (let i = 0; i < sec * 20; i++) { c.currentTime += 0.05; s.hum('song_explore', 'music_explore', v, undefined, q.mus as GainNode); s.update(0.05); } };
    run(0.8, 30); run(0, 20); run(0.8, 1); expect(starts.length).toBe(2); expect(starts[0][1]).toBe(0); expect(starts[1][1]).toBeGreaterThan(30); expect(starts[1][1]).toBeLessThan(45);
  });
  it('a loop closes without a step', () => { const b = buf(1, 48000, 48000), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (0.3 + i / 240000) * Math.sin(i / 20); const o = tidy(ctx, b, 0.25), q = o.getChannelData(0); expect(o.length).toBe(36000); expect(Math.abs(q[0] - q[o.length - 1])).toBeLessThan(0.02); });
  it('a recording that comes late takes over a playing loop', () => {
    const live = new Set<object>(), node = () => ({ gain: { value: 0 }, frequency: { value: 0 }, connect() {}, disconnect() {} }), c = { currentTime: 0, createGain: node, createBiquadFilter: node, createBufferSource: () => { const s = { buffer: null, loop: false, connect() {}, start() { live.add(s); }, stop() { live.delete(s); } }; return s; } };
    const s = new Sound(), q = s as unknown as { ctx: unknown; bufs: Map<string, AudioBuffer[]>; loops: Map<string, { src: { buffer: AudioBuffer }; want: number }>; score: () => void }; q.ctx = c; q.score = () => {}; const made = buf(1, 100, 48000), recorded = buf(1, 200, 48000); const run = (n: number) => { for (let i = 0; i < n; i++) { s.hum('boot', 'lobby_air', 0.5); s.update(0.05); } };
    q.bufs.set('lobby_air', [made]); run(40); expect(live.size).toBe(1); q.bufs.set('lobby_air', [recorded]); run(2); expect(live.size).toBe(2); run(100); expect(live.size).toBe(1); expect(q.loops.size).toBe(1); expect(q.loops.get('boot')!.src.buffer).toBe(recorded);
  });
  it('a pack does not growl over itself, blows sound every time', () => {
    let n = 0; const node = () => ({ gain: { value: 0 }, frequency: { value: 0 }, connect() {}, disconnect() {} }), c = { state: 'running', currentTime: 1, createGain: node, createBiquadFilter: node, createBufferSource: () => ({ buffer: null, playbackRate: { value: 1 }, connect() {}, start() { n++; } }) };
    const s = new Sound(), q = s as unknown as { ctx: unknown; sfx: unknown; rev: unknown; bufs: Map<string, AudioBuffer[]> }; q.ctx = c; q.sfx = node(); q.rev = node(); for (const k of ['growl_ghoul', 'growl_skeleton', 'hit_flesh']) q.bufs.set(k, [buf(1, 48000, 48000)]);
    const five = (k: string) => { n = 0; for (let i = 0; i < 5; i++) { c.currentTime += 0.1; s.play(k); } return n; }; expect(five('growl_ghoul')).toBe(2); expect(five('hit_flesh')).toBe(5); n = 0; s.play('growl_skeleton'); s.play('growl_ghoul'); expect(n).toBe(2); expect(s.len('hit_flesh')).toBe(1); expect(s.len('nothing')).toBe(0);
  });
  it('silence stays silence, and an empty take is refused', () => { const b = buf(2, 4800, 48000); expect(mute(b)).toBe(true); b.getChannelData(1)[7] = -0.002; expect(mute(b)).toBe(true); b.getChannelData(1)[9] = -0.1; expect(mute(b)).toBe(false); const o = tidy(ctx, buf(1, 4800, 48000), 0); expect(o.length).toBeGreaterThan(0); expect(Math.max(...o.getChannelData(0))).toBe(0); });
});
