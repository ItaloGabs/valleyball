// Atletas a partir de modelos .glb prontos (malha única, sem esqueleto). Aqui eles
// ganham o mesmo esqueleto dos bonecos procedurais: os ossos são posicionados nas
// articulações medidas de cada modelo, os pesos saem da distância de cada vértice
// aos ossos, e a animação de characters.js passa a valer para eles também.
import * as THREE from '/vendor/three.module.js';
import { loadGlb } from './glb.js';
import { BONES, B } from './characters.js';

// Articulações em coordenadas do arquivo (y de -0,95 a 0,95; olhando para +z;
// esquerda do atleta = +x), medidas nas vistas de frente e de lado. Os braços são
// espelhados para a direita. `ball` é a bola que veio fundida nas mãos (sai da malha;
// `margin` dá folga ao recorte, `null` = modelo sem bola). Hoje os quatro atletas usam
// o modelo anime; só a blusa muda de cor por time.
export const ATHLETE_MODELS = {
  anime: {
    label: 'Anime', url: '/models/anime.glb',
    ball: { c: [0.001, 0.232, 0.192], r: 0.115 },
    torso: 0.15,
    pelvis: [0, 0.02, -0.1], neck: [0, 0.56, -0.1], head: [0, 0.71, -0.09], top: 0.95,
    shoulder: [0.185, 0.46, -0.11], elbow: [0.255, 0.28, -0.1], wrist: [0.1, 0.23, 0.18],
    hip: [0.11, -0.03, -0.1], knee: [0.16, -0.41, -0.12], ankle: [0.21, -0.79, -0.14],
  },
};
export const MODEL_ORDER = Object.keys(ATHLETE_MODELS);

const assets = new Map();

// Carrega e prepara (uma vez) a malha, o esqueleto de ligação e as texturas de um modelo.
export function loadAthlete(name) {
  if (!assets.has(name)) assets.set(name, loadGlb(ATHLETE_MODELS[name].url).then((glb) => rig(ATHLETE_MODELS[name], glb)));
  return assets.get(name);
}

const V = (a, lift) => new THREE.Vector3(a[0], a[1] + lift, a[2]);
const mirror = (v) => new THREE.Vector3(-v.x, v.y, v.z);

// Ângulos (x, z) que levam o "para baixo" do osso até a direção d (ordem XYZ, como na animação).
function aim(d) {
  const n = d.clone().normalize();
  return { x: Math.atan2(-n.z, -n.y), z: Math.asin(THREE.MathUtils.clamp(n.x, -1, 1)) };
}

function segDistance(p, a, b) {
  const ab = b.clone().sub(a);
  const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}

// Espessura de um membro medida na própria malha: distância ao eixo dos vértices do
// lado de fora (longe do tronco), no meio do osso.
function limbRadius(pos, a, b, bodyZ, fallback) {
  const ab = b.clone().sub(a);
  const p = new THREE.Vector3();
  const d = [];
  for (let i = 0; i < pos.count; i += 1) {
    p.fromBufferAttribute(pos, i);
    const t = p.clone().sub(a).dot(ab) / ab.lengthSq();
    if (t < 0.3 || t > 0.7) continue;
    const onAxis = a.clone().addScaledVector(ab, t);
    const off = p.clone().sub(onAxis);
    const dist = off.length();
    if (dist > 0.16) continue;
    const out = new THREE.Vector3(onAxis.x, 0, onAxis.z - bodyZ).normalize();
    if (off.dot(out) > dist * 0.5) d.push(dist);
  }
  if (d.length < 20) return fallback;
  d.sort((x, y) => x - y);
  return d[Math.floor(d.length * 0.85)] * 1.08;
}

function removeBall(geometry, ball) {
  const pos = geometry.attributes.position;
  const ballC = new THREE.Vector3(...ball.c);
  const p = new THREE.Vector3();
  const inBall = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) inBall[i] = p.fromBufferAttribute(pos, i).distanceTo(ballC) < ball.r + (ball.margin ?? 0.012) ? 1 : 0;
  const src = geometry.index.array;
  const kept = [];
  const [va, vb, vc] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t < src.length; t += 3) {
    if (inBall[src[t]] || inBall[src[t + 1]] || inBall[src[t + 2]]) continue;
    // perto da bola sobram lascas (triângulos finos e compridos) do recorte: saem também
    va.fromBufferAttribute(pos, src[t]); vb.fromBufferAttribute(pos, src[t + 1]); vc.fromBufferAttribute(pos, src[t + 2]);
    if (va.distanceTo(ballC) < ball.r + 0.1) {
      const longest = Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va));
      const area = vb.clone().sub(va).cross(vc.clone().sub(va)).length() / 2;
      if (longest > 0.02 && (2 * area) / longest < longest / 8) continue;
    }
    kept.push(src[t], src[t + 1], src[t + 2]);
  }
  geometry.setIndex(kept);
}

function rig(def, glb) {
  const geometry = glb.geometry;
  const pos = geometry.attributes.position;

  // 1. tira a bola que veio grudada nas mãos (qualquer triângulo que encoste na esfera);
  // modelos sem bola (`ball: null`) passam direto
  const p = new THREE.Vector3();
  if (def.ball) removeBall(geometry, def.ball);

  // 2. pés no chão
  geometry.computeBoundingBox();
  const lift = -geometry.boundingBox.min.y;
  geometry.translate(0, lift, 0);

  // 3. articulações (mundo, pose de ligação)
  const J = {
    hips: V(def.pelvis, lift), spine: V(def.pelvis, lift).add(new THREE.Vector3(0, 0.08, 0)),
    neck: V(def.neck, lift), head: V(def.head, lift), top: new THREE.Vector3(def.head[0], def.top + lift - 0.08, def.head[2]),
    shoulderL: V(def.shoulder, lift), elbowL: V(def.elbow, lift), wristL: V(def.wrist, lift),
    hipL: V(def.hip, lift), kneeL: V(def.knee, lift), ankleL: V(def.ankle, lift),
  };
  for (const k of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']) J[`${k}R`] = mirror(J[`${k}L`]);

  // 4. cada vértice pertence a UMA parte (a mais próxima, medindo a distância em
  // "espessuras" daquela parte); a mistura entre ossos só acontece ao longo da
  // articulação, numa faixa curta. Misturar de lado (axila, manga) estica a textura.
  const up = new THREE.Vector3(0, 1, 0);
  const segs = [
    [B.hips, new THREE.Vector3(0, J.hipL.y, J.hips.z), J.spine, def.torso],
    [B.spine, J.spine, J.neck.clone().add(new THREE.Vector3(0, -0.05, 0)), def.torso],
    [B.neck, J.neck, J.neck.clone().lerp(J.head, 0.5), 0.07],
    [B.head, J.head, J.top, 0.12],
  ];
  const chains = [
    [B.hips, B.spine, J.spine, up, def.torso, 0.08],
    [B.spine, B.neck, J.neck, up, 0.08, 0.05],
    [B.neck, B.head, J.neck.clone().lerp(J.head, 0.5), up, 0.12, 0.04],
  ];
  for (const s of ['L', 'R']) {
    const hand = J[`wrist${s}`].clone().lerp(J[`elbow${s}`], -0.45);
    const toe = J[`ankle${s}`].clone().add(new THREE.Vector3(0, -0.1, 0.16));
    // (com teto: manga larga e short largo não podem engordar o membro)
    const rUpper = Math.min(0.085, limbRadius(pos, J[`shoulder${s}`], J[`elbow${s}`], J.hips.z, 0.065));
    const rFore = Math.min(0.065, limbRadius(pos, J[`elbow${s}`], J[`wrist${s}`], J.hips.z, 0.055));
    const rThigh = Math.min(0.1, limbRadius(pos, J[`hip${s}`], J[`knee${s}`], J.hips.z, 0.09));
    const rShin = Math.min(0.075, limbRadius(pos, J[`knee${s}`], J[`ankle${s}`], J.hips.z, 0.065));
    segs.push(
      [B[`shoulder${s}`], J[`shoulder${s}`], J[`elbow${s}`], rUpper],
      [B[`elbow${s}`], J[`elbow${s}`], hand, rFore],
      [B[`hip${s}`], J[`hip${s}`], J[`knee${s}`], rThigh],
      [B[`knee${s}`], J[`knee${s}`], J[`ankle${s}`], rShin],
      [B[`knee${s}`], J[`ankle${s}`], toe, rShin],
    );
    const dir = (a, b) => J[b].clone().sub(J[a]).normalize();
    chains.push(
      [B.spine, B[`shoulder${s}`], J[`shoulder${s}`], dir(`shoulder${s}`, `elbow${s}`), rUpper, 0.07],
      [B[`shoulder${s}`], B[`elbow${s}`], J[`elbow${s}`], dir(`elbow${s}`, `wrist${s}`), rFore, 0.08],
      [B.hips, B[`hip${s}`], J[`hip${s}`], dir(`hip${s}`, `knee${s}`), rThigh, 0.08],
      [B[`hip${s}`], B[`knee${s}`], J[`knee${s}`], dir(`knee${s}`, `ankle${s}`), rShin, 0.1],
    );
  }

  const skinIndex = new Uint16Array(pos.count * 4);
  const skinWeight = new Float32Array(pos.count * 4);
  const score = new Float32Array(BONES.length);
  const w = new Float32Array(BONES.length);
  const rel = new THREE.Vector3();

  // 4a. rótulo pela distância "andando na pele": sementes são os vértices sem dúvida
  // (bem no meio de uma parte); o resto fica com a parte cuja semente está mais
  // perto pela superfície. Assim o lado de dentro do braço colado no corpo continua
  // sendo braço (em linha reta ele está tão perto do tronco quanto do braço).
  const labels = new Int8Array(pos.count).fill(-1);
  const spatial = new Int8Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    p.fromBufferAttribute(pos, i);
    score.fill(Infinity);
    const headOnly = p.y > J.neck.y + 0.03;
    for (const [bone, a, b, r] of segs) {
      if (headOnly && bone !== B.head && bone !== B.neck) continue;
      score[bone] = Math.min(score[bone], segDistance(p, a, b) / r);
    }
    let best = 0;
    let second = 1;
    if (score[second] < score[best]) [best, second] = [second, best];
    for (let k = 2; k < BONES.length; k += 1) {
      if (score[k] < score[best]) { second = best; best = k; } else if (score[k] < score[second]) second = k;
    }
    spatial[i] = best;
    // o tronco é largo e achatado: a superfície dele fica a ~1 "espessura" do eixo
    const torso = best === B.spine || best === B.hips;
    if (score[best] < (torso ? 1.15 : 0.85) && score[second] > score[best] * (torso ? 1.3 : 1.6)) labels[i] = best;
  }
  // vértices na mesma posição (costuras de UV) são vizinhos de distância zero
  const weld = new Map();
  const canon = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    const k = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
    if (!weld.has(k)) weld.set(k, i);
    canon[i] = weld.get(k);
  }
  const adj = new Map();
  const link = (a, b) => { if (a === b) return; (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); };
  const idx = geometry.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    for (let e = 0; e < 3; e += 1) { const a = canon[idx[t + e]]; const b = canon[idx[t + ((e + 1) % 3)]]; link(a, b); link(b, a); }
  }
  const dist = new Float32Array(pos.count).fill(Infinity);
  const glabel = new Int8Array(pos.count).fill(-1);
  const heap = [];
  const push = (d, v) => {
    heap.push([d, v]);
    for (let c = heap.length - 1; c > 0;) { const par = (c - 1) >> 1; if (heap[par][0] <= heap[c][0]) break; [heap[par], heap[c]] = [heap[c], heap[par]]; c = par; }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let c = 0; ;) {
        const l = 2 * c + 1; const r = l + 1; let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]]; c = m;
      }
    }
    return top;
  };
  for (let i = 0; i < pos.count; i += 1) {
    const c = canon[i];
    if (labels[i] >= 0 && dist[c] > 0) { dist[c] = 0; glabel[c] = labels[i]; push(0, c); }
  }
  const q = new THREE.Vector3();
  while (heap.length) {
    const [d, v] = pop();
    if (d > dist[v]) continue;
    p.fromBufferAttribute(pos, v);
    for (const n of adj.get(v) || []) {
      const nd = d + p.distanceTo(q.fromBufferAttribute(pos, n));
      if (nd < dist[n]) { dist[n] = nd; glabel[n] = glabel[v]; push(nd, n); }
    }
  }

  for (let i = 0; i < pos.count; i += 1) {
    p.fromBufferAttribute(pos, i);
    const g = glabel[canon[i]];
    const label = g >= 0 ? g : spatial[i];
    w.fill(0);
    w[label] = 1;
    for (const [parent, child, joint, axis, childR, band] of chains) {
      rel.copy(p).sub(joint);
      const along = rel.dot(axis);
      const side = rel.clone().addScaledVector(axis, -along).length();
      if (label === child && along < band) {
        // começo do osso filho: parte do peso volta para o pai
        const k = 0.5 * (1 - THREE.MathUtils.clamp(along / band, -1, 1));
        w[parent] += k; w[child] -= k;
      } else if (label === parent && along > -band && side < childR * 1.8) {
        // fim do osso pai, já no "cano" do filho: parte do peso vai para o filho
        const k = 0.5 * (1 + THREE.MathUtils.clamp(along / band, -1, 1));
        w[child] += k; w[parent] -= k;
      }
    }
    const order = [...w.keys()].filter((bone) => w[bone] > 1e-3).sort((x, y) => w[y] - w[x]).slice(0, 4);
    const sum = order.reduce((x, bone) => x + w[bone], 0);
    order.forEach((bone, k) => { skinIndex[i * 4 + k] = bone; skinWeight[i * 4 + k] = w[bone] / sum; });
  }
  // Peças fundidas na geração do modelo (mão colada na coxa, braço colado no tronco)
  // viram tiras esticadas quando o atleta se mexe: tira os triângulos que ligam
  // partes do corpo que não são vizinhas no esqueleto.
  const near = new Set(['hips-spine', 'spine-neck', 'neck-head', 'hips-hipL', 'hips-hipR', 'hipL-hipR', 'hipL-kneeL', 'hipR-kneeR',
    'spine-shoulderL', 'spine-shoulderR', 'shoulderL-elbowL', 'shoulderR-elbowR', 'neck-shoulderL', 'neck-shoulderR',
    'spine-head', 'head-shoulderL', 'head-shoulderR'].flatMap((k) => [k, k.split('-').reverse().join('-')]));
  const main = (i) => BONES[skinIndex[i * 4]];
  const tris = geometry.index.array;
  const joined = [];
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [main(tris[t]), main(tris[t + 1]), main(tris[t + 2])];
    const ok = (x, y) => x === y || near.has(`${x}-${y}`);
    if (ok(a, b) && ok(b, c) && ok(a, c)) joined.push(tris[t], tris[t + 1], tris[t + 2]);
  }
  geometry.setIndex(joined);
  // palmas: média dos vértices do antebraço mais longe do cotovelo
  const palms = ['L', 'R'].map((side) => {
    const bone = B[`elbow${side}`];
    const el = J[`elbow${side}`];
    const pts = [];
    for (let i = 0; i < pos.count; i += 1) {
      if (skinIndex[i * 4] === bone && skinWeight[i * 4] > 0.9) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i));
    }
    const far = Math.max(...pts.map((v) => v.distanceTo(el)));
    const tip = pts.filter((v) => v.distanceTo(el) > far * 0.75);
    return tip.reduce((acc, v) => acc.add(v), new THREE.Vector3()).divideScalar(tip.length || 1);
  });
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geometry.computeBoundingSphere();

  // 5. ângulos da pose de ligação (braços e pernas do modelo não estão retos para baixo)
  const bind = {};
  for (const s of ['L', 'R']) {
    const sh = aim(J[`elbow${s}`].clone().sub(J[`shoulder${s}`]));
    const shQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(sh.x, 0, sh.z));
    const fore = J[`wrist${s}`].clone().sub(J[`elbow${s}`]).applyQuaternion(shQ.clone().invert());
    bind[`shoulder${s}`] = sh;
    bind[`elbow${s}`] = { x: Math.atan2(-fore.z, -fore.y), z: 0 };
    const hp = aim(J[`knee${s}`].clone().sub(J[`hip${s}`]));
    const hpQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(hp.x, 0, hp.z));
    const shin = J[`ankle${s}`].clone().sub(J[`knee${s}`]).applyQuaternion(hpQ.clone().invert());
    bind[`hip${s}`] = hp;
    bind[`knee${s}`] = { x: Math.atan2(-shin.z, -shin.y), z: 0 };
  }
  return { def, geometry, J, bind, palms, glb, materials: new Map() };
}

function buildSkeleton(asset) {
  const { J, bind } = asset;
  const bones = BONES.map((name) => { const b = new THREE.Bone(); b.name = name; return b; });
  const bone = (name) => bones[B[name]];
  const attach = (name, parent, world) => {
    const b = bone(name);
    const r = bind[name];
    if (r) b.rotation.set(r.x, 0, r.z);
    if (parent) {
      bone(parent).add(b);
      bone(parent).updateMatrixWorld(true);
      b.position.copy(bone(parent).worldToLocal(world.clone()));
    } else b.position.copy(world);
    b.updateMatrixWorld(true);
  };
  attach('hips', null, J.hips);
  attach('spine', 'hips', J.spine);
  attach('neck', 'spine', J.neck);
  attach('head', 'neck', J.head);
  for (const s of ['L', 'R']) {
    attach(`shoulder${s}`, 'spine', J[`shoulder${s}`]);
    attach(`elbow${s}`, `shoulder${s}`, J[`elbow${s}`]);
    attach(`hip${s}`, 'hips', J[`hip${s}`]);
    attach(`knee${s}`, `hip${s}`, J[`knee${s}`]);
  }
  return bones;
}

// Pinta a blusa com a cor do time. A blusa do modelo é branca, como o tênis e as
// joelheiras, então a cor sozinha não basta: primeiro marca na textura a região do
// tronco e das mangas (pelos ossos de cada triângulo) e só dentro dela troca o tecido
// claro pela cor do time, mantendo as sombras das dobras.
function shirtMask(asset, w, h) {
  if (asset.shirtMask) return asset.shirtMask;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  const { geometry } = asset;
  const uv = geometry.attributes.uv;
  const main = geometry.attributes.skinIndex;
  // pescoço e quadril entram pela gola de trás e pela barra (pele, cabelo e short não são brancos)
  const shirt = new Set([B.hips, B.spine, B.neck, B.shoulderL, B.shoulderR]);
  const idx = geometry.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    if (![0, 1, 2].every((e) => shirt.has(main.getX(idx[t + e])))) continue;
    g.beginPath();
    for (let e = 0; e < 3; e += 1) {
      const x = uv.getX(idx[t + e]) * w;
      const y = uv.getY(idx[t + e]) * h;
      if (e) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }
  asset.shirtMask = g.getImageData(0, 0, w, h).data;
  return asset.shirtMask;
}

function recolor(asset, jersey) {
  const img = asset.glb.map.image;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const mask = shirtMask(asset, canvas.width, canvas.height);
  const team = new THREE.Color(jersey);
  for (let i = 0; i < px.length; i += 4) {
    if (!mask[i]) continue;
    const r = px[i] / 255;
    const gr = px[i + 1] / 255;
    const b = px[i + 2] / 255;
    const max = Math.max(r, gr, b);
    const sat = max ? (max - Math.min(r, gr, b)) / max : 0;
    // tecido claro e sem cor (o branco da blusa e suas sombras) ou o degradê azul-claro
    // das costas; a pele (tom quente) e o friso azul-escuro ficam
    const clamp01 = (x) => Math.min(1, Math.max(0, x));
    const white = clamp01((0.2 - sat) / 0.08) * clamp01((max - 0.35) / 0.15);
    const pale = b >= r && b >= gr ? clamp01((max - 0.62) / 0.1) * clamp01((0.6 - sat) / 0.1) : 0;
    const m = Math.max(white, pale);
    if (m <= 0) continue;
    const k = Math.min(1.15, max / 0.9);
    px[i] = 255 * (r + (team.r * k - r) * m);
    px[i + 1] = 255 * (gr + (team.g * k - gr) * m);
    px[i + 2] = 255 * (b + (team.b * k - b) * m);
  }
  g.putImageData(data, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function materialFor(asset, jersey) {
  if (!asset.materials.has(jersey)) {
    const { glb } = asset;
    asset.materials.set(jersey, new THREE.MeshStandardMaterial({
      map: recolor(asset, jersey), normalMap: glb.normalMap, normalScale: new THREE.Vector2(1, -1),
      roughnessMap: glb.orm, roughness: 1, metalness: 0,
      // onde a bola encostava no corpo ficou um buraco: mostra o avesso em vez de vazar
      side: THREE.DoubleSide,
    }));
  }
  return asset.materials.get(jersey);
}

// Mesmo formato de objeto que createCharacter (characters.js), para animateCharacter.
export function createModelCharacter(asset, { team, jersey }) {
  const bones = buildSkeleton(asset);
  const mesh = new THREE.SkinnedMesh(asset.geometry, materialFor(asset, jersey));
  mesh.add(bones[B.hips]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  // centro de cada palma no espaço do osso do cotovelo (o modelo não é simétrico e o
  // antebraço não fica no eixo do osso)
  const handLocal = [B.elbowL, B.elbowR].map((b, i) => bones[b].worldToLocal(asset.palms[i].clone()));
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
    root, ring, mesh, atlas: null, mood: 'happy',
    hipsY: asset.J.hips.y, model: asset.def.label, handLocal,
    body: bone('hips'), spine: bone('spine'), neck: bone('neck'), head: bone('head'),
    arms: [{ shoulder: bone('shoulderL'), elbow: bone('elbowL'), side: 1 }, { shoulder: bone('shoulderR'), elbow: bone('elbowR'), side: -1 }],
    legs: [{ hip: bone('hipL'), knee: bone('kneeL'), side: 1 }, { hip: bone('hipR'), knee: bone('kneeR'), side: -1 }],
    pose: null, phase: Math.random() * 10, yaw: 0, vx: 0, vz: 0, lastX: null, lastZ: null, team,
    dispose() {
      mesh.skeleton.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
    },
  };
}

// Bola de vôlei do pacote de modelos (substitui a esfera com textura desenhada).
export async function loadBallModel(radius) {
  const glb = await loadGlb('/models/cartoon.glb');
  glb.geometry.computeBoundingSphere();
  const s = radius / glb.geometry.boundingSphere.radius;
  glb.geometry.translate(...glb.geometry.boundingSphere.center.clone().negate().toArray());
  glb.geometry.scale(s, s, s);
  return {
    geometry: glb.geometry,
    material: new THREE.MeshStandardMaterial({ map: glb.map, normalMap: glb.normalMap, normalScale: new THREE.Vector2(1, -1), roughness: 0.5, metalness: 0 }),
  };
}
