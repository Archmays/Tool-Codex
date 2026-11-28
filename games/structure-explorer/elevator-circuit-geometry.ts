import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type ElevatorPartId = 'machine' | 'brake' | 'controller' | 'counterweight' | 'travelCable' | 'curtain' | 'rope' | 'hallLock';
export type Point = readonly [number, number, number];
export type LiftPart = { id: ElevatorPartId; at: Point; size: Point };

export const carX = -.35;
export const counterX = 1.27;
export const machineY = 9.13;
const axleX = (carX + counterX) / 2;
const sheaveRadius = (counterX - carX) / 2;
const front = 1.08;
export const floorY = (floor: number) => .61 + (floor - 1) * 2.12;
const mountPoint: Point = [.69, 4.62, .80];
const palette = {
  wall: '#c3c9bf', plaster: '#d3c6ad', cream: '#e5dac7', wood: '#ba9571',
  woodEnd: '#9d795b', edge: '#806b59', warm: '#b96b52', warmLight: '#d7a078',
  rail: '#4e626a', steel: '#738991', silver: '#afbcbb', ink: '#35464d',
  teal: '#477e77', lock: '#64837b', bronze: '#ad8359', signal: '#3a8b84', power: '#bc5a4e',
};

function models(parent: THREE.Group, material: THREE.Material, alphaColors = false) {
  const geometries: THREE.BufferGeometry[] = [];
  function shape(geo: THREE.BufferGeometry, color: string, at: Point, rx = 0, rz = 0, alpha = 1) {
    const { r, g, b } = new THREE.Color(color);
    const length = geo.getAttribute('position').count;
    const channels = alphaColors ? 4 : 3;
    const rgb = new Float32Array(length * channels);
    const tint = alphaColors ? [r, g, b, alpha] : [r, g, b];
    for (let index = 0; index < length; index++) rgb.set(tint, index * channels);
    geo.rotateX(rx).rotateZ(rz).translate(...at);
    geo.deleteAttribute('uv');
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, channels));
    geometries.push(geo);
  }
  function box(color: string, at: Point, size: Point, alpha = 1) {
    shape(new THREE.BoxGeometry(...size), color, at, 0, 0, alpha);
  }
  function cylinder(color: string, at: Point, radius: number, height: number, segments = 16, rx = Math.PI / 2) {
    shape(new THREE.CylinderGeometry(radius, radius, height, segments), color, at, rx);
  }
  function torus(color: string, at: Point, radius: number, tube: number, radial = 6, count = 26) {
    shape(new THREE.TorusGeometry(radius, tube, radial, count), color, at);
  }
  function between(color: string, a: Point, b: Point, radius: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const center: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]];
    shape(new THREE.CylinderGeometry(radius, radius, Math.hypot(dx, dy), 8), color, center, 0, Math.atan2(-dx, dy));
  }
  function finish() {
    const merged = mergeGeometries(geometries);
    geometries.forEach(geometry => geometry.dispose());
    const mesh = new THREE.Mesh(merged, material);
    parent.add(mesh);
    return mesh;
  }
  return { box, cylinder, torus, between, shape, finish };
}

function marking(parent: THREE.Group) {
  const labels = [
    ...[1, 2, 3, 4].map(floor => ({ text: floor + 'F', x: -1.62, y: floorY(floor) + .99, z: front + .124, w: .37, h: .24, background: '#435958' })),
    { text: '机 房', x: -1.61, y: 9.64, z: .57, w: .91, h: .25, background: '#51675f' },
  ];
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 56 * labels.length;
  const context = canvas.getContext('2d')!;
  const planes = labels.map((label, index) => {
    const y = 56 * index;
    context.fillStyle = label.background;
    context.beginPath();
    context.roundRect(1, y + 1, 190, 54, 9);
    context.fill();
    context.fillStyle = '#f8eee0';
    context.font = '700 41px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label.text, 96, y + 29);
    const plane = new THREE.PlaneGeometry(label.w, label.h);
    const uv = plane.getAttribute('uv');
    for (let point = 0; point < uv.count; point++) uv.setY(point, (uv.getY(point) + labels.length - index - 1) / labels.length);
    return plane.translate(label.x, label.y, label.z);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(mergeGeometries(planes), new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }));
  planes.forEach(plane => plane.dispose());
  parent.add(mesh);
}

function bendingTube(parent: THREE.Group, material: THREE.Material, radius: number, sections: number, strands: number) {
  const sides = 8;
  const track = (sections + 1) * sides;
  const vertices = new Float32Array(strands * track * 3);
  const normals = new Float32Array(vertices.length);
  const triangles: number[] = [];
  for (let line = 0; line < strands; line++) {
    for (let i = 0; i < sections; i++) {
      for (let side = 0; side < sides; side++) {
        const a = line * track + i * sides + side;
        const b = line * track + i * sides + (side + 1) % sides;
        triangles.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(vertices, 3).setUsage(THREE.DynamicDrawUsage);
  const normal = new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setIndex(triangles);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  parent.add(mesh);
  return (sample: (i: number, line: number) => THREE.Vector3) => {
    for (let line = 0; line < strands; line++) {
      const points = Array.from({ length: sections + 1 }, (_, i) => sample(i, line));
      for (let i = 0; i <= sections; i++) {
        const p = points[i];
        const previous = points[Math.max(i - 1, 0)], next = points[Math.min(i + 1, sections)];
        const dx = next.x - previous.x, dy = next.y - previous.y;
        const length = Math.hypot(dx, dy) || 1;
        for (let side = 0; side < sides; side++) {
          const theta = side * 2 * Math.PI / sides;
          const nx = -dy * Math.cos(theta) / length;
          const ny = dx * Math.cos(theta) / length;
          const nz = Math.sin(theta);
          const index = line * track + i * sides + side;
          position.setXYZ(index, p.x + radius * nx, p.y + radius * ny, p.z + radius * nz);
          normal.setXYZ(index, nx, ny, nz);
        }
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}

function path(points: readonly Point[]) {
  return new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
}

export function createElevatorGeometry() {
  const root = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .61, metalness: .22 });
  const glassMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .52, metalness: .18 });
  const building = models(root, metal);
  const p = palette;

  building.box(p.woodEnd, [-.05, -.15, 0], [5.18, .30, 2.92]);
  building.box(p.plaster, [-.05, .025, 0], [5.25, .075, 2.98]);
  building.box(p.wall, [.01, 4.21, -1.06], [4.7, 8.34, .18]);
  building.box(p.steel, [-.05, 8.42, -.12], [4.91, .23, 2.51]);
  building.box(p.cream, [-.05, 8.55, -.12], [4.98, .055, 2.58]);
  for (const x of [-1.33, .59, 1.61]) {
    building.box(p.rail, [x, 4.18, -.78], [.10, 8.18, .13]);
    building.box(p.silver, [x, 4.18, -.691], [.042, 8.18, .045]);
  }
  for (const x of [-2.35, 1.92]) {
    building.box(p.plaster, [x, 4.20, -.94], [.23, 8.32, .23]);
    building.box(p.rail, [x, 4.20, .84], [.105, 8.32, .10]);
  }

  function landing(floor: number) {
    const y = floorY(floor);
    building.box(p.wood, [-1.88, y - .095, .02], [1.14, .19, 2.32]);
    building.box(p.woodEnd, [-1.90, y - .123, 1.195], [1.12, .16, .063]);
    building.box(p.wood, [1.58, y - .095, -.62], [1.24, .19, .48]);
    building.box(p.wood, [-1.53, y - .111, 1.09], [1.66, .21, .34]);
    building.box(p.wood, [.80, y - .108, 1.09], [.73, .22, .34]);
    building.box(p.silver, [carX, y - .03, 1.04], [1.47, .05, .20]);

    // Thin layered timber strips retain the little cutaway landing's scale.
    for (let n = 0; n < 6; n++) building.box(n % 2 ? '#cda980' : '#bb956f', [-2.39 + n * .18, y + .012, -.015], [.155, .025, 2.18]);
    for (const x of [carX - .72, carX + .72]) {
      building.box(p.rail, [x, y + .70, front], [.10, 1.44, .14]);
      building.box(p.silver, [x, y + .70, front + .082], [.047, 1.41, .04]);
    }
    building.box(p.rail, [carX, y + 1.43, front], [1.55, .14, .16]);
    building.box(p.silver, [carX, y + 1.411, front + .092], [1.44, .045, .04]);
    building.box(p.ink, [-1.62, y + .64, front + .081], [.21, .31, .086]);
    building.box(p.silver, [-1.62, y + .64, front + .132], [.156, .251, .026]);
    building.cylinder(p.lock, [-1.62, y + .676, front + .151], .037, .025, 12);
    building.cylinder(p.warmLight, [-1.62, y + .59, front + .151], .026, .025, 12);
    building.box(p.signal, [.54, y + 1.32, front + .087], [.12, .18, .036]);
    building.box(p.silver, [.56, y + 1.32, front + .111], [.052, .084, .026]);
    for (const x of [-1.38, .69, 1.64]) building.box(p.bronze, [x, y + .17, -.66], [.28, .085, .17]);
  }
  [1, 2, 3, 4].forEach(landing);

  // A separate pit spring supports each rail system below the travel envelope.
  for (const x of [carX, counterX]) {
    building.cylinder(p.ink, [x, .073, .02], .235, .13, 14, 0);
    building.cylinder(p.rail, [x, .32, .02], .095, .42, 14, 0);
    for (let i = 0; i < 6; i++) building.shape(new THREE.TorusGeometry(.156, .025, 5, 17), p.bronze, [x, .135 + i * .065, .02], Math.PI / 2);
    building.cylinder(p.silver, [x, .505, .02], .18, .072, 14, 0);
  }
  building.box(p.rail, [mountPoint[0], mountPoint[1], mountPoint[2]], [.20, .27, .12]);
  building.box(p.silver, [mountPoint[0], mountPoint[1], mountPoint[2] + .071], [.13, .16, .025]);
  building.finish();
  marking(root);

  const machine = models(root, metal);
  machine.box(p.rail, [axleX, 8.66, -.28], [2.33, .20, .89]);
  machine.box(p.ink, [axleX, 8.77, -.10], [1.65, .17, .82]);
  machine.cylinder(p.steel, [axleX, machineY, -.60], .56, .73, 28);
  machine.cylinder(p.ink, [axleX, machineY, -.90], .50, .13, 22);
  machine.cylinder(p.silver, [axleX, machineY, -.23], .45, .12, 22);
  for (let i = 0; i < 7; i++) machine.torus(i % 2 ? p.silver : p.rail, [axleX, machineY, -.82 + i * .085], .51, .056);
  machine.box(p.rail, [-1.49, 9.17, -.15], [.96, 1.19, .71]);
  machine.box('#aab5a9', [-1.49, 9.18, .226], [.89, 1.13, .074]);
  machine.box(p.ink, [-1.48, 9.41, .271], [.59, .30, .036]);
  machine.box(p.steel, [-1.48, 9.44, .296], [.49, .133, .019]);
  for (let i = 0; i < 4; i++) machine.box(p.rail, [-1.51, 8.91 + i * .052, .274], [.48, .014, .026]);
  machine.box(p.cream, [-1.14, 9.17, .28], [.026, .23, .036]);
  machine.finish();

  const rotor = new THREE.Group();
  rotor.position.set(axleX, machineY, 0);
  root.add(rotor);
  const wheel = models(rotor, metal);
  wheel.cylinder('#63727a', [0, 0, -.028], sheaveRadius - .028, .245, 36);
  for (const z of [-.13, -.055, .02, .095]) wheel.torus(p.silver, [0, 0, z], sheaveRadius - .052, .022, 6, 30);
  wheel.cylinder('#535b5c', [0, 0, .131], .666, .055, 32);
  wheel.torus(p.bronze, [0, 0, .166], .603, .027, 7, 32);
  for (let i = 0; i < 7; i++) {
    const theta = i * 2 * Math.PI / 7;
    const x = Math.cos(theta), y = Math.sin(theta);
    wheel.between(p.silver, [.23 * x, .23 * y, .167], [.57 * x, .57 * y, .167], .055);
    wheel.cylinder(p.warmLight, [.575 * x, .575 * y, .185], .051, .040, 9);
  }
  wheel.cylinder(p.rail, [0, 0, .24], .29, .20, 22);
  wheel.cylinder(p.bronze, [0, 0, .39], .46, .105, 28);
  wheel.torus(p.warmLight, [0, 0, .45], .389, .055, 8, 26);
  wheel.cylinder(p.steel, [0, 0, .455], .225, .074, 24);
  wheel.cylinder(p.silver, [0, 0, .50], .135, .053, 16);
  wheel.finish();

  const jaws = [-1, 1].map(side => {
    const group = new THREE.Group();
    const batch = models(group, metal);
    batch.box(p.warm, [0, 0, .445], [.18, .61, .26]);
    batch.box('#4d4540', [-side * .113, 0, .443], [.056, .39, .17]);
    batch.box(p.bronze, [side * .12, 0, .45], [.16, .28, .34]);
    for (let i = 1; i <= 4; i++) {
      // Springs align with the jaw travel, toward the rotor.
      batch.shape(new THREE.TorusGeometry(.087, .018, 5, 14).rotateY(Math.PI / 2), p.bronze, [side * (.18 + i * .038), .083, .443]);
    }
    batch.box(p.steel, [side * .385, 0, .45], [.101, .36, .25]);
    batch.finish();
    root.add(group);
    return group;
  });

  const statusGeometry = new THREE.SphereGeometry(.046, 10, 7);
  const panelLamp = new THREE.Mesh(statusGeometry, new THREE.MeshBasicMaterial({ color: '#94d2a6', toneMapped: false }));
  panelLamp.position.set(-1.72, 9.343, .315);
  const brakeLamp = new THREE.Mesh(statusGeometry, new THREE.MeshBasicMaterial({ color: '#f3af71', toneMapped: false }));
  brakeLamp.position.set(axleX, machineY + .54, .476);
  root.add(panelLamp, brakeLamp);

  const car = new THREE.Group();
  car.position.set(carX, floorY(1), .01);
  const cabin = models(car, metal);
  cabin.box(p.rail, [0, .05, -.01], [1.48, .17, 1.09]);
  cabin.box(p.wood, [0, .139, .01], [1.37, .04, .99]);
  cabin.box('#9aa7a4', [0, .73, -.48], [1.41, 1.18, .09]);
  cabin.box(p.cream, [0, .86, -.425], [1.17, .83, .03]);
  cabin.box('#768080', [0, .52, -.40], [1.24, .066, .035]);
  for (const x of [-.66, .66]) {
    cabin.box(p.silver, [x, .704, -.19], [.13, 1.35, .71]);
    cabin.box(p.rail, [x, .74, .455], [.13, 1.39, .091]);
    cabin.box(p.silver, [x, .72, .509], [.065, 1.29, .033]);
  }
  cabin.box(p.rail, [0, 1.39, -.015], [1.53, .17, 1.1]);
  cabin.box(p.silver, [0, 1.49, -.01], [1.43, .075, 1.03]);
  cabin.box(p.steel, [0, 1.564, -.16], [.33, .11, .47]);
  cabin.box(p.ink, [.535, .72, .424], [.16, .41, .045]);
  for (let i = 1; i <= 4; i++) cabin.cylinder(p.bronze, [.535, .53 + i * .065, .454], .026, .021, 10);
  cabin.box(p.signal, [-.545, .713, .54], [.044, 1.26, .054]);
  cabin.box(p.signal, [.545, .713, .54], [.044, 1.26, .054]);
  cabin.box(p.rail, [-.415, .012, .679], [.182, .12, .20]);
  cabin.finish();
  root.add(car);

  const cabinLamp = new THREE.Mesh(new THREE.BoxGeometry(.66, .04, .35), new THREE.MeshBasicMaterial({ color: '#ffd99f', toneMapped: false }));
  cabinLamp.position.set(0, 1.285, .07);
  car.add(cabinLamp);
  const beams = models(car, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: .80 }));
  for (let i = 0; i < 9; i++) {
    const y = .20 + i * .127;
    if (i < 3 || i > 5) beams.box('#8ce5d0', [0, y, .558], [1.087, .012, .014]);
    else for (const x of [-.357, .357]) beams.box('#ef8b63', [x, y, .558], [.372, .017, .016]);
  }
  const curtain = beams.finish();
  curtain.visible = false;

  function door(panelMaterial: THREE.Material, h: number, isCar: boolean) {
    const part = new THREE.Group();
    const b = models(part, panelMaterial, true);
    const mid = h / 2;
    const width = isCar ? .532 : .667;
    for (const sign of [-1, 1]) {
      b.box(p.silver, [sign * (width / 2 - .024), mid, .006], [.043, h, .051]);
      b.box(isCar ? p.rail : p.steel, [0, mid + sign * (h / 2 - .038), .006], [width, .068, .06]);
    }
    b.box(isCar ? '#9ab5b6' : '#93aab0', [0, mid, 0], [width - .048, h - .086, .028], isCar ? .34 : .17);
    b.finish();
    return part;
  }

  const carDoorFaces = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .49, metalness: .09 });
  const carDoors = [-1, 1].map(side => {
    const group = door(carDoorFaces, 1.22, true);
    group.position.set(side * .27, .145, .521);
    car.add(group);
    return group;
  });
  const hallDoorFaces = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .52 });
  const hallDoors = [1, 2, 3, 4].map(floor => [-1, 1].map(side => {
    const group = door(hallDoorFaces, 1.35, false);
    group.position.set(carX + side * .344, floorY(floor) + .015, front - .04);
    root.add(group);
    return group;
  }));

  const weight = new THREE.Group();
  weight.position.set(counterX, floorY(4), -.27);
  const weights = models(weight, glassMetal);
  weights.box(p.rail, [0, .52, 0], [.60, 1.04, .53]);
  weights.box(p.ink, [0, .095, .03], [.76, .17, .59]);
  weights.box(p.ink, [0, .995, .03], [.69, .13, .59]);
  for (let i = 0; i < 7; i++) {
    const y = .20 + i * .114;
    weights.box(i % 2 ? '#869392' : '#657982', [0, y, .277], [.68, .094, .072]);
    for (const x of [-.24, .24]) weights.cylinder(p.silver, [x, y, .318], .025, .024, 9);
  }
  for (const x of [-.32, .32]) weights.box('#a87957', [x, .55, .305], [.052, .82, .033]);
  weights.box(p.bronze, [0, 1.06, -.07], [.23, .11, .34]);
  weights.finish();
  root.add(weight);

  const shellMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .79 });
  const shell = models(root, shellMaterial);
  for (let floor = 1; floor <= 4; floor++) {
    const y = floorY(floor);
    shell.box(p.cream, [-1.93, y + .735, front - .013], [.94, 1.49, .13]);
    shell.box(p.cream, [.69, y + .73, front - .008], [.51, 1.48, .13]);
    shell.box('#cabbab', [1.54, y + .84, front -.06], [1.18, 1.74, .24]);
    shell.box(p.plaster, [-.11, y + 1.713, front - .013], [4.41, .40, .146]);
    shell.box('#bda894', [-.11, y + 1.884, front + .061], [4.43, .055, .024]);
    shell.box(p.plaster, [2.19, y + .87, -.118], [.13, 2.06, 2.42]);
  }
  shell.box(p.plaster, [-.095, .318, front - .006], [4.465, .548, .142]);
  shell.box(p.woodEnd, [-.095, .111, front + .076], [4.472, .078, .028]);
  const facade = shell.finish();
  const ropes = bendingTube(root, new THREE.MeshStandardMaterial({ color: '#69645e', metalness: .40, roughness: .42 }), .035, 27, 2);
  const cable = bendingTube(root, new THREE.MeshStandardMaterial({ color: '#367e79', metalness: .13, roughness: .55 }), .067, 28, 1);
  const powerRoute = path([[-1.1, 8.82, .322], [-.94, 8.71, .68], [-.52, 8.72, .68], [-.31, 9.04, .63], [axleX - .45, machineY, .57]]);
  const weakRoute = path([mountPoint, [.86, 4.87, .83], [.88, 7.90, -.06], [.88, 8.60, -.02], [-.87, 8.58, .12], [-1.15, 8.84, .29]]);
  function strip(curve: THREE.CatmullRomCurve3, radius: number, segments: number, color: string) {
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), new THREE.MeshStandardMaterial({ color, roughness: .58, metalness: .12 }));
    root.add(mesh);
    return mesh;
  }
  strip(weakRoute, .041, 42, p.signal);
  const driveRail = strip(powerRoute, .081, 28, p.power);

  let motionPath = new THREE.CurvePath<THREE.Vector3>();
  let previousCar = NaN, previousCounter = NaN;
  function place(carFloor: number, counterFloor: number) {
    if (carFloor === previousCar && counterFloor === previousCounter) return;
    previousCar = carFloor;
    previousCounter = counterFloor;
    car.position.y = floorY(carFloor);
    weight.position.y = floorY(counterFloor);
    rotor.rotation.z = -(car.position.y - floorY(1)) / sheaveRadius;
    ropes((i, line) => {
      const z = -.168 + line * .057;
      if (i === 0) return new THREE.Vector3(carX, car.position.y + 1.57, z);
      if (i === 27) return new THREE.Vector3(counterX, weight.position.y + 1.11, z);
      const theta = (26 - i) * Math.PI / 25;
      return new THREE.Vector3(axleX + sheaveRadius * Math.cos(theta), machineY + sheaveRadius * Math.sin(theta), z);
    });

    // The bend rises at roughly half the cabin travel. The fixed end stays on the shaft.
    const z = mountPoint[2], x1 = carX - .41, x2 = mountPoint[0], mid = (x1 + x2) / 2;
    const y = car.position.y;
    const bendY = Math.min(Math.min(y, mountPoint[1]) - .26, .17 + (y - floorY(1)) * .5);
    const carStart = new THREE.Vector3(x1, y, z);
    const fixed = new THREE.Vector3(...mountPoint);
    const elbow = new THREE.Vector3(x1, bendY + .25, z);
    const bottom = new THREE.Vector3(mid, bendY, z);
    const secondElbow = new THREE.Vector3(x2, bendY + .25, z);
    motionPath = new THREE.CurvePath<THREE.Vector3>();
    motionPath.add(new THREE.LineCurve3(carStart, elbow));
    motionPath.add(new THREE.QuadraticBezierCurve3(elbow, new THREE.Vector3(x1, bendY, z), bottom));
    motionPath.add(new THREE.QuadraticBezierCurve3(bottom, new THREE.Vector3(x2, bendY, z), secondElbow));
    motionPath.add(new THREE.LineCurve3(secondElbow, fixed));
    cable(i => motionPath.getPoint(i / 28));
  }
  place(1, 4);

  function parts(): LiftPart[] {
    const carY = car.position.y, weightY = weight.position.y;
    return [
      { id: 'brake', at: [axleX, machineY, .50], size: [1.23, .69, .37] },
      { id: 'controller', at: [-1.49, 9.19, .01], size: [.96, 1.23, .71] },
      { id: 'machine', at: [axleX, machineY, -.38], size: [1.69, 1.59, .65] },
      { id: 'counterweight', at: [counterX, weightY + .53, .01], size: [.68, 1.05, .58] },
      { id: 'curtain', at: [carX, carY + .72, .53], size: [1.10, 1.27, .11] },
      { id: 'travelCable', at: [mountPoint[0] - .19, Math.min(mountPoint[1], carY) - .16, .80], size: [.55, .47, .22] },
      { id: 'rope', at: [(axleX + counterX) / 2, machineY + .57, -.125], size: [.66, .40, .23] },
      { id: 'hallLock', at: [.53, floorY(Math.min(4, Math.max(1, Math.round(previousCar)))) + 1.31, front], size: [.22, .24, .20] },
    ];
  }

  return {
    root, place, parts, jaws, carDoors, hallDoors, hallDoorFaces, facade, shaftMaterial: shellMaterial,
    cabinLamp, panelLamp, brakeLamp, curtain, powerRoute, weakRoute, driveRail,
    get motionPath() { return motionPath; },
  };
}
