import { generateDungeon, N, idx, K } from '../shared/dungeon';
const seed = +(process.argv[2] ?? 1);
const t = performance.now();
const d = generateDungeon(seed);
const m: string[][] = [];
for (let z = 0; z < N; z++) { m.push([]); for (let x = 0; x < N; x++) m[z].push([' ', '.', 'o', '~', '%', '^'][d.kind[idx(x, z)]]); }
for (const p of d.props) if (!['torch', 'arch', 'banner'].includes(p.kind)) m[(p.z / 2) | 0][(p.x / 2) | 0] = p.kind[0];
for (const l of d.traps) m[(l.z / 2) | 0][(l.x / 2) | 0] = '!';
for (const c of d.chests) m[(c.z / 2) | 0][(c.x / 2) | 0] = '$';
for (const c of d.portals) m[(c.z / 2) | 0][(c.x / 2) | 0] = '@';
for (const c of d.spawns) m[(c.z / 2) | 0][(c.x / 2) | 0] = c.kind[0].toUpperCase();
d.playerSpawns.forEach((c, i) => (m[(c.z / 2) | 0][(c.x / 2) | 0] = String(i + 1)));
console.log(m.map((r) => r.join('')).join('\n'));
console.log({ ms: performance.now() - t, props: d.props.length, lights: d.lights.length, spawns: d.spawns.length, chests: d.chests.length, traps: d.traps.length, portals: d.portals.length });
let fails = 0; const t2 = performance.now();
for (let i = 0; i < 200; i++) { try { generateDungeon(i * 31 + 5); } catch { fails++; } }
console.log('200 seeds', performance.now() - t2, 'ms fails', fails);
void K;
