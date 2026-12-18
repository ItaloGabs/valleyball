import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, scorePoint, pointStatus, gradeTiming } from '../public/game.js';

function play(match, sequence) {
  let m = match;
  for (const team of sequence) m = scorePoint(m, team).match;
  return m;
}

test('rally point: the scoring team takes the serve', () => {
  const { match } = scorePoint(createMatch(), 'orange');
  assert.deepEqual(match.score, { blue: 0, orange: 1 });
  assert.equal(match.serving, 'orange');
  assert.equal(match.serverIndex.orange, 0);
});

test('a team that wins the serve back rotates its server', () => {
  const m = play(createMatch(), ['orange', 'blue', 'orange']);
  assert.equal(m.serving, 'orange');
  assert.equal(m.serverIndex.blue, 1);
  assert.equal(m.serverIndex.orange, 1);
});

test('a set needs a two-point lead', () => {
  let m = createMatch({ pointsPerSet: 3, setsToWin: 2 });
  m = play(m, ['blue', 'blue', 'orange', 'orange', 'blue']);
  assert.equal(m.sets.blue, 0);
  assert.equal(pointStatus(m, 'blue'), 'set');
  const result = scorePoint(m, 'blue');
  assert.equal(result.setWon, 'blue');
  assert.deepEqual(result.match.score, { blue: 0, orange: 0 });
  assert.equal(result.match.setNumber, 2);
  assert.equal(result.match.serving, 'orange');
});

test('winning the required sets ends the match', () => {
  let m = createMatch({ pointsPerSet: 2, setsToWin: 2 });
  m = play(m, ['blue', 'blue']);
  assert.equal(pointStatus(m, 'blue'), null);
  m = play(m, ['blue']);
  assert.equal(pointStatus(m, 'blue'), 'match');
  const result = scorePoint(m, 'blue');
  assert.equal(result.matchWon, 'blue');
  assert.equal(result.match.winner, 'blue');
  assert.equal(scorePoint(result.match, 'orange').match, result.match);
});

test('timing grades are tighter for late swings', () => {
  assert.equal(gradeTiming(0), 'perfect');
  assert.equal(gradeTiming(-0.1), 'great');
  assert.equal(gradeTiming(-0.2), 'good');
  assert.equal(gradeTiming(-0.35), 'poor');
  assert.equal(gradeTiming(-0.5), 'miss');
  assert.equal(gradeTiming(0.22), 'poor');
  assert.equal(gradeTiming(0.3), 'miss');
  assert.equal(gradeTiming(0.15, 1.5), 'great');
});
