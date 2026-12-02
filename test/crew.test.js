import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createGameServer } from '../server.js';

async function until(check) {
  const deadline = performance.now() + 3000;
  for (;;) {
    const result = check();
    if (result) return result;
    assert.ok(performance.now() < deadline, 'Timed out waiting for the next room snapshot');
    await delay(25);
  }
}

async function startServer(t, options) {
  const game = createGameServer(options);
  t.after(() => game.close());
  await new Promise(resolve => game.server.listen(0, '127.0.0.1', resolve));
  const url = `ws://127.0.0.1:${game.server.address().port}/play`;
  async function connect() {
    const socket = new WebSocket(url);
    const peer = { socket, send: payload => socket.send(JSON.stringify(payload)) };
    socket.on('message', raw => {
      const packet = JSON.parse(raw);
      if (packet.type === 'joined') Object.assign(peer, { id: packet.id, resume: packet.resume });
      if (packet.type === 'state') peer.state = packet.state;
      if (packet.type === 'error') peer.error = packet.message;
    });
    await once(socket, 'open');
    return peer;
  }
  return connect;
}

test('teammates receive walking position and heading; changing posts and leaving reset the avatar', async (t) => {
  const connect = await startServer(t);
  const host = await connect();
  host.send({ type: 'create' });
  const { code } = await until(() => host.state);
  const guest = await connect();
  guest.send({ type: 'join', code });
  await until(() => guest.state?.crew.length === 2);
  host.send({ type: 'start' });
  await until(() => guest.state?.status === 'playing');
  const avatar = () => host.state.crew.find(p => p.id === guest.id);
  guest.send({ type: 'pose', x: 0.52, z: 7.56, yaw: -0.53 });
  const pose = await until(() => avatar()?.pose);
  assert.equal(pose.x, 0.52);
  assert.equal(pose.z, 7.56);
  assert.ok(Math.abs(pose.yaw + 0.53) < 1e-8);
  guest.send({ type: 'pose', x: -0.07, z: 8.25, yaw: 3.3 });
  const walked = await until(() => avatar()?.pose?.z === 8.25 && avatar().pose);
  assert.equal(walked.x, -0.07);
  assert.ok(walked.yaw < -2.9);
  guest.send({ type: 'role', role: 'conductor-rear' });
  await until(() => avatar()?.role === 'conductor-rear');
  assert.equal(avatar().pose, null);
  guest.send({ type: 'leave' });
  await until(() => host.state.crew.length === 1);
  assert.equal(avatar(), undefined);
});

test('a player can reclaim a full crew post and keep the current run', async (t) => {
  const connect = await startServer(t);
  const host = await connect();
  host.send({ type: 'create' });
  const { code } = await until(() => host.state);
  const crew = [];
  for (let i = 0; i < 3; i++) {
    const peer = await connect();
    peer.send({ type: 'join', code });
    await until(() => peer.state?.crew.length === i + 2);
    crew.push(peer);
  }
  const original = crew[2];
  host.send({ type: 'start' });
  await until(() => host.state.status === 'playing');
  host.send({ type: 'act', id: 'test' });
  await until(() => original.state.nextTask === 'conductor-rear');
  const returning = await connect();
  returning.send({ type: 'resume', code, resume: original.resume });
  const state = await until(() => returning.state);
  assert.equal(returning.id, original.id);
  assert.notEqual(returning.resume, original.resume);
  assert.equal(state.crew.length, 4);
  assert.equal(state.crew.find(member => member.id === returning.id).role, 'conductor-rear');
  assert.equal(state.phase, 'check');
  returning.send({ type: 'act', id: 'count' });
  await until(() => host.state.journal.length === 1);
  assert.equal(host.state.host, host.id);
});

test('a solo reconnect keeps progress, but an explicit leave releases the run', async (t) => {
  const connect = await startServer(t);
  const original = await connect();
  original.send({ type: 'create', solo: true });
  const { code } = await until(() => original.state);
  original.send({ type: 'act', id: 'test' });
  await until(() => original.state.nextTask === 'conductor-rear');
  original.socket.close();
  await once(original.socket, 'close');
  const returning = await connect();
  returning.send({ type: 'resume', code, resume: original.resume });
  const state = await until(() => returning.state);
  assert.equal(state.solo, true);
  assert.equal(state.host, original.id);
  assert.equal(state.nextTask, 'conductor-rear');
  returning.send({ type: 'leave' });
  returning.socket.close();
  await once(returning.socket, 'close');
  const later = await connect();
  later.send({ type: 'resume', code, resume: returning.resume });
  assert.match(await until(() => later.error), /недоступен/);
});

test('a recovery record expires after the disconnect window', async (t) => {
  let now = 10;
  const connect = await startServer(t, { now: () => now });
  const host = await connect();
  host.send({ type: 'create' });
  const { code } = await until(() => host.state);
  const original = await connect();
  original.send({ type: 'join', code });
  await until(() => original.state);
  original.socket.close();
  await until(() => host.state.crew.length === 1);
  now += 61;
  const returning = await connect();
  returning.send({ type: 'resume', code, resume: original.resume });
  assert.match(await until(() => returning.error), /истёк/);
});
