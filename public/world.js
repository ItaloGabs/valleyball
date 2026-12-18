// Cenários 3D. O Átrio segue os vídeos de referência (teto de vidro, vigas que
// projetam faixas de sombra, janelões com a cidade, quadra coral); Praia, Arena
// noturna e Inverno são mapas extras. Tudo é gerado no código, texturas em <canvas>.
// A quadra, a rede, a bola e os indicadores são comuns; o resto troca com setMap().
import * as THREE from '/vendor/three.module.js';
import { COURT, REACH_RADIUS } from './sim.js';
import { MeshBuilder, placed } from './geometry.js';

export const TEAM_COLORS = { blue: '#2f86ff', orange: '#ff4f9a' };
export const MAPS = { atrio: 'Átrio', praia: 'Praia', neon: 'Arena noturna', neve: 'Inverno' };
const PX = 64; // pixels por metro na textura da quadra

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function texture(c, { repeat, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

function grain(ctx, w, h, amount = 10) {
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function rand(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// Areia: manchas suaves, grãos claros/escuros e marcas de vento.
function paintSand(g, w, h, seed, base = '#e8cc98') {
  const r = rand(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 900; i += 1) {
    g.fillStyle = r() < 0.5 ? `rgba(160,118,64,${0.04 + r() * 0.06})` : `rgba(255,244,215,${0.05 + r() * 0.08})`;
    g.beginPath(); g.ellipse(r() * w, r() * h, 4 + r() * 22, 3 + r() * 10, r() * 3, 0, Math.PI * 2); g.fill();
  }
  g.lineWidth = 1.5;
  for (let i = 0; i < (w * h) / 6000; i += 1) {
    const x = r() * w;
    const y = r() * h;
    g.strokeStyle = `rgba(150,108,60,${0.05 + r() * 0.05})`;
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 20, y - 6, x + 40, y + 6, x + 60 + r() * 30, y); g.stroke();
  }
  for (let i = 0; i < (w * h) / 45; i += 1) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,85,45,0.35)' : 'rgba(255,250,235,0.45)';
    g.fillRect(r() * w, r() * h, 1 + r() * 1.5, 1 + r() * 1.5);
  }
  grain(g, w, h, 14);
}

// Neve: branco azulado com sombras suaves e pontos de brilho.
function paintSnow(g, w, h, seed) {
  const r = rand(seed);
  g.fillStyle = '#f2f6fb';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 1400; i += 1) {
    g.fillStyle = `rgba(170,192,220,${0.05 + r() * 0.08})`;
    g.beginPath(); g.ellipse(r() * w, r() * h, 8 + r() * 30, 5 + r() * 14, r() * 3, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < (w * h) / 220; i += 1) {
    g.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.5})`;
    g.fillRect(r() * w, r() * h, 1.5, 1.5);
  }
  grain(g, w, h, 6);
}

const COURT_STYLES = {
  atrio: { free: ['#5cc7b4', '#2f9f93'], half: ['#f2776f', '#f58f6a', '#f7aa62'], arcs: 'rgba(255,255,255,0.18)', line: '#ffffff', label: 'rgba(255,255,255,0.75)' },
  // vôlei de praia não tem linha de ataque; as linhas são fitas azuis
  praia: { sand: true, line: '#1f63d1', lineW: 0.1, attack: false, label: 'rgba(31,99,209,0.32)', text: 'BEACH VOLLEY' },
  neon: { free: ['#33206b', '#160d36'], half: ['#1b3a9a', '#2350c8', '#2c66f2'], arcs: 'rgba(110,240,255,0.2)', line: '#ffffff', glow: '#43e8ff', label: 'rgba(255,79,154,0.9)' },
  neve: { snow: true, half: ['#86c4e8', '#a3d7f1', '#c2e7f8'], arcs: 'rgba(255,255,255,0.35)', line: '#1d3a6e', label: 'rgba(29,58,110,0.5)', ice: true },
};

export function makeCourtTexture(style = COURT_STYLES.atrio) {
  const W = 14;
  const L = 24;
  const [c, g] = canvas(W * PX, L * PX);
  const cx = c.width / 2;
  const cz = c.height / 2;
  const r = rand(31);
  // zona livre
  if (style.sand) paintSand(g, c.width, c.height, 11);
  else if (style.snow) paintSnow(g, c.width, c.height, 12);
  else {
    const free = g.createRadialGradient(cx, cz, 100, cx, cz, c.height * 0.62);
    free.addColorStop(0, style.free[0]);
    free.addColorStop(1, style.free[1]);
    g.fillStyle = free;
    g.fillRect(0, 0, c.width, c.height);
  }
  const x0 = cx - COURT.halfW * PX;
  const w = COURT.halfW * 2 * PX;
  // cada metade: cor do fundo → cor perto da rede
  if (style.half) {
    for (const dir of [-1, 1]) {
      const back = cz + dir * COURT.halfL * PX;
      const top = Math.min(back, cz);
      const grad = g.createLinearGradient(0, back, 0, cz);
      grad.addColorStop(0, style.half[0]);
      grad.addColorStop(0.55, style.half[1]);
      grad.addColorStop(1, style.half[2]);
      g.fillStyle = grad;
      g.fillRect(x0, top, w, COURT.halfL * PX);
      g.save();
      g.beginPath();
      g.rect(x0, top, w, COURT.halfL * PX);
      g.clip();
      if (style.ice) {
        // riscos de patins e reflexos do gelo
        for (let i = 0; i < 90; i += 1) {
          g.strokeStyle = `rgba(255,255,255,${0.12 + r() * 0.25})`;
          g.lineWidth = 0.5 + r() * 1.5;
          const sx = x0 + r() * w;
          const sy = top + r() * COURT.halfL * PX;
          g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + (r() - 0.5) * 160, sy + (r() - 0.5) * 60, sx + (r() - 0.5) * 300, sy + (r() - 0.5) * 120); g.stroke();
        }
        for (let i = 0; i < 6; i += 1) {
          const sh = g.createLinearGradient(x0 + r() * w, top, x0 + r() * w + 120, top + COURT.halfL * PX);
          sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.18)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = sh;
          g.fillRect(x0, top, w, COURT.halfL * PX);
        }
      }
      if (style.arcs) {
        // arcos grandes do logotipo no fundo de cada quadra
        g.strokeStyle = style.arcs;
        g.lineWidth = 0.35 * PX;
        const ox = cx;
        const oz = cz + dir * 5.6 * PX;
        g.beginPath(); g.arc(ox, oz, 2.4 * PX, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.arc(ox - 2.2 * PX, oz + dir * 1.2 * PX, 2.6 * PX, -0.6, 1.2); g.stroke();
        g.beginPath(); g.arc(ox + 2.6 * PX, oz - dir * 0.8 * PX, 2.3 * PX, 2.1, 3.9); g.stroke();
      }
      g.restore();
    }
  }
  // linhas
  g.save();
  if (style.glow) { g.shadowColor = style.glow; g.shadowBlur = 0.4 * PX; }
  g.strokeStyle = style.line;
  g.lineWidth = (style.lineW || 0.07) * PX;
  g.strokeRect(x0, cz - COURT.halfL * PX, w, COURT.halfL * 2 * PX);
  g.beginPath();
  g.moveTo(x0, cz); g.lineTo(x0 + w, cz);
  if (style.attack !== false) for (const z of [-2.6, 2.6]) { g.moveTo(x0, cz + z * PX); g.lineTo(x0 + w, cz + z * PX); }
  g.stroke();
  g.restore();
  if (style.sand) {
    // fitas: costura e um pouco de areia por cima
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 1.5;
    g.setLineDash([6, 10]);
    g.strokeRect(x0, cz - COURT.halfL * PX, w, COURT.halfL * 2 * PX);
    g.setLineDash([]);
    for (let i = 0; i < 400; i += 1) {
      g.fillStyle = 'rgba(232,204,152,0.8)';
      const side = r() < 0.5;
      const along = r();
      const x = side ? (r() < 0.5 ? x0 : x0 + w) : x0 + along * w;
      const y = side ? cz - COURT.halfL * PX + along * COURT.halfL * 2 * PX : (r() < 0.5 ? cz - COURT.halfL * PX : cz + COURT.halfL * PX);
      g.beginPath(); g.arc(x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, 1 + r() * 2.5, 0, Math.PI * 2); g.fill();
    }
  }
  if (style.attack !== false) {
    g.strokeStyle = style.line;
    g.setLineDash([0.2 * PX, 0.2 * PX]);
    g.lineWidth = 0.05 * PX;
    for (const z of [-2.6, 2.6]) {
      g.beginPath();
      g.moveTo(x0 - 1.8 * PX, cz + z * PX); g.lineTo(x0, cz + z * PX);
      g.moveTo(x0 + w, cz + z * PX); g.lineTo(x0 + w + 1.8 * PX, cz + z * PX);
      g.stroke();
    }
    g.setLineDash([]);
  }
  // nome na zona livre lateral
  g.font = `800 ${0.75 * PX}px "Baloo 2", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = style.label;
  for (const [sx, rot] of [[-1, -Math.PI / 2], [1, Math.PI / 2]]) {
    for (const z of [-5, 5]) {
      g.save();
      g.translate(cx + sx * (COURT.halfW + 1.1) * PX, cz + z * PX);
      g.rotate(rot);
      g.fillText(style.text || 'VOLLEYBALL', 0, 0);
      g.restore();
    }
  }
  if (!style.sand && !style.snow) grain(g, c.width, c.height, 10);
  return texture(c);
}

export function makeWoodTexture() {
  const [c, g] = canvas(512, 512);
  const r = rand(42);
  const plankH = 512 / 8;
  for (let row = 0; row < 8; row += 1) {
    let x = -r() * 300;
    while (x < 512) {
      const len = 180 + r() * 220;
      const tone = 95 + r() * 30;
      g.fillStyle = `rgb(${tone + 30},${tone + 4},${tone - 22})`;
      g.fillRect(x, row * plankH, len, plankH);
      for (let k = 0; k < 6; k += 1) {
        g.strokeStyle = `rgba(40,25,10,${0.06 + r() * 0.08})`;
        g.lineWidth = 1 + r() * 2;
        g.beginPath();
        const y = row * plankH + r() * plankH;
        g.moveTo(x, y);
        g.bezierCurveTo(x + len * 0.3, y + (r() - 0.5) * 8, x + len * 0.6, y + (r() - 0.5) * 8, x + len, y);
        g.stroke();
      }
      g.fillStyle = 'rgba(30,18,8,0.5)';
      g.fillRect(x, row * plankH, 2, plankH);
      x += len;
    }
    g.fillStyle = 'rgba(30,18,8,0.45)';
    g.fillRect(0, row * plankH, 512, 3);
  }
  grain(g, 512, 512, 10);
  return texture(c, { repeat: [12, 12] });
}

export function makeNetTexture() {
  const [c, g] = canvas(1024, 128);
  g.clearRect(0, 0, 1024, 128);
  g.strokeStyle = 'rgba(18,20,26,0.95)';
  g.lineWidth = 2;
  const cell = 12;
  for (let x = 0; x <= 1024; x += cell) { g.beginPath(); g.moveTo(x, 18); g.lineTo(x, 118); g.stroke(); }
  for (let y = 18; y <= 118; y += cell) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
  g.fillStyle = '#f3efe6';
  g.fillRect(0, 0, 1024, 18);
  g.fillRect(0, 116, 1024, 8);
  return texture(c);
}

export function makeBallTexture() {
  const [c, g] = canvas(1024, 512);
  const colors = ['#ff7a26', '#ffffff', '#1d2a4a'];
  // painéis curvos laranja, branco e marinho, como a bola do vídeo
  for (let band = 0; band < 6; band += 1) {
    g.fillStyle = colors[band % 3];
    g.beginPath();
    const y0 = (band / 6) * 512;
    const y1 = ((band + 1) / 6) * 512;
    g.moveTo(0, y0);
    for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y0 + Math.sin((x / 1024) * Math.PI * 4 + band) * 38);
    for (let x = 1024; x >= 0; x -= 16) g.lineTo(x, y1 + Math.sin((x / 1024) * Math.PI * 4 + band + 1) * 38);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.lineWidth = 4;
  for (let band = 1; band < 6; band += 1) {
    g.beginPath();
    const y0 = (band / 6) * 512;
    for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y0 + Math.sin((x / 1024) * Math.PI * 4 + band) * 38);
    g.stroke();
  }
  grain(g, 1024, 512, 8);
  return texture(c);
}

// Espectadores em pé numa faixa; gap controla a lotação, hats põe gorros (inverno).
function spectatorTexture({ seed = 77, gap = [70, 140], hats = false } = {}) {
  const [c, g] = canvas(1024, 256);
  const r = rand(seed);
  const shirts = ['#ff6f91', '#ffd23f', '#3fa7ff', '#ff8c2b', '#7bd389', '#f6f6f6', '#b57bff', '#20c5c5'];
  const skins = ['#f1c7a3', '#d9a27a', '#b57a55', '#8a5a3c', '#f5d5b8'];
  const hairs = ['#2a1d15', '#5b3a1e', '#111', '#c48a3a', '#8b8b8b'];
  for (let x = 30; x < 1000; x += gap[0] + r() * gap[1]) {
    const h = 150 + r() * 40;
    const top = 256 - h;
    const shirt = shirts[Math.floor(r() * shirts.length)];
    g.fillStyle = '#2b3550';
    g.fillRect(x - 10, top + h * 0.6, 8, h * 0.4);
    g.fillRect(x + 2, top + h * 0.6, 8, h * 0.4);
    g.fillStyle = shirt;
    g.beginPath(); g.roundRect(x - 16, top + h * 0.27, 32, h * 0.36, 10); g.fill();
    g.fillStyle = skins[Math.floor(r() * skins.length)];
    g.beginPath(); g.arc(x, top + h * 0.15, h * 0.13, 0, Math.PI * 2); g.fill();
    if (hats) {
      g.fillStyle = shirts[Math.floor(r() * shirts.length)];
      g.beginPath(); g.arc(x, top + h * 0.12, h * 0.14, Math.PI, 0); g.fill();
      g.fillRect(x - h * 0.15, top + h * 0.1, h * 0.3, h * 0.04);
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(x, top - h * 0.03, h * 0.04, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = hairs[Math.floor(r() * hairs.length)];
      g.beginPath(); g.arc(x, top + h * 0.12, h * 0.135, Math.PI, 0); g.fill();
    }
    if (r() < 0.4) {
      g.strokeStyle = shirt;
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(x - 14, top + h * 0.32); g.lineTo(x - 26, top + h * 0.05); g.stroke();
    }
  }
  const t = texture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// Janelões com estrutura escura e a cidade ao fundo.
function windowWallTexture() {
  const [c, g] = canvas(1024, 512);
  const sky = g.createLinearGradient(0, 0, 0, 420);
  sky.addColorStop(0, '#8fd0ff');
  sky.addColorStop(1, '#dff3ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 512);
  const r = rand(9);
  for (let layer = 0; layer < 2; layer += 1) {
    for (let x = -20; x < 1024; x += 40 + r() * 70) {
      const bw = 50 + r() * 80;
      const bh = 120 + r() * (layer ? 170 : 260);
      g.fillStyle = layer ? '#a9c4dc' : '#c9dbeb';
      g.fillRect(x, 420 - bh, bw, bh);
      g.fillStyle = layer ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.35)';
      for (let wy = 420 - bh + 10; wy < 410; wy += 16) for (let wx = x + 6; wx < x + bw - 8; wx += 14) g.fillRect(wx, wy, 7, 8);
    }
  }
  g.fillStyle = '#7d8f86';
  g.fillRect(0, 420, 1024, 92);
  g.fillStyle = '#3b4048';
  for (let x = 0; x <= 1024; x += 128) g.fillRect(x - 6, 0, 12, 512);
  g.fillRect(0, 170, 1024, 8);
  g.fillRect(0, 412, 1024, 14);
  return texture(c);
}

function muralTexture() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#f4f1ea';
  g.fillRect(0, 0, 512, 512);
  const strokes = [['#ff4f9a', '#ffb347'], ['#7b5cff', '#2fd1ff'], ['#ffd23f', '#ff6a3d'], ['#1fbf8f', '#2f86ff']];
  strokes.forEach(([a, b], i) => {
    const grad = g.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, a);
    grad.addColorStop(1, b);
    g.strokeStyle = grad;
    g.lineCap = 'round';
    g.lineWidth = 70 - i * 10;
    g.beginPath();
    g.moveTo(40 + i * 30, 470 - i * 40);
    g.bezierCurveTo(140, 120 + i * 30, 330, 420 - i * 60, 470 - i * 20, 60 + i * 50);
    g.stroke();
  });
  return texture(c);
}

function skyTexture() {
  const [c, g] = canvas(16, 256);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#6bb8f5');
  grad.addColorStop(0.6, '#b7defa');
  grad.addColorStop(1, '#eef7ff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 256);
  return texture(c);
}

// Céu em cúpula (gira com a câmera como um céu de verdade). stops vão do zênite (0) ao horizonte (0.5).
function skyDome(stops) {
  const [c, g] = canvas(16, 512);
  const grad = g.createLinearGradient(0, 0, 0, 512);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 512);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.MeshBasicMaterial({ map: texture(c), side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -1;
  return dome;
}

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...opts });
}

const col = (hex) => new THREE.Color(hex);
const cube = (mb, w, h, d, hex, m) => mb.add(new THREE.BoxGeometry(w, h, d), { matrix: m, color: col(hex) });

// Matriz que leva uma peça de altura 1 em Y (cilindro, cone) de a até b.
// sx/sz escalam a largura; o eixo z local fica o mais "para cima" possível (folhas achatadas).
function between(a, b, sx = 1, sz = 1) {
  const y = new THREE.Vector3().subVectors(b, a);
  const len = y.length();
  y.divideScalar(len);
  const z = new THREE.Vector3(0, 1, 0).addScaledVector(y, -y.y);
  if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  const m = new THREE.Matrix4().makeBasis(x.multiplyScalar(sx), y.multiplyScalar(len), z.multiplyScalar(sz));
  return m.setPosition(a.clone().add(b).multiplyScalar(0.5));
}

function lights({ sky, ground, hemi, sun, sunPower, sunPos, fill = [] }) {
  const sunLight = new THREE.DirectionalLight(sun, sunPower);
  sunLight.position.set(...sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  Object.assign(sunLight.shadow.camera, { left: -13, right: 13, top: 15, bottom: -15, near: 4, far: 70 });
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.03;
  const out = [new THREE.HemisphereLight(sky, ground, hemi), sunLight];
  for (const [color, power, pos] of fill) {
    const l = new THREE.DirectionalLight(color, power);
    l.position.set(...pos);
    out.push(l);
  }
  return out;
}

const solidMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.05 });
const glowMaterial = () => new THREE.MeshBasicMaterial({ vertexColors: true });

// Junta os construtores em malhas: casters projetam sombra, scenery só recebe, glow brilha.
function meshes({ casters, scenery, glow }) {
  const out = [];
  if (casters) {
    const m = new THREE.Mesh(casters.build(), solidMaterial());
    m.castShadow = true;
    m.receiveShadow = true;
    out.push(m);
  }
  if (scenery) {
    const m = new THREE.Mesh(scenery.build(), solidMaterial());
    m.receiveShadow = true;
    out.push(m);
  }
  if (glow) out.push(new THREE.Mesh(glow.build(), glowMaterial()));
  return out;
}

function ground(size, map, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(...size), mat('#ffffff', { map, roughness: 0.8, ...opts }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.01;
  m.receiveShadow = true;
  return m;
}

function court(style, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 24), mat('#ffffff', { map: makeCourtTexture(style), roughness: 0.35, ...opts }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

// Arquibancada de degraus ao longo de z, voltada para a quadra (side = -1 esquerda, 1 direita).
function bleachers(mb, crowd, { side, x0, tiers, step = 0.9, rise = 0.45, base = 0.45, length = 16, z = 0, colors }) {
  for (let i = 0; i < tiers; i += 1) {
    const x = side * (x0 + i * step);
    const top = base + i * rise;
    cube(mb, step, top, length, colors[i % colors.length], placed(x, top / 2, z));
    crowd?.add(new THREE.PlaneGeometry(length, 1.6), { matrix: placed(x, top + 0.75, z, 0, -side * Math.PI / 2), uv: (u, v) => [u * (length / 10) + i * 0.37, v] });
  }
}

function crowdMesh(builder, map) {
  return new THREE.Mesh(builder.build(), new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.4, roughness: 1, side: THREE.DoubleSide }));
}

// ---------- Átrio (vídeos de referência) ----------
function buildAtrio() {
  const objects = [
    ...lights({ sky: 0xeef7ff, ground: 0x7a6a55, hemi: 1.7, sun: 0xfff1d6, sunPower: 3.0, sunPos: [-9, 24, 8], fill: [[0xcde6ff, 0.55, [10, 8, -12]]] }),
    ground([60, 60], makeWoodTexture(), { roughness: 0.6 }),
    court(COURT_STYLES.atrio),
  ];
  const casters = new MeshBuilder({ color: true });
  const scenery = new MeshBuilder({ color: true });

  // árvores em jardineiras (como no átrio do vídeo)
  const r = rand(5);
  const greens = ['#5fae3c', '#79c24a', '#4c9a35', '#8bd05a'];
  const tree = (x, z, s = 1) => {
    cube(casters, 2.2 * s, 0.8, 2.2 * s, '#8c8f94', placed(x, 0.4, z));
    casters.add(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, 3.4 * s, 8), { matrix: placed(x, 0.8 + 1.7 * s, z, 0, 0, 0.08), color: col('#6b4a2e') });
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2 + r();
      const rad = (1.0 + r() * 0.7) * s;
      casters.add(new THREE.SphereGeometry(rad, 12, 9), {
        matrix: placed(x + Math.cos(a) * 0.9 * s, (3.6 + r() * 1.4) * s + 0.6, z + Math.sin(a) * 0.9 * s),
        color: col(greens[k % greens.length]),
      });
    }
  };
  [[-11, -14, 1.1], [11.5, -15, 1.2], [-12, 9, 1], [12.5, 10, 1.1], [-15, -3, 0.9], [15.5, 1, 1], [-9, -20, 1.3], [8, 19, 1]].forEach(([x, z, s]) => tree(x, z, s));
  // jardineiras baixas com arbustos atrás das quadras
  for (const z of [-13.5, 13.5]) {
    for (let x = -9; x <= 9; x += 3) {
      cube(scenery, 2.6, 0.6, 0.9, '#9aa0a6', placed(x, 0.3, z));
      for (let k = 0; k < 3; k += 1) scenery.add(new THREE.SphereGeometry(0.45 + r() * 0.2, 10, 7), { matrix: placed(x - 0.8 + k * 0.8, 0.85, z), color: col(greens[(k + x) & 3]) });
    }
  }

  // mezanino ao fundo e na lateral, com escada
  cube(scenery, 40, 0.5, 4, '#d9dde2', placed(0, 5, -21));
  cube(scenery, 4, 0.5, 30, '#d9dde2', placed(-18, 5, -4));
  for (let i = 0; i < 14; i += 1) cube(scenery, 2.4, 0.18, 0.55, '#4a505a', placed(13, 0.18 + i * 0.36, -11 - i * 0.55));
  cube(scenery, 0.12, 0.12, 9, '#3b4048', placed(14.2, 3.4, -14.8, 0.57));
  for (const x of [-15, -5, 5, 15]) cube(scenery, 0.5, 5, 0.5, '#3b4048', placed(x, 2.5, -19.2));

  // teto: vigas escuras (projetam as faixas de sombra) e vidro
  const roof = new MeshBuilder({ color: true });
  for (let z = -24; z <= 28; z += 4) cube(roof, 44, 0.35, 0.3, '#3a4048', placed(0, 15, z));
  for (let x = -20; x <= 20; x += 5) cube(roof, 0.3, 0.35, 54, '#3a4048', placed(x, 15.2, 2));
  for (let x = -18; x <= 18; x += 9) cube(roof, 0.25, 0.25, 40, '#4a515c', placed(x, 14.6, 2, 0, 0.7));
  const roofMesh = new THREE.Mesh(roof.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }));
  roofMesh.castShadow = true;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(44, 54), new THREE.MeshBasicMaterial({ color: '#cfeaff', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
  glass.rotation.x = Math.PI / 2;
  glass.position.set(0, 15.4, 2);

  // luminárias pendentes: fios no cenário, cúpulas emissivas
  const lamps = new MeshBuilder();
  for (const [x, z] of [[-6, -9], [0, -11], [6, -9], [-7, 3], [7, 3], [-3, 12], [4, 13]]) {
    scenery.add(new THREE.CylinderGeometry(0.015, 0.015, 5, 4), { matrix: placed(x, 12.5, z), color: col('#2b2f36') });
    lamps.add(new THREE.ConeGeometry(0.45, 0.5, 18, 1, true), { matrix: placed(x, 9.8, z) });
    lamps.add(new THREE.SphereGeometry(0.16, 10, 8), { matrix: placed(x, 9.6, z) });
  }
  const lampMesh = new THREE.Mesh(lamps.build(), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4d6', emissiveIntensity: 1.4, side: THREE.DoubleSide }));
  objects.push(...meshes({ casters, scenery }), lampMesh, roofMesh, glass);

  // janelões com a cidade
  const walls = new MeshBuilder();
  for (const [x, z, ry, w] of [[0, -24, 0, 44], [-21, 2, Math.PI / 2, 54], [21, 2, -Math.PI / 2, 54], [0, 28, Math.PI, 44]]) {
    walls.add(new THREE.PlaneGeometry(w, 15.5), { matrix: placed(x, 7.6, z, 0, ry), uv: (u, v) => [u * (w / 14), v] });
  }
  const wallTex = windowWallTexture();
  wallTex.wrapS = THREE.RepeatWrapping;
  objects.push(new THREE.Mesh(walls.build(), new THREE.MeshBasicMaterial({ map: wallTex })));

  // murais coloridos nas laterais
  const murals = new MeshBuilder();
  for (const [x, z, ry] of [[-20.8, -6, Math.PI / 2], [20.8, -8, -Math.PI / 2], [-20.8, 14, Math.PI / 2]]) {
    murals.add(new THREE.PlaneGeometry(7, 7), { matrix: placed(x, 9.5, z, 0, ry) });
  }
  objects.push(new THREE.Mesh(murals.build(), new THREE.MeshStandardMaterial({ map: muralTexture(), roughness: 0.9 })));

  // alguns espectadores no mezanino e no fundo
  const crowd = new MeshBuilder();
  crowd.add(new THREE.PlaneGeometry(34, 1.9), { matrix: placed(0, 6.2, -19.6), uv: (u, v) => [u * 3, v] });
  crowd.add(new THREE.PlaneGeometry(24, 1.9), { matrix: placed(-16.4, 6.2, -4, 0, Math.PI / 2), uv: (u, v) => [u * 2 + 0.4, v] });
  crowd.add(new THREE.PlaneGeometry(20, 1.8), { matrix: placed(0, 0.9, -16.5), uv: (u, v) => [u * 2 + 0.2, v] });

  return { background: skyTexture(), fog: new THREE.Fog('#d8ecfa', 50, 110), objects, crowd: crowdMesh(crowd, spectatorTexture()) };
}

// ---------- Praia ao pôr do sol ----------
function oceanTexture() {
  const [c, g] = canvas(256, 256);
  const r = rand(21);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i += 1) {
    g.strokeStyle = r() < 0.5 ? `rgba(40,90,140,${0.15 + r() * 0.2})` : `rgba(255,255,255,${0.4 + r() * 0.4})`;
    g.lineWidth = 1 + r() * 2;
    const x = r() * 256;
    const y = r() * 256;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 8, y - 3, x + 16 + r() * 14, y); g.stroke();
  }
  return texture(c, { repeat: [40, 26] });
}

function foamTexture() {
  const [c, g] = canvas(512, 64);
  const r = rand(4);
  for (let i = 0; i < 160; i += 1) {
    g.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.5})`;
    g.beginPath(); g.ellipse(r() * 512, 26 + (r() - 0.5) * 30, 6 + r() * 18, 3 + r() * 5, 0, 0, Math.PI * 2); g.fill();
  }
  return texture(c, { repeat: [24, 1] });
}

function buildPraia() {
  const sandTex = (() => { const [c, g] = canvas(512, 512); paintSand(g, 512, 512, 3); return texture(c, { repeat: [16, 10] }); })();
  const sand = ground([240, 150], sandTex, { roughness: 0.95 });
  sand.position.z = 40;
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(400, 260), mat('#2a7aa8', { map: oceanTexture(), roughness: 0.18, metalness: 0.25 }));
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, -0.06, -160);
  const wet = new THREE.Mesh(new THREE.PlaneGeometry(240, 5), mat('#9c7a4e', { transparent: true, opacity: 0.45, depthWrite: false }));
  wet.rotation.x = -Math.PI / 2;
  wet.position.set(0, 0.003, -31.5);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(240, 1.6), new THREE.MeshBasicMaterial({ map: foamTexture(), transparent: true, depthWrite: false }));
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(0, 0.006, -34);

  // sol baixo sobre o mar, com halo
  const sunDisc = new THREE.Group();
  sunDisc.add(
    new THREE.Mesh(new THREE.CircleGeometry(26, 40), new THREE.MeshBasicMaterial({ color: '#ffb070', transparent: true, opacity: 0.25, fog: false, depthWrite: false })),
    new THREE.Mesh(new THREE.CircleGeometry(10, 40), new THREE.MeshBasicMaterial({ color: '#fff1c4', fog: false })),
  );
  sunDisc.children[1].position.z = 0.5;
  sunDisc.position.set(-30, 13, -138);
  sunDisc.lookAt(0, 2, 0);

  const casters = new MeshBuilder({ color: true });
  const scenery = new MeshBuilder({ color: true });
  const glow = new MeshBuilder({ color: true });
  const crowd = new MeshBuilder();
  const r = rand(8);
  const greens = ['#3f8f3a', '#4fa443', '#2f7a33', '#5cb84a'];

  const palm = (x, z, h, ang) => {
    const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    let p = new THREE.Vector3(x, 0, z);
    for (let i = 0; i < 7; i += 1) {
      const t = (i + 1) / 7;
      const next = new THREE.Vector3(x, h * t, z).addScaledVector(dir, h * 0.3 * t * t);
      const rad = 0.26 - 0.11 * t;
      casters.add(new THREE.CylinderGeometry(rad * 0.9, rad, 1, 9), { matrix: between(p, next), color: col(i % 2 ? '#8d6b44' : '#75583a') });
      p = next;
    }
    for (let k = 0; k < 9; k += 1) {
      const a = (k / 9) * Math.PI * 2 + r() * 0.5;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const len = 2.6 + r() * 0.9;
      const mid = p.clone().addScaledVector(out, len * 0.5).add(new THREE.Vector3(0, 0.3, 0));
      const tip = p.clone().addScaledVector(out, len).add(new THREE.Vector3(0, -1 - r() * 0.6, 0));
      const green = col(greens[k % greens.length]);
      casters.add(new THREE.ConeGeometry(0.5, 1, 4), { matrix: between(mid, p, 1, 0.15), color: green });
      casters.add(new THREE.ConeGeometry(0.5, 1, 4), { matrix: between(mid, tip, 1, 0.15), color: green });
    }
    for (let k = 0; k < 3; k += 1) casters.add(new THREE.SphereGeometry(0.16, 8, 6), { matrix: placed(p.x + Math.cos(k * 2.1) * 0.22, p.y - 0.25, p.z + Math.sin(k * 2.1) * 0.22), color: col('#5a3e22') });
  };
  [[-11, -17, 8.5, 0.6], [13, -18, 9.5, 2.4], [16, 4, 8, 3.4], [14.5, 15, 9, 3.9], [-15, 14, 8.5, -0.6], [-20, -11, 10, 0.2], [22, -5, 9, 3], [-26, 2, 9.5, 0.3], [27, 12, 10, 3.5]].forEach(([x, z, h, a]) => palm(x, z, h, a));

  // guarda-sóis listrados e toalhas
  const umbrellaColors = [['#ff4f6d', '#ffffff'], ['#2f86ff', '#ffd23f'], ['#13c08a', '#ffffff'], ['#ff8c2b', '#7b5cff']];
  const umbrella = (x, z, k) => {
    const [a, b] = umbrellaColors[k % umbrellaColors.length];
    casters.add(new THREE.CylinderGeometry(0.035, 0.035, 2.5, 6), { matrix: placed(x, 1.25, z, 0.08, 0, 0.05), color: col('#e8e8e8') });
    for (let i = 0; i < 8; i += 1) {
      casters.add(new THREE.ConeGeometry(1.5, 0.55, 2, 1, false, (i / 8) * Math.PI * 2, Math.PI / 4), { matrix: placed(x + 0.06, 2.5, z + 0.1), color: col(i % 2 ? a : b) });
    }
    cube(scenery, 0.9, 0.02, 1.8, b === '#ffffff' ? a : b, placed(x + 1.1, 0.01, z + 0.4, 0, r()));
  };
  [[11.5, 9], [17, -13], [5, 19.5], [-5.5, 20.5], [-12, 19], [20, 8]].forEach(([x, z], k) => umbrella(x, z, k));

  // posto do salva-vidas
  const tower = (x, z) => {
    for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) cube(casters, 0.14, 2.4, 0.14, '#f2f2f2', placed(x + dx, 1.2, z + dz));
    cube(casters, 2, 0.12, 2, '#d9c7a1', placed(x, 2.4, z));
    cube(casters, 1.7, 1.3, 1.6, '#e8322c', placed(x, 3.1, z));
    cube(casters, 2.3, 0.14, 2.2, '#ffffff', placed(x, 3.85, z, 0.08));
    for (let i = 0; i < 6; i += 1) cube(scenery, 0.9, 0.06, 0.16, '#f2f2f2', placed(x, 0.3 + i * 0.38, z + 1.2 + i * 0.18));
    cube(glow, 1.72, 0.3, 0.02, '#ffffff', placed(x, 3.1, z + 0.81));
  };
  tower(-17, -22);

  // arquibancada de madeira na lateral esquerda
  bleachers(casters, crowd, { side: -1, x0: 12.2, tiers: 3, length: 16, colors: ['#b98a57', '#a77a4a'] });

  // bandeiras na lateral direita e boias perto da água
  for (const [z, color] of [[-7, '#ff4f9a'], [0, '#ffd23f'], [7, '#2f86ff']]) {
    casters.add(new THREE.CylinderGeometry(0.04, 0.05, 5, 6), { matrix: placed(13.5, 2.5, z), color: col('#d8d8d8') });
    casters.add(new THREE.BoxGeometry(0.04, 2.2, 0.9), { matrix: placed(13.5, 3.6, z + 0.47), color: col(color) });
  }
  for (const [x, z] of [[-30, -45], [-8, -50], [15, -42], [34, -55]]) {
    scenery.add(new THREE.SphereGeometry(0.5, 10, 8), { matrix: placed(x, 0.1, z), color: col(x > 0 ? '#ff7a1a' : '#ffffff') });
  }
  // pedras e ilhas no horizonte
  for (let i = 0; i < 10; i += 1) scenery.add(new THREE.SphereGeometry(0.4 + r() * 0.7, 6, 4), { matrix: placed(-40 + r() * 80, 0.1, -30 - r() * 4, r(), r(), r()), color: col('#7d746a') });
  for (const [x, z, rad, h] of [[-70, -150, 28, 14], [-35, -170, 18, 9], [85, -165, 32, 17]]) {
    scenery.add(new THREE.ConeGeometry(rad, h, 9), { matrix: placed(x, h / 2 - 1, z, 0, 0, 0, 1, 1, 0.6), color: col('#4f6b5e') });
  }
  // cordão de luzes entre os coqueiros de trás
  for (let i = 0; i <= 24; i += 1) {
    const t = i / 24;
    const x = -11 + 24 * t;
    const z = -17.5;
    glow.add(new THREE.SphereGeometry(0.09, 6, 5), { matrix: placed(x, 5.4 - Math.sin(t * Math.PI) * 1.2, z), color: col(['#ffd36b', '#ff8fb1', '#9fe6ff'][i % 3]) });
  }

  const sky = skyDome([[0, '#2c2460'], [0.22, '#7b3c8c'], [0.36, '#e0607e'], [0.45, '#ff9a5c'], [0.5, '#ffd28a'], [1, '#ffd28a']]);
  const tick = (dt) => { ocean.material.map.offset.y += dt * 0.012; foam.material.map.offset.x += dt * 0.01; foam.position.z = -34 + Math.sin(performance.now() / 1600) * 0.6; };
  return {
    background: new THREE.Color('#ffc890'),
    fog: new THREE.Fog('#ffc08c', 60, 170),
    objects: [
      ...lights({ sky: 0xffd9b3, ground: 0x9a7658, hemi: 1.5, sun: 0xffc48a, sunPower: 3.0, sunPos: [-10, 13, -26], fill: [[0x9fb4ff, 0.6, [12, 9, 16]]] }),
      sky, sunDisc, sand, ocean, wet, foam, court(COURT_STYLES.praia, { roughness: 0.95 }), ...meshes({ casters, scenery, glow }),
    ],
    crowd: crowdMesh(crowd, spectatorTexture({ seed: 31, gap: [60, 110] })),
    tick,
  };
}

// ---------- Arena noturna ----------
function ledTexture() {
  const [c, g] = canvas(1024, 64);
  const grad = g.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, '#ff4f9a');
  grad.addColorStop(0.5, '#3a7bff');
  grad.addColorStop(1, '#ff4f9a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 64);
  g.font = '800 40px "Baloo 2", Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  ['VOLLEY PARK', '★', 'CORTADA!', '★', 'BLOQUEIO!', '★'].forEach((word, i) => g.fillText(word, 20 + i * 170, 34));
  g.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < 64; y += 4) g.fillRect(0, y, 1024, 1);
  return texture(c, { repeat: [1, 1] });
}

function jumbotronTexture() {
  const [c, g] = canvas(512, 256);
  const grad = g.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#2f86ff');
  grad.addColorStop(1, '#ff4f9a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);
  g.font = '800 64px "Baloo 2", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText('VOLLEY', 256, 100);
  g.fillText('PARK', 256, 166);
  g.fillStyle = 'rgba(0,0,0,0.2)';
  for (let y = 0; y < 256; y += 4) g.fillRect(0, y, 512, 1);
  return texture(c);
}

function buildNeon() {
  const floorTex = (() => {
    const [c, g] = canvas(256, 256);
    g.fillStyle = '#14152b';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#20234a';
    g.lineWidth = 2;
    g.strokeRect(0, 0, 256, 256);
    grain(g, 256, 256, 8);
    return texture(c, { repeat: [20, 20] });
  })();
  const casters = new MeshBuilder({ color: true });
  const scenery = new MeshBuilder({ color: true });
  const glow = new MeshBuilder({ color: true });
  const crowd = new MeshBuilder();

  // arquibancadas laterais (mais altas) e nos fundos, lotadas
  for (const side of [-1, 1]) bleachers(scenery, crowd, { side, x0: 11.2, tiers: 8, rise: 0.55, base: 0.4, length: 30, colors: ['#1c1f3a', '#252a4d'] });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i += 1) {
      const z = s * (20.5 + i * 0.9);
      const top = 0.4 + i * 0.55;
      cube(scenery, 22, top, 0.9, i % 2 ? '#252a4d' : '#1c1f3a', placed(0, top / 2, z));
      crowd.add(new THREE.PlaneGeometry(22, 1.6), { matrix: placed(0, top + 0.75, z, 0, s > 0 ? Math.PI : 0), uv: (u, v) => [u * 2.2 + i * 0.29, v] });
    }
  }
  // paredes e teto escuros com faixas de LED
  for (const [x, z, ry, w] of [[0, -30, 0, 48], [-24, 0, Math.PI / 2, 60], [24, 0, -Math.PI / 2, 60], [0, 30, Math.PI, 48]]) {
    scenery.add(new THREE.PlaneGeometry(w, 20), { matrix: placed(x, 10, z, 0, ry), color: col('#101226') });
    for (const [y, color] of [[8.5, '#ff4f9a'], [8.9, '#43e8ff'], [15, '#7b5cff']]) {
      const inset = new THREE.Vector3(0, 0, 0.05).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      glow.add(new THREE.PlaneGeometry(w, 0.14), { matrix: placed(x + inset.x, y, z + inset.z, 0, ry), color: col(color) });
    }
  }
  scenery.add(new THREE.PlaneGeometry(48, 60), { matrix: placed(0, 19.5, 0, Math.PI / 2), color: col('#0b0c1c') });

  // treliça de luz sobre a quadra com refletores e fachos de luz
  const beams = new MeshBuilder();
  for (const [w, d, x, z] of [[14, 0.4, 0, -9.5], [14, 0.4, 0, 9.5], [0.4, 19, -7, 0], [0.4, 19, 7, 0]]) cube(scenery, w, 0.4, d, '#2a2e45', placed(x, 12.5, z));
  for (const [x, z] of [[-7, -9.5], [7, -9.5], [-7, 9.5], [7, 9.5], [0, -9.5], [0, 9.5], [-7, 0], [7, 0]]) {
    scenery.add(new THREE.CylinderGeometry(0.32, 0.4, 0.6, 12), { matrix: placed(x, 12, z), color: col('#2a2e45') });
    glow.add(new THREE.CircleGeometry(0.3, 12), { matrix: placed(x, 11.69, z, Math.PI / 2), color: col('#fff6dc') });
    const top = new THREE.Vector3(x, 11.6, z);
    const bottom = new THREE.Vector3(x * 0.55, 0, z * 0.55);
    beams.add(new THREE.ConeGeometry(2.2, 1, 20, 1, true), { matrix: between(bottom, top) });
  }
  const beamMesh = new THREE.Mesh(beams.build(), new THREE.MeshBasicMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  // telão central
  scenery.add(new THREE.BoxGeometry(6.2, 3.4, 6.2), { matrix: placed(0, 15.2, 0), color: col('#15172b') });
  for (let i = 0; i < 4; i += 1) scenery.add(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 4), { matrix: placed(i < 2 ? -2.5 : 2.5, 18.2, i % 2 ? -2.5 : 2.5), color: col('#2a2e45') });
  const screens = new MeshBuilder();
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2;
    screens.add(new THREE.PlaneGeometry(5.6, 2.9), { matrix: placed(Math.sin(a) * 3.11, 15.2, Math.cos(a) * 3.11, 0, a) });
  }
  const screenMesh = new THREE.Mesh(screens.build(), new THREE.MeshBasicMaterial({ map: jumbotronTexture() }));
  // placas de LED em volta da quadra
  const led = new MeshBuilder();
  for (const [x, z, ry, w] of [[0, -13.6, 0, 17.6], [0, 13.6, Math.PI, 17.6], [-8.8, 0, Math.PI / 2, 27.2], [8.8, 0, -Math.PI / 2, 27.2]]) {
    led.add(new THREE.PlaneGeometry(w, 0.8), { matrix: placed(x, 0.42, z, 0, ry), uv: (u, v) => [u * (w / 9), v] });
    const back = new THREE.Vector3(0, 0, -0.12).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    cube(scenery, w, 0.9, 0.2, '#0d0f20', placed(x + back.x, 0.45, z + back.z, 0, ry));
  }
  const ledTex = ledTexture();
  const ledMesh = new THREE.Mesh(led.build(), new THREE.MeshBasicMaterial({ map: ledTex }));

  const tick = (dt) => { ledTex.offset.x = (ledTex.offset.x + dt * 0.06) % 1; };
  return {
    background: new THREE.Color('#070816'),
    fog: new THREE.Fog('#070816', 45, 100),
    objects: [
      ...lights({ sky: 0x7a84d9, ground: 0x1a1530, hemi: 1.2, sun: 0xffffff, sunPower: 3.2, sunPos: [2, 24, 6], fill: [[0xff4f9a, 0.9, [-12, 6, -14]], [0x43e8ff, 0.9, [12, 6, 14]]] }),
      ground([80, 80], floorTex, { roughness: 0.3, metalness: 0.2 }),
      court(COURT_STYLES.neon, { roughness: 0.25 }),
      ...meshes({ casters, scenery, glow }), beamMesh, screenMesh, ledMesh,
    ],
    crowd: crowdMesh(crowd, spectatorTexture({ seed: 55, gap: [34, 40] })),
    tick,
  };
}

// ---------- Inverno ----------
function flakeTexture() {
  const [c, g] = canvas(32, 32);
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return texture(c);
}

function buildNeve() {
  const snowTex = (() => { const [c, g] = canvas(512, 512); paintSnow(g, 512, 512, 7); return texture(c, { repeat: [24, 24] }); })();
  const casters = new MeshBuilder({ color: true });
  const scenery = new MeshBuilder({ color: true });
  const glow = new MeshBuilder({ color: true });
  const crowd = new MeshBuilder();
  const r = rand(13);

  const pine = (x, z, s) => {
    casters.add(new THREE.CylinderGeometry(0.16 * s, 0.22 * s, 1.4 * s, 7), { matrix: placed(x, 0.7 * s, z), color: col('#5b3d26') });
    for (let k = 0; k < 3; k += 1) {
      const rad = (1.7 - k * 0.42) * s;
      const h = (2.2 - k * 0.3) * s;
      const y = (1.2 + k * 1.25) * s + h / 2;
      casters.add(new THREE.ConeGeometry(rad, h, 9), { matrix: placed(x, y, z, 0, k), color: col(k % 2 ? '#1f5a3e' : '#24694a') });
      casters.add(new THREE.ConeGeometry(rad * 0.62, h * 0.42, 9), { matrix: placed(x, y + h * 0.3, z, 0, k + 0.3), color: col('#f4f8fc') });
    }
  };
  [[-13, -16, 1.2], [-16.5, -6, 1], [-15, 9, 1.1], [14, -15, 1.3], [-9, -22, 1.4], [6, -23, 1.2], [-20, -18, 1.5], [24, 9, 1.4], [-22, 17, 1.3], [10, 24, 1.2], [-6, 25, 1.1], [26, -12, 1.5], [-27, 4, 1.4], [20, 22, 1.3], [-17, 24, 1.2]].forEach(([x, z, s]) => pine(x, z, s));
  for (let i = 0; i < 40; i += 1) {
    const a = r() * Math.PI * 2;
    const d = 34 + r() * 30;
    pine(Math.cos(a) * d, Math.sin(a) * d, 1.2 + r() * 1.2);
  }
  // montanhas nevadas ao fundo
  for (const [x, z, rad, h] of [[-60, -110, 38, 46], [-10, -125, 46, 58], [50, -115, 40, 48], [105, -60, 36, 40], [-105, -50, 40, 44], [90, 60, 38, 36], [-80, 80, 40, 38]]) {
    scenery.add(new THREE.ConeGeometry(rad, h, 9), { matrix: placed(x, h / 2 - 1, z), color: col('#7f90aa') });
    scenery.add(new THREE.ConeGeometry(rad * 0.38, h * 0.38, 9), { matrix: placed(x, h - 1 - h * 0.19 + 0.05, z), color: col('#f6f9fc') });
  }
  // cabana de madeira com janelas acesas
  const cabin = (x, z, ry) => {
    const m = (dx, dy, dz, rx = 0, rz = 0) => placed(x, 0, z, 0, ry).multiply(placed(dx, dy, dz, rx, 0, rz));
    for (let i = 0; i < 8; i += 1) casters.add(new THREE.CylinderGeometry(0.17, 0.17, 5, 8), { matrix: m(0, 0.17 + i * 0.34, 1.6, 0, Math.PI / 2), color: col(i % 2 ? '#7a5032' : '#6a442a') });
    cube(casters, 5, 2.7, 3.2, '#6e472c', m(0, 1.35, 0));
    cube(casters, 5.6, 0.18, 2.3, '#4a3426', m(0, 3.3, 0.85, 0.75));
    cube(casters, 5.6, 0.18, 2.3, '#4a3426', m(0, 3.3, -0.85, -0.75));
    cube(casters, 5.6, 0.12, 2.2, '#f4f8fc', m(0, 3.42, 0.8, 0.75));
    cube(casters, 5.6, 0.12, 2.2, '#f4f8fc', m(0, 3.42, -0.8, -0.75));
    cube(casters, 0.5, 1.2, 0.5, '#8a8f99', m(1.6, 3.9, -0.4));
    cube(scenery, 0.9, 1.7, 0.05, '#3a2618', m(0, 0.85, 1.81));
    for (const dx of [-1.6, 1.6]) cube(glow, 0.8, 0.7, 0.04, '#ffd27a', m(dx, 1.5, 1.82));
  };
  cabin(-18, -21, 0.5);
  cabin(19, 21, Math.PI + 0.5);
  // bonecos de neve
  const snowman = (x, z, ry) => {
    for (const [y, rad] of [[0.45, 0.5], [1.15, 0.36], [1.65, 0.25]]) casters.add(new THREE.SphereGeometry(rad, 14, 10), { matrix: placed(x, y, z), color: col('#f8fbff') });
    scenery.add(new THREE.ConeGeometry(0.05, 0.3, 8), { matrix: placed(x, 1.66, z).multiply(placed(0, 0, 0, 0, ry)).multiply(placed(0, 0, 0.36, Math.PI / 2)), color: col('#ff7a1a') });
    casters.add(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 12), { matrix: placed(x, 2.0, z), color: col('#1d2233') });
    casters.add(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 12), { matrix: placed(x, 1.85, z), color: col('#1d2233') });
    scenery.add(new THREE.TorusGeometry(0.27, 0.06, 6, 16), { matrix: placed(x, 1.4, z, Math.PI / 2), color: col('#e8322c') });
  };
  snowman(-11, 15.5, 0.4);
  snowman(11.5, -14.5, 3.5);
  // arquibancada de madeira na lateral direita
  bleachers(casters, crowd, { side: 1, x0: 12.5, tiers: 4, length: 18, colors: ['#8a5a36', '#7a4e2e'] });
  for (let i = 0; i < 4; i += 1) cube(scenery, 0.9, 0.06, 18, '#f4f8fc', placed(12.5 + i * 0.9, 0.45 + i * 0.45 + 0.03, 0));
  // cordões de luz nas laterais
  for (const sx of [-1, 1]) {
    const x = sx * 10.3;
    for (const z of [-15, 0, 15]) casters.add(new THREE.CylinderGeometry(0.06, 0.07, 4.2, 6), { matrix: placed(x, 2.1, z), color: col('#3b2d24') });
    for (let i = 0; i <= 40; i += 1) {
      const z = -15 + (30 * i) / 40;
      // o fio cede entre um poste e outro
      const sag = Math.abs(Math.sin(((z + 15) / 15) * Math.PI)) * 0.9;
      glow.add(new THREE.SphereGeometry(0.08, 6, 5), { matrix: placed(x, 4.1 - sag, z), color: col(['#ffd36b', '#ff6b6b', '#7bd3ff', '#8dff9a'][i % 4]) });
    }
  }
  // neve caindo
  const count = 900;
  const flakes = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) flakes.set([(r() - 0.5) * 50, r() * 18, (r() - 0.5) * 50], i * 3);
  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
  const snow = new THREE.Points(flakeGeo, new THREE.PointsMaterial({ size: 0.12, map: flakeTexture(), transparent: true, depthWrite: false, opacity: 0.9 }));
  snow.frustumCulled = false;
  const tick = (dt, now) => {
    for (let i = 0; i < count; i += 1) {
      let y = flakes[i * 3 + 1] - dt * (0.8 + (i % 7) * 0.08);
      if (y < 0) y += 18;
      flakes[i * 3 + 1] = y;
      flakes[i * 3] += Math.sin(now / 900 + i) * dt * 0.25;
    }
    flakeGeo.attributes.position.needsUpdate = true;
  };

  return {
    background: new THREE.Color('#dfe8f2'),
    fog: new THREE.Fog('#e1eaf4', 50, 160),
    objects: [
      ...lights({ sky: 0xeaf4ff, ground: 0xa8b8cc, hemi: 1.6, sun: 0xfff4e0, sunPower: 2.6, sunPos: [-10, 20, 12], fill: [[0xc6dcff, 0.6, [12, 8, -12]]] }),
      skyDome([[0, '#6f97cc'], [0.3, '#a9c4e4'], [0.5, '#e6eef7'], [1, '#e6eef7']]),
      ground([240, 240], snowTex, { roughness: 0.9 }),
      court(COURT_STYLES.neve, { roughness: 0.15, metalness: 0.05 }),
      ...meshes({ casters, scenery, glow }), snow,
    ],
    crowd: crowdMesh(crowd, spectatorTexture({ seed: 91, gap: [55, 90], hats: true })),
    tick,
  };
}

const BUILDERS = { atrio: buildAtrio, praia: buildPraia, neon: buildNeon, neve: buildNeve };

function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) {
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
    if (o.isLight) o.shadow?.map?.dispose();
  });
}

export function createWorld() {
  const scene = new THREE.Scene();
  const env = new THREE.Group();
  const crowd = new THREE.Group();
  scene.add(env, crowd);

  // rede
  const netW = COURT.halfW * 2 + 1.4;
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(netW, 1.05),
    new THREE.MeshStandardMaterial({ map: makeNetTexture(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9 }),
  );
  net.position.set(0, COURT.netH - 0.52, 0);
  net.castShadow = true;
  scene.add(net);

  // postes escuros com faixas azuis e antenas vermelho/branco
  const posts = new MeshBuilder({ color: true });
  const antennas = new MeshBuilder({ color: true });
  for (const sx of [-1, 1]) {
    const x = sx * (netW / 2 + 0.25);
    const h = COURT.netH + 0.35;
    posts.add(new THREE.CylinderGeometry(0.1, 0.11, h, 18), { matrix: placed(x, h / 2, 0), color: col('#262a33') });
    for (const y of [0.3, h - 0.35]) posts.add(new THREE.CylinderGeometry(0.115, 0.115, 0.09, 18), { matrix: placed(x, y, 0), color: col('#2f86ff') });
    posts.add(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 18), { matrix: placed(x, h, 0), color: col('#d9dde4') });
    for (let k = 0; k < 8; k += 1) {
      antennas.add(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), { matrix: placed(sx * COURT.halfW, COURT.netH - 0.05 + k * 0.1, 0.02), color: col(k % 2 ? '#ffffff' : '#e8322c') });
    }
  }
  antennas.add(new THREE.CylinderGeometry(0.012, 0.012, netW + 0.5, 6), { matrix: placed(0, COURT.netH, 0, 0, 0, Math.PI / 2), color: col('#d9dde4') });
  scene.add(...meshes({ casters: posts, scenery: antennas }));

  // bola e marcador de queda
  const ball = new THREE.Mesh(new THREE.SphereGeometry(COURT.ballR, 32, 20), mat('#ffffff', { map: makeBallTexture(), roughness: 0.45 }));
  ball.castShadow = true;
  scene.add(ball);
  const flat = (geometry, color, opacity) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    return m;
  };
  // marcação no chão: o anel tem o tamanho exato da área em que o toque vale
  const marker = new THREE.Group();
  marker.add(
    flat(new THREE.RingGeometry(REACH_RADIUS - 0.1, REACH_RADIUS, 56), '#ffffff', 0.95),
    flat(new THREE.CircleGeometry(REACH_RADIUS - 0.1, 48), '#ffffff', 0.16),
    flat(new THREE.CircleGeometry(0.16, 24), '#ffffff', 0.7),
  );
  marker.position.y = 0.025;
  marker.visible = false;
  // sombra da bola projetada direto para baixo (noção de altura)
  const ballShadow = flat(new THREE.CircleGeometry(COURT.ballR * 1.6, 20), '#0b1530', 0.35);
  ballShadow.position.y = 0.018;
  // alcance máximo do pulo (cortada/bloqueio): aro no ar + haste até o chão
  const reach = new THREE.Group();
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.9 }));
  hoop.rotation.x = Math.PI / 2;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.45 }));
  reach.add(hoop, pole);
  reach.visible = false;
  scene.add(marker, ballShadow, reach);
  const trail = createTrail(scene);

  let current = null;
  let tick = null;
  function setMap(id) {
    const key = BUILDERS[id] ? id : 'atrio';
    if (key === current) return;
    current = key;
    for (const group of [env, crowd]) {
      disposeTree(group);
      group.clear();
    }
    if (scene.background?.isTexture) scene.background.dispose();
    const built = BUILDERS[key]();
    scene.background = built.background;
    scene.fog = built.fog;
    env.add(...built.objects);
    crowd.add(built.crowd);
    tick = built.tick || null;
  }
  setMap('atrio');

  return {
    scene, ball, marker, ballShadow, reach, trail, crowd, setMap,
    get map() { return current; },
    tick(dt, now) { tick?.(dt, now); },
  };
}

// Rastro verde-água da cortada, como no vídeo.
function createTrail(scene) {
  const count = 18;
  const positions = new Float32Array(count * 3);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const line = new THREE.Line(geom, new THREE.LineBasicMaterial({ color: '#43f0b0', transparent: true, opacity: 0.0 }));
  line.frustumCulled = false;
  scene.add(line);
  const history = [];
  return {
    push(p, intensity) {
      history.unshift([p.x, p.y, p.z]);
      history.length = Math.min(history.length, count);
      for (let i = 0; i < count; i += 1) {
        const h = history[Math.min(i, history.length - 1)];
        positions.set(h, i * 3);
      }
      geom.attributes.position.needsUpdate = true;
      line.material.opacity += (intensity - line.material.opacity) * 0.2;
    },
  };
}
