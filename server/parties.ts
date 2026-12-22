import { PARTY, PartyMsg, SQUAD, TEAM, newCode, readCode } from '../shared/code';
import { GRADE_IDS, Grade } from '../shared/defs';
import type { User } from './db';
import type { Conn } from './lobby';

export interface Seat { user: User; conn: Conn | null; gone: number; ready: boolean; squad: number }
/** `own`: a private game for the party alone, where nothing is lost or earned. `bots` is how many the lead asked for: friends take their places, and leaving gives them back */
export interface Party { code: string; seats: Seat[]; own: boolean; bots: number; grade: Grade }
/** how many bots a private game really gets */
export const botsOf = (p: Party) => Math.min(p.bots, PARTY - p.seats.length);

/** a lost connection keeps its place this long; the lead passes on sooner */
export const KEEP = 60000, LEAD = 10000;

/** Parties belong to heroes, not to sockets: they outlive a reload, a dropped line and a whole descent. */
export class Parties {
  private codes = new Map<string, Party>(); private users = new Map<number, Party>();
  /** `halt` takes a connection, and whoever queues with it, away from the gate */
  constructor(private halt: (c: Conn, why?: string) => void, private miss: (c: Conn) => boolean, private keep = KEEP) {}
  of(id: number | undefined) { return id === undefined ? undefined : this.users.get(id); }
  seat(id: number) { return this.users.get(id)?.seats.find((s) => s.user.id === id); }
  get size() { return this.codes.size; }

  state(p: Party | undefined) {
    if (p) for (const s of p.seats) s.conn?.send({ t: 'party', code: p.code, own: p.own, bots: botsOf(p), grade: p.grade, members: p.seats.map((q, i) => { const f = q.user.profile; return { id: q.user.id, name: q.user.name, cls: f.cls, level: f.heroes[f.cls].level, me: q === s, lead: !i, ready: q.ready, squad: q.squad, at: !q.conn ? 'gone' : q.conn.room ? 'below' : 'here' }; }) } satisfies PartyMsg);
  }
  /** a hero came back: the same place, whichever socket holds it now */
  attach(c: Conn) { const s = this.seat(c.user!.id); if (!s) return; s.conn = c; s.gone = 0; this.state(this.of(c.user!.id)); }
  /** only the socket that holds the place can lose it: a replaced one closes later and changes nothing */
  detach(c: Conn) { const s = c.user && this.seat(c.user.id); if (!s || s.conn !== c) return; s.conn = null; s.gone = Date.now(); s.ready = false; this.state(this.of(c.user!.id)); }
  /** a guest logged into an account: the account takes the guest's place, unless it already has one somewhere */
  swap(c: Conn, from: User, to: User) { const p = this.of(from.id); if (!p) return; if (this.of(to.id)) { this.remove(p, from.id); return; } const s = this.seat(from.id)!; this.users.delete(from.id); this.users.set(to.id, p); s.user = to; s.conn = c; s.ready = false; }

  private open(code: string): Party { const p: Party = { code, seats: [], own: false, bots: PARTY - 1, grade: 'normal' }; this.codes.set(code, p); return p; }
  private sit(c: Conn, p: Party) {
    // whoever already stands at the gate steps back: the party goes down whole, and by the rules its screen shows
    for (const s of p.seats) if (s.conn) this.halt(s.conn, `${c.user!.name} теперь в отряде: начните заново`);
    const u = c.user!, full = [1, 2].find((n) => p.seats.filter((s) => s.squad === n).length < SQUAD) ?? 1; p.seats.push({ user: u, conn: c, gone: 0, ready: false, squad: full }); this.users.set(u.id, p);
    if (p.seats.length > TEAM && !p.own) this.mode(p, true); this.state(p);
  }
  private remove(p: Party, id: number) { p.seats = p.seats.filter((s) => s.user.id !== id); this.users.delete(id); if (p.seats.length) this.state(p); else this.codes.delete(p.code); }
  /** the stakes are different, so everyone agrees again */
  private mode(p: Party, own: boolean) { p.own = own; for (const s of p.seats) s.ready = false; }

  op(c: Conn, m: Record<string, unknown>) {
    const u = c.user!, no = (e: string) => c.send({ t: 'party', e }); if (c.room) return; const p = this.of(u.id), me = this.seat(u.id), lead = !!p && p.seats[0] === me;
    switch (m.op) {
      case 'create': if (p) { this.state(p); return; } { this.halt(c); let k = newCode(); while (this.codes.has(k)) k = newCode(); this.sit(c, this.open(k)); } return;
      // `back`: the page remembers a party the server has lost in a restart, and whoever returns first opens it again
      case 'join': case 'back': {
        const k = readCode(String(m.code ?? '')); if (!k) return no('Такого кода не бывает: в нём пять знаков'); if (p?.code === k) { this.state(p); return; } let to = this.codes.get(k);
        if (!to && m.op === 'join') return no(this.miss(c) ? 'Отряд с таким кодом не найден. Попроси новую ссылку' : 'Слишком много попыток. Подожди минуту'); if (to && to.seats.length >= PARTY) return no('В отряде уже восемь искателей');
        this.halt(c); if (p) this.remove(p, u.id); to = this.codes.get(k) ?? this.open(k); this.sit(c, to); return;
      }
      case 'leave': if (!p) { c.send({ t: 'party', code: null }); return; } this.halt(c, `${u.name} покидает отряд`); this.remove(p, u.id); c.send({ t: 'party', code: null }); return;
    }
    if (!p || !me) return;
    switch (m.op) {
      case 'ready': if (c.gather) return; me.ready = !!m.v; break;
      case 'kick': { const s = lead && p.seats.find((q) => q.user.id === m.id && q !== me); if (!s) return; if (s.conn) { this.halt(s.conn, `${s.user.name} покидает отряд`); s.conn.send({ t: 'party', code: null, kicked: 1 }); } this.remove(p, s.user.id); return; }
      case 'mode': if (!lead || c.gather || p.own === !!m.own) return; if (!m.own && p.seats.length > TEAM) return no('В общий спуск идут не больше чем втроём'); this.mode(p, !!m.own); break;
      // the open descent fills its places by its own rules
      case 'bots': { const v = m.v; if (!lead || !p.own || typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= PARTY) return; p.bots = v; break; }
      case 'grade': { const v = GRADE_IDS.find((g) => g === m.v); if (!lead || !p.own || !v) return; p.grade = v; break; }
      // everyone picks a squad for themselves, the lead for anyone
      case 'squad': { const s = p.seats.find((q) => q.user.id === m.id); if (!s || (!lead && s !== me)) return; for (let i = 1; i <= PARTY; i++) { const n = ((s.squad - 1 + i) % PARTY) + 1; if (n <= p.seats.length && p.seats.filter((q) => q.squad === n).length < SQUAD) { s.squad = n; break; } } break; }
      case 'split': if (!lead) return; p.seats.forEach((s, i) => { s.squad = m.v ? i + 1 : Math.floor(i / SQUAD) + 1; }); break;
      default: return;
    }
    this.state(p);
  }
  /** why this party cannot go down yet, or null */
  block(p: Party): string | null {
    const wait = p.seats.slice(1).filter((s) => !s.ready || !s.conn || s.conn.room); if (wait.length) return `Ждём: ${wait.map((s) => s.user.name).join(', ')}`;
    if (!p.own && p.seats.length > TEAM) return 'В общий спуск идут не больше чем втроём'; if (p.own && !botsOf(p) && p.seats.length < 2) return 'Без ботов нужен хотя бы один соперник или спутник'; return null;
  }
  /** once a second: forget those who did not come back, and pass on the lead of an empty seat */
  sweep(now = Date.now()) {
    for (const p of [...this.codes.values()]) {
      for (const s of [...p.seats]) if (!s.conn && now - s.gone > this.keep) this.remove(p, s.user.id);
      const a = p.seats[0], i = p.seats.findIndex((s) => s.conn); if (a && !a.conn && i > 0 && now - a.gone > Math.min(LEAD, this.keep / 2)) { p.seats.unshift(...p.seats.splice(i, 1)); p.seats[0].ready = false; this.state(p); }
    }
  }
}
