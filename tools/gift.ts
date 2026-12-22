/** Fills one hero of a local test database, so the late game can be looked at without playing for a week: npx tsx tools/gift.ts <name> [level] [db]. Stop the server first. */
import { DatabaseSync } from 'node:sqlite';
import { CLASS_IDS } from '../shared/defs';
import { Rng } from '../shared/math';
import { Profile, stow } from '../shared/meta';
import { rollGear, simple } from '../sim/loot';

const [name, lvl = '9', file = 'data/dev.db'] = process.argv.slice(2); const db = new DatabaseSync(file); const r = db.prepare('SELECT id, profile FROM users WHERE name = ?').get(name) as { id: number; profile: string } | undefined; if (!r) { console.error('Нет такого искателя:', name); process.exit(1); }
const p = JSON.parse(r.profile) as Profile, rng = new Rng(r.id * 77 + 5); p.gold += 2400; p.shards += 60; p.renown += 900; for (const c of CLASS_IDS) p.heroes[c].level = +lvl;
for (let i = 0; i < 34; i++) stow(p, rollGear(rng, i < 12 ? 1 : 3, 3)); for (const [b, n] of [['p_hp', 3], ['bomb', 2], ['p_ward', 2]] as const) stow(p, { ...simple(b as never), n }); db.prepare('UPDATE users SET profile = ? WHERE id = ?').run(JSON.stringify(p), r.id); console.log('Готово:', name, p.stash.filter(Boolean).length, 'вещей'); db.close();
