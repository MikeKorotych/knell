/** Bots fill empty places. They press the same buttons as people do, with human reaction times and shaky hands. */
import { A, BTN, CLASSES, CLASS_IDS, ClassId, Equip, GRADES, Item, ITEMS, KIT_LEVEL, Kit, M, MATK, MONSTERS, RULES, gloomRadius } from '../shared/defs';
import { itemValue } from '../shared/derive';
import { CENTER, K } from '../shared/dungeon';
import { Rng, clamp, hash2, hyp, wrapAngle, yawTo } from '../shared/math';
import { Input, casting, whirling } from '../shared/player';
import { TREES } from '../shared/skills';
import { isAttack } from './ai';
import { armOf, makeGear, simple } from './loot';
import { Join, Match, Mob, Player, Unit, isBoss } from './match';

const NAMES = ['Горислав', 'Мрак', 'Веленя', 'Костыль', 'Хмурая', 'Сивый', 'Нежата', 'Плакальщик', 'Ворожея', 'Рогнеда', 'Лютобор', 'Кривда', 'Пепел', 'Дрёма', 'Зимник', 'Полуночница', 'Беглый', 'Чертополох', 'Осока', 'Кашель', 'Молчан', 'Свеча', 'Рябой', 'Гробарь', 'Тихоня', 'Клык', 'Немила', 'Старшой', 'Волчья Сыть', 'Последыш'];
export function makeBot(rng: Rng, used: Set<string>, team: number, avg: number, cls?: ClassId, grade: { skill: number; level: number } = GRADES.normal): Join {
  let name = rng.pick(NAMES); for (let i = 0; i < 30 && used.has(name); i++) name = rng.pick(NAMES); used.add(name); const c = cls ?? rng.pick(CLASS_IDS), level = clamp(Math.round(avg + grade.level + rng.range(-3, 3)), 1, 25);
  const rar = () => { const q = rng.next() + level * 0.022; return q > 1.28 ? 3 : q > 0.98 ? 2 : q > 0.55 ? 1 : 0; }; const equip: Equip = { weapon: { ...makeGear(rng, armOf(rng, CLASSES[c].weapon), rar()) } }; if (equip.weapon!.r === 0) equip.weapon!.free = 1;
  const heavy = c === 'warden' || c === 'reaver'; if (rng.chance(0.6)) equip.chest = makeGear(rng, heavy ? 'chest_h' : 'chest_l', rar()); if (rng.chance(0.5)) equip.helm = makeGear(rng, heavy ? 'helm_h' : 'helm_l', rar()); if (rng.chance(0.5)) equip.boots = makeGear(rng, heavy ? 'boots_h' : 'boots_l', rar()); if (rng.chance(0.3)) equip.ring = makeGear(rng, 'ring', Math.max(1, rar()));
  const skills: Record<string, number> = {}; const br = rng.int(0, 2); let pts = level - 1; for (const n of TREES[c].nodes.filter((q) => q.branch === br)) { const k = Math.min(n.max, pts); if (k > 0) skills[n.id] = k; pts -= k; }
  const kit = KIT_LEVEL.map((n) => (level >= n && rng.chance(0.45) ? 1 : 0)) as Kit;
  return { key: 'bot:' + name, name, cls: c, kit, level, equip, belt: [{ ...simple('p_hp', 2), free: 1 }, rng.chance(0.6) ? simple(rng.pick(['bomb', 'oil', 'p_rage'])) : null, rng.chance(0.4) ? simple('p_hp') : null], skills, team, bot: clamp(0.35 + grade.skill + rng.next() * 0.5 + level * 0.008, 0.12, 0.97) };
}

export class BotBrain {
  seq = 0; yaw = 0; pitch = 0; init = false; path: { x: number; z: number }[] | null = null; pathT = 0; gx = 0; gz = 0; foe = 0; scan = 0; seen = 0; side = 1; sideT = 0; react = 0; guard = 0; lmb = 0; hold = 0; goal: { k: string; id: number; x: number; z: number } | null = null; goalT = 0; bad = new Set<string>(); leaveAt: number; aimE = 0; aimEP = 0; aimT = 0; dashT = 0; stuckT = 0; lx = 0; lz = 0; heal = 0; useT = 0; home = 0; brave: number; lastAtk = 0;
  constructor(public skill: number, rng: Rng) { this.leaveAt = RULES.portalsAt + rng.range(4, 120); this.brave = rng.next(); }
}
const eyeH = 1.62;
export function thinkBot(mt: Match, p: Player) {
  const b = p.brain!, s = p.s, r = mt.rng, w = mt.w, c = CLASSES[p.j.cls], t = mt.time, ct = mt.clock, dt = 1 / 30; if (!b.init) { b.init = true; b.yaw = s.yaw; b.lx = s.x; b.lz = s.z; b.home = Math.atan2(s.z - CENTER, s.x - CENTER); }
  let btn = 0, wx = 0, wz = 0, look: number | null = null, lookP = 0; const press = (k: number) => { btn |= k; };
  // ---- eyes
  if ((b.scan -= dt) <= 0) {
    b.scan = 0.2 + r.next() * 0.1; let best: Unit | null = null, bs = 1e9;
    const see = (u: Unit, reach: number) => { const dx = u.x - s.x, dz = u.z - s.z, d = hyp(dx, dz); if (d > reach || Math.abs(u.y - s.y) > 5) return -1; if (d > 5 && Math.abs(wrapAngle(yawTo(dx, dz) - b.yaw)) > 1.5) return -1; return w.los(s.x, s.y + eyeH, s.z, u.x, u.y + 1.2, u.z) ? d : -1; };
    for (const q of mt.players.values()) { if (q === p || !q.alive || q.team === p.team || (q.s.veil > 0 && hyp(q.x - s.x, q.z - s.z) > 3)) continue; const d = see(q, (q.s.lamp ? 20 : 12) * (0.7 + b.brave * 0.5)); const angry = p.hurtBy === q.id && t - p.hurtT < 5; const truce = q.j.bot && t < 175 && hash2(Math.min(p.id, q.id), Math.max(p.id, q.id), 7) > 0.14; if (d >= 0 && (truce ? angry && b.brave > 0.6 : angry || b.foe === q.id || d < (t < 40 ? 5 : 8) || (t > 90 && (d < 9 || b.brave > 0.62 || q.s.hp < q.d.hpMax * 0.45)))) { const sc = d - 3 - (b.foe === q.id ? 4 : 0) + (q.s.hp / q.d.hpMax) * 3; if (sc < bs) { bs = sc; best = q; } } }
    for (const m of mt.mobs.values()) { if (m.dead || m.kind === 'censer' || (isBoss(m) && m.target !== p.id)) continue; const d = see(m, m.target === p.id ? 18 : 10); if (d >= 0) { const sc = d + (m.target === p.id ? -2 : 4) + (m.hpMax > 130 ? 4 : 0) - (b.foe === m.id ? 2.5 : 0); if (sc < bs) { bs = sc; best = m; } } }
    if (best) { if (b.foe !== best.id) b.react = 0.18 + (1 - b.skill) * 0.4; b.foe = best.id; b.seen = t; } else if (t - b.seen > 3) b.foe = 0;
  }
  b.react = Math.max(0, b.react - dt); b.sideT -= dt; if (b.sideT <= 0) { b.sideT = r.range(0.7, 2); b.side = r.chance(0.5) ? 1 : -1; } b.dashT -= dt; b.guard -= dt; b.useT -= dt; b.heal -= dt;
  if ((b.aimT -= dt) <= 0) { b.aimT = r.range(0.15, 0.4); const e = (1 - b.skill) * 0.12 + 0.012; b.aimE = r.range(-e, e); b.aimEP = r.range(-e, e) * 0.6; }
  const foe = b.foe ? mt.unit(b.foe) : undefined; const fl = foe && !foe.dead && !(foe instanceof Player && !foe.alive) ? foe : undefined; if (!fl) b.foe = 0;
  const hp = s.hp / p.d.hpMax, R = gloomRadius(ct + 8), out = hyp(s.x - CENTER, s.z - CENTER) > R - 3 && ct > RULES.gloomStart - 15;
  const pot = p.belt.findIndex((i) => i?.b === 'p_hp'), fd = fl ? hyp(fl.x - s.x, fl.z - s.z) : 99;
  const go = (x: number, z: number, stop = 0.6): boolean => { // follow a path; true on arrival
    const d = hyp(x - s.x, z - s.z); if (d < stop) return true; if (hyp(x - b.gx, z - b.gz) > 1.2 || (b.pathT -= dt) <= 0 || !b.path) { b.gx = x; b.gz = z; b.path = w.path(s.x, s.z, x, z, 16000); b.pathT = 2.5 + r.next(); if (!b.path) return false; }
    while (b.path.length > 1 && hyp(b.path[0].x - s.x, b.path[0].z - s.z) < 0.7) b.path.shift(); const n = b.path[0]; if (!n) return true; const m = hyp(n.x - s.x, n.z - s.z) || 1; wx = (n.x - s.x) / m; wz = (n.z - s.z) / m; if (look === null) look = yawTo(wx, wz); return false;
  };
  const away = (u: { x: number; z: number }) => { const dx = s.x - u.x, dz = s.z - u.z, m = hyp(dx, dz) || 1; for (const a of [0, 0.7, -0.7, 1.4, -1.4]) { const ca = Math.cos(a), sa = Math.sin(a), qx = (dx / m) * ca - (dz / m) * sa, qz = (dx / m) * sa + (dz / m) * ca; if (w.navOpen(s.x + qx * 1.2, s.z + qz * 1.2) && w.navOpen(s.x + qx * 2.2, s.z + qz * 2.2)) { wx = qx; wz = qz; return true; } } return false; };

  // step out of whatever is about to land
  let dodge = false; for (const z of mt.zones) { if (z.team === p.team || z.kind === 'trap') continue; const dx = s.x - z.x, dz = s.z - z.z, m = hyp(dx, dz), R2 = z.kind === 'firewall' ? z.hx : z.r; if (z.kind === 'ring') { const q = Math.abs(m - (z.t - z.delay) * z.hx); if (q < 1.7 && m > (z.t - z.delay) * z.hx - 0.4 && r.chance(0.12 + b.skill * 0.3)) press(BTN.JUMP); continue; } if (m > R2 + 0.5) continue; if (r.chance(0.1 + b.skill * 0.25)) { if (away({ x: z.x - dx * 0.01, z: z.z - dz * 0.01 })) { dodge = true; if (z.delay - z.t < 0.4 && s.stam > 30 && b.dashT <= 0) { b.dashT = 0.9; press(BTN.DASH); } } break; } }
  if (dodge) { /* keep running */ } else if (s.act === A.CHANNEL) { press(BTN.USE); if (fl && fd < 7 && p.hurtT > t - 0.6 && p.chan?.kind !== 'portal') btn = 0; }
  else if (hp < 0.45 && pot >= 0 && b.heal <= 0 && p.heal <= 0 && (fd > 5 || r.chance(0.02))) { press(BTN.C1 << pot); b.heal = 1.6; if (fl) away(fl); }
  else if (fl && !(out && fd > 6) && !(ct > b.leaveAt && b.brave < 0.6 && fd > 9)) fight();
  else if (whirling(s, p.d) && s.t > 1 && !(p.last.b & BTN.R)) press(BTN.R);
  else travel();

  function fight() {
    const kind = casting(s, p.d); if (kind === 'whirl' && whirling(s, p.d)) { const n = [...mt.foes(p.team, p.id)].filter((q) => hyp(q.x - s.x, q.z - s.z) < 5.5).length; if (fd > 1.4) { wx = (fl!.x - s.x) / (fd || 1); wz = (fl!.z - s.z) / (fd || 1); } look = yawTo(fl!.x - s.x, fl!.z - s.z); if (!n && s.t > 1 && !(p.last.b & BTN.R)) press(BTN.R); return; }
    const u = fl!, isP = u instanceof Player, vx = isP ? u.s.vx + u.s.kx : (u as Mob).vx, vz = isP ? u.s.vz + u.s.kz : (u as Mob).vz, dx = u.x - s.x, dz = u.z - s.z, bow = c.weapon === 'bow', staff = c.weapon === 'staff'; const los = w.los(s.x, s.y + eyeH, s.z, u.x, u.y + 1.2, u.z);
    const speed = bow ? 52 : staff ? 27 : 0, T = speed ? fd / speed : 0; const ax = u.x + vx * T, az = u.z + vz * T; look = yawTo(ax - s.x, az - s.z) + b.aimE; const drop = bow ? 3.5 * T * T : 0; lookP = Math.atan2(u.y + u.h * (b.skill > 0.7 && bow ? 0.88 : 0.68) + drop - (s.y + eyeH), Math.max(0.5, hyp(ax - s.x, az - s.z))) + b.aimEP; const facing = Math.abs(wrapAngle(look - b.yaw)) < 0.24 + (speed ? -0.12 : 0.1);
    if (b.react > 0) { b.react -= dt; return; }
    // read the enemy's wind-up and answer it
    let danger = false; if (isP) { const q = u.s, sw = q.act === A.HEAVY ? CLASSES[u.j.cls].heavy : CLASSES[u.j.cls].light[Math.max(0, q.combo) % CLASSES[u.j.cls].light.length]; danger = !CLASSES[u.j.cls].ranged && (q.act === A.LIGHT || q.act === A.HEAVY) && q.t < sw.wind && sw.wind - q.t < 0.17 && fd < sw.reach + (q.act === A.HEAVY && CLASSES[u.j.cls].leap ? 1.8 : 0.6); } else { const m = u as Mob; if (isAttack(m.act) && m.atk >= 0) { const a = MATK[m.kind][m.atk]; danger = a.wind - m.t < 0.17 && a.wind - m.t > 0 && (fd < a.reach + 0.6 || (a.lunge > 6 && fd < 7)) && a.arc > 0; } }
    if (danger && b.lastAtk !== Math.round(t * 2)) { b.lastAtk = Math.round(t * 2); if (r.chance(0.18 + b.skill * 0.55)) { if (c.alt.guard && s.stam > 25 && r.chance(0.75)) b.guard = 0.35; else if (s.stam > 30 && b.dashT <= 0) { b.dashT = 1.1; away({ x: u.x - dz * 0.6 * b.side, z: u.z + dx * 0.6 * b.side }); press(BTN.DASH); return; } } }
    if (b.guard > 0) { press(BTN.RMB); return; }
    if (hp < 0.3 && pot >= 0 && fd < 6 && s.stam > 30 && b.dashT <= 0 && away(u)) { b.dashT = 1; press(BTN.DASH); return; }
    if (hp < 0.28 && b.brave < 0.7 && fd < 14) { if (away(u)) { look = yawTo(wx, wz); return; } }
    // abilities, by situation
    const near = [...mt.foes(p.team, p.id)].filter((q) => hyp(q.x - s.x, q.z - s.z) < 5).length, ok = facing && los && s.act === A.NONE && r.chance(0.12 + b.skill * 0.1);
    if (ok) {
      const q = s.cd0 <= 0, e = s.cd1 <= 0, x = s.cd2 <= 0, big = isP || (u as Mob).hpMax > 200, ic = (i: number) => p.d.ab[i].icon;
      switch (p.j.cls) {
        case 'warden': if (q && (ic(0) === 'throw' ? fd > 3 && fd < 15 : fd > 1.6 && fd < 4.6)) press(BTN.Q); else if (e && (ic(1) === 'chains' ? fd < 6.5 && fd > 2 : near >= 2 || (fd < 5 && hp < 0.7))) press(BTN.E); else if (x && fd < 5 && (big || near >= 3)) press(BTN.R); break;
        case 'reaver': if (q && fd > 4 && fd < (ic(0) === 'pounce' ? 9 : 12)) press(BTN.Q); else if (e && fd < 5 && (big || near >= 2)) press(BTN.E); else if (x && fd < 3 && (ic(2) === 'behead' ? big || u.dead === false : big || near >= 3)) press(BTN.R); break;
        case 'shade': if (q && (ic(0) === 'smoke' ? fd < 5 && (hp < 0.6 || near >= 2) : fd > 5 && fd < 9.5)) press(BTN.Q); else if (e && (ic(1) === 'venom' ? fd < 4 && big : fd > 3 && (big || hp < 0.5))) press(BTN.E); else if (x && (ic(2) === 'doom' ? fd < 12 && big : fd < 7 && (big || near >= 3))) press(BTN.R); else if (fd > 5 && s.stam > 50) press(BTN.RMB); break;
        case 'hexer': if (q && fd < 14 && fd > 3) press(BTN.Q); else if (e && (ic(1) === 'icestep' ? fd < 4.5 : fd < 8)) press(BTN.E); else if (x && (ic(2) === 'inferno' ? fd < 4 && (big || near >= 2) : big || near >= 3)) press(BTN.R); else if (fd < 3.4) press(BTN.RMB); break;
        case 'hunter': if (q && ic(0) === 'leap' && fd < 4) press(BTN.Q); else if (e && (ic(1) === 'blast' ? fd > 4 && fd < 18 : fd < 7)) press(BTN.E); else if (x && fd > 4 && (big || near >= 3)) press(BTN.R); else if (fd < 2.3) press(BTN.RMB); break;
      }
      const jar = p.belt.findIndex((i) => i?.b === 'bomb' || i?.b === 'oil'), brew = p.belt.findIndex((i) => i?.b === 'p_rage'); if (!btn && jar >= 0 && fd > 5 && fd < 11 && (big || near >= 3) && b.useT <= 0) { b.useT = 6; press(BTN.C1 << jar); } else if (!btn && brew >= 0 && fd < 6 && big && b.useT <= 0) { b.useT = 6; press(BTN.C1 << brew); }
      if (btn) return;
    }
    if (c.ranged) {
      const want = bow ? 10 : 8; if (!los) go(u.x, u.z, 2); else { const m = fd || 1; let k = fd < want * 0.6 ? -1 : fd > want * 1.5 ? 1 : 0; wx = (dx / m) * k - (dz / m) * 0.75 * b.side; wz = (dz / m) * k + (dx / m) * 0.75 * b.side; if (!w.navOpen(s.x + wx, s.z + wz)) { b.side = -b.side; wx = wz = 0; k = 0; } }
      if (bow) { if (s.act === A.CHARGE) { const full = fd < 5 ? 0.45 : 0.92; if (!(s.chg >= full && facing && los)) press(BTN.LMB); } else if (los && s.act === A.NONE) press(BTN.LMB); }
      else { if (b.hold > 0) { b.hold -= dt; press(BTN.LMB); } else if (los && facing && (b.lmb = (b.lmb + 1) % 4) < 1) { press(BTN.LMB); if (r.chance(0.12) && fd > 5) b.hold = 0.9; } }
    } else {
      const reach = c.light[0].reach + u.r * 0.6; if (!los || fd > 4.5) go(u.x, u.z, 0.5); else if (fd > reach * 0.72) { wx = dx / fd; wz = dz / fd; if (!w.navOpen(s.x + wx * 0.8, s.z + wz * 0.8)) go(u.x, u.z, 0.5); } else { wx = (-dz / fd) * 0.6 * b.side; wz = (dx / fd) * 0.6 * b.side; if (!w.navOpen(s.x + wx, s.z + wz)) { b.side = -b.side; wx = wz = 0; } }
      // a full charge carries a warrior across the gap to whoever keeps shooting from afar
      const far = isP ? !!CLASSES[u.j.cls].ranged : MATK[(u as Mob).kind].some((a) => a.arc === 0 && a.reach > 8), leap = c.leap ? c.leap[1] + c.heavy.reach : 0;
      if (leap && b.hold <= 0 && los && facing && fd > reach + 1 && fd < leap + 1.5 && s.act === A.NONE && s.stam > 45 && r.chance(far ? 0.06 : 0.02)) b.hold = c.charge + 0.35;
      if (b.hold > 0) { b.hold -= dt; if (!(s.act === A.CHARGE && s.chg >= 0.98 && facing && fd < leap - 0.6)) press(BTN.LMB); else b.hold = 0; } else if (fd < reach + 0.15 && facing && s.stam > 12 && (b.lmb = (b.lmb + 1) % 4) < 1) { press(BTN.LMB); const st = isP ? u.s.act === A.STUN : (u as Mob).act === M.STAGGER; if (r.chance(st ? 0.5 : 0.08)) b.hold = c.charge * 0.9; }
      if (fd > 5 && fd < 9 && isP && s.stam > 70 && b.dashT <= 0 && r.chance(0.02)) { b.dashT = 2; press(BTN.DASH); }
    }
  }
  function travel() {
    const way = p.belt.findIndex((i) => i?.b === 'scroll'); if (way >= 0 && b.useT <= 0 && ct > RULES.gloomStart + 10 && hp < 0.6 && !out) { b.useT = 12; press(BTN.C1 << way); return; }
    if ((b.goalT -= dt) <= 0 || !b.goal) pick();
    const g = b.goal; if (!g) { b.yaw += 0.02; return; }
    if (hp < 0.6 && pot >= 0 && p.heal <= 0 && b.heal <= 0) { press(BTN.C1 << pot); b.heal = 4; }
    const reach = g.k === 'item' ? 1.3 : g.k === 'chest' ? 1.7 : g.k === 'shrine' ? 2.2 : 1.1; if (go(g.x, g.z, reach)) { look = yawTo(g.x - s.x, g.z - s.z); if (g.k === 'item') { if (!mt.pickup(p, g.id)) b.bad.add(g.k + g.id); b.goal = null; } else if (g.k === 'chest' || g.k === 'portal' || g.k === 'shrine') { if (s.act === A.NONE) mt.use(p, g.k, g.id); if (p.chan) { press(BTN.USE); b.goalT = 8; } else { b.bad.add(g.k + g.id); b.goal = null; } } else b.goal = null; }
    else if (!b.path) { b.bad.add(g.k + g.id); b.goal = null; }
    if (hyp(s.x - b.lx, s.z - b.lz) > 0.8) { b.lx = s.x; b.lz = s.z; b.stuckT = 0; } else if ((b.stuckT += dt) > 2.2 && s.act !== A.CHANNEL) { b.stuckT = 0; if (b.goal) b.bad.add(b.goal.k + b.goal.id); b.goal = null; b.path = null; press(BTN.JUMP); }
  }
  function pick() {
    b.goalT = 1.6 + r.next(); const d = w.d, boss = [...mt.mobs.values()].some((m) => isBoss(m) && m.kind !== 'butcher' && !m.dead), inR = (x: number, z: number) => (hyp(x - CENTER, z - CENTER) < gloomRadius(ct + 15) - 2 || ct < RULES.gloomStart - 30) && !(boss && ct < RULES.finalAt && hyp(x - CENTER, z - CENTER) < 19); const full = !p.bag.some((i) => !i); const value = p.bag.reduce((a, i) => a + (i ? itemValue(i) : 0), 0);
    const near = <T extends { id: number; x: number; z: number }>(k: string, list: T[], max: number) => { let q: T | null = null, bd = max; for (const o of list) { if (b.bad.has(k + o.id)) continue; const e = hyp(o.x - s.x, o.z - s.z) + (k === 'chest' ? Math.abs(wrapAngle(Math.atan2(o.z - CENTER, o.x - CENTER) - b.home)) * 9 : 0); if (e < bd && inR(o.x, o.z)) { bd = e; q = o; } } return q; };
    const set = (k: string, o: { id: number; x: number; z: number }) => { b.goal = { k, id: o.id, x: o.x, z: o.z }; };
    const it = near('item', [...mt.drops.values()].filter((q) => q.it.b === 'coins' || !full), 13); if (it) { set('item', it); return; }
    const open = mt.portals.filter((q) => q.open); if (open.length && (ct > b.leaveAt || full || value > 700 || hp < 0.35)) { let q = open[0], bd = 1e9; for (const o of open) { const e = hyp(o.x - s.x, o.z - s.z) + (inR(o.x, o.z) ? 0 : 60); if (e < bd) { bd = e; q = o; } } b.goal = { k: 'portal', id: q.id, x: q.x, z: q.z }; b.bad.delete('portal' + q.id); b.goalT = 6; return; }
    if (hp < 0.55) { const q = near('shrine', d.shrines.filter((o) => !mt.shrineUsed[o.id]), 40); if (q) { set('shrine', q); b.goalT = 9; return; } }
    const ch = near('chest', d.chests.filter((o) => !mt.chestOpen[o.id]), ct < RULES.portalsAt ? 60 : 24); if (ch) { set('chest', ch); b.goalT = 12; return; }
    if (ct > RULES.gloomStart && r.chance(0.5)) { const lim = boss && ct < RULES.finalAt ? 26 : 12, a = r.next() * 6.28, n = w.nearestNav(CENTER + Math.cos(a) * lim, CENTER + Math.sin(a) * lim); if (n >= 0) { b.goal = { k: 'roam', id: n, x: (n % 128) + 0.5, z: ((n / 128) | 0) + 0.5 }; b.goalT = 10; return; } }
    const rm = r.pick(d.rooms.filter((q) => inR(q.cx, q.cz))) ?? d.rooms[12]; const n = w.nearestNav(rm.cx + r.range(-3, 3), rm.cz + r.range(-3, 3)); if (n >= 0) { b.goal = { k: 'roam', id: n, x: (n % 128) + 0.5, z: ((n / 128) | 0) + 0.5 }; b.goalT = 12; }
  }
  // ---- never walk into a hole
  if (hyp(wx, wz) > 0.05) { const m = hyp(wx, wz), k = w.kindAt(s.x + (wx / m) * 0.9, s.z + (wz / m) * 0.9); if ((k === K.PIT || k === K.LAVA) && s.ground) { wx = wz = 0; btn &= ~BTN.DASH; b.side = -b.side; b.path = null; } }
  // ---- hands: the view turns at a human pace
  const turn = (5.5 + b.skill * 5) * dt; if (look !== null) { const e = wrapAngle(look - b.yaw); b.yaw = wrapAngle(b.yaw + clamp(e * 0.35, -turn, turn)); } b.pitch += clamp(lookP - b.pitch, -turn * 0.6, turn * 0.6);
  const cy = Math.cos(b.yaw), sy = Math.sin(b.yaw), mx = wx * cy - wz * sy, mz = wx * sy + wz * cy; const one = (): Input => ({ seq: ++b.seq, b: btn, yaw: b.yaw, pitch: b.pitch, mx, mz, rt: mt.time }); p.queue.push(one(), one());
}
void ITEMS; void MONSTERS; void (0 as unknown as Item);
