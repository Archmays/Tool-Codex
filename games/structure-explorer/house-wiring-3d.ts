import * as THREE from 'three';
import { StudioStage } from './studio-stage';
import { breakerIds, createHouseWiringGeometry, type WireRoute } from './house-wiring-geometry';

export type CameraView = 'overview' | 'breakers' | 'rooms' | 'utility';
export type WiringSceneState = {
  cameraView: CameraView;
  wallReveal: number;
  selectedPart: string | null;
  powered: Readonly<Record<string, boolean>>;
  breakerStates: Readonly<Record<string, 'on' | 'off' | 'tripped'>>;
  watts: number;
  kitchenAmps: number;
  leakShown: boolean;
  bedroomTraveler?: 0 | 1;
};

const views = {
  overview: { target: [0, 1.43, .10], pitch: .47, yaw: -.24, width: 14.65, height: 7.85 },
  breakers: { target: [-5.03, 2.49, -1.6], pitch: .16, yaw: -.11, width: 3.32, height: 2.22 },
  rooms: { target: [-2.05, 1.48, -.54], pitch: .47, yaw: -.19, width: 7.95, height: 5.72 },
  utility: { target: [3.34, .94, -.07], pitch: .39, yaw: -.21, width: 7.75, height: 5.69 },
} as const;

const loadWatts: Readonly<Record<string, number>> = {
  livingLight: 12, bedroomLight: 12, deskLamp: 10, fan: 55, kettle: 2000, microwave: 1200, oven: 1500, washer: 500,
};
const dotBudget = 240;
const up = new THREE.Vector3(0, 1, 0);

function measureRoute(route: WireRoute) {
  const points = route.points.map(position => new THREE.Vector3(...position));
  let total = 0;
  const sections = points.slice(1).map((to, index) => {
    const from = points[index];
    const length = from.distanceTo(to);
    total += length;
    return { from, to, start: total - length, length };
  }).filter(section => section.length > .0001);
  return { ...route, sections, length: total };
}

type MeasuredRoute = ReturnType<typeof measureRoute>;

function lampPools() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const soft = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    soft.addColorStop(0, 'rgba(255,221,143,.65)');
    soft.addColorStop(.6, 'rgba(255,214,121,.25)');
    soft.addColorStop(1, 'rgba(255,214,121,0)');
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, 128, 128);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.InstancedMesh(new THREE.PlaneGeometry(2.1, 2.75), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }), 2);
}

export function createHouseWiring3D(host: HTMLElement, onPick: (id: string) => void) {
  const stage = new StudioStage(host, resize);
  const house = createHouseWiringGeometry();
  const { root, walls, wires, fanBlades, meter } = house;
  stage.scene.add(root);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = stage.canvas;
  canvas.id = 'house-wiring-3d';
  canvas.setAttribute('aria-label', '三维剖面房屋。可点击电表、断路器、开关和电器，等效操作也在下方按钮中。');
  host.prepend(canvas);

  const indicator = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), house.indicators.length);
  const pools = lampPools();
  const handles = new THREE.InstancedMesh(new THREE.BoxGeometry(.142, .11, .082), new THREE.MeshStandardMaterial({ roughness: .46 }), breakerIds.length);
  const flags = new THREE.InstancedMesh(new THREE.BoxGeometry(.076, .037, .014), new THREE.MeshBasicMaterial({ toneMapped: false }), breakerIds.length);
  const currentMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), currentMaterial, dotBudget);
  const arrows = new THREE.InstancedMesh(new THREE.ConeGeometry(.49, 1.50, 6), currentMaterial, dotBudget);
  for (const mesh of [indicator, pools, handles, flags, dots, arrows]) mesh.frustumCulled = false;
  root.add(indicator, pools, handles, flags, dots, arrows);

  const pickBox = new THREE.BoxGeometry(1, 1, 1);
  const marker = new THREE.LineSegments(new THREE.EdgesGeometry(pickBox), new THREE.LineBasicMaterial({ color: '#9d6440', transparent: true, opacity: .76, depthTest: false }));
  marker.visible = false;
  marker.renderOrder = 5;
  root.add(marker);
  const pickPaint = new THREE.MeshBasicMaterial();
  const hitMeshes = house.hits.map(hit => {
    const mesh = new THREE.Mesh(pickBox, pickPaint);
    mesh.position.set(...hit.center);
    mesh.scale.set(...hit.size);
    mesh.userData.id = hit.id;
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  });
  const routes = house.routes.map(measureRoute);
  const pose = new THREE.Object3D();
  const tint = new THREE.Color();
  const axis = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  let snapshot: WiringSceneState | null = null;
  let view = { ...views.overview } as { target: readonly [number, number, number]; pitch: number; yaw: number; width: number; height: number };
  let nextView = view;
  let reveal = 65;
  let lastReveal = 65;
  let wallChangeAt = 0, viewChangeAt = 0, leakUntil = 0, resumeTimer = 0;
  let panPitch = 0, panYaw = 0, lastFrame = 0, fanPhase = 0;
  let lastMotionFrame = 0;
  let active = true, paused = false, disposed = false, contextLost = false, visible = true;
  let readingWatts = -1;
  let gesture: { id: number; x: number; y: number; pitch: number; yaw: number; moved: boolean } | null = null;
  let rendererRef: THREE.WebGLRenderer | null = null;
  stage.scene.traverse(node => {
    if (node instanceof THREE.Mesh) node.onAfterRender = renderer => { rendererRef = renderer; };
  });

  function powered(id: string) {
    return snapshot?.powered[id] === true;
  }

  function setInstance(mesh: THREE.InstancedMesh, index: number, color: string) {
    pose.updateMatrix();
    mesh.setMatrixAt(index, pose.matrix);
    mesh.setColorAt(index, tint.set(color));
  }

  function commitInstances(mesh: THREE.InstancedMesh) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function operationalDetails() {
    if (!snapshot) return;
    let count = 0;
    pose.rotation.set(0, 0, 0);
    for (const item of house.indicators) {
      if (!(item.id === 'meter' ? snapshot.breakerStates.main === 'on' : powered(item.id))) continue;
      pose.position.set(...item.center);
      pose.scale.set(item.radius, item.radius * (item.id.endsWith('Light') && item.id !== 'deskLamp' ? .19 : .65), item.radius);
      setInstance(indicator, count++, item.color ?? '#f5bd69');
    }
    indicator.count = count;
    commitInstances(indicator);
    let poolCount = 0;
    for (const lamp of ['livingLight', 'bedroomLight']) {
      if (!powered(lamp)) continue;
      pose.position.set(lamp === 'livingLight' ? -2.77 : -.25, .044, .27);
      pose.rotation.set(-Math.PI / 2, 0, 0);
      pose.scale.setScalar(1);
      pose.updateMatrix();
      pools.setMatrixAt(poolCount++, pose.matrix);
    }
    pools.count = poolCount;
    pools.visible = poolCount > 0;
    commitInstances(pools);
    house.breakerLocations.forEach(([x], i) => {
      const state = snapshot?.breakerStates[breakerIds[i]] ?? 'off';
      const raised = state === 'on';
      pose.position.set(x, raised ? 2.52 : 2.37, -1.273);
      pose.rotation.set(raised ? -.36 : .36, 0, 0);
      pose.scale.set(1, 1, 1);
      setInstance(handles, i, i === 0 ? '#6d8290' : '#d6dce0');
      pose.rotation.set(0, 0, 0);
      pose.position.set(x, 2.68, -1.313);
      setInstance(flags, i, raised ? '#509066' : state === 'tripped' ? '#c35047' : '#ae6558');
    });
    commitInstances(handles);
    commitInstances(flags);
    const target = house.hits.find(hit => hit.id === snapshot?.selectedPart);
    marker.visible = !!target;
    if (target) {
      marker.position.set(...target.center);
      marker.scale.set(...target.size).multiplyScalar(1.12);
    }
    if (snapshot.watts !== readingWatts) {
      meter.set(snapshot.watts);
      readingWatts = snapshot.watts;
    }
  }

  function routeActive(route: MeasuredRoute) {
    if (!snapshot) return false;
    if (route.signal === 'PE') return route.id === 'ground' && snapshot.leakShown;
    if (reveal < 1 || (route.traveler !== undefined && route.traveler !== (snapshot.bedroomTraveler ?? 0))) return false;
    if (route.id === 'main') return snapshot.breakerStates.main === 'on' && snapshot.watts > 0;
    return !!route.load && powered(route.load);
  }

  function current(now: number) {
    const still = motion.matches;
    const mesh = still ? arrows : dots;
    dots.visible = !still;
    arrows.visible = still;
    let index = 0;
    let flowing = false;
    for (const route of routes) {
      if (!routeActive(route)) continue;
      const stationary = still || (route.id === 'ground' && now >= leakUntil);
      flowing ||= !stationary;
      const watts = route.load ? loadWatts[route.load] ?? 0 : snapshot?.watts ?? 0;
      const density = 2.0 + 3.85 * Math.min(1, watts / 2200);
      const count = Math.min(stationary ? 5 : 27, Math.max(2, Math.round(route.length * (stationary ? .56 : density))));
      const warning = route.id === 'kitchen' && (snapshot?.kitchenAmps ?? 0) >= 17;
      const color = route.signal === 'PE' ? '#f8e36a' : warning ? '#f8a766' : route.signal === 'N' ? '#c8f2ff' : '#ffd0a4';
      for (let i = 0; i < count && index < dotBudget; i++) {
        const offset = stationary ? (i + .48) / count : ((i / count + lastMotionFrame * (route.id === 'ground' ? .0045 : .00155) / route.length) % 1);
        const distance = route.length * offset;
        const leg = route.sections.find(segment => distance < segment.start + segment.length) ?? route.sections.at(-1);
        if (!leg) continue;
        pose.position.copy(leg.from).lerp(leg.to, (distance - leg.start) / leg.length);
        pose.position.z += .043;
        pose.scale.setScalar(still ? .13 : route.id === 'ground' ? .052 : .036);
        if (still) pose.quaternion.setFromUnitVectors(up, axis.subVectors(leg.to, leg.from).normalize());
        else pose.quaternion.identity();
        setInstance(mesh, index++, color);
      }
    }
    mesh.count = index;
    mesh.visible = index > 0;
    commitInstances(mesh);
    return flowing;
  }

  function smooth(now: number, start: number, duration: number) {
    if (!start) return 1;
    const amount = Math.max(0, Math.min(1, (now - start) / duration));
    return 1 - (1 - amount) ** 3;
  }

  function draw(now = performance.now()) {
    if (disposed || contextLost || !active || document.hidden || !snapshot) return;
    const viewBlend = smooth(now, viewChangeAt, 310);
    const wallBlend = smooth(now, wallChangeAt, 235);
    reveal = THREE.MathUtils.lerp(lastReveal, snapshot.wallReveal, wallBlend);
    walls.visible = reveal < 99.9;
    walls.material.opacity = Math.max(0, Math.min(1, 1 - reveal / 100));
    walls.material.depthWrite = reveal < .1;
    wires.visible = reveal >= 1;
    const interp = (key: 'pitch' | 'yaw' | 'width' | 'height') => THREE.MathUtils.lerp(view[key], nextView[key], viewBlend);
    const aspect = Math.max(.3, host.clientWidth / Math.max(1, host.clientHeight));
    const height = Math.max(interp('height'), interp('width') / aspect);
    root.rotation.set(interp('pitch') + panPitch, interp('yaw') + panYaw, .015);
    aim.set(...view.target).lerp(pose.position.set(...nextView.target), viewBlend).applyQuaternion(root.quaternion);
    root.position.copy(aim).multiplyScalar(-1);
    stage.frame({ orthographic: true, width: height * aspect, height, zoom: 1 });
    stage.contact({ x: 0, y: snapshot.cameraView === 'breakers' ? 0 : -height * .235, width: height * aspect * 1.05, height: height * .36, opacity: snapshot.cameraView === 'overview' ? .62 : 0, angle: .035 });
    if (!motion.matches && !paused) {
      const dt = lastFrame ? Math.min(60, now - lastFrame) : 0;
      lastMotionFrame += dt;
      if (powered('fan')) fanPhase -= dt * .012;
    }
    fanBlades.rotation.z = fanPhase;
    lastFrame = now;
    const flowing = current(now);
    stage.render();
    if (rendererRef) {
      const { calls, triangles, frame } = rendererRef.info.render;
      host.dataset.drawCalls = String(calls);
      host.dataset.triangles = String(triangles);
      host.dataset.renderFrame = String(frame);
    }
    host.dataset.threeReady = 'true';
    if (viewBlend === 1) { view = nextView; viewChangeAt = 0; }
    if (wallBlend === 1) { lastReveal = reveal; wallChangeAt = 0; }
    if (!paused && visible && !motion.matches && (viewChangeAt || wallChangeAt || flowing || powered('fan'))) {
      stage.requestFrame(draw);
    }
  }

  function resize() {
    if (disposed || contextLost || !active) return;
    stage.resize();
    draw();
  }

  function update(next: WiringSceneState) {
    if (disposed) return;
    const now = performance.now();
    if (snapshot?.cameraView !== next.cameraView) {
      if (viewChangeAt) {
        const blend = smooth(now, viewChangeAt, 310);
        const target = new THREE.Vector3(...view.target).lerp(aim.set(...nextView.target), blend);
        view = {
          target: target.toArray(),
          pitch: THREE.MathUtils.lerp(view.pitch, nextView.pitch, blend),
          yaw: THREE.MathUtils.lerp(view.yaw, nextView.yaw, blend),
          width: THREE.MathUtils.lerp(view.width, nextView.width, blend),
          height: THREE.MathUtils.lerp(view.height, nextView.height, blend),
        };
      }
      nextView = views[next.cameraView];
      viewChangeAt = motion.matches || !snapshot ? 0 : now;
      panPitch = panYaw = 0;
    }
    if (snapshot?.wallReveal !== next.wallReveal) {
      lastReveal = reveal;
      wallChangeAt = motion.matches || !snapshot ? 0 : now;
    }
    if (next.leakShown && !snapshot?.leakShown) leakUntil = now + 860;
    snapshot = next;
    operationalDetails();
    draw(now);
  }

  function release(rollback: boolean) {
    if (!gesture) return;
    const previous = gesture;
    gesture = null;
    if (canvas.hasPointerCapture(previous.id)) canvas.releasePointerCapture(previous.id);
    if (rollback && previous.moved) {
      panPitch = previous.pitch;
      panYaw = previous.yaw;
    }
  }

  function resume() {
    window.clearTimeout(resumeTimer);
    paused = false;
    lastFrame = 0;
    draw();
  }

  function suspend() {
    window.clearTimeout(resumeTimer);
    stage.cancelFrame();
    paused = true;
    lastFrame = 0;
    release(true);
  }

  function cancel() {
    suspend();
    resumeTimer = window.setTimeout(resume, 180);
  }

  function pointerDown(event: PointerEvent) {
    if (!active || contextLost || event.button !== 0 || gesture) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, pitch: panPitch, yaw: panYaw, moved: false };
    canvas.setPointerCapture(event.pointerId);
    resume();
  }

  function pointerMove(event: PointerEvent) {
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 6) return;
    gesture.moved = true;
    panYaw = THREE.MathUtils.clamp(gesture.yaw + dx * .004, -.34, .34);
    panPitch = THREE.MathUtils.clamp(gesture.pitch + dy * .003, -.15, .27);
    stage.requestFrame(draw);
  }

  function pointerUp(event: PointerEvent) {
    if (!gesture || gesture.id !== event.pointerId) return;
    const moved = gesture.moved;
    release(false);
    if (moved) { draw(); return; }
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height), stage.camera);
    const hit = ray.intersectObjects(hitMeshes, false)[0];
    if (hit) onPick(hit.object.userData.id);
  }

  function hide() { if (document.hidden) suspend(); else resume(); }
  function pagehide(event: PageTransitionEvent) { if (event.persisted) suspend(); else dispose(); }
  function pageshow(event: PageTransitionEvent) { if (event.persisted) resume(); }
  function contextLostEvent(event: Event) {
    event.preventDefault();
    contextLost = true;
    delete host.dataset.threeReady;
    suspend();
  }
  function contextRestored() {
    contextLost = false;
    stage.restoreEnvironment();
    resume();
  }

  const observer = new IntersectionObserver(records => {
    visible = records.at(-1)?.isIntersecting ?? false;
    if (visible) resume();
    else suspend();
  });
  observer.observe(host);
  const io = new AbortController();
  const signal = { signal: io.signal };
  canvas.addEventListener('pointerdown', pointerDown, signal);
  canvas.addEventListener('pointermove', pointerMove, signal);
  canvas.addEventListener('pointerup', pointerUp, signal);
  canvas.addEventListener('pointercancel', cancel, signal);
  canvas.addEventListener('lostpointercapture', event => { if (gesture?.id === event.pointerId) cancel(); }, signal);
  canvas.addEventListener('webglcontextlost', contextLostEvent, signal);
  canvas.addEventListener('webglcontextrestored', contextRestored, signal);
  window.addEventListener('scroll', cancel, { ...signal, passive: true });
  window.addEventListener('blur', suspend, signal);
  window.addEventListener('focus', resume, signal);
  window.addEventListener('pagehide', pagehide, signal);
  window.addEventListener('pageshow', pageshow, signal);
  document.addEventListener('visibilitychange', hide, signal);
  motion.addEventListener('change', () => {
    stage.cancelFrame();
    viewChangeAt = wallChangeAt = 0;
    draw();
  }, signal);

  function dispose() {
    if (disposed) return;
    suspend();
    disposed = true;
    io.abort();
    observer.disconnect();
    delete host.dataset.threeReady;
    stage.dispose();
  }

  stage.resize();
  return {
    update,
    cancel,
    setActive(value: boolean) {
      active = value;
      if (active) {
        paused = false;
        resize();
      } else suspend();
    },
    dispose,
  };
}
