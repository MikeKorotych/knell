import '@fontsource/forum/400.css';
import '@fontsource/forum/cyrillic-400.css';
import '@fontsource/alegreya-sans/cyrillic-400.css';
import '@fontsource/alegreya-sans/cyrillic-500.css';
import '@fontsource/alegreya-sans/cyrillic-700.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya/cyrillic-400-italic.css';
import '@fontsource/alegreya/latin-400-italic.css';
import './style.css';
import { Sound } from './audio';
import { Game } from './game';
import { Hud } from './hud';
import { Input } from './input';
import { Menu } from './menu';
import { Msg, Net } from './net';
import { ART, Boot, Descent } from './screens';
import { loadModels } from './render/assets';
import { Engine } from './render/engine';
import { Settings } from './settings';
import { Stage } from './stage';
import { readCode } from '../shared/code';
import { tierOf } from './things';
import { $, el } from './ui/dom';
import { initIcons } from './ui/itemicons';

const ui = $('#ui'), boot = new Boot(), canvas = $<HTMLCanvasElement>('#view');
/** lets the page draw; a tab in the background gets no frames, so a timer stands in for them */
const settle = () => new Promise<void>((r) => { const t = setTimeout(r, 150); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); });
const progress = (k: number, t?: string) => { if (import.meta.env.DEV && t) console.info(`KNELL: ${Math.round(performance.now())} мс, ${t}`); boot.progress(k, t); };
const fatal = (t: string) => boot.fatal(t);

async function main() {
  const set = new Settings(); progress(0.05, 'Зажигаем факелы');
  // sounds are made ready while the level loads; the first click or key only lets them out
  const snd = new Sound(); for (const k of ['master', 'sfx', 'music'] as const) snd.vol[k] = set.v[k]; snd.prepare(); addEventListener('pointerdown', () => void snd.start(), { capture: true }); addEventListener('keydown', () => void snd.start(), { capture: true }); const hush = setInterval(() => { snd.hum('boot', 'lobby_air', 0.5); snd.update(0.05); }, 50);
  await settle(); let engine: Engine; try { engine = await Engine.create(canvas); } catch (e) { console.error(e); fatal('Браузер не дал WebGL 2. Включи аппаратное ускорение или открой игру в свежем Chrome, Edge или Firefox.'); return; }
  let auto = 'high'; const quality = () => { const q = set.v.quality; engine.setQuality(q === 'auto' ? auto : q); engine.autoScale = true; }; quality();
  progress(0.15, 'Поднимаем мертвецов'); await loadModels('/assets/', (k) => progress(0.15 + k * 0.45)); initIcons(engine.r); progress(0.65, 'Кладём своды'); await settle(); const stage = new Stage(engine, 7);
  progress(0.85, 'Открываем врата'); await settle();
  const input = new Input(canvas), hud = new Hud(ui, set), menu = new Menu(ui, snd, set), net = new Net(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); const lost = el('lost', 'Связь потеряна. Возвращаемся…'); document.body.append(lost); const fall = new Descent();
  let game: Game | null = null, result: Msg | null = null, resultAt = 0, queueNext = false, loading = false, trip = 0; // trip: a newer journey cancels the one still behind the veil

  const cast = () => { const p = menu.p; if (!p || !stage.on) return; const h = p.heroes[p.cls], mates = menu.party?.members.filter((m) => !m.me) ?? []; stage.cast([{ cls: p.cls, tier: tierOf(h.equip.weapon?.r ?? 0), id: 'me' }, ...mates.map((m) => ({ cls: m.cls, tier: 0, id: String(m.id) }))]); stage.want = menu.tab === 'home' ? 0.1 : menu.tab === 'stash' ? 0.66 : 1.15; stage.zoom = menu.tab === 'stash' ? 0.4 : 0; };
  menu.onStage = cast; menu.onPose = (a) => stage.pose(a); menu.send = (o) => net.send(o); hud.onMove = (from, to) => { net.send({ t: 'move', from, to }); snd.play('pick', { v: 0.6 }); };
  const crypt = () => { trip++; loading = false; pend.length = 0; fall.hide(); if (game) { game.dispose(); game = null; } hud.hide(); input.enabled = false; input.unlock(); result = null; menu.close(); stage.enter(); menu.show(true); cast(); snd.mood = 'lobby'; snd.occluded = () => false; snd.hall = 0.42; snd.listener(0, 1.6, 0, 0, 0, -1); document.body.classList.remove('playing'); if (queueNext) { queueNext = false; net.send({ t: 'queue', op: 'join' }); } };
  const start = async (m: Msg) => {
    const mine = ++trip; result = null; menu.own = !!m.own; boot.skip(); fall.show(m, menu.p?.stats.runs ?? 0); snd.quiet(); snd.mood = 'off'; snd.play('descend'); await new Promise((r) => setTimeout(r, 420)); if (mine !== trip) return; game?.dispose(); stage.leave(); menu.close(); menu.show(false); game = new Game(engine, snd, hud, input, net, set, m); for (const [b, t] of pend) if (game) { if (b) game.onSnap(b); else game.onEvents(t!); } pend.length = 0; loading = false; document.body.classList.add('playing'); input.down.clear();
    // the hero obeys only when the dungeon can be seen
    fall.hide(2400, () => { if (mine !== trip || !playing()) return; input.enabled = true; input.look(); input.buttons(true); input.lock(); if (!set.v.seenHelp) { set.put('seenHelp', true); hints(); } });
  };
  const pend: [ArrayBuffer | null, never[] | null][] = [];
  const hints = () => { const l: [number, string][] = [[2500, 'Бей <kbd>ЛКМ</kbd>, держи для тяжёлого удара. <kbd>ПКМ</kbd> — защита или приём класса'], [9500, '<kbd>Shift</kbd> — рывок. Уйдёшь вовремя — удар пройдёт насквозь. Замах он не сбивает'], [16500, 'Держи <kbd>F</kbd> у сундука. <kbd>Tab</kbd> — сумка, <kbd>M</kbd> — карта'], [24000, 'Когда зазвонит колокол, иди к центру. Уйти можно только через портал']]; for (const [t, h] of l) setTimeout(() => { if (!game) return; const e = el('hint', h); ui.append(e); setTimeout(() => e.classList.add('gone'), 5800); setTimeout(() => e.remove(), 6400); }, t); };

  net.onMsg = (m) => {
    switch (m.t) {
      case 'match': loading = true; pend.length = 0; void start(m); return;
      case 'ev': if (loading) pend.push([null, m.e]); else game?.onEvents(m.e); return;
      case 'result': menu.onMsg({ t: 'profile', p: m.p }); result = m; resultAt = performance.now() + (m.r.out === 'dead' ? 2600 : m.r.out === 'escaped' ? 2100 : 0); return;
      case 'over': case 'aborted': if (m.t === 'aborted') { menu.note('Подземелье обрушилось. Снаряжение осталось у тебя.', true); crypt(); } return;
      case 'kicked': net.stopped = true; fatal('Герой вошёл с другого места. Обнови страницу, чтобы вернуться сюда.'); return;
      case 'err': menu.note(m.e, true); return;
      case 'welcome': {
        const again = !!born && born !== m.born, code = menu.party?.code; born = m.born; menu.onMsg(m); // a restarted server knows nothing of the party. A token means another hero has come in, and he may have a party of his own
        if (code && !m.token) net.send({ t: 'party', op: 'back', code });
        if (!booted) { booted = true; progress(1); crypt(); if (set.v.quality === 'auto') { stage.frame(1 / 60); const ms = engine.probe(); auto = ms < 13 ? 'high' : ms < 36 ? 'medium' : 'low'; quality(); console.info(`KNELL: кадр ${ms.toFixed(1)} мс, качество ${auto}`); } clearInterval(hush); boot.ready(() => void snd.start().then(() => snd.play('gate_enter'))); if (snd.awake) boot.enter(); paint(); handless(); invited(); }
        else if (game) setTimeout(() => { if (game && !loading && performance.now() - lastBin > 1500 && !result) { crypt(); menu.note(again ? 'Сервер перезапустился и прервал спуск. Всё, с чем ты спускался, осталось у тебя.' : menu.own ? 'Игра закончилась без тебя.' : 'Тебя не было слишком долго: спуск закончился без тебя.', true); } }, 1800);
        return;
      }
      default: menu.onMsg(m);
    }
  };
  /** a friend's link: into the party at once, and out of the address, so a reload does not join twice */
  const invited = () => { const q = new URLSearchParams(location.search).get('join'); if (q === null) return; history.replaceState(null, '', location.pathname); if (readCode(q)) menu.join(q); else menu.note('В ссылке нет кода отряда. Попроси новую.', true); };
  /** links get opened on phones, and there is nothing to fight with there */
  const handless = () => { if (matchMedia('(any-pointer: fine)').matches) return; const q = readCode(location.href.includes('join=') ? location.href : ''); menu.open(`<h2>Нужны мышь и клавиатура</h2><p>На телефоне и планшете спуститься не выйдет. Открой ${q ? 'эту же ссылку' : 'игру'} на компьютере, в Chrome, Edge, Firefox или Safari.</p>${q ? `<p>Код отряда: <b>${q}</b></p>` : ''}<div class="row end"><button data-do="close">Осмотреться</button></div>`, 'small'); };
  let booted = false, born = '', lastBin = 0; net.onBin = (b) => { lastBin = performance.now(); if (loading) pend.push([b, null]); else game?.onSnap(b); }; net.onState = (up) => { lost.classList.toggle('on', !up && booted && !net.stopped); }; net.connect(); setInterval(() => net.beat(), 2000); setTimeout(() => { if (!booted && !net.up) boot.progress(0.9, 'Сервер не отвечает. Пробуем ещё раз…'); }, 6000);
  /** the other pictures come once the lobby stands */
  const paint = () => { for (const n of ['art-stairs', 'art-bridge', 'art-nave', 'art-dawn', 'art-fall', 'hall-market', 'hall-smithy', 'hall-vault', 'hall-altar', 'hall-library', 'hall-cellar']) new Image().src = `${ART}${n}.webp`; };
  /** the crypt is never quite silent */
  let far = 6; const air = (dt: number) => { snd.hum('boot', 'lobby_air', 0.5); snd.hum('torch', 'fire_loop', 0.1); if ((far -= dt) > 0) return; far = 7 + Math.random() * 11; const [n, v] = ([['drip', 0.5], ['drip', 0.4], ['chains', 0.3], ['moan', 0.22], ['bell_far', 0.3]] as const)[Math.floor(Math.random() * 5)], a = Math.random() * 6.28, d = 6 + Math.random() * 9; snd.play(n, { x: Math.cos(a) * d, y: 2, z: Math.sin(a) * d, v }); };

  // ---- keys and windows
  const playing = () => !!game && game.out === 'alive' && !result;
  addEventListener('pointerdown', () => fall.hurry(), { capture: true });
  input.onKey = (code, down) => { if (!down) return; if (fall.on) { fall.hurry(); return !/^(Key[WASD]|Arrow)/.test(code); } if (!game) { if (code === 'Escape' && menu.opened) menu.close(); return; } if (!playing()) return; if (code === 'Tab') { if (!menu.opened) game.bag(!game.uiOpen); return true; } if (code === 'Escape') { if (game.uiOpen) { game.bag(false); return true; } if (!menu.opened && !input.locked) { pause(); return true; } } if (code === 'KeyM') { hud.toggleMap(); snd.play('ui_tab', { v: 0.5 }); return true; } };
  const pause = () => { input.enabled = false; menu.pause(); }; const resume = () => { menu.close(); input.enabled = true; input.lock(); };
  input.onLock = (v) => { if (!v && playing() && !game!.uiOpen && !menu.opened && document.hasFocus()) pause(); if (v && game?.uiOpen) game.uiOpen = false; };
  menu.onDescend = () => void snd.start(); menu.extra = (d) => { if (d === 'resume') resume(); else if (d === 'pause') menu.pause(); else if (d === 'msettings') menu.settings(true); else if (d === 'mhelp') menu.help(true); else if (d === 'giveup') { menu.close(); net.send({ t: 'leave' }); if (!result) crypt(); } else if (d === 'crypt' || d === 'again') { queueNext = d === 'again'; net.send({ t: 'leave' }); crypt(); } };
  menu.onClosed = () => { if (playing() && !input.enabled) { input.enabled = true; } };
  addEventListener('pointermove', (e) => stage.pointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1)); let drag = -1; canvas.addEventListener('pointerdown', (e) => { if (!game) drag = e.clientX; }); addEventListener('pointermove', (e) => { if (drag >= 0) { stage.turn += (e.clientX - drag) * 0.008; drag = e.clientX; } }); addEventListener('pointerup', () => { drag = -1; });
  input.accel = set.v.accel; set.onChange = (k) => { if (k === 'quality') quality(); if (k === 'accel') input.accel = set.v.accel; if (k === 'master' || k === 'sfx' || k === 'music') snd.volume(k, set.v[k]); }; document.addEventListener('visibilitychange', () => { if (snd.ctx) void (document.hidden ? snd.ctx.suspend() : snd.ctx.resume()); });
  addEventListener('beforeunload', (e) => { if (playing()) e.preventDefault(); });

  // ---- one loop for everything
  let last = performance.now(), slowT = 0, warm = 0; const loop = (t: number) => {
    // pictures may slow down, our own steps keep the server's pace
    requestAnimationFrame(loop); const real = Math.min(0.25, Math.max(0.0005, (t - last) / 1000)), dt = Math.min(0.05, real); last = t; if (loading || document.hidden) return;
    if (game) { game.frame(dt, real); if (result && performance.now() > resultAt) { menu.close(); input.enabled = false; input.unlock(); game.uiOpen = false; menu.result(result); result = { ...result, shown: 1 }; resultAt = Infinity; hud.root.classList.add('done'); } } else if (stage.on) { stage.frame(dt); menu.tick(); air(dt); } else return;
    snd.update(dt); engine.render(dt);
    // step the quality down when even the lowest render scale cannot keep up
    if (set.v.quality === 'auto' && ++warm > 240) { if (engine.dynScale < 0.6 && dt > 0.021 && (!engine.gpu || engine.gpu > 16)) slowT += dt; else slowT = Math.max(0, slowT - dt); if (slowT > 4 && auto !== 'low') { auto = auto === 'high' ? 'medium' : 'low'; slowT = 0; warm = 0; quality(); } }
  };
  requestAnimationFrame(loop); if (import.meta.env.DEV) Object.assign(window, { knell: { engine, stage, snd, input, hud, menu, net, set, get game() { return game; } } });
}
void main().catch((e: unknown) => { console.error(e); fatal('Что-то сломалось при загрузке. Обнови страницу.'); });
