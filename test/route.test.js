import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, tickRun, perform, viewRun, ROLES } from '../route.js';

const [DF, DR, CF, CR] = ROLES;
function finish(choice) {
  const run = createRun(1, true);
  const log = [];
  let splitView = false;
  const levels = new Set();
  for (let t = 1; t < 1200 && !run.ending; t += 0.25) {
    tickRun(run, t);
    levels.add(viewRun(run, DF).level);
    if (run.phase === 'stop2' && run.anomaly === 'reflection') {
      splitView ||= viewRun(run, DR).anomaly === 'reflection' && viewRun(run, CR).anomaly === null;
    }
    for (const role of ROLES) {
      const state = viewRun(run, role);
      const action = state.actions.find(({ id, disabled }) => !disabled &&
        id !== 'answerCall' && id !== 'passCall' &&
        (id !== 'dawn' && id !== 'loop' || id === choice) &&
        (id !== 'power' || state.progress < 0.9918) &&
        (id !== 'brake' || state.progress >= 0.9918 && !state.actions.some(a => a.id === 'arrive' && !a.disabled)));
      if (action) { assert.equal(perform(run, role, action.id), true); log.push(action.id); break; }
    }
  }
  return { run, log, splitView, levels: [...levels] };
}

test('all ten escalating chapters are playable in order; second cab drives the final leg', () => {
  const { run, log, splitView, levels } = finish('dawn');
  assert.deepEqual(levels, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const display = viewRun(run, DR);
  assert.equal(run.ending, 'dawn');
  assert.deepEqual(log.filter(id => !['power', 'brake'].includes(id)), [
    'test', 'count', 'leave1', 'mirror', 'arrive', 'openF', 'envelope', 'ledger', 'closeF', 'leave2',
    'ticket', 'arrive', 'reflect', 'listen', 'isolate', 'handoff', 'leave3', 'wire', 'arrive', 'outside', 'note', 'knock', 'dawn',
  ]);
  assert.ok(splitView);
  assert.equal(display.activeCab, DR);
  assert.equal(display.routeDistance, 2540);
  assert.equal(display.endingTitle, 'Дверь изнутри');
  assert.ok(display.elapsed >= 900 && display.elapsed <= 1200, `${display.elapsed} s`);
  assert.match(display.journal.at(-1).text, /Три тихих удара/);
  assert.ok(display.journal.some(entry => entry.title === 'Платформа без номера'));
});

test('opening the platform door produces a separate ending', () => {
  const { run } = finish('loop');
  assert.equal(run.ending, 'loop');
  assert.equal(viewRun(run, CF).endingTitle, 'Место у окна');
  assert.equal(run.doors.front, true);
});

test('only the assigned post can act and a premature departure is refused', () => {
  const run = createRun(0, true);
  assert.equal(perform(run, CR, 'test'), false);
  assert.equal(perform(run, DF, 'test'), true);
  assert.equal(perform(run, CR, 'count'), true);
  assert.equal(perform(run, DF, 'leave1'), false);
  tickRun(run, 10);
  assert.equal(perform(run, DF, 'leave1'), true);
  assert.equal(perform(run, DR, 'power'), false);
  assert.equal(perform(run, CF, 'arrive'), false);
  assert.equal(perform(run, DF, 'power'), true);
});

function atPhase(phase, at, age) {
  const run = createRun(0, true);
  Object.assign(run, { phase, at });
  tickRun(run, age);
  return run;
}

for (const order of [[DR, CR], [CR, DR]]) {
  test(`pond reports are private, persistent and accepted in ${order.join(' then ')} order`, () => {
    const run = atPhase('stop2', 4850, 17);
    const report = { [DR]: 'reflect', [CR]: 'listen' };
    const titles = { [DR]: 'Человек в стекле', [CR]: 'Стук на пруду' };
    assert.equal(viewRun(run, DF).nextTask, DR);
    assert.deepEqual(viewRun(run, DF).nextTasks, [DR, CR]);
    assert.equal(perform(run, DR, 'reflect'), false);
    assert.equal(perform(run, CR, 'listen'), false);
    tickRun(run, 18);
    assert.equal(viewRun(run, DR).anomaly, 'reflection');
    assert.equal(viewRun(run, CR).anomaly, null);
    assert.deepEqual(viewRun(run, DR).cues, []);
    assert.equal(viewRun(run, CR).cues.at(-1).detail.count, 2);
    assert.deepEqual(viewRun(run, CF).cues, []);
    assert.match(viewRun(run, DR).privateText, /силуэт/);
    assert.doesNotMatch(viewRun(run, DR).privateText, /два удара/);
    assert.match(viewRun(run, CR).privateText, /два удара/);
    assert.doesNotMatch(viewRun(run, CR).privateText, /силуэт/);
    assert.equal(viewRun(run, DF).privateText, '');
    assert.equal(perform(run, CF, 'listen'), false);
    assert.equal(perform(run, order[0], report[order[0]]), true);
    assert.deepEqual(viewRun(run, DF).journal.map(entry => entry.title), [titles[order[0]]]);
    assert.equal(viewRun(run, order[0]).nextTask, order[1]);
    assert.equal(perform(run, order[0], report[order[0]]), false);
    tickRun(run, 120);
    assert.equal(perform(run, CF, 'isolate'), false);
    assert.equal(viewRun(run, order[1]).actions[0].disabled, false);
    assert.equal(perform(run, order[1], report[order[1]]), true);
    assert.deepEqual(viewRun(run, DF).journal.map(entry => entry.title), order.map(role => titles[role]));
    assert.equal(viewRun(run, order[1]).nextTask, CF);
    assert.equal(perform(run, CF, 'isolate'), true);
    assert.equal(perform(run, DF, 'handoff'), true);
    assert.equal(perform(run, DR, 'leave3'), true);
  });
}

for (const choice of ['answerCall', 'passCall', null]) {
  test(`false stop resolves with ${choice ?? 'no response'} without changing the real arrival`, () => {
    const run = atPhase('drive2', 3600, 180);
    assert.equal(viewRun(run, DF).falseStop, null);
    run.at = 3620;
    tickRun(run, 181);
    assert.equal(viewRun(run, DF).falseStop.state, 'approach');
    assert.equal(perform(run, DF, 'answerCall'), false);
    run.at = 3660;
    tickRun(run, 182);
    const call = viewRun(run, DF);
    assert.equal(call.falseStop.state, 'calling');
    assert.equal(call.cues.at(-1).kind, 'bell');
    assert.match(call.privateText, /1190 м/);
    assert.equal(call.signal, 'Путь свободен');
    assert.equal(perform(run, CR, 'answerCall'), false);
    assert.equal(perform(run, CF, 'passCall'), false);
    assert.equal(perform(run, DF, 'arrive'), false);
    assert.equal(perform(run, DF, 'power'), true);
    assert.equal(perform(run, DF, 'brake'), true);
    tickRun(run, 193);
    assert.equal(viewRun(run, DF).falseStop.state, 'calling');
    if (choice) {
      assert.equal(perform(run, DF, choice), true);
      assert.equal(perform(run, DF, choice), false);
      assert.equal(viewRun(run, DF).falseStop.state, choice === 'answerCall' ? 'answered' : 'passed');
      if (choice === 'answerCall') assert.equal(viewRun(run, DF).cues.at(-1).detail.surface, 'glass');
    } else {
      run.at = 3769;
      tickRun(run, 194);
      assert.equal(viewRun(run, DF).falseStop.state, 'passed');
    }
    assert.equal(run.at, choice ? 3660 : 3769);
    assert.equal(run.speed, 0);
    assert.deepEqual(run.doors, { front: false, rear: false });
    assert.deepEqual(run.journal.map(entry => entry.title), [choice === 'answerCall' ? 'Лишняя остановка' : 'Платформа без номера']);
    if (choice === 'answerCall') {
      tickRun(run, 198);
      assert.equal(viewRun(run, DF).falseStop, null);
    }
    assert.equal(perform(run, CF, 'ticket'), true);
    run.at = 4831;
    tickRun(run, 220);
    assert.equal(viewRun(run, DF).falseStop, null);
    assert.equal(perform(run, DF, 'arrive'), true);
    assert.equal(run.phase, 'stop2');
    assert.equal(run.at, 4850);
  });
}

test('braking on the request-stop tick keeps the bell in order and expires both cues', () => {
  const run = atPhase('drive2', 3653, 180);
  run.notch = 3;
  run.speed = 46;
  tickRun(run, 180.2);
  assert.equal(perform(run, DF, 'brake'), true);
  const { cues } = viewRun(run, DF);
  assert.deepEqual(cues.map(cue => cue.kind), ['knock', 'radio', 'bell', 'brake']);
  assert.equal(cues.at(-2).detail.request, true);
  assert.ok(cues.at(-2).serial < cues.at(-1).serial);
  assert.deepEqual(viewRun(run, DF, 184).cues, []);
});

test('a private knock survives a following public action without leaking to other posts', () => {
  const run = atPhase('stop2', 4850, 55);
  assert.equal(perform(run, DR, 'reflect'), true);
  assert.equal(perform(run, CR, 'listen'), true);
  assert.equal(perform(run, CF, 'isolate'), true);
  assert.deepEqual(viewRun(run, CR).cues.slice(-2).map(cue => cue.kind), ['knock', 'click']);
  assert.ok(!viewRun(run, DF).cues.some(cue => cue.kind === 'knock'));
});

test('stationary tram outside the arrival zone is prompted to creep forward', () => {
  const run = atPhase('drive1', 2320, 210);
  run.seen.mirror = true;
  const state = viewRun(run, DF);
  assert.match(state.objective, /прибавьте тягу и подойдите ближе/);
  assert.match(state.actions.find(action => action.id === 'arrive').hint, /21 м/);
  assert.equal(perform(run, DF, 'arrive'), false);
  assert.equal(perform(run, DF, 'power'), true);
});

for (const direction of [1, -1]) {
  test(`position and speed agree at the hold and endpoint in direction ${direction}`, () => {
    const reverse = direction === -1;
    const endpoint = reverse ? 2540 : 2350;
    const phase = reverse ? 'drive3' : 'drive1';
    const legTask = reverse ? 'wire' : 'mirror';
    const role = reverse ? DR : DF;
    const run = atPhase(phase, endpoint - direction * 19, 200);
    Object.assign(run, { direction, speed: 15, notch: 3, activeCab: role });
    tickRun(run, 201);
    assert.equal(run.at, endpoint - direction * 17);
    assert.equal(run.speed, 0);
    assert.equal(perform(run, role, 'arrive'), false);
    run.seen[legTask] = true;
    for (let now = 210; now < 225; now++) tickRun(run, now);
    assert.equal(run.at, endpoint);
    assert.equal(viewRun(run, role).speed, 0);
    assert.equal(perform(run, role, 'arrive'), true);
  });
}
