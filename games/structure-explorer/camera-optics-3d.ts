import * as THREE from 'three';
import { StudioStage } from './studio-stage';
import { axisY, capX, createCameraGeometry, sensorX, shutterX, type CameraPartId, type PaintPhoto, type Point } from './camera-optics-geometry';
import type { CameraSnapshot } from './camera-optics-model';

export type { CameraPartId, PaintPhoto } from './camera-optics-geometry';
export type CameraView = 'overview' | 'sensor-closeup' | 'back-screen' | 'lens-cutaway';
export type CameraSceneState = Pick<CameraSnapshot,
  'lensCapOn' | 'shutterStuck' | 'subjectMoving' | 'subjectDistanceCm' | 'lensOffsetMm' | 'apertureFStop'
  | 'shutterDenominator' | 'idealOffsetMm' | 'defocusBlurPx' | 'motionBlurPx' | 'sensorLightPct' | 'exposureStatus'
> & {
  shellReveal: number;
  cameraView: CameraView;
  selectedPart: CameraPartId | null;
  captureCount?: number;
};

type Angle = { center: Point; yaw: number; pitch: number; width: number; height: number };
const views: Record<CameraView, Angle> = {
  overview: { center: [-.52, 1.414, .032], yaw: .45, pitch: .245, width: 8.89, height: 4.24 },
  'sensor-closeup': { center: [1.544, 1.464, .041], yaw: .68, pitch: .126, width: 4.009, height: 2.71 },
  'back-screen': { center: [2.486, 1.363, -.031], yaw: -1.375, pitch: .154, width: 3.88, height: 3.15 },
  'lens-cutaway': { center: [-.581, 1.405, .091], yaw: .146, pitch: .072, width: 9.18, height: 3.68 },
};

function atSubject(view: CameraView, distance: number): Angle {
  const framing = views[view];
  if (view !== 'overview' && view !== 'lens-cutaway') return framing;
  const offset = (distance - 100) * .017;
  return { ...framing, center: [framing.center[0] - .50 * offset, framing.center[1], framing.center[2]], width: framing.width + .94 * offset };
}

function glide(from: Angle, to: Angle, ratio: number): Angle {
  const mix = THREE.MathUtils.lerp;
  return {
    center: [mix(from.center[0], to.center[0], ratio), mix(from.center[1], to.center[1], ratio), mix(from.center[2], to.center[2], ratio)],
    yaw: mix(from.yaw, to.yaw, ratio),
    pitch: mix(from.pitch, to.pitch, ratio),
    width: mix(from.width, to.width, ratio),
    height: mix(from.height, to.height, ratio),
  };
}

function easing(now: number, start: number, duration: number) {
  const linear = start ? THREE.MathUtils.clamp((now - start) / duration, 0, 1) : 1;
  return 1 - (1 - linear) ** 3;
}

type Ray = { points: readonly THREE.Vector3[]; beforeLens: number; length: number };

function rayRibbon() {
  const edges = 3;
  const position = new THREE.BufferAttribute(new Float32Array(2 * 3 * edges * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const color: number[] = [], indices: number[] = [];
  for (let ray = 0; ray < 2; ray++) {
    const tint = new THREE.Color(ray === 0 ? '#e0aa4f' : '#d2a25b');
    for (let j = 0; j < 3; j++) {
      for (let k = 0; k < edges; k++) color.push(tint.r, tint.g, tint.b, k === 1 ? .88 : .17);
      if (j < 2) {
        for (let k = 0; k < edges - 1; k++) {
          const a = (ray * 3 + j) * edges + k, b = a + edges;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  mesh.renderOrder = 7;
  mesh.frustumCulled = false;

  function place(rays: readonly Ray[], aperture: number) {
    rays.forEach((ray, row) => {
      ray.points.forEach((point, j) => {
        const width = (j === 0 ? .047 : j === 1 ? .039 : .033) * (aperture === 2 ? 1.21 : aperture === 8 ? .78 : 1);
        for (let k = 0; k < edges; k++) {
          position.setXYZ((row * 3 + j) * edges + k, point.x, point.y + (k - 1) * width, point.z + .025);
        }
      });
    });
    position.needsUpdate = true;
  }
  return { mesh, place };
}

function makeRays(reading: CameraSceneState, object: number, lens: number): Ray[] {
  const focus = sensorX + THREE.MathUtils.clamp((reading.idealOffsetMm - reading.lensOffsetMm) * .066, -.661, .732);
  const aperture = reading.apertureFStop === 2 ? .237 : reading.apertureFStop === 4 ? .177 : .102;
  return [1, -1].map(sign => {
    const from = new THREE.Vector3(object + .019, sign > 0 ? 1.486 : .38, .577);
    const principal = new THREE.Vector3(lens + .15, axisY + sign * aperture, sign * .053);
    const image = new THREE.Vector3(focus, axisY - sign * .342, -.326 - sign * .026);
    const ratio = (sensorX - focus) / (focus - principal.x);
    const end = new THREE.Vector3().copy(image).addScaledVector(image.clone().sub(principal), ratio);
    end.x = sensorX - .052;
    if (reading.lensCapOn) {
      const ratio = (capX - .078 - from.x) / (principal.x - from.x);
      principal.lerpVectors(from, principal.clone(), ratio);
      end.copy(principal);
    } else if (reading.shutterStuck) {
      const ratio = (shutterX - .092 - principal.x) / (end.x - principal.x);
      end.lerpVectors(principal, end.clone(), ratio);
    }
    const beforeLens = from.distanceTo(principal);
    return { points: [from, principal, end], beforeLens, length: beforeLens + principal.distanceTo(end) };
  });
}

export function mountCamera3d(host: HTMLElement, onSelect: (part: CameraPartId) => void, painter: PaintPhoto) {
  const stage = new StudioStage(host, resize);
  const camera = createCameraGeometry(painter);
  const { root, outer, housingPaint, optics, focus, iris, curtains, screenPhoto, sensorPhoto, engraving, cap, subject, rotor, parts } = camera;
  const canvas = stage.canvas;
  canvas.id = 'camera-optics-3d';
  canvas.setAttribute('aria-label', '微单相机与风景模型。可点选零件，也可使用下方按钮查看相同部件。');
  canvas.style.touchAction = 'pan-y pinch-zoom';
  host.prepend(canvas);
  stage.scene.add(root);

  const ribbon = rayRibbon();
  root.add(ribbon.mesh);
  const rayDot = new THREE.SphereGeometry(1, 7, 5);
  const photons = new THREE.InstancedMesh(rayDot, new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: false }), 62);
  photons.count = 0; photons.frustumCulled = false; photons.renderOrder = 8;
  root.add(photons);

  const probeGeometry = new THREE.BoxGeometry();
  const probePaint = new THREE.MeshBasicMaterial();
  const probes = parts.map(part => {
    const mesh = new THREE.Mesh(probeGeometry, probePaint);
    mesh.position.set(...part.at);
    mesh.scale.set(...part.size);
    mesh.userData.part = part.id;
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  });
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(probeGeometry), new THREE.LineBasicMaterial({
    color: '#a77a51', transparent: true, opacity: .73, depthTest: false,
  }));
  outline.renderOrder = 9;
  root.add(outline);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pose = new THREE.Object3D(), center = new THREE.Vector3();
  const pointer = new THREE.Vector2(), raycaster = new THREE.Raycaster();
  const amberLight = new THREE.Color('#efbc69'), creamLight = new THREE.Color('#f6d89b');
  let readings: CameraSceneState | undefined;
  let rays: Ray[] = [];
  let current = views.overview, fromView = current;
  let reveal = 65, fromReveal = 65, viewAt = 0, revealAt = 0, last = 0, elapsed = 0, capturedAt = 0;
  let movingSubjectAngle = .09, lastPhoto = 0, pictureKey = '';
  let active = true, visible = true, blurred = false, disposed = false, contextLost = false;
  let down: { id: number; x: number; y: number } | undefined;
  let renderer: THREE.WebGLRenderer | undefined;
  for (const mesh of [...outer, iris.mesh, optics[0], screenPhoto.mesh, sensorPhoto.mesh, engraving]) {
    mesh.onAfterRender = ref => { renderer = ref; };
  }

  function canDraw() {
    return Boolean(readings && active && !disposed && !contextLost && !document.hidden &&
      ((visible && !blurred) || !host.dataset.threeReady) && host.clientWidth && host.clientHeight);
  }

  function paintLight(state: CameraSceneState, animate: boolean, blocked: boolean) {
    const visibleLight = reveal > 23 && state.cameraView !== 'back-screen';
    ribbon.mesh.visible = visibleLight;
    ribbon.mesh.material.opacity = blocked ? .65 : .66 + .26 * Math.min(1, state.sensorLightPct / 65);
    let index = 0;
    if (visibleLight && !blocked) {
      const count = animate ? 27 : 16;
      for (const ray of rays) {
        for (let i = 0; i < count; i++) {
          const distance = (i / count + .049 + (animate ? elapsed * 2.21 / ray.length : 0)) % 1 * ray.length;
          if (distance < ray.beforeLens) pose.position.lerpVectors(ray.points[0], ray.points[1], distance / ray.beforeLens);
          else pose.position.lerpVectors(ray.points[1], ray.points[2], (distance - ray.beforeLens) / (ray.length - ray.beforeLens));
          pose.position.z += .065;
          pose.scale.setScalar(i % 4 === 1 ? .029 : .023);
          pose.updateMatrix();
          photons.setMatrixAt(index, pose.matrix);
          photons.setColorAt(index++, i % 4 === 1 ? creamLight : amberLight);
        }
      }
    }
    photons.count = index;
    if (index) {
      photons.instanceMatrix.needsUpdate = true;
      if (photons.instanceColor) photons.instanceColor.needsUpdate = true;
    }
    return Boolean(index);
  }

  function draw(now = performance.now()) {
    if (!readings || !canDraw()) return;
    const state = readings, blocked = state.lensCapOn || state.shutterStuck;
    const angleProgress = easing(now, viewAt, 325), shellProgress = easing(now, revealAt, 230);
    current = glide(fromView, atSubject(state.cameraView, state.subjectDistanceCm), angleProgress);
    reveal = THREE.MathUtils.lerp(fromReveal, state.shellReveal, shellProgress);
    if (angleProgress === 1) viewAt = 0;
    if (shellProgress === 1) revealAt = 0;
    const softMotion = !reduced.matches && !blocked;
    const dayMoving = softMotion && (state.subjectMoving || reveal > 23) && !(state.cameraView === 'back-screen' && !state.subjectMoving);
    if (dayMoving && last) {
      const delta = Math.min(.045, (now - last) / 1000);
      elapsed += delta;
      if (state.subjectMoving) movingSubjectAngle += delta * 4.3;
    }
    last = dayMoving ? now : 0;
    rotor.rotation.x = state.subjectMoving ? movingSubjectAngle : .09;

    const ghost = (1 - reveal / 100) ** 1.60;
    housingPaint.opacity = ghost;
    housingPaint.depthWrite = reveal < 2;
    const transparent = reveal >= 2;
    if (transparent !== housingPaint.transparent) {
      housingPaint.transparent = transparent;
      housingPaint.needsUpdate = true;
    }
    for (const shell of outer) shell.visible = reveal < 99.8;
    iris.mesh.visible = reveal > 18;
    engraving.visible = reveal > 25;
    for (let i = 0; i < optics.length; i++) optics[i].material.opacity = i === 0 && reveal < 15 ? .51 : .24 + (i % 2) * .046;
    cap.visible = state.lensCapOn;

    const elapsedCapture = capturedAt ? now - capturedAt : 0;
    let closure = state.shutterStuck ? 1 : 0;
    if (capturedAt && !blocked && elapsedCapture < 190) closure = Math.sin(Math.PI * elapsedCapture / 190) ** 1.31;
    else if (capturedAt) capturedAt = 0;
    for (const [index, curtain] of curtains.entries()) {
      curtain.position.y = axisY + (index === 0 ? 1 : -1) * (.608 - closure * .391);
    }

    const key = [state.defocusBlurPx, state.motionBlurPx, state.sensorLightPct, state.exposureStatus, state.subjectMoving, state.subjectDistanceCm].join(':');
    if (key !== pictureKey || (dayMoving && state.subjectMoving && now - lastPhoto >= 100)) {
      screenPhoto.update(state, rotor.rotation.x);
      sensorPhoto.update(state, rotor.rotation.x);
      pictureKey = key;
      lastPhoto = now;
    }

    const selected = parts.find(part => part.id === state.selectedPart);
    outline.visible = Boolean(selected && (reveal > 25 || state.cameraView === 'back-screen'));
    if (selected) {
      outline.position.set(...selected.at);
      if (selected.id === 'convex-lens-group') outline.position.x += focus.position.x;
      outline.scale.set(...selected.size).multiplyScalar(1.065);
    }
    root.rotation.set(current.pitch, current.yaw, 0);
    root.position.copy(center.set(...current.center).applyQuaternion(root.quaternion)).negate();
    const aspect = Math.max(.33, host.clientWidth / host.clientHeight);
    const height = Math.max(current.height, current.width / aspect);
    stage.frame({ orthographic: true, width: height * aspect, height, zoom: 1 });
    stage.contact({ x: .22, y: -current.center[1] + .04, width: state.cameraView === 'overview' ? 8.85 : 4.76, height: .95,
      opacity: state.cameraView === 'sensor-closeup' ? .15 : .70, angle: -.027 });

    const glowing = paintLight(state, dayMoving, blocked);
    stage.render();
    host.dataset.threeReady = 'true';
    if (renderer) {
      const { calls, triangles, frame } = renderer.info.render;
      host.dataset.drawCalls = String(calls);
      host.dataset.triangles = String(triangles);
      host.dataset.renderFrame = String(frame);
    }
    if (!reduced.matches && !blurred && visible &&
      (viewAt || revealAt || capturedAt || (dayMoving && (glowing || state.subjectMoving)))) stage.requestFrame(draw);
  }

  function resize() {
    if (!canDraw()) return;
    stage.resize();
    draw();
  }

  function update(next: CameraSceneState) {
    if (disposed) return;
    const now = performance.now();
    const blocked = next.lensCapOn || next.shutterStuck;
    const transition = Boolean(readings && visible && active && !blocked && !reduced.matches);
    if (readings?.cameraView !== next.cameraView || readings.subjectDistanceCm !== next.subjectDistanceCm) {
      fromView = current;
      viewAt = transition ? now : 0;
      down = undefined;
    }
    if (readings?.shellReveal !== next.shellReveal) {
      fromReveal = reveal;
      revealAt = transition ? now : 0;
    }
    if (readings && next.captureCount !== undefined && next.captureCount > (readings.captureCount ?? 0)) capturedAt = transition ? now : 0;
    if (blocked) last = capturedAt = viewAt = revealAt = 0;

    const displacement = -(next.lensOffsetMm - 2.63) * .034;
    focus.position.x = displacement;
    probes[0].position.x = parts[0].at[0] + displacement;
    subject.position.x = -3.903 - (next.subjectDistanceCm - 100) * .017;
    iris.update(next.apertureFStop);
    rays = makeRays(next, subject.position.x, focus.position.x);
    ribbon.place(rays, next.apertureFStop);
    readings = next;
    if (canDraw()) stage.requestFrame(draw);
  }

  function pause() {
    down = undefined;
    last = 0;
    stage.cancelFrame();
  }
  const events = new AbortController(), options = { signal: events.signal };
  const observer = new IntersectionObserver(records => {
    visible = Boolean(records.at(-1)?.isIntersecting);
    if (visible && canDraw()) stage.requestFrame(draw);
    else pause();
  });
  observer.observe(host);
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !active || contextLost) return;
    down = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (down?.id === event.pointerId && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) down = undefined;
  }, options);
  canvas.addEventListener('pointerup', event => {
    if (down?.id !== event.pointerId) return;
    const { x, y } = down;
    down = undefined;
    const r = canvas.getBoundingClientRect();
    if (Math.hypot(event.clientX - x, event.clientY - y) > 8 ||
        event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) return;
    pointer.set((event.clientX - r.left) / r.width * 2 - 1, 1 - (event.clientY - r.top) / r.height * 2);
    raycaster.setFromCamera(pointer, stage.camera);
    const part = raycaster.intersectObjects(probes, false).find(({ object }) => reveal >= 24 ||
      (readings?.cameraView === 'back-screen' && object.userData.part === 'screen-and-processor'));
    if (part) onSelect(part.object.userData.part as CameraPartId);
  }, options);
  canvas.addEventListener('pointercancel', () => { down = undefined; }, options);
  canvas.addEventListener('lostpointercapture', () => { down = undefined; }, options);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    delete host.dataset.threeReady;
    pause();
  }, options);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    stage.restoreEnvironment();
    resize();
  }, options);

  function freeze() { blurred = true; pause(); }
  function resume() {
    blurred = false;
    if (canDraw()) stage.requestFrame(draw);
  }
  window.addEventListener('blur', freeze, options);
  window.addEventListener('focus', resume, options);
  window.addEventListener('pagehide', event => { if (event.persisted) freeze(); else destroy(); }, options);
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); }, options);
  window.addEventListener('scroll', () => { down = undefined; }, { ...options, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) freeze(); else resume(); }, options);
  reduced.addEventListener('change', () => {
    viewAt = revealAt = capturedAt = 0;
    if (canDraw()) stage.requestFrame(draw);
  }, options);

  function destroy() {
    if (disposed) return;
    disposed = true;
    events.abort();
    pause();
    observer.disconnect();
    delete host.dataset.threeReady;
    delete host.dataset.drawCalls;
    delete host.dataset.triangles;
    delete host.dataset.renderFrame;
    stage.dispose();
  }

  stage.resize();
  return {
    update, destroy,
    setActive(next: boolean) {
      active = next;
      if (next) resize();
      else pause();
    },
  };
}
