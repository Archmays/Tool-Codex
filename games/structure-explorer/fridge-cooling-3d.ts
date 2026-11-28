import * as THREE from 'three';
import { StudioStage } from './studio-stage';
import { createFridgeGeometry, type FridgePartId, type Point } from './fridge-cooling-geometry';

export type { FridgePartId } from './fridge-cooling-geometry';
export type FridgeView = 'overview' | 'compressor-closeup' | 'interior-feel' | 'rear-coil';
export type FridgeSceneState = {
  shellReveal: number;
  cameraView: FridgeView;
  selectedPart: FridgePartId | null;
  plugged: boolean;
  compressorRunning: boolean;
  doorClosed: boolean;
  rearClear: boolean;
  warmSoupLoaded: boolean;
  rearCoilTempC: number;
  fridgeTempC: number;
  freezerTempC: number;
};

type View = { center: Point; yaw: number; pitch: number; width: number; height: number };
const views: Record<FridgeView, View> = {
  overview: { center: [0, 3.12, -.01], yaw: -.64, pitch: .095, width: 4.68, height: 7.10 },
  'compressor-closeup': { center: [.36, .91, -.754], yaw: -2.72, pitch: .30, width: 3.63, height: 2.59 },
  'interior-feel': { center: [0, 3.22, .11], yaw: -.29, pitch: .056, width: 4.06, height: 6.62 },
  'rear-coil': { center: [0, 3.18, -.97], yaw: -2.76, pitch: .085, width: 4.56, height: 7.17 },
};

function blend(from: View, to: View, t: number): View {
  const mix = THREE.MathUtils.lerp;
  return {
    center: [mix(from.center[0], to.center[0], t), mix(from.center[1], to.center[1], t), mix(from.center[2], to.center[2], t)],
    yaw: mix(from.yaw, to.yaw, t),
    pitch: mix(from.pitch, to.pitch, t),
    width: mix(from.width, to.width, t),
    height: mix(from.height, to.height, t),
  };
}

function eased(now: number, start: number, duration: number) {
  const amount = start ? THREE.MathUtils.clamp((now - start) / duration, 0, 1) : 1;
  return 1 - (1 - amount) ** 3;
}

const UP = new THREE.Vector3(0, 1, 0);
const particleCount = 74;
const doorAngle = 14 * Math.PI / 180;

export function mountFridge3d(host: HTMLElement, onSelect: (part: FridgePartId) => void) {
  const stage = new StudioStage(host, resize);
  const model = createFridgeGeometry();
  const { root, shell, housingMaterial, doorPaint, fridgeDoor, wall, innerLiner, compressor, soup, pipes, parts, temperatures } = model;
  const canvas = stage.canvas;
  canvas.id = 'fridge-cooling-3d';
  canvas.setAttribute('aria-label', '冰箱剖面三维模型。可点选零件，也可使用下方部件按钮。');
  canvas.style.touchAction = 'pan-y pinch-zoom';
  host.prepend(canvas);
  stage.scene.add(root);

  const dotsGeometry = new THREE.SphereGeometry(1, 7, 5);
  const arrowGeometry = new THREE.ConeGeometry(.51, 1.68, 7);
  const beads = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(
    dotsGeometry, new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false }), particleCount,
  );
  beads.frustumCulled = false;
  beads.renderOrder = 4;
  beads.count = 0;
  root.add(beads);
  const ambient = new THREE.InstancedMesh(
    arrowGeometry, new THREE.MeshBasicMaterial({ transparent: true, opacity: .82, depthWrite: false, toneMapped: false }), 12,
  );
  ambient.frustumCulled = false;
  ambient.renderOrder = 3;
  ambient.count = 0;
  root.add(ambient);

  const box = new THREE.BoxGeometry();
  const rayPaint = new THREE.MeshBasicMaterial();
  const pickBoxes = parts.map(part => {
    const cube = new THREE.Mesh(box, rayPaint);
    cube.position.set(...part.at);
    cube.scale.set(...part.size);
    cube.userData.id = part.id;
    cube.visible = false;
    root.add(cube);
    return cube;
  });
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({
    color: '#9b6c50', transparent: true, opacity: .83, depthTest: false,
  }));
  outline.renderOrder = 6;
  root.add(outline);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = new THREE.Vector2(), ray = new THREE.Raycaster();
  const pose = new THREE.Object3D(), targetPoint = new THREE.Vector3(), tangent = new THREE.Vector3();
  const tint = new THREE.Color();
  const hot = new THREE.Color('#ec825f'), coolAir = new THREE.Color('#75b1bc'), warmAir = new THREE.Color('#ce815b');
  const lengths = pipes.map((_, index) => pipes.slice(0, index).reduce((sum, pipe) => sum + pipe.length, 0));
  const totalLength = pipes.reduce((sum, pipe) => sum + pipe.length, 0);

  let state: FridgeSceneState | undefined;
  let current = views.overview, sourceView = current;
  let viewStart = 0, shellStart = 0, doorStart = 0, last = 0, elapsed = 0;
  let reveal = 65, sourceReveal = 65, door = 0, sourceDoor = 0;
  let active = true, visible = true, blurred = false, contextLost = false, disposed = false;
  let track: { id: number; x: number; y: number } | undefined;
  let renderer: THREE.WebGLRenderer | undefined;
  shell.onAfterRender = ref => { renderer = ref; };
  compressor.onAfterRender = ref => { renderer = ref; };
  for (const pipe of pipes) pipe.mesh.onAfterRender = ref => { renderer = ref; };

  function drawable() {
    return Boolean(state && active && !disposed && !document.hidden && !contextLost &&
      ((visible && !blurred) || !host.dataset.threeReady) && host.clientWidth && host.clientHeight);
  }

  function moveRefrigerant(now: number, running: boolean, heat: number) {
    const animated = running && !reduced.matches;
    if (animated && last) elapsed += Math.min(45, now - last) / 1000;
    last = animated ? now : 0;
    beads.geometry = animated ? dotsGeometry : arrowGeometry;
    const count = reveal < 18 || !running ? 0 : animated ? particleCount : 47;
    for (let i = 0; i < count; i++) {
      const distance = ((i / count + .017) * totalLength + (animated ? elapsed * 2.15 : 0)) % totalLength;
      let section = lengths.length - 1;
      while (lengths[section] > distance) section--;
      const pipe = pipes[section];
      const t = (distance - lengths[section]) / pipe.length;
      pipe.curve.getPointAt(t, pose.position);
      const rear = Math.cos(current.yaw) < 0;
      pose.position.z += rear ? -.036 : .035;
      const size = section === 3 ? .022 : .043;
      pose.scale.setScalar(size * (animated ? 1 : 2.10));
      if (animated) pose.quaternion.identity();
      else pose.quaternion.setFromUnitVectors(UP, pipe.curve.getTangentAt(t, tangent));
      pose.updateMatrix();
      beads.setMatrixAt(i, pose.matrix);
      const blendAt = section === 1 ? Math.max(0, (t - .73) / .27) : t;
      tint.copy(pipe.from).lerp(pipe.to, blendAt);
      if (section === 2) tint.lerp(hot, heat * .48);
      beads.setColorAt(i, tint);
    }
    beads.count = count;
    if (count) {
      beads.instanceMatrix.needsUpdate = true;
      if (beads.instanceColor) beads.instanceColor.needsUpdate = true;
    }
    return animated && count > 0;
  }

  function showAir(reading: FridgeSceneState) {
    let count = 0;
    function arrow(at: Point, direction: Point, width: number, color: THREE.Color) {
      pose.position.set(...at);
      pose.quaternion.setFromUnitVectors(UP, tangent.set(...direction).normalize());
      pose.scale.set(width, width * 1.77, width);
      pose.updateMatrix();
      ambient.setMatrixAt(count, pose.matrix);
      ambient.setColorAt(count++, color);
    }
    if (!reading.doorClosed && Math.cos(current.yaw) > .15) {
      for (const y of [2.83, 3.154, 3.46]) arrow([-1.415, y, 1.49], [.72, 0, -.9], .119, warmAir);
      for (const y of [1.29, 1.60, 1.87]) arrow([-1.43, y, 1.64], [-.53, -.24, .88], .103, coolAir);
    }
    if (!reading.rearClear && Math.cos(current.yaw) < -.3) {
      for (const x of [-.82, 0, .82]) {
        for (const y of [3.93, 5.23]) arrow([x, y, -1.24], [.04, .94, -.12], .108, hot);
      }
    }
    ambient.count = count;
    if (count) {
      ambient.instanceMatrix.needsUpdate = true;
      if (ambient.instanceColor) ambient.instanceColor.needsUpdate = true;
    }
  }

  function draw(now = performance.now()) {
    if (!state || !drawable()) return;
    const reading = state;
    const viewT = eased(now, viewStart, 295), shellT = eased(now, shellStart, 240), doorT = eased(now, doorStart, 250);
    current = blend(sourceView, views[reading.cameraView], viewT);
    reveal = THREE.MathUtils.lerp(sourceReveal, reading.shellReveal, shellT);
    door = THREE.MathUtils.lerp(sourceDoor, reading.doorClosed ? 0 : doorAngle, doorT);
    if (viewT === 1) viewStart = 0;
    if (shellT === 1) shellStart = 0;
    if (doorT === 1) doorStart = 0;
    fridgeDoor.rotation.y = door;

    shell.visible = reveal < 99.8;
    const doorsFade = (1 - reveal / 100) ** 1.51;
    housingMaterial.opacity = doorsFade;
    doorPaint.opacity = doorsFade;
    const transparent = reveal >= 2;
    housingMaterial.depthWrite = doorPaint.depthWrite = !transparent;
    if (transparent !== doorPaint.transparent) {
      housingMaterial.transparent = doorPaint.transparent = transparent;
      housingMaterial.needsUpdate = doorPaint.needsUpdate = true;
    }
    innerLiner.material.opacity = .63 - .0051 * reveal;
    soup.visible = reading.warmSoupLoaded && reveal > 22;
    wall.visible = !reading.rearClear;
    temperatures.text.visible = reveal > 28;
    temperatures.update(reading.freezerTempC, reading.fridgeTempC);
    const heat = THREE.MathUtils.clamp((reading.rearCoilTempC - 37) / 26, 0, 1);
    for (const pipe of pipes) {
      if (pipe.id === 'condenser') {
        pipe.mesh.material.emissiveIntensity = .10 + .58 * heat;
        pipe.mesh.material.color.set('#faf6ed').lerp(hot, heat * .65);
      }
    }

    const shown = parts.find(part => part.id === reading.selectedPart);
    outline.visible = Boolean(shown && reveal > 25);
    if (shown) {
      outline.position.set(...shown.at);
      outline.scale.set(...shown.size).multiplyScalar(1.07);
    }

    root.rotation.set(current.pitch, current.yaw, 0);
    root.position.copy(targetPoint.set(...current.center).applyQuaternion(root.quaternion)).negate();
    const aspect = Math.max(.3, host.clientWidth / host.clientHeight);
    const height = Math.max(current.height, current.width / aspect);
    stage.frame({ orthographic: true, width: height * aspect, height, zoom: 1 });
    const close = reading.cameraView === 'compressor-closeup';
    stage.contact({ x: .07, y: close ? -.86 : -3.08, width: 4.8, height: 1.12, opacity: close ? .33 : .75, angle: .086 });
    const flowing = moveRefrigerant(now, reading.plugged && reading.compressorRunning, heat);
    showAir(reading);
    stage.render();
    host.dataset.threeReady = 'true';
    if (renderer) {
      const { calls, triangles, frame } = renderer.info.render;
      host.dataset.drawCalls = String(calls);
      host.dataset.triangles = String(triangles);
      host.dataset.renderFrame = String(frame);
    }
    if (!reduced.matches && visible && !blurred && (viewStart || shellStart || doorStart || flowing)) stage.requestFrame(draw);
  }

  function resize() {
    if (!drawable()) return;
    stage.resize();
    draw();
  }
  function update(next: FridgeSceneState) {
    if (disposed) return;
    const animate = Boolean(state && next.plugged && visible && active && !reduced.matches);
    const now = performance.now();
    if (state?.cameraView !== next.cameraView) {
      sourceView = current;
      viewStart = animate ? now : 0;
      track = undefined;
    }
    if (state?.shellReveal !== next.shellReveal) {
      sourceReveal = reveal;
      shellStart = animate ? now : 0;
    }
    if (state?.doorClosed !== next.doorClosed) {
      sourceDoor = door;
      doorStart = animate ? now : 0;
    }
    if (!next.plugged) {
      viewStart = shellStart = doorStart = 0;
      elapsed = last = 0;
    }
    state = next;
    if (drawable()) stage.requestFrame(draw);
  }

  function pause() {
    track = undefined;
    last = 0;
    stage.cancelFrame();
  }

  const events = new AbortController();
  const options = { signal: events.signal };
  const intersection = new IntersectionObserver(records => {
    visible = Boolean(records.at(-1)?.isIntersecting);
    if (visible && drawable()) stage.requestFrame(draw);
    else pause();
  });
  intersection.observe(host);
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !active || contextLost) return;
    track = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (track?.id === event.pointerId && Math.hypot(event.clientX - track.x, event.clientY - track.y) > 8) track = undefined;
  }, options);
  canvas.addEventListener('pointerup', event => {
    if (track?.id !== event.pointerId) return;
    const { x, y } = track;
    track = undefined;
    if (Math.hypot(event.clientX - x, event.clientY - y) > 8) return;
    const r = canvas.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) return;
    pointer.set((event.clientX - r.left) / r.width * 2 - 1, 1 - (event.clientY - r.top) / r.height * 2);
    ray.setFromCamera(pointer, stage.camera);
    const rear = Math.cos(current.yaw) < -.15;
    const hit = ray.intersectObjects(pickBoxes, false).find(result => {
      const part = result.object.userData.id;
      if (reveal < 22) return part === 'foam-and-gasket';
      return rear || part !== 'condenser-grid';
    });
    if (hit) onSelect(hit.object.userData.id as FridgePartId);
  }, options);
  canvas.addEventListener('pointercancel', () => { track = undefined; }, options);
  canvas.addEventListener('lostpointercapture', () => { track = undefined; }, options);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    pause();
    delete host.dataset.threeReady;
  }, options);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    stage.restoreEnvironment();
    resize();
  }, options);
  function freeze() { blurred = true; pause(); }
  function resume() {
    blurred = false;
    if (drawable()) stage.requestFrame(draw);
  }
  window.addEventListener('blur', freeze, options);
  window.addEventListener('focus', resume, options);
  window.addEventListener('pagehide', event => { if (event.persisted) freeze(); else destroy(); }, options);
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); }, options);
  window.addEventListener('scroll', () => { track = undefined; }, { ...options, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) freeze(); else resume(); }, options);
  reduced.addEventListener('change', () => {
    viewStart = shellStart = doorStart = 0;
    if (drawable()) stage.requestFrame(draw);
  }, options);

  function destroy() {
    if (disposed) return;
    disposed = true;
    pause();
    events.abort();
    intersection.disconnect();
    delete host.dataset.threeReady;
    delete host.dataset.drawCalls;
    delete host.dataset.triangles;
    delete host.dataset.renderFrame;
    if (beads.geometry === arrowGeometry) dotsGeometry.dispose();
    stage.dispose();
  }

  stage.resize();
  return {
    update,
    destroy,
    setActive(next: boolean) {
      active = next;
      if (next) resize();
      else pause();
    },
  };
}
