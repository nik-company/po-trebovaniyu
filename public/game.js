const $ = id => document.getElementById(id);
const specs = [
  ['driver-front', 'Передний водитель', 'Тяга, тормоз и передняя кабина'],
  ['driver-rear', 'Задний водитель', 'Задняя кабина и обратный ход'],
  ['conductor-front', 'Первый кондуктор', 'Передняя дверь и посадка'],
  ['conductor-rear', 'Второй кондуктор', 'Задняя дверь и осмотр салона'],
];
const roleNames = Object.fromEntries(specs.map(([id, name]) => [id, name]));
const views = { menu: 'menu-title', lobby: 'lobby-title', playing: 'stage-title', ending: 'ending-title' };
const anomalies = { reflection: 'Отражение', platform: 'На платформе', inside: 'В салоне', dark: 'Затемнение', imposter: 'Двойник', released: 'Исчезла' };
const keyNames = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Пробел', Enter: 'Enter', Escape: 'Esc' };
const movementCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight']);
const poseInterval = 1000 / 7;
const poseEpsilon = 0.02; // World units for position, radians for yaw.
const fullTurn = 2 * Math.PI;
const keysHeld = new Set();
const touchKeys = new Map();
const mediaMotion = matchMedia('(prefers-reduced-motion: reduce)');
const settingsKey = 'po-trebovaniyu:settings';
const canvas = $('world');
const actionElements = new Map();
const announcer = $('announcements');
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
$('toggle-gauges').addEventListener('click', event => {
  const open = event.currentTarget.getAttribute('aria-expanded') !== 'true';
  event.currentTarget.setAttribute('aria-expanded', String(open));
});
let view = 'menu';
let world, audio, drag;
let sceneReady = false;
let latest = null;
let room = null;
let role = null;
let lastPose = null;
let lastPoseSample = -Infinity;
let socket = null;
let connection = 'connecting';
let pending = null;
let pendingTimer;
let resumeRoom = null;
let lastCue = new Set();
let journalStamp = '';
let noticeStamp = '';
let noticeTimer;
let modal = null;
let focusAfterDialog = null;
let leavingRoom = null;

function text(node, value) {
  const next = value == null ? '' : String(value);
  if (node.textContent !== next) node.textContent = next;
}
function visibleText(node, value) {
  text(node, value);
  node.hidden = !value;
}
function attribute(node, name, value) {
  if (value == null) {
    if (node.hasAttribute(name)) node.removeAttribute(name);
  } else if (node.getAttribute(name) !== String(value)) node.setAttribute(name, value);
}
function announce(value) { text(announcer, value); }
function keyLabel(code) { return keyNames[code] || String(code || '').replace(/^(Key|Digit|Numpad)/, ''); }
function formatTime(value) {
  const sec = Math.max(0, Math.floor(Number(value) || 0));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}
function showMessage(value) {
  if (!value) return;
  text($('message-text'), value);
  $('message').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('message').hidden = true; }, 8500);
}
$('dismiss-message').addEventListener('click', () => { $('message').hidden = true; clearTimeout(noticeTimer); });

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey));
    return {
      volume: typeof saved?.volume === 'number' && Number.isFinite(saved.volume) ? Math.min(100, Math.max(0, saved.volume)) : 70,
      motion: typeof saved?.motion === 'boolean' ? saved.motion : null,
      subtitles: saved?.subtitles !== false,
    };
  } catch { return { volume: 70, motion: null, subtitles: true }; }
}
const settings = readSettings();
function applySettings(save = false) {
  const motion = settings.motion ?? mediaMotion.matches;
  $('volume').value = String(settings.volume);
  text($('volume-value'), `${settings.volume} %`);
  $('reduced-motion').checked = motion;
  $('subtitles').checked = settings.subtitles;
  if (latest?.status === 'playing') paintSubtitles(latest);
  $('motion-system').disabled = settings.motion === null;
  document.documentElement.dataset.reducedMotion = String(motion);
  world?.setReducedMotion(motion);
  audio?.setVolume(settings.volume);
  if (!save) return;
  try {
    localStorage.setItem(settingsKey, JSON.stringify(settings));
    text($('settings-status'), 'Настройки сохранены на этом устройстве.');
  } catch { text($('settings-status'), 'Настройки действуют до закрытия страницы.'); }
}
$('volume').addEventListener('input', event => {
  settings.volume = Number(event.target.value);
  applySettings(true);
});
$('reduced-motion').addEventListener('change', event => {
  settings.motion = event.target.checked;
  applySettings(true);
});
$('motion-system').addEventListener('click', () => { settings.motion = null; applySettings(true); });
$('subtitles').addEventListener('change', event => { settings.subtitles = event.target.checked; applySettings(true); });
mediaMotion.addEventListener?.('change', () => { if (settings.motion === null) applySettings(); });
applySettings();

function stopInput() {
  keysHeld.clear();
  touchKeys.clear();
  if (drag && canvas.hasPointerCapture?.(drag.id)) canvas.releasePointerCapture(drag.id);
  drag = null;
}
function dialogOpen(next, trigger = document.activeElement) {
  if (!next || next.open || modal) return;
  stopInput();
  if (next.id === 'join-dialog') setJoinError('');
  if (next.id === 'roles-dialog') text($('roles-error'), '');
  focusAfterDialog = trigger;
  modal = next;
  next.showModal();
}
function dialogClosed(next) {
  if (modal !== next) return;
  modal = null;
  if (next.id === 'join-dialog' && pending === 'join') cancelEntry();
  if (focusAfterDialog?.isConnected && !focusAfterDialog.closest('[hidden]') && !focusAfterDialog.disabled) {
    focusAfterDialog.focus({ preventScroll: true });
  }
  focusAfterDialog = null;
}
function closeModal(restore = true) {
  if (!modal) return;
  if (!restore) focusAfterDialog = null;
  const current = modal;
  current.close();
  dialogClosed(current);
}
for (const button of document.querySelectorAll('[data-dialog]')) {
  button.addEventListener('click', () => dialogOpen($(button.dataset.dialog), button));
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.dialog-close').addEventListener('click', () => closeModal());
  dialog.addEventListener('close', () => dialogClosed(dialog));
}

function setSceneReady(ready, label) {
  sceneReady = ready;
  text($('service-scene'), label);
  for (const button of document.querySelectorAll('[data-walk]')) button.disabled = !ready;
  if (!ready) stopInput();
  else lastPose = null;
}
setSceneReady(false, 'Загрузка');
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  setSceneReady(false, 'Восстанавливается');
  showMessage('3D-сцена отключилась. Кнопки рейса по-прежнему работают.');
});
canvas.addEventListener('webglcontextrestored', () => {
  if (world) setSceneReady(true, 'Работает');
});

// Keep the interface available independently of audio, model loading, and WebGL.
import('/world.js').then(({ createWorld }) => {
  world = createWorld(canvas);
  if (world && !canvas.getContext('webgl2')) world = null;
  if (!world) throw new Error('WebGL');
  applySettings();
  if (latest) {
    if (role) world.reset(role);
    world.setState(latest, role);
  }
  setSceneReady(true, 'Работает');
}).catch(() => {
  setSceneReady(false, 'Недоступна');
  showMessage('Трёхмерная сцена недоступна. Рейсом можно управлять с панели действий.');
});
import('/audio.js').then(({ createAudio }) => {
  audio = createAudio();
  applySettings();
  audio?.update(latest, role);
}).catch(() => {});
function unlockAudio(event) {
  if (!event.isTrusted) return;
  try { Promise.resolve(audio?.unlock(event)).catch(() => {}); } catch { /* Browser sound is optional. */ }
}
document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('click', unlockAudio, { capture: true });
document.addEventListener('keydown', unlockAudio, { capture: true });

function setJoinError(message) {
  text($('join-error'), message);
  attribute($('join-code'), 'aria-invalid', message ? 'true' : null);
}
function setConnection(next) {
  connection = next;
  const labels = {
    connecting: ['Подключение', 'Идёт подключение к серверу игры.'],
    online: ['Связь в норме', 'Канал открыт. Состояние рейса обновляется с сервера.'],
    offline: ['Нет связи', 'Проверьте сеть и подключитесь снова. Для совместного рейса можно повторно войти по коду.'],
  };
  const [label, detail] = labels[next];
  $('connection').dataset.status = next;
  text($('connection-label'), label);
  attribute($('connection'), 'aria-label', `Состояние связи: ${label.toLowerCase()}`);
  text($('service-connection'), label);
  text($('service-detail'), detail);
  $('reconnect').hidden = next !== 'offline';
  if (latest) render();
}
function setPending(next) {
  pending = next;
  clearTimeout(pendingTimer);
  const buttons = { solo: 'solo', create: 'create', join: 'join-submit', start: 'start', restart: 'retry' };
  for (const [type, id] of Object.entries(buttons)) {
    const busy = type === next;
    attribute($(id), 'aria-busy', busy ? 'true' : null);
    if (type === 'solo' || type === 'create' || type === 'join') $(id).disabled = ['solo', 'create', 'join'].includes(next);
  }
  if (!next) return;
  pendingTimer = setTimeout(() => {
    if (['solo', 'create', 'join', 'resume'].includes(next)) cancelEntry(next !== 'resume');
    else setPending(null);
    const message = 'Сервер не ответил. Попробуйте ещё раз.';
    if (next === 'join' && modal?.id === 'join-dialog') setJoinError(message);
    else showMessage(message);
  }, 8000);
}
function failRequest(message) {
  const was = pending;
  setPending(null);
  if (was === 'join' && modal?.id === 'join-dialog') {
    setJoinError(message);
    $('join-code').focus();
  } else if (modal?.id === 'roles-dialog') text($('roles-error'), message);
  else if (modal?.id === 'join-dialog') setJoinError(message);
  else showMessage(message);
}
function send(payload) {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(payload));
  return true;
}
function syncPose(now) {
  if (!sceneReady || now - lastPoseSample < poseInterval || view !== 'playing' || !room || !role || document.hidden) return;
  if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 0 || typeof world?.getPose !== 'function') return;
  lastPoseSample = now;
  const { x, z, yaw } = world.getPose() ?? {};
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(yaw)) return;
  if (lastPose) {
    const turn = Math.abs(yaw - lastPose.yaw) % fullTurn;
    if (Math.hypot(x - lastPose.x, z - lastPose.z) <= poseEpsilon && Math.min(turn, fullTurn - turn) <= poseEpsilon) return;
  }
  const pose = { type: 'pose', x, z, yaw };
  if (send(pose)) lastPose = pose;
}
function request(payload, name) {
  if (pending) return;
  if (!send(payload)) {
    const message = connection === 'connecting' ? 'Подключение ещё не готово. Попробуйте через несколько секунд.' : 'Связь с депо потеряна. Подключитесь снова.';
    failRequest(message);
    if (connection === 'offline') connect();
    return;
  }
  setPending(name);
}
function cancelEntry(reconnect = true) {
  const ws = socket;
  send({ type: 'leave' });
  socket = null;
  ws?.close();
  setPending(null);
  if (reconnect) connect();
  else setConnection('offline');
}
function connect() {
  if (socket && [WebSocket.CONNECTING, WebSocket.OPEN].includes(socket.readyState)) return;
  setConnection('connecting');
  let ws;
  try {
    const endpoint = new URL('/play', location.href);
    endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(endpoint);
  } catch { setConnection('offline'); return; }
  socket = ws;
  const deadline = setTimeout(() => {
    if (socket !== ws || ws.readyState !== WebSocket.CONNECTING) return;
    socket = null;
    ws.close();
    setConnection('offline');
    showMessage('Не удалось подключиться к депо. Повторите попытку через меню связи.');
  }, 8000);
  ws.addEventListener('open', () => {
    clearTimeout(deadline);
    if (socket !== ws) return;
    setConnection('online');
    if (resumeRoom) request({ type: 'resume', code: resumeRoom.code, resume: resumeRoom.resume }, 'resume');
  });
  ws.addEventListener('error', () => { if (socket === ws) ws.close(); });
  ws.addEventListener('close', () => {
    clearTimeout(deadline);
    if (socket !== ws) return;
    socket = null;
    setConnection('offline');
    const wasInRoom = Boolean(room);
    if (room && !room.solo) $('join-code').value = room.code;
    if (room?.resume) resumeRoom = room;
    if (wasInRoom) resetRoom();
    if (pending || wasInRoom) failRequest(wasInRoom ? 'Связь оборвалась. Восстанавливаем рейс…' : 'Не удалось подключиться к депо.');
    if (wasInRoom && resumeRoom) connect();
  });
  ws.addEventListener('message', event => {
    if (socket !== ws) return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message?.type === 'joined') {
      if (!['solo', 'create', 'join', 'resume'].includes(pending)) { send({ type: 'leave' }); return; }
      resumeRoom = null;
      resetRoomData();
      leavingRoom = null;
      room = { id: message.id, code: message.code, solo: Boolean(message.solo), resume: message.resume };
      setPending(null);
      if (modal?.id === 'join-dialog') closeModal(false);
      $('message').hidden = true;
      syncService();
    } else if (message?.type === 'state' && message.state && room && !leavingRoom) {
      acceptState(message.state);
    } else if (message?.type === 'error') {
      if (pending === 'resume') resumeRoom = null;
      failRequest(message.message || 'Депо не приняло команду.');
    }
  });
}
function syncService() { text($('service-room'), room ? room.solo ? 'Одиночный рейс' : room.code : 'Нет активной комнаты'); }
function resetRoomData() {
  role = null;
  lastPose = null;
  latest = null;
  lastCue = new Set();
  noticeStamp = '';
  renderJournal([]);
  reconcileActions([]);
  stopInput();
}
function resetRoom() {
  room = null;
  resetRoomData();
  world?.setState(null, null);
  audio?.update(null, null);
  syncService();
  text($('desk-note'), 'Остановка по требованию');
  delete document.body.dataset.level;
  setView('menu');
}
function setView(next) {
  if (next === view) return;
  if (modal) closeModal(false);
  stopInput();
  $( `view-${view}` ).hidden = true;
  view = next;
  document.body.dataset.view = next;
  $(`view-${next}`).hidden = false;
  $('open-journal').hidden = next !== 'playing' && next !== 'ending';
  $('open-roles').hidden = next !== 'playing';
  $('leave-playing').hidden = next !== 'playing';
  $(views[next]).focus({ preventScroll: true });
}
function leaveGame() {
  if (room) leavingRoom = room.code || true;
  send({ type: 'leave' });
  setPending(null);
  $('message').hidden = true;
  resetRoom();
}
$('solo').addEventListener('click', () => request({ type: 'create', solo: true }, 'solo'));
$('create').addEventListener('click', () => request({ type: 'create', solo: false }, 'create'));
$('start').addEventListener('click', () => request({ type: 'start' }, 'start'));
$('retry').addEventListener('click', () => request({ type: 'restart' }, 'restart'));
$('reconnect').addEventListener('click', connect);
for (const button of document.querySelectorAll('[data-leave]')) button.addEventListener('click', leaveGame);
$('join-code').addEventListener('input', () => setJoinError(''));
$('join-form').addEventListener('submit', event => {
  event.preventDefault();
  const code = $('join-code').value.trim().toUpperCase();
  if (!code || !/^[A-Z0-9]+$/.test(code)) {
    setJoinError('Код состоит из латинских букв и цифр.');
    return;
  }
  $('join-code').value = code;
  request({ type: 'join', code }, 'join');
});
$('copy-code').addEventListener('click', async () => {
  if (!room?.code) return;
  try {
    await navigator.clipboard.writeText(room.code);
    announce('Код комнаты скопирован.');
    text($('start-note'), 'Код комнаты скопирован.');
  } catch {
    const selection = getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents($('room-code'));
      selection.removeAllRanges();
      selection.addRange(range);
    }
    announce('Код комнаты выделен. Скопируйте его вручную.');
  }
});

function selectRole(id) {
  if (!room || id === role || !specs.some(([key]) => key === id)) return;
  if (!send({ type: 'role', role: id })) failRequest('Нет связи с депо.');
}
function makeCrewList(root) {
  return specs.map(([id, name, description]) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button crew-slot';
    button.dataset.role = id;
    button.addEventListener('click', () => selectRole(id));
    const label = document.createElement('strong');
    label.textContent = name;
    const status = document.createElement('span');
    status.className = 'slot-state';
    const detail = document.createElement('span');
    detail.className = 'slot-detail';
    detail.textContent = description;
    button.append(label, status, detail);
    li.append(button);
    root.append(li);
    return { id, name, button, status };
  });
}
const lobbySlots = makeCrewList($('lobby-roles'));
const playSlots = makeCrewList($('play-roles'));
function renderSlots(crew) {
  const occupancies = new Map(crew.map(member => [member.role, member.id]));
  for (const { id, name, button, status } of [...lobbySlots, ...playSlots]) {
    const mine = id === role;
    const occupied = occupancies.has(id) && !mine;
    const label = mine ? 'Ваше место' : occupied ? 'Занято' : 'Свободно';
    text(status, label);
    attribute(button, 'aria-pressed', mine);
    attribute(button, 'aria-label', `${name}: ${label.toLowerCase()}`);
    button.disabled = occupied || connection !== 'online';
  }
}
function act(id) {
  if (view !== 'playing' || !latest?.actions?.some(action => action.id === id && !action.disabled)) return;
  if (!send({ type: 'act', id })) failRequest('Нет связи с депо.');
}
function reconcileActions(actions) {
  const parent = $('actions');
  const focused = parent.contains(document.activeElement) ? document.activeElement : null;
  const ids = new Set(actions.map(action => action.id));
  for (const [id, item] of actionElements) {
    if (ids.has(id)) continue;
    item.button.remove();
    actionElements.delete(id);
  }
  let position = parent.firstElementChild;
  for (const action of actions) {
    let item = actionElements.get(action.id);
    if (!item) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button action-button';
      button.dataset.action = action.id;
      button.addEventListener('click', () => act(action.id));
      const label = document.createElement('span');
      label.className = 'action-text';
      const key = document.createElement('kbd');
      key.setAttribute('aria-hidden', 'true');
      button.append(label, key);
      item = { button, label, key };
      actionElements.set(action.id, item);
    }
    text(item.label, action.label);
    visibleText(item.key, keyLabel(action.key));
    attribute(item.button, 'title', action.hint || null);
    attribute(item.button, 'aria-description', action.hint || null);
    attribute(item.button, 'aria-keyshortcuts', action.key ? (keyNames[action.key] && /^Arrow/.test(action.key) ? action.key : keyLabel(action.key)) : null);
    item.button.disabled = Boolean(action.disabled) || connection !== 'online';
    if (item.button !== position) parent.insertBefore(item.button, position);
    position = item.button.nextElementSibling;
  }
  $('action-empty').hidden = actions.length > 0;
  if (focused && (!focused.isConnected || focused.disabled || document.activeElement !== focused)) {
    (parent.querySelector('button:not(:disabled)') || $('action-title')).focus({ preventScroll: true });
  }
}
function renderJournal(entries) {
  const stamp = JSON.stringify(entries);
  if (stamp === journalStamp) return;
  journalStamp = stamp;
  $('journal-empty').hidden = entries.length > 0;
  $('journal').replaceChildren(...entries.map(entry => {
    const li = document.createElement('li');
    const title = document.createElement('h3');
    title.textContent = entry.title;
    const body = document.createElement('p');
    body.textContent = entry.text;
    li.append(title, body);
    return li;
  }));
}
function cabLabel(cab) {
  return cab === 'driver-rear' || cab === 'rear' ? 'Задняя' : cab === 'driver-front' || cab === 'front' ? 'Передняя' : '…';
}
function sceneCues(s) { return Array.isArray(s.cues) ? s.cues : s.cue ? [s.cue] : []; }
function cueCaption(cue) {
  let caption = { radio: 'Помехи в динамике.', bell: 'Звонок в вагоне.', wind: 'Слышен ветер.', brake: 'Срабатывает тормоз.' }[cue?.kind];
  if (cue?.kind === 'bell' && cue.detail?.request) caption = 'Один звонок вызова остановки.';
  if (cue?.kind === 'knock') {
    const count = Number(cue.detail?.count) || 1;
    const side = Number(cue.detail?.pan) || 0;
    const where = cue.detail?.surface === 'glass' ? 'по стеклу' : cue.detail?.surface === 'partition' ? 'за перегородкой' :
      side > 0.2 ? 'справа' : side < -0.2 ? 'слева' : 'в вагоне';
    caption = `${count === 1 ? 'Один удар' : count === 2 ? 'Два удара' : 'Три удара'} ${where}.`;
  }
  return caption;
}
function paintSubtitles(s) {
  visibleText($('subtitle'), settings.subtitles ? s.subtitle : '');
  const captions = [...new Set(sceneCues(s).map(cueCaption).filter(Boolean))];
  visibleText($('cue-text'), settings.subtitles ? captions.join(' ') : '');
}
function renderLevel(s, ending) {
  const level = Number(s.level);
  const present = Number.isInteger(level) && level > 0;
  if (present) document.body.dataset.level = String(level);
  else delete document.body.dataset.level;
  const prefix = ending ? 'ending-level' : 'level';
  $(ending ? 'ending-level' : 'level-read').hidden = !present;
  if (!present) return;
  text($(`${prefix}-number`), `Глава ${level} из ${s.levelsTotal || 10}`);
  text($(`${prefix}-title`), s.levelTitle);
}
function render() {
  if (!latest || !room) return;
  const s = latest;
  const crew = Array.isArray(s.crew) ? s.crew : [];
  const host = room.id === s.host;
  text($('desk-note'), s.solo ? 'Одиночный рейс' : `Комната ${s.code || room.code}`);
  if (s.status === 'lobby') {
    text($('room-code'), s.code || room.code);
    $('ticket').hidden = s.solo;
    text($('lobby-mode'), host ? 'Передайте код экипажу и выберите место.' : 'Выберите свободное место перед отправлением.');
    text($('crew-count'), `${crew.length} / 4`);
    renderSlots(crew);
    $('start').disabled = !host || connection !== 'online';
    const note = host ? 'Можно отправиться неполным экипажем.' : 'Рейс начнёт ведущий комнаты.';
    if ($('start-note').textContent !== 'Код комнаты скопирован.') text($('start-note'), note);
  } else if (s.status === 'playing') {
    visibleText($('chapter'), s.chapterTitle);
    text($('stage-title'), s.title || 'Рейс');
    visibleText($('objective'), s.objective);
    paintSubtitles(s);
    renderLevel(s, false);
    visibleText($('private-text'), s.privateText);
    text($('speed'), number.format(Math.max(0, Number(s.speed) || 0)));
    text($('elapsed'), formatTime(s.elapsed));
    text($('phase-time'), formatTime(s.phaseElapsed));
    text($('route-distance'), `${number.format(Number(s.routeDistance) || 0)} м`);
    const progress = Math.round(Math.max(0, Math.min(1, Number(s.progress) || 0)) * 100);
    if ($('route-progress').value !== progress) $('route-progress').value = progress;
    text($('cab'), cabLabel(s.activeCab));
    text($('direction'), s.direction === -1 || s.direction === 'reverse' ? 'Назад' : 'Вперёд');
    text($('doors'), s.doors?.front && s.doors?.rear ? 'Обе открыты' : s.doors?.front ? 'Передняя открыта' : s.doors?.rear ? 'Задняя открыта' : 'Закрыты');
    text($('light'), s.light === false ? 'Выключен' : 'Включён');
    $('light').dataset.alert = String(s.light === false);
    text($('signal'), s.signal || 'Нет сигнала');
    text($('anomaly'), anomalies[s.anomaly] || (s.anomaly ? 'Есть' : 'Нет'));
    $('anomaly').dataset.alert = String(Boolean(s.anomaly && s.anomaly !== 'released'));
    text($('active-role'), roleNames[role] || 'Экипаж');
    const posts = Array.isArray(s.nextTasks) ? s.nextTasks : [s.nextTask];
    const target = posts.includes(role) ? null : posts.find(post => roleNames[post] && !crew.some(member => member.role === post));
    $('switch-task').hidden = !target;
    if (target) {
      text($('switch-task'), `На пост: ${roleNames[target].toLowerCase()}`);
      $('switch-task').dataset.role = target;
    }
    renderSlots(crew);
    reconcileActions(Array.isArray(s.actions) ? s.actions : []);
  } else if (s.status === 'ending') {
    renderLevel(s, true);
    $('view-ending').querySelector('.ending').dataset.danger = String(s.ending === 'loop');
    text($('ending-name'), s.endingTitle);
    text($('ending-text'), s.endingText);
    text($('ending-time'), formatTime(s.elapsed));
    $('retry').disabled = (!host && !s.solo) || connection !== 'online';
    $('retry-note').hidden = host || s.solo;
  }
}
$('switch-task').addEventListener('click', () => selectRole($('switch-task').dataset.role));
function acceptState(state) {
  if (!['lobby', 'playing', 'ending'].includes(state.status) || (state.code && room.code && state.code !== room.code)) return;
  const before = latest;
  const priorRole = role;
  role = state.crew?.find(member => member.id === room.id)?.role || null;
  const started = state.status === 'playing' && before?.status !== 'playing';
  if (started || role !== priorRole) lastPose = null;
  if (started || (state.status === 'lobby' && before?.status === 'ending')) lastCue = new Set();
  latest = state;
  const movedFromPrompt = role !== priorRole && document.activeElement === $('switch-task');
  if ((pending === 'start' && state.status !== 'lobby') || (pending === 'restart' && state.status !== 'ending')) setPending(null);
  if (!before && state.status === 'lobby') text($('start-note'), '');
  if (role && (started || role !== priorRole)) {
    stopInput();
    world?.reset(role);
    if (modal?.id === 'roles-dialog') closeModal();
  }
  world?.setState(state, role);
  audio?.update(state, role);
  for (const cue of sceneCues(state)) {
    if (!cue?.kind || cue.serial == null || lastCue.has(cue.serial)) continue;
    lastCue.add(cue.serial);
    if (lastCue.size > 48) lastCue.delete(lastCue.values().next().value);
    audio?.cue(cue.kind, cue.detail);
  }
  render();
  if (movedFromPrompt && $('switch-task').hidden && view === 'playing') {
    const next = $('actions').querySelector('button:not(:disabled)') || $('open-roles');
    next.focus({ preventScroll: true });
  }
  renderJournal(Array.isArray(state.journal) ? state.journal : []);
  setView(state.status);
  if (role && role !== priorRole && !started && state.status === 'playing') announce(`Ваш пост: ${roleNames[role]}.`);
  else if (state.status === 'playing' && state.objective && before?.objective !== state.objective) announce(state.objective);
  const notices = Array.isArray(state.notices) ? state.notices.filter(value => typeof value === 'string' && value) : [];
  const stamp = JSON.stringify(notices);
  if (stamp !== noticeStamp) {
    noticeStamp = stamp;
    if (notices.length) announce(notices.at(-1));
  }
}

function canMove() { return sceneReady && view === 'playing' && !modal && !document.hidden; }
function ignoreKeys(event) {
  const el = event.target;
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || modal || document.hidden || ignoreKeys(event)) return;
  const code = event.code;
  if (event.target instanceof HTMLButtonElement && (code === 'Enter' || code === 'Space')) return;
  if (!event.repeat && code === 'KeyJ' && (view === 'playing' || view === 'ending')) {
    event.preventDefault();
    dialogOpen($('journal-dialog'), $('open-journal'));
    return;
  }
  if (view !== 'playing') return;
  const action = latest?.actions?.find(entry => entry.key === code);
  if (action) {
    event.preventDefault();
    if (!event.repeat && !action.disabled) act(action.id);
    return;
  }
  if (!event.repeat && code === 'KeyR') {
    event.preventDefault();
    dialogOpen($('roles-dialog'), $('open-roles'));
    return;
  }
  if (canMove() && movementCodes.has(code)) {
    event.preventDefault();
    keysHeld.add(code);
  }
});
document.addEventListener('keyup', event => keysHeld.delete(event.code));
window.addEventListener('blur', stopInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopInput(); });
for (const button of document.querySelectorAll('[data-walk]')) {
  button.addEventListener('pointerdown', event => {
    if (!canMove() || event.button !== 0) return;
    event.preventDefault();
    touchKeys.set(event.pointerId, button.dataset.walk);
    button.setPointerCapture?.(event.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, event => touchKeys.delete(event.pointerId));
  }
  button.addEventListener('click', event => {
    if (event.detail !== 0 || !canMove()) return;
    const code = button.dataset.walk;
    world?.move(Number(code === 'KeyD') - Number(code === 'KeyA'), Number(code === 'KeyW') - Number(code === 'KeyS'), 0.075);
  });
}
canvas.addEventListener('pointerdown', event => {
  if (!canMove() || event.button !== 0 || drag) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  canvas.setPointerCapture?.(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId || !canMove()) return;
  world?.look(event.clientX - drag.x, event.clientY - drag.y);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => { if (drag?.id === event.pointerId) drag = null; });
}
let lastFrame;
function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - (lastFrame ?? now)) / 1000));
  lastFrame = now;
  if (canMove() && (keysHeld.size || touchKeys.size)) {
    const held = code => keysHeld.has(code) || [...touchKeys.values()].includes(code);
    const dx = Number(held('KeyD')) - Number(held('KeyA'));
    const dz = Number(held('KeyW')) - Number(held('KeyS'));
    const turn = Number(held('ArrowRight')) - Number(held('ArrowLeft'));
    if (dx || dz) {
      const scale = Math.hypot(dx, dz);
      world?.move(dx / scale, dz / scale, dt);
    }
    if (turn) world?.look(turn * 170 * dt, 0);
  }
  syncPose(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
connect();
