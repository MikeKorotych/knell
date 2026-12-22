import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Profile } from '../shared/meta';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');
/** off the main thread, so a password never holds up the fights */
const derive = (pass: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(pass, salt, 32, (e, k) => (e ? no(e) : ok(k))));
/** SQLite folds case for Latin letters only, and most names here are Cyrillic */
const fold = (n: string) => n.normalize('NFKC').toLowerCase().replaceAll('ё', 'е');
export interface User { id: number; name: string; profile: Profile }

/** accounts live in one SQLite file; the profile is a JSON document next to the few columns the leaderboard sorts by */
export class Db {
  private db: DatabaseSync;
  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, fold TEXT NOT NULL UNIQUE, pass TEXT, renown INTEGER NOT NULL DEFAULT 0, escapes INTEGER NOT NULL DEFAULT 0, kills INTEGER NOT NULL DEFAULT 0, profile TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS users_renown ON users(renown DESC);`);
  }
  taken(name: string, except = 0) { return !!this.db.prepare('SELECT 1 FROM users WHERE fold = ? AND id <> ?').get(fold(name), except); }
  create(profile: Profile): User { const now = Date.now(); const r = this.db.prepare('INSERT INTO users (name, fold, profile, created, seen) VALUES (?, ?, ?, ?, ?)').run(profile.name, fold(profile.name), JSON.stringify(profile), now, now); return { id: Number(r.lastInsertRowid), name: profile.name, profile }; }
  token(user: number): string { const t = randomBytes(24).toString('base64url'); this.db.prepare('INSERT INTO tokens (hash, user, created) VALUES (?, ?, ?)').run(hash(t), user, Date.now()); return t; }
  private row(r: unknown): User | null { if (!r) return null; const q = r as { id: number; name: string; profile: string }; return { id: q.id, name: q.name, profile: JSON.parse(q.profile) as Profile }; }
  byToken(t: string): User | null { return this.row(this.db.prepare('SELECT u.id, u.name, u.profile FROM tokens t JOIN users u ON u.id = t.user WHERE t.hash = ?').get(hash(t))); }
  /** a guest keeps everything when they pick a name and a password */
  async claim(id: number, name: string, pass: string): Promise<boolean> { const salt = randomBytes(16), key = await derive(pass, salt); if (this.taken(name, id)) return false; return Number(this.db.prepare("UPDATE users SET name = ?, fold = ?, pass = ?, profile = json_set(profile, '$.name', ?, '$.guest', json('false')) WHERE id = ? AND pass IS NULL").run(name, fold(name), `${salt.toString('hex')}:${key.toString('hex')}`, name, id).changes) === 1; }
  /** only a guest: a name in the book belongs to its password */
  rename(id: number, name: string): boolean { if (this.taken(name, id)) return false; return Number(this.db.prepare("UPDATE users SET name = ?, fold = ?, profile = json_set(profile, '$.name', ?) WHERE id = ? AND pass IS NULL").run(name, fold(name), name, id).changes) === 1; }
  async login(name: string, pass: string): Promise<User | null> { const r = this.db.prepare('SELECT id, name, pass, profile FROM users WHERE fold = ?').get(fold(name)) as { pass: string | null } | undefined; const [salt, key] = (r?.pass ?? `${'0'.repeat(32)}:${'0'.repeat(64)}`).split(':'); const k = await derive(pass, Buffer.from(salt, 'hex')); if (!timingSafeEqual(k, Buffer.from(key, 'hex')) || !r?.pass) return null; return this.row(this.db.prepare('SELECT id, name, profile FROM users WHERE fold = ?').get(fold(name))); }
  save(u: User) { const p = u.profile; this.db.prepare('UPDATE users SET profile = ?, renown = ?, escapes = ?, kills = ?, seen = ? WHERE id = ?').run(JSON.stringify(p), p.renown, p.stats.escapes, p.stats.kills, Date.now(), u.id); }
  top(n = 20) { return this.db.prepare(`SELECT name, renown, escapes, kills, COALESCE(json_extract(profile, '$.stats.best'), 0) AS best FROM users WHERE renown > 0 ORDER BY renown DESC, id LIMIT ?`).all(n) as { name: string; best: number; renown: number; escapes: number; kills: number }[]; }
  place(id: number) { const r = this.db.prepare('SELECT COUNT(*) + 1 AS n FROM users WHERE renown > (SELECT renown FROM users WHERE id = ?)').get(id) as { n: number }; return Number(r.n); }
  close() { this.db.close(); }
}
