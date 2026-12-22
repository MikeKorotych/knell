/** Renders every sound once and reports length, level and time: `npx tsx tools/soundcheck.ts` */
import { RECIPES, render } from '../client/synth';
let total = 0; const bad: string[] = []; const slow: [string, number][] = [];
for (const n of Object.keys(RECIPES)) { const t = performance.now(), l = render(n, 44100), ms = performance.now() - t; total += ms; slow.push([n, Math.round(ms)]); for (const a of l) { let p = 0, e = 0; for (const v of a) { p = Math.max(p, Math.abs(v)); e += v * v; } const rms = Math.sqrt(e / a.length); if (!(p > 0.1 && p <= 1) || rms < 0.005) bad.push(`${n}: peak ${p.toFixed(2)} rms ${rms.toFixed(3)}`); } }
console.log(`${Object.keys(RECIPES).length} sounds in ${total.toFixed(0)} ms`); console.log('slowest', slow.sort((a, b) => b[1] - a[1]).slice(0, 6)); console.log(bad.length ? bad : 'levels fine');
