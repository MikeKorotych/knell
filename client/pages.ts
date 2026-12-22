/** The cloister and the bestiary: two pages of the menu that only read the profile. */
import { BEASTS, HALLS, HALL_COST, HALL_IDS, LORE_GOLD, altarRest, beastSteps, loreOf } from '../shared/beasts';
import { MONSTERS, SLOTS, SLOT_NAME } from '../shared/defs';
import { itemName } from '../shared/derive';
import { Profile, hall } from '../shared/meta';
import { esc, num, plural } from './ui/dom';
import { icon } from './ui/icons';
import { ART } from './screens';
import { portrait } from './ui/itemicons';

export function hallPage(p: Profile): string {
  const lvl = hall(p, 'altar'), al = p.altar ?? { slot: null, rest: 0 }, worn = p.heroes[p.cls].equip;
  const oath = lvl ? `<div class="oath"><p>${al.rest ? `Алтарь молчит ещё ${al.rest} ${plural(al.rest, 'спуск', 'спуска', 'спусков')}` : al.slot ? 'Клятва принята' : 'Чем ты поклянёшься?'}</p><div>${SLOTS.map((s) => `<button data-do="oath" data-slot="${s}" class="${al.slot === s ? 'on' : ''}" aria-pressed="${al.slot === s}" data-tip="${esc(worn[s] ? itemName(worn[s]!) : 'Здесь пока ничего не надето')}">${SLOT_NAME[s]}</button>`).join('')}</div></div>` : '';
  return `<section class="wide"><header><h2>Обитель</h2><span>то, что отстроено, помогает всем пяти искателям</span></header><div class="halls scroll">${HALL_IDS.map((id) => {
    const h = HALLS[id], l = hall(p, id), c = HALL_COST[l], poor = c && (p.gold < c.gold || p.shards < c.shards);
    return `<article class="hall${l ? ' lit' : ''} l${l}"><div class="pic" style="background-image:url(${ART}hall-${id}.webp)"></div><div><h3>${h.name}<i>${HALL_COST.map((_, i) => `<u class="${i < l ? 'on' : ''}"></u>`).join('')}</i></h3><p class="lore">${h.lore}</p><p class="now">${h.does(l)}</p>${c ? `<p class="next">Дальше: ${h.does(l + 1)}</p>` : ''}${id === 'altar' ? oath : ''}</div>${c ? `<button data-do="hall" data-id="${id}"${poor ? ' disabled' : ''}><b>${l ? 'Улучшить' : 'Отстроить'}</b><span><span class="cost${p.gold < c.gold ? ' no' : ''}">${icon('gold')}${num(c.gold)}</span><span class="cost${p.shards < c.shards ? ' no' : ''}">${icon('shard')}${c.shards}</span></span></button>` : '<em>Отстроено</em>'}</article>`;
  }).join('')}</div></section>`;
}

export function beastPage(p: Profile): string {
  const seen = BEASTS.filter((b) => p.beasts?.[b.kind]).length, known = BEASTS.reduce((a, b) => a + loreOf(b.kind, p.beasts?.[b.kind] ?? 0), 0);
  return `<section class="wide beasts"><header><h2>Бестиарий</h2><span>встречено ${seen} из ${BEASTS.length}, изучено ступеней ${known} из ${BEASTS.length * 3}. Каждая ступень даёт +3% урона по этому врагу</span></header><div class="beastgrid scroll">${BEASTS.map((b) => {
    const n = p.beasts?.[b.kind] ?? 0, s = beastSteps(b.kind), t = loreOf(b.kind, n), next = s[Math.min(2, t)], from = t ? s[t - 1] : 0, m = MONSTERS[b.kind];
    return `<article class="beast${n ? '' : ' dark'}${t === 3 ? ' full' : ''} t${m.tier}"><div class="pic"><img src="${portrait(b.kind)}" alt=""></div><div><h3>${n ? m.name : 'Неизвестная тварь'}<i>${s.map((_, i) => `<u class="${i < t ? 'on' : ''}"></u>`).join('')}</i></h3><p class="lore">${n ? b.lore : 'Ты её ещё не побеждал.'}</p>${t ? `<p class="tip2">${b.tip}</p>` : n ? '<p class="tip2 dim">Победи ещё, чтобы узнать её слабость.</p>' : ''}<div class="bar"><i style="transform:scaleX(${t === 3 ? 1 : ((n - from) / (next - from)).toFixed(3)})"></i></div><span>${num(n)}${t === 3 ? ', изучено полностью' : ` из ${next}`}${t < 3 ? ` · ${icon('gold')}${LORE_GOLD[t + 1]}` : ''}</span></div></article>`;
  }).join('')}</div></section>`;
}
void altarRest;
