import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V = readonly [number, number, number];
export type PartHit = { id: string; center: V; size: V };
export type WireRoute = { id: string; load?: string; points: readonly V[]; traveler?: 0 | 1; signal: 'L' | 'N' | 'PE' };

const palette = {
  base: '#c2a681', edge: '#b49271', plaster: '#e1dcd2', rim: '#f0e7d7', grout: '#c6c0b4',
  cream: '#e5d9c6', wood: '#a98a68', lightWood: '#c59e76', darkWood: '#836550',
  sage: '#7d9985', sageDark: '#476956', sea: '#789a9d', seaDark: '#476c77',
  ink: '#4e555b', glass: '#687d85', metal: '#9ea8a7', porcelain: '#dbdfd6', copper: '#b77652',
  red: '#C85A53', blue: '#4A7C9B', green: '#4F8A5B', yellow: '#D6AD34',
};

// Rooms are arranged left to right. +Z is the open cut face.
export const breakerIds = ['main', 'lighting', 'living', 'kitchen', 'bath'] as const;

function buildBatch() {
  const items: THREE.BufferGeometry[] = [];
  function add(geometry: THREE.BufferGeometry, color: string, xyz: V, rotation: V = [0, 0, 0]) {
    geometry.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]).translate(...xyz);
    geometry.deleteAttribute('uv');
    const position = geometry.getAttribute('position');
    const { r, g, b } = new THREE.Color(color);
    const rgb = new Float32Array(position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) { rgb[i] = r; rgb[i + 1] = g; rgb[i + 2] = b; }
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    items.push(geometry);
  }
  function box(color: string, xyz: V, size: V, rotation?: V) {
    add(new THREE.BoxGeometry(...size), color, xyz, rotation);
  }
  function round(color: string, xyz: V, radial: number, height: number, rotation?: V, top = radial) {
    add(new THREE.CylinderGeometry(top, radial, height, 12), color, xyz, rotation);
  }
  function bar(color: string, start: V, end: V, width: number, depth = width, striped = false) {
    const from = new THREE.Vector3(...start), to = new THREE.Vector3(...end);
    const delta = to.clone().sub(from);
    const geometry = new THREE.BoxGeometry(width, delta.length() + width * .40, depth);
    if (striped) {
      const xyz = geometry.getAttribute('position');
      for (let i = 0; i < xyz.count; i++) xyz.setY(i, xyz.getY(i) + .52 * (xyz.getX(i) + xyz.getZ(i)));
    }
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()));
    from.lerp(to, .5);
    add(geometry, color, from.toArray());
  }
  function finish(material: THREE.Material) {
    const geometry = mergeGeometries(items);
    items.forEach(item => item.dispose());
    return new THREE.Mesh(geometry, material);
  }
  return { add, box, round, bar, finish };
}

function digitsTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return {
    texture,
    set(watts: number) {
      const cx = canvas.getContext('2d');
      if (!cx) return;
      cx.fillStyle = '#55655a';
      cx.fillRect(0, 0, 256, 72);
      cx.font = '600 10px Consolas, monospace';
      cx.fillStyle = '#c3cfa9';
      cx.fillText('~ 220 V   50 Hz', 10, 16);
      cx.font = 'bold 37px Consolas, monospace';
      cx.fillStyle = '#eff5d1';
      cx.fillText(String(Math.round(watts)).padStart(4, '0'), 13, 53);
      cx.font = '600 23px Consolas, monospace';
      cx.fillText('W', 128, 50);
      texture.needsUpdate = true;
    },
  };
}

function wallLabels() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const names = ['入户', '客厅', '卧室', '厨房', '洗衣区'];
    const sections = [-5.1, -2.7, -.03, 2.55, 5.15];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '500 44px "Microsoft YaHei", sans-serif';
    names.forEach((name, i) => {
      const x = (sections[i] / 12.5 + .5) * 2048;
      ctx.strokeStyle = '#9d8d7b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 94, 69); ctx.lineTo(x - 60, 69);
      ctx.moveTo(x + 60, 69); ctx.lineTo(x + 94, 69);
      ctx.stroke();
      ctx.fillStyle = '#665346';
      ctx.fillText(name, x, 69);
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(12.5, .65), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  face.position.set(0, -.27, 2.47);
  return face;
}

function breakerLabels(locations: readonly V[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 145;
  const ctx = canvas.getContext('2d');
  const label = ['2P·40', 'C10', 'C16', 'C20', 'C16'];
  if (ctx) {
    ctx.font = '600 84px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#566267';
    label.forEach((text, index) => ctx.fillText(text, 102 + index * 205, 74, 170));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.275, .157), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  face.position.set((locations[0][0] + locations.at(-1)![0]) / 2, 2.21, -1.314);
  return face;
}

export function createHouseWiringGeometry() {
  const root = new THREE.Group();
  const staticParts = buildBatch();
  const trim = buildBatch();
  const concealment = buildBatch();
  const lines = buildBatch();
  const hits: PartHit[] = [];
  const indicators: { id: string; center: V; radius: number; color?: string }[] = [];
  const routes: WireRoute[] = [];
  const wallZ = -1.97;
  const wireZ = -1.76;
  const { box, round, bar } = staticParts;
  const pick = (id: string, center: V, size: V) => hits.push({ id, center, size });

  box(palette.edge, [0, -.32, .02], [12.55, .41, 4.87]);
  box(palette.base, [0, -.12, 0], [12.45, .21, 4.7]);
  box(palette.plaster, [0, 1.91, -2.18], [12.08, 3.82, .28]);
  box(palette.rim, [0, 3.85, -2.19], [12.24, .12, .33]);
  box(palette.rim, [0, .14, wallZ], [12.05, .24, .12]);
  for (const side of [-1, 1]) {
    box(palette.plaster, [6.01 * side, 1.91, -.77], [.16, 3.82, 2.58]);
    box(palette.rim, [6.01 * side, 3.85, -.76], [.23, .12, 2.63]);
  }
  for (const partition of [-3.92, -1.57, .98, 3.99]) {
    box(palette.plaster, [partition, 1.05, -1.46], [.105, 2.1, 1.13]);
    box(palette.rim, [partition, 2.12, -1.45], [.14, .065, 1.16]);
    box(palette.wood, [partition, .01, .56], [.045, .043, 3.36]);
  }

  // Different flooring makes the room boundaries readable even through the wall.
  for (const [x, w, color] of [[-5.03, 1.92, '#c5c1b2'], [-2.75, 2.26, '#c8ac87'], [-.32, 2.46, '#c9b092'], [2.49, 2.92, '#bcbfb0'], [5.02, 1.9, '#aab9b3']] as const) {
    box(color, [x, .01, .01], [w, .045, 4.36]);
    for (let row = 0; row < 6; row++) {
      const z = -1.75 + row * .71;
      trim.box(palette.grout, [x, .035, z], [w, .005, .012]);
      const offset = ((row % 2) * .65 - .325) * w;
      trim.box(palette.grout, [x + offset, .036, z + .355], [.014, .004, .7]);
    }
  }
  // Cutaway façade. The low open frontage leaves furniture and lights readable.
  concealment.box(palette.cream, [0, 1.93, -1.68], [12.0, 3.4, .07]);
  concealment.box(palette.rim, [0, .23, 2.17], [12.05, .49, .11]);
  box(palette.wood, [0, .03, 2.26], [12.12, .07, .12]);

  // Incoming meter and the DIN-rail distribution enclosure.
  bar(palette.metal, [-6.23, .2, -1.8], [-6.23, 2.54, -1.8], .14);
  bar(palette.metal, [-6.23, 2.54, -1.8], [-5.89, 2.54, -1.8], .14);
  box(palette.ink, [-5.73, 2.34, -1.66], [.54, .83, .27]);
  box(palette.porcelain, [-5.73, 2.34, -1.51], [.47, .72, .095]);
  box(palette.glass, [-5.73, 2.46, -1.45], [.406, .2, .035]);
  round(palette.green, [-5.72, 2.21, -1.45], .032, .027, [Math.PI / 2, 0, 0]);
  indicators.push({ id: 'meter', center: [-5.72, 2.21, -1.419], radius: .034, color: '#abd644' });
  pick('meter', [-5.73, 2.34, -1.43], [.56, .85, .34]);

  const breakerLocations = breakerIds.map((_, i) => [-5.28 + i * .255, 2.45, -1.44] as const);
  box(palette.ink, [-4.77, 2.46, -1.7], [1.46, 1.07, .31]);
  box(palette.metal, [-4.77, 2.45, -1.53], [1.42, .15, .10]);
  box(palette.porcelain, [-4.77, 2.96, -1.49], [1.48, .09, .19]);
  box(palette.porcelain, [-4.77, 1.94, -1.49], [1.48, .09, .19]);
  box(palette.porcelain, [-5.5, 2.45, -1.49], [.07, 1.01, .19]);
  box(palette.porcelain, [-4.04, 2.45, -1.49], [.07, 1.01, .19]);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.48, .83, .027), new THREE.MeshPhysicalMaterial({ color: '#ccdcca', transparent: true, opacity: .21, roughness: .42, depthWrite: false }));
  lid.position.set(-4.77, 3.10, -1.36);
  lid.rotation.x = -Math.PI * .43;
  for (const [i, center] of breakerLocations.entries()) {
    box(i ? palette.porcelain : '#c4d0ca', center, [.22, .70, .19]);
    box(palette.ink, [center[0], 2.46, -1.33], [.12, .25, .03]);
    box('#acb7a0', [center[0], 2.68, -1.329], [.127, .032, .022]);
    box('#bbb0a3', [center[0], 2.19, -1.33], [.11, .039, .02]);
    pick(breakerIds[i], [center[0], 2.46, -1.26], [.25, .71, .17]);
  }

  function wallSwitch(id: string, x: number, y: number) {
    box(palette.ink, [x, y, -1.65], [.28, .31, .10]);
    box(palette.porcelain, [x, y, -1.57], [.255, .28, .08]);
    box(palette.cream, [x, y, -1.513], [.169, .173, .04], [.10, 0, 0]);
    pick(id, [x, y, -1.51], [.36, .42, .34]);
  }

  function socket(id: string | null, x: number, y: number) {
    box(palette.ink, [x, y, -1.66], [.35, .34, .13]);
    box(palette.porcelain, [x, y, -1.57], [.33, .32, .10]);
    for (const [dx, dy, angle] of [[-.07, .079, 0], [.07, .079, 0], [0, -.002, 0], [-.061, -.080, -.42], [.061, -.080, .42]]) {
      box(palette.ink, [x + dx, y + dy, -1.5], [.018, .058, .012], [0, 0, angle]);
    }
    if (id) pick(id, [x, y, -1.49], [.43, .43, .33]);
  }

  function ceilingLamp(id: string, x: number) {
    bar(palette.wood, [x, 3.49, -1.94], [x, 3.49, -.36], .105, .083);
    round(palette.metal, [x, 3.38, -.36], .27, .17, [0, 0, 0], .13);
    round(palette.porcelain, [x, 3.275, -.36], .264, .069);
    pick(id, [x, 3.34, -.36], [.66, .35, .66]);
    indicators.push({ id, center: [x, 3.205, -.36], radius: .245, color: '#ffd576' });
  }

  wallSwitch('livingLight', -3.50, 1.83);
  wallSwitch('bedroomA', -1.25, 1.83);
  wallSwitch('bedroomB', .55, 1.83);
  socket('socket', -2.20, .94);
  socket(null, 1.35, 1.52);
  socket(null, 2.40, 1.52);
  socket(null, 3.44, 1.52);
  box(palette.sageDark, [3.44, 1.69, -1.56], [.29, .062, .083]);
  socket(null, 5.63, 1.37);
  ceilingLamp('livingLight', -2.77);
  ceilingLamp('bedroomLight', -.25);

  // Living room and bedroom furniture retain a clearly cut-away miniature silhouette.
  box(palette.sageDark, [-2.83, .23, .47], [1.58, .31, .78]);
  box(palette.sage, [-2.83, .61, .09], [1.57, .76, .19], [.08, 0, 0]);
  box(palette.sage, [-2.83, .42, .49], [1.29, .16, .59]);
  for (const x of [-3.53, -2.13]) box(palette.sage, [x, .49, .51], [.19, .29, .67]);
  box(palette.cream, [-3.19, .68, .29], [.33, .29, .16], [.14, 0, -.17]);
  box('#ae8775', [-2.45, .68, .29], [.32, .27, .15], [.15, 0, .14]);
  box(palette.wood, [-2.30, .59, -1.40], [.74, .075, .53]);
  for (const x of [-2.58, -2.02]) {
    box(palette.darkWood, [x, .30, -1.43], [.045, .54, .28]);
  }
  round(palette.sageDark, [-2.30, .66, -1.40], .16, .062);
  bar(palette.ink, [-2.30, .68, -1.4], [-2.30, .99, -1.4], .035);
  round('#b67f56', [-2.30, 1.05, -1.40], .19, .20, [0, 0, 0], .085);
  indicators.push({ id: 'deskLamp', center: [-2.30, .962, -1.34], radius: .12 });
  pick('deskLamp', [-2.30, .92, -1.39], [.40, .54, .43]);
  const fanCenter: V = [-3.44, 1.12, -.80];
  round(palette.seaDark, [-3.44, .12, -.85], .24, .08);
  bar(palette.ink, [-3.44, .15, -.85], [-3.44, 1.13, -.85], .085);
  round(palette.ink, [-3.44, 1.12, -.90], .16, .144, [Math.PI / 2, 0, 0]);
  const fanRing = new THREE.TorusGeometry(.32, .016, 5, 24);
  staticParts.add(fanRing, palette.ink, fanCenter);
  staticParts.add(new THREE.TorusGeometry(.275, .008, 4, 24), palette.metal, fanCenter);
  pick('fan', fanCenter, [.7, .72, .38]);

  box(palette.darkWood, [-.3, .25, .64], [1.65, .29, 2.22]);
  box(palette.wood, [-.3, .51, -.43], [1.65, .86, .12]);
  box(palette.cream, [-.3, .47, .64], [1.56, .18, 2.11]);
  box(palette.sea, [-.3, .586, .96], [1.57, .086, 1.42]);
  box(palette.seaDark, [-.3, .599, 1.58], [1.6, .076, .20]);
  for (const x of [-.69, .08]) box('#ddd4c4', [x, .62, -.11], [.67, .16, .46], [.05, 0, 0]);
  box(palette.wood, [.71, .29, -.53], [.38, .5, .54]);
  box(palette.cream, [.71, .55, -.53], [.43, .07, .59]);

  // Kitchen furniture and distinct control faces. No real installation dimensions are specified.
  box(palette.sageDark, [2.46, .51, -1.22], [2.82, .91, 1.10]);
  box('#c8bfac', [2.46, .99, -1.18], [2.89, .12, 1.23]);
  for (const x of [1.54, 2.34, 3.45]) {
    box(palette.sage, [x, .46, -.646], [.62, .66, .067]);
    box(palette.metal, [x, .65, -.59], [.24, .034, .049]);
  }
  round(palette.metal, [1.48, 1.30, -1.04], .224, .50, [0, 0, 0], .16);
  round(palette.ink, [1.48, 1.058, -1.04], .237, .08);
  round(palette.ink, [1.48, 1.57, -1.04], .16, .053);
  bar(palette.ink, [1.67, 1.48, -1.04], [1.79, 1.42, -1.04], .055);
  bar(palette.ink, [1.79, 1.42, -1.04], [1.76, 1.23, -1.04], .055);
  bar(palette.ink, [1.76, 1.23, -1.04], [1.68, 1.17, -1.04], .055);
  bar(palette.metal, [1.31, 1.44, -1.04], [1.20, 1.55, -1.04], .096);
  indicators.push({ id: 'kettle', center: [1.48, 1.15, -.815], radius: .032, color: '#e57c43' });
  pick('kettle', [1.48, 1.34, -1.01], [.63, .62, .57]);
  box(palette.metal, [2.44, 1.34, -1.15], [.94, .53, .65]);
  box(palette.ink, [2.43, 1.35, -.808], [.89, .48, .055]);
  indicators.push({ id: 'microwave', center: [2.31, 1.35, -.770], radius: .08 });
  box(palette.glass, [2.29, 1.35, -.774], [.54, .31, .015]);
  for (const y of [1.23, 1.33, 1.43]) round(palette.metal, [2.74, y, -.774], .028, .028, [Math.PI / 2, 0, 0]);
  box(palette.metal, [2.53, 1.36, -.750], [.039, .24, .036]);
  pick('microwave', [2.44, 1.34, -.76], [1, .58, .29]);
  box(palette.ink, [3.37, .60, -.585], [.74, .68, .14]);
  box(palette.glass, [3.37, .52, -.502], [.59, .30, .028]);
  box(palette.metal, [3.37, .72, -.469], [.60, .044, .06]);
  for (const x of [3.19, 3.37, 3.55]) round(palette.metal, [x, .87, -.485], .052, .042, [Math.PI / 2, 0, 0]);
  for (const x of [3.21, 3.37, 3.53]) indicators.push({ id: 'oven', center: [x, .51, -.47], radius: .054 });
  pick('oven', [3.37, .62, -.48], [.78, .71, .24]);

  const washer: V = [5.16, .61, -.67];
  box(palette.porcelain, washer, [1.04, 1.20, 1.00]);
  box(palette.metal, [5.16, 1.04, -.145], [.96, .23, .063]);
  round(palette.ink, [5.16, .57, -.136], .40, .088, [Math.PI / 2, 0, 0]);
  round(palette.metal, [5.16, .57, -.083], .357, .102, [Math.PI / 2, 0, 0]);
  round(palette.glass, [5.16, .57, -.025], .292, .066, [Math.PI / 2, 0, 0]);
  box('#aec1c1', [5.29, .61, .018], [.085, .13, .04]);
  round(palette.ink, [5.42, 1.05, -.085], .08, .060, [Math.PI / 2, 0, 0]);
  box(palette.seaDark, [5.04, 1.06, -.094], [.32, .075, .04]);
  indicators.push({ id: 'washer', center: [5.01, 1.06, -.06], radius: .032, color: '#a8df75' });
  pick('washer', [5.16, .62, -.05], [1.09, 1.26, .52]);
  box('#ad9e87', [5.69, -.55, 2.63], [.81, .43, .47]);
  box('#9f8e76', [5.69, -.81, 2.65], [.82, .13, .51]);
  round(palette.copper, [5.69, -.60, 2.91], .054, .54);
  box(palette.copper, [5.69, -.335, 2.91], [.22, .048, .21]);
  pick('ground', [5.69, -.55, 2.81], [.84, .69, .56]);

  // Appliance leads remain visible in the ordinary room view.
  function cord(path: readonly V[]) {
    for (let i = 1; i < path.length; i++) bar('#596463', path[i - 1], path[i], .027);
  }
  cord([[-2.14, .94, -1.48], [-2.14, .81, -1.30], [-2.24, .68, -1.29], [-2.30, .68, -1.36]]);
  cord([[-2.26, .94, -1.49], [-2.29, .44, -1.44], [-2.50, .075, -1.34], [-3.28, .075, -1.22], [-3.44, .15, -.85]]);
  cord([[1.35, 1.45, -1.46], [1.38, 1.18, -1.36], [1.53, 1.07, -1.26]]);
  cord([[2.41, 1.45, -1.44], [2.48, 1.15, -1.40], [2.72, 1.11, -1.47]]);
  cord([[5.63, 1.30, -1.44], [5.58, .89, -1.33], [5.51, .69, -1.13]]);

  // Each wire centreline is rectilinear. Separate lane offsets keep L, N and PE discernible.
  const wireSegments = new Set<string>();
  function route(id: string, load: string | undefined, signal: WireRoute['signal'], path: readonly V[], traveler?: 0 | 1) {
    routes.push({ id, load, points: path, signal, traveler });
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const key = signal + [a.join(','), b.join(',')].sort().join('|');
      if (wireSegments.has(key)) continue;
      wireSegments.add(key);
      const width = signal === 'PE' ? .042 : .046;
      if (signal !== 'PE') {
        lines.bar(signal === 'L' ? palette.red : palette.blue, a, b, width);
      } else {
        const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
        const segments = Math.max(1, Math.ceil(start.distanceTo(end) / .117));
        for (let j = 0; j < segments; j++) {
          const from = start.clone().lerp(end, j / segments).toArray();
          const to = start.clone().lerp(end, (j + 1) / segments).toArray();
          lines.bar(j % 2 ? palette.green : palette.yellow, from, to, width, width, true);
        }
      }
    }
  }
  function branch(id: string, load: string, x: number, endY: number, y: number, origin: number, grounded: boolean) {
    const types: WireRoute['signal'][] = grounded ? ['L', 'N', 'PE'] : ['L', 'N'];
    const trunkEnd = x;
    lines.bar('#aaa599', [origin, y, wireZ - .072], [trunkEnd, y, wireZ - .072], .135, .07);
    lines.bar('#aaa599', [trunkEnd, y, wireZ - .072], [trunkEnd, endY, wireZ - .072], .125, .07);
    for (const [i, signal] of types.entries()) {
      const lane = i * .065;
      const path: V[] = [[origin + lane, 2.03, wireZ], [origin + lane, y + lane, wireZ], [trunkEnd - lane, y + lane, wireZ], [trunkEnd - lane, endY, wireZ], [trunkEnd - lane, endY, -1.58]];
      if (signal === 'N') path.reverse();
      route(id, load, signal, path);
    }
  }
  route('main', undefined, 'L', [[-6.22, 2.43, wireZ], [-5.73, 2.43, wireZ], [-5.73, 2.88, wireZ], [-5.27, 2.88, wireZ], [-5.27, 2.03, wireZ]]);
  route('main', undefined, 'N', [[-5.19, 2.03, wireZ], [-5.19, 3.00, wireZ], [-5.63, 3.00, wireZ], [-5.63, 2.52, wireZ], [-6.22, 2.52, wireZ]]);
  // The lamp returns directly on N. The L branch is drawn through its physical wall switch.
  for (const [load, x, sw] of [['livingLight', -2.77, -3.50], ['bedroomLight', -.25, -1.25]] as const) {
    const supply: V[] = [[-5.03, 2.02, wireZ], [-5.03, 3.41, wireZ], [sw, 3.41, wireZ], [sw, 1.83, wireZ], [sw, 1.83, -1.52]];
    if (load === 'livingLight') {
      route('lighting', load, 'L', [
        ...supply, [sw - .07, 1.83, -1.52], [sw - .07, 1.83, wireZ], [sw - .07, 3.49, wireZ],
        [x, 3.49, wireZ], [x, 3.3, wireZ], [x, 3.3, -.36],
      ]);
    } else {
      const common: V[] = [[.62, 1.83, -1.52], [.62, 1.83, wireZ], [.62, 3.56, wireZ], [x, 3.56, wireZ], [x, 3.3, wireZ], [x, 3.3, -.36]];
      for (const traveler of [0, 1] as const) {
        const left = traveler ? -1.16 : -1.32;
        const right = traveler ? .47 : .55;
        const height = traveler ? 3.67 : 3.49;
        route('lighting', load, 'L', [
          ...supply, [left, 1.83, -1.52], [left, 1.83, wireZ], [left, height, wireZ],
          [right, height, wireZ], [right, 1.83, wireZ], [right, 1.83, -1.52], ...common,
        ], traveler);
      }
    }
    route('lighting', load, 'N', [[x + .084, 3.3, -.36], [x + .084, 3.3, wireZ], [x + .084, 3.62, wireZ], [-4.96, 3.62, wireZ], [-4.96, 2.03, wireZ]]);
  }
  branch('living', 'deskLamp', -2.20, .94, .49, -4.77, true);
  branch('living', 'fan', -2.28, .94, .42, -4.61, false);
  branch('kitchen', 'kettle', 1.35, 1.52, .65, -4.47, true);
  branch('kitchen', 'microwave', 2.40, 1.52, .65, -4.47, false);
  branch('kitchen', 'oven', 3.44, 1.52, .65, -4.47, false);
  branch('bath', 'washer', 5.63, 1.37, .95, -4.255, true);
  const ground: V[] = [[5.16, .97, -.04], [5.16, .16, -.04], [5.69, .16, -.04], [5.69, .16, 2.91], [5.69, -.74, 2.91]];
  route('ground', undefined, 'PE', ground);

  const houseMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .77 });
  root.add(staticParts.finish(houseMaterial), trim.finish(houseMaterial), lid, wallLabels(), breakerLabels(breakerLocations));
  const wallMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: .83, depthWrite: false });
  const walls = concealment.finish(wallMaterial);
  walls.renderOrder = 1;
  const wires = lines.finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72 }));
  root.add(walls, wires);

  const fanBladeBatch = buildBatch();
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3;
    fanBladeBatch.box(palette.sea, [Math.sin(angle) * .15, Math.cos(angle) * .15, 0], [.14, .28, .045], [0, 0, -angle + .32]);
  }
  fanBladeBatch.round(palette.seaDark, [0, 0, .036], .09, .052, [Math.PI / 2, 0, 0]);
  const fanBlades = fanBladeBatch.finish(houseMaterial);
  fanBlades.position.set(...fanCenter);
  root.add(fanBlades);
  const meter = digitsTexture();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.364, .153), new THREE.MeshBasicMaterial({ map: meter.texture }));
  screen.position.set(-5.73, 2.46, -1.429);
  root.add(screen);
  return { root, walls, wires, hits, indicators, routes, breakerLocations, fanBlades, meter };
}
