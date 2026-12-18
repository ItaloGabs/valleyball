// Simulação do rally 2x2: bola balística, contatos com janela de timing,
// movimento automático dos atletas e CPU. Não depende de Three.js.
import { TEAMS, otherTeam, createMatch, scorePoint, pointStatus, gradeTiming, GRADE_QUALITY } from './game.js';

// Gravidade mais leve que a real: a bola "flutua" como no jogo de referência.
// Bola grande como a do jogo de referência (do tamanho da cabeça dos atletas).
export const COURT = Object.freeze({ halfW: 4, halfL: 8, netH: 2.35, ballR: 0.21, g: -10 });
export const sideOf = (team) => (team === 'blue' ? 1 : -1);

const CONTACT_HEIGHT = { receive: 0.85, set: 2.25, spike: 3.05, serveHit: 2.95 };
const LATE_LIMIT = 0.25;
// No jogo de referência o saque não tem barra de força: lançou e bateu, passa.
// A janela de batida do saque é bem mais folgada que a dos outros toques.
const SERVE_LENIENCY = 1.7;
// Movimento pelo stick: velocidade, área permitida e alcance até a bola no contato.
const STICK_SPEED = 4.5;
// Dentro do círculo marcado no chão (REACH_RADIUS) o toque vale inteiro; na beirada
// (até REACH) vale com nota menor; mais longe, erra.
export const REACH_RADIUS = 1.0;
// o atleta tem corpo: encostar na linha do círculo já conta como dentro
export const BODY_RADIUS = 0.3;
export const FULL_REACH = REACH_RADIUS + BODY_RADIUS;
const REACH = { receive: 1.7, set: 1.6, spike: 1.6 };
// a bola que vem para o time é do jogador de celular se ele estiver até esta distância
const HUMAN_CLAIM = 5;
const DOWNGRADE = { perfect: 'great', great: 'good', good: 'poor', poor: 'poor' };
const EARLY_LIMIT = 0.6;
export const DIFFICULTY = Object.freeze({
  easy: { sigma: 0.15, miss: 0.12, block: 0.45, reach: 0.85 },
  normal: { sigma: 0.09, miss: 0.06, block: 0.65, reach: 1 },
  hard: { sigma: 0.05, miss: 0.025, block: 0.85, reach: 1.15 },
});
// Tempos de voo medidos no vídeo oficial (saque ~1,5 s, passe/levantamento ~1,2 s, cortada ~1,0 s).
// tempos medidos no vídeo de referência: cortada ~0,6–0,9 s, saque ~1,6 s, passe ~2,2 s, levantamento ~1,5 s
const SPIKE_TIME = { perfect: 0.8, great: 0.9, good: 1.0, poor: 1.15 };
const PASS_TIME = 2.2;
const SET_TIME = 1.5;
const SERVE_TIME = { perfect: 1.3, great: 1.45, good: 1.6, poor: 1.75 };
const DIG_PENALTY = { perfect: 0.4, great: 0.24, good: 0.1 };
const STUFF_CHANCE = { perfect: 0.42, great: 0.28, good: 0.14, poor: 0.04 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function launchVelocity(p0, p1, T, g = COURT.g) {
  return { x: (p1.x - p0.x) / T, y: (p1.y - p0.y) / T - 0.5 * g * T, z: (p1.z - p0.z) / T };
}

export function flightPos(f, t, g = COURT.g) {
  const dt = t - f.t0;
  return { x: f.p0.x + f.v.x * dt, y: f.p0.y + f.v.y * dt + 0.5 * g * dt * dt, z: f.p0.z + f.v.z * dt };
}

export function flightVel(f, t, g = COURT.g) {
  return { x: f.v.x, y: f.v.y + g * (t - f.t0), z: f.v.z };
}

// Instante absoluto em que a bola desce até a altura h (raiz posterior).
export function descendTime(f, h, g = COURT.g) {
  const a = 0.5 * g;
  const b = f.v.y;
  const c = f.p0.y - h;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  return f.t0 + (-b - Math.sqrt(disc)) / (2 * a);
}

export function inBounds(p, margin = 0.06) {
  return Math.abs(p.x) <= COURT.halfW + margin && Math.abs(p.z) <= COURT.halfL + margin;
}

// Aumenta o tempo de voo até a bola passar acima da rede com folga.
export function clearNetTime(p0, p1, T, g = COURT.g) {
  for (let i = 0; i < 40; i += 1) {
    const v = launchVelocity(p0, p1, T, g);
    const tn = v.z === 0 ? -1 : -p0.z / v.z;
    if (tn <= 0 || tn >= T) return T;
    if (p0.y + v.y * tn + 0.5 * g * tn * tn >= COURT.netH + 0.32) return T;
    T += 0.04;
  }
  return T;
}

export function jumpHeight(player, time) {
  const j = player.jump;
  if (!j) return 0;
  const u = (time - j.t0) / j.dur;
  if (u <= 0 || u >= 1) return 0;
  return 4 * j.h * u * (1 - u);
}

function emptyStats() {
  return { points: 0, kills: 0, aces: 0, blocks: 0, perfects: 0, contacts: 0, errors: 0 };
}

export class VolleySim {
  constructor({ rules, difficulty = 'normal', seed = Date.now(), isHuman = () => false, leniency = 1 } = {}) {
    this.match = createMatch(rules);
    this.rng = mulberry32(seed);
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;
    this.isHuman = isHuman;
    this.leniency = leniency;
    this.time = 0;
    this.events = [];
    this.players = [];
    for (const team of TEAMS) {
      for (const idx of [0, 1]) {
        this.players.push({
          id: `${team}${idx}`, team, idx, x: 0, z: 0, tx: 0, tz: 0, speed: 0, speedCap: 6,
          anim: null, jump: null, swingAt: null, approach: null, stats: emptyStats(),
        });
      }
    }
    this.ball = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, flight: null, holder: null };
    this.pending = null;
    this.block = null;
    this.phase = 'idle';
    this.phaseUntil = 0;
    this.touchTeam = null;
    this.lastContact = null;
    this.rallyTouches = 0;
    // tutorial (como o "Como jogar" do jogo de referência): um exercício por vez, sem placar
    this.drillKind = null;
    this.student = null;
    this.drillHold = false;
    this.drillLaunch = false;
  }

  player(team, idx) { return this.players.find((p) => p.team === team && p.idx === idx); }
  teammate(p) { return this.player(p.team, 1 - p.idx); }
  emit(type, data = {}) { this.events.push({ type, time: this.time, ...data }); }
  drainEvents() { const out = this.events; this.events = []; return out; }
  rand(lo = 0, hi = 1) { return lo + (hi - lo) * this.rng(); }
  gauss() { return (this.rng() + this.rng() + this.rng() - 1.5) * 1.41; }

  start() {
    this.setupServe();
  }

  setupServe() {
    const team = this.match.serving;
    const s = sideOf(team);
    const server = this.player(team, this.match.serverIndex[team]);
    const partner = this.teammate(server);
    const receivers = this.players.filter((p) => p.team !== team);
    const place = (p, x, z) => { p.x = p.tx = x; p.z = p.tz = z; p.speed = 0; p.anim = null; p.nextAnim = null; p.jump = null; p.swingAt = null; p.approach = null; p.offset = 0; };
    const serveX = server.idx === 0 ? 1.6 : -1.6;
    place(server, serveX * s, s * (COURT.halfL + 0.9));
    place(partner, -serveX * s * 0.7, s * 1.3);
    receivers.forEach((p) => place(p, (p.idx === 0 ? 1.9 : -1.9) * -s, -s * 5.2));
    this.ball.flight = null;
    this.ball.holder = server.id;
    server.anim = { name: 'hold', t0: this.time, dur: 1e6 };
    this.pending = { kind: 'toss', player: server, tc: null, input: null, autoAt: this.time + 14 };
    this.block = null;
    this.touchTeam = null;
    this.lastContact = null;
    this.rallyTouches = 0;
    this.phase = 'serve';
    if (!this.isHuman(server.team, server.idx)) this.pending.autoAt = this.time + this.rand(1.2, 1.9);
    this.emit('serve-ready', { team, player: server.id, status: { blue: pointStatus(this.match, 'blue'), orange: pointStatus(this.match, 'orange') } });
    this.emit('prompt', { player: server.id, team, idx: server.idx, kind: 'toss', tc: null });
  }

  // Gesto do jogador: 'up' (receber/levantar/bloquear/lançar), 'down' (atacar), 'tap' (largada).
  input(team, idx, gesture = 'up', at = this.time, aim = 0) {
    if (this.phase !== 'serve' && this.phase !== 'rally') return null;
    const matches = (slot) => slot && slot.player.team === team && (idx == null || slot.player.idx === idx) && !slot.input;
    const pend = this.pending;
    if (matches(pend)) {
      if (pend.kind === 'toss') { this.toss(); return 'toss'; }
      // cortada de quem joga pelo celular: levantar = pular (o pulo chega no alto em ~0,45 s)
      if (pend.kind === 'spike' && gesture === 'up' && pend.jumpedAt == null && this.isHuman(pend.player.team, pend.player.idx)) {
        if (at < pend.tc - 1.2) return null;
        const p = pend.player;
        pend.jumpedAt = at;
        p.jump = { t0: at, dur: 0.9, h: pend.jumpH ?? 0.9 };
        p.anim = { name: 'spike', t0: at - 0.1, dur: 1.15 };
        this.emit('jump', { player: p.id, team: p.team });
        return 'jump';
      }
      if (at >= pend.tc - EARLY_LIMIT) {
        pend.input = { at, gesture, aim: clamp(aim, -1, 1) };
        this.startSwing(pend.player, pend.kind, at, pend.tc);
        return pend.kind;
      }
      return null;
    }
    if (matches(this.block) && at >= this.block.tc - EARLY_LIMIT - 0.1) {
      this.block.input = { at, gesture, aim: clamp(aim, -1, 1) };
      this.startBlockJump(this.block.player, at);
      return 'block';
    }
    return null;
  }

  // Animação do toque. A da CPU é marcada antes (o momento da batida já é sabido)
  // e entra no lugar da atual só quando chega a hora.
  startSwing(p, kind, at, tc, dig = Math.hypot(p.tx - p.x, p.tz - p.z) > 1.4) {
    if (kind === 'spike') { p.swingAt = at; if (!p.jump) this.playAnim(p, { name: 'set', t0: at - 0.15, dur: 0.6 }); }
    else if (kind === 'receive') this.playAnim(p, { name: dig ? 'dig' : 'bump', t0: Math.min(at, tc) - 0.25, dur: 0.95 });
    else if (kind === 'set') this.playAnim(p, { name: 'set', t0: Math.min(at, tc) - 0.15, dur: 0.7 });
    else if (kind === 'serveHit') this.playAnim(p, { name: 'serve', t0: Math.min(at, tc) - 0.12, dur: 0.75 });
  }

  playAnim(p, anim) {
    if (anim.t0 > this.time) p.nextAnim = anim;
    else { p.anim = anim; p.nextAnim = null; }
  }

  startBlockJump(p, at) {
    p.anim = { name: 'block', t0: at - 0.05, dur: 0.85 };
    p.jump = { t0: at - 0.05, dur: 0.8, h: 0.75 };
  }

  cpuInput(slot, kind, needSpeed = 0) {
    const last = this.lastContact;
    const spikeHeat = kind === 'receive' && last?.kind === 'spike' ? (DIG_PENALTY[last.grade] || 0) / this.diff.reach : 0;
    const late = this.rng() < this.diff.miss + spikeHeat + clamp((needSpeed - 7) / (9 * this.diff.reach), 0, 0.55);
    const at = late ? slot.tc + 0.7 : slot.tc + this.gauss() * this.diff.sigma;
    let gesture = 'up';
    if (kind === 'spike') gesture = this.rng() < 0.16 ? 'tap' : 'down';
    if (kind === 'serveHit') gesture = 'down';
    return { at, gesture, aim: this.rand(-1, 1), cpu: true };
  }

  setPending(kind, player, tc) {
    // no tutorial, depois do exercício a bola só termina o voo (ninguém mais joga)
    if (this.drillHold) { this.pending = null; return; }
    this.pending = { kind, player, tc, input: null };
    const reach = Math.hypot(player.tx - player.x, player.tz - player.z);
    const left = Math.max(0.15, tc - this.time - 0.05);
    player.speedCap = clamp(reach / left, 5.5, 13 * this.diff.reach);
    if (!this.isHuman(player.team, player.idx)) {
      this.pending.input = this.cpuInput(this.pending, kind, reach / left);
      this.startSwing(player, kind, this.pending.input.at, tc, reach / left > 5.5 || this.lastContact?.kind === 'spike');
    }
    this.emit('prompt', { player: player.id, team: player.team, idx: player.idx, kind, tc });
  }

  toss() {
    const p = this.pending.player;
    const s = sideOf(p.team);
    const p0 = { x: p.x, y: 1.5, z: p.z - s * 0.3 };
    this.ball.holder = null;
    this.ball.flight = { p0, v: { x: s * 0.2, y: 6.6, z: -s * 0.08 }, t0: this.time, kind: 'toss' };
    const tc = descendTime(this.ball.flight, CONTACT_HEIGHT.serveHit);
    p.anim = { name: 'toss', t0: this.time, dur: tc - this.time + 0.5, tc };
    p.nextAnim = null;
    p.jump = { t0: tc - 0.4, dur: 0.8, h: 0.8 };
    this.phase = 'rally';
    this.emit('toss', { player: p.id });
    this.setPending('serveHit', p, tc);
  }

  movePlayers(dt) {
    for (const p of this.players) {
      if (p.nextAnim && this.time >= p.nextAnim.t0) { p.anim = p.nextAnim; p.nextAnim = null; }
      // p.manual = vetor do stick no mundo (null = movimento automático)
      if (p.manual) {
        const airborne = jumpHeight(p, this.time) > 0.05;
        const s = sideOf(p.team);
        const serving = this.phase === 'serve' && this.pending?.player === p;
        const tossed = this.pending?.player === p && this.pending.kind === 'serveHit';
        if (serving) {
          // antes de lançar a bola: só para os lados, dentro da largura da quadra
          p.x = clamp(p.x + p.manual.x * STICK_SPEED * dt, -COURT.halfW + 0.3, COURT.halfW - 0.3);
          p.speed = Math.abs(p.manual.x) * STICK_SPEED;
        } else {
          const speed = tossed ? 0 : airborne ? 1.5 : STICK_SPEED;
          p.x = clamp(p.x + p.manual.x * speed * dt, -COURT.halfW - 1.2, COURT.halfW + 1.2);
          p.z = s * clamp(s * (p.z + p.manual.z * speed * dt), 0.35, COURT.halfL + 2.5);
          p.speed = Math.min(1, Math.hypot(p.manual.x, p.manual.z)) * speed;
        }
        p.tx = p.x; p.tz = p.z; p.approach = null;
        continue;
      }
      if (p.approach && this.time >= p.approach.at) { p.tx = p.approach.x; p.tz = p.approach.z; p.approach = null; }
      // Ajuste para os lados (como as setas ◄ ► do jogo de referência): soma um
      // deslocamento lateral ao posicionamento automático. Quando a bola é dele
      // (manchete, levantamento, cortada), o automático assume para chegar nela.
      let goalX = p.tx;
      if (p.lateral != null) {
        if (this.phase === 'serve' && this.pending?.player === p) {
          p.x = clamp(p.x + p.lateral * STICK_SPEED * dt, -COURT.halfW + 0.3, COURT.halfW - 0.3);
          p.tx = p.x;
          p.speed = Math.abs(p.lateral) * STICK_SPEED;
          continue;
        }
        const mine = this.pending?.player === p && ['receive', 'set', 'spike'].includes(this.pending.kind);
        p.offset = mine ? 0 : clamp((p.offset || 0) + p.lateral * STICK_SPEED * dt, -COURT.halfW - 1 - p.tx, COURT.halfW + 1 - p.tx);
        goalX = p.tx + p.offset;
      }
      const dx = goalX - p.x;
      const dz = p.tz - p.z;
      const dist = Math.hypot(dx, dz);
      const airborne = jumpHeight(p, this.time) > 0.05;
      const cap = p.lateral != null && Math.abs(p.lateral) > 0.1 ? Math.max(p.speedCap, STICK_SPEED) : p.speedCap;
      const step = airborne ? Math.min(dist, 2 * dt) : Math.min(dist, cap * dt);
      if (dist > 1e-4) { p.x += (dx / dist) * step; p.z += (dz / dist) * step; }
      p.speed = dt > 0 ? step / dt : 0;
      if (dist < 0.05) p.speedCap = 6;
    }
    // colegas nunca ficam um dentro do outro: quem não está com a bola dá licença
    for (let i = 0; i < this.players.length; i += 2) {
      const [a, b] = [this.players[i], this.players[i + 1]];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d >= 0.7 || a.team !== b.team) continue;
      const busy = this.pending?.player;
      const move = busy === a ? b : busy === b ? a : null;
      const push = (0.7 - d) * Math.min(1, dt * 8);
      const [nx, nz] = d > 1e-4 ? [dx / d, dz / d] : [1, 0];
      const shift = (p, k) => {
        p.x += nx * push * k;
        const side = sideOf(p.team);
        p.z = side * Math.max(0.35, side * (p.z + nz * push * k));
      };
      if (move === b || !move) shift(b, move ? 1 : 0.5);
      if (move === a || !move) shift(a, move ? -1 : -0.5);
    }
  }

  update(dt) {
    this.time += dt;
    this.movePlayers(dt);
    const b = this.ball;
    if (b.holder) {
      const h = this.players.find((p) => p.id === b.holder);
      Object.assign(b, { x: h.x, y: 1.25, z: h.z - sideOf(h.team) * 0.35, vx: 0, vy: 0, vz: 0 });
    } else if (b.flight) {
      Object.assign(b, flightPos(b.flight, this.time));
      const v = flightVel(b.flight, this.time);
      b.vx = v.x; b.vy = v.y; b.vz = v.z;
    }

    if (this.phase === 'serve') {
      if (this.time >= this.pending.autoAt) this.toss();
      return;
    }
    if (this.phase === 'rally') {
      this.updateRally();
      return;
    }
    if (this.phase === 'dead') {
      if (b.flight && b.y <= COURT.ballR && b.vy < 0) this.bounce();
      if (this.time >= this.phaseUntil) {
        if (this.drillKind) { if (this.drillLaunch) this.launchDrill(); else this.drill(this.drillKind, this.student); }
        else if (this.match.winner) { this.phase = 'over'; this.emit('match-over', { winner: this.match.winner }); }
        else this.setupServe();
      }
    }
  }

  updateRally() {
    const b = this.ball;
    const f = b.flight;
    if (f?.net && this.time >= f.t0 + f.T) {
      const p0 = flightPos(f, this.time);
      b.flight = { p0, v: { x: f.v.x * 0.2, y: -0.5, z: sideOf(f.netSide) * 1.4 }, t0: this.time, kind: 'net-drop', net: false, netFault: true, netSide: f.netSide };
      this.emit('net', { x: p0.x });
      return;
    }

    const pend = this.pending;
    if (pend && pend.kind !== 'toss') {
      const leniency = this.leniency * (pend.kind === 'serveHit' ? SERVE_LENIENCY : 1);
      if (pend.input && this.time >= pend.tc && this.time >= pend.input.at) {
        const grade = gradeTiming(pend.input.at - pend.tc, leniency);
        if (grade === 'miss') this.missPending();
        else this.resolve(pend, grade);
        return;
      }
      if (this.time > pend.tc + LATE_LIMIT * leniency && (!pend.input || pend.input.at > pend.tc + LATE_LIMIT * leniency)) {
        this.missPending();
        return;
      }
    }
    const blk = this.block;
    if (blk?.cpuAt != null && !blk.input && this.time >= blk.cpuAt) {
      blk.input = { at: blk.cpuAt, gesture: 'up', aim: 0, cpu: true };
      this.startBlockJump(blk.player, blk.cpuAt);
    }
    if (blk && this.time > blk.tc + 0.5) this.block = null;

    if (b.flight && b.y <= COURT.ballR && b.vy < 0) this.land();
  }

  missPending() {
    const p = this.pending.player;
    const input = this.pending.input;
    this.emit('contact', { player: p.id, team: p.team, kind: this.pending.kind, grade: 'miss', dt: input ? input.at - this.pending.tc : null });
    p.stats.errors += 1;
    if (this.pending.kind === 'spike') p.swingAt = p.swingAt ?? this.time;
    else this.playAnim(p, { name: 'whiff', t0: this.time, dur: 1.5 });
    this.drillResult(p, this.pending.kind, false);
    this.pending = null;
  }

  shoot(p0, p1, T, extra = {}) {
    this.ball.flight = { p0, v: launchVelocity(p0, p1, T), t0: this.time, T, ...extra };
  }

  resolve(pend, grade) {
    const p = pend.player;
    const contact = flightPos(this.ball.flight, pend.tc);
    // com o stick, a posição conta: longe demais erra, meio fora rebaixa a nota
    if (p.manual && REACH[pend.kind]) {
      const d = Math.hypot(p.x - contact.x, p.z - contact.z);
      if (d > REACH[pend.kind]) {
        this.emit('contact', { player: p.id, team: p.team, kind: pend.kind, grade: 'miss', far: true, dt: pend.input.at - pend.tc });
        this.drillResult(p, pend.kind, false);
        p.stats.errors += 1;
        if (pend.kind === 'spike') p.swingAt = p.swingAt ?? this.time;
        else this.playAnim(p, { name: 'whiff', t0: this.time, dur: 1.5 });
        this.pending = null;
        return null;
      }
      if (d > FULL_REACH) grade = DOWNGRADE[grade];
    }
    let jumpDt = null;
    if (pend.kind === 'spike' && this.isHuman(p.team, p.idx)) {
      if (pend.jumpedAt == null) {
        // bateu sem pular: sai uma bola fraca por cima da rede
        pend.input.gesture = pend.input.gesture === 'tap' ? 'tap' : 'up';
      } else {
        jumpDt = pend.jumpedAt + 0.45 - pend.tc;
        if (Math.abs(jumpDt) > 0.45) {
          this.emit('contact', { player: p.id, team: p.team, kind: pend.kind, grade: 'miss', jumpDt, dt: pend.input.at - pend.tc });
          this.drillResult(p, pend.kind, false);
          p.stats.errors += 1;
          this.pending = null;
          return null;
        }
        if (Math.abs(jumpDt) > 0.22) grade = DOWNGRADE[grade];
      }
    }
    const q = GRADE_QUALITY[grade];
    this.pending = null;
    if (grade === 'poor' && p.anim) p.anim = { ...p.anim, grade, dur: p.anim.dur + 0.35 };
    p.stats.contacts += 1;
    if (grade === 'perfect') p.stats.perfects += 1;
    this.touchTeam = p.team;
    this.rallyTouches += 1;
    const gesture = pend.input.gesture;
    this.lastContact = { kind: pend.kind, team: p.team, player: p.id, grade, gesture };
    this.emit('contact', { player: p.id, team: p.team, kind: pend.kind, grade, gesture, jumpDt, dt: pend.input.at - pend.tc, x: contact.x, y: contact.y, z: contact.z });
    // no tutorial de cortada vale só a cortada de verdade (pulou e bateu)
    this.drillResult(p, pend.kind, pend.kind !== 'spike' || jumpDt != null);

    if (pend.kind === 'serveHit') return this.serveHit(p, contact, grade, pend.input.aim);
    if (pend.kind === 'receive') return this.pass(p, contact, q, grade);
    if (pend.kind === 'set') return this.setBall(p, contact, q, grade);
    if (pend.kind === 'spike') return this.attack(p, contact, grade, gesture, pend.input.aim);
    return null;
  }

  // O saque acertado sempre cai na quadra adversária (como no jogo de referência);
  // o timing só muda a força: perfeito = saque viagem, fora de hora = saque lento.
  serveHit(p, contact, grade, aim) {
    const s = sideOf(p.team);
    const depth = grade === 'perfect' ? this.rand(5.5, 7.4) : this.rand(3.2, 7.0);
    const x = clamp((grade === 'perfect' ? aim * 3.2 : 0) + this.rand(-2.2, 2.2), -3.6, 3.6);
    const target = { x, y: COURT.ballR, z: -s * depth };
    const p0 = { ...contact, y: grade === 'perfect' ? contact.y + 0.25 : contact.y };
    this.shoot(p0, target, clearNetTime(p0, target, SERVE_TIME[grade]), { kind: grade === 'perfect' ? 'jump-serve' : 'serve' });
    if (grade === 'perfect') this.emit('slowmo', { player: p.id, kind: 'serve' });
    p.tx = 1.6 * -s * (p.idx === 0 ? -1 : 1); p.tz = s * 5.2;
    this.ballCrossing(otherTeam(p.team));
  }

  netShot(p, contact) {
    const s = sideOf(p.team);
    const T = 0.45;
    const target = { x: contact.x + this.rand(-0.6, 0.6), y: this.rand(1.0, 1.9), z: s * 0.14 };
    this.shoot(contact, target, T, { kind: 'net', net: true, netSide: p.team });
    p.stats.errors += 1;
  }

  // A bola vai cruzar para `team`: escolhe quem recebe, posiciona a defesa.
  ballCrossing(team) {
    const f = this.ball.flight;
    const s = sideOf(team);
    const landT = descendTime(f, COURT.ballR);
    const land = flightPos(f, landT);
    const defenders = this.players.filter((p) => p.team === team);
    const attackers = this.players.filter((p) => p.team !== team);
    const front = attackers.reduce((a, b) => (Math.abs(a.tz) < Math.abs(b.tz) ? a : b));
    const toNet = this.lastContact?.kind === 'spike';
    const [left, right] = [...attackers].sort((a, b) => a.x - b.x);
    attackers.forEach((p) => {
      if (p === front && toNet) { p.tx = clamp(land.x * 0.4, -2.5, 2.5); p.tz = -s * 1.1; }
      else if (this.lastContact?.kind !== 'serveHit') {
        // os dois no fundo: cada um cobre um lado (antes iam para o mesmo ponto e se atravessavam)
        const spread = toNet ? 0 : p === left ? -1.4 : p === right ? 1.4 : 0;
        p.tx = clamp(-land.x * 0.3 + spread, -3, 3); p.tz = -s * 5.2;
      }
    });
    if (!inBounds(land)) {
      defenders.forEach((p) => { p.tx = clamp(land.x * 0.6, -3.5, 3.5) + (p.idx ? 1 : -1); p.tz = s * 4; });
      this.emit('leave', { team });
      return;
    }
    const tc = descendTime(f, CONTACT_HEIGHT.receive);
    const cp = flightPos(f, tc);
    const blocker = this.block?.input ? this.block.player : null;
    const dist = (p) => Math.hypot(p.x - cp.x, p.z - cp.z);
    const candidates = defenders.filter((p) => p !== blocker || dist(p) < 1.8);
    // quem joga pelo stick fica com a bola (e com o pedido no celular) se estiver por perto
    const human = candidates.find((p) => (p.manual || p.lateral != null) && dist(p) <= HUMAN_CLAIM);
    const forced = defenders.includes(this.forceReceiver) ? this.forceReceiver : null;
    const receiver = forced || human || candidates.reduce((a, b) => (dist(a) <= dist(b) ? a : b));
    receiver.tx = cp.x; receiver.tz = cp.z + s * 0.35;
    const setter = this.teammate(receiver);
    setter.tx = clamp(cp.x * 0.25, -1.2, 1.2); setter.tz = s * 1.5;
    this.block = null;
    this.setPending('receive', receiver, tc);
  }

  pass(p, contact, q, grade) {
    const s = sideOf(p.team);
    const setter = this.teammate(p);
    const spot = { x: clamp(contact.x * 0.25, -1.2, 1.2), z: s * 1.5 };
    if (grade === 'poor' && this.rng() < 0.3) {
      const target = { x: Math.sign(contact.x || 1) * this.rand(4.6, 6), y: COURT.ballR, z: s * this.rand(2, 7) };
      this.shoot(contact, target, 1.5, { kind: 'shank' });
      p.stats.errors += 1;
      return;
    }
    const err = (1 - q) * 2.2;
    const ang = this.rand(0, Math.PI * 2);
    const target = { x: spot.x + Math.cos(ang) * err, y: CONTACT_HEIGHT.set, z: s * clamp(Math.abs(spot.z + Math.sin(ang) * err), 0.7, 4) };
    this.shoot(contact, target, PASS_TIME + (1 - q) * 0.2, { kind: 'pass' });
    setter.tx = target.x; setter.tz = target.z + s * 0.1;
    p.tx = clamp(contact.x, -3, 3); p.tz = s * 3.2;
    this.setPending('set', setter, this.time + this.ball.flight.T);
    // como o "Próximo:" do jogo de referência: logo depois da manchete já se sabe
    // quem vai cortar, e o rival da rede já sabe que vai bloquear
    if (this.pending) {
      this.emit('next', { player: p.id, team: p.team, kind: 'spike' });
      const rivals = this.players.filter((d) => d.team !== p.team);
      const front = rivals.reduce((a, b) => (Math.abs(a.z) < Math.abs(b.z) ? a : b));
      this.emit('next', { player: front.id, team: front.team, kind: 'block' });
    }
  }

  setBall(p, contact, q) {
    const s = sideOf(p.team);
    const spiker = this.teammate(p);
    const sideX = spiker.x >= p.x ? 1 : -1;
    const err = (1 - q) * 1.4;
    const spot = {
      // um atacante que se move pelo stick recebe o levantamento onde ele está
      x: clamp((spiker.manual ? spiker.x : p.x + sideX * this.rand(1.2, 2.2)) + this.rand(-err, err), -3.4, 3.4),
      y: CONTACT_HEIGHT.spike - (1 - q) * 0.9,
      z: s * clamp(0.9 + this.rand(0, err), 0.6, 2.6),
    };
    const T = SET_TIME + (1 - q) * 0.2;
    this.shoot(contact, spot, T, { kind: 'set' });
    const tc = this.time + T;
    spiker.tx = spot.x; spiker.tz = s * 3.4;
    spiker.approach = { at: tc - 0.75, x: spot.x, z: spot.z + s * 0.25 };
    const jumpH = 0.9 - (1 - q) * 0.5;
    const humanSpiker = this.isHuman(spiker.team, spiker.idx);
    // a CPU pula sozinha; quem joga pelo celular pula ao levantar o celular
    spiker.anim = humanSpiker ? null : { name: 'spike', t0: tc - 0.55, dur: 1.15 };
    spiker.jump = humanSpiker ? null : { t0: tc - 0.45, dur: 0.9, h: jumpH };
    spiker.swingAt = null;
    p.tx = clamp(p.x, -2, 2); p.tz = s * 2.4;
    this.setPending('spike', spiker, tc);
    if (!this.pending) { spiker.anim = null; spiker.jump = null; return; }
    this.pending.jumpH = jumpH;

    const def = otherTeam(p.team);
    const defenders = this.players.filter((d) => d.team === def);
    const blocker = defenders.reduce((a, b) => (Math.abs(a.z) < Math.abs(b.z) ? a : b));
    const digger = this.teammate(blocker);
    blocker.tx = spot.x; blocker.tz = -s * 0.55;
    digger.tx = clamp(-spot.x * 0.4, -2.5, 2.5); digger.tz = -s * 5.4;
    blocker.speedCap = 7;
    this.block = { kind: 'block', player: blocker, tc, input: null };
    if (!this.isHuman(blocker.team, blocker.idx) && this.rng() < this.diff.block) {
      this.block.cpuAt = tc - 0.25 + this.gauss() * this.diff.sigma;
    }
    // o bloqueio ideal é ~0,2 s antes da cortada: o círculo e a vibração marcam esse instante
    this.emit('prompt', { player: blocker.id, team: blocker.team, idx: blocker.idx, kind: 'block', tc: tc - 0.2 });
  }

  attack(p, contact, grade, gesture, aim) {
    const s = sideOf(p.team);
    if (this.block?.cpuAt != null && !this.block.input) {
      this.block.input = { at: this.block.cpuAt, gesture: 'up', aim: 0, cpu: true };
      this.startBlockJump(this.block.player, this.block.cpuAt);
    }
    if (gesture === 'down' && grade === 'poor' && this.rng() < 0.4) return this.netShot(p, contact);

    let target;
    let T;
    let kind;
    if (gesture === 'tap') {
      kind = 'feint';
      target = { x: clamp(aim * 3 + this.rand(-0.6, 0.6), -3.6, 3.6), y: COURT.ballR, z: -s * this.rand(1.4, 3.2) };
      T = 1.35;
    } else if (gesture === 'up') {
      kind = 'free';
      target = { x: this.rand(-3, 3), y: COURT.ballR, z: -s * this.rand(4, 7) };
      T = 1.7;
    } else {
      kind = 'spike';
      const spread = grade === 'perfect' ? 3.6 : 2.8;
      const out = grade === 'poor' && this.rng() < 0.5;
      target = { x: clamp(aim * spread + this.rand(-0.7, 0.7), -4.5, 4.5), y: COURT.ballR, z: -s * (out ? COURT.halfL + 1 : this.rand(3.5, 7.4)) };
      T = SPIKE_TIME[grade];
    }

    const blk = this.block;
    if (blk && blk.player === this.student && !blk.input) this.drillResult(blk.player, 'block', false);
    if (kind === 'spike' && blk?.input) {
      const bg = gradeTiming(blk.input.at - blk.tc + 0.2, this.leniency);
      // as setas ◄ ► do bloqueio: o gesto lateral desloca o alcance do bloqueador
      const reachX = blk.player.x + (blk.input.aim || 0) * 1.1;
      const close = Math.abs(reachX - contact.x) < 1.0;
      this.drillResult(blk.player, 'block', bg !== 'miss' && close);
      const around = 1 - 0.55 * Math.abs(aim);
      if (bg !== 'miss' && close && this.rng() < STUFF_CHANCE[bg] * around * (grade === 'perfect' ? 0.6 : 1)) {
        const from = { x: contact.x, y: 2.75, z: s * 0.2 };
        this.shoot(from, { x: clamp(contact.x + this.rand(-1.5, 1.5), -3.6, 3.6), y: COURT.ballR, z: s * this.rand(1, 3) }, 0.8, { kind: 'stuff' });
        this.touchTeam = blk.player.team;
        this.lastContact = { kind: 'block', team: blk.player.team, player: blk.player.id, grade: bg };
        this.emit('block', { player: blk.player.id, team: blk.player.team, stuffed: true });
        this.block = null;
        return;
      }
      if (bg !== 'miss' && close) {
        T *= 1.4;
        target.x = clamp(target.x + this.rand(-1.2, 1.2), -3.8, 3.8);
        this.emit('block', { player: blk.player.id, team: blk.player.team, stuffed: false });
      }
    }

    this.lastContact.kind = kind === 'spike' ? 'spike' : kind;
    T = clearNetTime(contact, target, T);
    this.shoot(contact, target, T, { kind });
    if (kind === 'spike' && grade === 'perfect') this.emit('slowmo', { player: p.id, kind: 'spike' });
    this.ballCrossing(otherTeam(p.team));
  }

  land() {
    const b = this.ball;
    const landing = { x: b.x, z: b.z };
    if (this.drillKind) {
      // tutorial: sem ponto; se o aluno nem chegou a tentar, conta como erro
      if (!this.drillHold && this.student) this.drillResult(this.student, this.drillKind === 'serve' ? 'serveHit' : this.drillKind, false);
      this.pending = null;
      this.block = null;
      this.emit('land', { x: landing.x, z: landing.z, inside: inBounds(landing) });
      this.phase = 'dead';
      this.phaseUntil = this.time + 1.3;
      this.drillLaunch = false;
      return;
    }
    const side = landing.z >= 0 ? 'blue' : 'orange';
    const inside = inBounds(landing);
    const last = this.lastContact;
    let winner;
    let reason;
    if (b.flight?.netFault) {
      winner = otherTeam(b.flight.netSide || side);
      reason = 'net';
    } else if (b.flight?.kind === 'stuff') {
      winner = otherTeam(side);
      reason = 'block';
    } else if (inside) {
      winner = otherTeam(side);
      if (last?.team === side || !last) reason = 'drop';
      else if (last.kind === 'serveHit') reason = 'ace';
      else reason = 'kill';
    } else {
      winner = last ? otherTeam(last.team) : otherTeam(side);
      reason = last ? 'out' : 'fault';
    }
    this.pending = null;
    this.block = null;
    this.emit('land', { x: landing.x, z: landing.z, inside });
    this.awardPoint(winner, reason);
  }

  awardPoint(team, reason) {
    const credit = this.lastContact && this.players.find((p) => p.id === this.lastContact.player);
    if (credit && credit.team === team) {
      credit.stats.points += 1;
      if (reason === 'ace') credit.stats.aces += 1;
      if (reason === 'kill') credit.stats.kills += 1;
      if (reason === 'block') credit.stats.blocks += 1;
    }
    const { match, setWon, matchWon } = scorePoint(this.match, team);
    this.match = match;
    for (const p of this.players) {
      p.approach = null;
      p.offset = 0;
      p.tx = p.x; p.tz = p.z;
      // cada um comemora/lamenta de um jeito (muda a cada ponto)
      const v = (match.score.blue + match.score.orange + p.idx * 2) % 4;
      p.anim = { name: p.team === team ? 'celebrate' : 'sad', t0: this.time + 0.25, dur: 2, v };
      p.nextAnim = null;
    }
    this.phase = 'dead';
    this.phaseUntil = this.time + (matchWon ? 3.4 : setWon ? 3.6 : 2.5);
    this.emit('point', { team, reason, score: { ...match.score }, sets: { ...match.sets }, setWon, matchWon, by: credit?.team === team ? credit.id : null });
  }

  // ---------- Tutorial ----------
  // Arma um exercício: posiciona os quatro e, depois de `delay` s, a bola vem para o aluno.
  // receive: o rival saca nele · set: o parceiro passa para ele levantar
  // spike: o parceiro levanta para ele cortar · block: o rival corta na frente dele · serve: ele saca
  drill(kind, student, delay = 1.2) {
    this.drillKind = kind;
    this.student = student;
    this.drillHold = false;
    const s = sideOf(student.team);
    const mate = this.teammate(student);
    const rivals = this.players.filter((p) => p.team !== student.team);
    const place = (p, x, z) => { p.x = p.tx = x; p.z = p.tz = z; p.speed = 0; p.anim = null; p.nextAnim = null; p.jump = null; p.swingAt = null; p.approach = null; p.offset = 0; };
    this.pending = null;
    this.block = null;
    this.lastContact = null;
    this.touchTeam = null;
    this.ball.flight = null;
    if (kind === 'serve') {
      this.match.serving = student.team;
      this.match.serverIndex[student.team] = student.idx;
      this.setupServe();
      return;
    }
    const sx = student.idx === 0 ? 1 : -1;
    if (kind === 'receive') { place(student, 1.4 * sx * s, s * 5.2); place(mate, -0.6 * sx * s, s * 1.5); }
    if (kind === 'set') { place(student, 0.3 * s, s * 1.5); place(mate, 1.8 * sx * s, s * 5.2); }
    if (kind === 'spike') { place(student, 2.2 * sx * s, s * 3.4); place(mate, 0, s * 1.5); }
    if (kind === 'block') { place(student, 0, s * 0.6); place(mate, -1.8 * s, s * 5.4); }
    rivals.forEach((p) => place(p, (p.idx === 0 ? 1.9 : -1.9) * -s, -s * 5.2));
    if (kind === 'block') { place(rivals[0], 0.4 * -s, -s * 1.5); place(rivals[1], -2 * -s, -s * 3.4); }
    const launcher = kind === 'receive' ? rivals[0] : kind === 'block' ? rivals[0] : mate;
    this.ball.holder = launcher.id;
    this.phase = 'dead';
    this.phaseUntil = this.time + delay;
    this.drillLaunch = true;
  }

  launchDrill() {
    const kind = this.drillKind;
    const student = this.student;
    const s = sideOf(student.team);
    const mate = this.teammate(student);
    const launcher = this.players.find((p) => p.id === this.ball.holder) || mate;
    this.ball.holder = null;
    this.drillLaunch = false;
    this.phase = 'rally';
    this.rallyTouches = 0;
    if (kind === 'receive') {
      // saque fácil na direção do aluno
      const contact = { x: launcher.x, y: CONTACT_HEIGHT.serveHit, z: launcher.z };
      const target = { x: clamp(student.x + this.rand(-1, 1), -3.4, 3.4), y: COURT.ballR, z: s * this.rand(4.6, 6.2) };
      launcher.anim = { name: 'serve', t0: this.time - 0.3, dur: 0.75 };
      this.shoot(contact, target, clearNetTime(contact, target, 1.7), { kind: 'serve' });
      this.lastContact = { kind: 'serveHit', team: launcher.team, player: launcher.id, grade: 'good' };
      this.forceReceiver = student;
      this.ballCrossing(student.team);
      this.forceReceiver = null;
    } else if (kind === 'set') {
      launcher.anim = { name: 'bump', t0: this.time - 0.1, dur: 0.75 };
      this.lastContact = { kind: 'receive', team: launcher.team, player: launcher.id, grade: 'great' };
      this.pass(launcher, { x: launcher.x, y: CONTACT_HEIGHT.receive, z: launcher.z }, GRADE_QUALITY.great, 'great');
    } else if (kind === 'spike' || kind === 'block') {
      launcher.anim = { name: 'set', t0: this.time - 0.15, dur: 0.7 };
      this.lastContact = { kind: 'set', team: launcher.team, player: launcher.id, grade: 'great' };
      this.setBall(launcher, { x: launcher.x, y: CONTACT_HEIGHT.set, z: launcher.z }, GRADE_QUALITY.great);
      if (kind === 'spike') this.block = null;
      // o rival do exercício de bloqueio sempre corta para valer
      else if (this.pending?.input) this.pending.input = { at: this.pending.tc, gesture: 'down', aim: this.rand(-0.4, 0.4), cpu: true };
    }
  }

  drillResult(p, kind, ok) {
    if (!this.drillKind || this.drillHold || p !== this.student) return;
    if (kind !== (this.drillKind === 'serve' ? 'serveHit' : this.drillKind)) return;
    this.drillHold = true;
    this.emit('drill', { kind: this.drillKind, ok, player: p.id });
  }

  bounce() {
    const b = this.ball;
    if (Math.abs(b.vy) < 1.2) {
      b.flight = { p0: { x: b.x, y: COURT.ballR, z: b.z }, v: { x: b.vx * 0.4, y: 0, z: b.vz * 0.4 }, t0: this.time, kind: 'roll', rolling: true };
      return;
    }
    b.flight = { p0: { x: b.x, y: COURT.ballR + 0.001, z: b.z }, v: { x: b.vx * 0.55, y: -b.vy * 0.45, z: b.vz * 0.55 }, t0: this.time, kind: 'bounce' };
    this.emit('bounce', { x: b.x, z: b.z, strength: Math.abs(b.vy) });
  }
}
