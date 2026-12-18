import * as THREE from '/vendor/three.module.js';
import { VolleySim, COURT, FULL_REACH, sideOf, flightPos, descendTime, inBounds, jumpHeight } from './sim.js';
import { TEAMS, otherTeam } from './game.js';
import { createWorld, TEAM_COLORS, MAPS } from './world.js';
import { createCharacter, animateCharacter, SKIN_TONES, HAIR_COLORS, HAIR_STYLES } from './characters.js';
import { loadAthlete, createModelCharacter, loadBallModel, MODEL_ORDER } from './models.js';
import { sfx, unlockAudio } from './audio.js';
import { createMenu, defaultTeams } from './menu.js';

const $ = (sel) => document.querySelector(sel);
const TEAM_LABEL = { blue: 'AZUL', orange: 'ROSA' };
// Termos usados na versão brasileira do jogo (vídeo de 4 jogadores).
const KIND_LABEL = { toss: 'Serviço', serveHit: 'Serviço', receive: 'Manchete', set: 'Levantamento', spike: 'Cortada', block: 'Bloqueio' };
const KIND_ICON = { toss: '↑', serveHit: '↓', receive: '↑', set: '↑', spike: '↓', block: '↑' };
// Pictogramas do movimento (como o boneco do aviso "Próximo:" do jogo de referência).
const POSE_ARMS = {
  receive: 'M43 40 L50 64 M57 40 L50 64',
  set: 'M43 40 L37 24 L43 11 M57 40 L63 24 L57 11',
  spike: 'M43 40 L30 32 M57 40 L68 24 L72 9',
  block: 'M43 40 L41 8 M57 40 L59 8',
  toss: 'M43 40 L34 50 M57 40 L62 12',
  serveHit: 'M43 40 L34 50 M57 40 L70 28',
};
const POSE_BALL = { receive: [50, 72], set: [50, 6], spike: [76, 5], block: null, toss: [62, 5], serveHit: [76, 20] };
function pictogram(kind) {
  const legs = kind === 'block' || kind === 'spike' ? 'M50 63 L44 84 L46 95 M50 63 L58 84 L56 95' : 'M50 63 L40 78 L42 95 M50 63 L60 78 L58 95';
  const ball = POSE_BALL[kind];
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="24" r="9" class="pg-head"/><path d="M50 34 L50 63 ${POSE_ARMS[kind] || ''} ${legs}" class="pg-body"/>${ball ? `<circle cx="${ball[0]}" cy="${ball[1]}" r="6" class="pg-ball"/>` : ''}</svg>`;
}
// Tutorial (como o "Como jogar" do vídeo): cada movimento precisa de 3 acertos.
const LESSONS = [
  { kind: 'receive', title: 'Manchete', text: 'Quando a bola vier, <em>levante o celular</em> na hora certa para bater nela.' },
  { kind: 'set', title: 'Levantamento', text: '<em>Levante o celular</em> na hora certa para levantar a bola para o parceiro.' },
  { kind: 'spike', title: 'Pulo e cortada', text: '① <em>Levante o celular</em> para pular. ② <em>Bata para baixo</em> para cortar.' },
  { kind: 'block', title: 'Bloqueio', text: '<em>Levante o celular</em> quando o rival cortar. Use ◄ ► para ficar na frente dele.' },
  { kind: 'serve', title: 'Saque', text: '<em>Levante</em> para lançar a bola e <em>bata</em> quando ela descer.' },
];
const GRADE_LABEL = { perfect: 'Perfeito!', great: 'Muito bem!', good: 'OK', poor: 'Fraco', miss: 'Errou!' };
const REASON_LABEL = { ace: 'ACE!', kill: 'PONTO!', block: 'BLOQUEIO!', out: 'FORA!', net: 'NA REDE!', drop: 'CAIU!', fault: 'ERRO DE SAQUE' };
const TITLES = ['Novato', 'Craque', 'Paredão', 'Canhão', 'Maestro', 'Foguete', 'Muralha', 'Estrela'];
const REPLAY_REASONS = new Set(['kill', 'block', 'ace']);
export const PLAYER_COLORS = ['#2f7bff', '#ff7a1a', '#13c08a', '#ff4f8b', '#ffd43b', '#9b6bff', '#00c2e0', '#ff5a3c'];
const SETTINGS = {
  map: { label: 'Mapa', values: Object.keys(MAPS), format: (v) => MAPS[v] },
  athletes: { label: 'Atletas', values: ['modelos', 'bonecos'], format: (v) => ({ modelos: 'Modelos 3D', bonecos: 'Bonecos' })[v] },
  points: { label: 'Pontos', values: [5, 7, 11, 15], format: (v) => `${v}` },
  sets: { label: 'Partida', values: [1, 3], format: (v) => (v === 1 ? '1 set' : 'Melhor de 3') },
  difficulty: { label: 'CPU', values: ['easy', 'normal', 'hard'], format: (v) => ({ easy: 'Fácil', normal: 'Normal', hard: 'Difícil' })[v] },
  view: { label: 'Tela', values: ['auto', 'single'], format: (v) => ({ auto: 'Uma por jogador', single: 'Única' })[v] },
  replays: { label: 'Repetições', values: [true, false], format: (v) => (v ? 'Sim' : 'Não') },
  movement: { label: 'Deslocamento', values: ['side', 'free', 'auto'], format: (v) => ({ side: 'Para os lados ◄ ►', free: 'Stick livre', auto: 'Automático' })[v] },
};

const state = {
  mode: 'lobby', // lobby | intro | game | victory | results
  roomId: '',
  joinUrl: '',
  socket: null,
  players: new Map(),
  joinCounter: 0,
  settings: { map: 'atrio', athletes: 'modelos', points: 5, sets: 1, difficulty: 'normal', view: 'auto', replays: true, movement: 'side' },
  teams: defaultTeams(),
  keyboard: { blue: false, orange: false },
  aim: { blue: 0, orange: 0 },
  sim: null,
  timeScale: 1,
  slowUntil: 0,
  shake: 0,
  paused: false,
  rings: new Map(),
  streaks: new Map(),
  focus: new Map(),
  callout: null,
  history: [],
  replay: null,
  pendingReplay: null,
  intro: null,
  snapCam: false,
  victoryUntil: 0,
  lobbyDirty: true,
  tutorial: null,
  next: new Map(),
  layoutSig: '',
};

// ---------- Renderização ----------
const canvas = $('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const world = createWorld();
// Diagnóstico de desempenho (chamadas de desenho, triângulos) para o console.
window.__volleyStats = () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, pixelRatio: renderer.getPixelRatio() });
window.__volleyState = () => ({ room: state.roomId, mode: state.mode, view: state.settings.view, viewports: viewports().length, score: state.sim?.match.score, sets: state.sim?.match.sets, server: state.sim ? state.sim.match.serving + state.sim.match.serverIndex[state.sim.match.serving] : null, paused: state.paused, time: state.sim?.time, lesson: state.tutorial?.i, replay: Boolean(state.replay), phase: state.sim?.phase, players: state.sim?.players.map((p) => ({ id: p.id, x: +p.x.toFixed(2), z: +p.z.toFixed(2), manual: Boolean(p.manual), anim: p.anim?.name, y: +jumpHeight(p, state.sim.time).toFixed(2) })) });
const { scene } = world;
// Contorno da bola: anel sempre virado para a câmera, visível através da rede e dos atletas.
const ballRing = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.lineWidth = 10;
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = 'rgba(123,92,255,0.95)';
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.setScalar(COURT.ballR * 4.2);
  sprite.renderOrder = 10;
  world.ball.add(sprite);
  return sprite;
})();
// câmera lenta (saque/cortada perfeitos): velocidade e quanto ela volta ao normal por segundo
const SLOW_SCALE = 0.3;
const SLOW_RECOVER = 2.5;
const cams = new Map();
let characters = [];
let lobbyActors = [];

function camFor(key, team) {
  let c = cams.get(key);
  if (!c) {
    c = { cam: new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200), look: new THREE.Vector3(0, 1, 0) };
    c.cam.position.set(0, 7, sideOf(team) * 18);
    cams.set(key, c);
  }
  return c;
}

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}
window.addEventListener('resize', resize);
resize();

// ---------- Jogadores / lobby ----------
function connectedPlayers() {
  return [...state.players.values()].filter((p) => p.connected).sort((a, b) => a.joinedAt - b.joinedAt);
}

function humansOn(team) {
  return connectedPlayers().filter((p) => p.team === team);
}

function hostId() {
  return connectedPlayers()[0]?.id || null;
}

// Cada celular controla só o seu atleta; a vaga sem celular é da CPU.
function controllerFor(team, idx) {
  return humansOn(team).find((h) => h.slot === idx) || null;
}

function isHuman(team, idx) {
  // no tutorial só o aluno joga; os outros três são da CPU
  if (state.tutorial) return team === state.tutorial.team && idx === state.tutorial.idx;
  return Boolean(controllerFor(team, idx)) || state.keyboard[team];
}

function mainTeam() {
  if (humansOn('blue').length === 0 && (humansOn('orange').length > 0 || state.keyboard.orange) && !state.keyboard.blue) return 'orange';
  return 'blue';
}

function relayout() {
  for (const team of TEAMS) humansOn(team).forEach((p, i) => { p.slot = i; });
}

function assignTeam(p, wanted) {
  const others = connectedPlayers().filter((o) => o !== p);
  const count = (team) => others.filter((o) => o.team === team).length;
  let team = TEAMS.includes(wanted) ? wanted : (count('blue') <= count('orange') ? 'blue' : 'orange');
  if (count(team) >= 2) team = otherTeam(team);
  p.team = team;
  relayout();
}

function ensurePlayer(id) {
  let p = state.players.get(id);
  if (p) {
    p.connected = true;
    clearTimeout(p.dropTimer);
  } else {
    state.joinCounter += 1;
    const used = new Set([...state.players.values()].map((o) => o.color));
    p = {
      id, connected: true, joinedAt: performance.now(), ready: false,
      name: `Jogador ${state.joinCounter}`,
      color: PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[0],
      skin: Math.floor(Math.random() * SKIN_TONES.length),
      hair: Math.floor(Math.random() * HAIR_COLORS.length),
      hairStyle: Math.floor(Math.random() * HAIR_STYLES.length),
      team: null, slot: 0,
    };
    state.players.set(id, p);
    if (state.mode === 'lobby') { sfx.blip(); showBanner('NOVO JOGADOR!', { sub: p.name, duration: 1300, small: true }); }
  }
  if (!p.team || humansOn(p.team).length > 2) assignTeam(p, p.team);
  relayout();
  state.lobbyDirty = true;
  syncPhones();
}

function dropPlayer(id) {
  const p = state.players.get(id);
  if (!p) return;
  p.connected = false;
  relayout();
  p.dropTimer = setTimeout(() => {
    if (!p.connected && state.mode === 'lobby') { state.players.delete(id); state.lobbyDirty = true; }
  }, 30_000);
  state.lobbyDirty = true;
  if (state.mode === 'game') showBanner('CELULAR DESCONECTADO', { sub: `${p.name} → CPU assume`, duration: 1600, small: true });
  syncPhones();
}

function removePlayer(id) {
  const p = state.players.get(id);
  if (!p) return;
  clearTimeout(p.dropTimer);
  state.players.delete(id);
  relayout();
  state.lobbyDirty = true;
  if (state.mode === 'game') showBanner('JOGADOR SAIU', { sub: `${p.name} → CPU assume`, duration: 1600, small: true });
  syncPhones();
}

function publicPlayer(p) {
  return { id: p.id, name: p.name, color: p.color, team: p.team, slot: p.slot, ready: p.ready };
}

function syncPhones() {
  const host = hostId();
  const list = connectedPlayers().map(publicPlayer);
  for (const p of connectedPlayers()) {
    sendTo(p.id, {
      type: 'lobby', mode: state.mode, host: p.id === host, settings: state.settings, players: list, menu: menu?.screen,
      teams: Object.fromEntries(TEAMS.map((t) => [t, { name: state.teams[t].name, color: state.teams[t].color }])),
      me: { ...publicPlayer(p), skin: p.skin, hair: p.hair, hairStyle: p.hairStyle },
      score: state.sim ? { score: state.sim.match.score, sets: state.sim.match.sets } : null,
    });
  }
  state.lobbyDirty = true;
}

function broadcast(msg) {
  for (const p of connectedPlayers()) sendTo(p.id, msg);
}

function cleanName(value, fallback) {
  const name = String(value || '').replace(/[<>&"'`]/g, '').trim().slice(0, 14);
  return name || fallback;
}

function handleController(id, lat, msg) {
  const p = state.players.get(id);
  if (!p) return;
  const isHost = id === hostId();
  switch (msg.type) {
    case 'profile': {
      p.name = cleanName(msg.name, p.name);
      if (PLAYER_COLORS.includes(msg.color)) p.color = msg.color;
      for (const [key, list] of [['skin', SKIN_TONES], ['hair', HAIR_COLORS], ['hairStyle', HAIR_STYLES]]) {
        const v = Number(msg[key]);
        if (Number.isInteger(v) && v >= 0 && v < list.length) p[key] = v;
      }
      if (state.mode === 'lobby' && TEAMS.includes(msg.team) && msg.team !== p.team) assignTeam(p, msg.team);
      syncPhones();
      break;
    }
    case 'ready':
      p.ready = Boolean(msg.value);
      syncPhones();
      break;
    case 'setting':
      if (isHost && state.mode === 'lobby') cycleSetting(msg.key);
      break;
    case 'nav':
      if (!isHost || !['up', 'down', 'left', 'right', 'ok', 'back'].includes(msg.dir)) break;
      if (state.mode === 'lobby') menu.nav(msg.dir);
      else if (state.paused) pauseNav(msg.dir);
      break;
    case 'pause-action':
      // qualquer jogador pode continuar; reiniciar e sair são do anfitrião
      if (msg.action === 'resume' || (isHost && PAUSE_ACTIONS.includes(msg.action))) pauseAction(msg.action);
      break;
    case 'stick': {
      const c = (v) => Math.max(-1, Math.min(1, Number(v) || 0));
      p.stick = { x: c(msg.x), y: c(msg.y) };
      break;
    }
    case 'start':
      if (isHost && state.mode === 'lobby') startMatch();
      break;
    case 'again':
      if (isHost && (state.mode === 'results' || state.mode === 'victory')) startMatch();
      break;
    case 'lobby':
      if (isHost && (state.mode === 'results' || state.mode === 'victory')) toLobby('settings');
      break;
    case 'pause':
      if (state.mode === 'game') togglePause();
      break;
    case 'g':
      applyGesture(p, msg, lat);
      break;
    case 'skip':
      if (state.replay) state.replay.skip = true;
      else skipIntro();
      break;
    case 'bye':
      // saiu pelo menu do celular: libera a vaga na hora (no jogo, a CPU assume)
      removePlayer(id);
      break;
    default:
  }
}

function cycleSetting(key, dir = 1) {
  const def = SETTINGS[key];
  if (!def) return;
  const i = def.values.indexOf(state.settings[key]);
  state.settings[key] = def.values[(i + dir + def.values.length) % def.values.length];
  if (key === 'map') world.setMap(state.settings.map);
  if (key === 'athletes') applyAthletes();
  sfx.blip();
  syncPhones();
}

// ---------- Rede ----------
async function createRoom() {
  const res = await fetch('/api/rooms', { method: 'POST' });
  if (!res.ok) throw new Error('Não foi possível criar a sala.');
  const data = await res.json();
  state.roomId = data.id;
  state.joinUrl = data.joinUrl;
  $('#qr').src = data.qr;
  $('#qr').hidden = false;
  $('#qr-loading').hidden = true;
  $('#room-code').textContent = data.id;
  $('#hud-code').textContent = data.id;
  $('#join-host').textContent = `${new URL(data.joinUrl).host}/phone`;
  if (!data.secure) $('#net-note').textContent = 'Mesma rede Wi‑Fi. Para usar o movimento do celular, inicie o servidor com HTTPS=1.';
  connect();
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${location.host}/ws?room=${state.roomId}&role=screen`);
  state.socket = socket;
  socket.addEventListener('message', ({ data }) => {
    let ev;
    try { ev = JSON.parse(data); } catch { return; }
    if (ev.type === 'hello') ev.controllers.forEach(ensurePlayer);
    else if (ev.type === 'join') ensurePlayer(ev.id);
    else if (ev.type === 'leave') dropPlayer(ev.id);
    else if (ev.type === 'c' && ev.msg) handleController(ev.id, Number(ev.lat) || 0, ev.msg);
    else if (ev.type === 'error') showBanner('SALA EXPIRADA', { sub: 'Recarregue a página', duration: 8000 });
  });
  socket.addEventListener('close', (event) => {
    if (event.code === 4000) return;
    setTimeout(connect, 1500);
  });
}

function sendTo(id, msg) {
  if (state.socket?.readyState === WebSocket.OPEN) state.socket.send(JSON.stringify({ type: 'to', id, msg }));
}

// ---------- Personagens ----------
function lookFor(team, idx) {
  const ctrl = controllerFor(team, idx);
  const own = ctrl;
  const seed = (team === 'blue' ? 3 : 7) + idx * 2;
  // atletas sem celular usam o visual personalizado do time
  const cpu = state.teams[team].cpu[idx];
  return {
    name: own ? own.name : cpu.name,
    title: TITLES[(seed * 3 + (own ? own.joinedAt | 0 : 0)) % TITLES.length],
    accent: own ? own.color : cpu.accent,
    skin: SKIN_TONES[own ? own.skin : cpu.skin],
    hair: HAIR_COLORS[own ? own.hair : cpu.hair],
    hairStyle: HAIR_STYLES[own ? own.hairStyle : cpu.hairStyle],
    number: own ? (own.joinedAt % 17 | 0) + 2 : idx === 0 ? 7 : 10,
    controller: ctrl,
  };
}

// Modelos 3D (pasta models/): carregados em segundo plano. Enquanto carregam, os
// atletas ficam escondidos (para não aparecer o boneco antigo e depois trocar); se
// falharem, entram os bonecos procedurais.
const models = { loading: true, athletes: null, ball: null, plainBall: { geometry: world.ball.geometry, material: world.ball.material } };
Promise.all([Promise.all(MODEL_ORDER.map(loadAthlete)), loadBallModel(COURT.ballR)])
  .then(([athletes, ball]) => {
    models.athletes = athletes;
    models.ball = ball;
  })
  .catch((err) => console.warn('Modelos 3D indisponíveis; usando os bonecos.', err))
  .finally(() => {
    models.loading = false;
    applyAthletes();
  });

let characterSource = null;
function applyAthletes() {
  const use = state.settings.athletes === 'modelos' && models.athletes;
  const ball = use ? models.ball : models.plainBall;
  world.ball.geometry = ball.geometry;
  world.ball.material = ball.material;
  if (characterSource) buildCharacters(characterSource);
}

function buildCharacters(simPlayers) {
  characterSource = simPlayers;
  for (const ch of characters) { scene.remove(ch.root, ch.ring); ch.dispose(); }
  const useModels = state.settings.athletes === 'modelos' && models.athletes;
  const waiting = state.settings.athletes === 'modelos' && models.loading;
  characters = simPlayers.map((p) => {
    const look = lookFor(p.team, p.idx);
    // cada posição tem um modelo (os times se distinguem pela cor da camisa)
    const asset = useModels && models.athletes[(TEAMS.indexOf(p.team) * 2 + p.idx) % models.athletes.length];
    const ch = asset
      ? createModelCharacter(asset, { team: p.team, jersey: TEAM_COLORS[p.team] })
      : createCharacter({ team: p.team, jersey: TEAM_COLORS[p.team], shorts: shade(TEAM_COLORS[p.team], -0.62), accent: look.accent, skin: look.skin, hair: look.hair, hairStyle: look.hairStyle, number: look.number });
    ch.look = look;
    ch.root.visible = !waiting;
    scene.add(ch.root, ch.ring);
    return ch;
  });
}

// No menu os quatro atletas ficam em fila olhando para a câmera (vitrine dos times).
const LINEUP_X = { blue: [-2.7, -1.25], orange: [1.25, 2.7] };
function lobbyLayout() {
  const actors = [];
  for (const team of TEAMS) {
    for (const idx of [0, 1]) {
      actors.push({ id: `${team}${idx}`, team, idx, x: LINEUP_X[team][idx], z: 2.3, faceYaw: 0, speed: 0, anim: null, jump: null, swingAt: null });
    }
  }
  return actors;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('')}`;
}

// Aplica nome e cor de uniforme personalizados (3D, HUD e variáveis CSS).
function applyTeams() {
  for (const team of TEAMS) {
    const t = state.teams[team];
    TEAM_COLORS[team] = t.color;
    TEAM_LABEL[team] = t.name.toUpperCase();
    document.documentElement.style.setProperty(`--${team}`, t.color);
    document.documentElement.style.setProperty(`--${team}-dark`, shade(t.color, -0.3));
  }
}

function buildLobbyActors() {
  lobbyActors = lobbyLayout();
  buildCharacters(lobbyActors);
}

// ---------- Fluxo da partida ----------
function startMatch() {
  unlockAudio();
  endTutorialUi();
  state.keyboard = { blue: false, orange: false };
  state.sim = new VolleySim({
    rules: { pointsPerSet: state.settings.points, setsToWin: state.settings.sets === 3 ? 2 : 1 },
    difficulty: state.settings.difficulty,
    seed: Date.now() & 0xffffffff,
    isHuman,
  });
  buildCharacters(state.sim.players);
  // abertura como no vídeo: passeio pela arena e depois a tela VS
  state.sim.players.forEach((p) => {
    p.x = (p.idx === 0 ? 1.8 : -1.8) * sideOf(p.team);
    p.z = 4 * sideOf(p.team);
    p.faceYaw = null;
    p.anim = null; p.nextAnim = null;
  });
  state.mode = 'intro';
  state.intro = { stage: 'arena', t0: performance.now() };
  state.paused = false;
  $('#pause').hidden = true;
  state.rings.clear();
  state.streaks.clear();
  state.focus.clear();
  state.history = [];
  state.replay = null;
  state.pendingReplay = null;
  state.callout = null;
  state.layoutSig = '';
  world.ball.visible = true;
  $('#menu').hidden = true;
  $('#results').hidden = true;
  $('#victory').hidden = true;
  $('#hud').hidden = false;
  clearTags();
  updateScoreboard();
  world.ball.visible = false;
  $('#hud').hidden = true;
  renderIntroUi();
  sfx.cheer(0.5);
  syncPhones();
}

// ---------- Abertura: passeio pela arena + tela VS (como no vídeo) ----------
const ARENA_SHOT = 2.4;
// cada tomada é um travelling: [de, até, olhar]; entre tomadas a câmera corta
const ARENA_SHOTS = [
  { from: [-14, 8, 21], to: [-10.5, 7.4, 22], look: [0, 1.5, 0] },
  { from: [10, 2, 6.5], to: [10, 2.3, -2.5], look: [0, 1.2, 0] },
  { from: [2.6, 1.3, 12], to: [-2.2, 1.6, 11.4], look: [0, 1.3, 0] },
  // abaixo das luminárias (que ficam a ~9,6 m)
  { orbit: [0.9, 1.7], radius: 10, height: 8.4, look: [0, 0, 0] },
];
const VERSUS_TIME = 8;
const vsCams = { blue: new THREE.PerspectiveCamera(32, 1, 0.1, 200), orange: new THREE.PerspectiveCamera(32, 1, 0.1, 200) };
// o time da direita é desenhado numa textura e recortado na diagonal por cima do da esquerda
const vsTarget = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
const vsOverlay = (() => {
  const geo = new THREE.BufferGeometry();
  const quad = [0.56, 1, 1, 1, 1, 0, 0.56, 1, 1, 0, 0.44, 0];
  geo.setAttribute('position', new THREE.Float32BufferAttribute(quad.flatMap((v, i) => (i % 2 ? [v, 0] : [v])), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(quad, 2));
  const scene2 = new THREE.Scene();
  scene2.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: vsTarget.texture, depthTest: false, depthWrite: false, side: THREE.DoubleSide })));
  return { scene: scene2, cam: new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1) };
})();
const VS_Z = 7;
const VS_DIST = 6.6;
const VS_SPREAD = 0.78;

// Tela VS: o celular mexe o atleta. Levantar = pular; batida no ar = cortada;
// batida no chão = saque; toque = comemorar; stick = andar para os lados.
function vsAction(owner, g) {
  const sim = state.sim;
  const p = sim.players.find((q) => q.team === owner.team && q.idx === owner.slot);
  if (!p) return;
  const t = sim.time;
  const airborne = jumpHeight(p, t) > 0.05;
  if (g === 'up' && !airborne) {
    p.jump = { t0: t + 0.12, dur: 0.8, h: 0.62 };
    p.swingAt = null;
    p.anim = { name: 'spike', t0: t, dur: 0.95 };
    p.vsBusy = t + 0.95;
  } else if (g === 'down' && airborne) {
    p.swingAt = t;
    sfx.hit(0.6);
  } else if (g === 'down') {
    p.anim = { name: 'serve', t0: t, dur: 0.6 };
    p.vsBusy = t + 0.6;
  } else if (g === 'tap') {
    p.anim = { name: 'celebrate', t0: t, dur: 1.1 };
    p.vsBusy = t + 1.1;
  }
  p.cheerAt = Infinity;
}

// o horário do quadro (rAF) pode vir um pouco antes do performance.now() da largada
function introElapsed(now) {
  return Math.max(0, (now - state.intro.t0) / 1000);
}

function skipIntro() {
  if (state.mode !== 'intro' || !state.intro) return;
  if (state.intro.stage === 'arena') startVersus();
  else beginPlay();
}

function startVersus() {
  state.intro = { stage: 'versus', t0: performance.now() };
  // cada dupla em posição de espera, de frente para a sua câmera; um de cada vez comemora
  state.sim.players.forEach((p, i) => {
    const s = sideOf(p.team);
    p.x = (p.idx === 0 ? VS_SPREAD : -VS_SPREAD) * s;
    p.vsBusy = 0;
    p.jump = null;
    p.z = VS_Z * s;
    p.faceYaw = s > 0 ? Math.PI : 0;
    p.speed = 0;
    p.cheerAt = state.sim.time + 1 + [0, 2, 1, 3][i] * 0.95;
    p.anim = { name: 'ready', t0: state.sim.time, dur: 60 };
  });
  for (const team of TEAMS) {
    const s = sideOf(team);
    const cam = vsCams[team];
    cam.position.set(0, 1.35, s * (VS_Z - VS_DIST));
    cam.lookAt(0, 1.0, s * VS_Z);
  }
  sfx.whistle(true);
  sfx.cheer(0.8);
  renderIntroUi();
}

function renderIntroUi() {
  const el = $('#intro');
  const stage = state.mode === 'intro' ? state.intro?.stage : null;
  el.hidden = !stage;
  el.className = `intro ${stage || ''}`;
  if (stage !== 'versus') { $('#vs-plates').innerHTML = ''; return; }
  $('#vs-plates').innerHTML = state.sim.players.map((p, i) => {
    const look = characters[i].look;
    return `<div class="vs-plate ${p.team}" data-i="${i}" style="visibility:hidden"><small>${escapeHtml(look.title)}</small><b>${escapeHtml(look.name)}</b></div>`;
  }).join('');
}

function directIntroCamera(cam, now) {
  const t = introElapsed(now);
  const i = Math.min(ARENA_SHOTS.length - 1, Math.floor(t / ARENA_SHOT));
  const u = Math.min(1, (t - i * ARENA_SHOT) / ARENA_SHOT);
  const shot = ARENA_SHOTS[i];
  if (shot.orbit) {
    const a = shot.orbit[0] + (shot.orbit[1] - shot.orbit[0]) * u;
    cam.position.set(Math.sin(a) * shot.radius, shot.height, Math.cos(a) * shot.radius);
  } else {
    cam.position.set(...shot.from.map((v, k) => v + (shot.to[k] - v) * u));
  }
  cam.lookAt(...shot.look);
  if (t >= ARENA_SHOT * ARENA_SHOTS.length) startVersus();
}

// Tela VS: metade esquerda = azul, direita = rosa, separadas na diagonal.
function renderVersus(now, dt) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  if (vsTarget.width !== size.x || vsTarget.height !== size.y) vsTarget.setSize(size.x, size.y);
  // desloca o enquadramento: a dupla azul fica a ~27% da largura, a rosa a ~73%
  for (const team of TEAMS) {
    const cam = vsCams[team];
    cam.aspect = W / H;
    cam.setViewOffset(W, H, (team === 'blue' ? 0.23 : -0.23) * W, 0, W, H);
    cam.updateProjectionMatrix();
  }
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, W, H);
  renderer.setRenderTarget(vsTarget);
  renderer.render(scene, vsCams.orange);
  renderer.setRenderTarget(null);
  renderer.render(scene, vsCams.blue);
  renderer.autoClear = false;
  renderer.render(vsOverlay.scene, vsOverlay.cam);
  renderer.autoClear = true;
  $('#intro').style.setProperty('--tilt', `${Math.atan((0.12 * W) / H)}rad`);
  // posição de espera; um de cada vez comemora e volta a se agachar
  for (const p of state.sim.players) {
    // stick: anda para os lados, sem sair do seu lugar na dupla
    const stick = controllerFor(p.team, p.idx)?.stick;
    const home = (p.idx === 0 ? VS_SPREAD : -VS_SPREAD) * sideOf(p.team);
    if (stick && Math.abs(stick.x) > 0.15) {
      // câmera de frente para a dupla: a direita da tela é -x para o azul e +x para o rosa
      const dir = p.team === 'blue' ? -stick.x : stick.x;
      p.x = Math.max(home - 0.55, Math.min(home + 0.55, p.x + dir * 2.2 * dt));
      p.speed = Math.abs(stick.x) * 3;
    } else p.speed = 0;
    if (state.sim.time < p.vsBusy) continue;
    const cheering = state.sim.time >= p.cheerAt && state.sim.time < p.cheerAt + 1.1;
    if (cheering && p.anim?.name !== 'celebrate') p.anim = { name: 'celebrate', t0: p.cheerAt, dur: 1.1 };
    if (!cheering && p.anim?.name !== 'ready') p.anim = { name: 'ready', t0: state.sim.time, dur: 60 };
  }
  // placas com título e nome aos pés de cada atleta
  document.querySelectorAll('#vs-plates .vs-plate').forEach((el) => {
    const p = state.sim.players[Number(el.dataset.i)];
    tmp.set(p.x, -0.1, p.z).project(vsCams[p.team]);
    el.style.transform = `translate(${((tmp.x + 1) / 2) * W}px, ${((1 - tmp.y) / 2) * H}px) translate(-50%, 0)`;
    el.style.visibility = '';
  });
  if (introElapsed(now) >= VERSUS_TIME) beginPlay();
}

function beginPlay() {
  state.mode = 'game';
  state.intro = null;
  state.snapCam = true;
  world.ball.visible = true;
  $('#hud').hidden = false;
  renderIntroUi();
  for (const p of state.sim.players) Object.assign(p, { faceYaw: null, jump: null, swingAt: null, speed: 0 });
  state.sim.start();
  showBanner(`Faça ${state.settings.points} pontos para vencer!`, { duration: 2200, band: true });
  syncPhones();
}

function toLobby(screen = 'teams') {
  endTutorialUi();
  state.intro = null;
  $('#intro').hidden = true;
  state.mode = 'lobby';
  state.sim = null;
  state.paused = false;
  state.replay = null;
  state.pendingReplay = null;
  world.ball.visible = true;
  $('#results').hidden = true;
  $('#victory').hidden = true;
  $('#hud').hidden = true;
  $('#pause').hidden = true;
  $('#replay-ui').hidden = true;
  $('#menu').hidden = false;
  menu.open(screen);
  clearTags();
  for (const p of state.players.values()) p.ready = false;
  [...state.players.values()].filter((p) => !p.connected).forEach((p) => state.players.delete(p.id));
  buildLobbyActors();
  syncPhones();
}

// ---------- Tutorial (como o "Como jogar" do vídeo) ----------
// O anfitrião aprende cada movimento com 3 acertos; os outros três atletas são da CPU.
function startTutorial() {
  unlockAudio();
  state.intro = null;
  $('#intro').hidden = true;
  const host = connectedPlayers().find((p) => p.team);
  const team = host?.team || 'blue';
  const idx = host ? host.slot : 0;
  state.keyboard = { blue: false, orange: false };
  if (!host) state.keyboard[team] = true;
  state.tutorial = { team, idx, i: 0, checks: 0, advanceAt: 0 };
  state.sim = new VolleySim({ rules: { pointsPerSet: 99, setsToWin: 1 }, difficulty: 'easy', seed: Date.now() & 0xffffffff, isHuman });
  buildCharacters(state.sim.players);
  state.mode = 'game';
  state.paused = false;
  $('#pause').hidden = true;
  state.rings.clear();
  state.next.clear();
  state.streaks.clear();
  state.focus.clear();
  state.history = [];
  state.replay = null;
  state.pendingReplay = null;
  state.callout = null;
  state.layoutSig = '';
  world.ball.visible = true;
  $('#menu').hidden = true;
  $('#results').hidden = true;
  $('#victory').hidden = true;
  $('#hud').hidden = false;
  $('#hud').classList.add('tutorial-mode');
  $('#tutorial').hidden = false;
  document.body.classList.add('tutorial-on');
  clearTags();
  startLesson(0);
  sfx.whistle(true);
  syncPhones();
}

function startLesson(i) {
  const t = state.tutorial;
  const lesson = LESSONS[i];
  t.i = i;
  t.checks = 0;
  t.advanceAt = 0;
  state.rings.clear();
  state.next.clear();
  $('#tut-tag').textContent = `${i + 1}/${LESSONS.length} · ${lesson.title}`;
  $('#tut-text').innerHTML = lesson.text;
  $('#tut-kind').textContent = lesson.title;
  $('#tut-pose').innerHTML = pictogram(lesson.kind === 'serve' ? 'serveHit' : lesson.kind);
  renderChecks();
  $('#tutorial').classList.remove('done');
  const card = $('#tut-card');
  card.classList.remove('pop');
  void card.offsetWidth;
  card.classList.add('pop');
  state.sim.drill(lesson.kind, state.sim.player(t.team, t.idx), 3.2);
}

function renderChecks() {
  $('#tut-checks').innerHTML = [0, 1, 2].map((n) => `<i class="${n < state.tutorial.checks ? 'on' : ''}">✔</i>`).join('');
}

function tutorialResult(ok) {
  const t = state.tutorial;
  if (!t || t.advanceAt) return;
  if (!ok) return;
  t.checks += 1;
  renderChecks();
  if (t.checks >= 3) {
    $('#tutorial').classList.add('done');
    sfx.perfect();
    sfx.cheer(0.6);
    t.advanceAt = performance.now() + 2000;
  }
}

function updateTutorial(now) {
  const t = state.tutorial;
  if (!t?.advanceAt || now < t.advanceAt || state.paused) return;
  t.advanceAt = 0;
  if (t.i + 1 < LESSONS.length) { startLesson(t.i + 1); return; }
  // fim: volta ao menu principal
  t.advanceAt = Infinity;
  showBanner('Você aprendeu o básico!', { sub: 'Manchete, levantamento, cortada, bloqueio e saque. Agora é jogar!', duration: 3200, band: true });
  setTimeout(() => { if (state.tutorial) toLobby('main'); }, 3400);
}

function endTutorialUi() {
  state.tutorial = null;
  state.next.clear();
  $('#tutorial').hidden = true;
  document.body.classList.remove('tutorial-on');
  $('#hud').classList.remove('tutorial-mode');
}

// ---------- Pausa: continuar, reiniciar ou sair para o menu principal ----------
const PAUSE_ACTIONS = ['resume', 'restart', 'menu'];
function setPaused(value) {
  state.paused = value;
  state.pauseFocus = 0;
  $('#pause').hidden = !value;
  if (value) {
    const m = state.sim.match;
    $('#pause-score').innerHTML = state.tutorial ? `<b>Tutorial · ${escapeHtml(LESSONS[state.tutorial.i].title)}</b>` : `<b class="blue">${escapeHtml(TEAM_LABEL.blue)} ${m.score.blue}</b><i>×</i><b class="orange">${m.score.orange} ${escapeHtml(TEAM_LABEL.orange)}</b>`;
    renderPauseFocus();
  }
  broadcast({ type: 'paused', value });
}

function togglePause() {
  if (state.mode !== 'game' || state.replay) return;
  setPaused(!state.paused);
}

function renderPauseFocus() {
  document.querySelectorAll('#pause-items button').forEach((b, i) => b.classList.toggle('focus', i === state.pauseFocus));
}

function pauseNav(dir) {
  if (dir === 'up' || dir === 'down') {
    state.pauseFocus = (state.pauseFocus + (dir === 'down' ? 1 : -1) + PAUSE_ACTIONS.length) % PAUSE_ACTIONS.length;
    renderPauseFocus();
    sfx.blip();
  } else if (dir === 'ok') pauseAction(PAUSE_ACTIONS[state.pauseFocus]);
  else if (dir === 'back') pauseAction('resume');
}

function pauseAction(action) {
  if (!state.paused) return;
  sfx.blip();
  if (action === 'resume') setPaused(false);
  else if (action === 'restart') { setPaused(false); if (state.tutorial) startTutorial(); else startMatch(); }
  else if (action === 'menu') { setPaused(false); toLobby('main'); }
}

function applyGesture(p, msg, lat) {
  if (state.replay) { state.replay.skip = true; return; }
  if (state.mode === 'intro') {
    // na tela VS o atleta imita o celular; no passeio pela arena, um toque pula
    if (state.intro?.stage === 'versus') vsAction(p, msg.g);
    else if (!msg.free) skipIntro();
    return;
  }
  if (state.mode !== 'game' || state.paused || !state.sim) return;
  const g = ['up', 'down', 'tap'].includes(msg.g) ? msg.g : null;
  if (!g) return;
  const idx = p.slot;
  const ago = Math.max(0, Math.min(200, Number(msg.ago) || 0));
  const lag = Math.min(0.5, ((lat + ago) / 1000) * state.timeScale);
  const aim = Math.max(-1, Math.min(1, Number(msg.aim) || 0));
  // a mira é relativa ao jogador: para o time rosa o eixo x é espelhado
  const worldAim = p.team === 'blue' ? aim : -aim;
  // instante real do gesto no relógio do jogo: o tempo do jogo só avança a cada quadro
  const sinceFrame = ((performance.now() - last) / 1000) * state.timeScale;
  const result = state.sim.input(p.team, idx, g, state.sim.time + sinceFrame - lag, worldAim);
  if (!result) sendTo(p.id, { type: 'feedback', grade: 'wait' });
}

// ---------- Eventos da simulação ----------
function playerById(id) {
  const i = state.sim.players.findIndex((p) => p.id === id);
  return { p: state.sim.players[i], ch: characters[i] };
}

// pulo da cortada: o alto do pulo deve coincidir com a chegada da bola
function jumpText(jumpDt) {
  if (jumpDt == null || Math.abs(jumpDt) <= 0.22) return '';
  return jumpDt < 0 ? 'Pulou cedo' : 'Pulou tarde';
}

function timingText(dt) {
  if (dt == null) return '';
  if (dt < -0.26) return 'Muito cedo';
  if (dt < -0.12) return 'Um pouco cedo';
  if (dt > 0.1) return 'Um pouco tarde';
  return '';
}

// Tempo real (ms) até o jogo andar `simDt` segundos, seguindo a câmera lenta em
// curso do mesmo jeito que o laço de quadros (0,3× até slowUntil, depois volta em
// rampa). Sem isso, o aviso que vai para o celular sai adiantado depois de um saque
// perfeito: ele era calculado antes de a câmera lenta começar.
function realMsUntil(simDt) {
  const step = 1 / 240;
  const slowLeft = Math.max(0, state.slowUntil - performance.now()) / 1000;
  let scale = state.timeScale;
  let left = Math.max(0, simDt);
  let t = 0;
  while (left > 0 && t < 20) {
    scale = t < slowLeft ? SLOW_SCALE : Math.min(1, scale + step * SLOW_RECOVER);
    left -= scale * step;
    t += step;
  }
  return t * 1000;
}

function handleSimEvent(ev) {
  const sim = state.sim;
  switch (ev.type) {
    case 'serve-ready': {
      state.rings.clear();
      updateScoreboard();
      const which = TEAMS.find((t) => ev.status?.[t]);
      if (which) showTeamBanner(which, ev.status[which] === 'match' ? 'Match Point' : 'Set Point');
      sfx.whistle();
      break;
    }
    case 'next':
      if (isHuman(ev.team, Number(ev.player.slice(-1)))) state.next.set(ev.player, ev.kind);
      break;
    case 'drill':
      tutorialResult(ev.ok);
      break;
    case 'prompt': {
      state.next.delete(ev.player);
      const { p } = playerById(ev.player);
      const human = isHuman(p.team, p.idx);
      if (human) state.rings.set(ev.player, { kind: ev.kind, tc: ev.tc, start: sim.time });
      const ctrl = controllerFor(p.team, p.idx);
      if (ctrl) {
        const inMs = ev.tc == null ? null : realMsUntil(ev.tc - sim.time);
        sendTo(ctrl.id, { type: 'prompt', kind: ev.kind, inMs });
      }
      break;
    }
    case 'toss':
      sfx.blip();
      state.rings.delete(ev.player);
      break;
    case 'contact': {
      state.rings.delete(ev.player);
      const { p } = playerById(ev.player);
      const human = isHuman(p.team, p.idx);
      if (ev.grade !== 'miss') {
        const power = ev.kind === 'spike' ? (ev.gesture === 'down' ? 1 : 0.4) : ev.kind === 'serveHit' ? 0.8 : 0.45;
        if (ev.kind === 'set') sfx.set(); else sfx.hit(power);
      }
      // velocidade do saque/cortada em km/h
      const f = sim.ball.flight;
      const kmh = ev.grade !== 'miss' && (ev.kind === 'serveHit' || ev.kind === 'spike') && ev.gesture !== 'tap' && f && !f.net && f.kind !== 'stuff'
        ? Math.round(Math.hypot(f.v.x, f.v.y, f.v.z) * 3.6) : null;
      if (kmh) popSpeed(ev.player, kmh);
      if (human) {
        const good = ev.grade === 'perfect' || ev.grade === 'great';
        const streak = good ? (state.streaks.get(ev.player) || 0) + 1 : 0;
        state.streaks.set(ev.player, streak);
        const timing = ev.grade === 'perfect' || ev.grade === 'great' ? '' : timingText(ev.dt);
        const jump = jumpText(ev.jumpDt);
        const label = ev.far ? 'Longe da bola!' : ev.grade === 'miss' && jump ? `${jump}!` : timing ? `Seu timing foi… ${timing.toUpperCase()}` : jump ? `${GRADE_LABEL[ev.grade]} (${jump.toLowerCase()})` : GRADE_LABEL[ev.grade];
        popGrade(ev.player, label, ev.grade, streak >= 2 ? streak : 0);
        if (ev.grade === 'perfect') sfx.perfect();
      } else if (ev.grade === 'perfect') {
        popGrade(ev.player, GRADE_LABEL.perfect, 'perfect', 0);
      }
      const ctrl = controllerFor(p.team, p.idx);
      if (ctrl) sendTo(ctrl.id, { type: 'feedback', grade: ev.grade, kind: ev.kind, timing: ev.far ? 'Longe da bola' : (ev.grade === 'miss' && jumpText(ev.jumpDt)) || timingText(ev.dt), kmh });
      break;
    }
    case 'block': {
      state.rings.delete(ev.player);
      sfx.hit(0.9);
      popGrade(ev.player, ev.stuffed ? 'Bloqueio!' : 'Tocou!', ev.stuffed ? 'perfect' : 'good', 0);
      const { p } = playerById(ev.player);
      const ctrl = controllerFor(p.team, p.idx);
      if (ctrl) sendTo(ctrl.id, { type: 'feedback', grade: ev.stuffed ? 'perfect' : 'good', kind: 'block' });
      break;
    }
    case 'slowmo':
      // só câmera lenta: a câmera continua fixa atrás do seu atleta para você se posicionar
      state.slowUntil = performance.now() + 600;
      break;
    case 'jump':
      sfx.blip();
      break;
    case 'net':
      sfx.net();
      break;
    case 'bounce':
      sfx.bounce(ev.strength);
      break;
    case 'land':
      state.rings.clear();
      state.next.clear();
      sfx.bounce(6);
      if (!sim.ball.flight?.netFault) state.callout = { x: ev.x, z: ev.z, text: ev.inside ? 'Dentro' : 'Fora', inside: ev.inside, until: performance.now() + 1800 };
      break;
    case 'point': {
      state.rings.clear();
      sfx.whistle();
      sfx.cheer(REPLAY_REASONS.has(ev.reason) ? 1 : 0.6);
      updateScoreboard();
      if (ev.matchWon) showBanner('Fim de jogo!', { duration: 2400, pill: true });
      else if (ev.setWon) showBanner(`SET PARA O ${TEAM_LABEL[ev.team]}!`, { sub: `Sets ${ev.sets.blue} × ${ev.sets.orange}`, duration: 3000, team: ev.team });
      else showBurst(ev.team, ev.reason);
      for (const pl of connectedPlayers()) {
        sendTo(pl.id, { type: 'point', won: pl.team === ev.team, reason: ev.reason, score: ev.score, sets: ev.sets, setWon: ev.setWon, matchWon: ev.matchWon });
      }
      if (state.settings.replays && REPLAY_REASONS.has(ev.reason) && !ev.matchWon) {
        state.pendingReplay = { at: performance.now() + 1500, frames: state.history.filter((f) => f.t >= sim.time - 3.2), team: ev.team };
      }
      break;
    }
    case 'match-over':
      startVictory();
      break;
    default:
  }
}

// ---------- Repetição ----------
function record() {
  const sim = state.sim;
  state.history.push({
    t: sim.time,
    ball: { x: sim.ball.x, y: sim.ball.y, z: sim.ball.z },
    ps: sim.players.map((p) => ({ id: p.id, team: p.team, idx: p.idx, x: p.x, z: p.z, speed: p.speed, anim: p.anim, jump: p.jump, swingAt: p.swingAt })),
  });
  while (state.history.length && sim.time - state.history[0].t > 4) state.history.shift();
}

function startReplay(pending) {
  if (pending.frames.length < 10) return;
  const frames = pending.frames;
  state.replay = { frames, t0: frames[0].t, t1: frames[frames.length - 1].t, start: performance.now(), skip: false, side: Math.random() < 0.5 ? -1 : 1, i: 0 };
  $('#replay-ui').hidden = false;
  state.rings.clear();
  clearTags();
  broadcast({ type: 'replay', value: true });
}

function endReplay() {
  state.replay = null;
  $('#replay-ui').hidden = true;
  broadcast({ type: 'replay', value: false });
}

const REPLAY_SPEED = 0.5;
function playReplay(now, dt) {
  const r = state.replay;
  const rt = r.t0 + ((now - r.start) / 1000) * REPLAY_SPEED;
  $('#replay-bar').style.width = `${Math.min(100, ((rt - r.t0) / (r.t1 - r.t0)) * 100)}%`;
  if (rt >= r.t1 || r.skip) { endReplay(); return; }
  while (r.i < r.frames.length - 2 && r.frames[r.i + 1].t <= rt) r.i += 1;
  const a = r.frames[r.i];
  const b = r.frames[r.i + 1];
  const k = Math.min(1, Math.max(0, (rt - a.t) / Math.max(1e-6, b.t - a.t)));
  const ball = { x: a.ball.x + (b.ball.x - a.ball.x) * k, y: a.ball.y + (b.ball.y - a.ball.y) * k, z: a.ball.z + (b.ball.z - a.ball.z) * k };
  a.ps.forEach((p, i) => {
    const q = b.ps[i];
    animateCharacter(characters[i], { ...p, x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k }, rt, dt * REPLAY_SPEED, ball, false);
  });
  world.ball.position.set(ball.x, ball.y, ball.z);
  const speed = Math.hypot(b.ball.x - a.ball.x, b.ball.y - a.ball.y, b.ball.z - a.ball.z) / Math.max(1e-6, b.t - a.t);
  world.trail.push(ball, speed > 12 ? 0.95 : 0);
  r.ball = ball;
}

// ---------- Vitória ----------
function startVictory() {
  const sim = state.sim;
  const w = sim.match.winner;
  const s = sideOf(w);
  state.mode = 'victory';
  state.victoryUntil = performance.now() + 4800;
  state.rings.clear();
  world.marker.visible = false;
  world.ball.visible = false;
  for (const p of sim.players) {
    const win = p.team === w;
    p.x = win ? (p.idx ? -0.85 : 0.85) : (p.idx ? -1.5 : 1.5);
    p.z = win ? s * 3.1 : -s * 2.8;
    p.tx = p.x; p.tz = p.z;
    p.speed = 0; p.jump = null; p.swingAt = null; p.approach = null; p.nextAnim = null;
    p.anim = { name: win ? 'celebrate' : 'sad', t0: sim.time, dur: 600 };
    p.faceYaw = win ? (s > 0 ? 0 : Math.PI) : null;
  }
  const final = sim.match.setHistory[sim.match.setHistory.length - 1];
  $('#victory-score').innerHTML = `<b class="blue">${final.blue}</b><i>-</i><b class="orange">${final.orange}</b>`;
  $('#victory').className = `victory ${w}`;
  $('#victory').hidden = false;
  $('#hud').hidden = true;
  sfx.cheer(1);
  sfx.perfect();
}

function showResults() {
  state.mode = 'results';
  const sim = state.sim;
  const winner = sim.match.winner;
  $('#victory').hidden = true;
  $('#winner-title').textContent = `TIME ${TEAM_LABEL[winner]} VENCEU!`;
  $('#winner-title').style.color = TEAM_COLORS[winner];
  $('#final-sets').innerHTML = sim.match.setHistory
    .map((s, i) => `<span><small>SET ${i + 1}</small><b class="blue">${s.blue}</b>×<b class="orange">${s.orange}</b></span>`).join('');
  const mvp = sim.players.reduce((a, b) => (b.stats.points > a.stats.points ? b : a));
  $('#stats').innerHTML = sim.players.map((p, i) => {
    const s = p.stats;
    const look = characters[i].look;
    return `<tr class="${p.team}"><td><span class="swatch" style="background:${look.accent}"></span>${escapeHtml(look.name)}${p === mvp && s.points ? ' <em>MVP</em>' : ''}</td><td>${s.points}</td><td>${s.kills}</td><td>${s.blocks}</td><td>${s.aces}</td><td>${s.perfects}</td></tr>`;
  }).join('');
  $('#results').hidden = false;
  for (const pl of connectedPlayers()) {
    const mine = sim.players.filter((sp) => controllerFor(sp.team, sp.idx)?.id === pl.id);
    const stats = mine.reduce((acc, sp) => { for (const k of Object.keys(sp.stats)) acc[k] = (acc[k] || 0) + sp.stats[k]; return acc; }, {});
    sendTo(pl.id, { type: 'results', won: pl.team === winner, winner, sets: sim.match.setHistory, stats, host: pl.id === hostId() });
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---------- HUD ----------
let bannerTimer;
function showBanner(text, { sub = '', duration = 1600, team = null, small = false, versus = false, band = false, pill = false } = {}) {
  const el = $('#banner');
  el.querySelector('.banner-text').textContent = text;
  el.querySelector('.banner-sub').textContent = sub;
  const cls = `banner ${team || ''} ${small ? 'small' : ''} ${versus ? 'versus' : ''} ${band ? 'band' : ''} ${pill ? 'pill' : ''}`;
  el.className = `${cls} show`;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.className = cls; }, duration);
}

function avatarHtml(look) {
  return `<span class="face" style="--accent:${look.accent}"><b>${escapeHtml(look.name[0] || '?')}</b></span>`;
}

function teamSide(team) {
  const looks = state.sim.players.map((p, i) => ({ p, look: characters[i].look })).filter((x) => x.p.team === team);
  return `<div class="burst-faces">${looks.map((x) => `<div>${avatarHtml(x.look)}<small>${escapeHtml(x.look.name)}</small></div>`).join('')}</div>`;
}

// Faixa do ponto: rostos e nomes de cada time com o placar grande (como no vídeo).
let burstTimer;
function showBurst(team, reason) {
  const m = state.sim.match;
  const el = $('#burst');
  el.innerHTML = `
    <div class="burst-side blue ${team === 'blue' ? 'won' : ''}">${teamSide('blue')}<strong>${m.score.blue}</strong></div>
    <div class="burst-reason">${REASON_LABEL[reason] || 'PONTO!'}</div>
    <div class="burst-side orange ${team === 'orange' ? 'won' : ''}"><strong>${m.score.orange}</strong>${teamSide('orange')}</div>`;
  el.className = 'burst show';
  clearTimeout(burstTimer);
  burstTimer = setTimeout(() => { el.className = 'burst'; }, 2200);
}

function showTeamBanner(team, text) {
  const el = $('#burst');
  el.innerHTML = `<div class="burst-side ${team} won solo">${teamSide(team)}<strong class="label">${text}</strong></div>`;
  el.className = 'burst show';
  clearTimeout(burstTimer);
  burstTimer = setTimeout(() => { el.className = 'burst'; }, 1900);
}

// Placar no canto (como no vídeo): uma linha por time com rosto e nome dos dois atletas.
function updateScoreboard() {
  const sim = state.sim;
  if (!sim) return;
  const m = sim.match;
  $('#scoreboard').innerHTML = TEAMS.map((team) => {
    const faces = sim.players.map((p, i) => ({ p, look: characters[i]?.look })).filter((x) => x.p.team === team && x.look)
      .map((x) => `<span class="sb-player">${avatarHtml(x.look)}<small>${escapeHtml(x.look.name)}</small></span>`).join('');
    const sets = state.settings.sets === 3 ? `<span class="sb-sets">${[0, 1].map((i) => `<i class="${i < m.sets[team] ? 'on' : ''}"></i>`).join('')}</span>` : '';
    return `<div class="sb-row ${team}">${faces}<strong class="sb-num ${m.serving === team ? 'serving' : ''}">${m.score[team]}</strong>${sets}</div>`;
  }).join('');
}

function renderMenu() {
  if (state.lobbyDirty) {
    state.lobbyDirty = false;
    menu.mark();
    buildLobbyActors();
  }
  menu.render($('#menu-panel'), $('#menu-side'));
}

// ---------- Stick: cada celular move o próprio atleta ----------
// side (padrão, como no vídeo): o atleta corre sozinho até a bola e o stick só ajusta
// para os lados; free: o stick move para qualquer lado; auto: nada.
function applySticks() {
  const sim = state.sim;
  const mode = state.settings.movement;
  for (const p of sim.players) { p.manual = null; p.lateral = null; }
  if (mode === 'auto') return;
  for (const team of TEAMS) {
    const humans = humansOn(team);
    if (!humans.length) continue;
    const mates = sim.players.filter((p) => p.team === team);
    const s = sideOf(team);
    for (const h of humans) {
      const target = mates[h.slot];
      if (!target) continue;
      const st = h.stick || { x: 0, y: 0 };
      // stick para cima = em direção à rede, direita = direita da câmera do time
      if (mode === 'side') target.lateral = st.x * s;
      else target.manual = { x: st.x * s, z: -st.y * s };
    }
  }
}

// ---------- Viewports (uma câmera por jogador, como no vídeo) ----------
function viewers() {
  const list = connectedPlayers().filter((p) => p.team).map((p) => ({ key: p.id, team: p.team, name: p.name, color: p.color, player: p }));
  for (const team of TEAMS) if (state.keyboard[team] && !humansOn(team).length) list.push({ key: `kb-${team}`, team, name: 'Teclado', color: TEAM_COLORS[team], player: null });
  return list.sort((a, b) => (a.team === b.team ? 0 : a.team === 'blue' ? -1 : 1)).slice(0, 4);
}

function viewports() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const full = { x: 0, y: 0, w: W, h: H };
  if (state.mode !== 'game' || state.replay || state.settings.view === 'single') return [{ key: 'main', team: mainTeam(), viewer: null, ...full }];
  let vs = viewers();
  if (state.tutorial) vs = vs.filter((v) => v.team === state.tutorial.team && (!v.player || v.player.slot === state.tutorial.idx)).slice(0, 1);
  if (vs.length <= 1) return [{ key: vs[0]?.key || 'main', team: vs[0]?.team || mainTeam(), viewer: vs[0] || null, ...full }];
  if (vs.length === 2) return vs.map((v, i) => ({ key: v.key, team: v.team, viewer: v, x: (i * W) / 2, y: 0, w: W / 2, h: H }));
  return vs.map((v, i) => ({ key: v.key, team: v.team, viewer: v, x: ((i % 2) * W) / 2, y: (Math.floor(i / 2) * H) / 2, w: W / 2, h: H / 2 }));
}

// Atleta que a câmera de um jogador acompanha.
function focusFor(vp) {
  const sim = state.sim;
  if (!sim || !vp.viewer) return null;
  const mates = sim.players.filter((p) => p.team === vp.team);
  if (vp.viewer.player) return mates[vp.viewer.player.slot] || mates[0];
  const ringed = mates.find((p) => state.rings.has(p.id));
  if (ringed) state.focus.set(vp.key, ringed.id);
  return mates.find((p) => p.id === state.focus.get(vp.key)) || mates[0];
}

// Atletas controlados pelo dono de uma viewport (o teclado controla o time todo).
function focusIds(vp) {
  return state.sim.players
    .filter((p) => p.team === vp.team && (!vp.viewer.player || p.idx === vp.viewer.player.slot))
    .map((p) => p.id);
}

function updateViewportUi(vps) {
  const sig = vps.map((v) => `${v.key}:${v.x}:${v.y}:${v.w}:${v.h}`).join('|') + state.mode;
  const host = $('#vp-ui');
  if (sig !== state.layoutSig) {
    state.layoutSig = sig;
    host.innerHTML = vps.map((vp, i) => `
      <div class="vp" style="left:${vp.x}px;top:${vp.y}px;width:${vp.w}px;height:${vp.h}px" data-i="${i}">
        ${vps.length > 1 && vp.viewer ? `<span class="vp-name ${vp.team} ${vp.x > 0 ? 'right' : ''}">${escapeHtml(vp.viewer.name)}</span>` : ''}
        <span class="vp-next"><i></i><b><small>Próximo:</small><span></span></b></span>
      </div>`).join('');
    $('#hud').dataset.layout = vps.length >= 3 ? 'quad' : vps.length === 2 ? 'duo' : 'single';
  }
  vps.forEach((vp, i) => {
    const el = host.children[i]?.querySelector('.vp-next');
    if (!el) return;
    let next = null;
    if (state.mode === 'game' && state.sim) {
      const ids = vp.viewer ? focusIds(vp) : [...state.rings.keys()];
      const id = ids.find((x) => state.rings.has(x));
      if (id) next = state.rings.get(id).kind;
      else next = ids.map((x) => state.next.get(x)).find(Boolean) || null;
    }
    el.classList.toggle('show', Boolean(next));
    if (next && el.dataset.kind !== next) {
      el.dataset.kind = next;
      el.querySelector('i').innerHTML = pictogram(next);
      el.querySelector('b span').textContent = KIND_LABEL[next];
      el.className = `vp-next show ${next}`;
    }
    if (!next) el.dataset.kind = '';
  });
}

// ---------- Etiquetas 3D → HTML ----------
const tagPool = new Map();
const tmp = new THREE.Vector3();
function tagFor(key) {
  let el = tagPool.get(key);
  if (!el) {
    el = document.createElement('div');
    el.className = 'tag';
    el.innerHTML = '<div class="ring"><svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="44"/><circle class="progress" cx="50" cy="50" r="44"/></svg><span class="ring-icon"></span><span class="ring-label"></span><span class="arrows">◄ ►</span></div><div class="jump"><span class="jump-bar"><i></i></span><span class="jump-label">PULO</span></div><div class="name"></div><div class="title"></div><div class="badge">Sacador</div><div class="side-arrows">◄ ►</div><div class="pops"></div>';
    $('#tags').appendChild(el);
    tagPool.set(key, el);
  }
  return el;
}

function clearTags() {
  $('#tags').innerHTML = '';
  tagPool.clear();
}

// Sem barra de força (o jogo de referência não tem): só o medidor de pulo.
function updateMeters(el, p, info) {
  const sim = state.sim;
  // medidor de pulo: sobe com o atleta até a altura máxima do salto
  const jump = el.querySelector('.jump');
  const jumping = p.jump && (p.anim?.name === 'spike' || p.anim?.name === 'block') && sim.time < p.jump.t0 + p.jump.dur;
  const showJump = (info && (info.kind === 'spike' || info.kind === 'block')) || (jumping && isHuman(p.team, p.idx));
  jump.classList.toggle('show', Boolean(showJump));
  if (showJump) {
    const h = p.jump ? jumpHeight(p, sim.time) / p.jump.h : 0;
    jump.querySelector('i').style.height = `${Math.min(100, Math.max(0, h * 100))}%`;
    jump.classList.toggle('peak', h > 0.92);
  }
}

function popSpeed(playerId, kmh) {
  for (const vp of viewports()) {
    const el = tagFor(`${vp.key}:${playerId}`).querySelector('.pops');
    const pop = document.createElement('span');
    pop.className = 'pop speed';
    pop.textContent = `${kmh} km/h`;
    el.appendChild(pop);
    setTimeout(() => pop.remove(), 1300);
  }
}

function popGrade(playerId, label, grade, streak) {
  for (const vp of viewports()) {
    const el = tagFor(`${vp.key}:${playerId}`).querySelector('.pops');
    const pop = document.createElement('span');
    pop.className = `pop ${grade}`;
    pop.innerHTML = `${escapeHtml(label)}${streak ? ` <em>×${streak}</em>` : ''}`;
    el.appendChild(pop);
    setTimeout(() => pop.remove(), 1300);
  }
}

function project(vp, cam, x, y, z) {
  tmp.set(x, y, z).project(cam);
  if (tmp.z >= 1 || Math.abs(tmp.x) > 1.15 || Math.abs(tmp.y) > 1.15) return null;
  return [vp.x + ((tmp.x + 1) / 2) * vp.w, vp.y + ((1 - tmp.y) / 2) * vp.h];
}

function updateTags(vps, now) {
  const sim = state.sim;
  const seen = new Set();
  const showNames = state.mode === 'game' || state.mode === 'victory';
  if (sim && showNames && !state.replay) {
    for (const vp of vps) {
      const { cam } = camFor(vp.key, vp.team);
      const own = vp.viewer && vps.length > 1 ? focusIds(vp) : null;
      sim.players.forEach((p, i) => {
        if (own && state.mode === 'game' && !own.includes(p.id)) return;
        if (state.mode === 'victory' && p.team !== sim.match.winner) return;
        const key = `${vp.key}:${p.id}`;
        const ch = characters[i];
        // na vitória o nome fica aos pés dos vencedores, como no vídeo
        const pos = project(vp, cam, p.x, state.mode === 'victory' ? -0.35 : 2.3 + ch.root.position.y, p.z);
        if (!pos) return;
        seen.add(key);
        const el = tagFor(key);
        el.style.display = '';
        el.style.transform = `translate(${pos[0]}px, ${pos[1]}px)`;
        const human = isHuman(p.team, p.idx);
        const nameEl = el.querySelector('.name');
        nameEl.textContent = ch.look.name;
        nameEl.className = `name ${p.team} ${human ? 'human' : 'cpu'}`;
        el.querySelector('.title').textContent = state.mode === 'game' ? '' : ch.look.title;
        const serving = state.mode === 'game' && sim.phase === 'serve' && sim.pending?.player === p && human;
        el.querySelector('.badge').classList.toggle('show', serving);
        // setas ◄ ► (como no vídeo): ajuste para os lados disponível agora
        const canSlide = state.mode === 'game' && state.settings.movement === 'side' && human && sim.phase !== 'dead'
          && !(sim.pending?.player === p && ['receive', 'set', 'spike'].includes(sim.pending.kind)) && !(sim.pending?.player === p && sim.pending.kind === 'serveHit');
        el.querySelector('.side-arrows').classList.toggle('show', canSlide);
        const ring = el.querySelector('.ring');
        const info = state.rings.get(p.id);
        if (info && human && state.mode === 'game') {
          ring.className = `ring show ${info.kind}`;
          ring.querySelector('.ring-icon').textContent = KIND_ICON[info.kind];
          ring.querySelector('.ring-label').textContent = KIND_LABEL[info.kind];
          const total = info.tc == null ? 1 : Math.max(0.2, info.tc - info.start);
          const left = info.tc == null ? 1 : Math.max(0, (info.tc - sim.time) / total);
          ring.querySelector('.progress').style.strokeDashoffset = String(276.5 * (1 - left));
          ring.classList.toggle('hot', info.tc != null && info.tc - sim.time < 0.14);
        } else {
          ring.className = 'ring';
        }
        updateMeters(el, p, info && human && state.mode === 'game' ? info : null);
      });
      const c = state.callout;
      if (c && now < c.until) {
        const pos = project(vp, cam, c.x, 0.3, c.z);
        if (pos) {
          const key = `${vp.key}:callout`;
          seen.add(key);
          const el = tagFor(key);
          el.style.display = '';
          el.className = 'tag callout';
          el.style.transform = `translate(${pos[0]}px, ${pos[1]}px)`;
          el.querySelector('.name').textContent = c.text;
          el.querySelector('.name').className = `name call ${c.inside ? 'in' : 'out'}`;
        }
      }
    }
  }
  for (const [key, el] of tagPool) if (!seen.has(key)) el.style.display = 'none';
}

// ---------- Indicadores 3D: queda da bola, sombra e alcance do pulo ----------
const landingCache = { flight: null, t: null, p: null };
// só bolas que vêm do outro lado ou que vão sair; passe e levantamento não mostram
const LANDING_KINDS = new Set(['serve', 'jump-serve', 'spike', 'feint', 'free', 'stuff', 'shank']);
function updateIndicators(ball) {
  const sim = state.sim;
  const f = sim?.ball.flight;
  let show = false;
  if (sim && state.mode === 'game' && !state.replay && sim.phase === 'rally' && f && LANDING_KINDS.has(f.kind)) {
    if (landingCache.flight !== f) {
      landingCache.flight = f;
      landingCache.t = descendTime(f, COURT.ballR);
      landingCache.p = landingCache.t ? flightPos(f, landingCache.t) : null;
    }
    const left = landingCache.t - sim.time;
    if (landingCache.p && left > 0) {
      show = true;
      const { x, z } = landingCache.p;
      world.marker.position.set(x, 0.025, z);
      world.marker.scale.setScalar(1);
      const color = inBounds({ x, z }) ? TEAM_COLORS[z >= 0 ? 'blue' : 'orange'] : '#ffffff';
      for (const m of world.marker.children) m.material.color.set(color);
    }
  }
  // com o stick: mostra onde ficar para o próximo toque (manchete, levantamento, cortada)
  const pend = sim?.pending;
  if (sim && state.mode === 'game' && !state.replay && pend?.player.manual && ['receive', 'set', 'spike'].includes(pend.kind) && pend.tc > sim.time && f) {
    const cp = flightPos(f, pend.tc);
    show = true;
    world.marker.position.set(cp.x, 0.025, cp.z);
    // o anel tem sempre o tamanho real da área; verde = você está dentro (o corpo encostando na linha conta)
    world.marker.scale.setScalar(1);
    const near = Math.hypot(pend.player.x - cp.x, pend.player.z - cp.z) <= FULL_REACH;
    for (const m of world.marker.children) m.material.color.set(near ? '#2fe39a' : TEAM_COLORS[pend.player.team]);
  }
  world.marker.visible = show;
  const onCourt = state.mode !== 'lobby' && world.ball.visible;
  world.ballShadow.visible = onCourt;
  if (onCourt) {
    world.ballShadow.position.set(ball.x, 0.018, ball.z);
    world.ballShadow.scale.setScalar(Math.max(0.45, 1 - ball.y * 0.1));
    world.ballShadow.material.opacity = 0.4 * Math.max(0.25, 1 - ball.y / 9);
  }
  // aro do alcance máximo para o humano que vai cortar ou bloquear
  let reacher = null;
  if (sim && state.mode === 'game' && !state.replay) {
    for (const [id, info] of state.rings) if (info.kind === 'spike' || info.kind === 'block') reacher = { p: playerById(id).p, kind: info.kind };
  }
  world.reach.visible = Boolean(reacher);
  if (reacher) {
    const { p, kind } = reacher;
    const top = kind === 'spike' ? (p.jump?.h ?? 0.9) + 2.15 : 0.75 + 2.4;
    world.reach.position.set(p.x, 0, p.z);
    world.reach.children[0].position.y = top;
    world.reach.children[1].position.y = top / 2;
    world.reach.children[1].scale.y = top;
    world.reach.children[0].material.opacity = 0.6 + Math.sin(performance.now() / 80) * 0.3;
  }
}

// ---------- Câmera ----------
const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
function directCamera(vp, dt, now) {
  const { cam, look } = camFor(vp.key, vp.team);
  const sim = state.sim;
  const s = sideOf(vp.team);
  let rate = 3.2;
  if (state.mode === 'lobby' || !sim) {
    const screen = menu.screen;
    if (screen === 'teams') {
      camTarget.set(Math.sin(now * 0.0003) * 0.6, 1.9, 8.8);
      lookTarget.set(0, 1.35, 2.3);
    } else if (screen === 'custom') {
      // prévia do time sendo personalizado, de perto
      const cx = (LINEUP_X[menu.team][0] + LINEUP_X[menu.team][1]) / 2;
      // olha um pouco à esquerda para o time aparecer ao lado do painel
      camTarget.set(cx - 0.6, 1.6, 6.6);
      lookTarget.set(cx - 1.3, 1.25, 2.3);
    } else {
      // giro do menu: com raio de 10 m a câmera nunca entra nas copas das árvores
      const a = now * 0.00008;
      camTarget.set(Math.sin(a) * 10, 6.2, Math.cos(a) * 10);
      lookTarget.set(0, 1.4, 1);
    }
  } else if (state.mode === 'intro') {
    directIntroCamera(cam, now);
    return;
  } else if (state.mode === 'victory' || state.mode === 'results') {
    const w = sideOf(sim.match.winner || 'blue');
    const a = Math.sin(now * 0.0003) * 0.6;
    camTarget.set(a, 1.8, w * 7.4);
    lookTarget.set(0, 1.45, w * 3);
  } else if (state.replay?.ball) {
    // repetição: câmera lateral baixa acompanhando a bola
    const b = state.replay.ball;
    camTarget.set(state.replay.side * 9.5, 2.2, b.z * 0.75);
    lookTarget.set(b.x * 0.5, Math.max(1.2, b.y * 0.8), b.z);
    rate = 5;
  } else {
    const b = sim.ball;
    const focus = focusFor(vp);
    if (focus) {
      if (state.settings.movement === 'free') {
        // stick livre: câmera alta atrás do fundo para ver a quadra inteira
        camTarget.set(focus.x * 0.45 + b.x * 0.15, 7.2, s * 13.5);
        lookTarget.set(focus.x * 0.3 + b.x * 0.2, 0, s * 2.2);
      } else {
        // como no vídeo: baixa, logo atrás do próprio atleta, acompanhando ele, rede no meio
        camTarget.set(focus.x * 0.85 + b.x * 0.05, 2.7, s * Math.max(Math.abs(focus.z) + 4.6, 7));
        lookTarget.set(focus.x * 0.6 + b.x * 0.2, 1.6, -s * 3.5);
        // no levantamento e na cortada do seu time a câmera gira para a diagonal,
        // do lado de fora do atleta, e volta para trás quando a bola passa a rede
        const pend = sim.pending;
        if (pend && pend.player.team === vp.team && (pend.kind === 'set' || pend.kind === 'spike')) {
          const sx = focus.x >= 0 ? 1 : -1;
          camTarget.set(Math.max(-6.5, Math.min(6.5, focus.x + sx * 2.9)), pend.kind === 'set' ? 1.7 : 2.1, focus.z + s * 3.8);
          lookTarget.set(focus.x * 0.4 - sx * 1.3, pend.kind === 'set' ? 2.5 : 2.2, -s * 2.4);
          rate = 2.4;
        }
      }
    } else {
      camTarget.set(b.x * 0.3, 6.2, s * 17.5);
      lookTarget.set(b.x * 0.25, 1.0, -s * 1.5);
    }
    const server = sim.player(sim.match.serving, sim.match.serverIndex[sim.match.serving]);
    // o saque da CPU parceira é acompanhado até a bola passar a rede
    const cpuServeFlying = sim.phase === 'rally' && sim.ball.flight?.kind === 'serve' && sim.ball.z * s > 0 && !isHuman(server.team, server.idx);
    if (sim.phase === 'serve' || (sim.phase === 'rally' && sim.ball.flight?.kind === 'toss') || cpuServeFlying) {
      // parceiro da CPU sacando: a câmera vai para trás dele (com parceiro de verdade, cada um fica na sua)
      if (server.team === vp.team && (!focus || focus === server || !isHuman(server.team, server.idx))) {
        // atrás do sacador, centralizada nele mesmo quando ele desliza até a lateral
        camTarget.set(server.x * 0.9, 2.9, server.z + s * 4.4);
        lookTarget.set(server.x * 0.5, 1.8, -s * 3);
      }
    }
  }
  const k = state.snapCam ? 1 : 1 - Math.exp(-dt * rate);
  cam.position.lerp(camTarget, k);
  look.lerp(lookTarget, k);
  cam.lookAt(look);
  if (state.shake > 0 && state.mode === 'game') {
    cam.position.x += (Math.random() - 0.5) * state.shake * 0.4;
    cam.position.y += (Math.random() - 0.5) * state.shake * 0.4;
  }
}

// ---------- Resolução dinâmica ----------
// Mede o FPS a cada ~2 s: abaixo de 45 reduz a resolução interna, acima de 57 recupera.
const MAX_RATIO = Math.min(window.devicePixelRatio || 1, 1.5);
const perf = { frames: 0, time: 0 };
function adaptResolution(dt) {
  perf.frames += 1;
  perf.time += dt;
  if (perf.time < 2) return;
  const fps = perf.frames / perf.time;
  perf.frames = 0;
  perf.time = 0;
  const ratio = renderer.getPixelRatio();
  let next = ratio;
  if (fps < 45 && ratio > 0.6) next = Math.max(0.6, ratio - 0.15);
  else if (fps > 57 && ratio < MAX_RATIO) next = Math.min(MAX_RATIO, ratio + 0.1);
  if (next !== ratio) {
    renderer.setPixelRatio(next);
    resize();
  }
}

// ---------- Loop ----------
let last = performance.now();
const spinAxis = new THREE.Vector3();
function frame(now) {
  // O jogo acompanha o tempo real mesmo com FPS baixo (passos fixos de 1/60 s),
  // senão o timing dos gestos no celular sairia de sincronia com a TV.
  const realDt = Math.min(0.25, (now - last) / 1000);
  last = now;
  adaptResolution(realDt);
  state.timeScale = now < state.slowUntil ? SLOW_SCALE : Math.min(1, state.timeScale + realDt * SLOW_RECOVER);
  const dt = realDt * state.timeScale;
  state.shake = Math.max(0, state.shake - realDt * 1.2);

  if (state.mode === 'victory' && now >= state.victoryUntil) showResults();
  updateTutorial(now);
  document.body.classList.toggle('replaying', Boolean(state.replay));
  if (state.pendingReplay && now >= state.pendingReplay.at && !state.replay) {
    const pending = state.pendingReplay;
    state.pendingReplay = null;
    startReplay(pending);
  }
  const sim = state.sim;
  if (sim && state.mode === 'game' && !state.paused && !state.replay) {
    applySticks();
    for (let left = dt; left > 1e-6; left -= 1 / 60) {
      sim.update(Math.min(1 / 60, left));
      record();
      for (const ev of sim.drainEvents()) handleSimEvent(ev);
      if (state.mode !== 'game') break;
    }
  } else if (sim && state.mode !== 'game' && state.mode !== 'lobby') {
    sim.time += realDt;
  }

  if (state.mode === 'lobby') {
    renderMenu();
    lobbyActors.forEach((a, i) => {
      const featured = menu.screen === 'custom' && a.team === menu.team;
      if (!a.anim || now / 1000 > a.anim.t0 + a.anim.dur + (featured ? 0.6 : 4 + i)) a.anim = { name: 'celebrate', t0: now / 1000, dur: 1.6 };
      animateCharacter(characters[i], a, now / 1000, realDt, { x: a.x, z: 10 }, false);
    });
    // a bola quica no chão na linha dos atletas, no vão entre os dois times (antes ficava no plano da rede)
    world.ball.position.set(0, COURT.ballR + Math.abs(Math.sin(now / 400)) * 1.5, lobbyActors[0]?.z ?? 2.3);
  } else if (state.replay) {
    playReplay(now, realDt);
  } else if (sim) {
    sim.players.forEach((p, i) => animateCharacter(characters[i], p, sim.time, state.mode === 'game' ? dt : realDt, sim.ball, state.mode === 'game' && isHuman(p.team, p.idx)));
    const b = sim.ball;
    world.ball.position.set(b.x, b.y, b.z);
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    if (speed > 0.1) {
      spinAxis.set(b.vz, 0, -b.vx).normalize();
      world.ball.rotateOnWorldAxis(spinAxis, speed * dt * 2.2);
    }
    world.trail.push(b, speed > 13 ? 0.9 : 0);
  }
  updateIndicators(state.replay?.ball || state.sim?.ball || world.ball.position);
  world.crowd.position.y = Math.abs(Math.sin(now / 170)) * (state.mode === 'game' ? 0.05 : 0.02);
  world.tick(realDt, now);

  if (state.mode === 'intro' && state.intro?.stage === 'versus') {
    ballRing.visible = false;
    renderVersus(now, realDt);
    clearTags();
    requestAnimationFrame(frame);
    return;
  }
  const vps = viewports();
  const H = window.innerHeight;
  renderer.setScissorTest(vps.length > 1);
  for (const vp of vps) {
    directCamera(vp, realDt, now);
    const { cam } = camFor(vp.key, vp.team);
    cam.aspect = vp.w / vp.h;
    cam.fov = vps.length >= 3 ? 52 : vps.length === 2 ? 60 : state.mode === 'victory' || state.mode === 'results' ? 38 : state.mode === 'game' ? 50 : 44;
    cam.updateProjectionMatrix();
    // contorno da bola (como no vídeo): aparece quando a bola está longe da câmera
    ballRing.visible = state.mode === 'game' && !state.replay;
    ballRing.material.opacity = Math.max(0, Math.min(1, (cam.position.distanceTo(world.ball.position) - 5) / 4));
    renderer.setViewport(vp.x, H - vp.y - vp.h, vp.w, vp.h);
    renderer.setScissor(vp.x, H - vp.y - vp.h, vp.w, vp.h);
    renderer.render(scene, cam);
  }
  state.snapCam = false;
  updateViewportUi(vps);
  updateTags(vps, now);
  requestAnimationFrame(frame);
}

// ---------- Teclado (para testes sem celular) ----------
const KEYS = {
  KeyW: ['blue', 'up'], Space: ['blue', 'up'], KeyS: ['blue', 'down'], KeyE: ['blue', 'tap'],
  ArrowUp: ['orange', 'up'], ArrowDown: ['orange', 'down'], ShiftRight: ['orange', 'tap'],
};
const AIM_KEYS = { KeyA: ['blue', -1], KeyD: ['blue', 1], ArrowLeft: ['orange', 1], ArrowRight: ['orange', -1] };
window.addEventListener('keydown', (event) => {
  unlockAudio();
  $('#sound-hint').hidden = true;
  if (state.replay && (event.code === 'Space' || event.code === 'Enter')) { state.replay.skip = true; event.preventDefault(); return; }
  if (state.mode === 'intro' && (event.code === 'Space' || event.code === 'Enter')) { skipIntro(); event.preventDefault(); return; }
  if (state.paused) {
    const dir = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Enter: 'ok', Space: 'ok', Escape: 'back' }[event.code];
    if (dir) { event.preventDefault(); pauseNav(dir); }
    return;
  }
  if (state.mode === 'lobby') {
    const dir = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Enter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back' }[event.code];
    if (dir) { event.preventDefault(); menu.nav(dir); }
    return;
  }
  if (event.code === 'Enter') {
    if (state.mode === 'results') startMatch();
    else if (state.mode === 'victory') showResults();
    return;
  }
  if (event.code === 'Escape' || event.code === 'KeyP') {
    if (state.mode === 'game') togglePause();
    else if (state.mode === 'results') toLobby('settings');
    return;
  }
  if (AIM_KEYS[event.code]) { const [team, v] = AIM_KEYS[event.code]; state.aim[team] = v; }
  const bind = KEYS[event.code];
  if (!bind || event.repeat || state.mode !== 'game' || state.paused) return;
  event.preventDefault();
  const [team, g] = bind;
  if (!state.keyboard[team] && humansOn(team).length === 0) state.keyboard[team] = true;
  state.sim.input(team, null, g, state.sim.time, state.aim[team]);
});
window.addEventListener('keyup', (event) => {
  if (AIM_KEYS[event.code]) state.aim[AIM_KEYS[event.code][0]] = 0;
});

window.addEventListener('pointerdown', () => { unlockAudio(); $('#sound-hint').hidden = true; });
$('#again').addEventListener('click', startMatch);
$('#to-lobby').addEventListener('click', () => toLobby('settings'));
$('#replay-skip').addEventListener('click', () => { if (state.replay) state.replay.skip = true; });
$('#menu-panel').addEventListener('click', (event) => menu.click(event.target));
$('#pause-items').addEventListener('click', (event) => {
  const b = event.target.closest('[data-action]');
  if (b) pauseAction(b.dataset.action);
});

const menu = createMenu({
  state, SETTINGS, escapeHtml, sfx, connectedPlayers, humansOn, hostId, startMatch, startTutorial,
  cycleSetting: (key, dir) => cycleSetting(key, dir),
  onTeamsChanged: () => { applyTeams(); state.lobbyDirty = true; syncPhones(); },
  onScreen: () => { state.lobbyDirty = true; syncPhones(); },
});
applyTeams();
buildLobbyActors();
requestAnimationFrame(frame);
createRoom().catch((error) => { $('#qr-loading').textContent = error.message; });
