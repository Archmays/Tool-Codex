import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Point = readonly [number, number, number];

// Merge parts that share a material into a single draw call.
export function geometryBatch() {
  const pieces: THREE.BufferGeometry[] = [];
  function shape(geometry: THREE.BufferGeometry, color: string, at: Point = [0,0,0], angles: Point = [0,0,0]) {
    const rgb = new THREE.Color(color);
    const count = geometry.getAttribute('position').count;
    const tint = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.toArray(tint, i * 3);
    if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, index) => index));
    geometry.rotateX(angles[0]).rotateY(angles[1]).rotateZ(angles[2]).translate(...at);
    geometry.deleteAttribute('uv');
    geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    pieces.push(geometry);
  }
  function box(color: string, at: Point, size: Point, angles?: Point) {
    shape(new THREE.BoxGeometry(...size), color, at, angles);
  }
  function finish() {
    const geometry = mergeGeometries(pieces);
    pieces.forEach(part => part.dispose());
    return geometry;
  }
  return { shape, box, finish };
}

export function meshBatch<M extends THREE.Material>(parent: THREE.Group, material: M) {
  const batch = geometryBatch();
  return {
    ...batch,
    finish() {
      const mesh = new THREE.Mesh(batch.finish(), material);
      parent.add(mesh);
      return mesh;
    },
  };
}
