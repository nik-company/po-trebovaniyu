import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createGameServer } from '../server.js';
import { ROLES } from '../route.js';

const game = createGameServer();
game.server.listen(0, '127.0.0.1');
await once(game.server, 'listening');
const clients = [];
const start = performance.now();
const stamp = () => `${((performance.now() - start) / 1000).toFixed(1)} s`;
const phases = [];
const acted = [];
async function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${game.server.address().port}/play`);
  const peer = { ws, send: payload => ws.send(JSON.stringify(payload)) };
  clients.push(peer);
  ws.on('message', raw => {
    const msg = JSON.parse(raw);
    if (msg.type === 'joined') peer.id = msg.id;
    if (msg.type === 'state') peer.state = msg.state;
    if (msg.type === 'error') peer.error = msg.message;
  });
  await once(ws, 'open');
  return peer;
}
async function until(check, timeout = 3000) {
  const deadline = performance.now() + timeout;
  while (!check()) {
    assert.ok(performance.now() < deadline, 'Timed out waiting for room state');
    await delay(40);
  }
}
try {
  const host = await client();
  host.send({ type: 'create', solo: false });
  await until(() => host.state?.status === 'lobby');
  for (let i = 1; i < 4; i++) {
    const peer = await client();
    peer.send({ type: 'join', code: host.state.code });
    await until(() => peer.state?.crew.length === i + 1);
  }
  assert.deepEqual(host.state.crew.map(x => x.role), ROLES);
  console.log(`${stamp()} | Four players in four distinct posts`);
  const extra = await client();
  extra.send({ type: 'join', code: host.state.code });
  await until(() => extra.error);
  assert.match(extra.error, /четыре поста/);
  extra.ws.close();
  host.send({ type: 'start' });
  await until(() => host.state?.status === 'playing');
  let crewSwap = false;
  while (host.state.status !== 'ending') {
    assert.ok(performance.now() - start < 1_200_000, 'Route exceeded 20 minutes');
    const { phase } = host.state;
    if (phases.at(-1) !== phase) {
      phases.push(phase);
      console.log(`${stamp()} | ${phase}`);
    }
    if (!crewSwap && phase === 'drive2' && host.state.phaseElapsed >= 50) {
      clients[3].ws.close();
      await until(() => host.state.crew.length === 3);
      const replacement = await client();
      replacement.send({ type: 'join', code: host.state.code });
      await until(() => replacement.state?.crew.length === 4);
      assert.equal(replacement.state.crew.at(-1).role, 'conductor-rear');
      crewSwap = true;
      console.log(`${stamp()} | Replaced a disconnected player without interrupting the route`);
    }
    for (const peer of clients) {
      const state = peer.state;
      if (!state || state.phase !== phase || peer.ws.readyState !== WebSocket.OPEN) continue;
      const act = state.actions.find(({ disabled, id }) => !disabled && id !== 'loop' &&
        (id !== 'brake' || (state.progress >= 0.9918 && !state.actions.find(action => action.id === 'arrive' && !action.disabled))) &&
        (id !== 'power' || state.progress < 0.9918));
      if (!act) continue;
      peer.send({ type: 'act', id: act.id });
      if (acted.at(-1) !== act.id) {
        acted.push(act.id);
        console.log(`${stamp()} | ${act.id} | ${state.speed} km/h`);
      }
      break;
    }
    await delay(220);
  }
  await until(() => clients.filter(peer => peer.ws.readyState === WebSocket.OPEN).every(peer => peer.state?.ending === 'dawn'));
  assert.deepEqual(phases, ['check', 'drive1', 'stop1', 'drive2', 'stop2', 'drive3', 'stop3']);
  assert.ok(crewSwap && acted.includes('handoff') && acted.includes('openF') && acted.includes('closeF'));
  assert.equal(host.state.activeCab, 'driver-rear');
  assert.ok(host.state.elapsed >= 900 && host.state.elapsed < 1200);
  console.log(`${stamp()} | PASS | ${host.state.elapsed} real seconds; all four clients agree on dawn`);
} finally {
  await game.close();
}
