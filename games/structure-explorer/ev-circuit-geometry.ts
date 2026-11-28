import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Point = readonly [number, number, number];
export type EvHit = { id: string; center: Point; size: Point };
export type EvRoute = {
  id: 'pack' | 'phase' | 'ac' | 'obc' | 'dc' | 'lights' | 'signal' | 'dcDc';
  kind: 'hv' | 'lv';
  curve: THREE.CatmullRomCurve3;
};

const color = {
  ink: '#344652', chassis: '#59666a', silver: '#aebbbc', frost: '#d4dbd6',
  steel: '#748592', blue: '#5d849a', cell: '#729cae', orange: '#e07a2f', copper: '#b96b45',
  teal: '#3d8b88', painted: '#4a817b', cream: '#d6c7a6', glass: '#3c5960', tire: '#252c30',
};

function batch() {
  const pieces: THREE.BufferGeometry[] = [];
  function shape(geometry: THREE.BufferGeometry, tint: string, xyz: Point = [0, 0, 0], angles: Point = [0, 0, 0]) {
    if (!geometry.index) {
      const count = geometry.getAttribute('position').count;
      geometry.setIndex(Array.from({ length: count }, (_, n) => n));
    }
    geometry.rotateX(angles[0]).rotateY(angles[1]).rotateZ(angles[2]).translate(...xyz);
    geometry.deleteAttribute('uv');
    const { r, g, b } = new THREE.Color(tint);
    const rgb = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < rgb.length; i += 3) { rgb[i] = r; rgb[i + 1] = g; rgb[i + 2] = b; }
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    pieces.push(geometry);
  }
  function box(tint: string, xyz: Point, size: Point, angles?: Point) {
    shape(new THREE.BoxGeometry(...size), tint, xyz, angles);
  }
  function cylinder(tint: string, xyz: Point, radius: number, height: number, angles: Point = [Math.PI / 2, 0, 0], segments = 20) {
    shape(new THREE.CylinderGeometry(radius, radius, height, segments), tint, xyz, angles);
  }
  function finish() {
    const merged = mergeGeometries(pieces);
    pieces.forEach(piece => piece.dispose());
    return merged;
  }
  return { shape, box, cylinder, finish };
}

function sideProfile() {
  const shape = new THREE.Shape();
  shape.moveTo(-3.54, .56);
  shape.quadraticCurveTo(-3.64, .73, -3.58, .95);
  shape.quadraticCurveTo(-3.42, 1.15, -3.07, 1.21);
  shape.quadraticCurveTo(-2.55, 1.34, -1.85, 1.35);
  shape.quadraticCurveTo(.50, 1.28, 1.71, 1.37);
  shape.quadraticCurveTo(2.71, 1.40, 3.30, 1.28);
  shape.quadraticCurveTo(3.57, 1.20, 3.57, .88);
  shape.lineTo(3.53, .54);
  shape.lineTo(2.88, .43);
  shape.bezierCurveTo(2.81, 1.13, 1.83, 1.17, 1.68, .44);
  shape.lineTo(-1.76, .45);
  shape.bezierCurveTo(-1.86, 1.15, -2.94, 1.15, -3.02, .48);
  shape.closePath();
  return shape;
}

function cabinProfile() {
  const shape = new THREE.Shape();
  shape.moveTo(-1.95, 1.29);
  shape.lineTo(-.96, 2.02);
  shape.quadraticCurveTo(-.61, 2.19, -.04, 2.19);
  shape.lineTo(1.08, 2.15);
  shape.quadraticCurveTo(1.50, 2.13, 1.74, 1.95);
  shape.quadraticCurveTo(2.08, 1.72, 2.47, 1.31);
  shape.closePath();
  return shape;
}

function glazing() {
  const front = new THREE.Shape();
  front.moveTo(-1.66, 1.44);
  front.lineTo(-.88, 1.98);
  front.quadraticCurveTo(-.65, 2.06, -.11, 2.06);
  front.lineTo(.10, 2.054);
  front.lineTo(.13, 1.43);
  front.closePath();
  const rear = new THREE.Shape();
  rear.moveTo(.26, 1.43);
  rear.lineTo(.24, 2.05);
  rear.lineTo(1.10, 2.01);
  rear.quadraticCurveTo(1.50, 1.99, 1.72, 1.80);
  rear.lineTo(2.08, 1.44);
  rear.closePath();
  return [front, rear];
}

function extruded(profile: THREE.Shape, width: number, bevel: number) {
  return new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 12 });
}

function pane(points: readonly Point[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

function moduleLabels() {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const labels = [
    { name: '12 V', center: [-2.62, 1.083, .53], width: .40 },
    { name: 'OBC', center: [-1.73, 1.083, -.559], width: .34 },
    { name: 'INV', center: [-2.69, 1.102, -.466], width: .34 },
    { name: 'DC–DC', center: [-1.94, .997, .60], width: .30 },
    { name: 'BMS', center: [-1.60, 1.072, .67], width: .34 },
    { name: '384 V', center: [.94, .761, 0], width: .39 },
  ] as const;
  const parts: THREE.BufferGeometry[] = [];
  if (ctx) {
    ctx.font = '600 66px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }
  labels.forEach(({ name, center, width }, index) => {
    const offset = index * 256;
    if (ctx) {
      ctx.fillStyle = index === 0 ? '#35484d' : '#eef0dc';
      ctx.fillRect(offset + 13, 16, 230, 96);
      ctx.fillStyle = index === 0 ? '#e7eedf' : '#35484d';
      ctx.fillText(name, offset + 128, 68, 205);
    }
    const plate = new THREE.PlaneGeometry(width, .14).rotateX(-Math.PI / 2).translate(center[0], center[1], center[2]);
    const uv = plate.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + index) / labels.length);
    parts.push(plate);
  });
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, alphaTest: .5 }));
}

function wheelGeometry() {
  const wheel = batch();
  wheel.cylinder(color.tire, [0, 0, 0], .503, .325, undefined, 28);
  for (const side of [-1, 1]) {
    const z = side * .165;
    wheel.shape(new THREE.TorusGeometry(.435, .021, 5, 28), '#404b51', [0, 0, z]);
    wheel.cylinder('#556872', [0, 0, z + side * .012], .302, .031, undefined, 24);
    wheel.shape(new THREE.TorusGeometry(.279, .017, 5, 24), '#adbec1', [0, 0, z + side * .032]);
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 2 / 5;
      wheel.box('#c7d2cf', [Math.cos(angle) * .183, Math.sin(angle) * .183, z + side * .036], [.181, .055, .032], [0, 0, angle + .15]);
    }
    wheel.cylinder(color.silver, [0, 0, z + side * .039], .115, .055, undefined, 18);
    wheel.cylinder(color.steel, [0, 0, z + side * .078], .052, .032, undefined, 14);
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: .12 });
  const wheels = new THREE.InstancedMesh(wheel.finish(), material, 4);
  wheels.frustumCulled = false;
  return wheels;
}

export function createEvGeometry() {
  const root = new THREE.Group();
  const fixed = batch(), outer = batch(), windows = batch(), high = batch(), low = batch();
  const charger = batch();
  const hitTargets: EvHit[] = [];
  const routes: EvRoute[] = [];
  const { box, cylinder } = fixed;
  const pick = (id: string, center: Point, size: Point) => hitTargets.push({ id, center, size });

  outer.shape(extruded(sideProfile(), 2.20, .083), color.painted, [0, 0, -1.10]);
  outer.shape(extruded(cabinProfile(), 1.63, .089), color.painted, [0, 0, -.815]);
  for (const sign of [-1, 1]) {
    for (const window of glazing()) {
      windows.shape(new THREE.ShapeGeometry(window, 11), color.glass, [0, 0, sign * .907]);
    }
    outer.box('#7eb09e', [-.93, 1.26, sign * 1.185], [.265, .039, .035]);
    outer.box('#7eb09e', [1.10, 1.29, sign * 1.184], [.265, .039, .035]);
    outer.box(color.painted, [-1.61, 1.52, sign * 1.016], [.30, .154, .22], [0, sign * -.18, .15]);
  }
  outer.box('#41646b', [-3.60, .60, 0], [.16, .195, 1.87]);
  outer.box('#41646b', [3.56, .62, 0], [.15, .19, 1.83]);
  outer.box('#648d87', [-3.58, .87, 0], [.13, .104, 1.77]);
  outer.box('#486d70', [3.56, .92, 0], [.11, .111, 1.85]);
  windows.shape(pane([[-1.985, 1.409, -.730], [-1.985, 1.409, .730], [-.991, 2.135, .744], [-.991, 2.135, -.744]]), color.glass);
  windows.shape(pane([[2.490, 1.397, .735], [2.490, 1.397, -.735], [1.783, 2.050, -.742], [1.783, 2.050, .742]]), color.glass);
  const shell = new THREE.Mesh(outer.finish(), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .37, metalness: .18, clearcoat: .48, transparent: true }));
  const glass = new THREE.Mesh(windows.finish(), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .31, metalness: .13, transparent: true, side: THREE.DoubleSide }));
  shell.renderOrder = 2;
  glass.renderOrder = 3;

  // The drive axle and wheel sidewalls remain visible as the body fades.
  box(color.chassis, [0, .34, 0], [6.58, .17, 1.83]);
  box(color.ink, [0, .36, -.97], [3.49, .172, .145]);
  box(color.ink, [0, .36, .97], [3.49, .172, .145]);
  for (const axle of [-2.35, 2.30]) cylinder(color.ink, [axle, .52, 0], .086, 2.04);
  const wheels = wheelGeometry();
  const wheelCenters: Point[] = [[-2.35, .516, 1.105], [-2.35, .516, -1.105], [2.30, .516, 1.105], [2.30, .516, -1.105]];

  // Two rows of eight module cases; the cases illustrate packaging, not cell count.
  box(color.ink, [.05, .495, 0], [3.57, .185, 1.72]);
  box(color.steel, [.05, .58, 0], [3.48, .089, 1.63]);
  for (let row = 0; row < 2; row++) {
    const z = row ? .428 : -.428;
    for (let i = 0; i < 8; i++) {
      const x = -1.405 + i * .41;
      box(i % 2 ? color.cell : '#90a9b1', [x, .677, z], [.364, .127, .674]);
      box(color.silver, [x, .744, z - .18], [.248, .016, .066]);
      box(color.steel, [x, .744, z + .175], [.248, .016, .062]);
    }
  }
  box(color.steel, [.05, .673, -.829], [3.55, .098, .054]);
  box(color.steel, [.05, .673, .829], [3.55, .098, .054]);
  box(color.frost, [.05, .711, 0], [3.39, .023, .057]);
  pick('battery', [.05, .65, 0], [3.55, .36, 1.75]);
  const packLid = new THREE.Mesh(new THREE.BoxGeometry(3.53, .056, 1.66), new THREE.MeshPhysicalMaterial({
    color: '#bacdd2', transparent: true, opacity: .19, roughness: .36, depthWrite: false,
  }));
  packLid.position.set(.05, .803, 0);
  packLid.renderOrder = 1;

  // Front drive unit, 12 V shelf and charging electronics.
  box(color.ink, [-1.60, .89, .65], [.58, .23, .42]);
  box('#be8454', [-1.60, 1.023, .65], [.538, .059, .391]);
  for (let i = 0; i < 4; i++) box(color.silver, [-1.76 + i * .10, 1.059, .66], [.024, .019, .18]);
  pick('bms', [-1.60, .95, .65], [.55, .29, .44]);
  box(color.ink, [-1.53, .89, .06], [.43, .29, .52]);
  box(color.copper, [-1.53, 1.053, .06], [.46, .062, .53]);
  box(color.silver, [-1.53, 1.086, .06], [.24, .014, .29]);
  const contactorLight: Point = [-1.52, 1.102, .135];
  const contactorHandle = new THREE.Mesh(new THREE.BoxGeometry(.077, .028, .125), new THREE.MeshStandardMaterial({ color: color.ink, roughness: .52 }));
  contactorHandle.position.set(-1.56, 1.112, -.005);
  pick('contactor', [-1.53, .95, .06], [.46, .35, .52]);

  box('#394d53', [-2.63, .868, .626], [.65, .35, .59]);
  box('#778b8d', [-2.63, 1.05, .626], [.626, .062, .56]);
  cylinder('#bd514b', [-2.80, 1.111, .752], .083, .082, [0, 0, 0], 12);
  cylinder('#56849c', [-2.46, 1.111, .752], .083, .082, [0, 0, 0], 12);
  pick('lowBattery', [-2.63, .972, .626], [.67, .42, .61]);

  function finned(id: string, center: Point, dimensions: Point, tint: string) {
    const [x, y, z] = center;
    const [width, height, depth] = dimensions;
    box(color.ink, [x, y, z], dimensions);
    box(tint, [x, y + height / 2, z], [width * .96, .075, depth * .96]);
    for (let i = 0; i < 7; i++) {
      box(color.silver, [x + (i - 3) * width / 8, y + height / 2 + .055, z], [.027, .049, depth * .79]);
    }
    pick(id, [x, y + .04, z], [width, height + .18, depth]);
  }
  finned('dcDc', [-1.94, .805, .603], [.37, .22, .49], '#61888a');
  finned('obc', [-1.73, .855, -.563], [.65, .28, .51], '#8194a1');
  finned('inverter', [-2.69, .86, -.478], [.67, .31, .62], color.copper);
  cylinder(color.steel, [-2.35, .542, 0], .276, .60);
  for (const z of [-.252, -.171, -.09, .002, .09, .17, .25]) cylinder(color.silver, [-2.35, .542, z], .282, .027);
  cylinder(color.ink, [-2.35, .541, .30], .136, .11);
  cylinder(color.copper, [-2.35, .543, -.31], .151, .10);
  pick('motor', [-2.35, .552, 0], [.59, .58, .62]);
  box(color.blue, [-.98, 1.17, .45], [.35, .29, .14], [0, 0, .28]);
  box(color.ink, [-.98, 1.17, .532], [.265, .198, .049], [0, 0, .28]);
  box('#758c85', [-1.24, .844, .275], [.10, .33, .20], [0, 0, -.25]);
  box(color.ink, [-1.30, .68, .277], [.24, .07, .22]);
  pick('pedal', [-1.24, .861, .28], [.23, .41, .36]);

  // Carrier and brackets are part of the underlying chassis; the lights
  // therefore keep their mounts even when the painted body is removed.
  for (const end of [-1, 1]) {
    const x = end < 0 ? -3.44 : 3.43;
    box(color.chassis, [x, .85, 0], [.155, .14, 1.79]);
    for (const z of [-.727, .727]) {
      box(color.steel, [x, .685, z], [.137, .42, .127], [0, 0, end * -.08]);
      box(color.ink, [x, .992, z], [.141, .18, .187]);
    }
  }
  const headlightCenters: Point[] = [[-3.572, 1.10, .697], [-3.572, 1.10, -.697]];
  for (const headlight of headlightCenters) box('#9fb2ab', headlight, [.104, .101, .45], [0, 0, .23]);
  for (const sign of [-1, 1]) box('#af6a61', [3.545, 1.12, sign * .70], [.075, .12, .44], [0, sign * .047, .04]);
  pick('headlights', [-3.53, 1.10, .70], [.22, .27, .55]);
  pick('headlights', [-3.53, 1.10, -.70], [.22, .27, .55]);

  box(color.glass, [2.98, 1.08, .995], [.45, .32, .30]);
  box(color.silver, [2.98, 1.08, 1.157], [.328, .246, .059]);
  cylinder(color.ink, [2.98, 1.091, 1.196], .108, .033);
  for (const x of [2.946, 3.008]) cylinder(color.cream, [x, 1.069, 1.217], .014, .022, undefined, 10);
  pick('port', [2.98, 1.08, 1.16], [.46, .40, .34]);

  charger.cylinder(color.ink, [2.98, 1.08, 1.36], .115, .35);
  charger.box('#788b86', [2.98, 1.08, 1.53], [.23, .25, .30], [0, -.12, 0]);
  charger.box(color.steel, [2.98, 1.079, 1.68], [.164, .176, .094]);
  const feed = new THREE.CatmullRomCurve3([[2.98, 1.08, 1.69], [3.05, 1.0, 1.99], [3.36, .43, 2.33], [3.71, .17, 2.44]].map(p => new THREE.Vector3(...p)));
  charger.shape(new THREE.TubeGeometry(feed, 14, .057, 8, false), color.ink);
  const plug = new THREE.Mesh(charger.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .58 }));
  plug.visible = false;

  function route(id: EvRoute['id'], kind: EvRoute['kind'], points: readonly Point[], radius = kind === 'hv' ? .052 : .024) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
    const geometry = new THREE.TubeGeometry(curve, Math.min(42, Math.max(9, Math.ceil(curve.getLength() * 10))), radius, 6, false);
    (kind === 'hv' ? high : low).shape(geometry, kind === 'hv' ? color.orange : color.teal);
    routes.push({ id, kind, curve });
  }

  route('pack', 'hv', [[-.89, .763, .03], [-1.12, .84, .025], [-1.51, 1.00, .02], [-1.81, .96, -.026], [-2.23, .94, -.21], [-2.64, .97, -.354]]);
  for (const lane of [-.09, 0, .09]) {
    route('phase', 'hv', [[-2.67 + lane, .89, -.234], [-2.62 + lane, .78, -.174], [-2.42 + lane, .731, -.105], [-2.32 + lane, .697, -.073]], .036);
  }
  route('ac', 'hv', [[2.96, 1.01, .98], [2.82, .79, .73], [2.15, .67, -.92], [.52, .64, -.92], [-1.31, .65, -.91], [-1.69, .83, -.758]]);
  route('obc', 'hv', [[-1.68, .92, -.32], [-1.39, .92, -.29], [-1.325, .85, .059], [-1.05, .80, .095], [-.76, .752, .127]]);
  route('dc', 'hv', [[2.91, .96, .97], [2.77, .71, .68], [2.36, .60, .59], [1.87, .61, .51], [1.68, .72, .329], [1.51, .755, .20]]);
  route('dcDc', 'hv', [[-1.37, .694, .75], [-1.61, .732, .85], [-1.84, .82, .814], [-1.97, .887, .744]], .038);
  route('lights', 'lv', [[-2.76, 1.10, .79], [-3.00, .93, .80], [-3.34, .96, .849], [-3.56, 1.086, .705]]);
  route('lights', 'lv', [[-2.55, .91, .389], [-2.55, .68, .041], [-2.66, .71, -.783], [-3.13, .86, -.874], [-3.56, 1.085, -.695]]);
  route('lights', 'lv', [[-2.54, .95, .79], [-2.03, .92, .95], [-1.15, .832, .951], [.54, .88, .973], [2.63, .87, 1.016], [3.47, 1.10, .778]]);
  route('lights', 'lv', [[-2.56, .978, .63], [-1.90, .903, .62], [-1.47, .839, .49], [-1.005, 1.165, .552]]);
  route('signal', 'lv', [[-1.27, .78, .296], [-1.31, .716, .207], [-1.65, .771, -.25], [-2.04, .824, -.32], [-2.62, .962, -.48]]);
  route('signal', 'lv', [[-2.49, 1.04, .66], [-2.25, .987, .592], [-1.96, .933, .60], [-1.72, .97, .23], [-1.58, 1.093, .10]]);

  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .57, metalness: .17 });
  const hv = new THREE.Mesh(high.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55 }));
  const lv = new THREE.Mesh(low.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .46 }));
  const rotorPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .41, metalness: .25 });
  const rotorParts = batch();
  rotorParts.cylinder(color.copper, [0, 0, 0], .095, .51, undefined, 16);
  rotorParts.box(color.cream, [0, .072, .007], [.028, .062, .47]);
  rotorParts.cylinder(color.ink, [0, 0, .232], .086, .063, undefined, 14);
  const rotor = new THREE.Mesh(rotorParts.finish(), rotorPaint);
  rotor.position.set(-2.35, .542, .601);
  root.add(new THREE.Mesh(fixed.finish(), metal), shell, glass, wheels, packLid, hv, lv, plug, contactorHandle, rotor, moduleLabels());

  const lightBatch = batch();
  for (const xyz of headlightCenters) lightBatch.box('#fff5d3', [xyz[0] - .03, xyz[1], xyz[2]], [.09, .07, .406], [0, 0, .23]);
  for (const sign of [-1, 1]) lightBatch.box('#ff9e91', [3.585, 1.12, sign * .70], [.04, .07, .40]);
  const lights = new THREE.Mesh(lightBatch.finish(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const status = new THREE.Mesh(new THREE.BoxGeometry(.131, .019, .057), new THREE.MeshBasicMaterial({ toneMapped: false }));
  status.position.set(...contactorLight);
  root.add(lights, status);
  return { root, shell, glass, packLid, hv, lv, hitTargets, routes, wheels, wheelCenters, plug, lights, status, contactorHandle, rotor };
}
