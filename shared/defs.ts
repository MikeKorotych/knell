/** Everything the rules are made of: stats, classes, abilities, items, monsters. Plain data, both sides read it. */
import type { MonsterKind } from './dungeon';

export type StatKey = 'hp' | 'stam' | 'regen' | 'dmg' | 'heavy' | 'power' | 'speed' | 'haste' | 'armor' | 'cdr' | 'steal' | 'head' | 'back' | 'poise' | 'luck' | 'greed';
export const STATS: Record<StatKey, { name: string; to: string; pct: boolean }> = {
  hp: { name: 'Здоровье', to: 'к здоровью', pct: false }, stam: { name: 'Выносливость', to: 'к выносливости', pct: false }, regen: { name: 'Восстановление сил', to: 'к восстановлению сил', pct: true }, dmg: { name: 'Урон оружия', to: 'к урону оружия', pct: true },
  heavy: { name: 'Урон тяжёлых атак', to: 'к урону тяжёлых атак', pct: true }, power: { name: 'Сила умений', to: 'к силе умений', pct: true }, speed: { name: 'Скорость бега', to: 'к скорости бега', pct: true }, haste: { name: 'Скорость атаки', to: 'к скорости атаки', pct: true },
  armor: { name: 'Броня', to: 'к броне', pct: false }, cdr: { name: 'Перезарядка умений', to: 'к скорости перезарядки', pct: true }, steal: { name: 'Похищение жизни', to: 'к похищению жизни', pct: true }, head: { name: 'Урон в голову', to: 'к урону в голову', pct: true },
  back: { name: 'Урон в спину', to: 'к урону в спину', pct: true }, poise: { name: 'Стойкость', to: 'к стойкости', pct: true }, luck: { name: 'Удача', to: 'к удаче', pct: true }, greed: { name: 'Золото', to: 'к золоту', pct: true },
};
export const statText = (k: StatKey, v: number) => `${v > 0 ? '+' : '−'}${STATS[k].pct ? `${Math.round(Math.abs(v) * 100)}%` : Math.round(Math.abs(v))} ${STATS[k].to}`;
export type Mods = Partial<Record<StatKey, number>>;

// ------------------------------------------------------------------ actions
export const A = { NONE: 0, LIGHT: 1, CHARGE: 2, HEAVY: 3, BLOCK: 4, DASH: 5, STUN: 6, Q: 7, E: 8, R: 9, ALT: 10, DRINK: 11, CHANNEL: 12, DEAD: 13 } as const;
export const BTN = { LMB: 1, RMB: 2, JUMP: 4, DASH: 8, SNEAK: 16, USE: 32, Q: 64, E: 128, R: 256, C1: 512, C2: 1024, C3: 2048, LAMP: 4096 } as const;

export type ClassId = 'warden' | 'reaver' | 'shade' | 'hexer' | 'hunter';
export const CLASS_IDS: ClassId[] = ['warden', 'reaver', 'shade', 'hexer', 'hunter'];
export type WeaponKind = 'sword' | 'axe' | 'dagger' | 'staff' | 'bow';

export interface Swing {
  wind: number; act: number; rec: number; dmg: number; stam: number;
  /** half-angle in radians, reach in metres; dir: 1 right-to-left, -1 left-to-right, 0 straight down or thrust */
  arc: number; reach: number; dir: number; push: number; lunge: number; stagger: number;
  /** move speed while swinging */
  move: number;
}
const s = (wind: number, act: number, rec: number, dmg: number, stam: number, arc: number, reach: number, dir: number, push: number, lunge: number, stagger: number, move: number): Swing => ({ wind, act, rec, dmg, stam, arc, reach, dir, push, lunge, stagger, move });

/** `icon` doubles as the ability's identity in the rules */
export interface Ability { name: string; text: string; cd: number; wind: number; dur: number; move: number; icon: string; aimed?: boolean }
export interface ClassDef {
  id: ClassId; name: string; role: string; lore: string; weapon: WeaponKind; color: string;
  hp: number; stam: number; speed: number; armor: number; back: number; head: number;
  light: Swing[]; heavy: Swing; charge: number; ranged?: 'bow' | 'staff';
  alt: { name: string; text: string; stam: number; wind: number; dur: number; guard?: number };
  q: Ability; e: Ability; r: Ability; hard: number;
  /** how far the heavy blow carries its owner, from a tap to a full charge, in metres */
  leap?: [number, number];
  /** blows do not break the attacks and abilities of this class; only a real stun does */
  firm?: boolean;
  /** the second choice for Q, E and R, opened by hero level */
  alts: [Ability, Ability, Ability];
}
export type Kit = [number, number, number];
export const KIT_LEVEL: Kit = [3, 6, 10];
/** the whirl spins until it is stopped: longest spin, wind-down, share of the cooldown given back for an early stop */
export const WHIRL = { max: 4.5, out: 0.42, refund: 0.5, min: 0.3 } as const;
export const BARRAGE = { gap: 0.16 } as const;
/** chance of a critical blow: on the ground, for a melee blow and for a shot made in the air; what it multiplies */
export const CRIT = { base: 0.05, air: 0.35, shot: 0.2, mult: 1.5 } as const;
export const abilitiesOf = (cls: ClassId, kit?: ArrayLike<number>): [Ability, Ability, Ability] => { const c = CLASSES[cls], own = [c.q, c.e, c.r]; return [0, 1, 2].map((i) => (kit?.[i] ? c.alts[i] : own[i])) as [Ability, Ability, Ability]; };
export const CLASSES: Record<ClassId, ClassDef> = {
  warden: {
    id: 'warden', name: 'Страж', role: 'Меч и щит', color: '#d8a24a', hard: 1, weapon: 'sword',
    lore: 'Бывший стражник колокольни. Держит строй, пока звон не стихнет.',
    hp: 130, stam: 100, speed: 4.75, armor: 18, back: 1.4, head: 1.3, charge: 0.42, leap: [1.2, 4.2], firm: true,
    light: [s(0.2, 0.15, 0.24, 22, 8, 0.95, 2.45, 1, 2, 1.4, 0.25, 0.72), s(0.19, 0.15, 0.24, 22, 8, 0.95, 2.45, -1, 2, 1.4, 0.25, 0.72), s(0.27, 0.13, 0.36, 32, 10, 0.4, 2.85, 0, 4, 2.6, 0.4, 0.6)],
    heavy: s(0.22, 0.17, 0.42, 50, 22, 0.7, 2.75, 0, 7, 0, 0.7, 0.5),
    alt: { name: 'Блок щитом', text: 'Держи, чтобы закрыться спереди. В первые мгновения — парирование: враг теряет равновесие.', stam: 0, wind: 0, dur: 0, guard: 1 },
    q: { name: 'Удар щитом', text: 'Рывок вперёд. Первый враг оглушён и отброшен.', cd: 8, wind: 0.1, dur: 0.5, move: 0, icon: 'bash' },
    e: { name: 'Набат', text: 'Звон вокруг замедляет врагов и даёт щит на 35 урона.', cd: 16, wind: 0.32, dur: 0.6, move: 0.4, icon: 'toll' },
    r: { name: 'Кара', text: 'Прыжок и удар о землю: 60 урона и оглушение по кругу.', cd: 40, wind: 0.62, dur: 1.05, move: 0.9, icon: 'smite' },
    alts: [
      { name: 'Летящий щит', text: 'Щит бьёт на 24 и отскакивает ещё к двум врагам.', cd: 9, wind: 0.16, dur: 0.46, move: 0.7, icon: 'throw', aimed: true },
      { name: 'Цепи вины', text: 'Подтягивает всех в 7 метрах. Каждый пойманный враг даёт щит на 12.', cd: 15, wind: 0.3, dur: 0.62, move: 0.4, icon: 'chains' },
      { name: 'Освящённая земля', text: '7 секунд круг жжёт врагов и лечит тебя с отрядом.', cd: 40, wind: 0.4, dur: 0.7, move: 0.4, icon: 'hallow' },
    ],
  },
  reaver: {
    id: 'reaver', name: 'Потрошитель', role: 'Двуручный топор', color: '#c4452e', hard: 2, weapon: 'axe',
    lore: 'Сменил молитвы на рёв. Чем ближе смерть, тем он веселее.',
    hp: 128, stam: 105, speed: 4.95, armor: 13, back: 1.4, head: 1.35, charge: 0.55, leap: [1.4, 5], firm: true,
    light: [s(0.32, 0.18, 0.32, 36, 12, 1.15, 2.75, 1, 4, 1.8, 0.4, 0.62), s(0.3, 0.18, 0.34, 36, 12, 1.15, 2.75, -1, 4, 1.8, 0.4, 0.62), s(0.4, 0.14, 0.46, 52, 14, 0.45, 2.9, 0, 6, 2.6, 0.7, 0.5)],
    heavy: s(0.26, 0.24, 0.5, 76, 28, 1.6, 3.0, 1, 9, 0, 0.9, 0.5),
    alt: { name: 'Заслон топором', text: 'Блок пропускает половину урона, но парирует так же, как щит.', stam: 0, wind: 0, dur: 0, guard: 0.5 },
    q: { name: 'Крюк', text: 'Цепь на 14 метров притягивает врага и ставит прямо перед тобой. Хозяев подземелья не сдвинуть.', cd: 10, wind: 0.24, dur: 0.6, move: 0.5, icon: 'hook', aimed: true },
    e: { name: 'Кровавая ярость', text: '6 секунд: быстрее бег и удары, пятая часть урона лечит.', cd: 20, wind: 0.3, dur: 0.5, move: 0.7, icon: 'rage' },
    r: { name: 'Смерч', text: 'Кружишься сам, до 4,5 секунды, всё быстрее. Нажми ещё раз, чтобы остановиться: последний взмах отбросит врагов, а часть отката вернётся.', cd: 38, wind: 0.2, dur: 0.2 + WHIRL.max + WHIRL.out, move: 1, icon: 'whirl' },
    alts: [
      { name: 'Прыжок мясника', text: 'Прыжок вперёд, приземление бьёт на 34 по кругу.', cd: 11, wind: 0.16, dur: 1.15, move: 0, icon: 'pounce' },
      { name: 'Рёв', text: 'Враги рядом теряют равновесие. Каждый даёт щит на 14.', cd: 18, wind: 0.25, dur: 0.55, move: 0.6, icon: 'roar' },
      { name: 'Казнь', text: 'Долгий замах и удар на 95. Раненых ниже трети бьёт в полтора раза сильнее, а убийство вдвое сокращает откат.', cd: 34, wind: 0.68, dur: 1.2, move: 0.4, icon: 'behead' },
    ],
  },
  shade: {
    id: 'shade', name: 'Тень', role: 'Парные кинжалы', color: '#7f8fb8', hard: 3, weapon: 'dagger',
    lore: 'Никто не помнит её лица. Те, кто видел, уже не расскажут.',
    hp: 116, stam: 115, speed: 5.4, armor: 12, back: 2.2, head: 1.4, charge: 0.36,
    light: [s(0.11, 0.1, 0.13, 15, 6, 0.8, 2.05, 1, 0.5, 1.2, 0.12, 0.9), s(0.1, 0.1, 0.13, 15, 6, 0.8, 2.05, -1, 0.5, 1.2, 0.12, 0.9), s(0.1, 0.1, 0.13, 15, 6, 0.8, 2.05, 1, 0.5, 1.2, 0.12, 0.9), s(0.15, 0.11, 0.26, 24, 8, 0.4, 2.35, 0, 2, 2.4, 0.25, 0.8)],
    heavy: s(0.12, 0.16, 0.32, 40, 20, 0.45, 2.5, 0, 3, 6.5, 0.4, 0.7),
    alt: { name: 'Бросок ножа', text: 'Быстрый нож на дальней дистанции.', stam: 20, wind: 0.12, dur: 0.34 },
    q: { name: 'Шаг сквозь тень', text: 'Мгновенный скачок на 8 метров туда, куда смотришь.', cd: 9, wind: 0.05, dur: 0.22, move: 1, icon: 'blink' },
    e: { name: 'Саван', text: 'Невидимость на 5 секунд. Первый удар из неё сильнее на 60%.', cd: 18, wind: 0.16, dur: 0.3, move: 1, icon: 'veil' },
    r: { name: 'Веер ножей', text: 'Два залпа ножей, раны кровоточат.', cd: 32, wind: 0.22, dur: 0.72, move: 0.6, icon: 'fan' },
    alts: [
      { name: 'Дымовая завеса', text: 'Облако на 6 секунд: тебя в нём не видно, враги вязнут.', cd: 14, wind: 0.1, dur: 0.34, move: 1, icon: 'smoke' },
      { name: 'Отравленные клинки', text: '8 секунд каждый твой удар отравляет, а бег быстрее.', cd: 18, wind: 0.16, dur: 0.3, move: 1, icon: 'venom' },
      { name: 'Смертный приговор', text: 'Метит цель под прицелом. Через 4 секунды она получит 35 урона и ещё половину того, что ты успеешь нанести.', cd: 32, wind: 0.2, dur: 0.45, move: 0.8, icon: 'doom', aimed: true },
    ],
  },
  hexer: {
    id: 'hexer', name: 'Пиромантка', role: 'Посох и пламя', color: '#ff8a3c', hard: 2, weapon: 'staff', ranged: 'staff',
    lore: 'Украла угли из погребального костра и научила их слушаться.',
    hp: 118, stam: 100, speed: 4.95, armor: 8, back: 1.25, head: 1.35, charge: 1.0,
    light: [s(0.2, 0.05, 0.24, 20, 7, 0, 0, 1, 2, 0, 0.15, 0.75), s(0.18, 0.05, 0.24, 20, 7, 0, 0, -1, 2, 0, 0.15, 0.75)],
    heavy: s(0.1, 0.05, 0.4, 58, 26, 0, 0, 0, 7, 0, 0.6, 0.5),
    alt: { name: 'Вспышка', text: 'Волна жара в упор отшвыривает врагов. Держи их у края ямы.', stam: 28, wind: 0.12, dur: 0.46 },
    q: { name: 'Ледяные оковы', text: 'Снаряд взрывается холодом и приковывает к месту.', cd: 10, wind: 0.24, dur: 0.5, move: 0.6, icon: 'frost', aimed: true },
    e: { name: 'Стена огня', text: 'Полоса пламени поперёк взгляда на 5 секунд.', cd: 15, wind: 0.3, dur: 0.6, move: 0.4, icon: 'wall', aimed: true },
    r: { name: 'Падающая звезда', text: 'Огненный камень с небес: 90 урона по площади.', cd: 42, wind: 0.45, dur: 0.85, move: 0.3, icon: 'meteor', aimed: true },
    alts: [
      { name: 'Цепная молния', text: 'Бьёт на 26 и перескакивает ещё на трёх врагов.', cd: 9, wind: 0.2, dur: 0.46, move: 0.6, icon: 'bolt', aimed: true },
      { name: 'Ледяной шаг', text: 'Скачок на 7 метров по ходу движения. На прежнем месте враги замерзают.', cd: 13, wind: 0.04, dur: 0.22, move: 1, icon: 'icestep' },
      { name: 'Огненный вихрь', text: '5 секунд пламя кружит вокруг тебя и жжёт всех, кто рядом.', cd: 40, wind: 0.35, dur: 0.7, move: 0.5, icon: 'inferno' },
    ],
  },
  hunter: {
    id: 'hunter', name: 'Следопыт', role: 'Лук и капканы', color: '#8fae5a', hard: 2, weapon: 'bow', ranged: 'bow',
    lore: 'Спускается не за золотом. Он идёт по чьему-то следу.',
    hp: 98, stam: 105, speed: 5.15, armor: 6, back: 1.3, head: 1.75, charge: 0.72,
    light: [s(0.14, 0.04, 0.24, 45, 9, 0, 0, 0, 2, 0, 0.2, 0.6)],
    heavy: s(0.02, 0.04, 0.24, 48, 9, 0, 0, 0, 3, 0, 0.3, 0.6),
    alt: { name: 'Пинок', text: 'Отбрасывает врага. Ямы, шипы и лава сделают остальное.', stam: 24, wind: 0.14, dur: 0.42 },
    q: { name: 'Отскок', text: 'Прыжок назад с замедлённым падением.', cd: 8, wind: 0.02, dur: 0.45, move: 0, icon: 'leap' },
    e: { name: 'Капкан', text: 'Незаметная ловушка: 26 урона и две секунды на месте.', cd: 12, wind: 0.3, dur: 0.55, move: 0.5, icon: 'trap' },
    r: { name: 'Дождь стрел', text: 'Стрелы накрывают круг на 3,5 секунды и замедляют.', cd: 36, wind: 0.4, dur: 0.75, move: 0.4, icon: 'rain', aimed: true },
    alts: [
      { name: 'Кошка', text: 'Крюк на 18 метров тянет тебя к стене, полу или балкону, куда целишься.', cd: 9, wind: 0.12, dur: 1.15, move: 0, icon: 'grapple', aimed: true },
      { name: 'Разрывная стрела', text: 'Стрела взрывается: 42 урона по площади.', cd: 12, wind: 0.22, dur: 0.5, move: 0.6, icon: 'blast', aimed: true },
      { name: 'Шквал', text: 'До 2,4 секунды сама выпускает стрелу за стрелой. Нажми ещё раз, чтобы прекратить.', cd: 34, wind: 0.3, dur: 2.8, move: 0.8, icon: 'barrage', aimed: true },
    ],
  },
};

export const MOVE = { gravity: 21, jump: 6.7, accel: 46, air: 13, dashSpeed: 13.5, dashTime: 0.25, dashInv: 0.23, dashStam: 26, dashSwing: 1.5, dashCd: 0.34, sneak: 0.46, r: 0.36, h: 1.75, eye: 1.62 } as const;
export const PARRY = 0.19;

// ------------------------------------------------------------------ items
export const RARITY = [
  { name: 'Обычная', color: '#b9b2a4', rgb: [0.62, 0.6, 0.55], mult: 1 },
  { name: 'Необычная', color: '#6fae5c', rgb: [0.25, 0.8, 0.25], mult: 2.2 },
  { name: 'Редкая', color: '#5b8fd8', rgb: [0.2, 0.5, 1.0], mult: 5 },
  { name: 'Эпическая', color: '#b06be0', rgb: [0.7, 0.25, 1.0], mult: 11 },
  { name: 'Легендарная', color: '#f0a336', rgb: [1.0, 0.55, 0.1], mult: 26 },
] as const;
export type Slot = 'weapon' | 'helm' | 'chest' | 'boots' | 'ring' | 'amulet';
export const SLOTS: Slot[] = ['weapon', 'helm', 'chest', 'boots', 'ring', 'amulet'];
export const SLOT_NAME: Record<Slot, string> = { weapon: 'Оружие', helm: 'Шлем', chest: 'Доспех', boots: 'Сапоги', ring: 'Кольцо', amulet: 'Амулет' };
export type ItemType = Slot | 'use' | 'gem';
export interface BaseItem { id: string; name: string; type: ItemType; value: number; model: string; weapon?: WeaponKind; mods?: Mods; text?: string; stack?: number }
const B: BaseItem[] = [
  { id: 'sword', name: 'Меч', type: 'weapon', weapon: 'sword', value: 40, model: 'it_sword' },
  { id: 'sword_f', name: 'Рапира стражи', type: 'weapon', weapon: 'sword', value: 46, model: 'it_sword', mods: { haste: 0.07, dmg: -0.03 }, text: 'Лёгкая рука, быстрый укол.' },
  { id: 'sword_h', name: 'Палаш', type: 'weapon', weapon: 'sword', value: 46, model: 'it_sword', mods: { heavy: 0.12, haste: -0.03 }, text: 'Любит полный замах.' },
  { id: 'axe', name: 'Секира', type: 'weapon', weapon: 'axe', value: 40, model: 'it_axe' },
  { id: 'axe_f', name: 'Топор дровосека', type: 'weapon', weapon: 'axe', value: 46, model: 'it_axe', mods: { haste: 0.07, dmg: -0.03 }, text: 'Короче и легче секиры.' },
  { id: 'axe_h', name: 'Бердыш', type: 'weapon', weapon: 'axe', value: 46, model: 'it_axe', mods: { heavy: 0.12, haste: -0.03 }, text: 'Рубит вместе со щитом.' },
  { id: 'dagger', name: 'Кинжалы', type: 'weapon', weapon: 'dagger', value: 40, model: 'it_dagger' },
  { id: 'dagger_f', name: 'Стилеты', type: 'weapon', weapon: 'dagger', value: 46, model: 'it_dagger', mods: { back: 0.12, dmg: -0.02 }, text: 'Входят между пластин.' },
  { id: 'dagger_h', name: 'Тесаки', type: 'weapon', weapon: 'dagger', value: 46, model: 'it_dagger', mods: { dmg: 0.07, speed: -0.01 }, text: 'Грубо, зато надолго.' },
  { id: 'staff', name: 'Посох', type: 'weapon', weapon: 'staff', value: 40, model: 'it_staff' },
  { id: 'staff_f', name: 'Жезл', type: 'weapon', weapon: 'staff', value: 46, model: 'it_staff', mods: { haste: 0.07, power: -0.03 }, text: 'Искры срываются сами.' },
  { id: 'staff_h', name: 'Ветвь висельника', type: 'weapon', weapon: 'staff', value: 46, model: 'it_staff', mods: { power: 0.1, haste: -0.02 }, text: 'Помнит последние слова.' },
  { id: 'bow', name: 'Лук', type: 'weapon', weapon: 'bow', value: 40, model: 'it_bow' },
  { id: 'bow_f', name: 'Короткий лук', type: 'weapon', weapon: 'bow', value: 46, model: 'it_bow', mods: { haste: 0.09, head: -0.05 }, text: 'Тетива поёт чаще.' },
  { id: 'bow_h', name: 'Осадный лук', type: 'weapon', weapon: 'bow', value: 46, model: 'it_bow', mods: { dmg: 0.08, haste: -0.05 }, text: 'Натянуть его — уже подвиг.' },
  { id: 'helm_l', name: 'Капюшон', type: 'helm', value: 24, model: 'it_helm_0', mods: { armor: 4, speed: 0.01 } },
  { id: 'helm_h', name: 'Шлем', type: 'helm', value: 30, model: 'it_helm_1', mods: { armor: 8 } },
  { id: 'helm_m', name: 'Рогатый шлем', type: 'helm', value: 32, model: 'it_helm_2', mods: { armor: 5, heavy: 0.05 } },
  { id: 'chest_l', name: 'Дублет', type: 'chest', value: 34, model: 'it_chest_0', mods: { armor: 9, stam: 5 } },
  { id: 'chest_h', name: 'Кираса', type: 'chest', value: 44, model: 'it_chest_1', mods: { armor: 17, speed: -0.03 } },
  { id: 'chest_m', name: 'Кольчуга', type: 'chest', value: 40, model: 'it_chest_2', mods: { armor: 13, poise: 0.05 } },
  { id: 'boots_l', name: 'Сапоги', type: 'boots', value: 22, model: 'it_boots_0', mods: { armor: 2, speed: 0.03 } },
  { id: 'boots_h', name: 'Сабатоны', type: 'boots', value: 28, model: 'it_boots_1', mods: { armor: 7 } },
  { id: 'boots_m', name: 'Башмаки паломника', type: 'boots', value: 26, model: 'it_boots_2', mods: { armor: 3, regen: 0.06, stam: 4 } },
  { id: 'ring', name: 'Кольцо', type: 'ring', value: 46, model: 'it_ring', mods: {} },
  { id: 'amulet', name: 'Амулет', type: 'amulet', value: 52, model: 'it_amulet', mods: {} },
  { id: 'p_hp', name: 'Склянка крови', type: 'use', value: 18, model: 'it_potion_hp', stack: 3, text: 'Возвращает 45 здоровья за три секунды.' },
  { id: 'p_sta', name: 'Горькая настойка', type: 'use', value: 16, model: 'it_potion_sta', stack: 3, text: 'Полные силы и быстрое восстановление на 8 секунд.' },
  { id: 'p_ward', name: 'Святая вода', type: 'use', value: 26, model: 'it_potion_ward', stack: 3, text: 'Щит на 40 урона и защита от Мглы на 10 секунд.' },
  { id: 'bomb', name: 'Гремучая бомба', type: 'use', value: 24, model: 'it_bomb', stack: 3, text: 'Бросок: 55 урона по площади, рушит бочки и ящики.' },
  { id: 'oil', name: 'Горючее масло', type: 'use', value: 26, model: 'it_oil', stack: 3, text: 'Бросок: лужа огня горит 6 секунд и не пускает никого.' },
  { id: 'p_rage', name: 'Настой ярости', type: 'use', value: 32, model: 'it_potion_rage', stack: 3, text: 'Ярость на 6 секунд: быстрее бег и удары, раны врагов лечат.' },
  { id: 'eye', name: 'Око мертвеца', type: 'use', value: 38, model: 'it_eye', stack: 3, text: 'На 10 секунд показывает на карте всех искателей поблизости.' },
  { id: 'scroll', name: 'Свиток исхода', type: 'use', value: 140, model: 'it_scroll', stack: 1, text: 'Личный портал. Работает, когда поднялась Мгла: стой смирно 7 секунд. Слышат все.' },
  { id: 'coins', name: 'Монеты', type: 'gem', value: 1, model: 'it_coins' },
  { id: 'candlestick', name: 'Подсвечник', type: 'gem', value: 28, model: 'it_candlestick' },
  { id: 'goblet', name: 'Кубок', type: 'gem', value: 46, model: 'it_goblet' },
  { id: 'tome', name: 'Запретный том', type: 'gem', value: 64, model: 'it_tome' },
  { id: 'hourglass', name: 'Песочные часы', type: 'gem', value: 75, model: 'it_hourglass' },
  { id: 'gem_green', name: 'Изумруд', type: 'gem', value: 85, model: 'it_gem_green' },
  { id: 'mask', name: 'Посмертная маска', type: 'gem', value: 95, model: 'it_mask' },
  { id: 'gem_blue', name: 'Сапфир', type: 'gem', value: 110, model: 'it_gem_blue' },
  { id: 'gem_red', name: 'Рубин', type: 'gem', value: 150, model: 'it_gem_red' },
  { id: 'goldskull', name: 'Реликварий-череп', type: 'gem', value: 190, model: 'it_goldskull' },
  { id: 'relic', name: 'Мощи святого', type: 'gem', value: 260, model: 'it_relic' },
  { id: 'crown', name: 'Корона без короля', type: 'gem', value: 420, model: 'it_crown' },
  { id: 'clapper', name: 'Язык колокола', type: 'gem', value: 400, model: 'it_clapper', text: 'Им Звонарь отмерял чужие жизни.' },
  { id: 'coal', name: 'Уголь святой', type: 'gem', value: 400, model: 'it_coal', text: 'Горит в ладони Аббатисы и не гаснет.' },
  { id: 'shard', name: 'Осколок колокола', type: 'gem', value: 30, model: 'it_shard', stack: 9, text: 'Кузнец плавит осколки, чтобы улучшать вещи.' },
];
export const ITEMS: Record<string, BaseItem> = Object.fromEntries(B.map((b) => [b.id, b]));
export interface Item { id: string; b: string; r: number; a: [StatKey, number][]; n?: number; u?: string; s?: string; free?: 1 }
export type Equip = Partial<Record<Slot, Item>>;

/** legendary things carry a rule of their own. base: a kind of weapon or a slot */
export interface Unique { id: string; base: string; name: string; flag: string; text: string }
export const UNIQUES: Unique[] = [
  { id: 'u_tongue', base: 'sword', name: 'Язык Безмолвного', flag: 'wave', text: 'Третий удар серии выпускает волну.' },
  { id: 'u_reaper', base: 'axe', name: 'Последняя жатва', flag: 'execute', text: '+35% урона врагам, у которых меньше четверти здоровья.' },
  { id: 'u_whisper', base: 'dagger', name: 'Шёпот и Крик', flag: 'poison', text: 'Удар в спину отравляет: 24 урона за 4 секунды.' },
  { id: 'u_ember', base: 'staff', name: 'Уголь Первосвященника', flag: 'burn', text: 'Огонь поджигает: 15 урона за 3 секунды.' },
  { id: 'u_breath', base: 'bow', name: 'Предсмертный вздох', flag: 'pierce', text: 'Стрела с полного натяжения пробивает насквозь.' },
  { id: 'u_dawn', base: 'sword', name: 'Последний рассвет', flag: 'dawn', text: 'Тяжёлый удар по врагу лечит на 8.' },
  { id: 'u_widow', base: 'axe', name: 'Вдова', flag: 'widow', text: 'Убийство сразу готовит умение на Q.' },
  { id: 'u_scorpion', base: 'dagger', name: 'Скорпион', flag: 'ricochet', text: 'Бросок ножа выпускает сразу три.' },
  { id: 'u_winter', base: 'staff', name: 'Зимний посох', flag: 'winter', text: 'Каждая третья искра замедляет вдвое на 2 секунды.' },
  { id: 'u_vow', base: 'bow', name: 'Тройная клятва', flag: 'triad', text: 'Полное натяжение выпускает по бокам ещё две стрелы, втрое слабее.' },
  { id: 'u_thorns', base: 'helm', name: 'Венец терний', flag: 'thorns', text: 'Ударивший вблизи сам получает 9 урона.' },
  { id: 'u_owl', base: 'helm', name: 'Глаза совы', flag: 'owl', text: 'Твари поблизости видны на карте даже сквозь стены.' },
  { id: 'u_martyr', base: 'chest', name: 'Кожа мученика', flag: 'martyr', text: 'Ниже 35% здоровья получаешь на четверть меньше урона.' },
  { id: 'u_cooper', base: 'chest', name: 'Панцирь бочара', flag: 'cooper', text: 'Огонь и взрывы ранят вдвое слабее.' },
  { id: 'u_hush', base: 'boots', name: 'Шаги без эха', flag: 'hush', text: 'Твоих шагов не слышит никто, даже на бегу.' },
  { id: 'u_feather', base: 'boots', name: 'Пёрышко', flag: 'feather', text: 'Падение не ранит, а в воздухе можно прыгнуть ещё раз.' },
  { id: 'u_hound', base: 'boots', name: 'Гончая', flag: 'hound', text: 'После убийства 3 секунды бежишь на 30% быстрее.' },
  { id: 'u_ring', base: 'ring', name: 'Перстень Звонаря', flag: 'secondWind', text: 'Раз за спуск при 25% здоровья возвращает 40%.' },
  { id: 'u_usury', base: 'ring', name: 'Кольцо ростовщика', flag: 'usury', text: 'Подобранное золото лечит: до 14 за кучку.' },
  { id: 'u_seal', base: 'ring', name: 'Печатка палача', flag: 'seal', text: '+25% урона боссам, чемпионам и отмеченным тварям.' },
  { id: 'u_snake', base: 'ring', name: 'Змеиное кольцо', flag: 'dashCut', text: 'Рывок сквозь врага ранит его на 16.' },
  { id: 'u_tear', base: 'amulet', name: 'Слеза Аббатисы', flag: 'tear', text: 'Каждое пятое умение не уходит на откат.' },
  { id: 'u_candle', base: 'amulet', name: 'Последняя свеча', flag: 'candle', text: 'Порталы и свиток исхода уносят тебя на треть быстрее.' },
  { id: 'u_ferry', base: 'amulet', name: 'Монета перевозчика', flag: 'ferry', text: 'Если погибнешь, самая дорогая из надетых вещей вернётся в схрон.' },
  { id: 'u_heart', base: 'amulet', name: 'Сердце Мглы', flag: 'gloomproof', text: 'Мгла ранит тебя вдвое слабее.' },
];
/** epic and legendary armour may belong to a set: two pieces give numbers, three change a rule */
export interface GearSet { id: string; name: string; of: string; two: Mods; flag: string; text: string }
export const SETS: Record<string, GearSet> = {
  toller: { id: 'toller', name: 'Облачение Звонаря', of: 'Звонаря', two: { hp: 15, power: 0.08 }, flag: 'emberShield', text: 'Каждое умение даёт щит на 14 урона.' },
  digger: { id: 'digger', name: 'Роба Могильщика', of: 'Могильщика', two: { luck: 0.12, greed: 0.15 }, flag: 'quickhands', text: 'Сундуки открываются вдвое быстрее, а мимики себя выдают.' },
  hounds: { id: 'hounds', name: 'Шкуры псов войны', of: 'псов войны', two: { speed: 0.04, poise: 0.1 }, flag: 'windstep', text: 'Рывок стоит почти вдвое меньше сил.' },
  ashes: { id: 'ashes', name: 'Ризы Пепла', of: 'Пепла', two: { cdr: 0.08, stam: 20 }, flag: 'ashstep', text: 'Рывок оставляет за собой огонь.' },
};
export const SET_SLOTS: Slot[] = ['helm', 'chest', 'boots'];
export const setCount = (e: Equip, id: string) => SET_SLOTS.reduce((n, s) => n + (e[s]?.s === id ? 1 : 0), 0);
export const UNIQUE: Record<string, Unique> = Object.fromEntries(UNIQUES.map((u) => [u.id, u]));

export const AFFIXES: Record<StatKey, [number, number, ItemType[]]> = {
  hp: [5, 9, ['helm', 'chest', 'boots', 'ring', 'amulet']], stam: [5, 9, ['chest', 'boots', 'ring', 'amulet']], regen: [0.05, 0.09, ['boots', 'ring', 'amulet', 'helm']],
  dmg: [0.03, 0.06, ['weapon', 'ring', 'amulet']], heavy: [0.05, 0.1, ['weapon', 'ring']], power: [0.05, 0.09, ['weapon', 'amulet', 'helm']], speed: [0.01, 0.025, ['boots', 'ring']],
  haste: [0.03, 0.05, ['weapon', 'ring']], armor: [2, 5, ['helm', 'chest', 'boots']], cdr: [0.03, 0.06, ['amulet', 'helm', 'weapon']], steal: [0.015, 0.03, ['weapon', 'ring', 'amulet']],
  head: [0.05, 0.1, ['weapon', 'helm']], back: [0.05, 0.1, ['weapon', 'boots']], poise: [0.06, 0.12, ['chest', 'helm', 'boots']], luck: [0.05, 0.1, ['ring', 'amulet']], greed: [0.06, 0.12, ['ring', 'amulet']],
};

// ------------------------------------------------------------------ omens
/** one descent in four is plain; the others start with a sign that bends the rules for everybody */
export type OmenId = 'blood' | 'gold' | 'early' | 'dark' | 'hunt' | 'gates' | 'glass' | 'restless';
export interface Omen { id: OmenId; name: string; text: string; rgb: [number, number, number] }
export const OMENS: Record<OmenId, Omen> = {
  blood: { id: 'blood', name: 'Кровавая луна', text: 'Отмеченных тварей вдвое больше, и добыча с них лучше', rgb: [1, 0.16, 0.12] },
  gold: { id: 'gold', name: 'Золотая лихорадка', text: 'Золота вдвое больше. Мимики тоже это знают', rgb: [1, 0.76, 0.25] },
  early: { id: 'early', name: 'Ранняя Мгла', text: 'Мгла и порталы придут на полминуты раньше', rgb: [0.62, 0.42, 1] },
  dark: { id: 'dark', name: 'Погасшие огни', text: 'Факелы едва тлеют, зато находки ценнее', rgb: [0.45, 0.6, 0.85] },
  hunt: { id: 'hunt', name: 'Два палача', text: 'Палач придёт рано, и не один', rgb: [0.9, 0.35, 0.18] },
  gates: { id: 'gates', name: 'Щедрые врата', text: 'Каждый портал унесёт троих', rgb: [0.35, 0.9, 0.75] },
  glass: { id: 'glass', name: 'Стеклянная плоть', text: 'Любой урон сильнее на треть: и твой, и по тебе', rgb: [0.8, 0.95, 1] },
  restless: { id: 'restless', name: 'Неупокоенные', text: 'Погибшие искатели встают призраками', rgb: [0.5, 1, 0.55] },
};
export const OMEN_IDS = Object.keys(OMENS) as OmenId[];
/** how much earlier the clock of the gloom runs */
export const leadOf = (o: OmenId | null | undefined) => (o === 'early' ? 30 : 0);

// ------------------------------------------------------------------ monsters
/** tier: 0 rabble, 1 trained, 2 dangerous, 3 champion, 4 boss */
export interface MonsterDef { kind: MonsterKind; tier: number; name: string; hp: number; speed: number; r: number; h: number; dmg: number; reach: number; armor: number; xp: number; sight: number; poise: number; undead: boolean; scale: number; loot: number; gold: [number, number] }
export const MONSTERS: Record<MonsterKind, MonsterDef> = {
  skeleton: { kind: 'skeleton', tier: 0, name: 'Скелет', hp: 50, speed: 3.6, r: 0.36, h: 1.8, dmg: 13, reach: 2.2, armor: 0, xp: 12, sight: 15, poise: 14, undead: true, scale: 1, loot: 0.34, gold: [2, 8] },
  archer: { kind: 'archer', tier: 0, name: 'Костяной лучник', hp: 38, speed: 3.4, r: 0.36, h: 1.8, dmg: 13, reach: 19, armor: 0, xp: 14, sight: 21, poise: 8, undead: true, scale: 1, loot: 0.34, gold: [2, 9] },
  ghoul: { kind: 'ghoul', tier: 0, name: 'Гуль', hp: 38, speed: 5.3, r: 0.38, h: 1.5, dmg: 9, reach: 1.85, armor: 0, xp: 12, sight: 17, poise: 10, undead: true, scale: 1, loot: 0.28, gold: [0, 5] },
  cultist: { kind: 'cultist', tier: 1, name: 'Культист', hp: 58, speed: 3.3, r: 0.38, h: 1.85, dmg: 16, reach: 15, armor: 0, xp: 20, sight: 18, poise: 12, undead: false, scale: 1, loot: 0.55, gold: [6, 16] },
  knight: { kind: 'knight', tier: 3, name: 'Рыцарь Ужаса', hp: 260, speed: 3.5, r: 0.5, h: 2.25, dmg: 29, reach: 3.0, armor: 30, xp: 80, sight: 17, poise: 60, undead: true, scale: 1, loot: 1, gold: [20, 45] },
  mimic: { kind: 'mimic', tier: 3, name: 'Мимик', hp: 150, speed: 4.7, r: 0.6, h: 1.2, dmg: 24, reach: 2.3, armor: 10, xp: 55, sight: 14, poise: 40, undead: false, scale: 1, loot: 1, gold: [25, 60] },
  wraith: { kind: 'wraith', tier: 1, name: 'Призрак', hp: 62, speed: 4.4, r: 0.38, h: 1.95, dmg: 15, reach: 2.1, armor: 0, xp: 26, sight: 18, poise: 12, undead: true, scale: 1, loot: 0.55, gold: [4, 14] },
  ringer: { kind: 'ringer', tier: 4, name: 'Звонарь', hp: 1250, speed: 3.3, r: 0.95, h: 3.7, dmg: 42, reach: 4.6, armor: 25, xp: 400, sight: 24, poise: 9999, undead: true, scale: 1, loot: 1, gold: [120, 220] },
  shield: { kind: 'shield', tier: 1, name: 'Щитоносец', hp: 74, speed: 3.2, r: 0.42, h: 1.85, dmg: 15, reach: 2.4, armor: 8, xp: 24, sight: 15, poise: 26, undead: true, scale: 1, loot: 0.5, gold: [4, 14] },
  bloat: { kind: 'bloat', tier: 1, name: 'Раздутый', hp: 88, speed: 2.7, r: 0.52, h: 1.85, dmg: 16, reach: 2.2, armor: 0, xp: 24, sight: 14, poise: 30, undead: true, scale: 1, loot: 0.45, gold: [3, 12] },
  banshee: { kind: 'banshee', tier: 2, name: 'Плакальщица', hp: 82, speed: 4.5, r: 0.38, h: 1.95, dmg: 16, reach: 2.1, armor: 0, xp: 42, sight: 20, poise: 11, undead: true, scale: 1, loot: 0.75, gold: [8, 22] },
  shepherd: { kind: 'shepherd', tier: 2, name: 'Пастырь мёртвых', hp: 115, speed: 3.1, r: 0.4, h: 1.95, dmg: 18, reach: 20, armor: 5, xp: 50, sight: 20, poise: 20, undead: false, scale: 1, loot: 0.85, gold: [10, 26] },
  gargoyle: { kind: 'gargoyle', tier: 2, name: 'Горгулья', hp: 140, speed: 4.0, r: 0.5, h: 1.7, dmg: 20, reach: 2.3, armor: 24, xp: 50, sight: 9, poise: 44, undead: false, scale: 1, loot: 0.8, gold: [10, 24] },
  butcher: { kind: 'butcher', tier: 3, name: 'Палач', hp: 560, speed: 4.2, r: 0.6, h: 2.5, dmg: 27, reach: 3.0, armor: 16, xp: 160, sight: 24, poise: 130, undead: false, scale: 1, loot: 1, gold: [50, 110] },
  abbess: { kind: 'abbess', tier: 4, name: 'Аббатиса Пепла', hp: 1080, speed: 3.4, r: 0.6, h: 3.1, dmg: 31, reach: 26, armor: 15, xp: 420, sight: 26, poise: 9999, undead: true, scale: 1, loot: 1, gold: [130, 230] },
  king: { kind: 'king', tier: 4, name: 'Король без имени', hp: 1380, speed: 3.6, r: 0.8, h: 3.2, dmg: 36, reach: 4.4, armor: 32, xp: 440, sight: 24, poise: 9999, undead: true, scale: 1, loot: 1, gold: [140, 240] },
  censer: { kind: 'censer', tier: 0, name: 'Кадило', hp: 85, speed: 0, r: 0.42, h: 1.5, dmg: 0, reach: 0, armor: 0, xp: 8, sight: 0, poise: 9999, undead: false, scale: 1, loot: 0, gold: [0, 0] },
};
/** what a champion or an elite of the rabble is marked with */
export const TRAITS = [
  { id: '', name: '', text: '', rgb: [1, 1, 1] },
  { id: 'fire', name: 'Пылающий', text: 'Оставляет огонь и взрывается после смерти', rgb: [1, 0.4, 0.08] },
  { id: 'ice', name: 'Стылый', text: 'Удары замедляют, смерть сковывает льдом', rgb: [0.35, 0.75, 1] },
  { id: 'blood', name: 'Кровожадный', text: 'Лечится каждым ударом, раненый — быстрее', rgb: [1, 0.08, 0.12] },
  { id: 'grave', name: 'Неупокоенный', text: 'После смерти из него встают двое', rgb: [0.45, 1, 0.45] },
  { id: 'ward', name: 'Заклятый', text: 'Щит возвращается, тяжёлый удар его ломает', rgb: [0.75, 0.45, 1] },
  { id: 'storm', name: 'Громовой', text: 'Бьёт волной по полу: перепрыгни её', rgb: [1, 0.9, 0.35] },
] as const;
/** how far the arms of the abbess's fire have turned `t` seconds after they were lit */
export const beamTurn = (t: number) => (t < 0.7 ? 0 : (t - 0.7) * 0.62);
export const MONSTER_KINDS = Object.keys(MONSTERS) as MonsterKind[];

/** monster actions as the wire and the animator know them */
export const M = { IDLE: 0, WALK: 1, ALERT: 2, ATK1: 3, ATK2: 4, ATK3: 5, STAGGER: 6, DEAD: 7, SPAWN: 8, ATK4: 9, ATK5: 10, RITE: 11 } as const;
/** wind-up and total length per attack; the animator and the AI read the same table */
export interface MAttack { wind: number; act: number; dur: number; reach: number; arc: number; dmg: number; push: number; lunge: number; heavy?: boolean }
export const MATK: Record<MonsterKind, MAttack[]> = {
  skeleton: [{ wind: 0.52, act: 0.14, dur: 1.05, reach: 2.3, arc: 0.9, dmg: 1, push: 3, lunge: 2.4 }, { wind: 0.78, act: 0.14, dur: 1.35, reach: 2.5, arc: 0.5, dmg: 1.6, push: 5, lunge: 3.4, heavy: true }],
  archer: [{ wind: 0.95, act: 0.05, dur: 1.5, reach: 24, arc: 0, dmg: 1, push: 3, lunge: 0 }, { wind: 0.4, act: 0.12, dur: 0.9, reach: 1.9, arc: 0.7, dmg: 0.6, push: 6, lunge: 0 }],
  ghoul: [{ wind: 0.34, act: 0.12, dur: 0.78, reach: 1.95, arc: 0.8, dmg: 1, push: 2, lunge: 2.4 }, { wind: 0.44, act: 0.42, dur: 1.3, reach: 1.5, arc: 1.2, dmg: 1.7, push: 5, lunge: 9.5, heavy: true }],
  cultist: [{ wind: 0.75, act: 0.05, dur: 1.4, reach: 18, arc: 0, dmg: 0.85, push: 2, lunge: 0 }, { wind: 0.6, act: 0.05, dur: 1.5, reach: 18, arc: 0, dmg: 1.4, push: 4, lunge: 0, heavy: true }],
  knight: [{ wind: 0.72, act: 0.18, dur: 1.35, reach: 3.2, arc: 1.25, dmg: 1, push: 7, lunge: 2.6 }, { wind: 1.0, act: 0.14, dur: 1.9, reach: 3.5, arc: 0.5, dmg: 1.55, push: 9, lunge: 3.6, heavy: true }, { wind: 0.5, act: 0.16, dur: 1.1, reach: 3.1, arc: 1.2, dmg: 0.85, push: 6, lunge: 3 }],
  mimic: [{ wind: 0.42, act: 0.16, dur: 1.0, reach: 2.3, arc: 0.8, dmg: 1, push: 5, lunge: 4.5 }, { wind: 0.6, act: 0.45, dur: 1.5, reach: 1.9, arc: 1, dmg: 1.4, push: 7, lunge: 8.5, heavy: true }],
  wraith: [{ wind: 0.46, act: 0.14, dur: 0.95, reach: 2.2, arc: 0.9, dmg: 1, push: 2, lunge: 3.5 }],
  ringer: [
    { wind: 0.95, act: 0.15, dur: 1.9, reach: 5.2, arc: 0.55, dmg: 1.35, push: 10, lunge: 2.2, heavy: true },
    { wind: 0.8, act: 0.26, dur: 1.7, reach: 5.0, arc: 1.5, dmg: 1, push: 12, lunge: 1.6 },
    { wind: 1.15, act: 0.1, dur: 2.3, reach: 16, arc: 3.2, dmg: 0.8, push: 7, lunge: 0, heavy: true },
    { wind: 0.7, act: 0.75, dur: 2.4, reach: 4.4, arc: 3.2, dmg: 1.25, push: 11, lunge: 0, heavy: true },
    { wind: 3.0, act: 0.1, dur: 4.1, reach: 26, arc: 3.2, dmg: 1.6, push: 14, lunge: 0, heavy: true },
  ],
  // the bash opens a gap in the guard, the thrust opens a bigger one
  shield: [{ wind: 0.55, act: 0.16, dur: 1.2, reach: 2.05, arc: 0.75, dmg: 0.75, push: 10, lunge: 4.2, heavy: true }, { wind: 0.72, act: 0.14, dur: 1.45, reach: 2.75, arc: 0.36, dmg: 1.2, push: 3, lunge: 2 }],
  bloat: [{ wind: 0.6, act: 0.18, dur: 1.35, reach: 2.15, arc: 1.0, dmg: 1, push: 9, lunge: 2.6 }, { wind: 0.9, act: 0.3, dur: 2.0, reach: 9, arc: 0, dmg: 0.6, push: 1, lunge: 0, heavy: true }],
  banshee: [{ wind: 0.42, act: 0.14, dur: 0.95, reach: 2.2, arc: 0.95, dmg: 1, push: 2, lunge: 4 }, { wind: 1.15, act: 0.3, dur: 2.2, reach: 9.5, arc: 0.55, dmg: 0.9, push: 10, lunge: 0, heavy: true }],
  shepherd: [{ wind: 0.85, act: 0.05, dur: 1.5, reach: 20, arc: 0, dmg: 1.15, push: 5, lunge: 0 }, { wind: 1.6, act: 0.05, dur: 2.4, reach: 14, arc: 0, dmg: 0, push: 0, lunge: 0, heavy: true }, { wind: 0.7, act: 0.05, dur: 1.5, reach: 16, arc: 0, dmg: 1.1, push: 2, lunge: 0, heavy: true }],
  gargoyle: [{ wind: 0.42, act: 0.14, dur: 0.85, reach: 2.3, arc: 0.95, dmg: 0.9, push: 4, lunge: 3.2 }, { wind: 0.72, act: 0.55, dur: 2.0, reach: 3, arc: 3.2, dmg: 1.45, push: 9, lunge: 0, heavy: true }, { wind: 0.3, act: 0.14, dur: 0.95, reach: 2.3, arc: 0.95, dmg: 0.9, push: 5, lunge: 3.2 }],
  butcher: [
    { wind: 0.56, act: 0.18, dur: 1.15, reach: 3.0, arc: 1.2, dmg: 1, push: 6, lunge: 3 }, { wind: 0.95, act: 0.14, dur: 1.9, reach: 3.3, arc: 0.5, dmg: 1.7, push: 9, lunge: 3.4, heavy: true },
    { wind: 0.75, act: 0.05, dur: 1.5, reach: 14, arc: 0, dmg: 0.6, push: 0, lunge: 0, heavy: true }, { wind: 0.95, act: 1.1, dur: 2.7, reach: 1.9, arc: 1.2, dmg: 1.4, push: 14, lunge: 9, heavy: true },
  ],
  abbess: [
    { wind: 0.85, act: 0.05, dur: 1.6, reach: 26, arc: 0, dmg: 0.62, push: 3, lunge: 0 }, { wind: 1.2, act: 0.1, dur: 2.3, reach: 17, arc: 0, dmg: 0.8, push: 5, lunge: 0, heavy: true },
    { wind: 0.75, act: 0.05, dur: 1.7, reach: 26, arc: 0, dmg: 1.05, push: 2, lunge: 0, heavy: true }, { wind: 0.5, act: 0.1, dur: 1.0, reach: 4, arc: 3.2, dmg: 0.8, push: 12, lunge: 0, heavy: true },
  ],
  king: [
    { wind: 0.78, act: 0.2, dur: 1.2, reach: 4.4, arc: 1.25, dmg: 0.85, push: 7, lunge: 4 }, { wind: 0.5, act: 0.2, dur: 1.1, reach: 4.4, arc: 1.25, dmg: 0.85, push: 7, lunge: 4 },
    { wind: 1.2, act: 0.15, dur: 2.2, reach: 4.8, arc: 0.5, dmg: 1.5, push: 12, lunge: 5.5, heavy: true }, { wind: 1.0, act: 0.1, dur: 2.0, reach: 18, arc: 0, dmg: 1.0, push: 6, lunge: 0, heavy: true }, { wind: 1.3, act: 0.1, dur: 3.4, reach: 18, arc: 3.2, dmg: 1.05, push: 5, lunge: 0, heavy: true },
  ],
  censer: [],
};

// ------------------------------------------------------------------ match rules
export const RULES = {
  players: 8, packSize: 16, tick: 30,
  gloomStart: 95, portalsAt: 165, finalAt: 330, endAt: 405,
  portalSouls: 2, channel: 4.5, reviveTime: 4, huntAt: 110,
} as const;
/** how good the bots of a private game are. `skill` moves their reaction, aim and dodging, `level` their level, gear and talents; `ease`: newcomers still meet clumsier ones. `normal` is what the open descent has */
export const GRADES = {
  easy: { name: 'Слабые', hint: 'Медленнее реагируют, чаще промахиваются, уровень ниже.', skill: -0.3, level: -3, ease: true },
  normal: { name: 'Обычные', hint: 'Как в общем спуске. В первых играх дают новичкам поблажку.', skill: 0, level: 0, ease: true },
  hard: { name: 'Сильные', hint: 'Быстрее реагируют, точнее целятся, уровень выше. Без поблажек.', skill: 0.3, level: 3, ease: false },
} as const;
export type Grade = keyof typeof GRADES;
export const GRADE_IDS = Object.keys(GRADES) as Grade[];
/** safe radius of the gloom around the arena at a given match time */
export function gloomRadius(t: number): number {
  const pts: [number, number][] = [[0, 96], [RULES.gloomStart, 82], [RULES.portalsAt, 60], [250, 42], [RULES.finalAt, 24], [370, 12], [RULES.endAt - 6, 4], [RULES.endAt, 0]];
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + ((d - b) * (t - a)) / (c - a); }
  return 0;
}
export const gloomDps = (t: number) => (t < RULES.portalsAt ? 3 : t < RULES.finalAt ? 6 : t < RULES.endAt ? 11 : 30);
