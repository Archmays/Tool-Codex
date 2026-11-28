import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type ToiletPartId = 'float-valve' | 'flapper-and-overflow' | 'siphon-bend' | 'odor-water-seal';
export type Point = readonly [number, number, number];
export const tankFloor = 1.78;
export const tankHeight = 1.12;
export const pivotHeight = 2.99;
const bowlX = -.94;
const pearl = '#e4e2d8', rim = '#c9d2c8', metal = '#829392', steel = '#aab9b6', charcoal = '#4b5f61';
const clay = '#b47f63', brass = '#bd9b66', teal = '#508e8f', ivory = '#e6dbc3';

function batch<M extends THREE.Material>(parent: THREE.Group, material: M) {
  const parts: THREE.BufferGeometry[] = [];
  function shape(geometry: THREE.BufferGeometry, tint: string, at: Point = [0, 0, 0], rx = 0, ry = 0, rz = 0) {
    if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.getAttribute('position').count }, (_, index) => index));
    const rgb = new THREE.Color(tint);
    const length = geometry.getAttribute('position').count;
    const buffer = new Float32Array(length * 3);
    for (let index = 0; index < length; index++) buffer.set([rgb.r, rgb.g, rgb.b], index * 3);
    geometry.rotateX(rx).rotateY(ry).rotateZ(rz).translate(...at);
    geometry.deleteAttribute('uv');
    geometry.setAttribute('color', new THREE.BufferAttribute(buffer, 3));
    parts.push(geometry);
  }
  function box(tint: string, at: Point, size: Point, rz = 0) { shape(new THREE.BoxGeometry(...size), tint, at, 0, 0, rz); }
  function cylinder(tint: string, at: Point, radius: number, height: number, count = 18, rx = 0, rz = 0) {
    shape(new THREE.CylinderGeometry(radius, radius, height, count), tint, at, rx, 0, rz);
  }
  function ring(tint: string, at: Point, radius: number, depth: number, rx = 0, ry = 0) {
    shape(new THREE.TorusGeometry(radius, depth, 6, 28), tint, at, rx, ry);
  }
  function finish() {
    const geometry = mergeGeometries(parts);
    parts.forEach(part => part.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  }
  return { shape, box, cylinder, ring, finish };
}

function rounded(width: number, height: number, depth: number, radius: number, bevel: number) {
  const p = new THREE.Shape(), x = width / 2 - bevel, y = height / 2 - bevel;
  p.moveTo(-x + radius, -y);
  p.lineTo(x - radius, -y); p.quadraticCurveTo(x, -y, x, -y + radius);
  p.lineTo(x, y - radius); p.quadraticCurveTo(x, y, x - radius, y);
  p.lineTo(-x + radius, y); p.quadraticCurveTo(-x, y, -x, y - radius);
  p.lineTo(-x, -y + radius); p.quadraticCurveTo(-x, -y, -x + radius, -y);
  return new THREE.ExtrudeGeometry(p, { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 })
    .translate(0, 0, -(depth - bevel * 2) / 2);
}

function ellipticalPot(levels: readonly (readonly [height: number, x: number, z: number, center: number])[]) {
  const sides = 56;
  const points: number[] = [], index: number[] = [];
  for (const [y, rx, rz, dx] of levels) {
    for (let edge = 0; edge <= sides; edge++) {
      const angle = edge / sides * Math.PI * 2;
      points.push(dx + Math.cos(angle) * rx, y, Math.sin(angle) * rz);
    }
  }
  for (let level = 0; level < levels.length - 1; level++) {
    for (let edge = 0; edge < sides; edge++) {
      const a = level * (sides + 1) + edge, b = a + sides + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function conduit(points: readonly Point[]) {
  return new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)), false, 'centripetal');
}
function lengthwise(curve: THREE.Curve<THREE.Vector3>, steps: number) {
  return Array.from({ length: steps + 1 }, (_, i) => curve.getPointAt(i / steps));
}
function tube(curve: THREE.Curve<THREE.Vector3>, radius: number, count = 28, sides = 8) {
  return new THREE.TubeGeometry(curve, count, radius, sides, false);
}

export function createToiletGeometry() {
  const root = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .43, metalness: .10 });
  const porcelain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .32, metalness: .08 });
  const ceramic = batch(root, porcelain), trim = batch(root, paint);
  const pedestal = new THREE.Shape();
  pedestal.moveTo(-1.21, .145);
  pedestal.bezierCurveTo(-1.30, .235, -1.12, .454, -.969, .601);
  pedestal.bezierCurveTo(-.781, .789, -.801, 1.096, -.978, 1.304);
  pedestal.bezierCurveTo(-.718, 1.483, -.431, 1.395, -.152, 1.394);
  pedestal.bezierCurveTo(.482, 1.397, .758, 1.542, 1.053, 1.676);
  pedestal.lineTo(2.091, 1.697);
  pedestal.bezierCurveTo(2.244, 1.684, 2.267, 1.589, 2.218, 1.378);
  pedestal.lineTo(1.917, .296);
  pedestal.quadraticCurveTo(1.863, .151, 1.738, .145);
  pedestal.closePath();
  ceramic.shape(new THREE.ExtrudeGeometry(pedestal, { depth: .96, bevelEnabled: true, bevelSegments: 3, bevelThickness: .160, bevelSize: .093, curveSegments: 10 }), pearl, [0, 0, -.48]);
  trim.shape(rounded(3.28, 1.34, .111, .31, .025), '#bdc7be', [.335, .091, 0], Math.PI / 2);
  ceramic.shape(ellipticalPot([
    [.631, .25, .237, -.67], [.688, .37, .311, -.72], [.760, .52, .402, -.76],
    [.886, .68, .51, -.79], [1.07, .85, .628, -.85], [1.23, 1.00, .744, -.88],
    [1.42, 1.122, .856, -.88], [1.486, 1.15, .864, -.88], [1.521, 1.14, .85, -.88],
    [1.534, 1.085, .806, -.88], [1.499, 1.046, .761, -.88],
    [1.384, .985, .698, -.88], [1.273, .907, .632, -.87], [1.140, .766, .528, -.84],
    [1.01, .602, .432, -.81], [.89, .421, .331, -.76], [.799, .267, .236, -.688], [.675, .146, .12, -.613],
  ]), pearl);

  trim.shape(ellipticalPot([
    [1.515, 1.123, .853, -.884], [1.553, 1.152, .872, -.884], [1.601, 1.144, .865, -.884],
    [1.626, 1.11, .835, -.884], [1.626, .948, .701, -.884], [1.601, .907, .66, -.884],
    [1.547, .903, .652, -.884], [1.515, .927, .692, -.884],
  ]), '#dbe0d4');
  for (const z of [-.46, .46]) trim.box(steel, [.159, 1.557, z], [.306, .141, .264]);
  trim.box('#aebdb6', [.952, 1.713, 0], [.453, .106, 1.44]);

  // Four hollow tank faces leave the float and the waterline visible in the cutaway.
  for (const z of [-.851, .851]) {
    ceramic.shape(rounded(1.328, 1.435, .112, .138, .026), pearl, [1.734, 2.464, z]);
  }
  for (const x of [1.126, 2.342]) {
    ceramic.shape(rounded(1.627, 1.433, .116, .118, .025), pearl, [x, 2.465, 0], 0, Math.PI / 2);
  }
  trim.shape(rounded(1.29, 1.715, .106, .159, .025), '#aebcb5', [1.73, 1.777, 0], Math.PI / 2);
  trim.shape(rounded(1.23, 1.566, .037, .132, .015), '#cbd5cb', [1.73, 1.849, 0], Math.PI / 2);
  for (const x of [1.178, 2.286]) trim.box(rim, [x, 3.173, 0], [.123, .065, 1.696]);
  for (const z of [-.809, .809]) trim.box(rim, [1.73, 3.174, z], [1.220, .066, .084]);
  const shell = ceramic.finish();

  const lid = new THREE.Group();
  lid.position.y = 3.229;
  root.add(lid);
  const capPaint = new THREE.MeshStandardMaterial({ roughness: .33, metalness: .09, vertexColors: true });
  const cap = batch(lid, capPaint), button = batch(lid, paint);
  cap.shape(rounded(1.419, 1.874, .151, .158, .035), '#e9e7dd', [1.728, 0, 0], Math.PI / 2);
  cap.shape(rounded(1.294, 1.727, .055, .121, .019), '#e2e4d9', [1.728, .075, 0], Math.PI / 2);
  button.cylinder('#819897', [1.719, .117, 0], .174, .027, 23);
  button.cylinder('#b6c6c2', [1.719, .135, 0], .148, .019, 23);
  button.box('#6e8984', [1.719, .151, 0], [.250, .006, .018]);
  cap.finish();
  button.finish();

  const fixed = batch(root, paint);
  // A small backing tile indicates the actual wall connection without staging an entire bathroom.
  fixed.shape(rounded(.788, 1.222, .083, .069, .020), '#d3d0c0', [2.840, .754, -.470], 0, Math.PI / 2);
  fixed.box('#afa997', [2.792, .802, -.470], [.017, .023, .745]);
  fixed.cylinder('#859998', [2.764, .639, -.428], .207, .073, 24, 0, Math.PI / 2);
  fixed.cylinder(steel, [2.666, .642, -.428], .099, .184, 18, 0, Math.PI / 2);
  fixed.cylinder(metal, [2.556, .658, -.428], .122, .223, 18);
  fixed.cylinder(steel, [2.552, .764, -.428], .072, .064, 16);

  const feedPoints: Point[] = [
    [2.554, .565, -.428], [2.584, .436, -.428], [2.492, .437, -.388], [2.288, .681, -.393],
    [2.101, 1.391, -.457], [2.054, 1.819, -.473], [2.038, 2.844, -.469], [1.897, 2.924, -.428],
  ];
  const feed = conduit(feedPoints);
  const hose = conduit(feedPoints.slice(0, 6));
  fixed.shape(tube(hose, .055, 35, 9), '#798d8b');
  for (const p of lengthwise(hose, 19).slice(2, 18)) fixed.shape(new THREE.TorusGeometry(.051, .008, 4, 12), '#acbcb6', [p.x, p.y, p.z], Math.PI / 2);
  fixed.cylinder(steel, [2.066, 1.801, -.472], .100, .141, 16);
  fixed.cylinder('#578480', [2.026, 2.367, -.461], .059, 1.08, 16);
  fixed.cylinder(steel, [2.026, pivotHeight -.054, -.461], .145, .146, 18);
  fixed.cylinder(teal, [2.026, pivotHeight + .038, -.461], .128, .086, 18);
  fixed.box('#9aada6', [1.945, pivotHeight -.012, -.360], [.182, .107, .186]);
  fixed.cylinder(brass, [1.951, pivotHeight -.012, -.344], .039, .194, 14, Math.PI / 2);
  fixed.box(brass, [1.953, 2.72, -.346], [.169, .086, .088]);

  const floatArm = new THREE.Group();
  floatArm.position.set(2.013, pivotHeight, -.456);
  root.add(floatArm);
  const mechanic = batch(floatArm, paint);
  const rod = conduit([[-.04, 0, .042], [-.105, .01, .38], [-.193, .002, .80], [-.32, -.023, 1.071]]);
  mechanic.shape(tube(rod, .027, 18, 8), brass);
  mechanic.shape(new THREE.SphereGeometry(.197, 26, 15), teal, [-.35, -.026, 1.074]);
  mechanic.ring('#8cb6b1', [-.35, -.025, 1.073], .192, .011, Math.PI / 2);
  mechanic.cylinder('#98ae9b', [-.35, -.134, 1.073], .108, .135, 16, 0);
  mechanic.finish();

  const valve = new THREE.Group();
  valve.position.set(2.553, .801, -.428);
  root.add(valve);
  const head = batch(valve, paint);
  head.cylinder('#748c86', [0, 0, 0], .086, .068, 18);
  head.shape(rounded(.390, .108, .095, .046, .020), '#819a94', [-.013, .027, 0]);
  head.box('#b6c2b4', [-.023, .068, 0], [.293, .016, .067]);
  head.finish();

  const overflowTop = 2.910;
  fixed.cylinder('#c0d0c2', [1.58, 2.303, -.139], .107, 1.189, 20);
  fixed.ring('#799c91', [1.58, overflowTop, -.139], .102, .022, Math.PI / 2);
  fixed.cylinder('#628984', [1.58, 2.888, -.139], .083, .039, 20);
  fixed.cylinder('#a1b6a9', [1.58, 1.833, -.139], .153, .155, 20);
  fixed.box(steel, [1.670, 2.131, -.113], [.18, .07, .186]);
  fixed.cylinder('#74938b', [1.57, 1.877, .405], .200, .052, 22);
  fixed.ring('#4f7473', [1.57, 1.91, .405], .154, .038, Math.PI / 2);
  fixed.box(brass, [1.663, 2.864, .295], [.055, .481, .060]);
  for (const z of [.154, .285]) fixed.cylinder(steel, [1.668, 3.023, z], .033, .157, 14);
  const chain = conduit([[1.66, 2.939, .295], [1.711, 2.65, .330], [1.654, 2.293, .393], [1.541, 1.945, .410]]);
  fixed.shape(tube(chain, .017, 15, 6), brass);
  for (const p of lengthwise(chain, 12)) fixed.shape(new THREE.TorusGeometry(.023, .007, 4, 8), steel, [p.x, p.y, p.z], 0, Math.PI / 2);
  fixed.finish();
  trim.finish();

  const flapper = new THREE.Group();
  flapper.position.set(1.811, 1.951, .404);
  const rubber = batch(flapper, paint);
  rubber.cylinder('#ae6852', [-.241, 0, 0], .179, .057, 23);
  rubber.cylinder('#c18056', [-.241, .031, 0], .154, .038, 22);
  rubber.box('#8f5549', [-.069, .001, 0], [.214, .059, .101]);
  rubber.cylinder('#bd935f', [-.240, .066, 0], .040, .080, 13);
  rubber.finish();
  root.add(flapper);

  const trap = conduit([
    [-.757, .879, .122], [-.684, .718, .128], [-.482, .477, .139], [-.201, .387, .146],
    [.058, .436, .166], [.295, .636, .177], [.455, .928, .182],
    [.652, 1.154, .189], [.893, 1.207, .187], [1.106, 1.088, .178],
    [1.253, .824, .155], [1.302, .550, .144], [1.305, .184, .142],
  ]);
  const trapOuter = new THREE.Mesh(tube(trap, .153, 70, 12), new THREE.MeshStandardMaterial({
    color: '#9fbab7', transparent: true, opacity: .46, roughness: .51, depthWrite: false,
  }));
  root.add(trapOuter);

  const halfSeal = conduit(lengthwise(trap, 62).slice(0, 31).map(v => [v.x, v.y, v.z]));
  const seal = new THREE.Mesh(tube(halfSeal, .103, 45, 10), new THREE.MeshStandardMaterial({ color: '#599f9f', roughness: .43, metalness: .04 }));
  const filledTrap = new THREE.Mesh(tube(trap, .105, 62, 10), new THREE.MeshStandardMaterial({ color: '#629ca5', roughness: .47, metalness: .06 }));
  root.add(seal, filledTrap);
  const passage = conduit([
    [1.566, 1.890, .398], [1.567, 1.694, .398], [1.417, 1.526, .449], [.985, 1.473, .482],
    [.597, 1.466, .553], [.225, 1.435, .555], [-.173, 1.377, .473], [-.477, 1.221, .376], [-.743, .950, .255],
  ]);
  const overflow = conduit([
    [1.613, 3.007, -.187], [1.576, 2.896, -.136], [1.580, 2.368, -.132], [1.58, 1.871, -.131],
    [1.536, 1.622, .223], ...lengthwise(passage, 11).slice(4).map(p => [p.x, p.y, p.z] as Point),
  ]);
  const flushOuter = new THREE.Mesh(tube(passage, .070, 38, 8), new THREE.MeshStandardMaterial({
    color: '#798f90', transparent: true, opacity: .39, depthWrite: false, roughness: .57,
  }));
  root.add(flushOuter);
  const clog = new THREE.Mesh(new THREE.SphereGeometry(.132, 18, 13), new THREE.MeshStandardMaterial({ color: '#ba8a60', roughness: .84 }));
  clog.position.copy(trap.getPointAt(.76));
  clog.scale.set(1.13, .82, .88);
  root.add(clog);
  const collar = new THREE.Group();
  const outlets = batch(collar, paint);
  outlets.ring('#798d88', [1.306, .155, .144], .166, .031, Math.PI / 2);
  outlets.ring('#a9b7a8', [1.306, .133, .144], .152, .015, Math.PI / 2);
  outlets.finish();
  root.add(collar);

  const water = new THREE.Group();
  root.add(water);
  const tankWater = new THREE.Mesh(rounded(1.059, 1.461, 1, .104, .022).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({
    color: '#659fa9', transparent: true, opacity: .34, roughness: .43, depthWrite: false,
  }));
  tankWater.position.x = 1.729;
  tankWater.renderOrder = 5;
  water.add(tankWater);
  const surface = new THREE.Mesh(rounded(1.063, 1.474, .019, .102, .005).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({
    color: '#7fb8be', transparent: true, opacity: .30, depthWrite: false, toneMapped: false,
  }));
  surface.position.x = 1.729;
  surface.renderOrder = 5;
  water.add(surface);
  const waterline = new THREE.Mesh(new THREE.BoxGeometry(1.05, .013, .014), new THREE.MeshBasicMaterial({
    color: '#629fa7', transparent: true, opacity: .90, toneMapped: false, depthTest: true,
  }));
  waterline.position.set(1.731, 2.9, .724);
  waterline.renderOrder = 6;
  water.add(waterline);
  const bowl = new THREE.Mesh(new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
    color: '#65a9b7', roughness: .28, metalness: .10, transparent: true, opacity: .86, depthWrite: false,
  }));
  root.add(bowl);
  bowl.renderOrder = 6;
  const ripples = new THREE.Mesh(new THREE.RingGeometry(.665, .682, 44).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    color: '#a7ced3', transparent: true, opacity: .39, depthWrite: false, toneMapped: false,
  }));
  ripples.scale.set(.45, 1, .26);
  root.add(ripples);
  ripples.renderOrder = 7;

  const parts: { id: ToiletPartId; at: Point; size: Point }[] = [
    { id: 'float-valve', at: [1.755, 2.765, .143], size: [1.129, .751, 1.461] },
    { id: 'flapper-and-overflow', at: [1.58, 2.295, .022], size: [.505, 1.238, .782] },
    { id: 'siphon-bend', at: [.87, .846, .177], size: [1.11, .881, .46] },
    { id: 'odor-water-seal', at: [-.251, .501, .158], size: [1.039, .388, .43] },
  ];
  return { root, shell, lid, capPaint, water, tankWater, surface, waterline, bowl, ripples, floatArm, flapper, valve, trap, seal, filledTrap, trapOuter, flushOuter, clog, collar, feed, passage, overflow, parts, porcelain, bowlX };
}
