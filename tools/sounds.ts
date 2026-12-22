/** Puts recordings into the game: `npx tsx tools/sounds.ts <folder>`. Files are named after the sound: ui_click.mp3, ui_click_2.mp3.
 *  The descriptions to make them from are in tools/sounds.json. A sound without a file stays the computed one. */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { Take } from '../client/audio';
import { RECIPES } from '../client/synth';

export interface Order { sec: number; text: string; takes?: number; loop?: number; top?: number; v?: number; music?: boolean }
export const orders = (): Record<string, Order> => Object.assign({}, ...Object.values(JSON.parse(readFileSync(new URL('./sounds.json', import.meta.url), 'utf8')) as Record<string, Record<string, Order>>));
export const known = (n: string) => n in RECIPES || /^music_(lobby|explore|combat|final)$/.test(n);
const KINDS = new Set(['.mp3', '.ogg', '.wav', '.m4a']);

/** adds the files of `from` to the set in `to`; new takes of a sound replace all its old ones */
export function gather(from: string, to: string): { index: Record<string, Take>; odd: string[] } {
  mkdirSync(to, { recursive: true }); let index: Record<string, Take> = {}; try { index = JSON.parse(readFileSync(join(to, 'index.json'), 'utf8')) as Record<string, Take>; } catch { /* the first recordings */ }
  const want = orders(), odd: string[] = [], fresh = new Map<string, string[]>(); for (const f of readdirSync(from).sort()) { if (!KINDS.has(extname(f))) continue; const n = f.slice(0, -extname(f).length).replace(/_\d+$/, ''); if (!known(n)) { odd.push(f); continue; } fresh.set(n, [...(fresh.get(n) ?? []), f]); }
  for (const [n, l] of fresh) { for (const f of index[n]?.f ?? []) if (!l.includes(f)) rmSync(join(to, f), { force: true }); for (const f of l) copyFileSync(join(from, f), join(to, f)); const o = want[n]; index[n] = { f: l, ...(o?.v !== undefined ? { v: o.v } : {}), ...(o?.loop ? { loop: o.loop } : {}), ...(o?.top ? { top: o.top } : {}) }; }
  writeFileSync(join(to, 'index.json'), `${JSON.stringify(index, null, 1)}\n`); return { index, odd };
}
if (process.argv[1]?.endsWith('sounds.ts')) {
  const from = process.argv[2]; if (!from) { for (const [n, o] of Object.entries(orders())) console.log(`${n}: ${o.sec} с${o.takes ? `, вариантов ${o.takes}` : ''}${o.loop ? ', петля' : ''}\n  ${o.text}`); }
  else { const { index, odd } = gather(from, 'public/assets/audio'); console.log(`В игре записей: ${Object.keys(index).length}. Ещё без записи: ${Object.keys(orders()).filter((n) => !index[n]).join(', ') || 'нет'}`); if (odd.length) console.log(`Не узнал имена: ${odd.join(', ')}`); }
}
