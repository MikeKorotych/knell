/** One process for development: the game server with Vite as its page handler. */
import { createServer } from 'vite';
import { start } from '../server/index';
import { ITEMS } from '../shared/defs';
import { Rng } from '../shared/math';
import { stow } from '../shared/meta';
import { makeGear, simple } from '../sim/loot';

const port = +(process.env.PORT ?? 5320);
const vite = await createServer({ configFile: 'vite.config.ts', appType: 'spa', server: { middlewareMode: true, hmr: { port: port + 1 } } });
const s = await start({ port, db: process.env.KNELL_DB ?? 'data/dev.db', handler: (q, r) => { if (q.url?.startsWith('/__dev?')) { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(direct(new URLSearchParams(q.url.slice(7))))); } else vite.middlewares(q, r); }, seed: process.env.KNELL_SEED ? +process.env.KNELL_SEED : undefined, wait: process.env.KNELL_WAIT ? +process.env.KNELL_WAIT : 6000 });
console.log(`KNELL: http://localhost:${s.port}`);

/** a stage director for trying things out by hand: /__dev?time=164&hp=900&to=portal&spawn=knight&soul=2&skin=1. Lives only in this file. */
function direct(q: URLSearchParams) {
  const out: unknown[] = []; if (q.has('seed')) { (s.lobby as unknown as { o: { seed?: number } }).o.seed = +q.get('seed')! || undefined; out.push({ seed: +q.get('seed')! }); }
  if (q.has('omen')) { (s.lobby as unknown as { o: { omen?: string } }).o.omen = q.get('omen') || undefined; out.push({ omen: q.get('omen') }); }
  if (q.has('give')) for (const c of s.lobby.conns) if (c.user) for (const w of q.get('give')!.split(',')) { const [b, r, set, u] = w.split(':'), gear = !['use', 'gem'].includes(ITEMS[b].type), it = gear ? makeGear(new Rng(Date.now() + w.length), b, +(r || 1)) : simple(b, +(r || 1)); if (set) it.s = set; if (u) it.u = u; const p = c.user.profile, m = c.room?.match.players.get(c.pid); if (m) { const i = m.bag.findIndex((o) => !o); if (i >= 0) m.bag[i] = it; m.dirty = true; } else { stow(p, it); c.send({ t: 'profile', p }); } }
  if (q.has('lvl')) for (const c of s.lobby.conns) if (c.user) { const p = c.user.profile, k = (q.get('kit') ?? '000').split('').map(Number); for (const h of Object.values(p.heroes)) { h.level = +q.get('lvl')!; h.kit = [k[0], k[1], k[2]] as never; } c.send({ t: 'profile', p }); }
  if (q.has('rich')) for (const c of s.lobby.conns) if (c.user) { const p = c.user.profile; p.gold += 9000; p.shards += 90; c.send({ t: 'profile', p }); }
  for (const room of s.lobby.rooms) { const m = room.match, me = [...m.players.values()].find((p) => !p.j.bot); if (!me) continue;
    if (q.has('time')) m.time = +q.get('time')!;
    if (q.has('hp')) { me.d.hp = +q.get('hp')!; me.s.hp = me.d.hp; }
    if (q.has('cd')) { me.s.cd0 = me.s.cd1 = me.s.cd2 = 0; }
    const to = q.get('to'); let at: { x: number; z: number } | undefined;
    if (to === 'portal') at = m.portals.find((p) => p.open) ?? m.portals[0]; else if (to === 'chest') at = m.w.d.chests[+(q.get('i') ?? 0)]; else if (to === 'shrine') at = m.w.d.shrines[+(q.get('i') ?? 0)]; else if (to?.includes(',')) { const [x, z] = to.split(',').map(Number); at = { x, z }; } else if (to) at = [...m.mobs.values()].find((o) => o.kind === to && !o.dead) ?? [...m.players.values()].find((p) => p.j.bot && p.alive && p.j.cls === to);
    if (at) { for (let r = +(q.get('r') ?? 2.5); r < 9; r += 0.5) { const k = Array.from({ length: 16 }, (_, i) => [at!.x + Math.cos(i * 0.3927) * r, at!.z + Math.sin(i * 0.3927) * r]).find(([x, z]) => m.w.navOpen(x, z) && m.w.los(x, m.w.floorAt(x, z) + 1, z, at!.x, m.w.floorAt(at!.x, at!.z) + 1, at!.z)); if (k) { me.s.x = k[0]; me.s.z = k[1]; me.s.y = m.w.floorAt(k[0], k[1]) + 0.05; me.s.vx = me.s.vz = 0; break; } } }
    if (q.has('weak')) for (const o of m.mobs.values()) if (Math.hypot(o.x - me.s.x, o.z - me.s.z) < 30) o.hp = Math.min(o.hp, +(q.get('weak') || 1));
    if (q.has('clear')) for (const o of [...m.mobs.values()]) if (Math.hypot(o.x - me.s.x, o.z - me.s.z) < 30 && (o.kind !== m.w.d.boss || q.get('clear') === 'all')) m.mobs.delete(o.id);
    if (q.has('spawn')) for (const word of q.get('spawn')!.split(',')) { const [kind, trait] = word.split(':'); const d = +(q.get('d') ?? 4), a = me.s.yaw + (q.has('d') ? 0 : Math.random() - 0.5), x = me.s.x - Math.sin(a) * d, z = me.s.z - Math.cos(a) * d; if (m.w.navOpen(x, z)) m.spawn(kind as never, x, m.w.floorAt(x, z), z, a + Math.PI, +(trait ?? 0)); }
    out.push({ time: m.time, me: [me.s.x, me.s.y, me.s.z], hp: me.s.hp, out: me.out, alive: [...m.players.values()].filter((p) => p.alive).length, portals: m.portals.map((p) => [p.open, p.souls, p.x, p.z]), mobs: [...m.mobs.values()].filter((o) => !o.dead).length, load: s.lobby.load }); }
  return out;
}
