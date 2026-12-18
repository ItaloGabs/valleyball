// Controle no celular: entrar na sala, montar o atleta e jogar com o movimento do celular.
import { SwingDetector, SENSITIVITY } from './motion.js';

const PLAYER_COLORS = ['#2f7bff', '#ff7a1a', '#13c08a', '#ff4f8b', '#ffd43b', '#9b6bff', '#00c2e0', '#ff5a3c'];
const SKIN_TONES = ['#f3cfb3', '#e0ac85', '#c68863', '#9a6544', '#6e452d'];
const HAIR_COLORS = ['#2b1d16', '#5a3920', '#c58a3d', '#141414', '#9c2f22', '#e8d29a'];
const HAIR_STYLES = ['Curto', 'Rabo', 'Coque', 'Espetado', 'Chanel'];
const SETTING_LABELS = {
  map: ['Mapa', (v) => ({ atrio: 'Átrio', praia: 'Praia', neon: 'Arena noturna', neve: 'Inverno' })[v] || v],
  athletes: ['Atletas', (v) => ({ modelos: 'Modelos 3D', bonecos: 'Bonecos' })[v] || v],
  points: ['Pontos por set', (v) => v],
  sets: ['Partida', (v) => (v === 1 ? '1 set' : 'Melhor de 3')],
  difficulty: ['CPU', (v) => ({ easy: 'Fácil', normal: 'Normal', hard: 'Difícil' })[v]],
  view: ['Tela', (v) => ({ auto: 'Uma por jogador', single: 'Única' })[v]],
  replays: ['Repetições', (v) => (v ? 'Sim' : 'Não')],
  movement: ['Deslocamento', (v) => ({ side: 'Para os lados ◄ ►', free: 'Stick livre', auto: 'Automático' })[v] || v],
};
// hint = toque na tela; move = sensor de movimento (o jeito principal de jogar)
const PROMPTS = {
  toss: { icon: '↑', word: 'SERVIÇO', hint: 'Deslize para cima para lançar a bola', move: 'Levante o celular para jogar a bola para cima' },
  serveHit: { icon: '↓', word: 'SAQUE!', hint: 'Deslize para baixo com a bola no alto · arraste para o lado para mirar', move: 'Agora bata: de cima para baixo, como se acertasse a bola · incline para mirar' },
  receive: { icon: '↑', word: 'MANCHETE!', hint: 'Deslize para cima quando o anel fechar', move: 'Levante o celular quando a bola chegar' },
  set: { icon: '↑', word: 'LEVANTAMENTO!', hint: 'Deslize para cima quando o anel fechar', move: 'Levante o celular para passar ao parceiro' },
  spike: { icon: '↑', word: 'PULE!', hint: 'Deslize ↑ para pular e ↓ para cortar · toque rápido = largada', move: 'Levante o celular para pular, depois bata para baixo para cortar' },
  spikeHit: { icon: '↓', word: 'BATA!', hint: 'Deslize para baixo para cortar · arraste para o lado para mirar', move: 'Bata o celular para baixo para cortar · incline para mirar' },
  block: { icon: '↑', word: 'BLOQUEIO!', hint: 'Deslize para cima quando o rival for cortar · arraste ◄ ► para escolher o lado', move: 'Levante o celular quando o rival cortar · incline para escolher o lado' },
};
const GRADES = { perfect: 'PERFEITO!', great: 'MUITO BEM!', good: 'OK', poor: 'FRACO…', miss: 'ERROU!', wait: 'AINDA NÃO!' };
const REASONS = { ace: 'Ace!', kill: 'Ataque!', block: 'Bloqueio!', out: 'Fora!', net: 'Na rede!', drop: 'A bola caiu!', fault: 'Erro de saque' };

const app = document.querySelector('#app');
const params = new URLSearchParams(location.search);
const room = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* armazenamento indisponível */ } },
};

function session(op, key, value) {
  try { return op === 'get' ? sessionStorage.getItem(key) : op === 'set' ? sessionStorage.setItem(key, value) : sessionStorage.removeItem(key); } catch { return null; }
}

const state = {
  socket: null,
  id: store.get('vp-cid') || '',
  view: 'connecting',
  lobby: null,
  profile: JSON.parse(store.get('vp-profile') || 'null') || { name: '', color: null, skin: null, hair: null, hairStyle: null, team: 'auto' },
  // depois do "Pronto!" a página recarrega (para limpar o "desfazer digitação" do iPhone)
  // e volta direto para o lobby desta sala
  editing: session('get', 'vp-ready') !== room,
  leaving: false,
  prompt: null,
  score: { blue: 0, orange: 0 },
  sets: { blue: 0, orange: 0 },
  results: null,
  motion: store.get('vp-motion') !== 'off', // preferência: jogar pelo movimento
  motionActive: false, // sensor liberado e mandando dados
  sensitivity: store.get('vp-sens') || 'medium',
  paused: false,
  message: '',
  retries: 0,
};

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function send(msg) {
  if (state.socket?.readyState === WebSocket.OPEN) state.socket.send(JSON.stringify(msg));
}

function vibrate(pattern) {
  if ('vibrate' in navigator) navigator.vibrate(pattern);
}

const MENU_NAMES = { main: 'Menu principal', teams: 'Equipes', custom: 'Personalizar times', settings: 'Configurações', howto: 'Como jogar' };

function setTeamTheme(team) {
  document.body.className = `phone ${team || 'neutral'}`;
}

// Nome e cor de uniforme personalizados na TV.
function teamName(team) {
  return (state.lobby?.teams?.[team]?.name || (team === 'blue' ? 'Azul' : 'Rosa')).toUpperCase();
}

function applyTeamColors(teams) {
  if (!teams) return;
  const root = document.documentElement.style;
  for (const [team, t] of Object.entries(teams)) {
    root.setProperty(`--${team}`, t.color);
    root.setProperty(`--${team}-dark`, t.color);
    if (team === state.lobby?.me?.team) document.body.style.setProperty('--team-bg', `linear-gradient(180deg, ${t.color}, color-mix(in srgb, ${t.color} 60%, #000))`);
  }
}

// ---------- Conexão ----------
function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${location.host}/ws?room=${room}&role=controller&cid=${encodeURIComponent(state.id)}`);
  state.socket = socket;
  socket.addEventListener('open', () => { state.retries = 0; });
  socket.addEventListener('message', ({ data }) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    onMessage(msg);
  });
  socket.addEventListener('close', (event) => {
    if (state.leaving) return;
    if (event.code === 4001) { state.view = 'message'; state.message = 'Este controle foi aberto em outra aba.'; render(); return; }
    if (state.view === 'message' && state.fatal) return;
    state.retries += 1;
    state.message = 'Reconectando…';
    if (state.view !== 'game') { state.view = 'connecting'; render(); }
    setTimeout(connect, Math.min(4000, 600 * state.retries));
  });
}

function onMessage(msg) {
  switch (msg.type) {
    case 'welcome':
      state.id = msg.id;
      store.set('vp-cid', msg.id);
      if (state.profile.name) send({ type: 'profile', ...state.profile });
      if (!state.editing) send({ type: 'ready', value: true });
      break;
    case 'error':
      state.view = 'message';
      state.fatal = true;
      state.message = msg.message;
      render();
      break;
    case 'lobby': {
      const first = !state.lobby;
      state.lobby = msg;
      if (msg.score) { state.score = msg.score.score; state.sets = msg.score.sets; }
      if (first) {
        const me = msg.me;
        const p = state.profile;
        p.color ??= me.color; p.skin ??= me.skin; p.hair ??= me.hair; p.hairStyle ??= me.hairStyle;
        if (!p.name) p.name = me.name;
      }
      setTeamTheme(msg.me.team);
      applyTeamColors(msg.teams);
      const before = state.view;
      if (msg.mode === 'lobby') state.view = state.editing ? 'setup' : 'lobby';
      else if (msg.mode === 'game' || msg.mode === 'intro') state.view = 'game';
      else if (msg.mode === 'results' && state.results) state.view = 'results';
      // não recria a tela quando ela já está aberta: no jogo soltaria o stick e na
      // montagem do atleta fecharia o teclado a cada letra digitada
      if (before === 'game' && state.view === 'game') renderPad();
      else if (before === 'setup' && state.view === 'setup') updateSetup();
      else render();
      break;
    }
    case 'prompt':
      state.prompt = { ...msg, at: performance.now() };
      vibrate(30);
      if (msg.inMs != null) setTimeout(() => { if (state.prompt?.at && performance.now() - state.prompt.at >= msg.inMs - 20) vibrate(12); }, Math.max(0, msg.inMs - 40));
      if (state.view !== 'game') { state.view = 'game'; render(); } else renderPad();
      break;
    case 'feedback':
      if (msg.grade !== 'wait') state.prompt = null;
      showGrade(msg.timing && msg.grade !== 'perfect' && msg.grade !== 'great' && msg.grade !== 'wait' ? msg.timing.toUpperCase() : msg.grade, msg.grade, msg.kmh);
      vibrate(msg.grade === 'perfect' ? [30, 40, 30] : msg.grade === 'miss' ? 90 : 25);
      renderPad();
      break;
    case 'point':
      state.prompt = null;
      state.score = msg.score;
      state.sets = msg.sets;
      vibrate(msg.won ? [20, 30, 20] : 60);
      showGrade(msg.won ? `PONTO! ${REASONS[msg.reason] || ''}` : `RIVAL: ${REASONS[msg.reason] || 'ponto'}`, msg.won ? 'perfect' : 'miss');
      renderPad();
      break;
    case 'results':
      state.results = msg;
      state.prompt = null;
      state.view = 'results';
      vibrate(msg.won ? [40, 60, 40, 60, 80] : 120);
      render();
      break;
    case 'replay':
      state.replay = msg.value;
      if (state.view === 'game') renderPad();
      break;
    case 'paused':
      state.paused = msg.value;
      render();
      break;
    case 'screen-lost':
      state.view = 'message';
      state.message = 'A tela principal desconectou. Aguarde ou leia o QR novamente.';
      render();
      break;
    default:
  }
}

// ---------- Telas ----------
function header(extra = '') {
  const menu = room ? '<button class="p-menu-btn" id="menu-btn" type="button" aria-label="Menu">☰</button>' : '';
  return `<header class="p-top"><div class="logo"><span class="logo-ball"></span><span>VOLLEY<b>PARK</b></span></div><span class="p-top-right"><span class="p-pill">${extra || `SALA ${escapeHtml(room)}`}</span>${menu}</span></header>`;
}

function editAthlete() {
  closeMenu();
  state.editing = true;
  session('remove', 'vp-ready');
  send({ type: 'ready', value: false });
  state.view = 'setup';
  render();
}

// ---------- Menu do celular: sair da sala, trocar de sala, editar atleta ----------
function openMenu() {
  closeMenu();
  const sheet = document.createElement('div');
  sheet.className = 'p-sheet';
  sheet.id = 'sheet';
  const inLobby = state.lobby?.mode === 'lobby';
  sheet.innerHTML = `<div class="p-sheet-card">
      <span class="p-label">Sala ${escapeHtml(room)}${state.lobby?.me ? ` · ${escapeHtml(state.lobby.me.name)}` : ''}</span>
      ${inLobby ? '<button class="p-btn ghost dark" data-menu="edit">✏️ Editar atleta</button>' : ''}
      <button class="p-btn ghost dark" data-menu="motion">${state.motion ? '👆 Jogar pelo toque' : '📳 Jogar pelo movimento'}</button>
      <span class="p-label">Entrar em outra sala</span>
      <div class="p-row"><input class="p-input code" id="other-room" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="CÓDIGO"><button class="p-btn" data-menu="join" style="margin-top:0;width:auto">Entrar</button></div>
      <p class="p-status" style="color:var(--muted)">Ou leia o QR da outra TV com a câmera do celular.</p>
      <button class="p-btn danger" data-menu="leave">🚪 Sair da sala</button>
      <button class="p-btn ghost dark" data-menu="close">Fechar</button>
    </div>`;
  document.body.appendChild(sheet);
  sheet.addEventListener('click', (e) => {
    const action = e.target.closest('[data-menu]')?.dataset.menu;
    if (e.target === sheet || action === 'close') closeMenu();
    else if (action === 'edit') editAthlete();
    else if (action === 'motion') {
      state.motion = !state.motion;
      store.set('vp-motion', state.motion ? 'on' : 'off');
      if (state.motion) enableMotion(); else disableMotion();
      closeMenu();
      render();
    } else if (action === 'join') {
      const code = sheet.querySelector('#other-room').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code) leaveRoom(`/phone?room=${encodeURIComponent(code)}`);
    } else if (action === 'leave') leaveRoom('/phone');
  });
}

function closeMenu() {
  document.querySelector('#sheet')?.remove();
}

// Avisa a TV (que libera a vaga na hora) e vai para outra sala ou para a tela de código.
function leaveRoom(next) {
  state.leaving = true;
  send({ type: 'bye' });
  session('remove', 'vp-ready');
  setTimeout(() => { state.socket?.close(); location.href = next; }, 150);
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#menu-btn')) openMenu();
});

// Redesenha a tela atual mantendo a rolagem (senão ela pula para o topo).
let lastView = null;
function render() {
  const scroll = lastView === state.view ? app.querySelector('.p-scroll')?.scrollTop : 0;
  renderView();
  lastView = state.view;
  if (scroll) app.querySelector('.p-scroll')?.scrollTo(0, scroll);
}

function renderView() {
  if (!room) return renderCodeEntry();
  if (state.view === 'connecting') {
    app.innerHTML = `${header()}<h1 class="p-title">Conectando<br>à quadra…</h1><p class="p-status">${escapeHtml(state.message || 'Abrindo a sala na tela principal.')}</p>`;
    return;
  }
  if (state.view === 'message') {
    app.innerHTML = `${header()}<h1 class="p-title">Ops!</h1><p class="p-status">${escapeHtml(state.message)}</p><button class="p-btn" id="reload">Tentar de novo</button>`;
    app.querySelector('#reload').onclick = () => location.reload();
    return;
  }
  if (state.view === 'setup') return renderSetup();
  if (state.view === 'lobby') return renderLobby();
  if (state.view === 'game') return renderGame();
  if (state.view === 'results') return renderResults();
}

function renderCodeEntry() {
  app.innerHTML = `${header('ENTRAR')}
    <h1 class="p-title">Digite o código<br>que aparece na TV</h1>
    <div class="p-card"><input class="p-input code" id="code" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="ABCD"><button class="p-btn" id="go">Entrar</button></div>`;
  const input = app.querySelector('#code');
  const go = () => { if (input.value.trim()) location.href = `/phone?room=${encodeURIComponent(input.value.trim().toUpperCase())}`; };
  app.querySelector('#go').onclick = go;
  input.onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

let profileTimer;
function pushProfile() {
  store.set('vp-profile', JSON.stringify(state.profile));
  clearTimeout(profileTimer);
  profileTimer = setTimeout(() => send({ type: 'profile', ...state.profile }), 150);
}

// Atualiza só o que a TV pode mudar na tela de montagem (time e nomes dos times).
function updateSetup() {
  const me = state.lobby?.me;
  app.querySelectorAll('[data-team]').forEach((b) => {
    b.classList.toggle('on', me?.team === b.dataset.team);
    b.textContent = teamName(b.dataset.team);
  });
}

function renderSetup() {
  const p = state.profile;
  const me = state.lobby?.me;
  const swatches = (list, key, cls = '') => list.map((c, i) => {
    const value = key === 'color' ? c : i;
    return `<button class="p-swatch ${cls} ${p[key] === value ? 'on' : ''}" data-key="${key}" data-value="${value}" style="background:${c}" aria-label="${key} ${i + 1}"></button>`;
  }).join('');
  app.innerHTML = `${header()}
    <div class="p-scroll">
      <h1 class="p-title">Monte seu<br>atleta</h1>
      <div class="p-card">
        <label class="p-label" for="name">Seu nome</label>
        <input class="p-input" id="name" maxlength="14" value="${escapeHtml(p.name)}" autocomplete="off">
        <span class="p-label">Time</span>
        <div class="p-row">
          <button class="p-choice blue ${me?.team === 'blue' ? 'on' : ''}" data-team="blue">${escapeHtml(teamName('blue'))}</button>
          <button class="p-choice orange ${me?.team === 'orange' ? 'on' : ''}" data-team="orange">${escapeHtml(teamName('orange'))}</button>
        </div>
        <span class="p-label">Sua cor (faixa, tênis e número)</span>
        <div class="p-row">${swatches(PLAYER_COLORS, 'color')}</div>
        <span class="p-label">Pele</span>
        <div class="p-row">${swatches(SKIN_TONES, 'skin')}</div>
        <span class="p-label">Cabelo</span>
        <div class="p-row">${swatches(HAIR_COLORS, 'hair')}</div>
        <div class="p-row" style="margin-top:8px">${HAIR_STYLES.map((s, i) => `<button class="p-choice ${p.hairStyle === i ? 'on' : ''}" data-key="hairStyle" data-value="${i}">${s}</button>`).join('')}</div>
      </div>
      <button class="p-btn" id="done">Pronto! ✔</button>
    </div>`;
  app.querySelector('#name').oninput = (e) => { p.name = e.target.value; pushProfile(); };
  app.querySelectorAll('[data-key]').forEach((b) => {
    b.onclick = () => {
      p[b.dataset.key] = b.dataset.key === 'color' ? b.dataset.value : Number(b.dataset.value);
      pushProfile();
      // só troca o destaque do grupo: recriar a tela faria a rolagem pular
      app.querySelectorAll(`[data-key="${b.dataset.key}"]`).forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  app.querySelectorAll('[data-team]').forEach((b) => {
    b.onclick = () => {
      p.team = b.dataset.team;
      pushProfile();
      app.querySelectorAll('[data-team]').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  app.querySelector('#done').onclick = () => {
    state.editing = false;
    send({ type: 'profile', ...state.profile });
    send({ type: 'ready', value: true });
    // O iPhone oferece "Desfazer digitação" ao balançar o celular enquanto a página
    // guarda o texto digitado. Recarregar zera esse histórico; a vaga na sala continua
    // (mesmo id) e a página volta direto para o lobby.
    session('set', 'vp-ready', room);
    document.activeElement?.blur();
    state.leaving = true;
    setTimeout(() => location.replace(location.href), 150);
  };
}

function renderLobby() {
  const l = state.lobby;
  if (!l) return;
  const myTeam = teamName(l.me.team);
  const roster = (team) => l.players.filter((x) => x.team === team)
    .map((x) => `<div><span class="avatar" style="background:${x.color}">${escapeHtml(x.name[0])}</span>${escapeHtml(x.name)} ${x.ready ? '✔' : ''}</div>`).join('') || '<div style="opacity:.6">CPU</div>';
  const settings = Object.entries(SETTING_LABELS).map(([key, [label, fmt]]) => (
    `<button data-setting="${key}" ${l.host ? '' : 'disabled'}><small>${label}</small><b>${fmt(l.settings[key])}</b></button>`
  )).join('');
  const remote = l.host ? `
      <div class="p-card">
        <span class="p-label">Você é o anfitrião 👑 — controle a TV</span>
        <div class="remote">
          <button class="up" data-nav="up" aria-label="Cima">▲</button>
          <button class="left" data-nav="left" aria-label="Esquerda">◄</button>
          <button class="ok" data-nav="ok">OK</button>
          <button class="right" data-nav="right" aria-label="Direita">►</button>
          <button class="down" data-nav="down" aria-label="Baixo">▼</button>
          <button class="back" data-nav="back">Voltar</button>
        </div>
        <p class="remote-screen">Na TV: ${escapeHtml(MENU_NAMES[l.menu] || 'Menu')}</p>
      </div>` : '';
  app.innerHTML = `${header(`TIME ${escapeHtml(myTeam)}`)}
    <div class="p-scroll">
      <h1 class="p-title">Você está<br>na quadra!</h1>
      ${remote}
      <div class="p-card" style="margin-top:12px">
        <span class="p-label">Time ${escapeHtml(teamName('blue').toLowerCase())}</span><div class="p-roster">${roster('blue')}</div>
        <span class="p-label">Time ${escapeHtml(teamName('orange').toLowerCase())}</span><div class="p-roster">${roster('orange')}</div>
      </div>
      <div class="p-card" style="margin-top:12px">
        <span class="p-label">${l.host ? 'Atalhos das configurações' : 'Configurações do anfitrião'}</span>
        <div class="p-settings">${settings}</div>
      </div>
      ${l.host ? '' : '<p class="p-status" style="text-align:center;margin-top:16px">O anfitrião navega pelos menus da TV…</p>'}
      <button class="p-btn ghost" id="edit">Editar atleta</button>
      ${motionCard()}
    </div>`;
  app.querySelectorAll('[data-setting]').forEach((b) => { b.onclick = () => send({ type: 'setting', key: b.dataset.setting }); });
  app.querySelectorAll('[data-nav]').forEach((b) => { b.onclick = () => { send({ type: 'nav', dir: b.dataset.nav }); vibrate(8); }; });
  app.querySelector('#edit').onclick = editAthlete;
  bindMotionButton();
}

// Cartão do sensor no lobby: estado, teste ao vivo, sensibilidade e alternativa por toque.
function motionCard() {
  let status;
  if (!state.motion) status = '<p class="p-status">Você está jogando pelo toque na tela.</p><button class="p-btn" id="motion-on">Jogar pelo movimento 📳</button>';
  else if (!window.isSecureContext) status = '<p class="p-status">⚠️ O sensor só funciona pelo endereço <b>https</b>. Leia o QR Code da TV de novo.</p>';
  else if (!state.motionActive) status = '<button class="p-btn" id="motion-on">Ativar sensor de movimento 📳</button>';
  else status = '<div class="motion-test" id="motion-test"><span class="mt-phone">📱</span><b>Sensor ativo!</b><small>Balance o celular para testar</small></div>';
  return `<div class="p-card" style="margin-top:12px">
      <span class="p-label">Sensor de movimento</span>
      ${status}
      ${state.motion ? `<span class="p-label">Sensibilidade</span><div class="p-row">${Object.entries({ low: 'Baixa', medium: 'Média', high: 'Alta' }).map(([k, label]) => `<button class="p-choice ${state.sensitivity === k ? 'on' : ''}" data-sens="${k}">${label}</button>`).join('')}</div>` : ''}
      ${state.motion ? '<button class="p-btn ghost" id="motion-off" style="margin-top:10px">Prefiro jogar pelo toque</button>' : ''}
    </div>`;
}

function bindMotionButton() {
  app.querySelector('#motion-on')?.addEventListener('click', () => { state.motion = true; store.set('vp-motion', 'on'); enableMotion(); });
  app.querySelector('#motion-off')?.addEventListener('click', () => { state.motion = false; store.set('vp-motion', 'off'); disableMotion(); render(); });
  app.querySelectorAll('[data-sens]').forEach((b) => {
    b.onclick = () => { state.sensitivity = b.dataset.sens; store.set('vp-sens', state.sensitivity); detector.threshold = SENSITIVITY[state.sensitivity]; render(); };
  });
}

function renderGame() {
  const l = state.lobby;
  const team = l?.me.team || 'blue';
  app.innerHTML = `${header(`TIME ${escapeHtml(teamName(team))}`)}
    <div class="p-score"><span class="blue" id="sb">${state.score.blue}</span>×<span class="orange" id="so">${state.score.orange}</span></div>
    <div class="game-area ${l?.settings?.movement === 'auto' ? '' : 'with-stick'}">
    <div class="pad" id="pad">
      <div class="pad-grade" id="grade"></div>
      <div class="pad-ring"><svg viewBox="0 0 200 200"><circle class="track" cx="100" cy="100" r="85"/><circle class="progress" id="ring" cx="100" cy="100" r="85"/></svg><span class="pad-icon" id="icon">●</span></div>
      <div class="pad-word" id="word">PREPARE-SE</div>
      <div class="pad-hint" id="hint">Olhe para a TV. O celular avisa quando for sua vez.</div>
      <div class="pause-actions" id="pause-actions"></div>
    </div>
    ${l?.settings?.movement === 'auto' ? '' : `<div class="stick-zone ${l?.settings?.movement === 'free' ? '' : 'side'}" id="stick"><small>${l?.settings?.movement === 'free' ? 'MOVER · encoste o polegar em qualquer lugar' : '◄ ► PARA OS LADOS · o atleta corre sozinho até a bola'}</small><span class="stick-base"></span><span class="stick-knob"></span></div>`}
    </div>
    <div class="p-tools">
      <button id="motion" class="${state.motion && state.motionActive ? 'on' : ''}">${state.motion && state.motionActive ? '📳 Movimento' : '👆 Toque'}</button>
      <button id="pause">${state.paused ? '▶ Continuar' : '⏸ Pausar'}</button>
    </div>`;
  bindPad(app.querySelector('#pad'));
  const stick = app.querySelector('#stick');
  if (stick) bindStick(stick);
  app.querySelector('#motion').onclick = () => {
    state.motion = !(state.motion && state.motionActive);
    store.set('vp-motion', state.motion ? 'on' : 'off');
    if (state.motion) enableMotion(); else { disableMotion(); render(); }
  };
  app.querySelector('#pause')?.addEventListener('click', () => send(state.paused ? { type: 'pause-action', action: 'resume' } : { type: 'pause' }));
  renderPad();
}

function renderPad() {
  const pad = app.querySelector('#pad');
  if (!pad) return;
  app.querySelector('#sb').textContent = state.score.blue;
  app.querySelector('#so').textContent = state.score.orange;
  const p = state.prompt;
  const ring = app.querySelector('#ring');
  if (state.replay) {
    pad.classList.remove('active');
    app.querySelector('#icon').textContent = '⏩';
    app.querySelector('#word').textContent = 'REPETIÇÃO';
    app.querySelector('#hint').textContent = 'Toque para pular';
    return;
  }
  const pauseBtn = app.querySelector('#pause');
  if (pauseBtn) pauseBtn.textContent = state.paused ? '▶ Continuar' : '⏸ Pausar';
  const actions = app.querySelector('#pause-actions');
  if (state.paused) {
    pad.classList.add('active');
    app.querySelector('#icon').textContent = '⏸';
    app.querySelector('#word').textContent = 'PAUSADO';
    app.querySelector('#hint').textContent = state.lobby?.host ? 'Escolha o que fazer:' : 'O anfitrião pode reiniciar ou sair.';
    if (!actions.childElementCount) {
      actions.innerHTML = `<button class="p-btn" data-pause="resume">▶ Continuar</button>${state.lobby?.host
        ? '<button class="p-btn ghost dark" data-pause="restart">↺ Reiniciar partida</button><button class="p-btn ghost dark" data-pause="menu">⌂ Sair para o menu principal</button>' : ''}`;
      actions.querySelectorAll('[data-pause]').forEach((b) => {
        b.onclick = (e) => { e.stopPropagation(); send({ type: 'pause-action', action: b.dataset.pause }); vibrate(10); };
        b.addEventListener('pointerdown', (e) => e.stopPropagation());
      });
    }
    return;
  }
  if (actions) actions.innerHTML = '';
  if (!p) {
    pad.classList.remove('active');
    app.querySelector('#icon').textContent = '●';
    app.querySelector('#word').textContent = 'AGUARDE';
    const watch = state.motion && !state.motionActive && window.isSecureContext
      ? 'Toque na tela para ativar o movimento 📳'
      : state.motion ? 'Olhe para a TV: o celular vibra quando for sua vez.' : 'Olhe para a TV. O celular avisa quando for sua vez.';
    app.querySelector('#hint').textContent = watch;
    ring.style.transition = 'none';
    ring.style.strokeDashoffset = '0';
    return;
  }
  const info = PROMPTS[p.kind === 'spike' && p.jumped ? 'spikeHit' : p.kind] || PROMPTS.receive;
  pad.classList.add('active');
  app.querySelector('#icon').textContent = info.icon;
  app.querySelector('#word').textContent = info.word;
  app.querySelector('#hint').textContent = state.motion && state.motionActive ? info.move : info.hint;
  if (p.inMs == null) {
    ring.style.transition = 'none';
    ring.style.strokeDashoffset = '0';
  } else {
    const left = Math.max(0, p.inMs - (performance.now() - p.at));
    ring.style.transition = 'none';
    ring.style.strokeDashoffset = '0';
    void ring.getBoundingClientRect();
    ring.style.transition = `stroke-dashoffset ${left}ms linear`;
    ring.style.strokeDashoffset = '534';
  }
}

function showGrade(grade, cls, kmh) {
  const el = app.querySelector('#grade');
  if (!el) return;
  el.textContent = `${GRADES[grade] || grade}${kmh ? ` · ${kmh} km/h` : ''}`;
  el.style.color = (cls || grade) === 'perfect' ? '#c99a00' : (cls || grade) === 'miss' ? '#e0444f' : '#13a36a';
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  if (grade === 'perfect') { const pad = app.querySelector('#pad'); pad.classList.remove('flash-perfect'); void pad.offsetWidth; pad.classList.add('flash-perfect'); }
}

function renderResults() {
  const r = state.results;
  const s = r.stats || {};
  app.innerHTML = `${header()}
    <div class="p-result">
      <h1>${r.won ? 'VITÓRIA! 🏆' : 'Fim de jogo'}</h1>
      <p class="p-status">Time ${r.winner === 'blue' ? 'azul' : 'rosa'} venceu · ${r.sets.map((x) => `${x.blue}×${x.orange}`).join(' · ')}</p>
      <div class="p-card" style="margin-top:14px"><div class="p-stats">
        <div><b>${s.points || 0}</b><small>Pontos</small></div>
        <div><b>${s.perfects || 0}</b><small>Perfeitos</small></div>
        <div><b>${s.kills || 0}</b><small>Ataques</small></div>
        <div><b>${s.blocks || 0}</b><small>Bloqueios</small></div>
        <div><b>${s.aces || 0}</b><small>Aces</small></div>
        <div><b>${s.contacts || 0}</b><small>Toques</small></div>
      </div></div>
      ${r.host ? '<button class="p-btn" id="again">Jogar novamente</button><button class="p-btn ghost" id="lobby">Mudar as configurações</button>' : '<p class="p-status" style="margin-top:16px">O anfitrião escolhe a próxima partida.</p>'}
    </div>`;
  app.querySelector('#again')?.addEventListener('click', () => send({ type: 'again' }));
  app.querySelector('#lobby')?.addEventListener('click', () => { send({ type: 'lobby' }); state.results = null; });
}

// ---------- Stick virtual (movimento do atleta) ----------
// Joystick flutuante: nasce onde o dedo encosta; envia o vetor ~20 vezes por segundo.
function bindStick(zone) {
  const base = zone.querySelector('.stick-base');
  const knob = zone.querySelector('.stick-knob');
  const R = 60;
  let origin = null;
  let vec = { x: 0, y: 0 };
  let lastSent = { x: 0, y: 0, t: 0 };
  const place = (el, x, y) => { el.style.left = `${x}px`; el.style.top = `${y}px`; };
  const center = () => { const r = zone.getBoundingClientRect(); return { x: r.width / 2, y: r.height * 0.55 }; };
  const flush = (force = false) => {
    const now = performance.now();
    const changed = Math.abs(vec.x - lastSent.x) + Math.abs(vec.y - lastSent.y) > 0.04;
    if (force || (changed && now - lastSent.t > 45)) {
      send({ type: 'stick', x: Number(vec.x.toFixed(2)), y: Number(vec.y.toFixed(2)) });
      lastSent = { ...vec, t: now };
    }
  };
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    zone.setPointerCapture?.(e.pointerId);
    const r = zone.getBoundingClientRect();
    origin = { x: e.clientX - r.left, y: e.clientY - r.top };
    place(base, origin.x, origin.y);
    place(knob, origin.x, origin.y);
  });
  zone.addEventListener('pointermove', (e) => {
    if (!origin) return;
    const r = zone.getBoundingClientRect();
    let dx = e.clientX - r.left - origin.x;
    // no modo do vídeo o stick só vai para os lados
    let dy = zone.classList.contains('side') ? 0 : e.clientY - r.top - origin.y;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
    place(knob, origin.x + dx, origin.y + dy);
    const mag = Math.min(1, len / R);
    vec = mag < 0.15 ? { x: 0, y: 0 } : { x: dx / R, y: -dy / R };
    flush();
  });
  const release = () => {
    origin = null;
    vec = { x: 0, y: 0 };
    const c = center();
    place(base, c.x, c.y);
    place(knob, c.x, c.y);
    flush(true);
  };
  zone.addEventListener('pointerup', release);
  zone.addEventListener('pointercancel', release);
  const timer = setInterval(() => {
    if (!zone.isConnected) { clearInterval(timer); return; }
    if (origin) flush();
  }, 60);
}

// ---------- Gestos por toque ----------
// ago = quantos ms atrás o golpe realmente aconteceu (pico do movimento)
function gesture(g, aim = 0, ago = 0) {
  send({ type: 'g', g, aim: Math.max(-1, Math.min(1, aim)), ago: Math.round(ago) });
  if (state.prompt?.kind === 'spike' && g === 'up' && !state.prompt.jumped) {
    state.prompt.jumped = true;
    renderPad();
  }
  vibrate(12);
}

function bindPad(pad) {
  let start = null;
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    // na repetição, tocar na tela pula (vale com o sensor ligado também)
    if (state.replay) { send({ type: 'skip' }); vibrate(10); start = null; return; }
    // toque que ativou o sensor, ou sensor ativo: o golpe vem do movimento, não do toque
    if (activationTaps.has(e) || (state.motion && state.motionActive)) { start = null; return; }
    pad.setPointerCapture?.(e.pointerId);
    start = { x: e.clientX, y: e.clientY, t: performance.now(), fired: false };
    spawnTrail(pad, e);
  });
  pad.addEventListener('pointermove', (e) => {
    if (!start || start.fired) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) > 34 && Math.abs(dy) > Math.abs(dx) * 0.6) {
      start.fired = true;
      gesture(dy < 0 ? 'up' : 'down', dx / 90);
      spawnTrail(pad, e);
    }
  });
  const end = (e) => {
    if (!start) return;
    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (!start.fired && moved < 24 && performance.now() - start.t < 320) gesture('tap');
    else if (!start.fired && Math.abs(e.clientY - start.y) > 20) gesture(e.clientY < start.y ? 'up' : 'down', (e.clientX - start.x) / 90);
    start = null;
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', () => { start = null; });
}

function spawnTrail(pad, e) {
  const rect = pad.getBoundingClientRect();
  const dot = document.createElement('span');
  dot.className = 'pad-trail';
  dot.style.left = `${e.clientX - rect.left}px`;
  dot.style.top = `${e.clientY - rect.top}px`;
  pad.appendChild(dot);
  dot.animate([{ opacity: 1, transform: 'translate(-50%,-50%) scale(.4)' }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.8)' }], { duration: 380 }).onfinish = () => dot.remove();
}

// ---------- Gestos por movimento (como um Joy-Con) ----------
// O celular só manda o golpe quando é a sua vez (há um pedido ativo): mexer à toa
// não atrapalha. Levantar = manchete/levantamento/bloqueio/lançar o saque;
// bater = saque/cortada. A inclinação lateral mira.
const detector = new SwingDetector({ threshold: SENSITIVITY[state.sensitivity] || SENSITIVITY.medium });
let tilt = 0;

function onOrientation(e) {
  if (e.gamma != null) tilt = Math.max(-1, Math.min(1, e.gamma / 35));
}

function onDeviceMotion(e) {
  const aig = e.accelerationIncludingGravity;
  if (!aig || aig.x == null) return;
  if (!state.motionActive) { state.motionActive = true; refreshMotionUi(); }
  // esperando a batida (saque já lançado ou cortada depois do pulo): aceita um golpe
  // mais curto, como a batida no ar com o braço levantado
  // o limite muda com o que o jogo espera: levantar aceita um movimento bem mais curto
  // (braço já a meia altura); a batida aceita a batida curta no ar
  const p = state.prompt;
  const hitExpected = p && (p.kind === 'serveHit' || (p.kind === 'spike' && p.jumped));
  const raiseExpected = p && !hitExpected;
  const base = SENSITIVITY[state.sensitivity] || SENSITIVITY.medium;
  detector.threshold = base * (raiseExpected ? 0.6 : hitExpected ? 0.75 : 1);
  const swing = detector.sample(aig, e.acceleration, performance.now(), e.rotationRate);
  if (swing) onSwing(swing);
}

function onSwing(swing) {
  const test = app.querySelector('#motion-test');
  if (test) {
    test.querySelector('b').textContent = swing.direction === 'up' ? 'Para cima ↑' : 'Batida ↓';
    test.classList.remove('hit');
    void test.offsetWidth;
    test.classList.add('hit');
    vibrate(20);
  }
  const p = state.prompt;
  // na apresentação (tela VS) o atleta imita o movimento: levantar = pular, batida = cortar
  if (state.motion && !p && state.view === 'game' && state.lobby?.mode === 'intro') {
    send({ type: 'g', g: swing.direction, free: true });
    vibrate(12);
    return;
  }
  if (!state.motion || !p || state.view !== 'game' || state.paused) return;
  // na cortada o primeiro movimento é o pulo (para cima) e o segundo, a batida
  const g = p.kind === 'serveHit' || (p.kind === 'spike' && p.jumped) ? 'down' : 'up';
  gesture(g, tilt, performance.now() - swing.t);
  const pad = app.querySelector('#pad');
  pad?.classList.remove('swing');
  void pad?.offsetWidth;
  pad?.classList.add('swing');
}

let listening = false;
function listen(on) {
  if (on === listening) return;
  listening = on;
  const fn = on ? window.addEventListener : window.removeEventListener;
  fn.call(window, 'devicemotion', onDeviceMotion);
  fn.call(window, 'deviceorientation', onOrientation);
}

// Atualiza só o que mostra o estado do sensor. Nunca recria a tela de montagem do
// atleta: recriar a tela por baixo do dedo trava a rolagem e fecha o teclado.
function refreshMotionUi() {
  if (state.view === 'lobby') render();
  else if (state.view === 'game') {
    const btn = app.querySelector('#motion');
    if (btn) {
      const on = state.motion && state.motionActive;
      btn.classList.toggle('on', on);
      btn.textContent = on ? '📳 Movimento' : '👆 Toque';
    }
    renderPad();
  }
}

async function enableMotion() {
  if (!window.isSecureContext || !('DeviceMotionEvent' in window)) { refreshMotionUi(); return; }
  try {
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      const answer = await DeviceMotionEvent.requestPermission();
      if (answer !== 'granted') throw new Error('permissão negada');
    }
    if (typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission().catch(() => {});
    listen(true);
  } catch (error) {
    state.message = `Não foi possível ativar o sensor (${error.message}).`;
  }
  refreshMotionUi();
}

function disableMotion() {
  listen(false);
  state.motionActive = false;
}

// Sem pedido de permissão o sensor já começa ouvindo. Com pedido (iPhone e Chrome
// recente) ele precisa de um toque: qualquer toque na tela serve, inclusive depois
// de recarregar a página no meio da partida.
if (state.motion && window.isSecureContext && 'DeviceMotionEvent' in window && typeof DeviceMotionEvent.requestPermission !== 'function') listen(true);
// Pede a permissão uma vez por abertura da página (sem insistir a cada toque) e
// nunca na montagem do atleta, onde o toque é para rolar, digitar e escolher.
const activationTaps = new WeakSet();
let motionAsked = false;
document.addEventListener('pointerdown', (e) => {
  if (motionAsked || state.view === 'setup' || !state.motion || listening) return;
  if (!window.isSecureContext || !('DeviceMotionEvent' in window)) return;
  motionAsked = true;
  activationTaps.add(e);
  enableMotion();
}, { capture: true });

if (room) connect();
render();
