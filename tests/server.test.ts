/** The real server over real sockets: guest, account, queue, match, inputs, leaving, reconnecting. */
import { afterAll, beforeAll, expect, test } from 'vitest';
import WebSocket from 'ws';
import { start } from '../server/index';
import { decodeSnap, encodeInputs, Snap } from '../sim/wire';

type Any = Record<string, any>;
class Client {
  ws: WebSocket; msgs: Any[] = []; snaps: Snap[] = []; private wake: (() => void)[] = []; seq = 0;
  constructor(port: number, token?: string) {
    this.ws = new WebSocket(`ws://localhost:${port}/ws`); this.ws.binaryType = 'arraybuffer';
    this.ws.on('open', () => this.send({ t: 'hello', token }));
    this.ws.on('message', (d: ArrayBuffer, bin: boolean) => { if (bin) this.snaps.push(decodeSnap(d)); else this.msgs.push(JSON.parse(Buffer.from(d).toString('utf8')) as Any); for (const w of this.wake.splice(0)) w(); });
  }
  send(o: object) { this.ws.send(JSON.stringify(o)); }
  async until<T>(f: () => T | undefined | false, ms = 4000): Promise<T> { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) throw new Error('timeout; last messages: ' + JSON.stringify(this.msgs.slice(-3)).slice(0, 400)); await new Promise<void>((r) => { this.wake.push(r); setTimeout(r, 50); }); } }
  msg(t: string) { return this.until(() => this.msgs.find((m) => m.t === t)); }
  walk(n: number, mz = -1, b = 0, yaw = 0) { const rt = this.snaps[this.snaps.length - 1]?.time ?? 0; this.ws.send(encodeInputs(Array.from({ length: n }, () => ({ seq: ++this.seq, b, yaw, pitch: 0, mx: 0, mz, rt })))); }
}
let s: Awaited<ReturnType<typeof start>>;
beforeAll(async () => { s = await start({ port: 0, db: ':memory:', seed: 7, wait: 60 }); });
afterAll(async () => { await s.close(); });

test('a guest descends, moves, leaves and keeps the profile', async () => {
  const c = new Client(s.port); const w = await c.msg('welcome'); expect(w.p.name).toBeTruthy(); expect(w.token).toBeTruthy();
  c.send({ t: 'queue', op: 'join' }); const m = await c.msg('match'); expect(m.roster).toHaveLength(8); expect(m.roster.filter((r: Any) => r.bot)).toHaveLength(7);
  const first = await c.until(() => c.snaps[2]); expect(first.self).toBeTruthy(); const x0 = first.self!.x, z0 = first.self!.z;
  for (let i = 0; i < 12; i++) { c.walk(2, -1, 0, i < 6 ? m.yaw : m.yaw + 1.5); await new Promise((r) => setTimeout(r, 33)); }
  const moved = await c.until(() => { const q = c.snaps[c.snaps.length - 1]; return q.ack >= 20 && q; }); expect(Math.hypot(moved.self!.x - x0, moved.self!.z - z0)).toBeGreaterThan(0.3);
  // a dropped connection comes back to the same body
  c.ws.close(); const d = new Client(s.port, w.token); const again = await d.msg('match'); expect(again.you).toBe(m.you); expect(again.seed).toBe(m.seed);
  await d.until(() => d.snaps.length > 1); d.send({ t: 'leave' }); const res = await d.msg('result'); expect(res.r.out).toBe('left'); await d.until(() => d.msgs.filter((q) => q.t === 'profile').length > 0); d.ws.close();
}, 15000);

test('accounts, the shop and wrong passwords', async () => {
  const c = new Client(s.port); await c.msg('welcome'); c.send({ t: 'register', name: 'Мария Копьё', pass: 'secret-pass' }); expect((await c.msg('auth')).ok).toBe(1);
  const p = (await c.msg('profile')).p; expect(p.guest).toBeFalsy(); expect(p.name).toBe('Мария Копьё'); c.ws.close();
  const d = new Client(s.port); await d.msg('welcome'); d.send({ t: 'login', name: 'мария копьё', pass: 'wrong-pass' }); expect((await d.msg('auth')).e).toBeTruthy(); d.msgs.length = 0;
  d.send({ t: 'login', name: 'мария копьё', pass: 'secret-pass' }); expect((await d.msg('auth')).ok).toBe(1); expect(d.msgs.find((m) => m.t === 'welcome')!.p.name).toBe('Мария Копьё');
  d.send({ t: 'meta', n: 5, a: { a: 'class', cls: 'hexer' } }); const q = await d.until(() => d.msgs.find((m) => m.t === 'profile' && m.n === 5)); expect(q.e ?? null).toBeNull(); expect(q.p.cls).toBe('hexer'); d.ws.close();
}, 15000);

test('a party shares a team, garbage does not hurt the server', async () => {
  const a = new Client(s.port), b = new Client(s.port); await a.msg('welcome'); await b.msg('welcome'); a.ws.send('{broken'); b.ws.send(new Uint8Array([2, 9, 1])); expect((await a.msg('err')).e).toBeTruthy();
  a.send({ t: 'party', op: 'create' }); const { code } = await a.msg('party'); b.send({ t: 'party', op: 'join', code: code.toLowerCase() }); await a.until(() => a.msgs.find((m) => m.t === 'party' && m.members?.length === 2));
  a.send({ t: 'queue', op: 'join' }); const [ma, mb] = await Promise.all([a.msg('match'), b.msg('match')]); const team = (m: Any) => m.roster.find((r: Any) => r.id === m.you).team; expect(team(ma)).toBe(team(mb)); expect(ma.you).not.toBe(mb.you);
  a.send({ t: 'leave' }); b.send({ t: 'leave' }); await a.msg('result'); await b.msg('result'); a.ws.close(); b.ws.close();
}, 15000);

test('a second hello cannot swap the hero under a running match', async () => {
  const other = new Client(s.port), spare = (await other.msg('welcome')).token; other.ws.close();
  const c = new Client(s.port), w = await c.msg('welcome'); c.send({ t: 'queue', op: 'join' }); await c.msg('match'); c.send({ t: 'hello', token: spare }); c.send({ t: 'top' }); await c.msg('top');
  expect(c.msgs.filter((m) => m.t === 'welcome')).toHaveLength(1); c.send({ t: 'leave' }); expect((await c.msg('result')).p.name).toBe(w.p.name); c.ws.close();
}, 15000);

test('taking a name keeps what was earned while the password was being hashed', async () => {
  const c = new Client(s.port), w = await c.msg('welcome'), fold = 'Быстрый Гость'; c.send({ t: 'register', name: fold, pass: 'secret-pass' }); c.ws.close(); const d = new Client(s.port, w.token); await d.msg('welcome');
  const me = [...s.lobby.conns].map((o) => o.user).find((u) => u?.name === w.p.name || u?.name === fold)!; me.profile.gold = 777; s.db.save(me); await new Promise((r) => setTimeout(r, 400));
  const row = s.db.byToken(w.token)!; expect(row.profile.gold).toBe(777); expect(row.name).toBe(fold); expect(row.profile.guest).toBe(false); expect(me.profile.name).toBe(fold);
  expect(await s.db.claim(row.id, 'Другое Имя', 'other-pass')).toBe(false); d.ws.close();
}, 15000);

// last on purpose: it uses up the attempts of this address
test('guessing passwords is limited per address, not per connection', async () => {
  const c = new Client(s.port); await c.msg('welcome'); const name = 'Кузнец'; let last = '';
  for (let i = 0; i < 22 && !/много/.test(last); i++) { c.msgs.length = 0; c.send({ t: 'login', name, pass: 'guess-' + i }); last = (await c.msg('auth')).e; } expect(last).toMatch(/много/); c.ws.close();
  const d = new Client(s.port); await d.msg('welcome'); d.send({ t: 'login', name, pass: 'guess-again' }); expect((await d.msg('auth')).e).toMatch(/много/); d.ws.close();
}, 20000);
