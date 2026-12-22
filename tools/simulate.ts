/** Headless matches between bots: catches crashes and shows how the balance leans. `npm run sim -- [matches] [seed] [seconds] [omen or mix]` */
import { CLASS_IDS, CLASSES, OMEN_IDS, OmenId } from '../shared/defs';
import { Rng } from '../shared/math';
import { makeBot } from '../sim/bots';
import { Match, Result } from '../sim/match';

const OMEN = (process.argv[5] ?? null) as OmenId | 'mix' | null;
const N = +(process.argv[2] ?? 12), base = +(process.argv[3] ?? 1000), budget = +(process.argv[4] ?? 50) * 1000, t0 = performance.now();
type Row = { n: number; esc: number; kills: number; mk: number; dmg: number; xp: number; time: number; value: number };
const by: Record<string, Row> = Object.fromEntries(CLASS_IDS.map((c) => [c, { n: 0, esc: 0, kills: 0, mk: 0, dmg: 0, xp: 0, time: 0, value: 0 }])); const causes: Record<string, number> = {}; let ticks = 0, worst = 0, done = 0, bytes = 0, snaps = 0; const lens: number[] = [];
for (let i = 0; i < N && performance.now() - t0 < budget; i++) {
  const m = new Match(base + i * 17, OMEN === 'mix' ? OMEN_IDS[i % OMEN_IDS.length] : OMEN), rng = new Rng(base + i), used = new Set<string>(); const res: Result[] = []; m.onFinish = (r) => res.push(r); const taken = (globalThis as never as { T: Record<string, number> }).T ??= {}; const hp0 = m.hurtPlayer.bind(m); m.hurtPlayer = (v, n, o) => { const src = o.src ? m.unit(o.src) : null; const k = src && 'kind' in src ? (src as { kind: string }).kind : `${o.cause}/${o.type}`; const b4 = v.s.hp + v.s.ward; hp0(v, n, o); taken[k] = (taken[k] ?? 0) + Math.max(0, b4 - Math.max(0, v.s.hp) - v.s.ward); }; for (let k = 0; k < 8; k++) m.join(makeBot(rng, used, k + 1, 6, CLASS_IDS[(k + i) % 5]));
  while (!m.over) {
    const a = performance.now(); m.step(); const d = performance.now() - a; worst = Math.max(worst, d); ticks++;
    if (m.tick % 30 === 0) for (const p of m.players.values()) { if (![p.s.x, p.s.y, p.s.z, p.s.hp, p.s.stam, p.s.vx, p.s.kx].every(Number.isFinite)) throw new Error(`NaN in player ${p.j.name} seed ${m.seed} t ${m.time}`); if (p.alive && m.w.kindAt(p.s.x, p.s.z) === 0) throw new Error(`player inside a wall, seed ${m.seed} t ${m.time.toFixed(1)}`); }
    if (m.tick % 30 === 0) for (const q of m.mobs.values()) if (![q.x, q.y, q.z, q.hp].every(Number.isFinite)) throw new Error(`NaN in ${q.kind}`);
    if (m.tick % 300 === 0) for (const p of m.players.values()) { bytes += m.snapshot(p).byteLength; snaps++; }
  }
  done++; lens.push(m.time); if (res.length !== 8) throw new Error(`expected 8 results, got ${res.length}`);
  for (const r of res) { const b = by[r.cls]; b.n++; b.esc += r.out === 'escaped' ? 1 : 0; b.kills += r.kills; b.mk += r.monsters; b.dmg += r.damage; b.xp += r.xp; b.time += r.time; b.value += r.value; if (r.out !== 'escaped') { const c = `${r.cause}:${r.cause === 'monster' ? r.by : ''}`; causes[c] = (causes[c] ?? 0) + 1; } }
}
const wall = performance.now() - t0; console.log(`${done} matches, ${ticks} ticks in ${(wall / 1000).toFixed(1)} s (${(wall / ticks).toFixed(2)} ms a tick, worst ${worst.toFixed(1)}), length ${Math.min(...lens).toFixed(0)}-${Math.max(...lens).toFixed(0)} s, snapshot ${(bytes / snaps).toFixed(0)} B`);
console.table(Object.fromEntries(CLASS_IDS.map((c) => { const b = by[c], n = b.n || 1; return [CLASSES[c].name, { n: b.n, 'вынес %': Math.round((b.esc / n) * 100), 'убийств': +(b.kills / n).toFixed(2), 'монстров': +(b.mk / n).toFixed(1), 'урон': Math.round(b.dmg / n), 'опыт': Math.round(b.xp / n), 'время': Math.round(b.time / n), 'добыча': Math.round(b.value / n) }]; }))); console.log(causes); console.log('урон по игрокам за матч:', Object.fromEntries(Object.entries((globalThis as never as { T: Record<string, number> }).T).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v / done)])));
