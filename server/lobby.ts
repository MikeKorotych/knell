import type { WebSocket } from 'ws';
import { CLASSES, CLASS_IDS, GRADES, Item, OMENS, OMEN_IDS, OmenId, RULES } from '../shared/defs';
import { Rng } from '../shared/math';
import { BEASTS, loreOf } from '../shared/beasts';
import { MetaAction, MetaKit, Profile, act, buyPrice, hall, outfit, newProfile, renew, settle, ShopItem } from '../shared/meta';
import { makeBot } from '../sim/bots';
import { makeGear, newId, rollGear, simple } from '../sim/loot';
import { Join, Match, Player, Result } from '../sim/match';
import { decodeInputs } from '../sim/wire';
import type { Db, User } from './db';
import { Parties, Party, botsOf } from './parties';

const rng = new Rng((Date.now() ^ (process.pid << 8)) >>> 0);
const day = () => Math.floor(Date.now() / 86400000);
const shop = (market = 0): ShopItem[] => {
  const o: Item[] = ['p_hp', 'p_sta', 'p_ward', 'p_rage', 'bomb', 'oil', 'eye', ...(market > 2 ? ['scroll'] : [])].map((b) => simple(b)), n = 8 + market * 2;
  for (let i = 0; i < n; i++) { if (i >= n - Math.max(0, market - 1)) { o.push(makeGear(rng, rollGear(rng, 2, 0).b, 3)); continue; } const it = rollGear(rng, i < n / 2 ? 1 : 2, 0.1); if (it.r > 2) it.r = 2; it.u = it.s = undefined; it.a = it.a.slice(0, it.r); o.push(it); }
  return o.map((it) => ({ it, price: Math.round(buyPrice(it) * (1 - 0.05 * market)) }));
};
const kit: MetaKit = { rng, gear: (b, r) => makeGear(rng, b, r), shop };
const NAME = /^[\p{L}\p{N}_\- ]{3,18}$/u, NAMING = 'Имя: от 3 до 18 букв, цифр, пробелов или дефисов';
const GUEST = ['Безымянный', 'Странник', 'Пилигрим', 'Изгой', 'Скиталец', 'Молчальник'];

export class Conn {
  user: User | null = null; room: Room | null = null; pid = 0; gather: Gather | null = null; tokens = 200; last = Date.now(); alive = true; busy = false;
  constructor(public ws: WebSocket, public ip = '') {}
  send(o: unknown) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  bin(b: ArrayBuffer) { if (this.ws.readyState === 1 && this.ws.bufferedAmount < 262144) this.ws.send(b); }
}
interface Gather { groups: Conn[][]; at: number; timer: NodeJS.Timeout }
class Room {
  match: Match; members = new Map<number, { user: User; conn: Conn | null; pid: number; gone: number }>(); 
  /** `own`: a private game, so no profile hears of how it ended */
  constructor(seed: number, omen: OmenId | null, public own = false) { this.match = new Match(seed, omen); }
}

export class Lobby {
  conns = new Set<Conn>(); rooms = new Set<Room>(); private queue: Gather | null = null; private loop: NodeJS.Timeout; private acc = 0; private lastT = performance.now(); load = 0;
  private slow: NodeJS.Timeout; private stirred = false;
  /** `born` tells a returning page that this is not the server it left */
  readonly born = Date.now().toString(36); parties: Parties;
  constructor(private db: Db, private o: { seed?: number; wait?: number; omen?: OmenId; keep?: number } = {}) { this.parties = new Parties((c, why) => this.unqueue(c, why), (c) => this.allowed('code ' + c.ip, 60), o.keep); this.loop = setInterval(() => this.tick(), 8); this.slow = setInterval(() => { this.parties.sweep(); this.gate(); }, 1000); }
  close() { clearInterval(this.loop); clearInterval(this.slow); if (this.queue) clearTimeout(this.queue.timer); for (const c of this.conns) c.ws.close(); }

  /** counts per minute that outlive a connection, so reconnecting does not reset them */
  private rate = new Map<string, { n: number; at: number }>(); private hashing = 0;
  private allowed(key: string, max: number) { const now = Date.now(), r = this.rate.get(key); if (r && now - r.at < 60000) return ++r.n <= max; if (this.rate.size > 4000) for (const [k, q] of this.rate) if (now - q.at >= 60000) this.rate.delete(k); this.rate.set(key, { n: 1, at: now }); return true; }

  add(ws: WebSocket, ip = '') {
    const c = new Conn(ws, ip); this.conns.add(c); ws.binaryType = 'arraybuffer';
    ws.on('message', (data: ArrayBuffer | Buffer, bin: boolean) => { const now = Date.now(); c.tokens = Math.min(240, c.tokens + (now - c.last) * 0.18); c.last = now; if (--c.tokens < 0) { if (c.tokens < -400) ws.close(1008, 'flood'); return; } try { if (bin) this.inputs(c, data as ArrayBuffer); else this.message(c, JSON.parse(Buffer.from(data as ArrayBuffer).toString('utf8')) as Record<string, unknown>); } catch (e) { if (process.env.KNELL_DEBUG) console.error(e); c.send({ t: 'err', e: 'Сервер не понял запрос' }); } });
    ws.on('close', () => this.drop(c)); ws.on('error', () => ws.close()); ws.on('pong', () => { c.alive = true; });
  }
  private drop(c: Conn) { this.conns.delete(c); this.stirred = true; this.unqueue(c, c.user ? `${c.user.name}: связь пропала` : ''); this.parties.detach(c); if (c.room && c.user) { const m = c.room.members.get(c.user.id); if (m && m.conn === c) { m.conn = null; m.gone = Date.now(); } } }
  private inputs(c: Conn, b: ArrayBuffer) { if (!c.room) return; const p = c.room.match.players.get(c.pid); if (p?.alive) c.room.match.input(p, decodeInputs(b)); }
  private profile(c: Conn, extra: object = {}) { if (c.user) c.send({ t: 'profile', p: c.user.profile, ...extra }); }
  private enter(c: Conn, u: User, token?: string) {
    // one live connection per account: the newest wins
    for (const o of this.conns) if (o !== c && o.user?.id === u.id) { u = o.user; this.unqueue(o); o.user = null; o.send({ t: 'kicked' }); o.room = null; o.ws.close(4001, 'replaced'); }
    u = this.live(u.id).next().value ?? u; if (c.user && c.user.id !== u.id) { this.unqueue(c); this.parties.swap(c, c.user, u); } c.user = u; this.stirred = true; const p = renew(u.profile); if (p.shopDay !== day()) { p.shopDay = day(); p.shop = shop(hall(p, 'market')); this.db.save(u); }
    c.send({ t: 'welcome', token, p, online: this.conns.size, place: this.db.place(u.id), born: this.born });
    for (const r of this.rooms) { const m = r.members.get(u.id); if (m && !r.match.over && r.match.players.get(m.pid)?.alive) { m.conn = c; m.gone = 0; c.room = r; c.pid = m.pid; this.enterMatch(c, r, m.pid); } }
    this.parties.attach(c);
  }
  /** every copy of an account the server holds right now: the player may have reconnected while a password was being hashed */
  private *live(id: number): Generator<User> { for (const c of this.conns) if (c.user?.id === id) yield c.user; for (const r of this.rooms) { const m = r.members.get(id); if (m) yield m.user; } const s = this.parties.seat(id); if (s) yield s.user; }
  private async auth(c: Conn, m: Record<string, unknown>) {
    const no = (e: string) => c.send({ t: 'auth', e }), u = c.user; if (c.room || c.gather) return no('Сначала закончи спуск');
    const name = String(m.name ?? '').normalize('NFC').trim(), pass = String(m.pass ?? ''); if (!NAME.test(name)) return no(NAMING); if (pass.length < 6 || pass.length > 100) return no('Пароль: не короче 6 знаков');
    if (m.t === 'register') { if (!u) return; if (!u.profile.guest) return no('Этот герой уже записан в книгу'); if (this.db.taken(name, u.id)) return no('Это имя уже занято'); }
    if (c.busy) return; if (!this.allowed('auth ' + c.ip, 20)) return no('Слишком много попыток. Подожди минуту.'); if (this.hashing >= 8) return no('Сервер занят. Попробуй ещё раз.');
    c.busy = true; this.hashing++; let who: User | null = null, done = false;
    try { if (m.t === 'login') who = await this.db.login(name, pass); else if ((done = await this.db.claim(u!.id, name, pass))) for (const o of this.live(u!.id)) { o.name = o.profile.name = name; o.profile.guest = false; } } finally { c.busy = false; this.hashing--; }
    if (!this.conns.has(c)) return; // the player left while the password was being checked
    if (m.t === 'register') { if (!done) return no('Это имя уже занято'); c.send({ t: 'auth', ok: 1 }); this.profile(c); this.parties.state(this.parties.of(u!.id)); return; }
    if (!who) return no('Имя или пароль не подошли'); if (c.room || c.gather) return no('Сначала закончи спуск'); this.enter(c, who, this.db.token(who.id)); c.send({ t: 'auth', ok: 1 });
  }
  /** a guest may be called anything that is free, with no password: friends should know each other */
  private rename(c: Conn, raw: unknown) {
    const u = c.user!, no = (e: string) => c.send({ t: 'named', e }), name = String(raw ?? '').normalize('NFC').trim(); if (!u.profile.guest) return no('Имя уже записано в книгу'); if (c.room) return no('Сначала закончи спуск'); if (!NAME.test(name)) return no(NAMING);
    if (!this.allowed('name ' + c.ip, 30)) return no('Слишком много попыток. Подожди минуту.'); if (!this.db.rename(u.id, name)) return no('Это имя уже занято'); for (const o of this.live(u.id)) o.name = o.profile.name = name;
    c.send({ t: 'named', ok: 1 }); this.profile(c); this.parties.state(this.parties.of(u.id)); this.queueState();
  }
  private message(c: Conn, m: Record<string, unknown>) {
    const u = c.user;
    switch (m.t) {
      case 'ping': c.send({ t: 'pong', c: m.c, s: c.room ? c.room.match.time : 0 }); return;
      case 'hello': {
        if (u) return; // one hero per connection: another account needs a new one or a login
        const have = typeof m.token === 'string' ? this.db.byToken(m.token) : null; if (have) { this.enter(c, have); return; }
        if (!this.allowed('guest ' + c.ip, 40)) { c.send({ t: 'err', e: 'Слишком много новых героев с этого адреса. Подожди минуту.' }); return; }
        let name = ''; do name = `${GUEST[Math.floor(Math.random() * GUEST.length)]}-${Math.floor(1000 + Math.random() * 9000)}`; while (this.db.taken(name)); const p = newProfile(name, rng, shop()); p.shopDay = day(); const nu = this.db.create(p); this.enter(c, nu, this.db.token(nu.id)); return;
      }
      case 'register': case 'login': void this.auth(c, m).catch(() => c.send({ t: 'auth', e: 'Сервер не справился. Попробуй ещё раз.' })); return;
    }
    if (!u) return;
    switch (m.t) {
      case 'meta': { if (c.room && c.room.match.players.get(c.pid)?.alive) { this.profile(c, { n: m.n, e: 'Во время спуска нельзя' }); return; } const e = act(u.profile, m.a as MetaAction, kit); if (!e) { this.db.save(u); if ((m.a as MetaAction).a === 'class') this.parties.state(this.parties.of(u.id)); } this.profile(c, { n: m.n, e, a: (m.a as MetaAction).a }); return; }
      case 'top': c.send({ t: 'top', list: this.db.top(20), place: this.db.place(u.id), online: this.conns.size }); return;
      case 'party': this.parties.op(c, m); return;
      case 'name': this.rename(c, m.name); return;
      case 'queue': if (m.op === 'join') this.enqueue(c); else if (m.op === 'leave') this.unqueue(c); else if (m.op === 'now' && this.queue && this.queue.groups.length === 1 && this.queue.groups[0][0] === c) this.launch(); return;
      case 'use': { const p = this.me(c); if (p) c.room!.match.use(p, String(m.k), Number(m.id)); return; }
      case 'move': { const p = this.me(c); if (p) c.room!.match.moveItem(p, m.from as string, m.to as string); return; }
      case 'leave': { if (!c.room) return; const p = c.room.match.players.get(c.pid); if (p?.alive) { p.left = true; c.room.match.leave(c.pid); } const mem = c.room.members.get(u.id); if (mem) { mem.conn = null; mem.gone = Date.now(); } if (p) p.left = true; c.room = null; c.pid = 0; this.stirred = true; this.profile(c); this.parties.state(this.parties.of(u.id)); return; }
    }
  }
  private me(c: Conn): Player | undefined { const p = c.room?.match.players.get(c.pid); return p?.alive ? p : undefined; }

  // ---- queue
  private enqueue(c: Conn) {
    if (c.gather || c.room) return; const no = (e: string) => c.send({ t: 'queue', e }), p = this.parties.of(c.user!.id); if (p && p.seats[0].conn !== c) return no('Спуск начинает глава отряда');
    const stop = p && this.parties.block(p); if (stop) return no(stop); const g = p ? p.seats.map((s) => s.conn!) : [c]; if (g.some((q) => q.room || q.gather)) return;
    if (p?.own) { const squads = new Map<number, Conn[]>(); for (const s of p.seats) squads.set(s.squad, [...(squads.get(s.squad) ?? []), s.conn!]); this.begin([...squads.values()], p); return; }
    if (this.queue && this.queue.groups.flat().length + g.length > RULES.players) this.launch();
    // with others about it is worth holding the gate a little longer for them
    if (!this.queue) { const others = [...this.conns].some((o) => o.user && !o.room && !g.includes(o)), wait = this.o.wait ?? (others ? 20000 : 9000); this.queue = { groups: [], at: Date.now() + wait, timer: setTimeout(() => this.launch(), wait) }; }
    this.queue.groups.push([...g]); for (const q of g) q.gather = this.queue; this.stirred = true; if (this.queue.groups.flat().length >= RULES.players) this.launch(); else this.queueState();
  }
  private queueState() { const q = this.queue; if (!q) return; const all = q.groups.flat(); for (const g of q.groups) for (const c of g) c.send({ t: 'queue', left: Math.max(0, q.at - Date.now()), solo: q.groups.length === 1, lead: c === g[0], list: all.map((o) => ({ name: o.user!.name, cls: o.user!.profile.cls })) }); }
  private unqueue(c: Conn, why = '') { const q = c.gather; if (!q) return; const g = q.groups.find((o) => o.includes(c)); if (!g) return; q.groups = q.groups.filter((o) => o !== g); this.stirred = true; for (const o of g) { o.gather = null; o.send({ t: 'queue', off: 1, why: o === c ? '' : why }); } if (!q.groups.length) { clearTimeout(q.timer); if (this.queue === q) this.queue = null; } else this.queueState(); }
  /** tells those in the crypt who is about and whether someone waits at the gate */
  private gate() { if (!this.stirred) return; this.stirred = false; const q = this.queue, n = q?.groups.flat().length ?? 0; for (const c of this.conns) if (c.user && !c.room && !c.gather) c.send({ t: 'gate', n, left: q ? Math.max(0, q.at - Date.now()) : 0, online: this.conns.size }); }
  private launch() { const q = this.queue; if (!q) return; clearTimeout(q.timer); this.queue = null; this.begin(q.groups, null); }
  /** every group is one team; `own` is the party playing for itself */
  private begin(all: Conn[][], own: Party | null) {
    const groups = all.map((g) => g.filter((c) => c.user && c.ws.readyState === 1)).filter((g) => g.length); if (!groups.length) return;
    // the first descents are plain, later most of them start with a sign
    const known = Math.max(0, ...groups.flat().map((c) => c.user!.profile.stats.runs)); const omen = this.o.omen && OMENS[this.o.omen] ? this.o.omen : known >= 2 && rng.chance(0.75) ? rng.pick(OMEN_IDS) : null;
    const room = new Room(this.o.seed ?? Math.floor(Math.random() * 2 ** 31), omen, !!own); this.rooms.add(room); const mt = room.match, used = new Set<string>(), met = new Set<Party>(); let team = 1, sum = 0, n = 0, runs = 0; mt.onFinish = (r, p) => this.finish(room, r, p); const enter: [Conn, Player][] = [];
    for (const g of groups) { for (const c of g) { const u = c.user!, h = u.profile.heroes[u.profile.cls], cls = u.profile.cls; const { equip, belt } = outfit(h, cls, newId, hall(u.profile, 'cellar')), lore: Join['lore'] = {}; for (const { kind } of BEASTS) lore[kind] = loreOf(kind, u.profile.beasts?.[kind] ?? 0); const al = u.profile.altar, keep = !own && hall(u.profile, 'altar') && al?.slot && !al.rest ? al.slot : undefined;
        const j: Join = { lore, keep, key: String(u.id), name: u.name, cls, level: h.level, equip, belt, skills: { ...h.skills }, kit: h.kit ?? [0, 0, 0], team }; const p = mt.join(j); room.members.set(u.id, { user: u, conn: c, pid: p.id, gone: 0 }); c.room = room; c.pid = p.id; c.gather = null; const s = this.parties.seat(u.id); if (s) { s.ready = false; met.add(this.parties.of(u.id)!); } used.add(u.name); sum += h.level; n++; runs = Math.max(runs, u.profile.stats.runs); enter.push([c, p]); } team++; }
    // newcomers meet clumsier opponents on their first descents
    const grade = GRADES[own ? own.grade : 'normal'], ease = !grade.ease ? 0 : runs < 1 ? 0.3 : runs < 3 ? 0.18 : 0, upTo = own ? Math.min(RULES.players, n + botsOf(own)) : RULES.players;
    for (let i = n; i < upTo; i++) { const b = makeBot(rng, used, team++, sum / n, CLASS_IDS[(i + Math.floor(rng.next() * 5)) % 5], grade); b.bot = Math.max(0.12, b.bot! - ease); mt.join(b); }
    this.stirred = true; for (const [c, p] of enter) this.enterMatch(c, room, p.id); for (const p of met) this.parties.state(p);
  }
  private enterMatch(c: Conn, r: Room, pid: number) { const p = r.match.players.get(pid)!; p.evs.length = 0; /* the page counts its steps from one again */ p.queue.length = 0; p.last = { ...p.last, seq: 0 }; p.dirty = true; c.send({ t: 'match', own: r.own, seed: r.match.seed, omen: r.match.omen, you: pid, time: r.match.time, roster: r.match.roster(), st: r.match.statics(), skills: p.j.skills, kit: p.j.kit ?? [0, 0, 0], level: p.j.level, yaw: p.s.yaw }); }
  private finish(room: Room, r: Result, p: Player) {
    const m = [...room.members.values()].find((o) => o.pid === p.id); if (!m) return; if (room.own) { const h = m.user.profile.heroes[r.cls], at = { level: h.level, xp: h.xp }; m.conn?.send({ t: 'result', own: true, r: { ...r, key: undefined }, rep: null, before: at, after: at, p: m.user.profile }); return; } const before = { ...m.user.profile.heroes[r.cls] }; const rep = settle(m.user.profile, r); this.db.save(m.user); const n = m.user.profile.heroes[r.cls];
    m.conn?.send({ t: 'result', r: { ...r, key: undefined }, rep, before: { level: before.level, xp: before.xp }, after: { level: n.level, xp: n.xp }, p: m.user.profile });
  }

  // ---- the clock
  private tick() {
    const now = performance.now(), step = 1000 / RULES.tick; this.acc = Math.min(this.acc + now - this.lastT, step * 5); this.lastT = now; if (this.acc < step) return; const a = performance.now();
    while (this.acc >= step) { this.acc -= step; for (const r of this.rooms) this.stepRoom(r); } this.load = this.load * 0.95 + (performance.now() - a) * 0.05;
  }
  private stepRoom(r: Room) {
    const mt = r.match; try { mt.step(); } catch (e) { console.error('match crashed, seed', mt.seed, e); mt.over = true; for (const m of r.members.values()) { m.conn?.send({ t: 'aborted' }); if (m.conn) { m.conn.room = null; m.conn.pid = 0; } } this.shut(r); return; }
    for (const m of r.members.values()) {
      const p = mt.players.get(m.pid)!; if (!m.conn) { if (p.alive && m.gone && Date.now() - m.gone > 45000) mt.leave(p.id); p.evs.length = 0; continue; }
      if (p.evs.length) { m.conn.send({ t: 'ev', e: p.evs }); p.evs = []; } if (p.dirty && p.alive) { p.dirty = false; m.conn.send({ t: 'ev', e: [mt.inventory(p)] }); }
      // the dead watch whoever is left of their team, then their killer
      let view = p; if (!p.alive) { const mate = [...mt.players.values()].find((q) => q.alive && q.team === p.team) ?? mt.players.get(p.hurtBy) ?? p; view = mate.alive ? mate : p; } m.conn.bin(mt.snapshot(p, view));
    }
    if (mt.over) { for (const m of r.members.values()) if (m.conn && m.conn.room === r) { m.conn.send({ t: 'over' }); m.conn.room = null; m.conn.pid = 0; } this.shut(r); }
  }
  private shut(r: Room) { this.rooms.delete(r); this.stirred = true; for (const p of new Set([...r.members.keys()].map((id) => this.parties.of(id)))) this.parties.state(p); }
}
export type { Profile };
