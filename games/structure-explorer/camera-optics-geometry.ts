import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type CameraPartId = 'convex-lens-group' | 'aperture-iris' | 'shutter-and-cmos' | 'screen-and-processor';
export type Point = readonly [number, number, number];
export const axisY = 1.47;
export const sensorX = 2.343;
export const irisX = 1.151;
export const shutterX = 1.983;
export const capX = -.959;

export type PaintPhoto = (
  context: CanvasRenderingContext2D, width: number, height: number,
  state: { defocusBlurPx: number; motionBlurPx: number; sensorLightPct: number; exposureStatus: string },
  inverted: boolean, rotorAngle?: number,
) => void;

const slate = '#55636a', deep = '#303d45', pale = '#a6b3b0', nickel = '#c0c5b6';
const brass = '#ad835c', copper = '#b17d53', warm = '#b08a69', gray = '#7b8c85';

function batch<M extends THREE.Material>(parent: THREE.Group, material: M) {
  const pieces: THREE.BufferGeometry[] = [];
  function shape(geometry: THREE.BufferGeometry, color: string, at: Point = [0, 0, 0], angles: Point = [0, 0, 0]) {
    if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.getAttribute('position').count }, (_, index) => index));
    const tone = new THREE.Color(color), length = geometry.getAttribute('position').count;
    const tint = new Float32Array(length * 3);
    for (let i = 0; i < length; i++) tint.set([tone.r, tone.g, tone.b], i * 3);
    geometry.rotateX(angles[0]).rotateY(angles[1]).rotateZ(angles[2]).translate(...at);
    geometry.deleteAttribute('uv');
    geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    pieces.push(geometry);
  }
  function box(color: string, at: Point, size: Point, angles?: Point) {
    shape(new THREE.BoxGeometry(...size), color, at, angles);
  }
  function cylinder(color: string, at: Point, r: number, depth: number, segments = 18, angles?: Point) {
    shape(new THREE.CylinderGeometry(r, r, depth, segments), color, at, angles);
  }
  function ring(color: string, at: Point, radius: number, lip: number, radial = 5, segments = 32) {
    shape(new THREE.TorusGeometry(radius, lip, radial, segments), color, at, [0, -Math.PI / 2, 0]);
  }
  function mesh() {
    const geometry = mergeGeometries(pieces);
    pieces.forEach(part => part.dispose());
    const drawable = new THREE.Mesh(geometry, material);
    parent.add(drawable);
    return drawable;
  }
  return { shape, box, cylinder, ring, mesh };
}

function rectangle(width: number, height: number, radius: number) {
  const p = new THREE.Shape(), x = width / 2, y = height / 2;
  p.moveTo(-x + radius, -y);
  p.lineTo(x - radius, -y); p.quadraticCurveTo(x, -y, x, -y + radius);
  p.lineTo(x, y - radius); p.quadraticCurveTo(x, y, x - radius, y);
  p.lineTo(-x + radius, y); p.quadraticCurveTo(-x, y, -x, y - radius);
  p.lineTo(-x, -y + radius); p.quadraticCurveTo(-x, -y, -x + radius, -y);
  return p;
}
function cut(shape: THREE.Shape, depth: number, bevel: number, segments = 5) {
  return new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel, bevelEnabled: bevel > .002, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: segments,
  }).translate(0, 0, -(depth - 2 * bevel) * .5);
}
function panel(width: number, height: number, depth: number, radius: number, bevel = .022) {
  return cut(rectangle(width - 2 * bevel, height - 2 * bevel, radius), depth, bevel);
}
function lensDisc(radius: number, thickness: number) {
  const points: THREE.Vector2[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 8; i++) {
      const ratio = (side < 0 ? i : 8 - i) / 8, r = radius * ratio;
      points.push(new THREE.Vector2(r, side * thickness * (.28 + .72 * Math.sqrt(1 - ratio ** 2))));
    }
  }
  return new THREE.LatheGeometry(points, 28).rotateZ(-Math.PI / 2);
}

function makePhoto(
  parent: THREE.Group, at: Point, width: number, height: number, inverted: boolean, painter: PaintPhoto,
) {
  const canvas = document.createElement('canvas');
  canvas.width = 440;
  canvas.height = 280;
  const ctx = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new THREE.PlaneGeometry(width, height).rotateY(inverted ? -Math.PI / 2 : Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ toneMapped: false, map }));
  mesh.position.set(...at);
  parent.add(mesh);
  const update = (state: Parameters<PaintPhoto>[3], rotorAngle: number) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    painter(ctx, canvas.width, canvas.height, state, inverted, rotorAngle);
    if (inverted) {
      ctx.strokeStyle = 'rgba(37,65,70,.13)';
      ctx.lineWidth = .8;
      ctx.beginPath();
      for (let x = 9; x < canvas.width; x += 13) { ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); }
      for (let y = 9; y < canvas.height; y += 13) { ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); }
      ctx.stroke();
    }
    ctx.restore();
    map.needsUpdate = true;
  };
  return { update, mesh };
}

function mark(parent: THREE.Group) {
  const canvas = document.createElement('canvas');
  canvas.width = 440; canvas.height = 237;
  const ctx = canvas.getContext('2d')!;
  const labels = [
    { text: '50 mm', color: '#cbc6ab', fill: '#5a6769', at: [-.651, 2.083, .554] as Point, w: .373, h: .134 },
    { text: '光 圈', color: '#f0e1c2', fill: '#777f74', at: [1.090, 2.117, .435] as Point, w: .38, h: .127 },
    { text: 'CMOS  倒立实像', color: '#f0e0c2', fill: '#466365', at: [2.305, .906, .476] as Point, w: .81, h: .134 },
  ];
  const planes = labels.map((label, i) => {
    ctx.fillStyle = label.fill; ctx.beginPath(); ctx.roundRect(1, i * 79 + 1, 438, 77, 9); ctx.fill();
    ctx.fillStyle = label.color; ctx.font = '650 56px system-ui,sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label.text, 220, i * 79 + 43, 424);
    const g = new THREE.PlaneGeometry(label.w, label.h);
    const uv = g.getAttribute('uv');
    for (let j = 0; j < uv.count; j++) uv.setY(j, (uv.getY(j) + 2 - i) / 3);
    return g.translate(...label.at);
  });
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  const engraved = new THREE.Mesh(mergeGeometries(planes), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
  planes.forEach(geometry => geometry.dispose());
  parent.add(engraved);
  return engraved;
}

function diaphragm(parent: THREE.Group) {
  const sectors = 6, subdivisions = 10;
  const geometry = new THREE.BufferGeometry();
  const floats = new Float32Array(sectors * (subdivisions + 1) * 2 * 3);
  const positions = new THREE.BufferAttribute(floats, 3).setUsage(THREE.DynamicDrawUsage);
  const indices: number[] = [];
  const colors: number[] = [];
  const palette = ['#5e6a68', '#515e5d', '#60716d', '#52635f', '#67716a', '#54625b'].map(hex => new THREE.Color(hex));
  for (let sector = 0; sector < sectors; sector++) {
    for (let j = 0; j <= subdivisions; j++) {
      const index = (sector * (subdivisions + 1) + j) * 2;
      const tone = palette[sector];
      colors.push(tone.r, tone.g, tone.b, tone.r * .88, tone.g * .88, tone.b * .88);
      if (j < subdivisions) indices.push(index, index + 1, index + 2, index + 1, index + 3, index + 2);
    }
  }
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, vertexColors: true, roughness: .57, metalness: .32,
  }));
  mesh.frustumCulled = false;
  parent.add(mesh);

  let previous = 0;
  const update = (number: number) => {
    if (number === previous) return;
    previous = number;
    const inner = number === 2 ? .496 : number === 4 ? .318 : .171;
    for (let sector = 0; sector < sectors; sector++) {
      for (let j = 0; j <= subdivisions; j++) {
        const ratio = j / subdivisions;
        const a = (sector + ratio) * Math.PI / 3;
        const curving = (.535 - inner) * 1.185;
        const r = inner * (.924 + .076 * Math.cos((ratio - .5) * Math.PI));
        const depth = irisX - sector * .0015;
        const index = (sector * (subdivisions + 1) + j) * 2;
        positions.setXYZ(index, depth, axisY + .658 * Math.cos(a + curving), .658 * Math.sin(a + curving));
        positions.setXYZ(index + 1, depth - .006, axisY + r * Math.cos(a), r * Math.sin(a));
      }
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  update(4);
  return { mesh, update };
}

function landscape(root: THREE.Group, material: THREE.Material) {
  const subject = new THREE.Group(), rotor = new THREE.Group();
  root.add(subject);
  const scenery = batch(subject, material);
  scenery.shape(panel(1.55, 2.28, .153, .155, .039), '#a8ad89', [0, .095, .006], [Math.PI / 2, 0, 0]);
  scenery.shape(panel(1.43, 2.15, .056, .137, .017), '#b5b88d', [.012, .177, .022], [Math.PI / 2, 0, 0]);
  for (const [x, z, size, color] of [[-.28, .43, .39, '#9ca275'], [.28, -.45, .31, '#c6b38a'], [.27, .06, .22, '#8ea38b']] as const) {
    const hill = new THREE.SphereGeometry(1, 16, 10).scale(size, .12, size * .98);
    scenery.shape(hill, color, [x, .220, z]);
  }
  const treeX = -.068, treeZ = .618;
  scenery.shape(new THREE.CylinderGeometry(.046, .076, .713, 11), '#897357', [treeX, .533, treeZ], [0, 0, .03]);
  for (const [x, y, z, r, color] of [[-.095, 1.047, .61, .345, '#688d77'], [.082, .91, .718, .252, '#8ba485'], [.047, 1.235, .603, .237, '#849c7e'], [-.232, .974, .524, .206, '#6d9079']] as const) {
    scenery.shape(new THREE.IcosahedronGeometry(r, 2).scale(.92, 1.18, .92), color, [x, y, z]);
  }

  const houseX = -.09, houseZ = -.227;
  scenery.shape(panel(.62, .583, .586, .051, .024), '#e3ce9d', [houseX, .484, houseZ], [0, Math.PI / 2, 0]);
  const roof = new THREE.Shape();
  roof.moveTo(-.392, 0); roof.lineTo(0, .367); roof.lineTo(.392, 0); roof.closePath();
  scenery.shape(cut(roof, .66, .015, 3), '#a3705c', [houseX, .781, houseZ], [0, Math.PI / 2, 0]);
  scenery.box('#a5715d', [-.193, .986, houseZ - .204], [.132, .286, .115]);
  scenery.box('#b58a71', [-.193, 1.139, houseZ - .204], [.166, .061, .144]);
  for (const x of [-.396, .22]) {
    for (const z of [houseZ - .202, houseZ + .196]) {
      scenery.box('#66897f', [x, .516, z], [.023, .185, .142]);
      scenery.box('#d6c8a2', [x + (x < 0 ? -.013 : .013), .516, z], [.018, .191, .022]);
      scenery.box('#d6c8a2', [x + (x < 0 ? -.013 : .013), .516, z], [.018, .021, .146]);
    }
    scenery.box('#8d7d64', [x, .371, houseZ], [.034, .259, .112]);
  }
  scenery.box('#708b83', [.018, .552, houseZ + .311], [.165, .18, .02]);
  scenery.box('#e1ccaa', [.018, .552, houseZ + .324], [.031, .189, .014]);

  for (const [x, y, z, r] of [[.209, .271, -.633, .101], [.358, .246, -.372, .094], [.311, .242, .879, .08], [-.34, .254, -.84, .10]] as const) {
    scenery.shape(new THREE.IcosahedronGeometry(r, 1), '#849f82', [x, y, z]);
  }
  const towerZ = -.768, towerX = -.504;
  scenery.shape(new THREE.CylinderGeometry(.104, .165, .766, 14), '#a9b6aa', [towerX, .576, towerZ]);
  scenery.shape(new THREE.ConeGeometry(.127, .17, 12), '#6d8989', [towerX, 1.024, towerZ]);
  scenery.cylinder('#667e7d', [towerX - .106, .919, towerZ], .064, .176, 13, [0, 0, -Math.PI / 2]);
  scenery.box('#72918c', [towerX + .128, .526, towerZ], [.028, .119, .069]);
  scenery.mesh();
  rotor.position.set(towerX - .206, .919, towerZ);
  subject.add(rotor);
  const sails = batch(rotor, material);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + .18;
    const y = Math.cos(a), z = Math.sin(a);
    sails.box('#718887', [.016, y * .203, z * .203], [.045, .375, .028], [a, 0, 0]);
    sails.box('#bbc7ae', [.03, y * .264 - z * .026, z * .264 + y * .026], [.028, .260, .108], [a + .08, 0, 0]);
    sails.box('#8da29c', [.046, y * .337, z * .337], [.015, .026, .092], [a, 0, 0]);
  }
  sails.cylinder(brass, [.053, 0, 0], .066, .05, 13, [0, 0, -Math.PI / 2]);
  sails.mesh();
  return { subject, rotor };
}

export function createCameraGeometry(painter: PaintPhoto) {
  const root = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .49, metalness: .29 });
  const subjectMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, metalness: .015 });
  const housingPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .57, metalness: .25 });
  const xAxis: Point = [0, 0, -Math.PI / 2], front: Point = [0, -Math.PI / 2, 0], rear: Point = [0, Math.PI / 2, 0];
  const chassis = batch(root, metal), housing = batch(root, housingPaint);
  housing.shape(panel(2.851, 1.965, 1.144, .201, .046), slate, [2.140, 1.446, 0], front);
  const lensPanel = rectangle(2.70, 1.76, .141);
  const opening = new THREE.Path(); opening.absarc(0, .022, .775, Math.PI * 2, 0, true); lensPanel.holes.push(opening);
  housing.shape(cut(lensPanel, .118, .031, 9), '#59686d', [1.585, 1.455, 0], front);
  housing.shape(panel(.455, 1.57, .381, .117, .046), '#49565a', [1.505, 1.377, -1.286], front);
  housing.shape(panel(.464, 1.531, .166, .105, .030), '#3d4a4d', [1.281, 1.377, -1.275], front);
  for (let i = 0; i < 15; i++) housing.box(i % 2 ? '#576567' : '#536065', [1.193, .738 + i * .092, -1.275], [.027, .022, .316]);
  for (const y of [.565, 2.301]) housing.shape(panel(2.808, 1.051, .113, .125, .027), '#8f9d99', [2.146, y, .015], [Math.PI / 2, Math.PI / 2, 0]);
  const hump = new THREE.Shape();
  hump.moveTo(-.514, -.142); hump.lineTo(-.337, .172); hump.quadraticCurveTo(-.281, .246, -.162, .246);
  hump.lineTo(.167, .246); hump.quadraticCurveTo(.273, .247, .333, .163); hump.lineTo(.504, -.142); hump.closePath();
  housing.shape(cut(hump, .734, .041, 6), '#58666b', [2.148, 2.432, .033], front);

  chassis.ring('#a4b4ac', [1.479, axisY, 0], .831, .041, 5, 37);
  chassis.ring('#455b5f', [1.456, axisY, 0], .760, .039, 5, 35);
  chassis.box('#70817e', [2.137, .510, .018], [1.067, .112, 2.592]);
  for (const z of [-.61, .61]) {
    chassis.box('#727c75', [2.165, .244, z], [.51, .442, .237]);
    chassis.shape(panel(.649, .383, .089, .074), '#a7a890', [2.148, .060, z], [Math.PI / 2, 0, 0]);
  }
  for (const z of [-1.183, 1.183]) {
    chassis.box('#586c6b', [2.16, .625, z], [1.036, .136, .154]);
    chassis.box('#657977', [2.137, 2.218, z], [.957, .102, .099]);
    chassis.ring('#a8b5a7', [2.65, 2.198, z], .052, .018, 4, 10);
    chassis.cylinder('#79887d', [2.667, 2.199, z], .045, .031, 11, xAxis);
  }
  chassis.box('#9aa59b', [2.134, 2.687, .037], [.399, .037, .43]);
  for (const z of [-.169, .242]) chassis.box('#637571', [2.129, 2.715, z], [.37, .035, .046]);
  chassis.cylinder('#5e706d', [1.835, 2.382, -1.057], .218, .135, 23);
  chassis.cylinder('#adb6a6', [1.835, 2.453, -1.057], .186, .032, 23);
  for (let i = 0; i < 21; i++) {
    const a = i * 2 * Math.PI / 21;
    chassis.box('#8c9d91', [1.835 + .215 * Math.cos(a), 2.428, -1.057 + .215 * Math.sin(a)], [.019, .049, .027], [0, -a, 0]);
  }
  chassis.cylinder('#b8bba8', [1.585, 2.345, -1.354], .123, .083, 18);
  chassis.cylinder('#708982', [2.253, 2.379, .937], .144, .088, 21);

  chassis.mesh();

  const barrel = batch(root, housingPaint);
  for (const [x, r, length] of [[.198, .825, 1.373], [-.655, .822, .482], [1.037, .773, .526]] as const) {
    const skin = new THREE.CylinderGeometry(r, r, length, 42, 1, true);
    barrel.shape(skin, '#526367', [x, axisY, 0], xAxis);
  }
  for (const [x, r] of [[-.867, .811], [-.715, .828], [.511, .830], [.826, .796], [1.268, .765]] as const) {
    barrel.ring('#81958e', [x, axisY, 0], r, .025, 5, 37);
  }
  for (let i = 0; i < 50; i++) {
    const a = i * 2 * Math.PI / 50;
    barrel.box(i % 2 ? '#506264' : '#697b78', [.129, axisY + .837 * Math.cos(a), .837 * Math.sin(a)], [.552, .023, .044], [a, 0, 0]);
  }
  barrel.ring('#a88462', [-.798, axisY, 0], .817, .021, 5, 42);
  const outer = [housing.mesh(), barrel.mesh()];

  const fixedLens = batch(root, metal);
  fixedLens.ring('#324d50', [-.869, axisY, 0], .719, .079, 6, 38);
  fixedLens.ring('#aab7a5', [-.879, axisY, 0], .687, .024, 5, 38);
  fixedLens.ring('#839b91', [1.305, axisY, 0], .668, .049, 5, 35);
  fixedLens.ring('#80968e', [irisX + .035, axisY, 0], .664, .037, 5, 35);
  fixedLens.ring(brass, [irisX - .027, axisY, 0], .653, .025, 5, 35);
  for (const z of [-.494, .494]) {
    fixedLens.box('#708680', [.234, axisY - .425, z], [1.385, .103, .116]);
    fixedLens.box('#96aaa0', [.233, axisY + .425, z], [1.361, .069, .068]);
  }
  fixedLens.mesh();

  const focus = new THREE.Group();
  root.add(focus);
  const lensParts = batch(focus, metal);
  for (const [x, r] of [[-.283, .613], [.076, .585], [.435, .564]] as const) {
    lensParts.ring('#657e7c', [x, axisY, 0], r, .042, 5, 32);
    lensParts.ring('#acb8a5', [x - .029, axisY, 0], r - .024, .017, 4, 29);
  }
  for (let j = 0; j < 7; j++) lensParts.ring(j % 2 ? '#ac714c' : copper, [.65 + j * .032, axisY, 0], .619, .014, 4, 20);
  for (const [y, z] of [[1.030, .443], [1.891, .443], [1.030, -.443], [1.891, -.443]] as const) {
    lensParts.box('#728e8a', [.760, y, z], [.222, .121, .168]);
  }
  lensParts.mesh();
  const optics: THREE.Mesh<THREE.LatheGeometry, THREE.MeshPhysicalMaterial>[] = [];
  for (const [parent, x, r, thick, color] of [
    [root, -.828, .670, .075, '#81a7ac'], [focus, -.283, .583, .148, '#81a6b4'],
    [focus, .077, .559, .118, '#a7c7c4'], [focus, .436, .532, .089, '#6f9eaa'],
  ] as const) {
    const pane = new THREE.Mesh(lensDisc(r, thick), new THREE.MeshPhysicalMaterial({
      color, metalness: .16, roughness: .21, transparent: true, opacity: .29, depthWrite: false,
    }));
    pane.position.set(x, axisY, 0);
    parent.add(pane); optics.push(pane);
  }

  const iris = diaphragm(root);
  const mechanism = batch(root, metal);
  const carrier = rectangle(1.714, 1.167, .071);
  const window = new THREE.Path();
  window.moveTo(-.739, -.486); window.lineTo(-.739, .486); window.lineTo(.739, .486); window.lineTo(.739, -.486); window.closePath();
  carrier.holes.push(window);
  mechanism.shape(cut(carrier, .092, .014, 4), '#82948a', [shutterX, axisY, 0], front);
  for (const z of [-.807, .807]) mechanism.box('#4d6261', [shutterX - .036, axisY, z], [.161, .978, .08]);
  mechanism.shape(panel(1.759, 1.159, .137, .067), '#557571', [sensorX + .065, axisY, 0], front);
  mechanism.shape(panel(1.562, 1.026, .028, .04, .008), '#a28559', [sensorX - .015, axisY, 0], front);
  for (const z of [-.839, .839]) for (let i = 0; i < 9; i++) mechanism.box(brass, [sensorX - .002, 1.11 + i * .085, z], [.032, .038, .041]);
  mechanism.shape(panel(2.006, 1.402, .083, .077), '#658077', [2.506, 1.459, -.105], rear);
  mechanism.shape(panel(.446, .372, .087, .045), '#405958', [2.520, 1.225, -.654], rear);
  for (const z of [-.974, -.423, -.102, .092, .323]) mechanism.box(copper, [2.562, 1.776, z], [.062, .034, .129]);
  for (const y of [1.176, 1.297, 1.407]) mechanism.box('#a3b4a0', [2.566, y, .618], [.058, .068, .244]);
  mechanism.mesh();

  const curtains = [1, -1].map(sign => {
    const group = new THREE.Group();
    group.position.set(shutterX - .048, axisY + sign * .572, 0);
    root.add(group);
    const blades = batch(group, metal);
    blades.box('#405459', [0, 0, 0], [.053, .470, 1.496]);
    for (let j = 0; j < 7; j++) blades.box(j % 2 ? '#516565' : '#596f6d', [-.03, -.195 + j * .065, 0], [.016, .011, 1.46]);
    blades.mesh();
    return group;
  });
  const back = batch(root, metal);
  back.shape(panel(2.213, 1.412, .128, .072), '#3f5258', [2.738, 1.412, .113], rear);
  back.shape(panel(2.100, 1.298, .038, .067, .010), '#879b92', [2.806, 1.412, .113], rear);
  for (const y of [1.154, 1.483, 1.818]) back.cylinder('#7f9288', [2.796, y, -1.126], .07, .06, 16, xAxis);
  back.cylinder('#657e79', [2.793, 1.462, 1.295], .151, .066, 18, xAxis);
  back.cylinder('#9ead9e', [2.829, 1.462, 1.295], .117, .043, 17, xAxis);
  back.box('#344c55', [2.621, 2.479, .034], [.149, .241, .582]);
  back.box('#869d93', [2.705, 2.483, .034], [.037, .145, .359]);
  back.mesh();
  const sensorPhoto = makePhoto(root, [sensorX - .035, axisY, 0], 1.441, .908, true, painter);
  const screenPhoto = makePhoto(root, [2.831, 1.410, .113], 1.996, 1.240, false, painter);
  const engraving = mark(root);

  const cap = new THREE.Group();
  root.add(cap);
  const cover = batch(cap, metal);
  cover.cylinder('#475758', [capX, axisY, 0], .825, .117, 45, xAxis);
  cover.ring('#5a706c', [capX - .067, axisY, 0], .722, .027, 5, 39);
  for (const z of [-.314, .314]) {
    cover.shape(panel(.165, .260, .058, .044), '#72857b', [capX - .067, axisY, z], front);
  }
  cover.box('#7c8f81', [capX - .066, axisY + .045, 0], [.014, .035, .345]);
  cover.mesh();

  const { subject, rotor } = landscape(root, subjectMaterial);
  const parts: { id: CameraPartId; at: Point; size: Point }[] = [
    { id: 'convex-lens-group', at: [.091, axisY, 0], size: [1.21, 1.47, 1.47] },
    { id: 'aperture-iris', at: [irisX, axisY, 0], size: [.183, 1.383, 1.383] },
    { id: 'shutter-and-cmos', at: [2.170, axisY, 0], size: [.45, 1.178, 1.791] },
    { id: 'screen-and-processor', at: [2.744, 1.412, .113], size: [.269, 1.422, 2.250] },
  ];
  return { root, outer, housingPaint, optics, focus, iris, curtains, screenPhoto, sensorPhoto, engraving, cap, subject, rotor, parts };
}
