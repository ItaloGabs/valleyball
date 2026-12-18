import test from 'node:test';
import assert from 'node:assert/strict';
import { VolleySim, COURT, REACH_RADIUS, clearNetTime, launchVelocity, descendTime, flightPos } from '../public/sim.js';

const DT = 1 / 60;

function runUntil(sim, predicate, maxSeconds = 60) {
  const events = [];
  for (let t = 0; t < maxSeconds; t += DT) {
    sim.update(DT);
    events.push(...sim.drainEvents());
    if (predicate(sim, events)) return events;
  }
  throw new Error('condition not reached');
}

test('cross-court shots are lifted until they clear the net', () => {
  const p0 = { x: 0, y: 2.9, z: 8.9 };
  const p1 = { x: 0, y: COURT.ballR, z: -6 };
  const T = clearNetTime(p0, p1, 0.6);
  const v = launchVelocity(p0, p1, T);
  const tn = -p0.z / v.z;
  assert.ok(p0.y + v.y * tn + 0.5 * COURT.g * tn * tn >= COURT.netH + 0.3);
  assert.ok(descendTime({ p0, v, t0: 0 }, COURT.ballR) > tn);
});

test('a CPU-only match is played to completion', () => {
  const sim = new VolleySim({ rules: { pointsPerSet: 5, setsToWin: 1 }, seed: 7 });
  sim.start();
  const events = runUntil(sim, (s) => s.phase === 'over', 900);
  const points = events.filter((e) => e.type === 'point');
  assert.ok(sim.match.winner);
  assert.equal(points.length, sim.match.setHistory[0].blue + sim.match.setHistory[0].orange);
  assert.ok(events.some((e) => e.type === 'contact' && e.kind === 'spike'));
});

test('a human who never swings lets an in-bounds serve drop for an ace', () => {
  let aces = 0;
  for (let seed = 1; seed < 12; seed += 1) {
    const sim = new VolleySim({ seed, isHuman: (team) => team === 'orange' });
    sim.start();
    const events = runUntil(sim, (s, ev) => ev.some((e) => e.type === 'point'));
    const point = events.find((e) => e.type === 'point');
    assert.ok(!events.some((e) => e.type === 'contact' && e.team === 'orange' && e.grade !== 'miss'));
    if (point.reason === 'ace') { assert.equal(point.team, 'blue'); aces += 1; }
    else assert.equal(point.team, 'orange');
  }
  assert.ok(aces > 0);
});

test('a perfectly timed human receive continues the rally to a set', () => {
  for (let seed = 1; seed < 40; seed += 1) {
    const sim = new VolleySim({ seed, isHuman: (team) => team === 'orange' });
    sim.start();
    let prompt;
    const events = [];
    for (let t = 0; t < 10 && !prompt; t += DT) {
      sim.update(DT);
      const batch = sim.drainEvents();
      events.push(...batch);
      prompt = batch.find((e) => e.type === 'prompt' && e.kind === 'receive' && e.team === 'orange');
      if (events.some((e) => e.type === 'point')) break;
    }
    if (!prompt) continue;
    while (sim.time < prompt.tc - 0.01) sim.update(DT);
    assert.equal(sim.input('orange', null, 'up', prompt.tc), 'receive');
    const after = runUntil(sim, (s, ev) => ev.some((e) => e.type === 'contact'), 3);
    const contact = after.find((e) => e.type === 'contact');
    assert.equal(contact.grade, 'perfect');
    assert.equal(sim.pending?.kind, 'set');
    return;
  }
  assert.fail('no serve landed in bounds for the tested seeds');
});

test('the human server must toss before the serve is struck', () => {
  const sim = new VolleySim({ seed: 11, isHuman: (team) => team === 'blue' });
  sim.start();
  for (let i = 0; i < 120; i += 1) sim.update(DT);
  assert.equal(sim.phase, 'serve');
  assert.equal(sim.input('blue', null, 'up'), 'toss');
  assert.equal(sim.pending.kind, 'serveHit');
  const tc = sim.pending.tc;
  assert.equal(sim.input('blue', null, 'down', tc - 0.02), 'serveHit');
  const events = runUntil(sim, (s, ev) => ev.some((e) => e.type === 'contact'), 2);
  assert.equal(events.find((e) => e.type === 'contact').grade, 'perfect');
});

test('with the stick, a receiver far from the ball misses even with perfect timing', () => {
  for (let seed = 1; seed < 40; seed += 1) {
    const sim = new VolleySim({ seed, isHuman: (team) => team === 'orange' });
    sim.start();
    let prompt;
    for (let t = 0; t < 10 && !prompt; t += DT) {
      sim.update(DT);
      prompt = sim.drainEvents().find((e) => e.type === 'prompt' && e.kind === 'receive' && e.team === 'orange');
    }
    if (!prompt) continue;
    const receiver = sim.players.find((p) => p.id === prompt.player);
    receiver.manual = { x: 0, z: 0 };
    receiver.x = receiver.x > 0 ? -3.5 : 3.5;
    while (sim.time < prompt.tc - 0.01) sim.update(DT);
    sim.input('orange', null, 'up', prompt.tc);
    const events = runUntil(sim, (s, ev) => ev.some((e) => e.type === 'contact'), 3);
    const contact = events.find((e) => e.type === 'contact');
    assert.equal(contact.grade, 'miss');
    assert.equal(contact.far, true);
    return;
  }
  assert.fail('no receive prompt found');
});

test('a manual player moves only with the stick and stays on its own side', () => {
  const sim = new VolleySim({ seed: 2 });
  sim.start();
  const p = sim.player('orange', 0);
  p.manual = { x: 0, z: 1 };
  for (let i = 0; i < 300; i += 1) sim.update(DT);
  assert.ok(p.z < 0 && p.z >= -0.36, `z=${p.z}`);
  p.manual = { x: 0, z: 0 };
  const x = p.x;
  sim.update(DT);
  assert.equal(p.x, x);
});

// Prepara um saque do azul que cai dentro da quadra rosa, com o rosa 0 no stick.
function incomingServe(setup) {
  for (let seed = 1; seed < 60; seed += 1) {
    const sim = new VolleySim({ seed, isHuman: (team, idx) => team === 'orange' && idx === 0 });
    sim.player('orange', 0).manual = { x: 0, z: 0 };
    sim.start();
    setup?.(sim);
    let prompt;
    for (let t = 0; t < 10 && !prompt; t += DT) {
      sim.update(DT);
      prompt = sim.drainEvents().find((e) => e.type === 'prompt' && e.kind === 'receive' && e.team === 'orange');
    }
    if (prompt) return { sim, prompt };
  }
  throw new Error('no incoming serve');
}

function receiveAt(distance) {
  const { sim, prompt } = incomingServe();
  const me = sim.players.find((p) => p.id === prompt.player);
  const cp = flightPos(sim.ball.flight, prompt.tc);
  me.x = cp.x + distance;
  me.z = cp.z;
  while (sim.time < prompt.tc - 0.01) sim.update(DT);
  sim.input('orange', 0, 'up', prompt.tc);
  return runUntil(sim, (s, ev) => ev.some((e) => e.type === 'contact'), 3).find((e) => e.type === 'contact');
}

test('anywhere inside the floor circle counts as a full-quality touch', () => {
  assert.equal(receiveAt(REACH_RADIUS * 0.95).grade, 'perfect');
});

test('just outside the circle still touches but with a lower grade; far away misses', () => {
  assert.equal(receiveAt(REACH_RADIUS + 0.2).grade, 'perfect', 'encostando o corpo na linha ainda vale inteiro');
  assert.equal(receiveAt(REACH_RADIUS + 0.5).grade, 'great');
  const far = receiveAt(REACH_RADIUS + 1.5);
  assert.equal(far.grade, 'miss');
  assert.equal(far.far, true);
});

test('the stick player claims the incoming ball even when the CPU partner is closer', () => {
  const { prompt } = incomingServe((sim) => {
    const cpu = sim.player('orange', 1);
    const me = sim.player('orange', 0);
    sim.update(DT);
    me.x = -3.5; me.z = -6.5;
    cpu.x = 0; cpu.z = -4.5;
  });
  assert.equal(prompt.player, 'orange0');
});

test('the stick server slides only sideways along the baseline, inside the court width', () => {
  const sim = new VolleySim({ seed: 5, isHuman: (team, idx) => team === 'blue' && idx === 0 });
  const me = sim.player('blue', 0);
  sim.start();
  assert.equal(sim.pending.player, me);
  const z = me.z;
  me.manual = { x: 1, z: -1 };
  for (let i = 0; i < 120; i += 1) sim.update(DT);
  assert.equal(sim.phase, 'serve');
  assert.equal(me.z, z);
  assert.ok(Math.abs(me.x - (COURT.halfW - 0.3)) < 1e-9, `x=${me.x}`);
  me.manual = { x: -1, z: 0 };
  for (let i = 0; i < 240; i += 1) sim.update(DT);
  assert.ok(Math.abs(me.x + COURT.halfW - 0.3) < 1e-9, `x=${me.x}`);
  assert.equal(sim.input('blue', 0, 'up'), 'toss');
  const x = me.x;
  me.manual = { x: 1, z: 0 };
  sim.update(DT);
  assert.equal(me.x, x);
});

// Leva o rally até a cortada do jogador azul 0 (humano); devolve o pedido de cortada.
function humanSpikePrompt() {
  for (let seed = 1; seed < 200; seed += 1) {
    const sim = new VolleySim({ seed, isHuman: (team, idx) => team === 'blue' && idx === 0 });
    sim.start();
    for (let t = 0; t < 40; t += DT) {
      if (sim.pending?.kind === 'toss' && sim.pending.player.team === 'blue') sim.input('blue', sim.pending.player.idx, 'up');
      sim.update(DT);
      for (const e of sim.drainEvents()) {
        if (e.type === 'prompt' && e.player === 'blue0' && e.kind !== 'spike' && e.tc != null) {
          // o humano acerta tudo antes da cortada
          while (sim.time < e.tc - 0.01) sim.update(DT);
          sim.input('blue', 0, e.kind === 'serveHit' ? 'down' : 'up', e.tc);
        }
        if (e.type === 'prompt' && e.player === 'blue0' && e.kind === 'spike') return { sim, prompt: e };
      }
      if (sim.phase === 'dead') break;
    }
  }
  throw new Error('no human spike found');
}

function spikeWith(jumpOffset, hit = 'down') {
  const { sim, prompt } = humanSpikePrompt();
  const me = sim.player('blue', 0);
  assert.equal(me.jump, null, 'o humano não pula sozinho');
  if (jumpOffset != null) {
    const jumpAt = prompt.tc - 0.45 + jumpOffset;
    while (sim.time < jumpAt) sim.update(DT);
    assert.equal(sim.input('blue', 0, 'up', jumpAt), 'jump');
    assert.ok(me.jump);
  }
  while (sim.time < prompt.tc - 0.01) sim.update(DT);
  sim.input('blue', 0, hit, prompt.tc);
  const events = runUntil(sim, (s, ev) => ev.some((e) => e.type === 'contact'), 3);
  return { contact: events.find((e) => e.type === 'contact'), flight: sim.ball.flight };
}

test('human spike: raise to jump on time, swing down to hit = perfect spike', () => {
  const { contact, flight } = spikeWith(0);
  assert.equal(contact.grade, 'perfect');
  assert.equal(contact.gesture, 'down');
  assert.ok(['spike', 'stuff', 'net'].includes(flight.kind));
});

test('human spike: jumping far too early misses the ball', () => {
  assert.equal(spikeWith(-0.6).contact.grade, 'miss');
});

test('human spike: hitting without jumping sends a weak free ball', () => {
  const { contact, flight } = spikeWith(null);
  assert.equal(contact.gesture, 'up');
  assert.equal(flight.kind, 'free');
});

test('a struck serve always lands in the other court, even with poor timing', () => {
  let served = 0;
  for (let seed = 1; seed < 40; seed += 1) {
    const sim = new VolleySim({ seed, isHuman: (team) => team === 'blue' });
    sim.start();
    sim.input('blue', null, 'up');
    const tc = sim.pending.tc;
    // batidas bem fora de hora (cedo e tarde) ainda passam
    const at = tc + (seed % 2 ? -0.5 : 0.32);
    sim.input('blue', null, 'down', at);
    const events = runUntil(sim, (s, ev) => ev.some((e) => e.type === 'contact' && e.kind === 'serveHit'), 3);
    const hit = events.find((e) => e.type === 'contact' && e.kind === 'serveHit');
    assert.notEqual(hit.grade, 'miss', `seed ${seed}`);
    assert.ok(['serve', 'jump-serve'].includes(sim.ball.flight.kind), `seed ${seed}: ${sim.ball.flight.kind}`);
    const land = flightPos(sim.ball.flight, descendTime(sim.ball.flight, COURT.ballR));
    assert.ok(land.z < 0 && Math.abs(land.z) <= COURT.halfL && Math.abs(land.x) <= COURT.halfW, `seed ${seed}: caiu em ${land.x.toFixed(1)}, ${land.z.toFixed(1)}`);
    served += 1;
  }
  assert.equal(served, 39);
});

test('side-to-side stick (video style): the athlete still runs to the ball by itself', () => {
  let sim;
  let me;
  let prompt;
  for (let seed = 1; seed < 60 && !prompt; seed += 1) {
    sim = new VolleySim({ seed, isHuman: (team, idx) => team === 'orange' && idx === 0 });
    me = sim.player('orange', 0);
    me.lateral = 0;
    sim.start();
    for (let t = 0; t < 10 && !prompt; t += DT) {
      sim.update(DT);
      prompt = sim.drainEvents().find((e) => e.type === 'prompt' && e.kind === 'receive' && e.player === 'orange0');
    }
  }
  assert.ok(prompt, 'a bola veio para o jogador');
  // mesmo empurrando o stick para o lado, o automático leva até a bola
  me.lateral = 1;
  while (sim.time < prompt.tc - 0.01) sim.update(DT);
  const cp = flightPos(sim.ball.flight, prompt.tc);
  assert.ok(Math.hypot(me.x - cp.x, me.z - (cp.z - 0.35)) < 0.6, 'chegou na bola');
  sim.input('orange', 0, 'up', prompt.tc);
  const contact = runUntil(sim, (s, ev) => ev.some((e) => e.type === 'contact'), 3).find((e) => e.type === 'contact');
  assert.equal(contact.grade, 'perfect');
});

test('side-to-side stick moves the athlete only sideways while waiting', () => {
  const sim = new VolleySim({ seed: 8, isHuman: (team, idx) => team === 'orange' && idx === 1 });
  const me = sim.player('orange', 1);
  me.lateral = 0;
  sim.start();
  for (let i = 0; i < 30; i += 1) sim.update(DT);
  const z = me.z;
  const x = me.x;
  me.lateral = -1;
  for (let i = 0; i < 30; i += 1) sim.update(DT);
  assert.ok(me.x < x - 1, `andou para o lado: ${x.toFixed(2)} → ${me.x.toFixed(2)}`);
  assert.ok(Math.abs(me.z - z) < 0.05, 'não andou para frente/trás');
});

// Tutorial: o aluno (azul 0) acerta cada exercício na hora certa e nunca sai ponto.
function playDrill(kind, swing = true) {
  const sim = new VolleySim({ seed: 3, isHuman: (team, idx) => team === 'blue' && idx === 0 });
  const student = sim.player('blue', 0);
  sim.drill(kind, student, 0.5);
  const results = [];
  for (let t = 0; t < 40 && results.length < 3; t += DT) {
    sim.update(DT);
    const pend = sim.pending;
    if (swing && pend?.player === student && !pend.input) {
      if (pend.kind === 'toss') sim.input('blue', 0, 'up');
      else if (pend.kind === 'spike' && pend.jumpedAt == null && sim.time >= pend.tc - 0.45) sim.input('blue', 0, 'up');
      else if (pend.kind !== 'spike' && sim.time >= pend.tc) sim.input('blue', 0, 'up');
      else if (pend.kind === 'spike' && pend.jumpedAt != null && sim.time >= pend.tc) sim.input('blue', 0, 'down');
    }
    if (swing && sim.block?.player === student && !sim.block.input && sim.time >= sim.block.tc - 0.2) sim.input('blue', 0, 'up');
    for (const ev of sim.drainEvents()) {
      assert.notEqual(ev.type, 'point');
      if (ev.type === 'drill') results.push(ev.ok);
    }
  }
  return results;
}

for (const kind of ['receive', 'set', 'spike', 'serve']) {
  test(`tutorial drill "${kind}": timed swings count, the ball keeps coming back`, () => {
    assert.deepEqual(playDrill(kind), [true, true, true]);
  });
}

test('tutorial drill "block": the rival always attacks into the student at the net', () => {
  const results = playDrill('block');
  assert.equal(results.length, 3);
  assert.ok(results.filter(Boolean).length >= 2);
});

test('tutorial drill: not swinging counts as a miss and the drill repeats', () => {
  assert.deepEqual(playDrill('receive', false), [false, false, false]);
});
