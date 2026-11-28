import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type FridgePartId = 'evaporator-coil' | 'compressor-unit' | 'condenser-grid' | 'foam-and-gasket';
export type Point = readonly [number, number, number];
type Phase = 'evaporator' | 'compressor' | 'condenser' | 'capillary';

const pearl = '#d6d8cd', enamel = '#e2e0d4', shellShade = '#a9b6ae', liner = '#e1e7dd';
const ivory = '#d8c8a7', shellEdge = '#adb6ac', ink = '#303a3d', steel = '#738683';
const copper = '#b47350', mint = '#779d96', blue = '#4c879d', rack = '#7e9893';

function batch<M extends THREE.Material>(parent: THREE.Group, material: M) {
  const pieces: THREE.BufferGeometry[] = [];
  function shape(geometry: THREE.BufferGeometry, color: string, at: Point, angles: Point = [0, 0, 0]) {
    const rgb = new THREE.Color(color);
    const count = geometry.getAttribute('position').count;
    const tint = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.set([rgb.r, rgb.g, rgb.b], i * 3);
    if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, index) => index));
    geometry.rotateX(angles[0]).rotateY(angles[1]).rotateZ(angles[2]).translate(...at);
    geometry.deleteAttribute('uv');
    geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    pieces.push(geometry);
  }
  function box(color: string, at: Point, size: Point, angles?: Point) {
    shape(new THREE.BoxGeometry(...size), color, at, angles);
  }
  function cylinder(color: string, at: Point, radius: number, height: number, count = 18, x = 0, y = 0, z = 0) {
    shape(new THREE.CylinderGeometry(radius, radius, height, count), color, at, [x, y, z]);
  }
  function ring(color: string, at: Point, radius: number, thickness: number, rx = 0) {
    shape(new THREE.TorusGeometry(radius, thickness, 5, 23), color, at, [rx, 0, 0]);
  }
  function finish() {
    const geometry = mergeGeometries(pieces);
    pieces.forEach(part => part.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  }
  return { shape, box, cylinder, ring, finish };
}

function roundFace(width: number, height: number, depth: number, radius: number, chamfer: number) {
  const x = width / 2 - chamfer, y = height / 2 - chamfer, face = new THREE.Shape();
  face.moveTo(-x + radius, -y);
  face.lineTo(x - radius, -y); face.quadraticCurveTo(x, -y, x, -y + radius);
  face.lineTo(x, y - radius); face.quadraticCurveTo(x, y, x - radius, y);
  face.lineTo(-x + radius, y); face.quadraticCurveTo(-x, y, -x, y - radius);
  face.lineTo(-x, -y + radius); face.quadraticCurveTo(-x, -y, -x + radius, -y);
  return new THREE.ExtrudeGeometry(face, {
    depth: depth - 2 * chamfer, bevelEnabled: true, bevelThickness: chamfer,
    bevelSize: chamfer, bevelSegments: 2, curveSegments: 5,
  }).translate(0, 0, -(depth - 2 * chamfer) / 2);
}

function makeTemperatures(parent: THREE.Group) {
  const surface = document.createElement('canvas');
  surface.width = 300;
  surface.height = 120;
  const canvas = surface.getContext('2d')!;
  const map = new THREE.CanvasTexture(surface);
  map.colorSpace = THREE.SRGBColorSpace;
  const signs = [[-.75, 5.759, .914], [-.75, 3.729, .914]];
  const decals = signs.map(([x, y, z], index) => {
    const plane = new THREE.PlaneGeometry(.82, .159).translate(x, y, z);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) + 1 - index) / 2);
    return plane;
  });
  const text = new THREE.Mesh(mergeGeometries(decals), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
  decals.forEach(plane => plane.dispose());
  parent.add(text);

  let previous = '';
  function update(freezer: number, fridge: number) {
    const lines = ['冷冻   ' + freezer.toFixed(0) + ' °C', '冷藏   ' + fridge.toFixed(1) + ' °C'];
    if (previous === lines.join()) return;
    previous = lines.join();
    canvas.clearRect(0, 0, 300, 120);
    canvas.textAlign = 'center';
    canvas.textBaseline = 'middle';
    lines.forEach((label, index) => {
      canvas.fillStyle = index ? '#537f77' : '#476f86';
      canvas.beginPath(); canvas.roundRect(1, index * 60 + 1, 298, 58, 8); canvas.fill();
      canvas.fillStyle = '#f2f2e7';
      canvas.font = '600 37px system-ui, sans-serif';
      canvas.fillText(label.replace('-', '−'), 150, index * 60 + 33);
    });
    map.needsUpdate = true;
  }
  return { update, text };
}

function line(points: readonly Point[]) {
  return new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)), false, 'centripetal');
}

/** Continuous return bends, with long horizontal runs between each pair. */
function serpentine(z: number, startY: number, runs: number, pitch: number, edge: number, firstSide: number) {
  const points: Point[] = [];
  for (let n = 0; n < runs; n++) {
    const side = n % 2 ? -firstSide : firstSide;
    const y = startY + n * pitch;
    points.push([side * edge, y, z], [0, y, z], [-side * edge, y, z]);
    if (n + 1 < runs) points.push([-side * (edge + pitch * .33), y + pitch * .16, z], [-side * (edge + pitch * .43), y + pitch * .50, z], [-side * (edge + pitch * .33), y + pitch * .84, z]);
  }
  return points;
}

export function createFridgeGeometry() {
  const root = new THREE.Group();
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .63, metalness: .13 });
  const solid = batch(root, painted);
  for (const x of [-1.05, 1.05]) {
    for (const z of [-.77, .73]) solid.cylinder(ink, [x, .14, z], .18, .18, 14);
  }
  solid.shape(roundFace(2.87, .47, .47, .13, .048), '#a3aea5', [0, .455, .875]);
  solid.box('#788b80', [0, .307, -.043], [2.78, .16, 1.96]);
  for (const x of [-1.346, 1.346]) solid.box(shellEdge, [x, .471, -.113], [.184, .467, 1.95]);
  solid.box('#70857c', [0, .682, .953], [2.62, .068, .055]);
  for (let i = 0; i < 14; i++) solid.box(ink, [-1.10 + i * .16, .476, 1.107], [.075, .038, .037]);
  for (const x of [-1.293, 1.293]) {
    solid.box('#b7c4b9', [x, 3.426, -.908], [.142, 5.44, .203]);
    solid.box('#b8c0b5', [x, 3.43, .938], [.178, 5.43, .174]);
    solid.box(ivory, [x, 3.43, 1.041], [.148, 5.41, .035]);
    for (const y of [1.12, 1.23, 1.36, 1.51, 2.01, 2.15, 2.31, 2.53, 2.67, 2.75, 3.45, 3.57, 3.71, 4.33, 4.53, 4.63, 4.84, 5.12, 5.26, 5.86]) {
      const offset = Math.sin(y * 9) * .037;
      solid.cylinder('#bcaa88', [x + offset, y, 1.061], .011 + (Math.cos(y * 20) + 1) * .003, .005, 6, Math.PI / 2);
    }
    for (const y of [.809, 2.11, 3.36, 4.068, 5.474, 6.012]) {
      solid.box(shellEdge, [x, y, .10], [.194, .051, 1.822]);
    }
  }
  for (const y of [.785, 4.047, 6.069]) {
    solid.box(pearl, [0, y, -.011], [2.72, y > 5 ? .17 : .13, 1.957]);
    solid.box(ivory, [0, y, .985], [2.642, .095, .045]);
    solid.box(steel, [0, y - .066, .886], [2.53, .027, .066]);
  }

  const shelves = batch(root, new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: .09, roughness: .38, transparent: true, opacity: .46, depthWrite: false,
  }));
  for (const y of [1.58, 2.42, 3.30, 5.01]) {
    shelves.box('#a7c5b9', [0, y, .08], [2.48, .047, 1.49]);
    solid.box(rack, [0, y, .843], [2.50, .069, .069]);
    solid.box('#d2ddd0', [0, y + .012, .879], [2.41, .030, .016]);
  }
  shelves.box('#7aa6a2', [0, 1.175, .750], [2.402, .600, .060]);
  shelves.box('#89b0a7', [0, .887, .05], [2.43, .064, 1.47]);
  for (const x of [-1.179, 1.179]) shelves.box('#83a8a0', [x, 1.18, .01], [.060, .564, 1.47]);
  solid.box('#5f8a86', [0, 1.355, .8], [.61, .080, .076]);
  solid.box('#bccbc1', [0, 1.364, .851], [.51, .040, .034]);
  shelves.finish();

  // The sliced side keeps the thickness of the insulation legible.
  const backs = batch(root, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .66, transparent: true, opacity: .42, depthWrite: false,
  }));
  backs.box(liner, [0, 3.443, -.955], [2.59, 5.18, .074]);
  backs.box(liner, [-1.228, 3.429, -.007], [.049, 5.18, 1.852]);
  backs.box(liner, [1.228, 3.429, -.007], [.049, 5.18, 1.852]);
  const innerLiner = backs.finish();

  const housingMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .12, roughness: .57 });
  const cabinet = batch(root, housingMaterial);
  cabinet.shape(roundFace(2.87, 5.58, .158, .187, .045), '#b8bdb0', [0, 3.428, -.994]);
  for (const x of [-1.390, 1.390]) cabinet.box(pearl, [x, 3.443, -.031], [.160, 5.491, 2.13]);
  cabinet.shape(roundFace(2.86, 2.15, .16, .108, .034), enamel, [0, 6.17, -.027], [Math.PI / 2, 0, 0]);
  cabinet.shape(roundFace(2.73, .47, .13, .107, .032), '#a1aa9e', [0, .499, -1.047]);
  for (let i = 0; i < 13; i++) cabinet.box('#6b776e', [-1.057 + i * .176, .488, -1.127], [.097, .041, .022]);
  const shell = cabinet.finish();

  const doorPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .49, metalness: .19 });
  function makeDoor(bottom: number, top: number) {
    const midpoint = (bottom + top) / 2, tall = top - bottom;
    const group = new THREE.Group();
    group.position.set(1.385, midpoint, 1.067);
    root.add(group);
    const outer = batch(group, doorPaint), border = batch(group, painted);
    outer.shape(roundFace(2.816, tall, .208, .111, .043), enamel, [-1.385, 0, .131]);
    outer.shape(roundFace(2.719, tall - .121, .086, .097, .019), pearl, [-1.385, 0, .239]);
    outer.box(shellShade, [-1.385, -tall * .5 + .099, .233], [2.695, .036, .081]);
    outer.finish();
    for (const x of [-2.682, -.091]) {
      border.box('#465854', [x, 0, .029], [.072, tall - .186, .065]);
      border.box('#768782', [x - .012, 0, -.011], [.030, tall - .206, .021]);
    }
    for (const y of [-(tall * .5 - .108), tall * .5 - .108]) border.box('#465854', [-1.385, y, .029], [2.566, .073, .065]);
    for (const y of [-tall * .5 + .166, tall * .5 - .141]) border.box('#bec8bb', [-1.385, y, .03], [2.44, .051, .037]);
    const handle = tall < 2.2 ? -.49 : .749;
    for (const offset of [-.294, .294]) border.box(steel, [-2.468, handle + offset, .306], [.140, .121, .118]);
    border.shape(roundFace(.126, .719, .111, .036, .019), '#8a9994', [-2.468, handle, .383]);
    border.box('#bfcbbe', [-2.48, handle, .44], [.033, .576, .012]);
    border.finish();
    return group;
  }
  const freezerDoor = makeDoor(4.119, 6.115);
  const fridgeDoor = makeDoor(.753, 4.014);

  const coldDetails = batch(root, painted);
  coldDetails.shape(roundFace(1.929, .223, .108, .052, .017), '#9bb6b5', [0, 5.821, -.749]);
  for (let n = 0; n < 13; n++) coldDetails.box(blue, [-.81 + n * .133, 5.82, -.687], [.082, .048, .031]);
  for (const x of [-1, 1]) {
    for (const y of [1.58, 2.42, 3.29]) coldDetails.box('#b4c0b3', [x * 1.222, y - .055, 0], [.203, .067, 1.51]);
  }
  // Restricted colors and positions keep groceries subordinate to the cutaway.
  for (const x of [-.73, -.409, .075]) {
    coldDetails.cylinder(x < -.5 ? '#759b9d' : '#c4c4a2', [x, 3.51, -.295], .13, .400, 18);
    coldDetails.cylinder(mint, [x, 3.744, -.295], .115, .075, 18);
  }
  for (const x of [.48, .80]) {
    coldDetails.cylinder('#d4c3a8', [x, 1.747, .005], .142, .299, 15);
    coldDetails.cylinder('#a99678', [x, 1.901, .005], .150, .043, 15);
  }
  coldDetails.box('#a2bbbd', [.71, 5.22, .014], [.77, .382, .641]);
  coldDetails.box('#c3d2c6', [.71, 5.433, .014], [.795, .052, .664]);
  coldDetails.box('#8aa9aa', [.719, 5.297, .353], [.218, .067, .022]);
  coldDetails.finish();
  const temperatures = makeTemperatures(root);

  const steamMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .49, toneMapped: false });
  const soup = new THREE.Group();
  soup.position.set(.13, 2.449, .22);
  const food = batch(soup, painted);
  food.shape(new THREE.CylinderGeometry(.476, .396, .345, 28), '#a76e57', [0, .177, 0]);
  food.ring('#c99f75', [0, .353, 0], .467, .030, Math.PI / 2);
  food.cylinder('#cba486', [0, .373, 0], .439, .050, 24);
  food.cylinder(ink, [0, .425, 0], .106, .080, 18);
  for (const x of [-.514, .514]) {
    food.box('#705b4e', [x, .273, 0], [.15, .064, .291]);
    food.box('#93786a', [x, .305, 0], [.113, .021, .237]);
  }
  food.finish();
  const steam = batch(soup, steamMaterial);
  for (const x of [-.23, .015, .24]) {
    const ribbon = line([[x, .498, -.06], [x - .069, .604, -.053], [x + .041, .731, -.076], [x - .039, .858, -.088]]);
    steam.shape(new THREE.TubeGeometry(ribbon, 20, .012, 6, false), '#e7d5b6', [0, 0, 0]);
  }
  steam.finish();
  root.add(soup);

  const hardware = batch(root, painted);
  hardware.box('#697b70', [0, .335, -.856], [2.51, .100, .656]);
  hardware.box(ink, [.58, .375, -.707], [.94, .104, .683]);
  for (const x of [.245, .898]) hardware.cylinder('#87958c', [x, .398, -.786], .087, .09, 16);
  hardware.shape(new THREE.CapsuleGeometry(.356, .12, 5, 20), '#354345', [.570, .705, -.740]);
  hardware.ring('#495b5d', [.570, .665, -.741], .358, .028, Math.PI / 2);
  hardware.ring('#627373', [.569, .833, -.74], .286, .018, Math.PI / 2);
  hardware.box('#566565', [.578, .794, -1.089], [.37, .255, .135]);
  hardware.box('#8d9a91', [.578, .845, -1.167], [.252, .073, .040]);
  hardware.cylinder('#a58055', [.246, .632, -.982], .102, .184, 16, Math.PI / 2, 0, 0);
  hardware.cylinder(copper, [.895, .683, -.995], .082, .177, 16, Math.PI / 2, 0, 0);
  hardware.shape(new THREE.CapsuleGeometry(.17, .22, 4, 14), '#838d84', [-.509, .575, -.823], [0, 0, .201]);
  hardware.box('#ae996e', [-.50, .67, -.932], [.125, .105, .079]);
  for (let i = 0; i < 5; i++) hardware.ring(copper, [.570, .768 + i * .039, -1.176], .096, .013);
  for (let i = 0; i < 4; i++) hardware.box('#b7c1b0', [-.797 + i * .125, .468, -.971], [.055, .193, .050]);
  const compressor = hardware.finish();

  // A cutaway wall leaves the affected coil in view.
  const wall = new THREE.Group();
  const wallFill = batch(wall, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .86, transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false,
  }));
  wallFill.shape(roundFace(3.32, 5.907, .16, .174, .034), '#c4a591', [-.024, 3.104, -1.310]);
  wallFill.finish();
  const wallEdge = batch(wall, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .64, toneMapped: false }));
  for (const x of [-1.685, 1.639]) wallEdge.box('#c6a893', [x, 3.104, -1.326], [.071, 5.79, .03]);
  for (const y of [1.008, 2.35, 3.69, 5.05, 6.05]) wallEdge.box('#c6a893', [-.025, y, -1.326], [3.31, .026, .03]);
  wallEdge.finish();
  root.add(wall);

  const radiator = batch(root, painted);
  for (const x of [-1.063, 1.064]) {
    radiator.box('#63776d', [x, 3.362, -1.078], [.089, 4.86, .085]);
    for (const y of [1.015, 2.31, 3.47, 4.62, 5.59]) radiator.box('#949b89', [x, y, -1.108], [.151, .092, .043]);
  }
  for (let i = 0; i < 7; i++) radiator.box('#ad9d7c', [-.861 + i * .287, 3.37, -1.132], [.028, 4.44, .037]);
  radiator.finish();
  solid.finish();

  const evaporator = serpentine(-.758, 4.308, 6, .224, .951, 1);
  const condenser = serpentine(-1.169, 1.086, 10, .493, .942, 1);
  const phases: { id: Phase; points: Point[]; width: number; samples: number; color: string; next: string; bead: string; beadNext: string }[] = [
    { id: 'evaporator', points: evaporator, width: .037, samples: 100, color: '#4798b5', next: '#2e7f85', bead: '#a9e2e9', beadNext: '#62cac2' },
    { id: 'compressor', points: [
      evaporator.at(-1)!, [1.132, 5.428, -.735], [1.171, 4.82, -.747], [1.155, 3.94, -.768],
      [1.152, 1.163, -.861], [1.057, .746, -.921], [.462, .666, -1.096], [.351, .638, -1.141],
      [.632, .510, -1.154], [.917, .568, -1.148], [1.031, .814, -1.166], condenser[0],
    ], width: .05, samples: 61, color: '#53898c', next: '#bd6047', bead: '#62cac2', beadNext: '#f18059' },
    { id: 'condenser', points: condenser, width: .043, samples: 124, color: '#bf563c', next: '#b07f3a', bead: '#f18059', beadNext: '#f0cc83' },
    { id: 'capillary', points: [
      condenser.at(-1)!, [1.111, 5.524, -1.163], [1.164, 5.666, -1.075], [1.105, 5.738, -.915],
      [.993, 5.694, -.789], [.961, 5.525, -.716], [.966, 4.87, -.712], [1.089, 4.528, -.714], evaporator[0],
    ], width: .022, samples: 41, color: '#b18c42', next: '#58a5bd', bead: '#f0cc83', beadNext: '#a9e2e9' },
  ];
  const pipes = phases.map(phase => {
    const curve = line(phase.points);
    const geometry = new THREE.TubeGeometry(curve, phase.samples, phase.width, 7, false);
    const from = new THREE.Color(phase.color), to = new THREE.Color(phase.next), rgb = new THREE.Color();
    const tint = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < tint.length / 3; i++) {
      // Near the compressor outlet the gas changes from teal to hot orange-red.
      const t = Math.floor(i / 8) / phase.samples;
      rgb.copy(from).lerp(to, phase.id === 'compressor' ? Math.max(0, (t - .74) / .26) : t);
      tint.set([rgb.r, rgb.g, rgb.b], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .30, emissive: '#b5654c', emissiveIntensity: 0 }));
    root.add(mesh);
    return { id: phase.id, curve, mesh, length: curve.getLength(), from: new THREE.Color(phase.bead), to: new THREE.Color(phase.beadNext) };
  });

  const powerCord = batch(root, painted);
  const cord = line([[.615, .486, -.991], [.731, .375, -1.205], [.806, .182, -1.34], [1.436, .118, -1.43], [1.724, .13, -1.318]]);
  powerCord.shape(new THREE.TubeGeometry(cord, 30, .043, 7, false), '#4a5452', [0, 0, 0]);
  powerCord.shape(roundFace(.251, .190, .147, .054, .026), '#737260', [1.798, .124, -1.28], [.17, .20, .02]);
  for (const z of [-1.32, -1.24]) powerCord.box('#a49b7c', [1.973, .118, z], [.182, .039, .037]);
  powerCord.finish();

  const parts: { id: FridgePartId; at: Point; size: Point }[] = [
    { id: 'evaporator-coil', at: [0, 4.926, -.717], size: [2.10, 1.33, .17] },
    { id: 'compressor-unit', at: [.48, .638, -.813], size: [1.257, .669, .816] },
    { id: 'condenser-grid', at: [0, 3.309, -1.170], size: [2.32, 4.58, .144] },
    { id: 'foam-and-gasket', at: [1.294, 3.095, 1.080], size: [.217, 2.69, .233] },
    { id: 'foam-and-gasket', at: [-1.312, 3.0, 1.081], size: [.220, 2.72, .239] },
  ];
  return { root, innerLiner, housingMaterial, shell, doorPaint, freezerDoor, fridgeDoor, compressor, soup, wall, pipes, parts, temperatures };
}
