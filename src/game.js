export const SIDES = Object.freeze(['blue', 'orange']);

export function createGame() {
  return {
    score: { blue: 0, orange: 0 },
    server: 'blue',
    rally: { hits: 0 },
    ball: { side: 'blue', lastAttack: null },
  };
}

export function registerContact(game, side, technique = 'bump') {
  if (!SIDES.includes(side) || game.ball.side !== side) return game;

  const hits = game.rally.hits + 1;
  const sendsOver = hits === 3;
  return {
    ...game,
    rally: { hits: sendsOver ? 0 : hits },
    ball: {
      ...game.ball,
      side: sendsOver ? (side === 'blue' ? 'orange' : 'blue') : side,
      lastAttack: technique,
    },
  };
}

export function awardPoint(game, side) {
  if (!SIDES.includes(side)) return game;
  return {
    ...game,
    score: { ...game.score, [side]: game.score[side] + 1 },
    server: side,
    rally: { hits: 0 },
    ball: { side, lastAttack: null },
  };
}
