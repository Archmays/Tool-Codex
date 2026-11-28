import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type WashingPartId = 'drum-and-lifters' | 'air-tube-and-valve' | 'counterweight-and-springs' | 'door-lock-and-pump';
export type Point = readonly [number, number, number];
export const drumCenterY = 1.888;

const porcelain = '#d8ded5', ice = '#9bbfc0', shade = '#90a09c', dark = '#425760', steel = '#899d9d';
const bright = '#c9cfbf', nickel = '#aab8b5', rubber = '#536968', copper = '#a96d4d';
const concrete = '#938b7d', mineral = '#b2a89a', amber = '#b9976d';

function batch<M extends THREE.Material>(parent: THREE.Group, material: M) {
  const list: THREE.BufferGeometry[] = [];
  function shape(geo: THREE.BufferGeometry, color: string, at: Point = [0, 0, 0], angles: Point = [0, 0, 0]) {
    if (!geo.index) geo.setIndex(Array.from({ length: geo.getAttribute('position').count }, (_, index) => index));
    const tint = new THREE.Color(color);
    const count = geo.getAttribute('position').count;
    const rgb = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.set([tint.r, tint.g, tint.b], i * 3);
    geo.rotateX(angles[0]).rotateY(angles[1]).rotateZ(angles[2]).translate(...at);
    geo.deleteAttribute('uv');
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    list.push(geo);
  }
  function box(color: string, at: Point, size: Point, angle = 0) {
    shape(new THREE.BoxGeometry(...size), color, at, [0, 0, angle]);
  }
  function cylinder(color: string, at: Point, r: number, depth: number, segments = 18, rx = 0, rz = 0) {
    shape(new THREE.CylinderGeometry(r, r, depth, segments), color, at, [rx, 0, rz]);
  }
  function ring(color: string, at: Point, r: number, radius: number, radial = 6, count = 36) {
    shape(new THREE.TorusGeometry(r, radius, radial, count), color, at);
  }
  function finish() {
    const geometry = mergeGeometries(list);
    list.forEach(part => part.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  }
  return { shape, box, cylinder, ring, finish };
}

function rectangle(width: number, height: number, corner: number) {
  const face = new THREE.Shape(), x = width / 2, y = height / 2;
  face.moveTo(-x + corner, -y);
  face.lineTo(x - corner, -y); face.quadraticCurveTo(x, -y, x, -y + corner);
  face.lineTo(x, y - corner); face.quadraticCurveTo(x, y, x - corner, y);
  face.lineTo(-x + corner, y); face.quadraticCurveTo(-x, y, -x, y - corner);
  face.lineTo(-x, -y + corner); face.quadraticCurveTo(-x, -y, -x + corner, -y);
  return face;
}
function press(shape: THREE.Shape, depth: number, bevel: number, curves = 6) {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: curves })
    .translate(0, 0, -depth / 2);
}
function roundPanel(width: number, height: number, depth: number, corner: number, bevel = .023) {
  return press(rectangle(width - 2 * bevel, height - 2 * bevel, corner), depth - 2 * bevel, bevel, 4);
}
function path(points: readonly Point[]) {
  return new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)), false, 'centripetal');
}
function pipe(curve: THREE.Curve<THREE.Vector3>, r: number, samples: number, sides = 7) {
  return new THREE.TubeGeometry(curve, samples, r, sides, false);
}
function annular(r: number, inner: number, from: number, to: number) {
  const shape = new THREE.Shape();
  shape.moveTo(r * Math.cos(from), r * Math.sin(from));
  shape.absarc(0, 0, r, from, to, false);
  shape.lineTo(inner * Math.cos(to), inner * Math.sin(to));
  shape.absarc(0, 0, inner, to, from, true);
  shape.closePath();
  return shape;
}

function makeSteelMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const filter = ctx.createLinearGradient(0, 0, 0, 400);
  filter.addColorStop(0, '#7b979c'); filter.addColorStop(.17, '#a3babc');
  filter.addColorStop(.41, '#c8d5cf'); filter.addColorStop(.64, '#adbfbe');
  filter.addColorStop(.83, '#879d9f'); filter.addColorStop(1, '#6a878e');
  ctx.fillStyle = filter; ctx.fillRect(0, 0, 1024, 400);
  for (let y = 0; y < 400; y += 4) {
    ctx.fillStyle = y % 12 ? 'rgba(249,248,226,.072)' : 'rgba(49,73,78,.16)';
    ctx.fillRect(0, y, 1024, 1);
  }
  for (let row = 0; row < 14; row++) for (let column = 0; column < 58; column++) {
    const x = (column + (row % 2 ? .62 : .22)) * (1024 / 58), y = 27 + 26.55 * row;
    ctx.fillStyle = '#607c81'; ctx.beginPath(); ctx.ellipse(x, y, 4.75, 6.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d8e3d7'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(x, y + .72, 4.48, 5.86, 0, .25, Math.PI - .25); ctx.stroke();
    ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.ellipse(x, y, 2.28, 3.64, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = THREE.RepeatWrapping;
  return map;
}

function makeWater(parent: THREE.Group) {
  const count = 34, radius = 1.105, front = 1.077, rear = -.978;
  const arc = new Float32Array((count + 1) * 2 * 3);
  const position = new THREE.BufferAttribute(arc, 3).setUsage(THREE.DynamicDrawUsage);
  const indices: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', position);
  hull.setIndex(indices);
  hull.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(arc.length), 3));
  const side = new THREE.Mesh(hull, new THREE.MeshStandardMaterial({
    color: '#6aaeb7', roughness: .31, transparent: true, opacity: .36, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  const faceGeometry = new THREE.BufferGeometry();
  const faceVertices = new THREE.BufferAttribute(new Float32Array((count + 2) * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const faceIndices: number[] = [];
  for (let i = 0; i < count; i++) faceIndices.push(0, i + 1, i + 2);
  faceGeometry.setAttribute('position', faceVertices);
  faceGeometry.setIndex(faceIndices);
  const face = new THREE.Mesh(faceGeometry, new THREE.MeshBasicMaterial({
    color: '#67a8b4', transparent: true, opacity: .31, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }));
  const flat = new THREE.Mesh(new THREE.PlaneGeometry(2, front - rear).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
    color: '#81bec7', roughness: .37, transparent: true, opacity: .44, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  const line = new THREE.Mesh(new THREE.BoxGeometry(2, .012, .025), new THREE.MeshBasicMaterial({ color: '#9cd1d4', toneMapped: false }));
  line.renderOrder = 7;
  line.position.z = front + .004;
  face.renderOrder = 5; side.renderOrder = 4; flat.renderOrder = 6;
  const water = new THREE.Group();
  water.add(side, face, flat, line);
  for (const mesh of [side, face, flat]) mesh.frustumCulled = false;
  parent.add(water);

  let previous = -1;
  function update(pct: number) {
    if (pct === previous) return;
    previous = pct;
    water.visible = pct > .1;
    // The percentage expresses progress toward the selected water dose in a shallow front-load bath.
    const y = -1.055 + THREE.MathUtils.clamp(pct, 0, 100) * .0121;
    const angle = Math.asin(y / radius), left = Math.PI - angle, right = 2 * Math.PI + angle;
    const width = Math.sqrt(Math.max(0, radius ** 2 - y ** 2));
    for (let i = 0; i <= count; i++) {
      const a = left + (right - left) * i / count;
      const x = Math.cos(a) * radius, localY = Math.sin(a) * radius;
      position.setXYZ(i * 2, x, localY, front);
      position.setXYZ(i * 2 + 1, x, localY, rear);
      faceVertices.setXYZ(i + 1, x, localY, front);
    }
    faceVertices.setXYZ(0, 0, y, front);
    position.needsUpdate = faceVertices.needsUpdate = true;
    hull.computeVertexNormals();
    flat.position.set(0, y, (front + rear) * .5);
    flat.scale.x = line.scale.x = width;
    line.position.y = y;
  }
  return { update, water };
}

function foldedCloth(color: string, seed: number, width: number) {
  const geometry = new THREE.SphereGeometry(1, 15, 10);
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const fold = Math.sin(z * 8.7 + x * 4.5 + seed) * .16 + Math.cos(x * 10.1 - y * 6.4 + seed * 1.7) * .09;
    p.setXYZ(i, x * width * (1 + fold), y * .146 * (1 + fold) + .046 * Math.sin(x * 9 + seed), z * .363 * (1 + fold));
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color, roughness: .88 });
  return new THREE.Mesh(geometry, material);
}

function mark(root: THREE.Group) {
  const canvas = document.createElement('canvas');
  canvas.width = 420; canvas.height = 216;
  const ctx = canvas.getContext('2d')!;
  const plates = [
    { text: '滚筒洗衣机', at: [-.84, 3.60, 1.410], w: .73, h: .142, bg: '#d8e1d7', ink: '#466269' },
    { text: '进 水 阀', at: [1.028, 3.455, .659], w: .61, h: .147, bg: '#537d7e', ink: '#f1eadc' },
    { text: '气压管', at: [1.386, 2.742, .687], w: .44, h: .127, bg: '#6c8c8b', ink: '#f7f0df' },
  ] as const;
  const pieces = plates.map((p, i) => {
    ctx.fillStyle = p.bg; ctx.beginPath(); ctx.roundRect(1, 72 * i + 1, 418, 70, 9); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = p.ink; ctx.font = '650 52px system-ui, sans-serif';
    ctx.fillText(p.text, 210, 72 * i + 37);
    const surface = new THREE.PlaneGeometry(p.w, p.h).translate(p.at[0], p.at[1], p.at[2]);
    const uv = surface.getAttribute('uv');
    for (let j = 0; j < uv.count; j++) uv.setY(j, (uv.getY(j) + 2 - i) / 3);
    return surface;
  });
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const text = new THREE.Mesh(mergeGeometries(pieces), new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }));
  pieces.forEach(geometry => geometry.dispose());
  root.add(text);
}

export function createWashingGeometry() {
  const root = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .49, metalness: .28 });
  const enamel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .37, metalness: .12 });
  const frame = batch(root, metal), panels = batch(root, enamel);
  for (const x of [-1.36, 1.36]) {
    for (const z of [-1.17, 1.08]) frame.cylinder(rubber, [x, .125, z], .151, .19, 14);
  }
  frame.shape(roundPanel(3.33, 2.72, .116, .23, .024), shade, [0, .218, -.024], [Math.PI / 2, 0, 0]);
  for (const x of [-1.571, 1.571]) {
    for (const z of [-1.256, 1.184]) frame.box(nickel, [x, 1.945, z], [.098, 3.37, .129]);
    frame.box(shade, [x, 3.634, -.021], [.117, .094, 2.50]);
    frame.box(shade, [x, .393, -.013], [.117, .101, 2.51]);
    panels.shape(roundPanel(2.67, 3.412, .116, .126), porcelain, [x + Math.sign(x) * .049, 1.960, -.039], [0, Math.PI / 2, 0]);
    panels.shape(roundPanel(2.22, 2.79, .045, .132), '#b3bdb4', [x + Math.sign(x) * .102, 1.930, -.02], [0, Math.PI / 2, 0]);
  }
  panels.shape(roundPanel(3.322, 2.748, .121, .163), '#e0e2d6', [0, 3.672, -.031], [Math.PI / 2, 0, 0]);
  panels.shape(roundPanel(3.306, 3.35, .125, .117), '#aeb7ad', [0, 1.944, -1.446]);
  frame.box('#b9c5bb', [0, 3.439, -1.23], [3.17, .141, .124]);
  frame.box('#b9c5bb', [0, 3.473, 1.18], [3.17, .101, .099]);

  const front = rectangle(3.325, 3.368, .105);
  const opening = new THREE.Path();
  opening.absarc(0, -.045, 1.314, Math.PI * 2, 0, true);
  front.holes.push(opening);
  panels.shape(press(front, .054, .03, 10), '#e4e5d7', [0, 1.933, 1.293]);
  panels.shape(roundPanel(3.307, .546, .126, .075), '#d5ddd0', [0, 3.385, 1.307]);
  panels.box('#98a9a1', [0, 3.145, 1.383], [3.249, .027, .029]);
  panels.shape(roundPanel(3.271, .34, .119, .066), '#c7d0c3', [0, .431, 1.320]);
  panels.box('#a2b1a6', [0, .555, 1.379], [3.16, .017, .018]);

  const control = batch(root, metal);
  control.shape(roundPanel(1.024, .306, .089, .057), '#b8c9bf', [-.934, 3.429, 1.369]);
  control.box('#819991', [-.935, 3.367, 1.429], [.587, .037, .018]);
  control.shape(roundPanel(.72, .294, .078, .056), '#5b726f', [.038, 3.424, 1.371]);
  control.shape(roundPanel(.624, .197, .031, .043, .008), '#364c4f', [.038, 3.457, 1.416]);
  for (const x of [-.13, .025, .18]) control.box('#94b9a3', [x, 3.455, 1.438], [.057, .052, .012]);
  control.ring('#96aaa3', [.804, 3.431, 1.398], .176, .026, 6, 24);
  control.cylinder(bright, [.804, 3.431, 1.441], .155, .089, 25, Math.PI / 2);
  control.box('#65817d', [.804, 3.52, 1.494], [.027, .078, .012]);
  for (const x of [1.186, 1.404]) control.cylinder('#8caaa2', [x, 3.389, 1.402], .062, .041, 14, Math.PI / 2);
  const controlMesh = control.finish();

  const tubAssembly = new THREE.Group();
  tubAssembly.position.y = drumCenterY;
  root.add(tubAssembly);
  const outer = batch(tubAssembly, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .48, transparent: true, opacity: .39, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  outer.shape(new THREE.CylinderGeometry(1.31, 1.31, 2.16, 42, 1, true), '#82a3a3', [0, 0, -.059], [Math.PI / 2, 0, 0]);
  outer.cylinder('#b9cac1', [0, 0, -1.144], 1.303, .077, 40, Math.PI / 2);
  const outerShell = outer.finish();

  const hardware = batch(tubAssembly, metal);
  hardware.ring('#778f90', [0, 0, -.978], 1.256, .047, 5, 34);
  hardware.ring('#b5c2ae', [0, 0, .697], 1.274, .044, 5, 35);
  hardware.ring('#81968e', [0, 0, -.226], 1.307, .033, 4, 30);
  hardware.cylinder('#576c71', [0, 0, -1.286], .357, .244, 25, Math.PI / 2);
  hardware.cylinder('#8d9c91', [0, 0, -1.438], .242, .089, 26, Math.PI / 2);
  hardware.ring(copper, [0, 0, -1.419], .214, .046, 6, 26);
  hardware.box(shade, [.20, -.914, -1.019], [.41, .163, .245]);
  const weights = batch(tubAssembly, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .87, metalness: .02 }));
  const upper = press(annular(1.369, 1.023, .43, 2.68), .256, .046, 13);
  const lower = press(annular(1.398, 1.061, 3.81, 5.64), .224, .036, 13);
  weights.shape(upper, concrete, [0, .024, .66]); weights.shape(lower, '#a39b88', [0, -.054, .79]);
  for (const a of [.58, 1.04, 1.57, 2.06, 2.56, 3.95, 4.33, 4.81, 5.27, 5.54]) {
    const top = a < 3, radius = 1.18, z = top ? .836 : .952, y = top ? .024 : -.054;
    hardware.cylinder(shade, [radius * Math.cos(a), radius * Math.sin(a) + y, z], .059, .039, 10, Math.PI / 2);
    hardware.cylinder(nickel, [radius * Math.cos(a), radius * Math.sin(a) + y, z + .025], .035, .019, 7, Math.PI / 2);
  }
  for (let i = 0; i < 30; i++) {
    const top = i % 2 === 0, a = (top ? .54 : 3.98) + (i * .317) % (top ? 2.06 : 1.57);
    const r = 1.07 + (i * .041) % .266, z = top ? .817 : .935, y = top ? .024 : -.054;
    weights.shape(new THREE.PlaneGeometry(.039, .034), i % 3 === 0 ? mineral : '#847e70', [r * Math.cos(a), r * Math.sin(a) + y, z + .01], [0, 0, a]);
  }
  weights.finish();
  hardware.finish();

  const drum = new THREE.Group();
  tubAssembly.add(drum);
  // Holes are transparent cutouts in the inside of the cylinder, with stamped rims.
  const drumSkin = new THREE.Mesh(new THREE.CylinderGeometry(1.136, 1.162, 2.00, 60, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({
    map: makeSteelMap(), side: THREE.DoubleSide, roughness: .29, metalness: .38, alphaTest: .42,
  }));
  drumSkin.position.z = -.026;
  drum.add(drumSkin);
  const pieces = batch(drum, metal);
  pieces.ring('#9cadae', [0, 0, .999], 1.152, .055, 5, 38);
  pieces.ring('#839b9c', [0, 0, -1.041], 1.126, .048, 5, 33);
  pieces.cylinder('#94a9a9', [0, 0, -1.054], 1.111, .035, 44, Math.PI / 2);
  for (const r of [.365, .693, .997]) pieces.ring('#b8c8bf', [0, 0, -1.022], r, .014, 4, 24);
  for (let i = 0; i < 25; i++) {
    const theta = i * Math.PI * 2 / 25;
    pieces.shape(new THREE.CircleGeometry(.021, 7), '#5e7780', [.763 * Math.cos(theta), .763 * Math.sin(theta), -1.006]);
  }
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + i * Math.PI * 2 / 3;
    const baffle = new THREE.Shape();
    baffle.moveTo(-.15, -.069); baffle.quadraticCurveTo(-.07, .181, .057, .176);
    baffle.quadraticCurveTo(.128, .152, .15, -.069); baffle.closePath();
    const lift = press(baffle, 1.53, .025, 6);
    pieces.shape(lift, '#a6b8b9', [1.032 * Math.cos(a), 1.032 * Math.sin(a), -.031], [0, Math.PI, a + Math.PI / 2]);
    for (const z of [-.57, -.25, .12, .47]) pieces.box('#d2dacf', [.903 * Math.cos(a), .903 * Math.sin(a), z], [.066, .041, .088], a);
  }
  pieces.finish();

  const washWater = makeWater(tubAssembly);
  const garments = [
    foldedCloth('#a88072', .2, .325), foldedCloth('#789c9a', .7, .30),
    foldedCloth('#b5a57f', 1.2, .285), foldedCloth('#87949e', 1.9, .317),
  ];
  tubAssembly.add(...garments);

  const door = batch(root, metal);
  door.ring('#354b52', [0, drumCenterY, 1.316], 1.184, .093, 6, 42);
  door.ring('#809693', [0, drumCenterY, 1.368], 1.267, .075, 5, 42);
  door.ring('#c8d3cb', [0, drumCenterY, 1.423], 1.300, .047, 5, 42);
  door.ring('#526864', [0, drumCenterY, 1.281], 1.155, .038, 5, 36);
  door.ring('#95a59b', [0, drumCenterY, 1.226], 1.169, .039, 4, 35);
  door.ring('#637a73', [0, drumCenterY, 1.165], 1.163, .028, 4, 34);
  door.shape(roundPanel(.20, .406, .108, .055), '#d4dbd3', [1.198, drumCenterY + .133, 1.522]);
  door.box('#738a82', [1.256, drumCenterY + .12, 1.479], [.052, .276, .055]);
  door.box('#93a39c', [-1.313, drumCenterY + .12, 1.383], [.109, .30, .124]);
  door.finish();
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1.119, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({
    color: '#a0c3bf', roughness: .22, metalness: .17, transparent: true, opacity: .24, depthWrite: false,
  }));
  glass.scale.z = .159;
  glass.position.set(0, drumCenterY, 1.307);
  glass.renderOrder = 8;
  root.add(glass);
  const latchCase = batch(root, metal);
  latchCase.shape(roundPanel(.170, .231, .154, .033), rubber, [1.406, drumCenterY + .132, 1.258]);
  latchCase.box(copper, [1.400, drumCenterY + .132, 1.35], [.100, .075, .048]);
  latchCase.finish();
  const lock = new THREE.Mesh(new THREE.SphereGeometry(.050, 12,  8), new THREE.MeshBasicMaterial({ color: '#8fbd8e', toneMapped: false }));
  lock.position.set(1.417, drumCenterY + .125, 1.374);
  root.add(lock);

  const springs = batch(root, metal);
  for (const x of [-1.14, 1.14]) {
    const degrees = 9 * Math.PI * 2;
    const coil = Array.from({ length: 55 }, (_, i): Point => {
      const t = i / 54, a = degrees * t;
      return [x + (Math.sign(x) * .20) * t + .092 * Math.cos(a), 2.594 + .792 * t, -.516 + .092 * Math.sin(a)];
    });
    springs.shape(pipe(path(coil), .025, 61, 5), '#94a39c');
    springs.box('#879792', [x + Math.sign(x) * .208, 3.432, -.516], [.131, .122, .215]);
    springs.box(shade, [x, 2.572, -.516], [.222, .146, .175]);
    const angle = -Math.sign(x) * .45;
    springs.shape(new THREE.CylinderGeometry(.116, .116, .546, 16), '#566a6e', [x + Math.sign(x) * .141, .62, .482], [0, 0, angle]);
    springs.cylinder(nickel, [x, .898, .482], .057, .391, 16, 0, angle);
    springs.cylinder(steel, [x + Math.sign(x) * .255, .372, .482], .098, .151, 16, Math.PI / 2);
    springs.box(rubber, [x + Math.sign(x) * .25, .312, .481], [.237, .106, .31]);
  }
  springs.finish();

  const plumbing = batch(root, metal);
  const inlet = path([[1.383, 2.91, -1.411], [1.349, 3.360, -1.058], [1.172, 3.443, -.704], [1.036, 3.405, .525],
    [.715, 3.454, .692], [.028, 3.468, .716], [-.702, 3.377, .603], [-.811, 3.103, .420], [-.553, 2.905, .258]]);
  plumbing.shape(pipe(inlet, .064, 36, 7), '#75a1a6');
  plumbing.shape(roundPanel(.601, .259, .22, .056), '#799b97', [1.069, 3.426, -.118]);
  for (const x of [.896, 1.218]) {
    plumbing.cylinder('#586e69', [x, 3.516, -.118], .124, .143, 16);
    for (let i = 0; i < 3; i++) plumbing.shape(new THREE.TorusGeometry(.101, .013, 5, 14), copper, [x, 3.481 + i * .037, -.118], [Math.PI / 2, 0, 0]);
  }
  plumbing.shape(roundPanel(.889, .282, .64, .07), '#b9c7b5', [-.843, 3.337, .609]);

  const pressure = path([[.883, .837, .493], [1.141, .721, .53], [1.394, .888, .52], [1.439, 1.404, .514], [1.447, 2.432, .526], [1.418, 3.039, .516], [1.336, 3.276, .528], [1.170, 3.32, .492]]);
  plumbing.shape(pipe(pressure, .042, 30, 7), '#8bb6b7');
  for (const y of [1.328, 1.850, 2.384, 2.993]) plumbing.box('#779590', [1.456, y, .509], [.115, .075, .096]);
  plumbing.cylinder(amber, [1.172, 3.351, .494], .139, .140, 20);
  plumbing.cylinder('#718f89', [1.172, 3.431, .491], .112, .052, 18);
  plumbing.box(steel, [1.365, 3.41, .540], [.206, .128, .137]);
  plumbing.cylinder('#779893', [1.440, 1.132, .514], .058, .418, 18);
  const pushedAir = new THREE.Mesh(new THREE.CylinderGeometry(.040, .040, 1, 12), new THREE.MeshBasicMaterial({ color: '#65acb7', toneMapped: false }));
  pushedAir.position.set(1.440, 1.034, .558);
  root.add(pushedAir);
  const pulse = new THREE.Mesh(new THREE.SphereGeometry(.049, 12, 8), new THREE.MeshBasicMaterial({ color: '#e4b373', toneMapped: false }));
  pulse.position.set(1.172, 3.503, .501);
  root.add(pulse);

  const drain = path([[.042, .548, .117], [.503, .452, .659], [.950, .429, .731], [1.265, .431, .496], [1.439, .420, -.306],
    [1.462, .652, -.941], [1.496, 1.015, -1.34]]);
  plumbing.shape(pipe(drain, .091, 34, 7), '#607e80');
  for (let i = 0; i < 12; i++) {
    const t = .30 + i * .056;
    const p = drain.getPointAt(t), tangent = drain.getTangentAt(t);
    const ring = new THREE.TorusGeometry(.0905, .011, 4, 8);
    ring.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent));
    plumbing.shape(ring, '#8ca6a1', [p.x, p.y, p.z]);
  }
  plumbing.shape(roundPanel(.53, .342, .358, .079), '#536f72', [1.053, .438, .785]);
  plumbing.cylinder('#748d88', [1.046, .447, .993], .160, .112, 20, Math.PI / 2);
  plumbing.cylinder('#a0b0a6', [1.046, .447, 1.057], .142, .048, 20, Math.PI / 2);
  plumbing.box('#46666a', [1.046, .447, 1.093], [.194, .036, .046]);
  plumbing.finish();

  const clog = new THREE.Mesh(new THREE.CylinderGeometry(.103, .103, .036, 18).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({
    color: '#c89a5c', roughness: .56, metalness: .22,
  }));
  clog.position.set(1.022, .567, 1.113);
  root.add(clog);
  frame.finish(); mark(root); const exterior = panels.finish();

  const parts: { id: WashingPartId; at: Point; size: Point }[] = [
    { id: 'air-tube-and-valve', at: [1.339, 2.408, .540], size: [.38, 2.179, .34] },
    { id: 'door-lock-and-pump', at: [1.166, .491, .827], size: [.65, .48, .62] },
    { id: 'door-lock-and-pump', at: [1.416, drumCenterY + .12, 1.30], size: [.28, .32, .27] },
    { id: 'counterweight-and-springs', at: [0, 3.011, .638], size: [2.34, .55, .46] },
    { id: 'counterweight-and-springs', at: [0, .722, .809], size: [2.19, .47, .41] },
    { id: 'drum-and-lifters', at: [0, drumCenterY, .762], size: [2.18, 2.11, .71] },
  ];
  return { root, exterior, enamel, controlMesh, outerShell, glass, lock, tubAssembly, drum, drumSkin, garments, washWater, pushedAir, pulse, inlet, drain, clog, parts };
}
