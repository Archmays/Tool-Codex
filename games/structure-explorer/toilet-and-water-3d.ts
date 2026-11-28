import * as THREE from 'three';
import { StudioStage } from './studio-stage';
import { createToiletGeometry, tankFloor, tankHeight, pivotHeight, type Point, type ToiletPartId } from './toilet-and-water-geometry';
import type { ToiletPhase } from './toilet-and-water-model';

export type { ToiletPartId } from './toilet-and-water-geometry';
export type ToiletView = 'overview' | 'tank-closeup' | 'bowl-siphon' | 'valve-closeup';
export type ToiletSceneState = {
  shellReveal: number;
  cameraView: ToiletView;
  selectedPart: ToiletPartId | null;
  tankWaterL: number;
  bowlWaterL: number;
  floatFraction: number;
  valveOpen: boolean;
  siphonActive: boolean;
  odorSealed: boolean;
  phase: ToiletPhase;
  flowActive: boolean;
  inletOpen?: boolean;
  flapperOpen?: boolean;
  clogged?: boolean;
  cycleStage?: string;
};

type View = { center: Point; yaw: number; pitch: number; width: number; height: number };
const views: Record<ToiletView, View> = {
  overview: { center: [.31, 1.69, -.04], yaw: .42, pitch: .242, width: 5.69, height: 4.16 },
  'tank-closeup': { center: [1.46, 2.57, .02], yaw: .28, pitch: .43, width: 2.75, height: 2.54 },
  'bowl-siphon': { center: [.27, .98, .137], yaw: .12, pitch: .10, width: 4.65, height: 2.56 },
  'valve-closeup': { center: [2.24, .84, -.307], yaw: .71, pitch: .25, width: 2.60, height: 2.49 },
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

function easing(now: number, start: number, duration: number) {
  const progress = start ? THREE.MathUtils.clamp((now - start) / duration, 0, 1) : 1;
  return 1 - (1 - progress) ** 3;
}

const maxDrops = 83;
const UP = new THREE.Vector3(0, 1, 0);

export function mountToilet3d(host: HTMLElement, onSelect: (part: ToiletPartId) => void) {
  const stage = new StudioStage(host, resize);
  const model = createToiletGeometry();
  const { root, shell, lid, capPaint, water, tankWater, surface, waterline, bowl, ripples, floatArm, flapper, valve, trap,
    seal, filledTrap, trapOuter, flushOuter, collar, clog, feed, passage, overflow, parts, porcelain } = model;
  const canvas = stage.canvas;
  canvas.id = 'toilet-and-water-3d';
  canvas.setAttribute('aria-label', '马桶的三维纵剖模型。可以直接点选部件，也可以使用下方按钮。');
  canvas.style.touchAction = 'pan-y pinch-zoom';
  host.prepend(canvas);
  stage.scene.add(root);

  const dropletGeometry = new THREE.SphereGeometry(1, 7, 5);
  const arrowGeometry = new THREE.ConeGeometry(.51, 1.63, 7);
  const droplets = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(
    dropletGeometry, new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false }), maxDrops,
  );
  droplets.frustumCulled = false;
  droplets.renderOrder = 8;
  droplets.count = 0;
  root.add(droplets);

  const pickGeometry = new THREE.BoxGeometry();
  const hitPaint = new THREE.MeshBasicMaterial();
  const picks = parts.map(part => {
    const box = new THREE.Mesh(pickGeometry, hitPaint);
    box.position.set(...part.at);
    box.scale.set(...part.size);
    box.visible = false;
    box.userData.id = part.id;
    root.add(box);
    return box;
  });
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(pickGeometry), new THREE.LineBasicMaterial({
    color: '#a65f42', transparent: true, depthTest: false, opacity: .81,
  }));
  outline.renderOrder = 9;
  root.add(outline);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const center = new THREE.Vector3(), pose = new THREE.Object3D(), tangent = new THREE.Vector3();
  const pointer = new THREE.Vector2(), ray = new THREE.Raycaster();
  const lightBlue = new THREE.Color('#86c7c9'), lightTeal = new THREE.Color('#5fabad'), lastWater = new THREE.Color('#93c8c0');
  let state: ToiletSceneState | undefined;
  let current = views.overview, sourceView = current;
  let viewStart = 0, revealStart = 0, elapsed = 0, oldFrame = 0;
  let reveal = 65, oldReveal = 65;
  let visible = true, active = true, contextLost = false, disposed = false, blurred = false;
  let pick: { id: number; x: number; y: number } | undefined;
  let renderer: THREE.WebGLRenderer | undefined;
  shell.onAfterRender = ref => { renderer = ref; };
  trapOuter.onAfterRender = ref => { renderer = ref; };
  bowl.onAfterRender = ref => { renderer = ref; };
  tankWater.onAfterRender = ref => { renderer = ref; };
  valve.traverse(object => { if (object instanceof THREE.Mesh) object.onAfterRender = ref => { renderer = ref; }; });

  function canDraw() {
    return Boolean(state && active && !disposed && !document.hidden && !contextLost &&
      ((visible && !blurred) || !host.dataset.threeReady) && host.clientWidth && host.clientHeight);
  }

  function paintFlow(reading: ToiletSceneState, now: number) {
    const working = reading.flowActive && reveal >= 21;
    const moving = working && !reduced.matches;
    oldFrame = moving ? oldFrame || now : 0;
    if (moving) elapsed += Math.min(46, now - oldFrame) / 1000;
    oldFrame = moving ? now : 0;
    droplets.geometry = moving ? dropletGeometry : arrowGeometry;
    let count = 0;
    function place(route: THREE.Curve<THREE.Vector3>, amount: number, speed: number, color: THREE.Color, size: number, stop = 1) {
      const number = moving ? amount : Math.ceil(amount / 3);
      const time = moving ? elapsed * speed : 0;
      for (let i = 0; i < number && count < maxDrops; i++) {
        const ratio = (((i / number) + time + .11) % 1) * stop;
        route.getPointAt(ratio, pose.position);
        pose.position.z += .054;
        pose.scale.setScalar(moving ? size : size * 2.18);
        if (moving) pose.quaternion.identity();
        else pose.quaternion.setFromUnitVectors(UP, route.getTangentAt(ratio, tangent));
        pose.updateMatrix();
        droplets.setMatrixAt(count, pose.matrix);
        droplets.setColorAt(count++, color);
      }
    }
    if (working) {
      const phase = reading.phase;
      if (reading.valveOpen && (reading.inletOpen ?? (phase === 'refilling' || phase === 'overflow-bypass'))) {
        place(feed, 19, .52, lightBlue, .033);
      }
      if (phase === 'overflow-bypass') {
        place(overflow, 21, .55, lastWater, .034);
        place(trap, 10, .36, lightTeal, .028);
      } else if (reading.flapperOpen || phase === 'flushing-drop' || phase === 'siphon-suction' || phase === 'clog-rise') {
        place(passage, 20, .82, lightBlue, .045);
        place(trap, reading.siphonActive ? 36 : 13, .80, lightTeal, .043, phase === 'clog-rise' || reading.clogged ? .68 : 1);
      } else if (phase === 'slow-leak') {
        place(passage, 5, .27, lastWater, .031);
      } else if (reading.cycleStage === 'seal-recovery') {
        place(passage, 7, .37, lastWater, .029, .90);
      }
    }
    droplets.count = count;
    if (count) {
      droplets.instanceMatrix.needsUpdate = true;
      if (droplets.instanceColor) droplets.instanceColor.needsUpdate = true;
    }
    return moving && count > 0;
  }

  function draw(now = performance.now()) {
    if (!state || !canDraw()) return;
    const reading = state;
    const t = easing(now, viewStart, 310), a = easing(now, revealStart, 230);
    current = blend(sourceView, views[reading.cameraView], t);
    reveal = THREE.MathUtils.lerp(oldReveal, reading.shellReveal, a);
    if (t === 1) viewStart = 0;
    if (a === 1) revealStart = 0;

    const open = reveal > 18;
    const fade = (1 - reveal / 100) ** 1.55;
    lid.visible = reveal < 90 && !(reading.cameraView === 'tank-closeup' && reveal >= 51);
    porcelain.opacity = Math.max(.08, fade);
    capPaint.opacity = fade;
    const clear = reveal >= 2;
    porcelain.depthWrite = capPaint.depthWrite = !clear;
    if (porcelain.transparent !== clear) {
      porcelain.transparent = capPaint.transparent = clear;
      porcelain.needsUpdate = capPaint.needsUpdate = true;
    }
    water.visible = open;
    trapOuter.visible = collar.visible = open;
    flushOuter.visible = reveal > 39;
    seal.visible = open && reading.odorSealed && !reading.siphonActive && reading.bowlWaterL > .04;
    filledTrap.visible = open && reading.siphonActive;
    clog.visible = open && (reading.clogged ?? reading.phase === 'clog-rise');
    const tankAmount = THREE.MathUtils.clamp(reading.tankWaterL / 6, 0, 1);
    const tankLevel = tankFloor + tankAmount * tankHeight;
    tankWater.visible = surface.visible = waterline.visible = tankAmount > .011;
    tankWater.scale.y = Math.max(.01, tankAmount * tankHeight);
    tankWater.position.y = tankFloor + tankWater.scale.y * .5;
    waterline.position.y = surface.position.y = tankLevel;
    const bowlAmount = THREE.MathUtils.clamp(reading.bowlWaterL / 4.2, 0, 1);
    bowl.visible = bowlAmount > .008;
    bowl.position.set(model.bowlX + .22 * (1 - bowlAmount), .795 + bowlAmount * .608, 0);
    bowl.scale.set(.28 + .704 * bowlAmount, 1, .19 + .517 * bowlAmount);
    ripples.visible = bowl.visible && reading.flowActive && open;
    ripples.position.copy(bowl.position);
    ripples.position.y += .008;
    const floatY = tankFloor + reading.floatFraction * tankHeight + .049;
    floatArm.rotation.x = Math.asin(THREE.MathUtils.clamp((pivotHeight - floatY) / 1.12, -.1, .86));
    valve.rotation.y = reading.valveOpen ? .25 : Math.PI / 2 + .25;
    flapper.rotation.z = (reading.flapperOpen ?? (reading.phase === 'flushing-drop' || reading.phase === 'siphon-suction')) ? -.92 : 0;

    const selected = parts.find(part => part.id === reading.selectedPart);
    outline.visible = Boolean(selected && reveal > 28);
    if (selected) {
      outline.position.set(...selected.at);
      outline.scale.set(...selected.size).multiplyScalar(1.07);
    }

    root.rotation.set(current.pitch, current.yaw, 0);
    root.position.copy(center.set(...current.center).applyQuaternion(root.quaternion)).negate();
    const aspect = Math.max(.30, host.clientWidth / host.clientHeight);
    const height = Math.max(current.height, current.width / aspect);
    stage.frame({ orthographic: true, width: height * aspect, height, zoom: 1 });
    stage.contact({ x: -.09, y: -current.center[1] + .003, width: 5.10, height: 1.14, opacity: reading.cameraView === 'tank-closeup' ? 0 : .76, angle: -.08 });

    const flowing = paintFlow(reading, now);
    stage.render();
    host.dataset.threeReady = 'true';
    if (renderer) {
      const { calls, triangles, frame } = renderer.info.render;
      host.dataset.drawCalls = String(calls);
      host.dataset.triangles = String(triangles);
      host.dataset.renderFrame = String(frame);
    }
    if (!reduced.matches && visible && !blurred && (flowing || viewStart || revealStart)) stage.requestFrame(draw);
  }

  function resize() {
    if (!canDraw()) return;
    stage.resize();
    draw();
  }

  function update(next: ToiletSceneState) {
    if (disposed) return;
    const animate = Boolean(state && visible && active && !reduced.matches);
    const now = performance.now();
    if (state?.cameraView !== next.cameraView) {
      sourceView = current;
      viewStart = animate ? now : 0;
      pick = undefined;
    }
    if (state?.shellReveal !== next.shellReveal) {
      oldReveal = reveal;
      revealStart = animate ? now : 0;
    }
    if (!next.flowActive) oldFrame = elapsed = 0;
    state = next;
    if (canDraw()) stage.requestFrame(draw);
  }

  function pause() {
    pick = undefined;
    oldFrame = 0;
    stage.cancelFrame();
  }

  const events = new AbortController();
  const listeners = { signal: events.signal };
  const intersection = new IntersectionObserver(records => {
    visible = Boolean(records.at(-1)?.isIntersecting);
    if (visible && canDraw()) stage.requestFrame(draw);
    else pause();
  });
  intersection.observe(host);
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !active || contextLost) return;
    pick = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, listeners);
  canvas.addEventListener('pointermove', event => {
    if (pick?.id === event.pointerId && Math.hypot(event.clientX - pick.x, event.clientY - pick.y) > 8) pick = undefined;
  }, listeners);
  canvas.addEventListener('pointerup', event => {
    if (pick?.id !== event.pointerId) return;
    const { x, y } = pick;
    pick = undefined;
    if (reveal < 26 || Math.hypot(event.clientX - x, event.clientY - y) > 8) return;
    const view = canvas.getBoundingClientRect();
    if (event.clientX < view.left || event.clientX > view.right || event.clientY < view.top || event.clientY > view.bottom) return;
    pointer.set((event.clientX - view.left) / view.width * 2 - 1, 1 - (event.clientY - view.top) / view.height * 2);
    ray.setFromCamera(pointer, stage.camera);
    const hit = ray.intersectObjects(picks, false)[0]?.object;
    if (hit) onSelect(hit.userData.id as ToiletPartId);
  }, listeners);
  canvas.addEventListener('pointercancel', () => { pick = undefined; }, listeners);
  canvas.addEventListener('lostpointercapture', () => { pick = undefined; }, listeners);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    delete host.dataset.threeReady;
    pause();
  }, listeners);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    stage.restoreEnvironment();
    resize();
  }, listeners);
  function freeze() { blurred = true; pause(); }
  function resume() {
    blurred = false;
    if (canDraw()) stage.requestFrame(draw);
  }
  window.addEventListener('blur', freeze, listeners);
  window.addEventListener('focus', resume, listeners);
  window.addEventListener('pagehide', event => { if (event.persisted) freeze(); else destroy(); }, listeners);
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); }, listeners);
  window.addEventListener('scroll', () => { pick = undefined; }, { ...listeners, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) freeze(); else resume(); }, listeners);
  reduced.addEventListener('change', () => {
    viewStart = revealStart = 0;
    if (canDraw()) stage.requestFrame(draw);
  }, listeners);

  function destroy() {
    if (disposed) return;
    disposed = true;
    events.abort();
    pause();
    intersection.disconnect();
    delete host.dataset.threeReady;
    delete host.dataset.drawCalls;
    delete host.dataset.triangles;
    delete host.dataset.renderFrame;
    (droplets.geometry === dropletGeometry ? arrowGeometry : dropletGeometry).dispose();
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
