import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const port = 47000 + Math.floor(Math.random() * 1000);
const base = `http://127.0.0.1:${port}`;
let server;

test.before(async () => {
  server = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], {
    env: { ...process.env, PORT: String(port), PUBLIC_URL: base, HTTPS: '0' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});

test.after(() => server?.kill());

function open(path) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const i = waiters.findIndex((w) => w.match(msg));
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else inbox.push(msg);
  });
  ws.next = (match = () => true) => {
    const i = inbox.findIndex(match);
    if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      waiters.push({ match, resolve });
      setTimeout(() => reject(new Error('timeout waiting for message')), 2000);
    });
  };
  ws.ready = new Promise((resolve) => ws.on('open', resolve));
  return ws;
}

test('the room relays phone input to the screen and screen messages to the phone', async () => {
  const room = await (await fetch(`${base}/api/rooms`, { method: 'POST' })).json();
  assert.match(room.id, /^[A-Z2-9]{4}$/);
  assert.equal(room.joinUrl, `${base}/phone?room=${room.id}`);
  assert.match(room.qr, /^data:image\/png;base64,/);

  const screen = open(`/ws?room=${room.id}&role=screen`);
  await screen.next((m) => m.type === 'hello');
  const phone = open(`/ws?room=${room.id}&role=controller`);
  const welcome = await phone.next((m) => m.type === 'welcome');
  assert.match(welcome.id, /^[a-z0-9]{10}$/);
  assert.deepEqual(await screen.next((m) => m.type === 'join'), { type: 'join', id: welcome.id });

  phone.send(JSON.stringify({ type: 'g', g: 'up', aim: 0.5 }));
  const relayed = await screen.next((m) => m.type === 'c');
  assert.equal(relayed.id, welcome.id);
  assert.deepEqual(relayed.msg, { type: 'g', g: 'up', aim: 0.5 });
  assert.equal(typeof relayed.lat, 'number');

  screen.send(JSON.stringify({ type: 'to', id: welcome.id, msg: { type: 'prompt', kind: 'receive', inMs: 400 } }));
  assert.deepEqual(await phone.next((m) => m.type === 'prompt'), { type: 'prompt', kind: 'receive', inMs: 400 });

  phone.close();
  assert.deepEqual(await screen.next((m) => m.type === 'leave'), { type: 'leave', id: welcome.id });
  screen.close();
});

test('a phone reconnecting with its id keeps its seat, and a fifth phone is refused', async () => {
  const room = await (await fetch(`${base}/api/rooms`, { method: 'POST' })).json();
  const screen = open(`/ws?room=${room.id}&role=screen`);
  await screen.next((m) => m.type === 'hello');
  const phones = [];
  for (let i = 0; i < 4; i += 1) {
    const phone = open(`/ws?room=${room.id}&role=controller`);
    phone.welcome = await phone.next((m) => m.type === 'welcome');
    phones.push(phone);
  }
  const fifth = open(`/ws?room=${room.id}&role=controller`);
  assert.equal((await fifth.next((m) => m.type === 'error')).code, 'full');

  const again = open(`/ws?room=${room.id}&role=controller&cid=${phones[0].welcome.id}`);
  assert.equal((await again.next((m) => m.type === 'welcome')).id, phones[0].welcome.id);
  for (const p of [...phones, again]) p.close();
  screen.close();
});

test('unknown rooms are rejected', async () => {
  const ws = open('/ws?room=ZZZZ&role=controller');
  assert.equal((await ws.next((m) => m.type === 'error')).code, 'room');
});
