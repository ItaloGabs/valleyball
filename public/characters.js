// Atletas como UMA malha com esqueleto (SkinnedMesh) gerada no código:
// um desenho por atleta, articulações suavizadas e textura atlas própria
// (rosto, número e paleta de cores). A animação é procedural por poses (veja o fim do arquivo).
import * as THREE from '/vendor/three.module.js';
import { jumpHeight, sideOf } from './sim.js';
import { MeshBuilder, placed } from './geometry.js';

export const SKIN_TONES = ['#f3cfb3', '#e0ac85', '#c68863', '#9a6544', '#6e452d'];
export const HAIR_COLORS = ['#2b1d16', '#5a3920', '#c58a3d', '#141414', '#9c2f22', '#e8d29a'];
export const HAIR_STYLES = ['short', 'pony', 'bun', 'spiky', 'bob'];

const ATLAS = 512;
const CELL = 32;
const BLEND = 0.07; // meia largura da transição de pesos nas articulações (m)

// Posições do esqueleto em pose de ligação (pé no chão, olhando para +z, braços para baixo).
// Cabeça grande (HEAD) como os atletas do vídeo; as peças da cabeça usam headM().
const HEAD = 1.32;
const Y = { hips: 0.95, spine: 0.97, neck: 1.52, head: 1.74, shoulder: 1.44, elbow: 1.14, hand: 0.86, hip: 0.91, knee: 0.47 };
export const BONES = ['hips', 'spine', 'neck', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR'];
export const B = Object.fromEntries(BONES.map((name, i) => [name, i]));

const headM = (x, y, z, rx = 0, ry = 0, rz = 0) => placed(0, Y.head, 0, 0, 0, 0, HEAD, HEAD, HEAD).multiply(placed(x, y, z, rx, ry, rz));
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// ---------- Atlas ----------
// Desenhado em coordenadas de 512 numa tela 2× maior (mais nitidez de perto).
// Layout: rosto (topo inteiro) · número | camisa | cabelo · células sólidas · short | tênis.
const REGIONS = {
  jersey: [128, 128, 256, 128],
  hair: [384, 128, 128, 128],
  shorts: [0, 320, 256, 128],
  shoe: [256, 320, 128, 128],
};
// fx/fy de 0 a 1 dentro da região (fy = 0 no topo), com margem contra vazamento do mipmap
function regionUV(name, fx, fy) {
  const [x0, y0, w, h] = REGIONS[name];
  const cx = Math.min(1, Math.max(0, fx));
  const cy = Math.min(1, Math.max(0, fy));
  return [(x0 + 3 + cx * (w - 6)) / ATLAS, 1 - (y0 + 3 + cy * (h - 6)) / ATLAS];
}

function tint(hex, amt) {
  const c = new THREE.Color(hex);
  return `#${(amt < 0 ? c.multiplyScalar(1 + amt) : c.lerp(new THREE.Color('#ffffff'), amt)).getHexString()}`;
}

const EYE_COLORS = { '#e8d29a': '#3f7fb5', '#c58a3d': '#4f7a3a', '#9c2f22': '#5f7f45' };

function drawFace(g, skin, hair, mood) {
  g.save();
  g.fillStyle = skin;
  g.fillRect(0, 0, ATLAS, 128);
  g.scale(1, 0.5); // a esfera inteira cabe em 512×128; desenhamos em 512×256
  const cx = 128;
  const ey = 118;
  // volume: queixo e nuca mais escuros, testa e bochechas com brilho
  const under = g.createLinearGradient(0, 150, 0, 256);
  under.addColorStop(0, 'rgba(110,50,30,0)');
  under.addColorStop(1, 'rgba(110,50,30,0.25)');
  g.fillStyle = under;
  g.fillRect(0, 150, ATLAS, 106);
  const light = g.createRadialGradient(cx, ey - 14, 8, cx, ey - 14, 120);
  light.addColorStop(0, 'rgba(255,238,220,0.22)');
  light.addColorStop(1, 'rgba(255,238,220,0)');
  g.fillStyle = light;
  g.fillRect(cx - 130, 0, 260, 256);
  const back = g.createLinearGradient(cx + 128, 0, cx + 256, 0);
  back.addColorStop(0, 'rgba(90,40,25,0)');
  back.addColorStop(0.5, 'rgba(90,40,25,0.12)');
  back.addColorStop(1, 'rgba(90,40,25,0)');
  g.fillStyle = back;
  g.fillRect(cx + 128, 0, 128, 256);
  // bochechas
  g.fillStyle = 'rgba(255,110,110,0.22)';
  for (const dx of [-42, 42]) { g.beginPath(); g.ellipse(cx + dx, ey + 26, 12, 7, 0, 0, Math.PI * 2); g.fill(); }
  // olhos: branco, íris com degradê, pupila, dois brilhos e linha dos cílios
  const iris = EYE_COLORS[hair] || '#4a2c1a';
  for (const dx of [-30, 30]) {
    const ex = cx + dx;
    g.fillStyle = '#fbfbff';
    g.beginPath(); g.ellipse(ex, ey, 14, 19, 0, 0, Math.PI * 2); g.fill();
    const ig = g.createRadialGradient(ex, ey + 5, 2, ex, ey + 3, 12);
    ig.addColorStop(0, tint(iris, 0.35));
    ig.addColorStop(0.7, iris);
    ig.addColorStop(1, tint(iris, -0.45));
    g.fillStyle = ig;
    g.beginPath(); g.ellipse(ex, ey + 3, 10.5, 14.5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#121016';
    g.beginPath(); g.ellipse(ex, ey + 4, 5, 7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(ex + 4, ey - 4, 3.8, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(ex - 3.5, ey + 9, 1.8, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1c1414';
    g.lineCap = 'round';
    g.lineWidth = 4.5;
    g.beginPath(); g.ellipse(ex, ey, 14.5, 19.5, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    const out = Math.sign(dx);
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(ex + out * 13, ey - 8); g.lineTo(ex + out * 19, ey - 13); g.stroke();
    g.strokeStyle = 'rgba(110,50,35,0.35)';
    g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(ex, ey + 1, 14, 19, 0, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
  }
  // sobrancelhas na cor do cabelo
  g.strokeStyle = tint(hair, -0.15);
  g.lineWidth = 5;
  for (const dx of [-30, 30]) {
    const tilt = mood === 'sad' ? dx / 7 : -2;
    g.beginPath();
    g.moveTo(cx + dx - 13, ey - 27 + (mood === 'sad' ? tilt : 2));
    g.quadraticCurveTo(cx + dx, ey - 33, cx + dx + 13, ey - 28 - (mood === 'sad' ? tilt : 0));
    g.stroke();
  }
  // nariz
  g.strokeStyle = 'rgba(120,55,35,0.4)';
  g.lineWidth = 2.5;
  g.beginPath(); g.arc(cx, ey + 16, 5, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  // boca: sorriso aberto ou tristeza
  if (mood === 'sad') {
    g.strokeStyle = '#8a3a33';
    g.lineWidth = 4;
    g.beginPath(); g.arc(cx, ey + 52, 12, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  } else {
    g.fillStyle = '#7a2630';
    g.beginPath();
    g.moveTo(cx - 15, ey + 29);
    g.quadraticCurveTo(cx, ey + 33, cx + 15, ey + 29);
    g.quadraticCurveTo(cx, ey + 50, cx - 15, ey + 29);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#ffffff';
    g.fillRect(cx - 16, ey + 28, 32, 6);
    g.fillStyle = '#e8737d';
    g.beginPath(); g.ellipse(cx, ey + 43, 8, 5, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  g.restore();
}

// Camisa: u da revolução vai na horizontal (frente nas bordas, costas no meio).
function drawJersey(g, colors) {
  const [x0, y0, w, h] = REGIONS.jersey;
  const { jersey, accent, skin } = colors;
  g.save();
  g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  const base = g.createLinearGradient(0, y0, 0, y0 + h);
  base.addColorStop(0, tint(jersey, 0.1));
  base.addColorStop(0.55, jersey);
  base.addColorStop(1, tint(jersey, -0.2));
  g.fillStyle = base;
  g.fillRect(x0, y0, w, h);
  // painéis laterais mais escuros com filete na cor de destaque
  for (const u of [0.25, 0.75]) {
    const x = x0 + u * w;
    g.fillStyle = tint(jersey, -0.28);
    g.fillRect(x - 15, y0, 30, h);
    g.fillStyle = accent;
    g.fillRect(x - 18, y0, 3, h);
    g.fillRect(x + 15, y0, 3, h);
  }
  // tecido furadinho e algumas dobras
  g.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = y0; y < y0 + h; y += 3) for (let x = x0 + ((y / 3) % 2) * 1.5; x < x0 + w; x += 3) g.fillRect(x, y, 1, 1);
  g.strokeStyle = 'rgba(0,0,0,0.08)';
  g.lineWidth = 3;
  for (const [x, y] of [[x0 + 40, y0 + 80], [x0 + 150, y0 + 70], [x0 + 210, y0 + 95]]) {
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y + 10, x + 30, y + 6); g.stroke();
  }
  // ombros, barra e gola em V (desenhada nas duas bordas = frente)
  g.fillStyle = accent;
  g.fillRect(x0, y0, w, 8);
  g.fillRect(x0, y0 + h - 12, w, 12);
  g.fillStyle = 'rgba(0,0,0,0.15)';
  g.fillRect(x0, y0 + h - 13, w, 2);
  for (const x of [x0, x0 + w]) {
    g.fillStyle = skin;
    g.beginPath(); g.moveTo(x - 20, y0); g.lineTo(x, y0 + 26); g.lineTo(x + 20, y0); g.closePath(); g.fill();
    g.strokeStyle = accent;
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(x - 22, y0 + 4); g.lineTo(x, y0 + 29); g.lineTo(x + 22, y0 + 4); g.stroke();
  }
  g.restore();
}

function drawShorts(g, colors) {
  const [x0, y0, w, h] = REGIONS.shorts;
  const base = g.createLinearGradient(0, y0, 0, y0 + h);
  base.addColorStop(0, tint(colors.shorts, 0.08));
  base.addColorStop(1, tint(colors.shorts, -0.25));
  g.fillStyle = base;
  g.fillRect(x0, y0, w, h);
  g.fillStyle = tint(colors.shorts, -0.35);
  g.fillRect(x0, y0, w, 14); // cós
  g.fillStyle = 'rgba(255,255,255,0.18)';
  for (let x = x0; x < x0 + w; x += 6) g.fillRect(x, y0 + 4, 3, 1.5);
  for (const u of [0.25, 0.75]) {
    g.fillStyle = colors.accent;
    g.fillRect(x0 + u * w - 7, y0 + 14, 4, h);
    g.fillRect(x0 + u * w + 3, y0 + 14, 4, h);
  }
}

// Tênis em projeção lateral: calcanhar à esquerda, bico à direita, sola embaixo.
function drawShoe(g, colors) {
  const [x0, y0, w, h] = REGIONS.shoe;
  const base = g.createLinearGradient(0, y0, 0, y0 + h);
  base.addColorStop(0, tint(colors.shoe, 0.15));
  base.addColorStop(1, tint(colors.shoe, -0.15));
  g.fillStyle = base;
  g.fillRect(x0, y0, w, h);
  g.fillStyle = tint(colors.shoe, 0.35);
  g.beginPath(); g.ellipse(x0 + w, y0 + h * 0.62, w * 0.3, h * 0.3, 0, 0, Math.PI * 2); g.fill(); // biqueira
  g.strokeStyle = colors.jersey;
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(x0 + w * 0.18, y0 + h * 0.62); g.quadraticCurveTo(x0 + w * 0.5, y0 + h * 0.66, x0 + w * 0.78, y0 + h * 0.3); g.stroke();
  g.fillStyle = tint(colors.shoe, -0.3);
  g.fillRect(x0, y0 + h * 0.2, w * 0.12, h * 0.55); // reforço do calcanhar
  g.fillStyle = '#f4f6fb';
  g.fillRect(x0, y0 + h * 0.76, w, h * 0.24); // entressola
  g.fillStyle = '#9aa2b1';
  g.fillRect(x0, y0 + h * 0.79, w, 3);
  g.fillStyle = '#3a3f4b';
  g.fillRect(x0, y0 + h * 0.93, w, h * 0.07); // solado
}

// Cabelo: mechas verticais (da coroa para baixo) e um reflexo em faixa.
function drawHair(g, hair) {
  const [x0, y0, w, h] = REGIONS.hair;
  const r = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
  g.save();
  g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  const base = g.createLinearGradient(0, y0, 0, y0 + h);
  base.addColorStop(0, tint(hair, -0.2));
  base.addColorStop(0.35, tint(hair, 0.18));
  base.addColorStop(0.5, hair);
  base.addColorStop(1, tint(hair, -0.3));
  g.fillStyle = base;
  g.fillRect(x0, y0, w, h);
  g.lineCap = 'round';
  for (let i = 0; i < 160; i += 1) {
    const x = x0 + r() * w;
    const y = y0 + r() * h * 0.6;
    g.strokeStyle = r() < 0.5 ? tint(hair, -0.35) : tint(hair, 0.3);
    g.globalAlpha = 0.25 + r() * 0.35;
    g.lineWidth = 0.8 + r() * 1.4;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (r() - 0.5) * 6, y + 20, x + (r() - 0.5) * 8, y + 30 + r() * 50); g.stroke();
  }
  g.restore();
}

function createAtlas(colors, skin, number) {
  const c = document.createElement('canvas');
  c.width = c.height = ATLAS * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  drawFace(g, skin, colors.hair, 'happy');
  // número (região 128×128 em x 0..128, y 128..256) com a cor da camisa ao fundo
  g.fillStyle = colors.jersey;
  g.fillRect(0, 128, 128, 128);
  g.font = '900 92px "Baloo 2", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(0,0,0,0.22)';
  g.strokeText(String(number), 64, 198);
  g.fillStyle = colors.accent;
  g.fillText(String(number), 64, 198);
  drawJersey(g, colors);
  drawHair(g, colors.hair);
  drawShorts(g, colors);
  drawShoe(g, colors);
  // paleta: células sólidas a partir de y = 256
  const cells = {};
  Object.entries(colors).forEach(([name, color], i) => {
    const x = (i % (ATLAS / CELL)) * CELL;
    const y = 256 + Math.floor(i / (ATLAS / CELL)) * CELL;
    g.fillStyle = color;
    g.fillRect(x, y, CELL, CELL);
    cells[name] = [(x + CELL / 2) / ATLAS, 1 - (y + CELL / 2) / ATLAS];
  });
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { canvas: c, ctx: g, texture, cells };
}

// ---------- Pesos do esqueleto ----------
// Cadeia vertical: bones[0] acima de joints[0], bones[1] entre joints[0] e joints[1], ...
function chain(bones, joints, down = true) {
  return (p) => {
    const cs = joints.map((jy) => smooth(-BLEND, BLEND, down ? jy - p.y : p.y - jy));
    const w = bones.map((bone, i) => [bone, (i === 0 ? 1 : cs[i - 1]) - (i < cs.length ? cs[i] : 0)]);
    return w.filter(([, x]) => x > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
  };
}
const rigid = (bone) => () => [[bone, 1]];

function lathe(profile, segments = 20) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

function buildBody(atlas, hairStyle) {
  const mb = new MeshBuilder({ skin: true });
  const cell = (name) => atlas.cells[name];
  const torsoW = chain([B.hips, B.spine], [Y.spine + 0.04], false);

  // tronco (camisa com barra e gola na cor de destaque)
  mb.add(lathe([[0, -0.06], [0.15, -0.05], [0.172, 0.05], [0.168, 0.18], [0.19, 0.32], [0.205, 0.42], [0.18, 0.5], [0.1, 0.56], [0, 0.57]]), {
    matrix: placed(0, Y.spine, 0, 0, 0, 0, 1, 1, 0.72),
    uv: (u, v, p) => regionUV('jersey', u, (Y.spine + 0.57 - p.y) / 0.63),
    weights: torsoW,
  });
  // quadril / short
  mb.add(lathe([[0, -0.2], [0.12, -0.19], [0.18, -0.1], [0.182, 0.02], [0.168, 0.1], [0, 0.11]]), {
    matrix: placed(0, Y.hips, 0, 0, 0, 0, 1, 1, 0.8), uv: (u, v, p) => regionUV('shorts', u, (Y.hips + 0.11 - p.y) / 0.31), weights: rigid(B.hips),
  });
  // pescoço e cabeça
  mb.add(new THREE.CylinderGeometry(0.058, 0.064, 0.16, 12), { matrix: placed(0, Y.neck + 0.05, 0), uv: cell('skin'), weights: chain([B.spine, B.neck], [Y.neck], false) });
  mb.add(new THREE.SphereGeometry(0.155, 32, 20), { matrix: headM(0, 0, 0), uv: (u, v) => [u, 0.75 + v * 0.25], weights: rigid(B.head) });
  for (const sx of [-1, 1]) mb.add(new THREE.SphereGeometry(0.035, 10, 8), { matrix: headM(sx * 0.152, -0.01, 0), uv: cell('skin'), weights: rigid(B.head) });
  mb.add(new THREE.TorusGeometry(0.157, 0.016, 6, 24), { matrix: headM(0, 0.05, 0, Math.PI / 2 - 0.25), uv: cell('accent'), weights: rigid(B.head) });
  addHair(mb, hairStyle, (u, v) => regionUV('hair', u, 1 - v));
  // números nas costas e no peito
  const numberUV = (u, v) => [u * 0.25, 0.5 + v * 0.25];
  mb.add(new THREE.PlaneGeometry(0.24, 0.24), { matrix: placed(0, Y.spine + 0.32, -0.152, 0, Math.PI), uv: numberUV, weights: rigid(B.spine) });
  mb.add(new THREE.PlaneGeometry(0.12, 0.12), { matrix: placed(0, Y.spine + 0.36, 0.155), uv: numberUV, weights: rigid(B.spine) });

  for (const [sx, sh, el] of [[1, B.shoulderL, B.elbowL], [-1, B.shoulderR, B.elbowR]]) {
    const x = sx * 0.24;
    const armW = chain([B.spine, sh, el], [Y.shoulder - 0.02, Y.elbow]);
    mb.add(new THREE.SphereGeometry(0.078, 14, 10), { matrix: placed(x, Y.shoulder, 0), uv: cell('jersey'), weights: armW });
    mb.add(new THREE.CapsuleGeometry(0.064, 0.2, 6, 14), { matrix: placed(x, Y.shoulder - 0.15, 0), uv: (u, v, p) => cell(p.y > Y.shoulder - 0.13 ? 'jersey' : 'skin'), weights: armW });
    mb.add(new THREE.CapsuleGeometry(0.05, 0.19, 6, 12), { matrix: placed(x, Y.elbow - 0.13, 0), uv: cell('skin'), weights: armW });
    mb.add(new THREE.SphereGeometry(0.056, 12, 10), { matrix: placed(x, Y.hand, 0.005, 0, 0, 0, 0.9, 1.1, 0.8), uv: cell('skin'), weights: armW });
  }
  for (const [sx, hip, knee] of [[1, B.hipL, B.kneeL], [-1, B.hipR, B.kneeR]]) {
    const x = sx * 0.1;
    const legW = chain([B.hips, hip, knee], [Y.hip + 0.02, Y.knee]);
    mb.add(new THREE.CapsuleGeometry(0.09, 0.27, 6, 14), { matrix: placed(x, Y.hip - 0.19, 0), uv: (u, v, p) => cell(p.y > Y.hip - 0.17 ? 'shorts' : 'skin'), weights: legW });
    mb.add(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 14), { matrix: placed(x, Y.knee, 0.004), uv: cell('white'), weights: legW });
    mb.add(new THREE.CapsuleGeometry(0.066, 0.25, 6, 12), { matrix: placed(x, Y.knee - 0.2, 0), uv: (u, v, p) => cell(p.y < Y.knee - 0.29 ? 'white' : 'skin'), weights: legW });
    mb.add(new THREE.BoxGeometry(0.115, 0.085, 0.26, 2, 1, 3), { matrix: placed(x, 0.045, 0.05), uv: (u, v, p) => regionUV('shoe', (p.z + 0.08) / 0.26, 1 - p.y / 0.085), weights: legW });
  }
  return mb.build();
}

function addHair(mb, style, uv) {
  const w = rigid(B.head);
  mb.add(new THREE.SphereGeometry(0.163, 24, 14, 0, Math.PI * 2, 0, Math.PI * (style === 'bob' ? 0.62 : 0.5)), { matrix: headM(0, 0.01, -0.012, -0.25), uv, weights: w });
  if (style === 'pony') mb.add(new THREE.CapsuleGeometry(0.05, 0.18, 4, 8), { matrix: headM(0, -0.02, -0.17, 0.5), uv, weights: w });
  else if (style === 'bun') mb.add(new THREE.SphereGeometry(0.07, 14, 10), { matrix: headM(0, 0.14, -0.08), uv, weights: w });
  else if (style === 'spiky') {
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      mb.add(new THREE.ConeGeometry(0.045, 0.12, 6), { matrix: headM(Math.cos(a) * 0.08, 0.13, Math.sin(a) * 0.08 - 0.02, Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6), uv, weights: w });
    }
  } else if (style === 'bob') {
    mb.add(new THREE.SphereGeometry(0.168, 20, 12, Math.PI * 0.9, Math.PI * 1.2, 0.4, 1.4), { matrix: headM(0, -0.02, 0), uv, weights: w });
  }
}

function buildSkeleton() {
  const bones = BONES.map((name) => { const b = new THREE.Bone(); b.name = name; return b; });
  const at = (name, parent, x, y, z = 0) => { bones[B[name]].position.set(x, y, z); if (parent) bones[B[parent]].add(bones[B[name]]); };
  at('hips', null, 0, Y.hips);
  at('spine', 'hips', 0, Y.spine - Y.hips);
  at('neck', 'spine', 0, Y.neck - Y.spine);
  at('head', 'neck', 0, Y.head - Y.neck);
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    at(`shoulder${s}`, 'spine', sx * 0.24, Y.shoulder - Y.spine);
    at(`elbow${s}`, `shoulder${s}`, 0, Y.elbow - Y.shoulder);
    at(`hip${s}`, 'hips', sx * 0.1, Y.hip - Y.hips);
    at(`knee${s}`, `hip${s}`, 0, Y.knee - Y.hip);
  }
  return bones;
}

export function createCharacter({ team, jersey, shorts = null, accent = '#ffffff', skin = SKIN_TONES[1], hair = HAIR_COLORS[0], hairStyle = 'short', number = 1 }) {
  const colors = {
    jersey, accent, skin, hair, white: '#f4f6fb', shoe: accent,
    shorts: shorts || (team === 'blue' ? '#14244f' : '#3d1838'),
  };
  const atlas = createAtlas(colors, skin, number);
  const geometry = buildBody(atlas, hairStyle);
  const material = new THREE.MeshStandardMaterial({ map: atlas.texture, roughness: 0.55 });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  const bones = buildSkeleton();
  mesh.add(bones[B.hips]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true;
  mesh.frustumCulled = false;

  const root = new THREE.Group();
  root.add(mesh);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 40),
    new THREE.MeshBasicMaterial({ color: jersey, transparent: true, opacity: 0, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  ring.visible = false;

  const bone = (name) => bones[B[name]];
  return {
    root, ring, mesh, atlas, mood: 'happy', skinColor: skin, hairColor: hair, handLen: Y.elbow - Y.hand + 0.03,
    body: bone('hips'), spine: bone('spine'), neck: bone('neck'), head: bone('head'),
    arms: [{ shoulder: bone('shoulderL'), elbow: bone('elbowL'), side: 1 }, { shoulder: bone('shoulderR'), elbow: bone('elbowR'), side: -1 }],
    legs: [{ hip: bone('hipL'), knee: bone('kneeL'), side: 1 }, { hip: bone('hipR'), knee: bone('kneeR'), side: -1 }],
    pose: computeRest(), phase: Math.random() * 10, yaw: 0, vx: 0, vz: 0, lastX: null, lastZ: null, team,
    dispose() {
      geometry.dispose();
      material.dispose();
      atlas.texture.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
    },
  };
}

// ---------- Animação procedural ----------
// Uma pose é um conjunto de ângulos (rad) e deslocamentos (m). Ângulos negativos
// em sh/hip levam braço/coxa para a frente; knee positivo dobra a perna para trás;
// shz/hipz positivos abrem o membro para o lado; twist negativo puxa o ombro
// direito para trás (armar o braço).
function computeRest() {
  return {
    spine: 0.2, neck: 0, crouch: 0.08, lean: 0, twist: 0, bend: 0, look: 0, bob: 0,
    sh: [-0.4, -0.4], shz: [0.15, 0.15], el: [-0.7, -0.7], hip: [-0.35, -0.35], hipz: [0.04, 0.04], knee: [0.7, 0.7],
  };
}
const clonePose = (p) => ({ ...p, sh: [...p.sh], shz: [...p.shz], el: [...p.el], hip: [...p.hip], hipz: [...p.hipz], knee: [...p.knee] });

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (t, a, b) => ease((t - a) / (b - a));
// braço/perna: [esquerdo, direito]
const both = (v) => [v, v];

// Animações de corpo inteiro (substituem a locomoção); as outras só mexem nos braços.
const FULL_BODY = new Set(['bump', 'dig', 'set', 'spike', 'block', 'toss', 'serve', 'ready', 'celebrate', 'sad', 'whiff']);
// contato com a bola dentro de cada animação (s depois de t0)
const CONTACT_AT = { bump: 0.25, dig: 0.25, set: 0.15, serve: 0.12 };

// Andar, correr, recuar de costas e deslocamento lateral (passo cruzado curto).
function locomotion(pose, run) {
  const sp = run.speed;
  if (sp < 0.35) return;
  const w = ramp(sp, 0.35, 1.1);
  const k = Math.min(1, sp / 6.5);
  const s = Math.sin(run.cycle);
  const c = Math.cos(run.cycle);
  const total = Math.abs(run.fwd) + Math.abs(run.lat) || 1;
  const latW = Math.abs(run.lat) / total;
  const dir = run.fwd < 0 ? -1 : 1;

  // para a frente / de costas
  const stride = clonePose(pose);
  const amp = (0.28 + 0.62 * k) * (dir < 0 ? 0.6 : 1);
  stride.spine = dir > 0 ? mix(0.22, 0.48, k) : 0.12;
  stride.crouch = 0.05 + 0.04 * k;
  stride.bob = Math.abs(c) * 0.055 * k;
  stride.hip = [-s * amp * dir - 0.12 * k, s * amp * dir - 0.12 * k];
  stride.knee = [0.22 + Math.max(0, c * dir) * (0.35 + 1.25 * k), 0.22 + Math.max(0, -c * dir) * (0.35 + 1.25 * k)];
  stride.hipz = both(0.03);
  stride.sh = [s * amp * dir * 0.95 - 0.2, -s * amp * dir * 0.95 - 0.2];
  stride.shz = both(0.12);
  stride.el = both(mix(-0.45, -1.45, k));
  stride.twist = s * 0.12 * k * dir;

  // lateral: base aberta, agachado, braços prontos; a perna da frente abre e a outra fecha
  const shuffle = clonePose(pose);
  const lead = run.lat > 0 ? 0 : 1;
  const open = Math.max(0, s);
  shuffle.spine = 0.42;
  shuffle.crouch = 0.17 + open * 0.03;
  shuffle.bob = Math.max(0, c) * 0.035;
  shuffle.hip = both(-0.62);
  shuffle.knee = both(1.0);
  shuffle.hipz = [0, 0];
  shuffle.hipz[lead] = 0.12 + open * 0.3;
  shuffle.hipz[1 - lead] = 0.12 + (1 - open) * 0.14;
  shuffle.sh = both(-0.75);
  shuffle.shz = both(0.32);
  shuffle.el = both(-1.05);
  shuffle.bend = (run.lat > 0 ? 1 : -1) * 0.06;

  lerpPose(stride, shuffle, latW);
  lerpPose(pose, stride, w);
}

// Preparação do pulo, pernas no ar e amortecimento da queda (vale para qualquer pulo).
function jumpLegs(pose, p, time, tucked = [0.55, 0.35]) {
  const j = p.jump;
  if (!j) return;
  const tj = time - j.t0;
  if (tj > -0.22 && tj < 0) {
    const l = ramp(tj, -0.22, -0.06) * (1 - ramp(tj, -0.04, 0));
    pose.crouch += 0.22 * l;
    pose.hip = pose.hip.map((v) => v - 0.55 * l);
    pose.knee = pose.knee.map((v) => v + 0.95 * l);
    pose.spine += 0.25 * l;
  } else if (tj >= 0 && tj < j.dur) {
    const u = tj / j.dur;
    const tuck = Math.sin(Math.PI * u);
    pose.crouch = 0;
    pose.hip = [mix(-0.15, -0.45, tuck), mix(-0.05, -0.15, tuck)];
    pose.knee = [mix(0.15, tucked[0] + 0.2, tuck), mix(0.15, tucked[1] + 0.35, tuck)];
    pose.hipz = both(0.05);
  } else if (tj >= j.dur && tj < j.dur + 0.38) {
    const l = 1 - ramp(tj, j.dur, j.dur + 0.38);
    pose.crouch += 0.24 * l;
    pose.hip = pose.hip.map((v) => v - 0.6 * l);
    pose.knee = pose.knee.map((v) => v + 1.05 * l);
    pose.spine += 0.3 * l;
  }
}

// Comemoração: 0 pulando com os braços para cima, 1 soco no ar, 2 batendo palmas,
// 3 dancinha (braços dobrados no ritmo, quadril e joelhos balançando).
function celebratePose(pose, v, ts, clapShz = [-0.24, -0.24]) {
  pose.neck = -0.15; pose.crouch = 0.02;
  if (v === 0) {
    const hop = Math.abs(Math.sin(ts * 6.2));
    const wave = Math.sin(ts * 9);
    pose.bob = hop * 0.26;
    pose.sh = [-2.85 + wave * 0.22, -2.85 - wave * 0.22];
    pose.shz = both(0.5); pose.el = both(-0.25);
    pose.spine = -0.12;
    pose.hip = both(mix(-0.5, -0.15, hop)); pose.knee = both(mix(1.0, 0.25, hop));
  } else if (v === 1) {
    const pump = ease(Math.abs(Math.sin(ts * 4.2)));
    pose.spine = mix(0.15, 0.45, pump); pose.crouch = mix(0.08, 0.2, pump);
    pose.sh = [-0.55, mix(-2.5, -0.7, pump)]; pose.el = [-1.9, mix(-1.6, -2.3, pump)];
    pose.shz = [0.35, 0.25];
    pose.hip = both(mix(-0.4, -0.75, pump)); pose.knee = both(mix(0.7, 1.25, pump)); pose.hipz = both(0.14);
    pose.twist = mix(0, 0.25, pump); pose.neck = mix(-0.1, 0.2, pump);
  } else if (v === 2) {
    const clap = ease(Math.abs(Math.sin(ts * 6.5)));
    pose.bob = Math.abs(Math.sin(ts * 3.25)) * 0.07;
    pose.spine = 0.05;
    pose.sh = both(CLAP.sh); pose.el = both(CLAP.el); pose.shz = [mix(0.7, clapShz[0], clap), mix(0.7, clapShz[1], clap)];
    pose.hip = both(-0.25); pose.knee = both(0.45);
  } else {
    const beat = Math.sin(ts * 7);
    const sway = Math.sin(ts * 3.5);
    pose.spine = 0.1; pose.bend = sway * 0.12; pose.twist = sway * 0.25;
    pose.crouch = 0.08 + Math.abs(beat) * 0.05;
    pose.sh = [-0.7 - beat * 0.35, -0.7 + beat * 0.35]; pose.shz = both(0.3); pose.el = both(-1.45);
    pose.hip = both(-0.35); pose.knee = both(0.65 + Math.abs(beat) * 0.2); pose.hipz = both(0.1);
    pose.neck = -0.1; pose.look = sway * 0.2;
  }
}

// Ponto perdido: 0 mãos na cabeça, 1 mãos nos joelhos, 2 balançando a cabeça,
// 3 mão no rosto.
function sadPose(pose, v, ts) {
  if (v === 0) {
    pose.spine = -0.05; pose.neck = -0.25; pose.crouch = 0.04;
    pose.sh = both(-2.55); pose.shz = both(0.95); pose.el = both(-2.35);
    pose.hip = both(-0.15); pose.knee = both(0.3);
    pose.bend = Math.sin(ts * 1.6) * 0.06;
  } else if (v === 1) {
    const breath = Math.sin(ts * 3.2) * 0.04;
    pose.spine = 0.95 + breath; pose.neck = 0.25; pose.crouch = 0.14;
    pose.sh = both(-0.95); pose.shz = both(0.05); pose.el = both(-0.25);
    pose.hip = both(-0.75); pose.knee = both(0.75); pose.hipz = both(0.1);
  } else if (v === 2) {
    pose.spine = 0.45; pose.neck = 0.55; pose.crouch = 0.08;
    pose.sh = both(0.05); pose.shz = both(0.06); pose.el = both(-0.15);
    pose.hip = both(-0.25); pose.knee = both(0.5);
    pose.look = Math.sin(ts * 7) * 0.35 * (1 - ramp(ts, 0.6, 1.6));
  } else {
    pose.spine = 0.4; pose.neck = 0.45; pose.crouch = 0.08; pose.twist = 0.12;
    pose.sh = [0.05, -1.45]; pose.shz = [0.08, -0.35]; pose.el = [-0.2, -2.25];
    pose.hip = [-0.2, -0.35]; pose.knee = [0.45, 0.6];
  }
}

function targetPose(p, time, run) {
  const pose = computeRest();
  const a = p.anim;
  const ts = a ? time - a.t0 : Infinity;
  const active = a && ts >= 0 && ts <= a.dur;
  const name = active ? a.name : null;
  const u = active ? ts / a.dur : 2;
  const variant = (a?.v ?? Math.floor(run.seed * 3.7)) % 4;

  // espera: respiração e um leve balanço de peso
  pose.spine += Math.sin(time * 2.4 + run.seed) * 0.025;
  pose.bend = Math.sin(time * 0.8 + run.seed) * 0.03;
  pose.hipz = [0.04 + Math.max(0, pose.bend) * 0.6, 0.04 + Math.max(0, -pose.bend) * 0.6];
  if (!name || !FULL_BODY.has(name)) locomotion(pose, run);

  if (name === 'hold') {
    // bola nas duas mãos antes do lançamento
    pose.sh = both(-1.0); pose.shz = both(0.0); pose.el = both(-0.75);
  } else if (name === 'bump' || name === 'dig') {
    const dig = name === 'dig';
    const lift = ramp(ts, 0.18, 0.32) * (1 - ramp(ts, 0.55, a.dur));
    pose.spine = dig ? 0.85 : mix(0.45, 0.3, lift);
    pose.lean = dig ? ramp(ts, 0, 0.25) * 0.25 : 0;
    pose.crouch = dig ? 0.4 : mix(0.26, 0.14, lift);
    pose.sh = both(mix(-0.85, -1.25, lift));
    pose.shz = both(-0.24); pose.el = both(0);
    pose.hip = dig ? [-1.3, 0.3] : both(mix(-0.9, -0.6, lift));
    pose.knee = dig ? [1.35, 0.35] : both(mix(1.45, 0.95, lift));
    pose.hipz = dig ? [0.08, 0.15] : both(0.16);
  } else if (name === 'set') {
    const push = ramp(ts, 0.1, 0.3);
    pose.spine = 0.02; pose.neck = -0.3;
    pose.sh = both(mix(-2.55, -2.95, push)); pose.shz = both(mix(0.38, 0.22, push));
    pose.el = both(mix(-1.75, -0.12, push));
    pose.crouch = mix(0.18, 0, push); pose.bob = push * 0.03 * (1 - ramp(ts, 0.4, a.dur));
    pose.hip = [mix(-0.7, -0.2, push), mix(-0.4, -0.05, push)];
    pose.knee = [mix(1.0, 0.2, push), mix(0.8, 0.2, push)];
  } else if (name === 'spike') {
    const tj = p.jump ? time - p.jump.t0 : -1;
    const tw = p.swingAt != null ? time - p.swingAt : -Infinity;
    if (!p.jump || tj < 0) {
      // últimos passos da passada: braços vão para trás e o corpo abaixa
      const load = p.jump ? ramp(tj, -0.3, -0.05) : ramp(ts, 0, 0.1);
      pose.spine = mix(0.35, 0.65, load);
      pose.sh = both(mix(-0.3, 0.95, load)); pose.el = both(-0.15); pose.shz = both(0.2);
      pose.hip = both(-0.5); pose.knee = both(0.9);
    } else {
      // decolagem: os dois braços sobem; no alto, arco e flecha (esquerdo aponta, direito armado)
      const up = ramp(tj, 0, 0.14);
      const bow = ramp(tj, 0.1, 0.26);
      pose.spine = mix(0.2, -0.22, bow); pose.neck = -0.15;
      pose.twist = -0.38 * bow;
      pose.sh = [mix(0.9, -2.75, up), mix(0.9, mix(-2.9, -2.65, bow), up)];
      pose.el = [-0.15, mix(-0.15, -2.15, bow)];
      pose.shz = [0.15, mix(0.15, 0.45, bow)];
      // batida: o braço estica bem alto e passa pela frente do corpo
      const ext = ramp(tw, -0.08, 0.02);
      const follow = ramp(tw, 0.02, 0.3);
      if (ext > 0) {
        pose.sh[1] = mix(mix(pose.sh[1], -3.0, ext), -0.35, follow);
        pose.el[1] = mix(mix(pose.el[1], -0.05, ext), -0.35, follow);
        pose.shz[1] = mix(pose.shz[1], -0.25, follow);
        pose.twist = mix(mix(pose.twist, 0.05, ext), 0.4, follow);
        pose.spine = mix(pose.spine, 0.55, follow);
        pose.sh[0] = mix(pose.sh[0], -0.7, follow);
        pose.el[0] = mix(pose.el[0], -1.3, follow);
      }
      jumpLegs(pose, p, time, [0.95, 0.45]);
    }
  } else if (name === 'block') {
    const up = ramp(ts, 0, 0.12);
    const down = p.jump ? ramp(time - p.jump.t0, p.jump.dur * 0.7, p.jump.dur + 0.1) : 0;
    pose.spine = mix(0.25, -0.04, up); pose.neck = -0.1;
    pose.sh = both(mix(mix(-1.7, -2.78, up), -1.8, down));
    pose.el = both(mix(mix(-1.2, -0.02, up), -0.8, down));
    pose.shz = both(0.1);
    jumpLegs(pose, p, time, [0.3, 0.3]);
  } else if (name === 'toss') {
    // lançamento do saque: o esquerdo solta a bola e fica apontando; o direito arma atrás da cabeça
    const th = a.tc != null ? time - a.tc : ts - 1;
    const lift = ramp(ts, 0, 0.3);
    const cock = ramp(ts, 0.08, 0.5);
    const drop = ramp(th, -0.22, -0.05);
    pose.spine = mix(0.15, -0.12, cock); pose.twist = -0.42 * cock;
    pose.sh = [mix(mix(-1.0, -2.85, lift), -1.1, drop), mix(-1.0, -2.65, cock)];
    pose.el = [mix(mix(-0.75, 0, lift), -1.5, drop), mix(-0.75, -2.15, cock)];
    pose.shz = [mix(0.0, 0.05, lift), mix(0.0, 0.5, cock)];
    pose.hip = [-0.5, 0.05]; pose.knee = [0.45, 0.35];
    jumpLegs(pose, p, time, [0.5, 0.85]);
  } else if (name === 'serve') {
    // batida: estica o braço no alto, acerta e acompanha o movimento para baixo
    const ext = ramp(ts, 0, CONTACT_AT.serve);
    const follow = ramp(ts, CONTACT_AT.serve, CONTACT_AT.serve + 0.32);
    pose.spine = mix(mix(-0.12, -0.05, ext), 0.55, follow);
    pose.twist = mix(mix(-0.42, 0.05, ext), 0.38, follow);
    pose.sh = [mix(-1.1, -0.45, follow), mix(mix(-2.65, -3.0, ext), -0.45, follow)];
    pose.el = [mix(-1.5, -1.1, follow), mix(mix(-2.15, -0.02, ext), -0.3, follow)];
    pose.shz = [0.1, mix(0.45, -0.2, follow)];
    pose.hip = [-0.5, 0.05]; pose.knee = [0.45, 0.35];
    jumpLegs(pose, p, time, [0.5, 0.85]);
  } else if (name === 'ready') {
    // posição de espera agachada, braços à frente (tela VS)
    pose.spine = 0.45; pose.crouch = 0.32;
    pose.sh = [-0.75, -0.6]; pose.shz = both(0.65); pose.el = both(-0.95);
    pose.hip = [-1.05, -0.75]; pose.knee = [1.55, 1.25]; pose.hipz = both(0.12);
    pose.bob = Math.sin(time * 5 + run.seed) * 0.012;
  } else if (name === 'celebrate') {
    celebratePose(pose, a.dur > 10 ? (variant + Math.floor(ts / 3)) % 4 : variant, ts, run.clapShz);
  } else if (name === 'sad') {
    sadPose(pose, a.dur > 10 ? (variant + Math.floor(ts / 4)) % 4 : variant, ts);
  } else if (name === 'whiff') {
    // não alcançou: estica-se atrás da bola, depois se recompõe e lamenta
    const reach = ramp(ts, 0, 0.18) * (1 - ramp(ts, 0.45, 0.75));
    const upset = ramp(ts, 0.55, 0.8) * (1 - ramp(ts, a.dur - 0.25, a.dur));
    pose.spine = mix(mix(0.25, 0.85, reach), 0.05, upset);
    pose.crouch = mix(0.1, 0.36, reach); pose.lean = reach * 0.2;
    pose.sh = both(mix(mix(-0.5, -1.45, reach), -2.5, upset));
    pose.el = both(mix(mix(-0.6, -0.05, reach), -2.3, upset));
    pose.shz = both(mix(mix(0.15, -0.05, reach), 0.95, upset));
    pose.hip = [mix(-0.35, -1.25, reach), mix(-0.35, 0.25, reach)];
    pose.knee = [mix(0.6, 1.35, reach), mix(0.6, 0.4, reach)];
    pose.neck = mix(0, -0.3, upset);
    pose.bend = Math.sin(ts * 2.2) * 0.08 * upset;
  }

  // toque ruim: depois do contato o corpo desequilibra e os braços se abrem
  if (name && a.grade === 'poor' && CONTACT_AT[name] != null) {
    const off = ramp(ts, CONTACT_AT[name] + 0.04, CONTACT_AT[name] + 0.25) * (1 - ramp(ts, a.dur - 0.3, a.dur));
    const wob = Math.sin(ts * 14);
    pose.shz = [mix(pose.shz[0], 0.85, off), mix(pose.shz[1], 0.45, off)];
    pose.sh = [mix(pose.sh[0], -1.6 + wob * 0.2, off), mix(pose.sh[1], -0.7 - wob * 0.2, off)];
    pose.el = both(mix(pose.el[0], -0.7, off));
    pose.twist = mix(pose.twist, 0.35, off);
    pose.bend = mix(pose.bend, 0.18 + wob * 0.04, off);
    pose.spine = mix(pose.spine, 0.1, off);
    pose.hip = [mix(pose.hip[0], -0.75, off), mix(pose.hip[1], 0.15, off)];
    pose.knee = [mix(pose.knee[0], 0.9, off), mix(pose.knee[1], 0.35, off)];
  }
  if (!name || !FULL_BODY.has(name)) jumpLegs(pose, p, time);
  return pose;
}

function lerpPose(cur, tgt, k) {
  for (const key of Object.keys(tgt)) {
    if (Array.isArray(tgt[key])) for (let i = 0; i < 2; i += 1) cur[key][i] = mix(cur[key][i], tgt[key][i], k);
    else cur[key] = mix(cur[key], tgt[key], k);
  }
}

function setMood(ch, mood) {
  if (ch.mood === mood || !ch.atlas) return;
  ch.mood = mood;
  drawFace(ch.atlas.ctx, ch.skinColor, ch.hairColor, mood);
  ch.atlas.texture.needsUpdate = true;
}

// Braços da palma. O fechamento (shz) depende da largura dos ombros e do tamanho do
// braço de cada atleta: é calculado nos ossos dele para as palmas se encostarem no
// meio, sem atravessar uma a outra.
const CLAP = { sh: -1.75, el: -0.55, gap: 0.022 };
function solveClap(ch) {
  return ch.arms.map((arm, i) => {
    const saved = [arm.shoulder.rotation.clone(), arm.elbow.rotation.clone()];
    const hand = new THREE.Vector3();
    const handX = (shz) => {
      arm.shoulder.rotation.set(CLAP.sh, 0, shz * arm.side);
      arm.elbow.rotation.set(CLAP.el, 0, 0);
      arm.shoulder.updateMatrixWorld(true);
      arm.elbow.localToWorld(ch.handLocal ? hand.copy(ch.handLocal[i]) : hand.set(0, -ch.handLen, 0));
      return ch.spine.worldToLocal(hand).x * arm.side;
    };
    let lo = -0.9;
    let hi = 0.5;
    for (let k = 0; k < 24; k += 1) {
      const mid = (lo + hi) / 2;
      if (handX(mid) > CLAP.gap) hi = mid; else lo = mid;
    }
    arm.shoulder.rotation.copy(saved[0]);
    arm.elbow.rotation.copy(saved[1]);
    return (lo + hi) / 2;
  });
}

const HIT_ANIMS = new Set(['bump', 'dig', 'set', 'spike', 'block', 'toss', 'serve', 'hold']);

// Aplica posição/pose ao modelo a partir do estado do atleta na simulação.
export function animateCharacter(ch, p, time, dt, ball, highlight) {
  const a = p.anim;
  const name = a && time >= a.t0 && time <= a.t0 + a.dur ? a.name : null;

  // velocidade real (pela posição) para saber para onde ele anda em relação ao corpo
  if (ch.lastX != null && dt > 0) {
    let vx = (p.x - ch.lastX) / dt;
    let vz = (p.z - ch.lastZ) / dt;
    if (Math.hypot(vx, vz) > 16) { vx = 0; vz = 0; } // teleporte (troca de posição)
    const k = Math.min(1, dt * 10);
    ch.vx += (vx - ch.vx) * k;
    ch.vz += (vz - ch.vz) * k;
  }
  ch.lastX = p.x; ch.lastZ = p.z;
  const vel = Math.hypot(ch.vx, ch.vz);

  // corpo olha para a rede; correndo rápido (sem bola para jogar) ele vira para onde vai
  const facing = sideOf(p.team) > 0 ? Math.PI : 0;
  const toward = Math.atan2(ball.x - p.x, ball.z - p.z);
  let delta = Math.atan2(Math.sin(toward - facing), Math.cos(toward - facing));
  const lockFront = name === 'toss' || name === 'serve' || name === 'hold';
  let yaw = p.faceYaw ?? facing + Math.max(-0.7, Math.min(0.7, lockFront ? delta * 0.15 : delta));
  if (p.faceYaw == null && !HIT_ANIMS.has(name) && p.speed > 4.2 && vel > 3.5) yaw = Math.atan2(ch.vx, ch.vz);
  const turn = Math.atan2(Math.sin(yaw - ch.yaw), Math.cos(yaw - ch.yaw));
  ch.yaw += turn * Math.min(1, dt * 8);
  ch.root.rotation.y = ch.yaw;

  const sy = Math.sin(ch.yaw);
  const cy = Math.cos(ch.yaw);
  const fwd = vel > 0.2 ? (ch.vx * sy + ch.vz * cy) / vel : 1;
  const lat = vel > 0.2 ? (ch.vx * cy - ch.vz * sy) / vel : 0;
  const speed = p.speed;
  // a passada acompanha a distância percorrida (o pé não escorrega)
  const stepLen = Math.min(1.45, 0.55 + speed * 0.13) * (Math.abs(lat) > Math.abs(fwd) ? 0.55 : 1);
  ch.phase += dt * (speed > 0.35 ? (speed / stepLen) * Math.PI : 0);
  ch.clapShz ??= solveClap(ch);
  const run = { speed, fwd, lat, cycle: ch.phase, seed: (p.idx || 0) * 1.7 + (p.team === 'blue' ? 0 : 3), clapShz: ch.clapShz };

  ch.pose ??= computeRest();
  const target = targetPose(p, time, run);
  const swinging = (name === 'spike' && p.swingAt != null && Math.abs(time - p.swingAt) < 0.35) || name === 'serve';
  lerpPose(ch.pose, target, 1 - Math.exp(-dt * (swinging ? 34 : 20)));
  const pose = ch.pose;
  ch.root.position.set(p.x, jumpHeight(p, time) + Math.max(0, pose.bob), p.z);
  ch.body.position.y = (ch.hipsY ?? Y.hips) - pose.crouch;
  ch.body.rotation.x = pose.lean;
  ch.spine.rotation.set(pose.spine, pose.twist, pose.bend);
  ch.neck.rotation.x = pose.neck;
  ch.arms.forEach((arm, i) => {
    arm.shoulder.rotation.x = pose.sh[i];
    arm.shoulder.rotation.z = pose.shz[i] * arm.side;
    arm.elbow.rotation.x = pose.el[i];
  });
  ch.legs.forEach((leg, i) => {
    leg.hip.rotation.x = pose.hip[i];
    leg.hip.rotation.z = pose.hipz[i] * leg.side;
    leg.knee.rotation.x = pose.knee[i];
  });

  // a cabeça acompanha a bola (para os lados e para cima), descontando a inclinação do tronco
  delta = Math.atan2(Math.sin(toward - ch.yaw), Math.cos(toward - ch.yaw));
  const lookY = Math.max(-0.6, Math.min(0.6, delta - pose.twist)) + pose.look;
  ch.head.rotation.y += (lookY - ch.head.rotation.y) * Math.min(1, dt * 10);
  let pitch = 0;
  if (ball.y != null && !['sad', 'celebrate', 'whiff', 'ready'].includes(name)) {
    const dist = Math.max(0.3, Math.hypot(ball.x - p.x, ball.z - p.z));
    const up = Math.atan2(ball.y - (1.7 + ch.root.position.y), dist);
    pitch = Math.max(-0.75, Math.min(0.45, -up * 0.8 - (pose.spine + pose.neck + pose.lean) * 0.5));
  }
  ch.head.rotation.x += (pitch - ch.head.rotation.x) * Math.min(1, dt * 8);

  setMood(ch, name === 'sad' || name === 'whiff' ? 'sad' : 'happy');

  ch.ring.visible = highlight;
  if (highlight) {
    ch.ring.position.set(p.x, 0.015, p.z);
    ch.ring.material.opacity = 0.75 + Math.sin(time * 6) * 0.2;
  }
}
