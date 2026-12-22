/** Skill trees: three branches of six tiers per class. Stat ranks, rule-changing flags and one key talent. */
import type { ClassId, Mods } from './defs';

export interface Node { id: string; name: string; text: string; max: number; mods?: Mods; flag?: string; icon: string; branch: number; tier: number; x: number; need: number }
export interface Branch { name: string; text: string }
export interface Tree { branches: [Branch, Branch, Branch]; nodes: Node[] }
/** points that must sit in the branch before a tier opens */
/** the last tier holds key talents: a hero may own only one of the three */
export const TIER_NEED = [0, 2, 4, 6, 8, 9];
export const KEYSTONE = 5;
type Raw = [name: string, max: number, icon: string, modsOrFlag: Mods | string, text?: string];
const MODTEXT: Partial<Record<keyof Mods, (v: string) => string>> = {
  hp: (v) => `+${v} здоровья`, stam: (v) => `+${v} выносливости`, regen: (v) => `+${v} к восстановлению сил`, dmg: (v) => `+${v} к урону оружия`, heavy: (v) => `+${v} к урону тяжёлых атак`, power: (v) => `+${v} к силе умений`,
  speed: (v) => `+${v} к скорости бега`, haste: (v) => `+${v} к скорости атаки`, armor: (v) => `+${v} брони`, cdr: (v) => `умения готовы на ${v} быстрее`, steal: (v) => `${v} урона лечит тебя`, head: (v) => `+${v} к урону в голову`,
  back: (v) => `+${v} к урону в спину`, poise: (v) => `+${v} к стойкости`, luck: (v) => `+${v} к удаче`, greed: (v) => `+${v} золота`,
};
const flat = new Set(['hp', 'stam', 'armor']);
const describe = (m: Mods) => { const t = Object.entries(m).map(([k, v]) => MODTEXT[k as keyof Mods]!(flat.has(k) ? String(v) : `${Math.round((v as number) * 100)}%`)).join(', '); return `${t[0].toUpperCase()}${t.slice(1)} за ранг.`; };
function tree(id: string, defs: [name: string, text: string, nodes: Raw[]][]): Tree {
  const nodes: Node[] = [];
  defs.forEach(([, , list], b) => list.forEach(([name, max, icon, m, text], t) => {
    const f = typeof m === 'string' ? m : undefined;
    nodes.push({ id: `${id}${b}${t}`, name, max, icon, branch: b, tier: t, x: [0, -0.35, 0.35, 0.2, -0.12, 0][t], need: TIER_NEED[t], flag: f, mods: f ? undefined : (m as Mods), text: text ?? describe(m as Mods) });
  }));
  return { branches: defs.map(([name, text]) => ({ name, text })) as Tree['branches'], nodes };
}

export const TREES: Record<ClassId, Tree> = {
  warden: tree('w', [
    ['Бастион', 'Щит, который не опускается', [
      ['Крепкая кость', 3, 'heart', { hp: 8 }], ['Кованые пластины', 3, 'shield', { armor: 4 }], ['Ответ стали', 1, 'parry', 'parryHeal', 'Парирование возвращает 12 здоровья и все силы.'],
      ['Держать строй', 2, 'wall', { poise: 0.15, stam: 8 }], ['Железный колокол', 1, 'bell', 'bellAlly', 'Щит от Набата вдвое прочнее и накрывает союзников рядом.'],
      ['Крепость', 1, 'fortress', 'fortress', 'Блок держит удары со всех сторон, а с поднятым щитом ты почти не теряешь скорости.']]],
    ['Молот', 'Каждый удар — приговор', [
      ['Тяжёлая рука', 3, 'sword', { dmg: 0.05 }], ['Полный замах', 3, 'hammer', { heavy: 0.1 }], ['Рипост', 1, 'riposte', 'riposte', 'После парирования следующий удар наносит +60% урона.'],
      ['Ритм', 2, 'haste', { haste: 0.05 }], ['Приговор', 1, 'smite', 'quake', 'Кара бьёт на 40% шире и сбрасывает откат Удара щитом.'],
      ['Раскат', 1, 'shock', 'shock', 'Тяжёлая атака с полного замаха бьёт в пол: волна ранит на 18 всех перед тобой.']]],
    ['Дозор', 'Свет не гаснет', [
      ['Лёгкий шаг', 3, 'boot', { speed: 0.02 }], ['Молитва', 3, 'clock', { cdr: 0.05 }], ['К стене', 1, 'bash', 'bashWall', 'Удар щитом о стену наносит двойной урон и глушит дольше.'],
      ['Выдержка', 2, 'lung', { regen: 0.12 }], ['Святой огонь', 1, 'flame', 'holy', '+20% урона нежити, пока твой фонарь зажжён.'],
      ['Клятва', 1, 'oath', 'undying', 'Раз за спуск смертельный удар оставляет тебе 1 здоровья и 2 секунды неуязвимости.']]],
  ]),
  reaver: tree('r', [
    ['Кровь', 'Рана кормит ярость', [
      ['Жажда', 3, 'drop', { steal: 0.02 }], ['Толстая шкура', 3, 'heart', { hp: 9 }], ['Кровавый крюк', 1, 'hook', 'bloodHook', 'Крюк лечит на 18 при попадании.'],
      ['Живучесть', 2, 'armor', { armor: 5 }], ['На последнем вздохе', 1, 'skull', 'lowRage', 'Ниже 40% здоровья: +20% урона и скорости атаки.'],
      ['Кровавая баня', 1, 'bath', 'bloodbath', 'Убийство лечит на 14 и ненадолго вызывает Ярость.']]],
    ['Жатва', 'Один взмах — много голов', [
      ['Острое лезвие', 3, 'axe', { dmg: 0.05 }], ['Размах', 3, 'hammer', { heavy: 0.1 }], ['Рваная рана', 1, 'bleed', 'cleaveBleed', 'Тяжёлая атака вызывает кровотечение: 18 урона за 3 секунды.'],
      ['Натиск', 2, 'haste', { haste: 0.05 }], ['Палач', 1, 'execute', 'execute', '+35% урона врагам, у которых меньше четверти здоровья.'],
      ['Гильотина', 1, 'guillotine', 'guillotine', 'Тяжёлая атака добивает тварь, у которой меньше пятой части здоровья. Боссов не берёт.']]],
    ['Буря', 'Остановиться — значит умереть', [
      ['Разбег', 3, 'boot', { speed: 0.02 }], ['Второе дыхание', 3, 'lung', { regen: 0.08, stam: 4 }], ['Не сломить', 1, 'wall', 'unstop', 'Пока идёт тяжёлая атака, ты получаешь на четверть меньше урона, и её не сбивает даже оглушение.'],
      ['Гнев', 2, 'clock', { cdr: 0.07 }], ['Око бури', 1, 'whirl', 'bigSpin', 'Смерч шире на 30% и затягивает врагов.'],
      ['Сталь на ветру', 1, 'storm', 'storm', 'В Смерче ты на четверть быстрее, а стрелы и чары отлетают от клинка.']]],
  ]),
  shade: tree('s', [
    ['Кинжал', 'Удар, которого не видят', [
      ['Заточка', 3, 'dagger', { dmg: 0.05 }], ['Между рёбер', 3, 'back', { back: 0.12 }], ['Яд', 1, 'poison', 'poison', 'Удар в спину отравляет: 24 урона за 4 секунды.'],
      ['Быстрые руки', 2, 'haste', { haste: 0.06 }], ['Засада', 1, 'veil', 'ambush', 'Первый удар из Савана наносит двойной урон.'],
      ['Безликая', 1, 'faceless', 'assassin', 'Убийство ударом в спину прячет в Саван на 2,5 секунды.']]],
    ['Туман', 'Меня здесь не было', [
      ['Бесшумный шаг', 3, 'boot', { speed: 0.02 }], ['Гибкость', 3, 'lung', { stam: 6, regen: 0.05 }], ['Уклонение', 1, 'dash', 'evade', 'Уйдя рывком от удара, 3 секунды наносишь +30% урона.'],
      ['Сумрак', 2, 'clock', { cdr: 0.07 }], ['Дыхание Мглы', 1, 'ghost', 'veilSpeed', 'В Саване ты на 25% быстрее, а сам он длится на 2 секунды дольше.'],
      ['Вторая тень', 1, 'twin', 'doubleJump', 'Можно прыгнуть ещё раз в воздухе. Падение больше не ранит.']]],
    ['Сталь', 'Семь ножей для семерых', [
      ['Верная рука', 3, 'eye', { head: 0.08 }], ['Острые грани', 3, 'power', { power: 0.08 }], ['Сквозной рывок', 1, 'cut', 'dashCut', 'Рывок сквозь врага ранит его на 16.'],
      ['Живучая', 2, 'heart', { hp: 9 }], ['Кровавый след', 1, 'blink', 'killBlink', 'Убийство мгновенно восстанавливает Шаг сквозь тень.'],
      ['Три лезвия', 1, 'triple', 'ricochet', 'Бросок ножа выпускает сразу три.']]],
  ]),
  hexer: tree('h', [
    ['Пламя', 'Гори ярче', [
      ['Жар', 3, 'flame', { dmg: 0.05 }], ['Раздуть угли', 3, 'hammer', { heavy: 0.08 }], ['Поджог', 1, 'burn', 'burn', 'Огонь поджигает: 15 урона за 3 секунды.'],
      ['Искры', 2, 'haste', { haste: 0.06 }], ['Сверхновая', 1, 'meteor', 'bigBall', 'Заряженный шар взрывается на 40% шире.'],
      ['Дыхание дракона', 1, 'dragon', 'dragon', 'Заряженный шар оставляет горящую землю на 4 секунды.']]],
    ['Лёд', 'Стой, где стоишь', [
      ['Холодный ум', 3, 'clock', { cdr: 0.05 }], ['Морозная воля', 3, 'power', { power: 0.08 }], ['Раскол', 1, 'frost', 'shatter', '+40% урона скованным врагам.'],
      ['Иней', 2, 'armor', { armor: 5 }], ['Вечная мерзлота', 1, 'nova', 'bigFrost', 'Оковы держат на секунду дольше и бьют шире.'],
      ['Ледяной доспех', 1, 'icearmor', 'icearmor', 'Кто ударит тебя вблизи, примёрзнет к полу. Раз в 4 секунды.']]],
    ['Пепел', 'Пережить пожар', [
      ['Закалка', 3, 'heart', { hp: 7 }], ['Дым', 3, 'boot', { speed: 0.02 }], ['Пепельный щит', 1, 'shield', 'emberShield', 'Каждое умение даёт щит на 14 урона.'],
      ['Ровное дыхание', 2, 'lung', { regen: 0.12 }], ['Звездопад', 1, 'stars', 'meteorTwin', 'За Падающей звездой следуют ещё две, поменьше.'],
      ['Феникс', 1, 'phoenix', 'phoenix', 'Раз за спуск смерть превращается во взрыв, и ты встаёшь с третью здоровья.']]],
  ]),
  hunter: tree('n', [
    ['Стрела', 'Один выдох — один выстрел', [
      ['Тугая тетива', 3, 'bow', { dmg: 0.05 }], ['Прицел', 3, 'eye', { head: 0.08 }], ['Навылет', 1, 'pierce', 'pierce', 'Стрела с полного натяжения пробивает насквозь.'],
      ['Скорострел', 2, 'haste', { haste: 0.06 }], ['Метка охотника', 1, 'mark', 'markHead', 'Попадание в голову метит цель: 5 секунд она получает +20% урона.'],
      ['Двойная тетива', 1, 'twinbow', 'deadeye', 'Полное натяжение выпускает вторую стрелу. Она слабее вдвое.']]],
    ['Капкан', 'Лес запомнил каждый твой шаг', [
      ['Ловкие пальцы', 3, 'clock', { cdr: 0.05 }], ['Зубья', 3, 'power', { power: 0.08 }], ['Ржавчина', 1, 'bleed', 'trapBleed', 'Капкан вызывает кровотечение: 18 урона за 3 секунды.'],
      ['Походник', 2, 'armor', { armor: 5 }], ['Поле капканов', 1, 'trap', 'trapTwo', 'Можно держать четыре капкана, откат вдвое короче.'],
      ['Пороховой зуб', 1, 'boomtrap', 'trapBoom', 'Капкан ещё и взрывается: 30 урона всем вокруг.']]],
    ['Ветер', 'Поймай, если сможешь', [
      ['Лёгкие ноги', 3, 'boot', { speed: 0.02 }], ['Долгий бег', 3, 'lung', { stam: 6, regen: 0.05 }], ['Залп в прыжке', 1, 'leap', 'leapVolley', 'Отскок выпускает три стрелы.'],
      ['Закалённый', 2, 'heart', { hp: 9 }], ['Попутный ветер', 1, 'wind', 'swift', 'После Отскока 3 секунды бежишь на 30% быстрее.'],
      ['Выстрел с небес', 1, 'skyshot', 'skyshot', 'В прыжке тетива натягивается почти вдвое быстрее, а стрелы бьют на четверть сильнее.']]],
  ]),
};
export const NODE: Record<string, Node> = Object.fromEntries(Object.values(TREES).flatMap((t) => t.nodes.map((n) => [n.id, n])));
export type Skills = Record<string, number>;
export const spent = (s: Skills) => Object.values(s).reduce((a, b) => a + b, 0);

/** checks a whole build: used by the server before saving and by the client to grey nodes out */
export function skillsValid(cls: ClassId, s: Skills, points: number): boolean {
  const nodes = TREES[cls].nodes; let sum = 0;
  for (const [id, r] of Object.entries(s)) { const n = nodes.find((q) => q.id === id); if (!n || !Number.isInteger(r) || r < 0 || r > n.max) return false; sum += r; }
  if (sum > points || nodes.filter((n) => n.tier === KEYSTONE && s[n.id] > 0).length > 1) return false;
  return nodes.every((n) => !(s[n.id] > 0) || nodes.reduce((a, q) => a + (q.branch === n.branch && q.tier < n.tier ? s[q.id] ?? 0 : 0), 0) >= n.need);
}
