export const ROLES = ['driver-front', 'driver-rear', 'conductor-front', 'conductor-rear'];
export const NAMES = {
  'driver-front': 'Передний водитель', 'driver-rear': 'Задний водитель',
  'conductor-front': 'Первый кондуктор', 'conductor-rear': 'Второй кондуктор',
};
const [DF, DR, CF, CR] = ROLES;
const STOPS = ['Депо', 'Сосновый разъезд', 'Пруд', 'Конечная'];
const LEVELS = [
  'Приём смены', 'Звонок в лесу', 'Пассажир без следов', 'Тридцать первое февраля', 'Второй билет',
  'Человек в отражении', 'Обратный ход', 'Чужой голос', 'Кто-то на конечной', 'Три стука',
];

function levelOf(run) {
  switch (run.phase) {
    case 'check': return 1;
    case 'drive1': return 2;
    case 'stop1': return run.step < 2 ? 3 : 4;
    case 'drive2': return 5;
    case 'stop2': return run.step < 3 ? 6 : 7;
    case 'drive3': return 8;
    case 'stop3': return run.step < 3 ? 9 : 10;
    case 'ending': return 10;
    default: return 0;
  }
}
const LEGS = {
  drive1: { from: 0, to: 2350, minimum: 205, gate: 95, task: 'mirror', role: DR, label: 'Проверить заднее стекло' },
  drive2: { from: 2350, to: 4850, minimum: 218, gate: 108, task: 'ticket', role: CF, label: 'Проверить билет на сиденье' },
  drive3: { from: 4850, to: 2540, minimum: 200, gate: 107, task: 'wire', role: CR, label: 'Поднять трубку' },
};
const TARGETS = [0, 27, 37, 46];
const HOLD_DISTANCE = 17;
const ARRIVAL_DISTANCE = 21;
const MAX_CUES = 24;
const FALSE_STOP = 3750;
const POND_REPORTS = [
  [DR, 'reflect', 'Доложить о фигуре в стекле', 'Задний водитель: сверьте отражение у задней кабины.'],
  [CR, 'listen', 'Доложить о стуке снаружи', 'Второй кондуктор: послушайте у задней двери, не открывая её.'],
];
const FINALS = {
  dawn: ['Дверь изнутри', 'За перегородкой была Лида. Она придержала дверь, пока ты выбирался из-за пульта. Утром в диспетчерской нашли два билета, пробитых одной датой: 1 марта.'],
  loop: ['Место у окна', 'Дверь на платформу открылась. Твоим голосом пассажир попросил не задерживать рейс. На табло снова 31 февраля. Кто-то садится за пульт, а твоё отражение остаётся в салоне.'],
};
const makeAction = (id, label, key, disabled = false, hint = '') => ({ id, label, key, disabled, hint });
const sector = phase => /[123]$/.test(phase) ? Number(phase.at(-1)) : 0;
const seconds = n => Math.max(0, Math.ceil(n));

export function createRun(now = 0, active = false) {
  return {
    phase: active ? 'check' : 'lobby', since: now, start: now, last: now, endTime: 0,
    speed: 0, notch: 0, at: 0, progress: 0, direction: 1, activeCab: DF,
    doors: { front: false, rear: false }, light: true, anomaly: null, ending: null,
    seen: {}, step: 0, signal: '', falseStop: null, serial: 0, cues: [], journal: [],
  };
}

function cue(run, kind, detail = {}, forRole) {
  run.cues.push({ serial: ++run.serial, kind, detail, forRole, time: run.last });
  if (run.cues.length > MAX_CUES) run.cues.shift();
}

function log(run, title, text) {
  run.journal.push({ title, text });
}

function go(run, phase) {
  run.phase = phase;
  run.step = 0;
  run.seen = {};
  run.since = run.last;
  run.signal = '';
  run.anomaly = null;
  run.falseStop = null;
  if (LEGS[phase]) run.progress = 0;
  else if (phase.startsWith('stop')) run.progress = 1;
}

function beat(run, at, id, kind, detail, anomaly, forRole) {
  if (run.last - run.since < at || run.seen[id]) return;
  run.seen[id] = true;
  if (anomaly) run.anomaly = anomaly;
  cue(run, kind, detail, forRole);
}

function tickFalseStop(run) {
  const offset = run.at - FALSE_STOP;
  if (!run.falseStop && offset >= -142 && offset < 18) {
    run.falseStop = { state: 'approach' };
    run.anomaly = null;
  }
  const stop = run.falseStop;
  if (stop?.state === 'approach' && offset >= -96) {
    stop.state = 'calling';
    cue(run, 'bell', { request: true, pan: 0.62 });
  }
  if (stop?.state === 'calling' && offset >= 18) resolveFalseStop(run, false);
  if (stop?.state === 'answered' && run.last - stop.answeredAt >= 4.3) stop.state = 'gone';
  if (stop?.state === 'passed' && offset >= 36) stop.state = 'gone';
}

function resolveFalseStop(run, answer) {
  if (answer) {
    run.falseStop = { state: 'answered', answeredAt: run.last };
    log(run, 'Лишняя остановка', 'В расписании нет Береговой. Динамик ответил голосом водителя: «Я уже в вагоне». Все двери были закрыты.');
    cue(run, 'knock', { count: 2, surface: 'glass', pan: 0.24 });
  } else {
    run.falseStop.state = 'passed';
    log(run, 'Платформа без номера', 'В лесу был фонарь и человек под ним. Экипаж не ответил на звонок. Фонарь погас, а за ним не осталось ни платформы, ни тропы.');
  }
}

export function tickRun(run, now) {
  const dt = Math.max(0, Math.min(now - run.last, 1));
  run.last = now;
  const age = now - run.since;
  const leg = LEGS[run.phase];
  if (leg) {
    const left = Math.abs(leg.to - run.at);
    const approaching = left < 155;
    const floor = age < leg.minimum || !run.seen[leg.task] ? HOLD_DISTANCE : 0;
    const available = Math.max(0, left - floor);
    const target = available === 0 ? 0 : approaching ? Math.min(TARGETS[run.notch], 15) : TARGETS[run.notch];
    run.speed += Math.sign(target - run.speed) * Math.min(Math.abs(target - run.speed), (target < run.speed ? 7.8 : 3.2) * dt);
    const travel = run.speed * dt / 3.6;
    if (travel >= available) {
      if (available > 0) run.at = leg.to - run.direction * floor;
      run.speed = 0;
    } else run.at += run.direction * travel;
    run.progress = Math.max(0, Math.min(1, Math.abs(run.at - leg.from) / Math.abs(leg.to - leg.from)));
    run.signal = left < 110 ? 'Платформа рядом' : approaching ? 'Ограничение 15 км/ч' : 'Путь свободен';
    if (run.phase === 'drive1') {
      beat(run, 31, 'radio1', 'radio');
      beat(run, 69, 'trail', 'knock', { count: 1, pan: 0.7 }, 'reflection', DR);
      beat(run, 145, 'bell1', 'bell');
    } else if (run.phase === 'drive2') {
      beat(run, 33, 'steps2', 'knock', { count: 2, pan: -0.55 });
      beat(run, 77, 'radio2', 'radio', {}, 'reflection');
      tickFalseStop(run);
    } else {
      beat(run, 34, 'steps3', 'knock', { count: 2, pan: 0.7 }, 'inside');
      beat(run, 77, 'radio3', 'radio', {}, 'dark');
      if (run.seen.radio3 && !run.seen.wire) run.light = false;
      beat(run, 153, 'follow3', 'scare', {}, 'imposter');
    }
  } else if (run.phase === 'stop1') {
    beat(run, 20, 'edge1', 'knock', { count: 1, pan: 0.9 }, 'platform');
    beat(run, 49, 'edge2', 'radio');
    beat(run, 83, 'edge3', 'bell', {}, 'reflection');
  } else if (run.phase === 'stop2') {
    beat(run, 18, 'pond1', 'knock', { count: 2, surface: 'glass', pan: 0.9 }, 'reflection', CR);
    beat(run, 48, 'pond2', 'wind', {}, 'platform');
    beat(run, 78, 'pond3', 'scare', {}, 'imposter');
  } else if (run.phase === 'stop3') {
    beat(run, 14, 'terminal1', 'scare', {}, 'imposter');
    beat(run, 38, 'terminal2', 'radio', {}, 'inside');
    beat(run, 68, 'terminal3', 'knock', { count: 3, surface: 'partition', pan: -0.45 }, 'inside');
  }
}

function task(run, role) {
  const phase = run.phase;
  const age = run.last - run.since;
  const leg = LEGS[phase];
  if (leg) {
    const left = Math.abs(leg.to - run.at);
    const reported = Boolean(run.seen[leg.task]);
    const ready = reported && age >= leg.minimum;
    const arrivalHint = left > ARRIVAL_DISTANCE ? `Подъедьте ближе: зона остановки начинается в ${ARRIVAL_DISTANCE} м от платформы.` :
      !reported ? `Дождитесь доклада: ${NAMES[leg.role].toLowerCase()}.` :
        !ready ? 'Дождитесь разрешения на остановку.' : run.speed > 3 ? 'Затормозите до 3 км/ч.' : '';
    let subtitle = 'Снег заметает рельсы сразу за вагоном.';
    if (phase === 'drive1' && age >= 31) subtitle = 'Диспетчер: «На разъезде посадка только по одному звонку».';
    if (phase === 'drive1' && age >= 69) subtitle = 'Один звонок. Трамвай ещё посреди леса.';
    if (phase === 'drive2' && age >= 33) subtitle = 'По пустому проходу идут. На мокром полу не остаётся следов.';
    const falseCall = run.falseStop?.state;
    if (falseCall === 'calling') subtitle = 'Один звонок. За стеклом — фонарь и остановка «Береговая».';
    if (falseCall === 'answered') subtitle = 'Динамик вашим голосом: «Я уже в вагоне». Двери не открывались.';
    if (falseCall === 'passed') subtitle = 'Фонарь погас. За ним нет ни платформы, ни тропы.';
    if (phase === 'drive3' && age >= 34) subtitle = 'В динамике отстаёт ваш собственный звонок.';
    if (phase === 'drive3' && age >= 77) subtitle = 'Диспетчер: «Не отвечайте голосом. Оно учится».';
    if (phase === 'drive3' && age >= 153) subtitle = 'Кто-то бежит вдоль вагона. В свете фонарей шагов не видно.';
    const actions = [];
    let privateText = '';
    if (role === run.activeCab) {
      actions.push(makeAction('power', 'Прибавить тягу', 'ArrowUp', run.notch === 3 || left <= (ready ? 0 : HOLD_DISTANCE)), makeAction('brake', 'Затормозить', 'ArrowDown', run.notch === 0 && run.speed < 0.1));
      if (falseCall === 'calling') actions.push(makeAction('answerCall', 'Ответить по связи', 'KeyE'), makeAction('passCall', 'Не отвечать', 'KeyQ'));
      if (left <= 48) actions.push(makeAction('arrive', 'Остановиться у платформы', 'KeyE', Boolean(arrivalHint), arrivalHint));
      privateText = `Позиция тяги: ${run.notch} из 3. До платформы ${seconds(left)} м.`;
      if (falseCall === 'calling') privateText += ' Горит вызов. «Береговой» нет в расписании. Можно не отвечать и продолжить ход.';
    } else if (role === leg.role) {
      actions.push(makeAction(leg.task, leg.label, 'KeyE', age < leg.gate || Boolean(run.seen[leg.task]), age < leg.gate ? 'Показание ещё не появилось.' : ''));
      privateText = run.seen[leg.task] ? 'Наблюдение передано всему экипажу.' : age < leg.gate ? 'Будьте на посту. Дождитесь показания.' : 'Показание доступно. Доложите экипажу.';
    } else privateText = role.includes('conductor') ? 'Перетащите взгляд мышью и пройдите по салону с WASD.' : 'Управление пока у другой кабины. Можно осмотреть путь за вагоном.';
    return { title: `В пути: ${STOPS[sector(phase)]}`, subtitle, privateText, actions, nextTask: !run.seen[leg.task] && age >= leg.gate ? leg.role : run.activeCab,
      objective: run.notch === 0 && left > ARRIVAL_DISTANCE && run.speed < 1 && (role === run.activeCab || left > 48) ?
        (left <= 48 ? 'Водитель: прибавьте тягу и подойдите ближе к платформе.' : 'Водитель: прибавьте тягу. Стрелка вверх — тяга, вниз — тормоз.') :
        left <= 48 ? arrivalHint || 'Подтвердите остановку у платформы.' :
          !reported && age >= leg.gate ? `${NAMES[leg.role]}: ${leg.label.toLowerCase()}.` : `Следуйте к остановке. До платформы ${seconds(left)} м.` };
  }

  let rows = [], title = '', subtitle = '', privateText = '';
  if (phase === 'check') {
    title = 'Перед отправлением';
    subtitle = 'Диспетчер: «Седьмой, пройдите маршрут. На конечной закроете смену».';
    rows = [
      [DF, 'test', 'Проверить тормоз', 'Проверьте тормоз в передней кабине.'],
      [CR, 'count', 'Сверить салон', 'Второй кондуктор: проверьте, все ли места пусты.'],
      [DF, 'leave1', 'Отправиться из депо', 'Передний водитель: отправляйтесь из депо.', 10],
    ];
  } else if (phase === 'stop1') {
    title = STOPS[1];
    subtitle = age < 20 ? 'Платформа уходит в лес. Здание кассы заколочено.' : age < 49 ? 'За инеем видно плечо. Когда дверь сдвигается, там остаётся только конверт.' : age < 83 ? 'Диспетчер: «Седьмой, посадка была?» В динамике кто-то выдыхает вместо ответа.' : 'Следы на платформе заканчиваются у закрытой двери. Следов от неё нет.';
    rows = [
      [CF, 'openF', 'Открыть переднюю дверь', 'Первый кондуктор: откройте переднюю дверь для посадки.'],
      [CF, 'envelope', 'Поднять конверт', 'Первый кондуктор: осмотрите конверт у двери.', 21],
      [CR, 'ledger', 'Сверить время на билете', 'Второй кондуктор: сверьте время на билете с журналом.', 45],
      [CF, 'closeF', 'Закрыть переднюю дверь', 'Первый кондуктор: закройте переднюю дверь.', 61],
      [DF, 'leave2', 'Отправиться к пруду', 'Передний водитель: дождитесь сигнала и отправляйтесь.', 100],
    ];
  } else if (phase === 'stop2') {
    title = STOPS[2];
    subtitle = age < 18 ? 'На льду стоит женщина. Следов от берега к ней нет.' : age < 48 ? 'Снаружи кто-то зовёт Лиду. В салоне перестают скрипеть поручни.' : age < 78 ? 'Женщина улыбается. Тень под фонарём не шевелится.' : 'Лицо за стеклом теперь похоже на ваше.';
    if (age >= 18 && role === DR) privateText = 'В заднем стекле силуэт стоит вплотную к кабине. На снегу за вагоном нет ни одного следа.';
    if (age >= 18 && role === CR) privateText = 'За задней дверью никого. Снаружи ровно два удара по стеклу, затем голос просит открыть.';
    const pending = POND_REPORTS.filter(row => !run.seen[row[1]]);
    if (pending.length) {
      const own = pending.find(row => row[0] === role);
      const actions = own ? [makeAction(own[1], own[2], 'KeyE', age < 18, age < 18 ? 'Дождитесь показания.' : '')] : [];
      return { title, subtitle, privateText, actions, nextTask: (own || pending[0])[0], nextTasks: pending.map(row => row[0]),
        objective: own?.[3] || (pending.length === 2 ? 'Задние посты: сравните показания кабины и салона.' : pending[0][3]) };
    }
    rows = [
      ...POND_REPORTS,
      [CF, 'isolate', 'Отключить наружный звонок', 'Первый кондуктор: отключите цепь наружного звонка.', 54],
      [DF, 'handoff', 'Передать управление назад', 'Передний водитель: передайте управление в заднюю кабину.', 72],
      [DR, 'leave3', 'Принять управление и развернуть ход', 'Задний водитель: примите управление и ведите к конечной.', 105],
    ];
  } else if (phase === 'stop3') {
    title = STOPS[3];
    subtitle = age < 14 ? 'На остановке нет расписания. Под крышей стоит девочка без шапки.' : age < 38 ? 'Девочка с платформы: «Ты тогда даже не обернулся. Сейчас хотя бы открой дверь».' : age < 68 ? 'За перегородкой шевелится рукав. Тот, кто там сидит, не отвечает голосом.' : 'Перегородка: три негромких удара. С платформы снова зовут твоим голосом.';
    rows = [
      [DF, 'outside', 'Проверить голос на платформе', 'Передний водитель: проверьте, кто зовёт с платформы.', 13],
      [CF, 'note', 'Прочитать записку', 'Первый кондуктор: достаньте записку из конверта.', 34],
      [CR, 'knock', 'Послушать за перегородкой', 'Второй кондуктор: проверьте, кто стучит за перегородкой.', 58],
      [DR, 'choose', '', 'Задний водитель: решите, какую дверь открыть. Сверьте улики в журнале.', 91],
    ];
    if (role === DR && age >= 68) privateText = 'Перегородка кабины не соединена с платформой.';
  }
  if (phase === 'ending') return { title: 'Рейс завершён', objective: '', subtitle: '', privateText: '', actions: [], nextTask: null };
  const row = rows[run.step];
  const actions = [];
  if (row && role === row[0]) {
    const disabled = age < (row[4] || 0);
    if (row[1] === 'choose') actions.push(makeAction('dawn', 'Открыть перегородку кабины', 'Digit1', disabled), makeAction('loop', 'Открыть дверь на платформу', 'Digit2', disabled));
    else actions.push(makeAction(row[1], row[2], 'KeyE', disabled, disabled ? 'Дождитесь события или разрешения.' : ''));
  }
  return { title, subtitle, privateText, objective: row?.[3] || '', actions, nextTask: row?.[0] || null };
}

export function perform(run, role, id) {
  const action = task(run, role).actions.find(entry => entry.id === id);
  if (!action || action.disabled) return false;
  if (id === 'power') { run.notch += 1; cue(run, 'click'); return true; }
  if (id === 'brake') { run.notch = 0; cue(run, 'brake'); return true; }
  if (id === 'arrive') {
    const phase = run.phase;
    run.at = LEGS[phase].to;
    run.speed = run.notch = 0;
    run.light = true;
    go(run, `stop${sector(phase)}`);
    cue(run, 'brake');
    return true;
  }
  if (id === 'answerCall' || id === 'passCall') { resolveFalseStop(run, id === 'answerCall'); return true; }
  if (run.phase === 'stop2' && (id === 'reflect' || id === 'listen')) run.seen[id] = true;
  const leg = LEGS[run.phase];
  if (leg) run.seen[id] = true;
  else run.step++;
  switch (id) {
    case 'test': cue(run, 'click'); break;
    case 'count': log(run, 'До начала смены', 'По списку пассажиров нет. На сиденье у задней кабины уже лежит мокрый шарф.'); break;
    case 'leave1': case 'leave2': case 'leave3':
      if (id === 'leave3') { run.direction = -1; run.activeCab = DR; }
      go(run, `drive${id.at(-1)}`);
      cue(run, 'bell');
      break;
    case 'mirror': log(run, 'Заднее стекло', 'Между последним фонарём и вагоном кто-то бежит. В зеркале он не отстаёт.'); cue(run, 'radio'); break;
    case 'openF': run.doors.front = true; cue(run, 'door'); break;
    case 'envelope': log(run, 'Конверт без адреса', 'В конверте пробитый билет школьницы. На обороте — «Лида».'); cue(run, 'click'); break;
    case 'ledger': log(run, 'Неверная дата', 'На билете 31 февраля, 23:46. Часы в кабине тоже не идут дальше 23:46.'); break;
    case 'closeF': run.doors.front = false; cue(run, 'door'); break;
    case 'ticket': log(run, 'Второй оттиск', 'На сиденье такой же билет, но пробит вчера. Ниже продавлено: «Не зови меня по имени».' ); cue(run, 'click'); break;
    case 'reflect': log(run, 'Человек в стекле', 'Задний водитель: фигура стояла вплотную к кабине. На снегу за вагоном не было следов.'); break;
    case 'listen': log(run, 'Стук на пруду', 'Второй кондуктор: за дверью пусто. Ровно два удара снаружи по стеклу, а потом голос попросил открыть.'); cue(run, 'knock', { count: 2, surface: 'glass', pan: 0.85 }, CR); break;
    case 'isolate': cue(run, 'click'); break;
    case 'handoff': run.activeCab = DR; cue(run, 'radio'); break;
    case 'wire': run.light = true; run.anomaly = 'inside'; log(run, 'Голос по связи', 'Голос повторил фразу диспетчера, затем тем же тоном заговорил от первого лица: «Я бежала за тобой».' ); cue(run, 'radio'); break;
    case 'outside': log(run, 'Пассажир снаружи', 'Пассажир называет тебя по имени, но отвечает твоим голосом. Как на пруду, дважды стучит по наружному стеклу.'); cue(run, 'knock', { count: 2, surface: 'glass', pan: 0.85 }); break;
    case 'note': log(run, 'Записка Лиды', '«После ссоры я не хотела тебя будить. Постучу три раза, как раньше. Не проси меня говорить».'); cue(run, 'click'); break;
    case 'knock': log(run, 'Стук изнутри', 'Три тихих удара из-за перегородки кабины. Никто ничего не сказал.'); cue(run, 'knock', { count: 3, surface: 'partition', pan: -0.65 }); break;
    case 'dawn': case 'loop':
      go(run, 'ending'); run.ending = id; run.endTime = run.last; run.anomaly = id === 'dawn' ? 'released' : 'imposter';
      run.doors.front = id === 'loop'; cue(run, id === 'dawn' ? 'release' : 'scare');
      break;
  }
  return true;
}

export function viewRun(run, role, now = run.last) {
  const phaseElapsed = Math.max(0, run.last - run.since);
  const elapsed = run.phase === 'lobby' ? 0 : Math.floor((run.endTime || run.last) - run.start);
  const chapter = run.ending ? 3 : sector(run.phase);
  const level = levelOf(run);
  const anomaly = run.phase === 'stop2' && run.anomaly === 'reflection' && role !== DR ? null : run.anomaly;
  const falseStop = run.falseStop && run.falseStop.state !== 'gone' ? { at: FALSE_STOP, state: run.falseStop.state } : null;
  const cues = run.cues.filter(cue => now - cue.time < 3 && (!cue.forRole || cue.forRole === role))
    .map(({ serial, kind, detail }) => ({ serial, kind, detail }));
  return {
    phase: run.phase, chapter, chapterTitle: STOPS[chapter], phaseElapsed, elapsed, speed: Math.round(run.speed),
    level, levelTitle: LEVELS[level - 1] || '', levelsTotal: LEVELS.length,
    progress: run.progress, routeDistance: run.at, direction: run.direction, activeCab: run.activeCab,
    doors: run.doors, light: run.light, signal: run.signal, anomaly, falseStop, ending: run.ending,
    endingTitle: FINALS[run.ending]?.[0] || '', endingText: FINALS[run.ending]?.[1] || '',
    ...task(run, role), journal: run.journal, cues,
  };
}
