import test from 'node:test';
import assert from 'node:assert/strict';
import { SwingDetector } from '../public/motion.js';

// Celular em pé na mão: gravidade lida em +y.
function feed(detector, samples) {
  const swings = [];
  samples.forEach((lin, i) => {
    const t = i * 16;
    const aig = { x: lin.x, y: lin.y + 9.8, z: lin.z };
    const swing = detector.sample(aig, lin, t);
    if (swing) swings.push(swing);
  });
  return swings;
}

const still = (n) => Array.from({ length: n }, () => ({ x: 0.2, y: -0.1, z: 0.1 }));
const pulse = (axis, peak, n = 8) => Array.from({ length: n }, (_, i) => {
  const v = peak * Math.sin((Math.PI * (i + 1)) / (n + 1));
  return { x: axis === 'x' ? v : 0, y: axis === 'y' ? v : 0, z: axis === 'z' ? v : 0 };
});

test('holding the phone still never fires a swing', () => {
  assert.deepEqual(feed(new SwingDetector(), still(200)), []);
});

test('lifting the phone fires one upward swing at the acceleration peak', () => {
  const swings = feed(new SwingDetector(), [...still(30), ...pulse('y', 18), ...pulse('y', -12), ...still(30)]);
  assert.equal(swings.length, 1);
  assert.equal(swings[0].direction, 'up');
  assert.ok(swings[0].strength > 15);
  assert.ok(swings[0].t >= 30 * 16 && swings[0].t <= 38 * 16);
});

test('a downward hit is classified as down', () => {
  const swings = feed(new SwingDetector(), [...still(30), ...pulse('y', -20), ...still(30)]);
  assert.equal(swings.length, 1);
  assert.equal(swings[0].direction, 'down');
});

test('toss then hit (the serve motion) gives two separate swings', () => {
  const swings = feed(new SwingDetector(), [...still(20), ...pulse('y', 16), ...still(40), ...pulse('y', -22), ...still(20)]);
  assert.deepEqual(swings.map((s) => s.direction), ['up', 'down']);
});

test('sensitivity threshold filters gentle movements', () => {
  const gentle = [...still(20), ...pulse('z', 9), ...still(20)];
  assert.equal(feed(new SwingDetector({ threshold: 14 }), gentle).length, 0);
  assert.equal(feed(new SwingDetector({ threshold: 7 }), gentle).length, 1);
});

test('raise to jump and then a short slap in the air counts as two strokes', () => {
  // levanta (com a freada natural do braço), segura um instante e dá a batida curta
  const samples = [...still(20), ...pulse('y', 18), ...pulse('y', -11, 6), ...still(6), ...pulse('z', -13, 6), ...still(20)];
  const swings = feed(new SwingDetector(), samples);
  assert.equal(swings.length, 2);
  assert.equal(swings[0].direction, 'up');
});

test('the braking right after a raise is not taken as a second stroke', () => {
  const swings = feed(new SwingDetector(), [...still(20), ...pulse('y', 18), ...pulse('y', -14, 8), ...still(40)]);
  assert.equal(swings.length, 1);
});

test('a fluid raise-and-slap without any pause still counts after a short moment', () => {
  // sem paradinha: a batida acontece ~0,35 s depois do pico do levantamento
  const samples = [...still(20), ...pulse('y', 18), ...pulse('y', -9, 6), ...Array.from({ length: 12 }, () => ({ x: 6, y: 0, z: 0 })), ...pulse("z", -16, 6), ...still(20)];
  const swings = feed(new SwingDetector(), samples);
  assert.equal(swings.length, 2);
});

test('a short raise from a half-lifted arm counts when a raise is expected (lower threshold)', () => {
  // braço já a ~60°: o levantamento é curto e a aceleração fica em ~7 m/s²
  const short = [...still(20), ...pulse('y', 7, 6), ...still(20)];
  assert.equal(feed(new SwingDetector(), short).length, 0);
  assert.equal(feed(new SwingDetector({ threshold: 10 * 0.6 }), short).length, 1);
});

test('the gyroscope alone catches a raise that barely accelerates', () => {
  const detector = new SwingDetector();
  const swings = [];
  // aceleração fraca (4 m/s²) mas o celular gira 260°/s ao levantar o braço
  [...still(20), ...pulse('y', 4, 8), ...still(20)].forEach((lin, i) => {
    const spinning = i >= 20 && i < 28 ? 260 * Math.sin((Math.PI * (i - 19)) / 9) : 2;
    const swing = detector.sample({ x: lin.x, y: lin.y + 9.8, z: lin.z }, lin, i * 16, { alpha: 0, beta: spinning, gamma: 0 });
    if (swing) swings.push(swing);
  });
  assert.equal(swings.length, 1);
  assert.equal(swings[0].direction, 'up');
});
