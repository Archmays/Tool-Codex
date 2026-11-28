import * as THREE from 'three';
import { StudioStage } from './studio-stage';
import { createEvGeometry, type EvRoute, type Point } from './ev-circuit-geometry';

export type EvView = 'overview' | 'battery' | 'motor' | 'low-voltage';
export type EvSceneState = {
  cameraView: EvView;
  shellReveal: number;
  selectedPart: string | null;
  driveMode: 'park' | 'ac-charge' | 'dc-charge' | 'drive' | 'regen';
  hvContactorClosed: boolean;
  headlightsOn: boolean;
  lvBatteryOk: boolean;
  flowDirection: 'to-battery' | 'to-motor' | 'idle';
  signalActive: boolean;
  wheelRpmFactor: number;
  powerKw: number;
};

type Angle = { target: Point; pitch: number; yaw: number; width: number; height: number };
const views: Record<EvView, Angle> = {
  overview: { target: [.03, 1.03, .08], pitch: .51, yaw: .34, width: 8.75, height: 4.72 },
  battery: { target: [-.02, .64, .01], pitch: .77, yaw: .22, width: 5.62, height: 3.48 },
  motor: { target: [-1.84, .75, -.01], pitch: .80, yaw: .33, width: 4.65, height: 3.12 },
  'low-voltage': { target: [-2.15, .87, .53], pitch: .66, yaw: .23, width: 4.27, height: 3.01 },
};

const phases = 164;
const vertical = new THREE.Vector3(0, 1, 0);

function flowFor(route: EvRoute, state: EvSceneState): 1 | -1 | 0 {
  if (route.kind === 'lv') {
    if (!state.signalActive || !state.lvBatteryOk) return 0;
    if (route.id === 'lights') return state.headlightsOn ? 1 : 0;
    return state.hvContactorClosed && (state.driveMode === 'drive' || state.driveMode === 'regen') ? 1 : 0;
  }
  if (!state.hvContactorClosed || state.flowDirection === 'idle') return 0;
  switch (route.id) {
    case 'pack':
    case 'phase':
      if (state.driveMode !== 'drive' && state.driveMode !== 'regen') return 0;
      return state.flowDirection === 'to-battery' ? -1 : 1;
    case 'ac':
    case 'obc':
      return state.driveMode === 'ac-charge' ? 1 : 0;
    case 'dc':
      return state.driveMode === 'dc-charge' ? 1 : 0;
    case 'dcDc':
      return state.lvBatteryOk && state.signalActive ? 1 : 0;
    default:
      return 0;
  }
}

function blendFactor(now: number, start: number, duration: number) {
  const t = start ? THREE.MathUtils.clamp((now - start) / duration, 0, 1) : 1;
  return 1 - (1 - t) ** 3;
}

function blendView(from: Angle, to: Angle, ratio: number): Angle {
  const mix = THREE.MathUtils.lerp;
  return {
    target: [mix(from.target[0], to.target[0], ratio), mix(from.target[1], to.target[1], ratio), mix(from.target[2], to.target[2], ratio)],
    pitch: mix(from.pitch, to.pitch, ratio), yaw: mix(from.yaw, to.yaw, ratio),
    width: mix(from.width, to.width, ratio), height: mix(from.height, to.height, ratio),
  };
}

export function createEvCircuit3D(host: HTMLElement, onPick: (id: string) => void) {
  const studio = new StudioStage(host, resize);
  const car = createEvGeometry();
  const { root, shell, glass, packLid, wheels, lights, hv, lv, status, plug, contactorHandle, rotor } = car;
  const canvas = studio.canvas;
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  canvas.id = 'ev-circuit-3d';
  canvas.setAttribute('aria-label', '电动车三维模型。点选部件查看，也可以用下方按钮观察相同零件。');
  host.prepend(canvas);
  studio.scene.add(root);

  const highlightBox = new THREE.BoxGeometry(1, 1, 1);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(highlightBox), new THREE.LineBasicMaterial({ color: '#a04d1f', transparent: true, depthTest: false, opacity: .83 }));
  outline.visible = false;
  outline.renderOrder = 6;
  const hitMaterial = new THREE.MeshBasicMaterial();
  const hitObjects = car.hitTargets.map(part => {
    const item = new THREE.Mesh(highlightBox, hitMaterial);
    item.scale.set(...part.size);
    item.position.set(...part.center);
    item.userData.id = part.id;
    item.visible = false;
    root.add(item);
    return item;
  });

  const currentPaint = new THREE.MeshBasicMaterial({ toneMapped: false });
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), currentPaint, phases);
  const arrows = new THREE.InstancedMesh(new THREE.ConeGeometry(.49, 1.50, 6), currentPaint, phases);
  beads.frustumCulled = arrows.frustumCulled = false;
  root.add(outline, beads, arrows);
  const routes = car.routes.map(route => ({ ...route, length: route.curve.getLength() }));
  const pose = new THREE.Object3D();
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const rgb = new THREE.Color();
  const ray = new THREE.Raycaster();

  let data: EvSceneState | undefined;
  let cameraStart = 0, shellStart = 0, lastDraw = 0, elapsed = 0, spin = 0, scrollTimer = 0;
  let fromView = views.overview, toView = views.overview, fromShell = 65, reveal = 65;
  let yaw = 0, pitch = 0;
  let active = true, disposed = false, paused = false, visible = true, contextLost = false;
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number; moved: boolean } | undefined;
  let rendererRef: THREE.WebGLRenderer | undefined;
  studio.scene.traverse(object => {
    if (object instanceof THREE.Mesh) object.onAfterRender = renderer => { rendererRef = renderer; };
  });

  function applyState() {
    if (!data) return;
    const charged = data.hvContactorClosed;
    const lowOk = data.lvBatteryOk;
    status.material.color.set(charged ? '#80ce90' : '#d95e53');
    contactorHandle.rotation.x = charged ? 0 : -.52;
    contactorHandle.position.y = charged ? 1.112 : 1.14;
    lights.visible = lowOk && data.headlightsOn;
    plug.visible = data.driveMode === 'ac-charge' || data.driveMode === 'dc-charge';
    hv.material.color.set(charged ? '#ffffff' : '#b4a28e');
    lv.material.color.set(lowOk ? '#ffffff' : '#98a9a9');
    const chosen = car.hitTargets.find(part => part.id === data?.selectedPart);
    outline.visible = !!chosen;
    if (chosen) {
      outline.position.set(...chosen.center);
      outline.scale.set(...chosen.size).multiplyScalar(1.10);
    }
  }

  function traces(moving: boolean) {
    if (!data) return false;
    const mesh = moving ? beads : arrows;
    const inactive = moving ? arrows : beads;
    inactive.visible = false;
    let count = 0;
    for (const route of routes) {
      if (reveal < 1) break;
      const flow = flowFor(route, data);
      if (!flow) continue;
      const high = route.kind === 'hv';
      const urgency = Math.min(1, Math.abs(data.powerKw) / 75);
      const number = Math.min(moving ? 24 : 6, Math.max(2, Math.ceil(route.length * (moving ? 4 + (high ? urgency * 4 : 0) : 1.35))));
      rgb.set(high ? (flow < 0 ? '#ffd265' : '#ffab66') : '#adf3e9');
      for (let i = 0; i < number && count < phases; i++) {
        const v = moving ? i / number + elapsed * (high ? .00175 + urgency * .00085 : .00135) * flow / route.length : (i + .45) / number;
        const t = ((v % 1) + 1) % 1;
        route.curve.getPointAt(t, pose.position);
        // Keep arrow tips above the conduit where the travel direction reads.
        pose.position.y += moving ? .026 : .058;
        const size = moving ? high ? .049 : .035 : high ? .128 : .105;
        pose.scale.setScalar(size);
        if (moving) pose.quaternion.identity();
        else pose.quaternion.setFromUnitVectors(vertical, route.curve.getTangentAt(t, direction).multiplyScalar(flow).normalize());
        pose.updateMatrix();
        mesh.setMatrixAt(count, pose.matrix);
        mesh.setColorAt(count++, rgb);
      }
    }
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return moving && count > 0;
  }

  function movingWheels(speed: number) {
    car.wheelCenters.forEach((point, i) => {
      pose.position.set(...point);
      pose.rotation.set(0, 0, speed);
      pose.scale.setScalar(1);
      pose.updateMatrix();
      wheels.setMatrixAt(i, pose.matrix);
    });
    wheels.instanceMatrix.needsUpdate = true;
  }

  function draw(now = performance.now()) {
    if (!active || disposed || contextLost || document.hidden || !data) return;
    const cameraT = blendFactor(now, cameraStart, 320);
    const shellT = blendFactor(now, shellStart, 245);
    const frame = blendView(fromView, toView, cameraT);
    reveal = THREE.MathUtils.lerp(fromShell, data.shellReveal, shellT);
    const opacity = Math.pow(1 - reveal / 100, 1.49);
    shell.visible = opacity > .004;
    glass.visible = shell.visible;
    shell.material.opacity = opacity;
    shell.material.depthWrite = reveal < .6;
    const transparent = reveal >= .6;
    if (shell.material.transparent !== transparent) {
      shell.material.transparent = glass.material.transparent = transparent;
      shell.material.needsUpdate = glass.material.needsUpdate = true;
    }
    glass.material.opacity = opacity * .85;
    glass.material.depthWrite = reveal < .6;
    packLid.material.opacity = .27 - reveal * .00135;
    root.rotation.set(frame.pitch + pitch, frame.yaw + yaw, .012);
    root.position.copy(target.set(...frame.target).applyQuaternion(root.quaternion)).negate();
    const aspect = Math.max(.3, host.clientWidth / Math.max(1, host.clientHeight));
    const height = Math.max(frame.height, frame.width / aspect);
    studio.frame({ orthographic: true, width: height * aspect, height, zoom: 1 });
    studio.contact({ x: 0, y: -height * .173, width: frame.width * .98, height: height * .33, opacity: data.cameraView === 'overview' ? .77 : 0, angle: .15 });
    const animateFlow = !media.matches && data.driveMode !== 'park';
    if (!paused && !media.matches) {
      const dt = lastDraw ? Math.min(64, now - lastDraw) : 0;
      elapsed += dt;
      spin += data.wheelRpmFactor * dt * .007;
    }
    lastDraw = now;
    movingWheels(spin);
    rotor.rotation.z = spin * 2.4;
    const flowing = traces(animateFlow);
    studio.render();
    host.dataset.threeReady = 'true';
    if (rendererRef) {
      const { calls, triangles, frame: index } = rendererRef.info.render;
      host.dataset.drawCalls = String(calls);
      host.dataset.triangles = String(triangles);
      host.dataset.renderFrame = String(index);
    }
    if (cameraT === 1) { fromView = toView; cameraStart = 0; }
    if (shellT === 1) { fromShell = reveal; shellStart = 0; }
    if (!paused && visible && !media.matches && (cameraStart || shellStart || flowing || data.wheelRpmFactor > 0)) {
      studio.requestFrame(draw);
    }
  }

  function resize() {
    if (!active || disposed || contextLost) return;
    studio.resize();
    draw();
  }

  function update(next: EvSceneState) {
    if (disposed) return;
    const now = performance.now();
    if (data?.cameraView !== next.cameraView) {
      fromView = blendView(fromView, toView, blendFactor(now, cameraStart, 320));
      toView = views[next.cameraView];
      cameraStart = media.matches || !data ? 0 : now;
      pitch = yaw = 0;
    }
    if (data?.shellReveal !== next.shellReveal) {
      fromShell = reveal;
      shellStart = media.matches || !data ? 0 : now;
    }
    data = next;
    applyState();
    draw(now);
  }

  function release(rollback: boolean) {
    if (!drag) return;
    const held = drag;
    drag = undefined;
    if (canvas.hasPointerCapture(held.id)) canvas.releasePointerCapture(held.id);
    if (rollback && held.moved) { yaw = held.yaw; pitch = held.pitch; }
  }

  function resume() {
    window.clearTimeout(scrollTimer);
    paused = false;
    lastDraw = 0;
    draw();
  }

  function suspend() {
    window.clearTimeout(scrollTimer);
    studio.cancelFrame();
    paused = true;
    lastDraw = 0;
    release(true);
  }

  function cancel() {
    suspend();
    scrollTimer = window.setTimeout(resume, 175);
  }

  function pointerDown(event: PointerEvent) {
    if (!active || contextLost || event.button !== 0 || drag) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, moved: false };
    canvas.setPointerCapture(event.pointerId);
    resume();
  }

  function pointerMove(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    yaw = THREE.MathUtils.clamp(drag.yaw + dx * .004, -.70, .68);
    pitch = THREE.MathUtils.clamp(drag.pitch + dy * .003, -.17, .34);
    studio.requestFrame(draw);
  }

  function pointerUp(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    const moved = drag.moved;
    release(false);
    if (moved) { draw(); return; }
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2), studio.camera);
    const hits = ray.intersectObjects(hitObjects, false);
    const hit = hits.find(result => reveal >= 1 || ['headlights', 'port'].includes(result.object.userData.id));
    if (hit) onPick(hit.object.userData.id);
  }

  const intersection = new IntersectionObserver(records => {
    visible = records.at(-1)?.isIntersecting ?? false;
    if (visible) resume();
    else suspend();
  });
  intersection.observe(host);
  const events = new AbortController();
  const eventOptions = { signal: events.signal };
  canvas.addEventListener('pointerdown', pointerDown, eventOptions);
  canvas.addEventListener('pointermove', pointerMove, eventOptions);
  canvas.addEventListener('pointerup', pointerUp, eventOptions);
  canvas.addEventListener('pointercancel', cancel, eventOptions);
  canvas.addEventListener('lostpointercapture', event => { if (drag?.id === event.pointerId) cancel(); }, eventOptions);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    delete host.dataset.threeReady;
    suspend();
  }, eventOptions);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    studio.restoreEnvironment();
    resume();
  }, eventOptions);
  window.addEventListener('scroll', cancel, { ...eventOptions, passive: true });
  window.addEventListener('blur', suspend, eventOptions);
  window.addEventListener('focus', resume, eventOptions);
  window.addEventListener('pagehide', event => { if (event.persisted) suspend(); else dispose(); }, eventOptions);
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); }, eventOptions);
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); else resume(); }, eventOptions);
  media.addEventListener('change', () => {
    studio.cancelFrame();
    cameraStart = shellStart = 0;
    draw();
  }, eventOptions);

  function dispose() {
    if (disposed) return;
    suspend();
    disposed = true;
    events.abort();
    intersection.disconnect();
    delete host.dataset.threeReady;
    studio.dispose();
  }

  studio.resize();
  return {
    update,
    setActive(next: boolean) {
      active = next;
      if (active) { paused = false; resize(); }
      else suspend();
    },
    cancel,
    dispose,
  };
}
