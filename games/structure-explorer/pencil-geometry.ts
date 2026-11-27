import * as THREE from 'three';

/** World units are explanatory, not a manufacturer's dimensional drawing. */
export const PENCIL_DIMENSIONS = Object.freeze({
  tip: -5, woodTip: -4.62, barrelStart: -3.85, tail: 5,
  coreRadius: 0.11, woodRadius: 0.34, paintRadius: 0.349,
});

export type PencilPartId = 'wood-upper' | 'wood-lower' | 'core' | 'paint-upper' | 'paint-lower';
export interface PencilGeometry { root: THREE.Group; parts: Map<string, THREE.Group> }

const STEPS = 72;
const SECTOR = Math.PI / 3;
const HALF_SECTOR = SECTOR / 2;
const BEVEL_ANGLE = Math.PI / 90;
const { tip, woodTip, barrelStart, tail, coreRadius, woodRadius, paintRadius } = PENCIL_DIMENSIONS;
const flatRadius = woodRadius * Math.cos(HALF_SECTOR);
const sharpeningSlope = (flatRadius - coreRadius) / (barrelStart - woodTip);

function hexRadius(angle: number): number {
  const fromCorner = Math.abs(angle - Math.round(angle / SECTOR) * SECTOR);
  // Round the radial slope only by the ridge. Beyond the bevel the six flats are exact.
  const distance = fromCorner < BEVEL_ANGLE
    ? (BEVEL_ANGLE ** 2 + fromCorner ** 2) / (2 * BEVEL_ANGLE)
    : fromCorner;
  return flatRadius / Math.cos(HALF_SECTOR - distance);
}

type Vertex = { x: number; y: number; z: number; u: number; v: number };
type Surface = { positions: number[]; uvs: number[]; indices: number[] };
type MeshData = { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[] };

function ring(upper: boolean, at: (angle: number, inner: boolean) => { x: number; r: number }): Vertex[] {
  const vertices: Vertex[] = [];
  for (const inner of [false, true]) {
    for (let i = 0; i <= STEPS; i++) {
      const angle = (inner ? STEPS - i : i) * Math.PI / STEPS;
      const { x, r } = at(angle, inner);
      vertices.push({ x, y: (upper ? 1 : -1) * r * Math.sin(angle), z: r * Math.cos(angle), u: (x - tip) / (tail - tip), v: angle / Math.PI });
    }
  }
  return upper ? vertices : vertices.reverse();
}

function surfaces() {
  const sides: Surface = { positions: [], uvs: [], indices: [] };
  const ends: Surface = { positions: [], uvs: [], indices: [] };
  function append(target: Surface, vertices: readonly Vertex[], indices: number[]) {
    const start = target.positions.length / 3;
    for (const vertex of vertices) {
      target.positions.push(vertex.x, vertex.y, vertex.z);
      target.uvs.push(vertex.u, vertex.v);
    }
    target.indices.push(...indices.map(index => index + start));
  }
  function strip(front: readonly Vertex[], back: readonly Vertex[], count: number, closed = false) {
    const indices: number[] = [];
    for (let i = 0; i < count - (closed ? 0 : 1); i++) {
      const next = (i + 1) % count;
      indices.push(i, count + i, count + next, i, count + next, next);
    }
    append(sides, [...front, ...back], indices);
  }
  function cap(vertices: readonly Vertex[], back: boolean, endGrain = false, lower = false) {
    const contour = vertices.map(point => new THREE.Vector2(point.z, point.y));
    const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
    const indices = triangles.flatMap(([a, b, c]) => back ? [c, b, a] : [a, b, c]);
    const points = vertices.map(vertex => ({
      ...vertex,
      u: .5 + vertex.z / .7 + (lower && endGrain ? .05 : 0),
      v: .5 + vertex.y / .7,
    }));
    append(endGrain ? ends : sides, points, indices);
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    const endOffset = sides.positions.length / 3;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...sides.positions, ...ends.positions], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([...sides.uvs, ...ends.uvs], 2));
    geometry.setIndex([...sides.indices, ...ends.indices.map(index => index + endOffset)]);
    if (ends.indices.length) {
      geometry.addGroup(0, sides.indices.length, 0);
      geometry.addGroup(sides.indices.length, ends.indices.length, 1);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
  return { strip, cap, finish };
}

/** Separate the outside, groove and both gluing planes at their normal
 * discontinuities. Every ring uses the same angles at the cone/hex boundary. */
function shellStrips(builder: ReturnType<typeof surfaces>, front: Vertex[], back: Vertex[], outerOnly = false) {
  const start = STEPS + 1;
  builder.strip(front.slice(0, start), back.slice(0, start), start);
  if (outerOnly) return;
  builder.strip(front.slice(start), back.slice(start), start);
  builder.strip(front.slice(start - 1, start + 1), back.slice(start - 1, start + 1), 2);
  builder.strip([front.at(-1)!, front[0]], [back.at(-1)!, back[0]], 2);
}

function collar(angle: number): number {
  return woodTip + (hexRadius(angle) - coreRadius) / sharpeningSlope;
}

function woodGeometry(upper: boolean, from: number = woodTip, to: number = tail): THREE.BufferGeometry {
  const builder = surfaces();
  const section = (x: number) => ring(upper, (angle, inner) => ({
    x,
    r: inner ? coreRadius : Math.min(hexRadius(angle), coreRadius + .00005 + sharpeningSlope * (x - woodTip)),
  }));
  const front = section(from);
  const back = section(to);
  if (from === woodTip) {
    const middle = ring(upper, (angle, inner) => ({ x: collar(angle), r: inner ? coreRadius : hexRadius(angle) }));
    shellStrips(builder, front, middle);
    shellStrips(builder, middle, back);
  } else {
    shellStrips(builder, front, back);
  }
  builder.cap(front, false, from !== woodTip, !upper);
  builder.cap(back, true, true, !upper);
  return builder.finish();
}

function paintGeometry(upper: boolean, from?: number, to: number = tail): THREE.BufferGeometry {
  const builder = surfaces();
  const paintThicknessRatio = paintRadius / woodRadius;
  const edge = (x?: number) => ring(upper, (angle, inner) => {
    const r = hexRadius(angle) * (inner ? 1 : paintThicknessRatio);
    return { x: x ?? woodTip + (r - coreRadius) / sharpeningSlope, r };
  });
  const front = edge(from);
  const back = edge(to);
  shellStrips(builder, front, back);
  if (from === undefined) {
    // This rim lies on the sharpening cone. Triangulating its non-planar
    // contour as a cap would flatten the visible scallops.
    const half = STEPS + 1;
    builder.strip(front.slice(half).reverse(), front.slice(0, half), half);
  } else {
    builder.cap(front, false);
  }
  builder.cap(back, true);
  return builder.finish();
}

function coreGeometry(from: number = tip, to: number = tail, half = false): THREE.BufferGeometry {
  const builder = surfaces();
  const noseEnd = tip + .019;
  const radiusAt = (x: number) => {
    if (x < noseEnd) return THREE.MathUtils.lerp(.008, .016, Math.sqrt(Math.max(0, (x - tip) / (noseEnd - tip))));
    return THREE.MathUtils.lerp(.016, coreRadius, THREE.MathUtils.clamp((x - noseEnd) / (woodTip - noseEnd), 0, 1));
  };
  const count = half ? STEPS + 1 : STEPS * 2;
  const xs = [from, ...[noseEnd, woodTip].filter(x => x > from && x < to), to];
  const rings = xs.map(x => Array.from({ length: count }, (_, i) => {
    const angle = i * Math.PI / STEPS;
    const radius = radiusAt(x);
    return { x, y: radius * Math.sin(angle), z: radius * Math.cos(angle), u: (x - tip) / 2.5, v: i / (count - 1) };
  }));
  for (let i = 1; i < rings.length; i++) {
    builder.strip(rings[i - 1], rings[i], count, !half);
    if (half) builder.strip([rings[i - 1].at(-1)!, rings[i - 1][0]], [rings[i].at(-1)!, rings[i][0]], 2);
  }
  builder.cap(rings[0], false);
  builder.cap(rings.at(-1)!, true);
  return builder.finish();
}

function texture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void, color = true): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paint(ctx);
  const map = new THREE.CanvasTexture(canvas);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

function fiberTexture(relief = false) {
  return texture(1024, 256, ctx => {
    ctx.fillStyle = relief ? '#f5f5f5' : '#e7bf8d';
    ctx.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 124; i++) {
      const y = i * 2.15;
      ctx.strokeStyle = relief ? '#cdcdcd' : i % 4 === 0 ? '#a77449' : i % 4 === 1 ? '#f7dcae' : '#cfa273';
      ctx.globalAlpha = i % 4 === 0 ? .48 : .31;
      ctx.lineWidth = i % 7 === 0 ? 1.35 : .62;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 1024; x += 12) {
        ctx.lineTo(x, y + Math.sin(x * .008 + i * .67) * (1 + i % 3) + Math.sin(x * .021 + i) * .5);
      }
      ctx.stroke();
    }
  }, !relief);
}

function endGrainTexture() {
  return texture(256, 256, ctx => {
    ctx.fillStyle = '#ecc99a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 1; i < 36; i++) {
      ctx.strokeStyle = i % 4 === 1 ? '#f9dfae' : '#af784c';
      ctx.globalAlpha = i % 4 === 0 ? .58 : .27;
      ctx.lineWidth = i % 4 === 0 ? 1.8 : .75;
      ctx.beginPath();
      ctx.ellipse(116, 218, i * 7.4, i * 6.1, .2 + Math.sin(i) * .03, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

function graphiteTexture() {
  return texture(256, 256, ctx => {
    ctx.fillStyle = '#e3e4e6';
    ctx.fillRect(0, 0, 256, 256);
    let seed = 759;
    for (let i = 0; i < 5600; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      ctx.fillStyle = i % 3 ? '#f4f4f4' : '#a3a4a6';
      ctx.fillRect(seed & 255, (seed >>> 16) & 255, 1 + Number(i % 4 === 0), 1);
    }
  });
}

function lacquerTexture(printed: boolean) {
  return texture(1024, 256, ctx => {
    ctx.fillStyle = '#fff8e8';
    ctx.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 192; i++) {
      ctx.fillStyle = i % 3 ? '#f8efdd' : '#ffffff';
      ctx.fillRect(i * 97 % 1024, i * 41 % 256, 32 + i % 13, 1);
    }
    if (printed) {
      ctx.font = 'bold 91px Georgia';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#44404a';
      ctx.fillText('HB', 704, 128, 84);
    }
  });
}

function materials(options: { endOnly?: boolean; noPrint?: boolean } = {}) {
  const relief = options.endOnly ? null : fiberTexture(true);
  const end = new THREE.MeshStandardMaterial({ map: endGrainTexture(), roughness: .84 });
  const wood = options.endOnly ? end : new THREE.MeshStandardMaterial({
    map: fiberTexture(), bumpMap: relief, bumpScale: .012, roughnessMap: relief, roughness: .84,
  });
  const lacquer = (printed: boolean) => new THREE.MeshPhysicalMaterial({
    color: '#E4B232', map: lacquerTexture(printed), roughness: .30, metalness: .02,
    clearcoat: .48, clearcoatRoughness: .22,
  });
  const plain = lacquer(false);
  return {
    wood: [wood, end],
    paintUpper: options.noPrint ? plain : lacquer(true),
    paintLower: plain,
    core: new THREE.MeshStandardMaterial({ color: '#32363B', map: graphiteTexture(), roughness: .44, metalness: .28 }),
  };
}

function addPart(root: THREE.Group, parts: Map<string, THREE.Group>, id: PencilPartId, geometry: MeshData['geometry'], material: MeshData['material']): void {
  const part = new THREE.Group();
  part.name = id;
  part.userData.partId = id;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = id;
  mesh.userData.partId = id;
  part.add(mesh);
  root.add(part);
  parts.set(id, part);
}

/** Five semantic groups. Moving the paint halves represents a teaching peel. */
export function createPencilGeometry(): PencilGeometry {
  const root = new THREE.Group(), parts = new Map<string, THREE.Group>(), m = materials();
  root.name = 'pencil';
  addPart(root, parts, 'wood-upper', woodGeometry(true), m.wood);
  addPart(root, parts, 'wood-lower', woodGeometry(false), m.wood);
  addPart(root, parts, 'core', coreGeometry(), m.core);
  addPart(root, parts, 'paint-upper', paintGeometry(true), m.paintUpper);
  addPart(root, parts, 'paint-lower', paintGeometry(false), m.paintLower);
  return { root, parts };
}

/** Thin barrel slice along X, with the same continuous core and its wooden groove. */
export function createCrossSection(): THREE.Group {
  const root = new THREE.Group(), parts = new Map<string, THREE.Group>(), m = materials({ endOnly: true, noPrint: true });
  root.name = 'cross-section';
  root.userData.cutAxis = 'X';
  const from = -.07, to = .07;
  addPart(root, parts, 'wood-upper', woodGeometry(true, from, to), m.wood);
  addPart(root, parts, 'wood-lower', woodGeometry(false, from, to), m.wood);
  addPart(root, parts, 'core', coreGeometry(from, to), m.core);
  addPart(root, parts, 'paint-upper', paintGeometry(true, from, to), m.paintUpper);
  addPart(root, parts, 'paint-lower', paintGeometry(false, from, to), m.paintLower);
  return root;
}

/** Y >= 0 along the central XZ plane. */
export function createLongitudinalSection(): THREE.Group {
  const root = new THREE.Group(), parts = new Map<string, THREE.Group>(), m = materials();
  root.name = 'longitudinal-section';
  root.userData.cutAxis = 'Y';
  addPart(root, parts, 'wood-upper', woodGeometry(true), m.wood);
  addPart(root, parts, 'core', coreGeometry(tip, tail, true), m.core);
  addPart(root, parts, 'paint-upper', paintGeometry(true), m.paintUpper);
  m.paintLower.map?.dispose();
  m.paintLower.dispose();
  return root;
}
