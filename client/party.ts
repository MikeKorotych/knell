/** The party beside the hero: who came, how they go down, and how to call a friend. */
import { CLASSES, GRADES, GRADE_IDS, Grade } from '../shared/defs';
import { CODE, Member, PARTY, TEAM } from '../shared/code';
import type { Profile } from '../shared/meta';
import { face } from './screens';
import { esc, plural } from './ui/dom';

export interface PartyView { code: string; own: boolean; bots: number; grade: Grade; members: Member[] }
export interface Gate { n: number; until: number }
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
/** a name the server made up for a guest */
export const nameless = (p: Profile) => !!p.guest && /-\d{4}$/.test(p.name);
export const invite = (code: string) => `${location.origin}${location.pathname}?join=${code}`;

const state = (m: Member) => (m.at === 'gone' ? ['gone', 'нет связи'] : m.at === 'below' ? ['below', 'в подземелье'] : m.lead ? ['lead', 'глава'] : m.ready ? ['yes', 'готов'] : ['', 'не готов']);
const row = (m: Member, own: boolean, lead: boolean) => { const [c, t] = state(m); return `<li class="${c}" style="--cc:${CLASSES[m.cls].color}"><img src="${face(m.cls)}" alt="${CLASSES[m.cls].name}"><div><b>${esc(m.name)}</b><span>ур. ${m.level}, <i>${t}</i></span></div>${own ? `<button class="squad s${m.squad}" data-do="squad" data-id="${m.id}"${lead || m.me ? '' : ' disabled'} data-tip="${lead || m.me ? 'Отряд. Нажми, чтобы сменить' : 'Отряд'}">${ROMAN[m.squad - 1]}</button>` : ''}${lead && !m.me ? `<button class="out" data-do="kick" data-id="${m.id}" data-tip="Убрать из отряда" aria-label="Убрать ${esc(m.name)} из отряда">×</button>` : ''}</li>`; };

const count = (n: number) => `${n} ${plural(n, 'бот', 'бота', 'ботов')}`;
/** how many bots and how good: the lead chooses, the others see the choice */
function botBox(q: PartyView, lead: boolean): string {
  const free = PARTY - q.members.length; if (!free) return '<p>Все восемь мест заняты, ботов не будет.</p>'; if (!lead) return `<p>${q.bots ? `С вами ${count(q.bots)}. Сложность: ${GRADES[q.grade].name.toLowerCase()}.` : 'Без ботов.'}</p>`;
  const b = (d: string, v: string | number, t: string | number, on: boolean, say = '') => `<button data-do="${d}" data-v="${v}" class="${on ? 'on' : ''}" aria-pressed="${on}"${say}>${t}</button>`;
  return `<div class="bots"><span>Боты</span><div class="modes" role="group" aria-label="Сколько ботов">${Array.from({ length: free + 1 }, (_, n) => b('bots', n, n, n === q.bots, ` aria-label="${n ? count(n) : 'Без ботов'}"`)).join('')}</div>${q.bots ? `<div class="modes" role="group" aria-label="Сложность ботов">${GRADE_IDS.map((g) => b('grade', g, GRADES[g].name, g === q.grade)).join('')}</div>` : ''}</div>`;
}

export function partyBox(q: PartyView | null, p: Profile): string {
  const name = nameless(p) ? `<button class="link" data-do="rename">Тебя зовут ${esc(p.name)}. Сменить имя</button>` : '';
  if (!q) return `<section class="party"><h3>Играть с друзьями</h3><p>Собери отряд и отправь ссылку. Втроём можно идти в общий спуск, до восьми человек могут сыграть между собой.</p><div class="row"><button data-do="party">Собрать</button><input id="code" maxlength="80" placeholder="КОД" autocomplete="off" spellcheck="false" aria-label="Код отряда, ${CODE} знаков"><button data-do="join" class="ghosty">Войти</button></div>${name}</section>`;
  const lead = !!q.members.find((m) => m.me)?.lead, n = q.members.length;
  return `<section class="party in${n > 4 ? ' many' : ''}"><h3>Отряд <b class="code" data-do="copycode" data-tip="Скопировать код">${q.code}</b></h3><button class="call" data-do="copy">Скопировать ссылку для друга</button><ul>${q.members.map((m) => row(m, q.own, lead)).join('')}</ul>
    <div class="modes">${lead ? `<button data-do="mode" data-v="" class="${q.own ? '' : 'on'}"${n > TEAM ? ' disabled data-tip="В общий спуск идут не больше чем втроём"' : ''}>Общий спуск</button><button data-do="mode" data-v="1" class="${q.own ? 'on' : ''}">Своя игра</button>` : `<b>${q.own ? 'Своя игра' : 'Общий спуск'}</b>`}</div>
    <p>${q.own ? 'Только ваш отряд. Ничего не теряется, опыт и добыча не идут в счёт.' : 'Вы вместе против остальных. Погибший теряет всё, что надел.'}</p>
    ${q.own ? `${botBox(q, lead)}${lead && n > 1 ? '<div class="row"><button class="ghosty" data-do="split" data-v="">Вместе</button><button class="ghosty" data-do="split" data-v="1">Каждый за себя</button></div>' : ''}` : ''}
    ${name}<button class="link" data-do="unparty">Покинуть отряд</button></section>`;
}
/** the big button: the lead opens the gate, the others say they are ready */
export function goButton(q: PartyView | null, gate: Gate | null): string {
  const me = q?.members.find((m) => m.me), b = (d: string, t: string, s: string, cls = '', off = false) => `<button class="go ${cls}" data-do="${d}"${off ? ' disabled' : ''}><b>${t}</b><span>${s}</span></button>`;
  if (q && me && !me.lead) return me.ready ? b('unready', 'Готов', q.members[0].at === 'below' ? 'глава ещё в подземелье' : 'ждём, когда глава откроет врата', 'set') : b('ready', 'Я готов', q.own ? 'своя игра: терять нечего' : 'общий спуск: всё всерьёз');
  const wait = q?.members.filter((m) => !m.lead && (!m.ready || m.at !== 'here')) ?? []; if (wait.length) return b('descend', 'Спуститься', wait.length > 2 ? `ждём ещё ${wait.length} ${plural(wait.length, 'искателя', 'искателей', 'искателей')}` : `ждём: ${wait.map((m) => esc(m.name)).join(', ')}`, '', true);
  if (q?.own) return !q.bots && q.members.length < 2 ? b('descend', 'Спуститься', 'позови хоть кого-нибудь или впусти ботов', '', true) : b('descend', 'Спуститься', `своя игра, ${q.bots ? count(q.bots) : 'без ботов'}`);
  return gate ? b('descend', 'Спуститься', `у врат уже ${plural(gate.n, 'ждёт', 'ждут', 'ждут')} ${gate.n} ${plural(gate.n, 'искатель', 'искателя', 'искателей')}`, 'call') : b('descend', 'Спуститься', 'восемь искателей, один колокол');
}
