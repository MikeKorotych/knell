/** Parties over real sockets: invitations, readiness, lost lines, private games. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { start } from '../server/index';
import { newCode, readCode } from '../shared/code';
import { Any, Client } from './client';

let s: Awaited<ReturnType<typeof start>>; const KEEP = 5000, nap = (ms: number) => new Promise((r) => setTimeout(r, ms)), open: Client[] = [];
beforeAll(async () => { s = await start({ port: 0, db: ':memory:', seed: 7, wait: 150, keep: KEEP }); });
// every guest here comes from one address, and there are more of them than a minute allows
beforeEach(() => { (s.lobby as unknown as { rate: Map<string, unknown> }).rate.clear(); });
afterAll(async () => { for (const c of open) c.ws.close(); await s.close(); });

const join = async (token?: string) => { const c = new Client(s.port, token); open.push(c); await c.msg('welcome'); return c; };
const party = (c: Client): Any | undefined => c.msgs.filter((m) => m.t === 'party' && !m.e).pop();
const inParty = (c: Client, f: (p: Any) => unknown, ms?: number) => c.until(() => { const p = party(c); return p?.code && f(p) ? p : undefined; }, ms);
const last = (c: Client, t: string) => c.msgs.filter((m) => m.t === t).pop();
const err = (c: Client, t: string) => c.until(() => c.msgs.find((m) => m.t === t && m.e)?.e as string);
const token = (c: Client) => c.msgs.find((m) => m.t === 'welcome')!.token as string;
const id = (c: Client) => party(c)!.members.find((m: Any) => m.me).id as number;
/** a lead and friends who came by the code, all of them ready */
async function gather(n: number) {
  const l = [await join()]; l[0].send({ t: 'party', op: 'create' }); const { code } = await inParty(l[0], () => true); for (let i = 1; i < n; i++) { const c = await join(); c.send({ t: 'party', op: 'join', code }); await inParty(c, (p) => p.members.length === i + 1); l.push(c); }
  return { l, code: code as string, ready: async () => { for (const c of l.slice(1)) c.send({ t: 'party', op: 'ready', v: true }); await inParty(l[0], (p) => p.members.every((m: Any) => m.lead || m.ready)); } };
}

test('a code survives the wrong keyboard and a whole link', () => {
  expect(readCode(' авс-ен ')).toBe('ABCEH'); expect(readCode('https://knell.example/?join=ABCEH&x=1')).toBe('ABCEH'); expect(readCode('ABCE')).toBe(''); expect(readCode('ABCE0')).toBe(''); for (let i = 0; i < 50; i++) { const k = newCode(); expect(readCode(k)).toBe(k); }
});

test('the lead starts, and only once everyone is ready', async () => {
  const { l: [a, b], ready } = await gather(2); a.send({ t: 'queue', op: 'join' }); expect(await err(a, 'queue')).toMatch(/Ждём/); b.send({ t: 'queue', op: 'join' }); expect(await err(b, 'queue')).toMatch(/глава/);
  await ready(); a.send({ t: 'queue', op: 'join' }); await b.until(() => last(b, 'queue')?.list); await a.until(() => last(a, 'queue')?.list); b.send({ t: 'queue', op: 'now' }); expect(last(b, 'queue')!.lead).toBe(false); expect(last(a, 'queue')!.lead).toBe(true);
  const [ma, mb] = await Promise.all([a.msg('match'), b.msg('match')]); expect(ma.seed).toBe(mb.seed); expect(ma.own).toBe(false);
  // after the descent they are together again, and agree anew
  await inParty(a, (p) => p.members.every((m: Any) => m.at === 'below')); a.send({ t: 'leave' }); await a.msg('result'); await inParty(b, (p) => p.members[0].at === 'here' && p.members[1].at === 'below'); b.send({ t: 'leave' }); await inParty(a, (p) => p.members.length === 2 && p.members.every((m: Any) => m.at === 'here' && !m.ready));
}, 30000);

test('a reload keeps the place, a long absence does not', async () => {
  const { l: [a, b] } = await gather(2), code = party(a)!.code; b.ws.close(); await inParty(a, (p) => p.members[1].at === 'gone'); const c = await join(token(b)); await inParty(c, (p) => p.code === code && p.members.length === 2); await inParty(a, (p) => p.members[1].at === 'here');
  // a second tab takes the place over, and the first one, closing late, does not take it away
  const d = await join(token(b)); await inParty(d, (p) => p.members[1].me); await nap(200); expect(party(a)!.members[1].at).toBe('here'); expect(c.msgs.some((m) => m.t === 'kicked')).toBe(true);
  d.ws.close(); await inParty(a, (p) => p.members.length === 1, KEEP + 3000);
}, 30000);

test('the lead passes on, comes back as a member, and may put someone out', async () => {
  const { l: [a, b, c] } = await gather(3); a.ws.close(); await inParty(b, (p) => p.members[0].me, 9000); const back = await join(token(a)); const p = await inParty(back, () => true); expect(p.members).toHaveLength(3); expect(p.members[0].me).toBe(false);
  back.send({ t: 'party', op: 'kick', id: id(c) }); b.send({ t: 'party', op: 'kick', id: id(c) }); await c.until(() => last(c, 'party')?.kicked); await inParty(b, (q) => q.members.length === 2);
}, 30000);

test('someone lost at the gate calls the whole party back', async () => {
  const { l: [a, b], ready } = await gather(2); await ready(); a.send({ t: 'queue', op: 'join' }); await b.until(() => last(b, 'queue')?.list); b.ws.close(); const off = await a.until(() => a.msgs.find((m) => m.t === 'queue' && m.off)); expect(off.why).toMatch(/связь/); await nap(400); expect(last(a, 'match')).toBeUndefined();
}, 30000);

test('a friend who comes while the party stands at the gate calls it back', async () => {
  const { l: [a, b, c], ready, code } = await gather(3); await ready(); a.send({ t: 'queue', op: 'join' }); await c.until(() => last(c, 'queue')?.list); const d = await join(); d.send({ t: 'party', op: 'join', code }); await inParty(a, (p) => p.members.length === 4 && p.own && p.members.every((m: Any) => !m.ready));
  expect((await b.until(() => b.msgs.find((m) => m.t === 'queue' && m.off))).why).toMatch(/теперь в отряде/); await nap(400); for (const x of [a, b, c, d]) expect(last(x, 'match')).toBeUndefined();
}, 30000);

test('an account keeps its own party when a guest from another one logs into it', async () => {
  const { l: [a, b] } = await gather(2), { l: [k, x], code } = await gather(2); x.send({ t: 'register', name: 'Верный Щит', pass: 'secret-pass' }); await x.until(() => last(x, 'auth')?.ok);
  b.send({ t: 'login', name: 'верный щит', pass: 'secret-pass' }); await inParty(b, (p) => p.code === code && p.members[1].me); await inParty(a, (p) => p.members.length === 1); await inParty(k, (p) => p.members.length === 2 && p.members[1].at === 'here'); expect(last(b, 'welcome')!.token).toBeTruthy();
}, 30000);

test('a private game gives and takes nothing', async () => {
  const { l, ready } = await gather(4), [a, b, c, d] = l; expect(party(a)!.own).toBe(true); a.send({ t: 'party', op: 'mode', own: false }); expect(await err(a, 'party')).toMatch(/втроём/);
  for (const u of [...s.lobby.conns].map((o) => o.user!)) { u.profile.altar = { slot: 'weapon', rest: 0 }; u.profile.halls = { ...u.profile.halls, altar: 1 }; u.profile.stats.streak = 3; }
  const user = (x: Client) => [...s.lobby.conns].find((o) => o.user?.id === id(x))!.user!, was = l.map((x) => JSON.stringify(user(x).profile)), stored = l.map((x) => JSON.stringify(s.db.byToken(token(x))!.profile));
  a.send({ t: 'party', op: 'bots', v: 0 }); a.send({ t: 'party', op: 'squad', id: id(d) }); b.send({ t: 'party', op: 'squad', id: id(d) }); await ready(); const q = await inParty(a, (p) => !p.bots && p.members[3].squad === 2); expect(q.members.map((m: Any) => m.squad)).toEqual([1, 1, 1, 2]);
  a.send({ t: 'queue', op: 'join' }); const m = await Promise.all(l.map((x) => x.msg('match'))); expect(m[0].own).toBe(true); expect(m[0].roster).toHaveLength(4); const team = (i: number) => m[0].roster.find((r: Any) => r.id === m[i].you).team; expect(team(0)).toBe(team(1)); expect(team(0)).not.toBe(team(3));
  // one leaves, one escapes, one is slain, one loses the line
  const room = [...s.lobby.rooms].find((r) => r.own)!, body = (i: number) => room.match.players.get(m[i].you)!; a.send({ t: 'leave' }); const res = await a.msg('result'); expect(res.own).toBe(true); expect(res.rep).toBeNull();
  body(1).kills = 3; body(1).gold = 500; body(1).out = 'escaped'; (room.match as unknown as { finish(p: unknown, out: string): void }).finish(body(1), 'escaped'); expect((await b.msg('result')).r.out).toBe('escaped'); room.match.kill(body(2), m[3].you, 'left'); await c.msg('result'); const gone = user(d), t = token(d); d.ws.close(); await nap(100); room.match.leave(m[3].you); await nap(200);
  expect(l.slice(0, 3).map((x) => JSON.stringify(user(x).profile))).toEqual(was.slice(0, 3)); expect(JSON.stringify(gone.profile)).toBe(was[3]); expect(l.map((_, i) => JSON.stringify(s.db.byToken([...l.slice(0, 3).map(token), t][i])!.profile))).toEqual(stored);
}, 20000);

test('the lead sets how many bots come and how good they are, and everyone sees it', async () => {
  const { l: [a, b], ready, code } = await gather(2); expect(party(a)!).toMatchObject({ own: false, bots: 6, grade: 'normal' });
  // nothing to choose in the open descent, nor for anyone but the lead, nor outside the limits
  a.send({ t: 'party', op: 'bots', v: 1 }); a.send({ t: 'party', op: 'grade', v: 'hard' }); a.send({ t: 'party', op: 'mode', own: true }); await inParty(a, (p) => p.own); expect(party(a)!).toMatchObject({ bots: 6, grade: 'normal' });
  b.send({ t: 'party', op: 'bots', v: 1 }); b.send({ t: 'party', op: 'grade', v: 'easy' }); await ready(); for (const v of [-1, 8, 1.5, '3', true, null, [2]]) a.send({ t: 'party', op: 'bots', v }); for (const v of ['brutal', '__proto__', 1, null]) a.send({ t: 'party', op: 'grade', v });
  a.send({ t: 'party', op: 'split', v: true }); await inParty(a, (p) => p.members[1].squad === 2); expect(party(a)!).toMatchObject({ bots: 6, grade: 'normal' });
  a.send({ t: 'party', op: 'bots', v: 3 }); a.send({ t: 'party', op: 'grade', v: 'hard' }); for (const x of [a, b]) await inParty(x, (p) => p.bots === 3 && p.grade === 'hard');
  // a reload finds the same choice
  b.ws.close(); await inParty(a, (p) => p.members[1].at === 'gone'); const c = await join(token(b)); expect(await inParty(c, () => true)).toMatchObject({ code, own: true, bots: 3, grade: 'hard' }); c.send({ t: 'party', op: 'ready', v: true }); await inParty(a, (p) => p.members[1].ready);
  a.send({ t: 'queue', op: 'join' }); const m = await a.msg('match'); expect(m.roster).toHaveLength(5); expect(m.roster.filter((r: Any) => r.bot)).toHaveLength(3); const room = [...s.lobby.rooms].find((r) => r.members.has(id(a)))!; for (const p of room.match.players.values()) if (p.j.bot) expect(p.j.bot).toBeGreaterThanOrEqual(0.65);
}, 30000);

test('friends take the places of bots and give them back', async () => {
  const { l } = await gather(6), [a, b] = l; expect(party(a)!).toMatchObject({ own: true, bots: 2 }); a.send({ t: 'party', op: 'bots', v: 1 }); await inParty(b, (p) => p.bots === 1); const code = party(a)!.code, g = await join(), h = await join();
  g.send({ t: 'party', op: 'join', code }); await inParty(a, (p) => p.members.length === 7 && p.bots === 1); h.send({ t: 'party', op: 'join', code }); await inParty(a, (p) => p.members.length === 8 && p.bots === 0);
  for (const x of [...l.slice(1), g, h]) x.send({ t: 'party', op: 'ready', v: true }); await inParty(a, (p) => p.members.every((m: Any) => m.lead || m.ready)); a.send({ t: 'queue', op: 'join' }); expect((await a.msg('match')).roster.filter((r: Any) => r.bot)).toHaveLength(0); h.send({ t: 'leave' }); await h.msg('result'); h.send({ t: 'party', op: 'leave' }); await inParty(b, (p) => p.members.length === 7 && p.bots === 1);
}, 30000);

test('a new lead inherits the bots and may change them, the old one no longer can', async () => {
  const { l: [a, b] } = await gather(2); a.send({ t: 'party', op: 'mode', own: true }); a.send({ t: 'party', op: 'bots', v: 2 }); a.send({ t: 'party', op: 'grade', v: 'easy' }); await inParty(b, (p) => p.bots === 2 && p.grade === 'easy'); a.ws.close(); expect(await inParty(b, (p) => p.members[0].me, 9000)).toMatchObject({ own: true, bots: 2, grade: 'easy' });
  const back = await join(token(a)); await inParty(back, () => true); back.send({ t: 'party', op: 'bots', v: 5 }); back.send({ t: 'party', op: 'ready', v: true }); expect(await inParty(b, (p) => p.members[1].ready)).toMatchObject({ bots: 2 }); b.send({ t: 'party', op: 'bots', v: 4 }); await inParty(back, (p) => p.bots === 4);
}, 30000);

test('without bots nobody goes down alone', async () => {
  const { l: [a] } = await gather(1); a.send({ t: 'party', op: 'mode', own: true }); a.send({ t: 'party', op: 'bots', v: 0 }); await inParty(a, (p) => p.own && p.bots === 0); a.send({ t: 'queue', op: 'join' }); expect(await err(a, 'queue')).toMatch(/Без ботов/); expect(last(a, 'match')).toBeUndefined();
  a.send({ t: 'party', op: 'bots', v: 1 }); a.send({ t: 'queue', op: 'join' }); expect((await a.msg('match')).roster).toHaveLength(2);
}, 30000);

test('the open descent keeps its own bots whatever the private game was set to', async () => {
  const { l: [a] } = await gather(1); for (const m of [{ op: 'mode', own: true }, { op: 'bots', v: 0 }, { op: 'grade', v: 'hard' }, { op: 'mode', own: false }]) a.send({ t: 'party', ...m }); await inParty(a, (p) => !p.own && p.grade === 'hard'); a.send({ t: 'queue', op: 'join' }); const m = await a.msg('match'); expect(m.own).toBe(false); expect(m.roster.filter((r: Any) => r.bot)).toHaveLength(7);
  // a newcomer's bots stay clumsy: 0.35 + 0.5 + a level at most 4, less 0.3
  const room = [...s.lobby.rooms].find((r) => r.members.has(id(a)))!; for (const p of room.match.players.values()) if (p.j.bot) expect(p.j.bot).toBeLessThan(0.6);
}, 30000);

test('a guest who logs in keeps the place in the party', async () => {
  const k = await join(); k.send({ t: 'register', name: 'Старый Друг', pass: 'secret-pass' }); await k.until(() => last(k, 'auth')?.ok); k.ws.close();
  const { l: [a, b] } = await gather(2); b.send({ t: 'login', name: 'старый друг', pass: 'secret-pass' }); await inParty(a, (p) => p.members.length === 2 && p.members[1].name === 'Старый Друг'); expect(party(b)!.members[1].me).toBe(true);
}, 30000);

test('a guest takes a free name, and friends see it', async () => {
  const { l: [a, b] } = await gather(2); b.send({ t: 'name', name: 'Лучник Пётр' }); await inParty(a, (p) => p.members[1].name === 'Лучник Пётр'); expect(s.db.byToken(token(b))!.profile.name).toBe('Лучник Пётр'); a.send({ t: 'name', name: 'лучник петр' }); expect(await err(a, 'named')).toMatch(/занято/); a.send({ t: 'name', name: '<b>' }); await a.until(() => /букв/.test(last(a, 'named')?.e ?? ''));
}, 30000);

test('a party the server forgot opens again for whoever comes back first', async () => {
  const a = await join(), b = await join(), code = newCode(); a.send({ t: 'party', op: 'join', code }); expect(await err(a, 'party')).toMatch(/не найден/); a.send({ t: 'party', op: 'back', code }); await inParty(a, (p) => p.code === code); b.send({ t: 'party', op: 'back', code }); await inParty(a, (p) => p.members.length === 2);
}, 30000);

test('those in the crypt hear that someone waits at the gate', async () => {
  const s2 = await start({ port: 0, db: ':memory:', seed: 7, wait: 3000 }); try { const a = new Client(s2.port), b = new Client(s2.port); await a.msg('welcome'); await b.msg('welcome'); a.send({ t: 'queue', op: 'join' }); await b.until(() => b.msgs.find((m) => m.t === 'gate' && m.n === 1)); b.send({ t: 'queue', op: 'join' }); await a.until(() => last(a, 'queue')?.list.length === 2); a.ws.close(); await b.until(() => last(b, 'queue')?.list.length === 1); b.ws.close(); } finally { await s2.close(); }
}, 30000);
