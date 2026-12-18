// Detecção de golpes pelo celular (como um Joy-Con), com acelerômetro e giroscópio.
// Separa a gravidade da aceleração do movimento; um golpe é um pico de aceleração
// OU de rotação (levantar o braço gira o celular, mesmo num movimento curto).
// O golpe é devolvido no pico — o instante em que a "mão" encontra a bola.
export const SENSITIVITY = Object.freeze({ low: 14, medium: 10, high: 7 });
// rotação (graus/s) equivalente ao limiar de aceleração da sensibilidade média
const ROTATION_PER_ACCEL = 22;

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.hypot(a.x, a.y, a.z);

// Depois de um golpe vem a freada do braço, colada nele: essa não conta.
// Um golpe novo (ex.: levantar para pular e dar a batida curta no ar) vale quando
// o celular deu uma "paradinha" (quiet ms mais calmo) ou, de qualquer jeito,
// depois de rearm ms. Nunca antes de dead ms.
export class SwingDetector {
  constructor({ threshold = SENSITIVITY.medium, dead = 200, quiet = 80, rearm = 260, window = 140 } = {}) {
    this.threshold = threshold;
    this.dead = dead;
    this.quiet = quiet;
    this.rearm = rearm;
    this.window = window;
    this.gravity = null;
    this.armed = null;
    this.lastSwing = -Infinity;
    this.calmSince = null;
    this.rested = true;
  }

  // aig = acelerômetro com gravidade; lin = sem gravidade (pode faltar);
  // rot = giroscópio em graus/s {alpha, beta, gamma} (pode faltar); t em ms.
  sample(aig, lin, t, rot = null) {
    if (!aig || aig.x == null) return null;
    const hasLin = lin && lin.x != null;
    const g = hasLin ? { x: aig.x - lin.x, y: aig.y - lin.y, z: aig.z - lin.z } : aig;
    // filtro passa-baixa: a gravidade muda devagar, o golpe é rápido
    const k = hasLin ? 0.8 : 0.92;
    this.gravity = this.gravity
      ? { x: this.gravity.x * k + g.x * (1 - k), y: this.gravity.y * k + g.y * (1 - k), z: this.gravity.z * k + g.z * (1 - k) }
      : { ...g };
    const motion = hasLin ? lin : { x: aig.x - this.gravity.x, y: aig.y - this.gravity.y, z: aig.z - this.gravity.z };
    const gl = len(this.gravity);
    if (gl < 3) return null;
    // o vetor de gravidade lido em repouso aponta para cima
    const up = { x: this.gravity.x / gl, y: this.gravity.y / gl, z: this.gravity.z / gl };
    const mag = len(motion);
    const spin = rot && rot.alpha != null ? Math.hypot(rot.alpha || 0, rot.beta || 0, rot.gamma || 0) : 0;
    // intensidade do golpe: 1 = no limiar, pela aceleração ou pela rotação
    const score = Math.max(mag / this.threshold, spin / (this.threshold * ROTATION_PER_ACCEL));
    const vertical = dot(motion, up);

    if (!this.armed) {
      // "paradinha": movimento baixo por um instante desde o último golpe
      if (score < 0.5) {
        this.calmSince ??= t;
        if (t - this.calmSince >= this.quiet) this.rested = true;
      } else this.calmSince = null;
      const since = t - this.lastSwing;
      const ready = since > this.dead && (this.rested || since > this.rearm);
      if (score > 1 && ready) this.armed = { t0: t, peak: score, tPeak: t, vertical, strength: mag };
      return null;
    }
    if (score > this.armed.peak) Object.assign(this.armed, { peak: score, tPeak: t, vertical, strength: mag });
    if (score < this.armed.peak * 0.7 || t - this.armed.t0 > this.window) {
      const a = this.armed;
      this.armed = null;
      this.lastSwing = t;
      this.rested = false;
      this.calmSince = null;
      return { t: a.tPeak, strength: a.strength, direction: a.vertical >= 0 ? 'up' : 'down' };
    }
    return null;
  }
}
