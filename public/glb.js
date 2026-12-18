// Leitor mínimo de .glb (glTF binário): uma malha com posição, normal, UV e
// as texturas do material (cor, ORM e normal). Basta para os modelos de atleta.
import * as THREE from '/vendor/three.module.js';

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

// maxSize reduz as texturas (as dos modelos vêm em 2048 px; 1024 sobra para a TV).
export async function loadGlb(url, { maxSize = 1024 } = {}) {
  const buf = await (await fetch(url)).arrayBuffer();
  const view = new DataView(buf);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error(`${url}: não é um .glb`);
  const jsonLen = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binStart = 20 + jsonLen + 8;

  const bufferView = (i) => {
    const bv = json.bufferViews[i];
    return { offset: binStart + (bv.byteOffset || 0), length: bv.byteLength, stride: bv.byteStride };
  };
  const accessor = (i) => {
    const a = json.accessors[i];
    const bv = bufferView(a.bufferView);
    const n = COMPONENTS[a.type];
    const Arr = ARRAYS[a.componentType];
    if (bv.stride && bv.stride !== n * Arr.BYTES_PER_ELEMENT) throw new Error('buffer intercalado não suportado');
    return new Arr(buf.slice(bv.offset + (a.byteOffset || 0), bv.offset + (a.byteOffset || 0) + a.count * n * Arr.BYTES_PER_ELEMENT));
  };
  const texture = async (info, srgb) => {
    if (!info) return null;
    const img = json.images[json.textures[info.index].source];
    const bv = bufferView(img.bufferView);
    const blob = new Blob([new Uint8Array(buf, bv.offset, bv.length)], { type: img.mimeType });
    let bitmap = await createImageBitmap(blob, { imageOrientation: 'none' });
    if (bitmap.width > maxSize) {
      const h = Math.round((bitmap.height * maxSize) / bitmap.width);
      bitmap.close();
      bitmap = await createImageBitmap(blob, { imageOrientation: 'none', resizeWidth: maxSize, resizeHeight: h, resizeQuality: 'high' });
    }
    const tex = new THREE.Texture(bitmap);
    tex.flipY = false;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  const prim = json.meshes[0].primitives[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(accessor(prim.attributes.POSITION), 3));
  if (prim.attributes.NORMAL != null) geometry.setAttribute('normal', new THREE.BufferAttribute(accessor(prim.attributes.NORMAL), 3));
  else geometry.computeVertexNormals();
  if (prim.attributes.TEXCOORD_0 != null) geometry.setAttribute('uv', new THREE.BufferAttribute(accessor(prim.attributes.TEXCOORD_0), 2));
  if (prim.indices != null) geometry.setIndex(new THREE.BufferAttribute(accessor(prim.indices), 1));

  const m = json.materials?.[prim.material] || {};
  const pbr = m.pbrMetallicRoughness || {};
  const [map, orm, normalMap] = await Promise.all([
    texture(pbr.baseColorTexture, true), texture(pbr.metallicRoughnessTexture, false), texture(m.normalTexture, false),
  ]);
  return { geometry, map, orm, normalMap, metalness: pbr.metallicFactor ?? 1, roughness: pbr.roughnessFactor ?? 1 };
}
