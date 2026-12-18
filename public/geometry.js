// Utilitários para juntar várias geometrias em uma só (menos chamadas de desenho).
import * as THREE from '/vendor/three.module.js';

const tmpV = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const normalMatrix = new THREE.Matrix3();

// Acumula vértices de várias peças. Cada peça pode definir cor, UV e pesos de
// esqueleto por vértice a partir da posição final (espaço da malha).
export class MeshBuilder {
  constructor({ color = false, skin = false } = {}) {
    this.position = [];
    this.normal = [];
    this.uv = [];
    this.color = color ? [] : null;
    this.skinIndex = skin ? [] : null;
    this.skinWeight = skin ? [] : null;
    this.index = [];
  }

  add(geometry, { matrix = null, uv = null, color = null, weights = null } = {}) {
    const g = geometry.index ? geometry : geometry.toNonIndexed();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uvs = g.attributes.uv;
    const base = this.position.length / 3;
    if (matrix) normalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < pos.count; i += 1) {
      tmpV.fromBufferAttribute(pos, i);
      tmpN.fromBufferAttribute(nor, i);
      if (matrix) { tmpV.applyMatrix4(matrix); tmpN.applyMatrix3(normalMatrix).normalize(); }
      this.position.push(tmpV.x, tmpV.y, tmpV.z);
      this.normal.push(tmpN.x, tmpN.y, tmpN.z);
      const u = uvs ? uvs.getX(i) : 0;
      const v = uvs ? uvs.getY(i) : 0;
      const mapped = typeof uv === 'function' ? uv(u, v, tmpV) : uv || [u, v];
      this.uv.push(mapped[0], mapped[1]);
      if (this.color) {
        const c = typeof color === 'function' ? color(tmpV) : color;
        this.color.push(c.r, c.g, c.b);
      }
      if (this.skinIndex) {
        const w = weights(tmpV);
        for (let k = 0; k < 4; k += 1) {
          this.skinIndex.push(w[k] ? w[k][0] : 0);
          this.skinWeight.push(w[k] ? w[k][1] : 0);
        }
      }
    }
    if (g.index) for (let i = 0; i < g.index.count; i += 1) this.index.push(base + g.index.getX(i));
    else for (let i = 0; i < pos.count; i += 1) this.index.push(base + i);
    if (g !== geometry) g.dispose();
    geometry.dispose();
    return this;
  }

  build() {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.color) geom.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    if (this.skinIndex) {
      geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIndex, 4));
      geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWeight, 4));
    }
    const count = this.position.length / 3;
    geom.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(this.index, 1) : new THREE.Uint16BufferAttribute(this.index, 1));
    geom.computeBoundingSphere();
    return geom;
  }
}

export function placed(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
}
