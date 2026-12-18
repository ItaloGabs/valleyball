// Menus da TV em janelas (Principal → Equipes → Personalizar → Configurações → Como jogar).
// Navegação por setas/OK/Voltar vinda do celular do anfitrião, do teclado ou do mouse.
import { SKIN_TONES, HAIR_COLORS } from './characters.js';

export const TEAM_NAMES = ['Azul', 'Rosa', 'Tubarões', 'Raios', 'Fênix', 'Ondas', 'Trovão', 'Cometas', 'Panteras', 'Furacão'];
export const UNIFORM_COLORS = ['#2f86ff', '#ff4f9a', '#13c08a', '#ff7a1a', '#9b6bff', '#e8322c', '#00b8d9', '#f2b705', '#1d2a4a'];
export const ACCENT_COLORS = ['#ffffff', '#ffd43b', '#13c08a', '#7b5cff', '#ff4f8b', '#00c2e0', '#ff7a1a', '#1d2a4a'];
export const CPU_NAMES = ['Rafa', 'Lia', 'Caio', 'Nina', 'Duda', 'Léo', 'Bia', 'Theo', 'Malu', 'Enzo', 'Gabi', 'Davi'];
const HAIR_STYLE_LABELS = ['Curto', 'Rabo de cavalo', 'Coque', 'Espetado', 'Chanel'];

export function defaultTeams() {
  return {
    blue: { name: 'Azul', color: '#2f86ff', cpu: [
      { name: 'Rafa', skin: 1, hair: 0, hairStyle: 0, accent: '#ffffff' },
      { name: 'Lia', skin: 3, hair: 4, hairStyle: 1, accent: '#ffd43b' },
    ] },
    orange: { name: 'Rosa', color: '#ff4f9a', cpu: [
      { name: 'Caio', skin: 2, hair: 3, hairStyle: 3, accent: '#13c08a' },
      { name: 'Nina', skin: 0, hair: 2, hairStyle: 4, accent: '#7b5cff' },
    ] },
  };
}

const cycle = (list, value, dir, skip = null) => {
  let i = list.indexOf(value);
  for (let n = 0; n < list.length; n += 1) {
    i = (i + dir + list.length) % list.length;
    if (list[i] !== skip) return list[i];
  }
  return value;
};

const HOWTO = [
  ['📱', 'Segure como um controle', 'Olhos na TV: o celular vibra na sua vez. O atleta corre sozinho até a bola; o stick ajusta para os lados ◄ ►.'],
  ['↑', 'Manchete', 'Levante o celular quando a bola chegar. O atleta corre sozinho até ela.'],
  ['↑', 'Levantamento', 'Levante o celular de novo para passar a bola ao parceiro.'],
  ['↓', 'Cortada', 'Levante o celular para pular e bata: vale a batida curta no ar ou o movimento inteiro para baixo.'],
  ['↑', 'Bloqueio', 'Levante o celular quando o rival cortar. Incline para escolher o lado.'],
  ['⚡', 'Saque', 'Levante para lançar a bola e bata quando ela descer: o saque sempre passa. Na hora certa sai o saque viagem.'],
];

export function createMenu(ctx) {
  const { state, escapeHtml } = ctx;
  let screen = 'main';
  let focus = 0;
  let team = 'blue';
  const stack = [];
  let dirty = true;

  const setting = (key) => {
    const def = ctx.SETTINGS[key];
    return { kind: 'row', label: def.label, value: () => def.format(state.settings[key]), left: () => ctx.cycleSetting(key, -1), right: () => ctx.cycleSetting(key, 1) };
  };
  const back = { kind: 'button', label: 'Voltar', ok: () => goBack() };

  function teamChanged() { ctx.onTeamsChanged(); dirty = true; }

  function athleteRows(idx) {
    const t = state.teams[team];
    const human = ctx.humansOn(team)[idx];
    if (human) return [{ kind: 'info', label: `Atleta ${idx + 1}`, value: () => `${human.name} · 📱 edita no celular`, swatch: human.color }];
    const look = t.cpu[idx];
    const set = (key, list, dir) => { look[key] = typeof look[key] === 'number' ? (look[key] + dir + list.length) % list.length : cycle(list, look[key], dir); teamChanged(); };
    return [
      { kind: 'row', label: `Atleta ${idx + 1} · Nome`, value: () => look.name, left: () => set('name', CPU_NAMES, -1), right: () => set('name', CPU_NAMES, 1) },
      { kind: 'row', label: 'Pele', value: () => '', swatch: () => SKIN_TONES[look.skin], left: () => set('skin', SKIN_TONES, -1), right: () => set('skin', SKIN_TONES, 1) },
      { kind: 'row', label: 'Cabelo', value: () => '', swatch: () => HAIR_COLORS[look.hair], left: () => set('hair', HAIR_COLORS, -1), right: () => set('hair', HAIR_COLORS, 1) },
      { kind: 'row', label: 'Penteado', value: () => HAIR_STYLE_LABELS[look.hairStyle], left: () => set('hairStyle', HAIR_STYLE_LABELS, -1), right: () => set('hairStyle', HAIR_STYLE_LABELS, 1) },
      { kind: 'row', label: 'Cor de destaque', value: () => '', swatch: () => look.accent, left: () => set('accent', ACCENT_COLORS, -1), right: () => set('accent', ACCENT_COLORS, 1) },
    ];
  }

  const SCREENS = {
    main: {
      title: 'Menu principal',
      items: () => [
        { kind: 'primary', label: 'Jogar', ok: () => go('teams') },
        { kind: 'button', label: 'Personalizar times', ok: () => go('custom') },
        { kind: 'button', label: 'Configurações', ok: () => go('settings') },
        { kind: 'button', label: 'Tutorial: aprender jogando', ok: () => ctx.startTutorial() },
        { kind: 'button', label: 'Como jogar', ok: () => go('howto') },
      ],
    },
    teams: {
      title: 'Equipes',
      items: () => [
        { kind: 'primary', label: ctx.connectedPlayers().length ? 'Começar partida' : 'Jogar contra a CPU', ok: () => ctx.startMatch() },
        setting('map'),
        setting('athletes'),
        setting('difficulty'),
        setting('points'),
        { kind: 'button', label: 'Personalizar times', ok: () => go('custom') },
        back,
      ],
    },
    custom: {
      title: 'Personalizar times',
      items: () => {
        const t = state.teams[team];
        const other = state.teams[team === 'blue' ? 'orange' : 'blue'];
        const switchTeam = () => { team = team === 'blue' ? 'orange' : 'blue'; dirty = true; ctx.onScreen(screen, team); };
        return [
          { kind: 'row', label: 'Time', value: () => `${t.name}`, swatch: () => t.color, left: switchTeam, right: switchTeam },
          { kind: 'row', label: 'Nome do time', value: () => t.name, left: () => { t.name = cycle(TEAM_NAMES, t.name, -1, other.name); teamChanged(); }, right: () => { t.name = cycle(TEAM_NAMES, t.name, 1, other.name); teamChanged(); } },
          { kind: 'row', label: 'Uniforme', value: () => '', swatch: () => t.color, left: () => { t.color = cycle(UNIFORM_COLORS, t.color, -1, other.color); teamChanged(); }, right: () => { t.color = cycle(UNIFORM_COLORS, t.color, 1, other.color); teamChanged(); } },
          ...athleteRows(0),
          ...athleteRows(1),
          back,
        ];
      },
    },
    settings: {
      title: 'Configurações',
      items: () => [...Object.keys(ctx.SETTINGS).map(setting), back],
    },
    howto: {
      title: 'Como jogar',
      items: () => [{ kind: 'primary', label: 'Começar o tutorial', ok: () => ctx.startTutorial() }, back],
    },
  };

  function focusable(items) {
    return items.map((it, i) => (it.kind === 'info' ? -1 : i)).filter((i) => i >= 0);
  }

  function go(next) {
    stack.push({ screen, focus });
    screen = next;
    focus = 0;
    dirty = true;
    ctx.sfx.blip();
    ctx.onScreen(screen, team);
  }

  function goBack() {
    if (!stack.length) return;
    ({ screen, focus } = stack.pop());
    dirty = true;
    ctx.sfx.blip();
    ctx.onScreen(screen, team);
  }

  function nav(dir) {
    const items = SCREENS[screen].items();
    const order = focusable(items);
    let pos = Math.max(0, order.indexOf(focus));
    const item = items[order[pos]];
    if (dir === 'up' || dir === 'down') {
      pos = (pos + (dir === 'down' ? 1 : -1) + order.length) % order.length;
      focus = order[pos];
      ctx.sfx.blip();
    } else if (dir === 'left' && item?.left) item.left();
    else if (dir === 'right' && item?.right) item.right();
    else if (dir === 'ok') { if (item?.ok) item.ok(); else if (item?.right) item.right(); }
    else if (dir === 'back') goBack();
    dirty = true;
  }

  function sideHtml() {
    if (screen === 'howto') {
      return `<div class="howto-grid">${HOWTO.map(([icon, title, text]) => `<div class="howto-card"><span>${icon}</span><b>${title}</b><p>${text}</p></div>`).join('')}</div>`;
    }
    if (screen === 'teams') {
      const host = ctx.hostId();
      const column = (tm) => {
        const humans = ctx.humansOn(tm);
        const t = state.teams[tm];
        return `<div class="team-card ${tm}"><h3><span class="dot"></span>${escapeHtml(t.name)}</h3><div class="slots">${[0, 1].map((slot) => {
          const p = humans[slot];
          if (p) return `<div class="slot filled"><span class="avatar" style="background:${p.color}">${escapeHtml(p.name[0])}</span><span><b>${escapeHtml(p.name)}${p.id === host ? ' 👑' : ''}</b><small>${p.ready ? 'Pronto!' : 'Escolhendo visual…'}</small></span><span class="state ${p.ready ? 'ok' : ''}">${p.ready ? '✔' : '📱'}</span></div>`;
          const cpu = t.cpu[slot];
          const label = humans.length === 1 ? `Parceiro de ${escapeHtml(humans[0].name)}` : 'Leia o QR para entrar';
          return `<div class="slot empty"><span class="avatar" style="background:${cpu.accent};color:#12203f">${escapeHtml(cpu.name[0])}</span><span><b>${escapeHtml(cpu.name)} · CPU</b><small>${label}</small></span></div>`;
        }).join('')}</div></div>`;
      };
      return `<div class="teams">${column('blue')}<div class="vs">×</div>${column('orange')}</div>`;
    }
    if (screen === 'main') {
      const players = ctx.connectedPlayers();
      return `<div class="main-players">${players.length
        ? players.map((p) => `<span class="avatar" style="background:${p.color}" title="${escapeHtml(p.name)}">${escapeHtml(p.name[0])}</span>`).join('') + `<small>${players.length} ${players.length === 1 ? 'celular conectado' : 'celulares conectados'}</small>`
        : '<small>Nenhum celular ainda — leia o QR para entrar</small>'}</div>`;
    }
    return '';
  }

  function render(panel, side) {
    if (!dirty) return;
    dirty = false;
    const def = SCREENS[screen];
    const items = def.items();
    const order = focusable(items);
    if (!order.includes(focus)) focus = order[0] ?? 0;
    const crumbs = [...stack.map((x) => x.screen), screen].map((s) => SCREENS[s].title).join(' › ');
    panel.innerHTML = `
      <p class="menu-crumb">${escapeHtml(crumbs)}</p>
      <h2 class="menu-title">${def.title}</h2>
      <div class="menu-items">${items.map((it, i) => {
        const swatch = typeof it.swatch === 'function' ? it.swatch() : it.swatch;
        const value = it.value ? it.value() : '';
        const arrows = it.kind === 'row';
        return `<div class="menu-item ${it.kind} ${i === focus ? 'focus' : ''}" data-i="${i}">
          <span class="mi-label">${escapeHtml(it.label)}</span>
          ${arrows ? '<button class="mi-arrow" data-dir="left" type="button">‹</button>' : ''}
          ${swatch ? `<span class="mi-swatch" style="background:${swatch}"></span>` : ''}
          ${value ? `<span class="mi-value">${escapeHtml(value)}</span>` : ''}
          ${arrows ? '<button class="mi-arrow" data-dir="right" type="button">›</button>' : ''}
        </div>`;
      }).join('')}</div>`;
    side.innerHTML = sideHtml();
    side.className = `menu-side ${screen}`;
    panel.querySelector('.menu-item.focus')?.scrollIntoView({ block: 'nearest' });
  }

  function click(target) {
    const row = target.closest('.menu-item');
    if (!row) return;
    const i = Number(row.dataset.i);
    const items = SCREENS[screen].items();
    if (items[i]?.kind === 'info') return;
    focus = i;
    const dir = target.closest('.mi-arrow')?.dataset.dir;
    if (dir) nav(dir);
    else nav('ok');
  }

  return {
    nav, render, click,
    get screen() { return screen; },
    get team() { return team; },
    open(next) { stack.length = 0; if (next !== 'main') stack.push({ screen: 'main', focus: 0 }); screen = next; focus = 0; dirty = true; ctx.onScreen(screen, team); },
    mark() { dirty = true; },
  };
}
