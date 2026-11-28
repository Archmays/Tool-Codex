import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TvScreenState } from './tv-circuit-model';

export type TvPartId = 'psu-board' | 'main-board' | 'tcon-board' | 'backlight-and-speakers';
export type Point = readonly [number, number, number];
export type TvRailId = 'mains' | 'standby' | 'main' | 'audio' | 'backlight' | 'image';

const bronze = '#a6703d', brass = '#cd9f61', silver = '#aeb7b4', ink = '#2e3b3d', slate = '#566769';
const green = '#568377', teal = '#37776f', ivory = '#e8dbc3', steel = '#667b7b';
const redZone = '#9b6e4e', lowZone = '#70835c', ceramic = '#d4c6a2';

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
  function axis(color: string, at: Point, radius: number, depth: number, segments = 14) {
    shape(new THREE.CylinderGeometry(radius, radius, depth, segments), color, at, [Math.PI / 2, 0, 0]);
  }
  function ring(color: string, at: Point, radius: number, tube: number, radial = 5, circles = 20) {
    shape(new THREE.TorusGeometry(radius, tube, radial, circles), color, at);
  }
  function finish() {
    const geometry = mergeGeometries(pieces);
    pieces.forEach(part => part.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  }
  return { shape, box, axis, ring, finish };
}

function rounded(width: number, height: number, radius: number, depth: number, chamfer: number) {
  const x = width / 2 - chamfer, y = height / 2 - chamfer, shape = new THREE.Shape();
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y); shape.quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius); shape.quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y); shape.quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius); shape.quadraticCurveTo(-x, -y, -x + radius, -y);
  return new THREE.ExtrudeGeometry(shape, {
    depth: depth - chamfer * 2, bevelEnabled: chamfer > 0, bevelThickness: chamfer,
    bevelSize: chamfer, bevelSegments: 2, curveSegments: 5,
  }).translate(0, 0, -(depth - chamfer * 2) / 2);
}

type Mark = {
  text: string; at: Point; width: number; height: number;
  fill: string; ink?: string; size?: number;
};
function printMarks(parent: THREE.Group, marks: readonly Mark[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 416;
  const cellHeight = 88;
  canvas.height = marks.length * cellHeight;
  const ctx = canvas.getContext('2d')!;
  const planes = marks.map((mark, index) => {
    const y = index * cellHeight;
    ctx.fillStyle = mark.fill;
    ctx.beginPath();
    ctx.roundRect(2, y + 2, 412, 84, 9);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = mark.ink ?? '#f5eddf';
    ctx.font = '650 ' + (mark.size ?? 57) + 'px system-ui, sans-serif';
    ctx.fillText(mark.text, 208, y + 45, 393);
    const plane = new THREE.PlaneGeometry(mark.width, mark.height);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) + marks.length - 1 - index) / marks.length);
    return plane.rotateY(Math.PI).translate(...mark.at);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(mergeGeometries(planes), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
  planes.forEach(plane => plane.dispose());
  parent.add(mesh);
  return mesh;
}

function makeDisplay(parent: THREE.Group) {
  const w = 640, h = 352;
  const scene = document.createElement('canvas'), canvas = document.createElement('canvas');
  scene.width = canvas.width = w;
  scene.height = canvas.height = h;
  const art = scene.getContext('2d')!, ctx = canvas.getContext('2d')!;
  const horizon = art.createLinearGradient(0, 0, 0, 220);
  horizon.addColorStop(0, '#6d6d6d'); horizon.addColorStop(.64, '#c3c3c3'); horizon.addColorStop(1, '#f1f1f1');
  art.fillStyle = horizon;
  art.fillRect(0, 0, w, h);
  const glow = art.createRadialGradient(441, 111, 2, 441, 111, 58);
  glow.addColorStop(0, '#fff'); glow.addColorStop(.45, '#f5f5f5'); glow.addColorStop(.66, '#ffffff33'); glow.addColorStop(1, '#fff0');
  art.fillStyle = glow;
  art.fillRect(344, 33, 186, 170);
  const ridges: readonly [shade: number, points: readonly number[], base: number][] = [
    [163, [181, 178, 115, 158, 141, 188, 158, 147, 184, 160, 209, 185, 197], 250],
    [144, [180, 210, 210, 177, 166, 156, 181, 157, 178, 199, 207, 191, 176], 260],
    [108, [203, 194, 218, 213, 229, 195, 198, 219, 212, 243, 236, 203, 211], 276],
    [80, [235, 226, 219, 241, 251, 244, 253, 264, 280, 270, 239, 224, 208], 353],
    [46, [274, 278, 284, 277, 285, 298, 298, 312, 306, 289, 286, 271, 260], 353],
  ];
  for (const [shade, ridge, base] of ridges) {
    const fog = art.createLinearGradient(0, 158, 0, base);
    fog.addColorStop(0, 'rgb(' + [shade, shade, shade].join(',') + ')');
    const bottom = Math.min(255, shade + 28);
    fog.addColorStop(1, 'rgb(' + [bottom, bottom, bottom].join(',') + ')');
    art.fillStyle = fog;
    art.beginPath();
    ridge.forEach((point, i) => art.lineTo(i * w / 12, point));
    art.lineTo(w, base); art.lineTo(0, base); art.closePath(); art.fill();
  }
  art.strokeStyle = '#9f9f9f';
  art.lineWidth = 1.4;
  for (let i = 0; i < 7; i++) {
    art.beginPath(); art.moveTo(291 + i * 5, 285 + i * 4);
    art.quadraticCurveTo(352 - i * 8, 273 + i * 7, 454 + i * 4, 300 + i * 5);
    art.stroke();
  }
  const picture = art.getImageData(0, 0, w, h).data;
  const display = ctx.createImageData(w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(6.96, 3.80), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  screen.position.set(0, 2.84, .257);
  parent.add(screen);

  let before = '';
  function update(state: TvScreenState, red: number, green: number, blue: number, pixels: boolean) {
    const signature = [state, red, green, blue, pixels].join(':');
    if (signature === before) return;
    before = signature;
    if (state === 'normal-picture') {
      for (let offset = 0; offset < picture.length; offset += 4) {
        const light = picture[offset] / 255;
        display.data[offset] = Math.round(red * 2.55 * light);
        display.data[offset + 1] = Math.round(green * 2.55 * light);
        display.data[offset + 2] = Math.round(blue * 2.55 * light);
        display.data[offset + 3] = 255;
      }
      ctx.putImageData(display, 0, 0);
      if (pixels) {
        // In the center of the screen, a small clear sample exposes a regular RGB pixel matrix.
        const left = 252, top = 137, unit = 15, cellHeight = 12;
        ctx.fillStyle = '#222825';
        ctx.fillRect(left - 6, top - 6, unit * 9 + 12, cellHeight * 6 + 12);
        ctx.strokeStyle = '#c6c5a3';
        ctx.strokeRect(left - 6, top - 6, unit * 9 + 12, cellHeight * 6 + 12);
        const channels = ['rgb(' + Math.round(red * 2.55) + ',0,0)', 'rgb(0,' + Math.round(green * 2.55) + ',0)', 'rgb(0,0,' + Math.round(blue * 2.55) + ')'];
        for (let row = 0; row < 6; row++) {
          for (let group = 0; group < 9; group++) {
            channels.forEach((color, channel) => {
              ctx.fillStyle = color;
              ctx.fillRect(left + unit * group + 5 * channel, top + cellHeight * row, 4, 10);
            });
          }
        }
      }
    } else {
      const bright = state === 'white-glow-no-image';
      const field = ctx.createRadialGradient(w * .5, h * .45, 25, w * .5, h * .53, 363);
      field.addColorStop(0, bright ? '#fffefb' : '#282e31');
      field.addColorStop(1, bright ? '#eae9df' : '#171c1d');
      ctx.fillStyle = field;
      ctx.fillRect(0, 0, w, h);
    }
    map.needsUpdate = true;
  }
  return { update };
}

export function createTvGeometry() {
  const root = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .64, metalness: .22 });
  const body = batch(root, metal);
  body.shape(rounded(7.24, 4.06, .125, .26, .035), ink, [0, 2.84, .115]);
  body.box('#526464', [0, .872, .165], [7.13, .075, .235]);
  body.shape(rounded(7.05, 3.88, .115, .11, .024), '#b6bdb0', [0, 2.86, -.06]);
  for (const x of [-2.55, 2.55]) {
    const side = Math.sign(x);
    body.box(ink, [x, .55, -.035], [.23, .66, .39], [0, .13 * side, .30 * side]);
    body.box(slate, [x + .125 * side, .234, -.075], [.36, .10, 1.17], [0, -.32 * side, 0]);
    body.box(silver, [x + .125 * side, .29, -.075], [.245, .044, 1.10], [0, -.32 * side, 0]);
  }
  body.box('#b1b8ac', [0, 4.54, -.141], [6.60, .12, .035]);
  body.box('#748681', [0, 1.16, -.18], [6.65, .11, .08]);
  for (const x of [-3.23, 3.23]) {
    body.box('#a7b1a6', [x, 2.85, -.153], [.141, 3.18, .063]);
    for (const y of [1.38, 2.84, 4.32]) {
      body.axis(slate, [x, y, -.189], .037, .026, 10);
      body.box(silver, [x, y, -.205], [.037, .008, .012], [0, 0, .55]);
    }
  }

  // Six diffuse white LED strips sit behind the logic and power boards.
  const ledStrips = batch(root, metal);
  const ledDies = batch(root, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .57, emissive: '#fbdea8', emissiveIntensity: .26 }));
  for (let row = 0; row < 6; row++) {
    const y = 1.41 + row * .58;
    ledStrips.box('#98a9a1', [0, y, -.153], [6.30, .129, .059]);
    ledStrips.box('#d5d3b9', [0, y + .023, -.19], [6.22, .078, .031]);
    for (const x of [-2.87, -2.32, -1.76, -1.20, -.64, -.08, .48, 1.04, 1.60, 2.16, 2.72]) {
      ledDies.box('#fdf3d5', [x, y + .027, -.224], [.115, .059, .035]);
    }
  }
  ledStrips.finish();
  const backlight = ledDies.finish();
  const status = new THREE.Mesh(new THREE.SphereGeometry(.028, 14, 8), new THREE.MeshBasicMaterial({ color: '#8ccca1', toneMapped: false }));
  status.position.set(0, .848, .299);
  root.add(status);
  const display = makeDisplay(root);

  // A board's component heights above its substrate face the removable rear cover.
  const board = batch(root, metal);
  board.shape(rounded(2.49, 2.31, .075, .071, .012), lowZone, [1.78, 2.71, -.285]);
  board.box(redZone, [2.42, 2.71, -.329], [1.15, 2.216, .020]);
  board.box('#cec8aa', [1.844, 2.716, -.349], [.031, 2.23, .009]);
  for (let i = 0; i < 11; i++) board.box(ivory, [1.913, 1.65 + i * .193, -.351], [.022, .108, .010]);
  for (const x of [.625, 2.92]) for (const y of [1.655, 3.76]) board.axis('#e0d0a9', [x, y, -.339], .051, .045, 12);
  function coil(x: number, y: number, radius: number, tint: string) {
    board.axis(ink, [x, y, -.414], radius * .90, .16, 14);
    for (let i = 0; i < 4; i++) board.ring(tint, [x, y, -.400 - i * .036], radius, radius * .122);
  }
  function cap(x: number, y: number, radius: number, color: string) {
    board.axis(color, [x, y, -.438], radius, .225, 16);
    board.axis(silver, [x, y, -.559], radius * .94, .021, 16);
    board.box(steel, [x, y, -.574], [radius * 1.25, .012, .006]);
    board.box(steel, [x, y, -.574], [.012, radius * 1.25, .006]);
  }
  for (const [x, y] of [[2.61, 3.12], [2.58, 2.63]]) cap(x, y, .22, '#5c554a');
  cap(1.05, 2.00, .10, slate);
  cap(.815, 2.00, .10, slate);
  coil(2.43, 2.16, .147, brass);
  coil(1.11, 3.05, .175, bronze);
  board.box('#624b35', [1.77, 2.82, -.447], [.63, .52, .207]);
  board.box('#d3a45e', [1.77, 2.82, -.565], [.45, .41, .066]);
  for (const y of [2.72, 2.92]) board.box('#756448', [1.77, y, -.608], [.34, .030, .015]);
  const fuse = new THREE.CylinderGeometry(.058, .058, .45, 16);
  board.shape(fuse, '#eee1c8', [2.63, 1.86, -.439], [0, 0, Math.PI / 2]);
  for (const x of [2.407, 2.853]) board.box(brass, [x, 1.86, -.436], [.082, .147, .140]);
  board.box('#e4d2ab', [.637, 3.41, -.394], [.18, .57, .102]);
  board.box('#604d3e', [2.86, 1.555, -.401], [.22, .16, .128]);
  for (const x of [2.20, 2.28, 2.36, 2.44, 2.52, 2.60]) board.box(brass, [x, 3.530, -.357], [.041, .24, .013]);
  for (const y of [2.22, 2.40, 3.29, 3.58]) board.box(brass, [1.26, y, -.353], [.40, .037, .013]);

  board.shape(rounded(2.28, 1.76, .09, .088, .012), teal, [-1.735, 2.61, -.275]);
  for (const x of [-2.79, -.68]) for (const y of [1.84, 3.35]) board.axis(silver, [x, y, -.336], .043, .042, 12);
  board.box(ink, [-1.72, 2.69, -.392], [.83, .69, .164]);
  board.box('#a0afa4', [-1.72, 2.69, -.485], [.77, .59, .036]);
  for (let i = 0; i < 9; i++) board.box(i % 2 === 0 ? '#94a6a2' : '#788d8a', [-2.038 + i * .079, 2.69, -.533], [.040, .57, .080]);
  for (let i = 0; i < 3; i++) {
    const y = 2.15 + i * .36;
    board.box(silver, [-2.775, y, -.433], [.253, .26, .178]);
    board.box(ink, [-2.777, y, -.531], [.187, .113, .022]);
  }
  board.box('#8a5546', [-1.9, 1.86, -.391], [.23, .125, .117]);
  board.axis('#8cb4ba', [-1.9, 1.85, -.457], .049, .021);
  for (const [x, y] of [[-1.04, 2.42], [-1.21, 2.15], [-.94, 2.09], [-2.26, 3.19]]) cap(x, y, .079, steel);
  for (let i = 0; i < 8; i++) {
    board.box('#759d74', [-2.43 + i * .15, 3.18, -.334], [.077, .28, .017]);
    board.box(ink, [-2.459 + i * .15, 3.25, -.352], [.082, .076, .014]);
  }
  board.box(ivory, [-.627, 2.98, -.361], [.13, .62, .113]);
  board.box('#335860', [-.482, 3.25, -.370], [.47, .18, .097]);
  const pcb = board.finish();

  const logic = batch(root, metal);
  logic.shape(rounded(2.04, .48, .06, .067, .009), '#4e7184', [-.065, 4.005, -.308]);
  logic.box('#313d46', [-.025, 4.011, -.371], [.385, .268, .070]);
  const ribbon = '#cba470';
  for (const x of [-.71, -.35, .24, .60]) {
    logic.box(ivory, [x, 4.193, -.366], [.244, .108, .062]);
    logic.box(ribbon, [x, 4.355, -.342], [.200, .260, .044], [-.13, 0, 0]);
    logic.box('#e0c599', [x, 4.520, -.303], [.193, .104, .041], [-.38, 0, 0]);
    for (let pin = 0; pin < 6; pin++) logic.box('#a97b4b', [x - .076 + pin * .030, 4.368, -.368], [.009, .205, .010]);
  }
  for (let i = 0; i < 10; i++) logic.box('#8db6be', [-.913 + i * .188, 3.846, -.352], [.070, .077, .018]);
  logic.finish();

  const casing = batch(root, metal);
  const cones: THREE.Group[] = [];
  for (const x of [-2.283, 2.283]) {
    casing.shape(rounded(1.363, .608, .14, .256, .055), '#3c4e51', [x, 1.242, -.288]);
    casing.shape(rounded(1.15, .469, .106, .08, .02), '#253035', [x, 1.242, -.441]);
    const cone = new THREE.Group();
    cone.position.set(x, 1.242, -.485);
    root.add(cone);
    const driver = batch(cone, metal);
    for (const center of [-.294, .294]) {
      driver.axis('#545e5e', [center, 0, 0], .203, .045, 18);
      driver.ring('#a5aba3', [center, 0, -.027], .168, .020, 6, 20);
      driver.axis('#313e43', [center, 0, -.024], .147, .028, 18);
      driver.axis('#7d8c87', [center, 0, -.051], .072, .035, 16);
    }
    driver.finish();
    cones.push(cone);
  }
  casing.finish();
  body.finish();

  const coverMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, metalness: .12 });
  const cover = new THREE.Group();
  root.add(cover);
  const shell = batch(cover, coverMaterial);
  shell.shape(rounded(7.11, 3.94, .20, .115, .044), '#5b6a69', [0, 2.84, -.650]);
  shell.shape(rounded(5.96, 2.77, .21, .08, .030), '#627270', [0, 2.69, -.720]);
  shell.shape(rounded(3.06, .70, .105, .06, .018), '#526260', [0, 1.465, -.755]);
  for (const y of [3.95, 4.05, 4.15]) for (let i = 0; i < 24; i++) shell.box('#354647', [-2.57 + i * .222, y, -.712], [.137, .032, .022]);
  for (const x of [-.82, .82]) for (const y of [2.38, 3.35]) {
    shell.axis('#a4ada4', [x, y, -.774], .059, .015, 12);
    shell.axis('#364c4d', [x, y, -.784], .031, .011, 10);
  }
  for (const x of [-2.66, 2.66]) for (let i = 0; i < 9; i++) shell.box('#293f41', [x - .30 + i * .075, 1.355, -.713], [.044, .217, .019]);
  shell.box('#263335', [2.93, 1.052, -.720], [.31, .181, .079]);
  shell.finish();

  const coverMarks = printMarks(cover, [
    { text: 'LCD  /  LED', at: [0, 3.78, -.765], width: 1.31, height: .227, fill: '#435654' },
    { text: '电源输入  ·  220 V~', at: [1.99, 1.477, -.769], width: 1.32, height: .238, fill: '#444d42', size: 51 },
    { text: 'HDMI  ·  音频', at: [-.35, 1.468, -.801], width: 1.27, height: .243, fill: '#314544' },
  ]);
  printMarks(root, [
    { text: '电源板', at: [2.372, 3.692, -.366], width: .85, height: .191, fill: '#6d4835' },
    { text: '220 V  /  高压', at: [2.58, 3.39, -.366], width: .82, height: .145, fill: '#925f3f', size: 48 },
    { text: '电容余电', at: [2.41, 2.40, -.576], width: .69, height: .14, fill: '#694b39', size: 51 },
    { text: '隔离边界', at: [1.866, 1.706, -.364], width: .60, height: .126, fill: '#ece1c5', ink: '#4f524c', size: 61 },
    { text: '12 V  ·  5 V', at: [1.10, 3.596, -.361], width: .76, height: .149, fill: '#4c6b54', size: 50 },
    { text: '主板', at: [-2.164, 3.373, -.362], width: .81, height: .155, fill: '#285958' },
    { text: 'T-CON  逻辑板', at: [-.05, 4.032, -.416], width: 1.01, height: .156, fill: '#38546a', size: 51 },
    { text: 'LED 白光背光', at: [1.453, 4.396, -.225], width: 1.11, height: .151, fill: '#66786f', size: 52 },
  ]);

  const railColors: Record<TvRailId, string> = { mains: '#c85a32', standby: '#2a9d8f', main: '#d99b26', audio: '#d99b26', backlight: '#e3b269', image: '#766d9c' };
  const railData: { id: TvRailId; points: readonly Point[]; radius: number }[] = [
    { id: 'mains', points: [[3.41, .36, -.749], [3.28, .52, -.744], [3.16, .75, -.716], [2.92, 1.20, -.675], [2.87, 1.54, -.631], [2.65, 1.82, -.541]], radius: .047 },
    { id: 'standby', points: [[.571, 3.42, -.484], [.434, 3.538, -.538], [-.52, 3.562, -.522], [-.91, 3.31, -.480]], radius: .034 },
    { id: 'main', points: [[.573, 3.13, -.485], [.42, 3.024, -.546], [-.118, 2.85, -.529], [-.56, 2.71, -.485]], radius: .047 },
    { id: 'audio', points: [[-1.958, 1.85, -.466], [-1.56, 1.58, -.448], [-.894, 1.46, -.422], [.464, 1.44, -.422], [1.36, 1.376, -.441], [1.644, 1.25, -.454]], radius: .032 },
    { id: 'backlight', points: [[1.44, 3.868, -.388], [1.694, 3.996, -.373], [2.83, 4.150, -.214], [3.012, 4.310, -.230]], radius: .038 },
    { id: 'image', points: [[-.7, 3.244, -.43], [-.54, 3.37, -.485], [-.179, 3.633, -.499], [-.06, 3.762, -.395]], radius: .051 },
  ];
  const rails = railData.map(({ id, points, radius }) => {
    const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    const tint = railColors[id];
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, radius, 7, false), new THREE.MeshStandardMaterial({
      color: tint, roughness: .55, metalness: .15, emissive: tint, emissiveIntensity: .12,
    }));
    root.add(mesh);
    return { id, curve, mesh, color: new THREE.Color(tint), length: curve.getLength() };
  });
  const plug = batch(root, metal);
  plug.shape(rounded(.30, .257, .057, .19, .02), '#695847', [3.421, .327, -.748], [0, 0, -.36]);
  for (const x of [3.354, 3.484]) plug.box('#aa9570', [x, .164, -.743], [.058, .156, .061], [0, 0, -.36]);
  plug.finish();

  const parts: { id: TvPartId; at: Point; size: Point }[] = [
    { id: 'psu-board', at: [1.78, 2.715, -.415], size: [2.60, 2.37, .42] },
    { id: 'main-board', at: [-1.735, 2.61, -.385], size: [2.33, 1.84, .355] },
    { id: 'tcon-board', at: [-.065, 4.14, -.35], size: [2.08, .79, .28] },
    { id: 'backlight-and-speakers', at: [-2.283, 1.23, -.38], size: [1.39, .65, .38] },
    { id: 'backlight-and-speakers', at: [2.47, 4.20, -.223], size: [1.1, .27, .13] },
  ];
  return { root, cover, coverMaterial, coverMarks, display, status, pcb, backlight, cones, rails, parts };
}
