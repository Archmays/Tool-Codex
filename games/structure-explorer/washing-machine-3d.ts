import * as THREE from 'three';
import { StudioStage } from './studio-stage';
import { createWashingGeometry, drumCenterY, type Point, type WashingPartId } from './washing-machine-geometry';
import type { WashingStage } from './washing-machine-model';

export type { WashingPartId } from './washing-machine-geometry';
export type WashingView = 'overview' | 'drum-closeup' | 'air-tube-side' | 'base-pump';
export type WashingSceneState = {
  shellReveal: number;
  cameraView: WashingView;
  selectedPart: WashingPartId | null;
  waterLevelPct: number;
  drumRpm: number;
  doorLocked: boolean;
  stage: WashingStage;
  drumDirection?: 'forward' | 'reverse' | 'stopped' | -1 | 0 | 1;
  clothesMoisturePct?: number;
  tapOpen?: boolean;
  drainClear?: boolean;
  balancedLoad?: boolean;
  powerPlugged?: boolean;
  inletActive?: boolean;
  pumpActive?: boolean;
  spinActive?: boolean;
  flowActive?: boolean;
};

type Angle = { center: Point; yaw: number; pitch: number; width: number; height: number };
const angles: Record<WashingView, Angle> = {
  overview: { center: [0, 1.887, -.012], yaw: -.53, pitch: .21, width: 5.21, height: 4.64 },
  'drum-closeup': { center: [0, 1.818, .719], yaw: -.145, pitch: .09, width: 4.03, height: 3.42 },
  'air-tube-side': { center: [1.044, 2.196, .398], yaw: -.78, pitch: .115, width: 3.25, height: 3.69 },
  'base-pump': { center: [.29, .906, .708], yaw: -.251, pitch: .185, width: 3.97, height: 2.31 },
};

function interpolate(from: Angle, to: Angle, amount: number): Angle {
  const mix = THREE.MathUtils.lerp;
  return {
    center: [mix(from.center[0], to.center[0], amount), mix(from.center[1], to.center[1], amount), mix(from.center[2], to.center[2], amount)],
    yaw: mix(from.yaw, to.yaw, amount),
    pitch: mix(from.pitch, to.pitch, amount),
    width: mix(from.width, to.width, amount),
    height: mix(from.height, to.height, amount),
  };
}

function progress(now: number, start: number, duration: number) {
  const t = start ? THREE.MathUtils.clamp((now - start) / duration, 0, 1) : 1;
  return 1 - (1 - t) ** 3;
}

const vertical = new THREE.Vector3(0, 1, 0);
const dropletsLimit = 74;
const tau = Math.PI * 2;

function rotationDirection(direction: WashingSceneState['drumDirection']) {
  if (direction === 'reverse' || direction === -1) return -1;
  if (direction === 'stopped' || direction === 0) return 0;
  return 1;
}

export function mountWashing3d(host: HTMLElement, onSelect: (part: WashingPartId) => void) {
  const stage = new StudioStage(host, resize);
  const model = createWashingGeometry();
  const { root, exterior, enamel, controlMesh, outerShell, glass, lock, tubAssembly, drum, drumSkin, garments, washWater, pushedAir, pulse, inlet, drain, clog, parts } = model;
  const canvas = stage.canvas;
  canvas.id = 'washing-machine-3d';
  canvas.setAttribute('aria-label', '滚筒洗衣机三维剖面。可以直接点零件，也可以用下方按钮。');
  canvas.style.touchAction = 'pan-y pinch-zoom';
  host.prepend(canvas);
  stage.scene.add(root);

  const dropGeometry = new THREE.SphereGeometry(1, 7, 5);
  const arrowGeometry = new THREE.ConeGeometry(.54, 1.59, 7);
  const drops = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(
    dropGeometry, new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false }), dropletsLimit,
  );
  drops.count = 0;
  drops.frustumCulled = false;
  drops.renderOrder = 9;
  root.add(drops);

  const box = new THREE.BoxGeometry();
  const hitMaterial = new THREE.MeshBasicMaterial();
  const hitBoxes = parts.map(part => {
    const hit = new THREE.Mesh(box, hitMaterial);
    hit.position.set(...part.at);
    hit.scale.set(...part.size);
    hit.userData.part = part.id;
    hit.visible = false;
    root.add(hit);
    return hit;
  });
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({
    color: '#95664b', transparent: true, opacity: .76, depthTest: false,
  }));
  outline.renderOrder = 10;
  root.add(outline);

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const pose = new THREE.Object3D(), target = new THREE.Vector3(), tangent = new THREE.Vector3();
  const pointer = new THREE.Vector2(), ray = new THREE.Raycaster();
  const turquoise = new THREE.Color('#83c3ca'), blue = new THREE.Color('#579da9'), whiteBlue = new THREE.Color('#bbdcd8');
  let reading: WashingSceneState | undefined;
  let current = angles.overview, previousView = current;
  let reveal = 65, previousReveal = 65, angle = 0, time = 0;
  let revealStart = 0, viewStart = 0, last = 0;
  let active = true, visible = true, blurred = false, disposed = false, contextLost = false;
  let pressed: { id: number; x: number; y: number } | undefined;
  let renderer: THREE.WebGLRenderer | undefined;
  for (const mesh of [exterior, controlMesh, outerShell, lock, drumSkin]) mesh.onAfterRender = ref => { renderer = ref; };

  function canDraw() {
    return Boolean(reading && !disposed && !contextLost && active && !document.hidden &&
      ((visible && !blurred) || !host.dataset.threeReady) && host.clientWidth && host.clientHeight);
  }

  function placeClothes(state: WashingSceneState, rotation: -1 | 0 | 1, spin: boolean) {
    const pressedAgainstWall = spin || state.stage === 'imbalance-limit';
    const imbalance = state.balancedLoad === false || state.stage === 'imbalance-limit';
    const moisture = THREE.MathUtils.clamp((state.clothesMoisturePct ?? 0) / 100, 0, 1);
    for (let i = 0; i < garments.length; i++) {
      const cloth = garments[i];
      cloth.material.roughness = .92 - .27 * moisture;
      if (pressedAgainstWall) {
        const a = angle + (imbalance ? -.71 + .46 * i : tau * i / garments.length);
        const radius = .925 - (i % 2) * .081;
        cloth.position.set(radius * Math.cos(a), radius * Math.sin(a), .53 - i * .281);
        cloth.rotation.set(.15 * i, .16 * i, a + Math.PI / 2);
      } else if (state.drumRpm > 0 && rotation) {
        // Each folded piece rides a lifter, separates near the top, and falls back to the bath.
        const phase = (time * .74 + i * .142) % 1;
        if (phase < .64) {
          const a = -Math.PI / 2 + phase / .64 * Math.PI * 1.02;
          cloth.position.set(Math.cos(a) * .79 * rotation, Math.sin(a) * .79, .56 - .279 * i);
          cloth.rotation.set(.12 * i, -.27 * i, a + 1.3);
        } else {
          const fall = (phase - .64) / .36;
          cloth.position.set((.15 - .24 * fall) * rotation, .778 - 1.59 * fall ** 1.61, .56 - .279 * i);
          cloth.rotation.set(.16 * i, .38 + .24 * fall, -1.11 + fall * 2.51);
        }
      } else {
        cloth.position.set(-.48 + i * .276, -.850 + .053 * Math.sin(i * 1.6), .547 - i * .279);
        cloth.rotation.set(.17 * i, -.19 * i, .14 * (i - 1.5));
      }
    }
  }

  function waterFlow(feed: boolean, pump: boolean, spin: boolean, animated: boolean) {
    drops.geometry = animated ? dropGeometry : arrowGeometry;
    let count = 0;
    function instance(color: THREE.Color, size: number, stretch = 1) {
      if (count === dropletsLimit) return;
      const width = animated ? size : size * 2.08;
      pose.scale.set(width, width * stretch, width);
      pose.updateMatrix();
      drops.setMatrixAt(count, pose.matrix);
      drops.setColorAt(count++, color);
    }
    function route(curve: THREE.Curve<THREE.Vector3>, maximum: number, duration: number, size: number) {
      const n = animated ? maximum : Math.ceil(maximum / 3);
      for (let i = 0; i < n; i++) {
        const t = (i / n + .047 + (animated ? time * duration : 0)) % 1;
        curve.getPointAt(t, pose.position);
        pose.position.z += .062;
        if (animated) pose.quaternion.identity();
        else pose.quaternion.setFromUnitVectors(vertical, curve.getTangentAt(t, tangent));
        instance(i % 2 ? turquoise : whiteBlue, size);
      }
    }
    if (reveal > 19) {
      if (feed) route(inlet, 27, .69, .042);
      if (pump || spin) route(drain, 17, .58, .041);
      if (spin) {
        const n = animated ? 44 : 22;
        for (let i = 0; i < n; i++) {
          const phase = (i * .2137 + (animated ? time * 2.38 : .07)) % 1;
          const a = i * 2.39996 + (animated ? angle * .79 : 0);
          // Short tangents carry water to the outer tub. It then follows gravity to the pump.
          const r = 1.10 + .214 * Math.min(1, phase * 1.68);
          const advance = Math.min(.54, phase * .77);
          const falling = Math.max(0, (phase - .55) / .45);
          const x = r * Math.cos(a) - advance * Math.sin(a);
          const y = r * Math.sin(a) + advance * Math.cos(a);
          const bounded = Math.min(1, 1.344 / Math.hypot(x, y));
          pose.position.set(
            tubAssembly.position.x + x * bounded * (1 - .4 * falling),
            drumCenterY + y * bounded * (1 - falling) - 1.322 * falling,
            .767 + (i % 4) * .109,
          );
          tangent.set(-Math.sin(a) * (1 - falling), Math.cos(a) * (1 - falling) - falling, .11).normalize();
          pose.quaternion.setFromUnitVectors(vertical, tangent);
          instance(i % 3 ? turquoise : blue, .043 + (i % 4) * .0053, animated ? 1.51 : 1);
        }
      }
    }
    drops.count = count;
    if (count) {
      drops.instanceMatrix.needsUpdate = true;
      if (drops.instanceColor) drops.instanceColor.needsUpdate = true;
    }
    return count > 0;
  }

  function draw(now = performance.now()) {
    if (!reading || !canDraw()) return;
    const state = reading;
    const t = progress(now, viewStart, 310), opacity = progress(now, revealStart, 235);
    current = interpolate(previousView, angles[state.cameraView], t);
    reveal = THREE.MathUtils.lerp(previousReveal, state.shellReveal, opacity);
    if (t === 1) viewStart = 0;
    if (opacity === 1) revealStart = 0;
    const powered = state.powerPlugged !== false && state.stage !== 'power-off';
    const rotation = rotationDirection(state.drumDirection);
    const rotating = powered && state.drumRpm > 0 && Boolean(rotation);
    const feed = powered && (state.inletActive ?? (state.stage === 'filling' && state.tapOpen !== false));
    const pump = powered && (state.pumpActive ?? (state.stage === 'draining' && state.drainClear !== false));
    const spin = powered && (state.spinActive ?? state.stage === 'spinning');
    const ambientMotion = rotating || (reveal > 18 && (feed || pump || spin));
    const animate = !reduceMotion.matches && ambientMotion;
    if (animate && last) {
      const delta = Math.min(.045, (now - last) / 1000);
      time += delta;
      if (rotating) angle += rotation * (state.drumRpm > 400 ? 10.2 : state.drumRpm > 60 ? 2.12 : 1.38) * delta;
    }
    last = animate ? now : 0;
    drum.rotation.z = angle;
    const imbalance = state.stage === 'imbalance-limit' && rotating && animate;
    tubAssembly.position.x = imbalance ? Math.sin(time * 38.0) * .034 : 0;
    tubAssembly.position.y = drumCenterY + (imbalance ? Math.sin(time * 31.4) * .017 : 0);
    tubAssembly.rotation.z = imbalance ? Math.sin(time * 33.3) * .017 : 0;
    placeClothes(state, rotation, spin);
    washWater.update(state.waterLevelPct);

    exterior.visible = reveal < 99.8;
    enamel.opacity = (1 - reveal / 100) ** 1.55;
    const transparent = reveal >= 2;
    enamel.depthWrite = !transparent;
    if (transparent !== enamel.transparent) {
      enamel.transparent = transparent;
      enamel.needsUpdate = true;
    }
    outerShell.material.opacity = .43 - reveal * .0021;
    glass.material.opacity = .27 - reveal * .00157;
    lock.material.color.set(state.doorLocked ? '#db8159' : '#8fc69a');
    const water = THREE.MathUtils.clamp(state.waterLevelPct / 100, 0, 1);
    pushedAir.visible = reveal > 20 && water > .004;
    pushedAir.scale.y = .064 + .33 * water;
    pushedAir.position.y = .958 + pushedAir.scale.y / 2;
    pulse.material.color.set(water > .66 ? '#dda362' : '#bfc8a5');
    clog.visible = reveal > 22 && (state.drainClear === false || state.stage === 'drain-blocked');

    const selected = parts.find(part => part.id === state.selectedPart);
    outline.visible = Boolean(selected && reveal > 25);
    if (selected) {
      outline.position.set(...selected.at);
      outline.scale.set(...selected.size).multiplyScalar(1.071);
    }
    root.rotation.set(current.pitch, current.yaw, 0);
    root.position.copy(target.set(...current.center).applyQuaternion(root.quaternion)).negate();
    const aspect = Math.max(.30, host.clientWidth / host.clientHeight);
    const height = Math.max(current.height, current.width / aspect);
    stage.frame({ orthographic: true, width: height * aspect, height, zoom: 1 });
    stage.contact({ x: -.05, y: -current.center[1] + .015, width: 5.03, height: 1.1, opacity: state.cameraView === 'overview' ? .79 : .30, angle: -.085 });

    waterFlow(feed, pump, spin, animate);
    stage.render();
    host.dataset.threeReady = 'true';
    if (renderer) {
      const { calls, triangles, frame } = renderer.info.render;
      host.dataset.drawCalls = String(calls);
      host.dataset.triangles = String(triangles);
      host.dataset.renderFrame = String(frame);
    }
    if (!reduceMotion.matches && !blurred && visible && (animate || viewStart || revealStart)) stage.requestFrame(draw);
  }

  function resize() {
    if (!canDraw()) return;
    stage.resize();
    draw();
  }
  function update(state: WashingSceneState) {
    if (disposed) return;
    const now = performance.now();
    const transition = Boolean(reading && visible && active && !reduceMotion.matches && state.powerPlugged !== false);
    if (reading?.cameraView !== state.cameraView) {
      previousView = current;
      viewStart = transition ? now : 0;
      pressed = undefined;
    }
    if (reading?.shellReveal !== state.shellReveal) {
      previousReveal = reveal;
      revealStart = transition ? now : 0;
    }
    if (state.powerPlugged === false || state.stage === 'power-off') revealStart = viewStart = last = 0;
    reading = state;
    if (canDraw()) stage.requestFrame(draw);
  }

  function pause() {
    pressed = undefined;
    last = 0;
    stage.cancelFrame();
  }
  const events = new AbortController(), options = { signal: events.signal };
  const visibility = new IntersectionObserver(records => {
    visible = Boolean(records.at(-1)?.isIntersecting);
    if (visible && canDraw()) stage.requestFrame(draw);
    else pause();
  });
  visibility.observe(host);

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !active || contextLost) return;
    pressed = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (pressed?.id === event.pointerId && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 8) pressed = undefined;
  }, options);
  canvas.addEventListener('pointerup', event => {
    if (pressed?.id !== event.pointerId) return;
    const { x, y } = pressed;
    pressed = undefined;
    const box = canvas.getBoundingClientRect();
    if (Math.hypot(event.clientX - x, event.clientY - y) > 8 || event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return;
    pointer.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2);
    ray.setFromCamera(pointer, stage.camera);
    const hit = ray.intersectObjects(hitBoxes, false).find(result => reveal > 24 || result.object.userData.part === 'drum-and-lifters');
    if (hit) onSelect(hit.object.userData.part as WashingPartId);
  }, options);
  canvas.addEventListener('pointercancel', () => { pressed = undefined; }, options);
  canvas.addEventListener('lostpointercapture', () => { pressed = undefined; }, options);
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
  window.addEventListener('scroll', () => { pressed = undefined; }, { ...options, passive: true });
  window.addEventListener('pagehide', event => { if (event.persisted) freeze(); else destroy(); }, options);
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); }, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) freeze(); else resume(); }, options);
  reduceMotion.addEventListener('change', () => {
    viewStart = revealStart = 0;
    if (canDraw()) stage.requestFrame(draw);
  }, options);

  function destroy() {
    if (disposed) return;
    disposed = true;
    events.abort();
    pause();
    visibility.disconnect();
    delete host.dataset.threeReady;
    delete host.dataset.drawCalls;
    delete host.dataset.triangles;
    delete host.dataset.renderFrame;
    (drops.geometry === dropGeometry ? arrowGeometry : dropGeometry).dispose();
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
