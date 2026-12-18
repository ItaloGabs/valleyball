// Regras puras da partida: placar, sets, rodízio de saque e avaliação de timing.
export const TEAMS = Object.freeze(['blue', 'orange']);
export const otherTeam = (team) => (team === 'blue' ? 'orange' : 'blue');

// Os dois vídeos de referência terminam em 5 pontos (5×2 e 3×5).
export const DEFAULT_RULES = Object.freeze({ pointsPerSet: 5, setsToWin: 1, winBy: 2 });

export const GRADE_QUALITY = Object.freeze({ perfect: 1, great: 0.85, good: 0.65, poor: 0.35, miss: 0 });

export function createMatch(rules = {}) {
  return {
    rules: { ...DEFAULT_RULES, ...rules },
    score: { blue: 0, orange: 0 },
    sets: { blue: 0, orange: 0 },
    setNumber: 1,
    setHistory: [],
    serving: 'blue',
    setFirstServer: 'blue',
    serverIndex: { blue: 0, orange: 0 },
    hasServed: { blue: true, orange: false },
    winner: null,
  };
}

export function setWinner(score, rules) {
  for (const team of TEAMS) {
    const lead = score[team] - score[otherTeam(team)];
    if (score[team] >= rules.pointsPerSet && lead >= rules.winBy) return team;
  }
  return null;
}

// Devolve 'match' ou 'set' quando o próximo ponto de `team` fecha a partida/set.
export function pointStatus(match, team) {
  if (match.winner) return null;
  const next = { ...match.score, [team]: match.score[team] + 1 };
  if (setWinner(next, match.rules) !== team) return null;
  return match.sets[team] + 1 >= match.rules.setsToWin ? 'match' : 'set';
}

export function scorePoint(match, team) {
  if (match.winner || !TEAMS.includes(team)) return { match, setWon: null, matchWon: null };
  const next = structuredClone(match);
  next.score[team] += 1;
  if (next.serving !== team) {
    next.serving = team;
    if (next.hasServed[team]) next.serverIndex[team] = 1 - next.serverIndex[team];
  }

  const setWon = setWinner(next.score, next.rules);
  if (!setWon) {
    next.hasServed[next.serving] = true;
    return { match: next, setWon: null, matchWon: null };
  }

  next.sets[setWon] += 1;
  next.setHistory.push({ ...next.score });
  if (next.sets[setWon] >= next.rules.setsToWin) {
    next.winner = setWon;
    return { match: next, setWon, matchWon: setWon };
  }
  next.score = { blue: 0, orange: 0 };
  next.setNumber += 1;
  next.setFirstServer = otherTeam(next.setFirstServer);
  next.serving = next.setFirstServer;
  next.hasServed[next.serving] = true;
  return { match: next, setWon, matchWon: null };
}

// dt = instante do gesto menos o instante ideal de contato (segundos).
// Atrasos são menos tolerados que antecipações, porque a bola já passou.
export function gradeTiming(dt, leniency = 1) {
  const a = Math.abs(dt) / leniency;
  const d = dt / leniency;
  if (d < -0.42 || d > 0.25) return 'miss';
  if (a <= 0.07) return 'perfect';
  if (a <= 0.13) return 'great';
  if (d >= -0.26 && d <= 0.19) return 'good';
  return 'poor';
}
