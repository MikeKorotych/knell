import type { WebSocket } from 'ws';
import { CLASSES, CLASS_IDS, Item, OMENS, OMEN_IDS, OmenId, RULES } from '../shared/defs';
import { Rng } from '../shared/math';
import { BEASTS, loreOf } from '../shared/beasts';
import { MetaAction, MetaKit, Profile, act, buyPrice, hall, outfit, newProfile, renew, settle, ShopItem } from '../shared/meta';
import { makeBot } from '../sim/bots';
import { makeGear, newId, rollGear, simple } from '../sim/loot';
import { Join, Match, Player, Result } from '../sim/match';
import { decodeInputs } from '../sim/wire';
import type { Db, User } from './db';

const rng = new Rng((Date.now() ^ (process.pid << 8)) >>> 0);
const day = () => Math.floor(Date.now() / 86400000);
const shop = (market = 0): ShopItem[] => {
  const o: Item[] = ['p_hp', 'p_sta', 'p_ward', 'p_rage', 'bomb', 'oil', 'eye', ...(market > 2 ? ['scroll'] : [])].map((b) => simple(b)), n = 8 + market * 2;
  for (let i = 0; i < n; i++) { if (i >= n - Math.max(0, market - 1)) { o.push(makeGear(rng, rollGear(rng, 2, 0).b, 3)); continue; } const it = rollGear(rng, i < n / 2 ? 1 : 2, 0.1); if (it.r > 2) it.r = 2; it.u = it.s = undefined; it.a = it.a.slice(0, it.r); o.push(it); }
  return o.map((it) => ({ it, price: Math.round(buyPrice(it) * (1 - 0.05 * market)) }));
};
const kit: MetaKit = { rng, gear: (b, r) => makeGear(rng, b, r), shop };
const GUEST = ['Безымянный', 'Странник', 'Пилигрим', 'Изгой', 'Скиталец', 'Молчальник'];

export class Conn {
  user: User | null = null; party: Party | null = null; room: Room | null = null; pid = 0; gather: Gather | null = null; tokens = 200; last = Date.now(); alive = true; busy = false;
  constructor(public ws: WebSocket, public ip = '') {}
  send(o: unknown) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  bin(b: ArrayBuffer) { if (this.ws.readyState === 1 && this.ws.bufferedAmount < 262144) this.ws.send(b); }
}
interface Party { code: string; members: Conn[] }
interface Gather { groups: Conn[][]; at: number; timer: NodeJS.Timeout }
class Room {
  match: Match; members = new Map<number, { user: User; conn: Conn | null; pid: number; gone: number }>(); over = 0;
  constructor(seed: number, omen: OmenId | null) { this.match = new Match(seed, omen); }
}

export class Lobby {
  conns = new Set<Conn>(); rooms = new Set<Room>(); private parties = new Map<string, Party>(); private queue: Gather | null = null; private loop: NodeJS.Timeout; private acc = 0; private lastT = performance.now(); load = 0;
  constructor(private db: Db, private o: { seed?: number; wait?: number; omen?: OmenId } = {}) { this.loop = setInterval(() => this.tick(), 8); }
  close() { clearInterval(this.loop); if (this.queue) clearTimeout(this.queue.timer); for (const c of this.conns) c.ws.close(); }

  /** counts per minute that outlive a connection, so reconnecting does not reset them */
  private rate = new Map<string, { n: number; at: number }>(); private hashing = 0;
  private allowed(key: string, max: number) { const now = Date.now(), r = this.rate.get(key); if (r && now - r.at < 60000) return ++r.n <= max; if (this.rate.size > 4000) for (const [k, q] of this.rate) if (now - q.at >= 60000) this.rate.delete(k); this.rate.set(key, { n: 1, at: now }); return true; }

  add(ws: WebSocket, ip = '') {
    const c = new Conn(ws, ip); this.conns.add(c); ws.binaryType = 'arraybuffer';
    ws.on('message', (data: ArrayBuffer | Buffer, bin: boolean) => { const now = Date.now(); c.tokens = Math.min(240, c.tokens + (now - c.last) * 0.18); c.last = now; if (--c.tokens < 0) { if (c.tokens < -400) ws.close(1008, 'flood'); return; } try { if (bin) this.inputs(c, data as ArrayBuffer); else this.message(c, JSON.parse(Buffer.from(data as ArrayBuffer).toString('utf8')) as Record<string, unknown>); } catch (e) { if (process.env.KNELL_DEBUG) console.error(e); c.send({ t: 'err', e: 'Сервер не понял запрос' }); } });
    ws.on('close', () => this.drop(c)); ws.on('error', () => ws.close()); ws.on('pong', () => { c.alive = true; });
  }
  private drop(c: Conn) { this.conns.delete(c); this.unqueue(c); this.leaveParty(c); if (c.room && c.user) { const m = c.room.members.get(c.user.id); if (m && m.conn === c) { m.conn = null; m.gone = Date.now(); } } }
  private inputs(c: Conn, b: ArrayBuffer) { if (!c.room) return; const p = c.room.match.players.get(c.pid); if (p?.alive) c.room.match.input(p, decodeInputs(b)); }
  private profile(c: Conn, extra: object = {}) { if (c.user) c.send({ t: 'profile', p: c.user.profile, ...extra }); }
  private enter(c: Conn, u: User, token?: string) {
    // one live connection per account: the newest wins
    for (const o of this.conns) if (o !== c && o.user?.id === u.id) { u = o.user; o.user = null; o.send({ t: 'kicked' }); this.unqueue(o); this.leaveParty(o); o.room = null; o.ws.close(4001, 'replaced'); }
    for (const r of this.rooms) { const m = r.members.get(u.id); if (m) u = m.user; }
    if (c.user && c.user.id !== u.id) { this.unqueue(c); this.leaveParty(c); } c.user = u; const p = renew(u.profile); if (p.shopDay !== day()) { p.shopDay = day(); p.shop = shop(hall(p, 'market')); this.db.save(u); }
    c.send({ t: 'welcome', token, p, online: this.conns.size, place: this.db.place(u.id) });
    for (const r of this.rooms) { const m = r.members.get(u.id); if (m && !r.match.over && r.match.players.get(m.pid)?.alive) { m.conn = c; m.gone = 0; c.room = r; c.pid = m.pid; this.enterMatch(c, r, m.pid); } }
  }
  /** every copy of an account the server holds right now: the player may have reconnected while a password was being hashed */
  private *live(id: number): Generator<User> { for (const c of this.conns) if (c.user?.id === id) yield c.user; for (const r of this.rooms) { const m = r.members.get(id); if (m) yield m.user; } }
  private async auth(c: Conn, m: Record<string, unknown>) {
    const no = (e: string) => c.send({ t: 'auth', e }), u = c.user; if (c.room || c.gather) return no('Сначала закончи спуск');
    const name = String(m.name ?? '').normalize('NFC').trim(), pass = String(m.pass ?? ''); if (!/^[\p{L}\p{N}_\- ]{3,18}$/u.test(name)) return no('Имя: от 3 до 18 букв, цифр, пробелов или дефисов'); if (pass.length < 6 || pass.length > 100) return no('Пароль: не короче 6 знаков');
    if (m.t === 'register') { if (!u) return; if (!u.profile.guest) return no('Этот герой уже записан в книгу'); if (this.db.taken(name, u.id)) return no('Это имя уже занято'); }
    if (c.busy) return; if (!this.allowed('auth ' + c.ip, 20)) return no('Слишком много попыток. Подожди минуту.'); if (this.hashing >= 8) return no('Сервер занят. Попробуй ещё раз.');
    c.busy = true; this.hashing++; let who: User | null = null, done = false;
    try { if (m.t === 'login') who = await this.db.login(name, pass); else if ((done = await this.db.claim(u!.id, name, pass))) for (const o of this.live(u!.id)) { o.name = o.profile.name = name; o.profile.guest = false; } } finally { c.busy = false; this.hashing--; }
    if (!this.conns.has(c)) return; // the player left while the password was being checked
    if (m.t === 'register') { if (!done) return no('Это имя уже занято'); c.send({ t: 'auth', ok: 1 }); this.profile(c); return; }
    if (!who) return no('Имя или пароль не подошли'); if (c.room || c.gather) return no('Сначала закончи спуск'); this.enter(c, who, this.db.token(who.id)); c.send({ t: 'auth', ok: 1 });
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
      case 'meta': { if (c.room && c.room.match.players.get(c.pid)?.alive) { this.profile(c, { n: m.n, e: 'Во время спуска нельзя' }); return; } const e = act(u.profile, m.a as MetaAction, kit); if (!e) { this.db.save(u); if ((m.a as MetaAction).a === 'class') this.partyState(c.party); } this.profile(c, { n: m.n, e, a: (m.a as MetaAction).a }); return; }
      case 'top': c.send({ t: 'top', list: this.db.top(20), place: this.db.place(u.id), online: this.conns.size }); return;
      case 'party': this.partyOp(c, String(m.op), String(m.code ?? '')); return;
      case 'queue': if (m.op === 'join') this.enqueue(c); else if (m.op === 'leave') this.unqueue(c); else if (m.op === 'now' && this.queue && c.gather === this.queue && this.queue.groups.length === 1) this.launch(); return;
      case 'use': { const p = this.me(c); if (p) c.room!.match.use(p, String(m.k), Number(m.id)); return; }
      case 'move': { const p = this.me(c); if (p) c.room!.match.moveItem(p, m.from as string, m.to as string); return; }
      case 'leave': { if (!c.room) return; const p = c.room.match.players.get(c.pid); if (p?.alive) { p.left = true; c.room.match.leave(c.pid); } const mem = c.room.members.get(u.id); if (mem) { mem.conn = null; mem.gone = Date.now(); } if (p) p.left = true; c.room = null; c.pid = 0; this.profile(c); return; }
    }
  }
  private me(c: Conn): Player | undefined { const p = c.room?.match.players.get(c.pid); return p?.alive ? p : undefined; }

  // ---- parties
  private partyState(p: Party | null) { if (p) for (const c of p.members) c.send({ t: 'party', code: p.code, members: p.members.map((q) => ({ name: q.user!.name, cls: q.user!.profile.cls, level: q.user!.profile.heroes[q.user!.profile.cls].level, me: q === c, lead: q === p.members[0] })) }); }
  private partyOp(c: Conn, op: string, code: string) {
    if (c.gather || c.room) return;
    if (op === 'create') { this.leaveParty(c); let k = ''; do k = Array.from({ length: 4 }, () => 'АБВГДЕЖКМНПРСТУЭЯ'[Math.floor(Math.random() * 17)]).join(''); while (this.parties.has(k)); const p = { code: k, members: [c] }; this.parties.set(k, p); c.party = p; this.partyState(p); }
    else if (op === 'join') { const p = this.parties.get(code.trim().toUpperCase()); if (!p) { c.send({ t: 'party', e: 'Отряд с таким кодом не найден' }); return; } if (p.members.length >= 3) { c.send({ t: 'party', e: 'В отряде уже трое' }); return; } if (p.members[0].gather) { c.send({ t: 'party', e: 'Отряд уже спускается' }); return; } if (p === c.party) return; this.leaveParty(c); p.members.push(c); c.party = p; this.partyState(p); }
    else if (op === 'leave') { this.leaveParty(c); c.send({ t: 'party', code: null }); }
  }
  private leaveParty(c: Conn) { const p = c.party; if (!p) return; c.party = null; p.members = p.members.filter((q) => q !== c); if (!p.members.length) this.parties.delete(p.code); else this.partyState(p); }

  // ---- queue
  private enqueue(c: Conn) {
    if (c.gather || c.room) return; const g = c.party ? c.party.members : [c]; if (c.party && c.party.members[0] !== c) { c.send({ t: 'queue', e: 'Спуск начинает глава отряда' }); return; } if (g.some((q) => q.room || q.gather)) return;
    if (this.queue && this.queue.groups.flat().length + g.length > RULES.players) this.launch();
    if (!this.queue) { const wait = this.o.wait ?? 9000; this.queue = { groups: [], at: Date.now() + wait, timer: setTimeout(() => this.launch(), wait) }; }
    this.queue.groups.push([...g]); for (const q of g) q.gather = this.queue; if (this.queue.groups.flat().length >= RULES.players) this.launch(); else this.queueState();
  }
  private queueState() { const q = this.queue; if (!q) return; const all = q.groups.flat(); for (const c of all) c.send({ t: 'queue', left: Math.max(0, q.at - Date.now()), solo: q.groups.length === 1, list: all.map((o) => ({ name: o.user!.name, cls: o.user!.profile.cls })) }); }
  private unqueue(c: Conn) { const q = c.gather; if (!q) return; const g = q.groups.find((o) => o.includes(c)); if (!g) return; q.groups = q.groups.filter((o) => o !== g); for (const o of g) { o.gather = null; o.send({ t: 'queue', off: 1 }); } if (!q.groups.length) { clearTimeout(q.timer); if (this.queue === q) this.queue = null; } else this.queueState(); }
  private launch() {
    const q = this.queue; if (!q) return; clearTimeout(q.timer); this.queue = null; const groups = q.groups.map((g) => g.filter((c) => c.user && c.ws.readyState === 1)).filter((g) => g.length); if (!groups.length) return;
    // the first descents are plain, later most of them start with a sign
    const known = Math.max(0, ...groups.flat().map((c) => c.user!.profile.stats.runs)); const omen = this.o.omen && OMENS[this.o.omen] ? this.o.omen : known >= 2 && rng.chance(0.75) ? rng.pick(OMEN_IDS) : null;
    const room = new Room(this.o.seed ?? Math.floor(Math.random() * 2 ** 31), omen); this.rooms.add(room); const mt = room.match, used = new Set<string>(); let team = 1, sum = 0, n = 0, runs = 0; mt.onFinish = (r, p) => this.finish(room, r, p); const enter: [Conn, Player][] = [];
    for (const g of groups) { for (const c of g) { const u = c.user!, h = u.profile.heroes[u.profile.cls], cls = u.profile.cls; const { equip, belt } = outfit(h, cls, newId, hall(u.profile, 'cellar')), lore: Join['lore'] = {}; for (const { kind } of BEASTS) lore[kind] = loreOf(kind, u.profile.beasts?.[kind] ?? 0); const al = u.profile.altar, keep = hall(u.profile, 'altar') && al?.slot && !al.rest ? al.slot : undefined;
        const j: Join = { lore, keep, key: String(u.id), name: u.name, cls, level: h.level, equip, belt, skills: { ...h.skills }, kit: h.kit ?? [0, 0, 0], team }; const p = mt.join(j); room.members.set(u.id, { user: u, conn: c, pid: p.id, gone: 0 }); c.room = room; c.pid = p.id; c.gather = null; used.add(u.name); sum += h.level; n++; runs = Math.max(runs, u.profile.stats.runs); enter.push([c, p]); } team++; }
    // newcomers meet clumsier opponents on their first descents
    const ease = runs < 1 ? 0.3 : runs < 3 ? 0.18 : 0; for (let i = n; i < RULES.players; i++) { const b = makeBot(rng, used, team++, sum / n, CLASS_IDS[(i + Math.floor(rng.next() * 5)) % 5]); b.bot = Math.max(0.12, b.bot! - ease); mt.join(b); }
    for (const [c, p] of enter) this.enterMatch(c, room, p.id);
  }
  private enterMatch(c: Conn, r: Room, pid: number) { const p = r.match.players.get(pid)!; p.evs.length = 0; p.dirty = true; c.send({ t: 'match', seed: r.match.seed, omen: r.match.omen, you: pid, time: r.match.time, roster: r.match.roster(), st: r.match.statics(), skills: p.j.skills, kit: p.j.kit ?? [0, 0, 0], level: p.j.level, yaw: p.s.yaw }); }
  private finish(room: Room, r: Result, p: Player) {
    const m = [...room.members.values()].find((o) => o.pid === p.id); if (!m) return; const before = { ...m.user.profile.heroes[r.cls] }; const rep = settle(m.user.profile, r); this.db.save(m.user); const n = m.user.profile.heroes[r.cls];
    m.conn?.send({ t: 'result', r: { ...r, key: undefined }, rep, before: { level: before.level, xp: before.xp }, after: { level: n.level, xp: n.xp }, p: m.user.profile });
  }

  // ---- the clock
  private tick() {
    const now = performance.now(), step = 1000 / RULES.tick; this.acc = Math.min(this.acc + now - this.lastT, step * 5); this.lastT = now; if (this.acc < step) return; const a = performance.now();
    while (this.acc >= step) { this.acc -= step; for (const r of this.rooms) this.stepRoom(r); } this.load = this.load * 0.95 + (performance.now() - a) * 0.05;
  }
  private stepRoom(r: Room) {
    const mt = r.match; try { mt.step(); } catch (e) { console.error('match crashed, seed', mt.seed, e); mt.over = true; for (const m of r.members.values()) { m.conn?.send({ t: 'aborted' }); if (m.conn) { m.conn.room = null; m.conn.pid = 0; } } this.rooms.delete(r); return; }
    for (const m of r.members.values()) {
      const p = mt.players.get(m.pid)!; if (!m.conn) { if (p.alive && m.gone && Date.now() - m.gone > 45000) mt.leave(p.id); p.evs.length = 0; continue; }
      if (p.evs.length) { m.conn.send({ t: 'ev', e: p.evs }); p.evs = []; } if (p.dirty && p.alive) { p.dirty = false; m.conn.send({ t: 'ev', e: [mt.inventory(p)] }); }
      // the dead watch whoever is left of their team, then their killer
      let view = p; if (!p.alive) { const mate = [...mt.players.values()].find((q) => q.alive && q.team === p.team) ?? mt.players.get(p.hurtBy) ?? p; view = mate.alive ? mate : p; } m.conn.bin(mt.snapshot(p, view));
    }
    if (mt.over) { for (const m of r.members.values()) if (m.conn && m.conn.room === r) { m.conn.send({ t: 'over' }); m.conn.room = null; m.conn.pid = 0; } this.rooms.delete(r); }
  }
}
export type { Profile };
