import * as THREE from 'three';
import { StudioStage } from './studio-stage';
import { createTvGeometry, type Point, type TvPartId, type TvRailId } from './tv-circuit-geometry';
import type { TvSnapshot } from './tv-circuit-model';

export type { TvPartId } from './tv-circuit-geometry';
export type TvView = 'overview' | 'front-screen' | 'psu-closeup' | 'tcon-closeup';
export type TvSceneState = Pick<TvSnapshot, 'screenState' | 'red' | 'green' | 'blue' | 'volume' | 'audioActive' |
  'rail220vActive' | 'rail5vActive' | 'rail12vActive' | 'railBacklightActive' | 'tconSignalActive'> & {
    shellReveal: number;
    cameraView: TvView;
    selectedPart: TvPartId | null;
  };

type View = { target: Point; yaw: number; pitch: number; width: number; height: number };
const views: Record<TvView, View> = {
  overview: { target: [0, 2.49, -.25], yaw: 2.79, pitch: .17, width: 8.46, height: 5.84 },
  'front-screen': { target: [0, 2.57, .12], yaw: .12, pitch: .066, width: 8.13, height: 5.38 },
  'psu-closeup': { target: [1.62, 2.65, -.52], yaw: 2.98, pitch: .15, width: 4.38, height: 3.60 },
  'tcon-closeup': { target: [-.64, 3.53, -.43], yaw: 2.98, pitch: .13, width: 4.45, height: 3.31 },
};

function blend(from: View, to: View, t: number): View {
  const lerp = THREE.MathUtils.lerp;
  return {
    target: [lerp(from.target[0], to.target[0], t), lerp(from.target[1], to.target[1], t), lerp(from.target[2], to.target[2], t)],
    yaw: lerp(from.yaw, to.yaw, t),
    pitch: lerp(from.pitch, to.pitch, t),
    width: lerp(from.width, to.width, t),
    height: lerp(from.height, to.height, t),
  };
}

function settled(now: number, start: number, duration: number) {
  const linear = start ? THREE.MathUtils.clamp((now - start) / duration, 0, 1) : 1;
  return 1 - (1 - linear) ** 3;
}

function energized(rail: TvRailId, reading: TvSceneState) {
  switch (rail) {
    case 'mains': return reading.rail220vActive;
    case 'standby': return reading.rail5vActive;
    case 'main': return reading.rail12vActive;
    case 'audio': return reading.audioActive;
    case 'backlight': return reading.railBacklightActive;
    case 'image': return reading.tconSignalActive;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const maxBeads = 94;

export function mountTv3d(host: HTMLElement, onSelect: (part: TvPartId) => void) {
  const stage = new StudioStage(host, resize);
  const model = createTvGeometry();
  const { root, cover, coverMaterial, coverMarks, rails, cones, backlight, status, pcb, display, parts } = model;
  const canvas = stage.canvas;
  canvas.id = 'tv-circuit-3d';
  canvas.setAttribute('aria-label', '电视机三维剖面。可点选零件，也可用下方部件按钮。');
  canvas.style.touchAction = 'pan-y pinch-zoom';
  host.prepend(canvas);
  stage.scene.add(root);

  const beadGeometry = new THREE.SphereGeometry(1, 8, 5);
  const arrowGeometry = new THREE.ConeGeometry(.60, 1.50, 7);
  const beadPaint = new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: false });
  const beads = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(beadGeometry, beadPaint, maxBeads);
  beads.frustumCulled = false;
  beads.renderOrder = 4;
  beads.count = 0;
  root.add(beads);
  const audioRings = new THREE.InstancedMesh(
    new THREE.TorusGeometry(.36, .012, 5, 22),
    new THREE.MeshBasicMaterial({ color: '#cc9d6b', transparent: true, opacity: .64, depthWrite: false, toneMapped: false }),
    4,
  );
  audioRings.count = 0;
  audioRings.frustumCulled = false;
  audioRings.renderOrder = 3;
  root.add(audioRings);

  const box = new THREE.BoxGeometry();
  const pickMaterial = new THREE.MeshBasicMaterial();
  const pickBoxes = parts.map(part => {
    const hit = new THREE.Mesh(box, pickMaterial);
    hit.position.set(...part.at);
    hit.scale.set(...part.size);
    hit.userData.id = part.id;
    hit.visible = false;
    root.add(hit);
    return hit;
  });
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({
    color: '#a25a3a', transparent: true, opacity: .73, depthTest: false,
  }));
  outline.renderOrder = 6;
  root.add(outline);
  const pointer = new THREE.Vector2();
  const caster = new THREE.Raycaster();
  const destination = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const tint = new THREE.Color();
  const softened = new THREE.Color('#6e7771'), lampLight = new THREE.Color('#fff2cf');
  const pose = new THREE.Object3D();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  let state: TvSceneState | undefined;
  let current = views.overview, fromView = current;
  let viewStart = 0, shellStart = 0, elapsed = 0, previous = 0;
  let reveal = 65, fromReveal = 65;
  let active = true, visible = true, blurred = false, disposed = false, contextLost = false;
  let click: { id: number; x: number; y: number } | undefined;
  let renderer: THREE.WebGLRenderer | undefined;
  pcb.onAfterRender = ref => { renderer = ref; };
  // The front or a close-up can cull the main assembly.
  status.onAfterRender = ref => { renderer = ref; };
  backlight.onAfterRender = ref => { renderer = ref; };

  function drawable() {
    return Boolean(state && active && !disposed && !contextLost && !document.hidden &&
      ((visible && !blurred) || !host.dataset.threeReady) && host.clientWidth && host.clientHeight);
  }

  function showRhythm(reading: TvSceneState, front: boolean, now: number) {
    const power = reading.rail220vActive;
    const animate = !reduced.matches && !front && power;
    if (animate && previous) elapsed += Math.min(45, now - previous) / 1000;
    previous = animate ? now : 0;
    beads.geometry = animate ? beadGeometry : arrowGeometry;
    let count = 0;
    for (const rail of rails) {
      const lit = energized(rail.id, reading);
      const live = lit && (rail.id === 'mains' || reveal >= 28);
      rail.mesh.material.color.copy(rail.color).lerp(softened, lit ? .04 : .68);
      rail.mesh.material.emissiveIntensity = live ? .20 : .015;
      if (!live || front) continue;
      const steps = Math.max(2, Math.min(17, Math.round(rail.length * (animate ? 9.5 : 3.9))));
      tint.copy(rail.color).lerp(lampLight, rail.id === 'image' ? .36 : .49);
      for (let i = 0; i < steps && count < maxBeads; i++) {
        const t = (i / steps + .078 + (animate ? elapsed / rail.length * .79 : 0)) % 1;
        rail.curve.getPointAt(t, pose.position);
        pose.position.z -= .047;
        const size = rail.id === 'mains' || rail.id === 'main' ? .057 : .039;
        pose.scale.setScalar(animate ? size : size * 2.55);
        if (animate) pose.quaternion.identity();
        else pose.quaternion.setFromUnitVectors(UP, rail.curve.getTangentAt(t, direction).normalize());
        pose.updateMatrix();
        beads.setMatrixAt(count, pose.matrix);
        beads.setColorAt(count++, tint);
      }
    }
    beads.count = count;
    beads.visible = count > 0;
    beads.instanceMatrix.needsUpdate = count > 0;
    if (beads.instanceColor) beads.instanceColor.needsUpdate = count > 0;

    const speakers = !front && reveal > 29 && reading.audioActive;
    const volume = reading.volume / 100;
    let rings = 0;
    for (const cone of cones) {
      cone.position.z = -.485 - (speakers && animate ? Math.sin(elapsed * 21) * .049 * volume : 0);
      if (!speakers) continue;
      for (const wave of [0, 1]) {
        const pulse = animate ? (elapsed * 1.70 + wave * .45) % 1 : wave * .41;
        pose.position.set(cone.position.x, cone.position.y, -.556 - pulse * .11);
        pose.quaternion.identity();
        const expansion = .96 + volume * (.21 + pulse * .84);
        pose.scale.set(expansion * 1.53, expansion, 1);
        pose.updateMatrix();
        audioRings.setMatrixAt(rings++, pose.matrix);
      }
    }
    audioRings.count = rings;
    audioRings.visible = rings > 0;
    if (rings) {
      audioRings.material.opacity = .26 + volume * .48;
      audioRings.instanceMatrix.needsUpdate = true;
    }
    return animate && (count > 0 || speakers);
  }

  function draw(now = performance.now()) {
    if (!state || !drawable()) return;
    const reading = state;
    const target = views[reading.cameraView];
    const t = settled(now, viewStart, 325), opacityT = settled(now, shellStart, 235);
    current = blend(fromView, target, t);
    reveal = THREE.MathUtils.lerp(fromReveal, reading.shellReveal, opacityT);
    if (t === 1) viewStart = 0;
    if (opacityT === 1) shellStart = 0;
    const front = Math.cos(current.yaw) > .10;

    cover.visible = reveal < 99.8;
    coverMaterial.opacity = (1 - reveal / 100) ** 1.62;
    coverMaterial.depthWrite = reveal < 2;
    const transparent = reveal >= 2;
    if (transparent !== coverMaterial.transparent) {
      coverMaterial.transparent = transparent;
      coverMaterial.needsUpdate = true;
    }
    coverMarks.material.opacity = (1 - reveal / 100) ** 2.6;
    coverMarks.visible = reveal < 58;
    backlight.material.emissiveIntensity = reading.railBacklightActive ? .43 : .005;
    backlight.material.color.set(reading.railBacklightActive ? '#ffffff' : '#a09c89');
    status.material.color.set(reading.screenState === 'off-no-power' ? '#34403f' : reading.screenState === 'standby' ? '#ef725e' : '#9cddb0');
    display.update(reading.screenState, reading.red, reading.green, reading.blue, reading.cameraView === 'front-screen');
    const selected = parts.find(part => part.id === reading.selectedPart);
    outline.visible = Boolean(selected && !front && reveal > 20);
    if (selected) {
      outline.position.set(...selected.at);
      outline.scale.set(...selected.size).multiplyScalar(1.06);
    }

    root.rotation.set(current.pitch, current.yaw, 0);
    root.position.copy(destination.set(...current.target).applyQuaternion(root.quaternion)).negate();
    const aspect = Math.max(.30, host.clientWidth / host.clientHeight);
    const height = Math.max(current.height, current.width / aspect);
    stage.frame({ orthographic: true, width: height * aspect, height, zoom: 1 });
    stage.contact({ x: .07, y: -2.33, width: 8.65, height: 1.49, opacity: reading.cameraView.includes('closeup') ? 0 : .88, angle: -.04 });
    const flowing = showRhythm(reading, front, now);
    stage.render();
    host.dataset.threeReady = 'true';
    if (renderer) {
      const { calls, triangles, frame } = renderer.info.render;
      host.dataset.drawCalls = String(calls);
      host.dataset.triangles = String(triangles);
      host.dataset.renderFrame = String(frame);
    }

    if (!reduced.matches && visible && !blurred && (viewStart || shellStart || flowing)) stage.requestFrame(draw);
  }

  function resize() {
    if (!drawable()) return;
    stage.resize();
    draw();
  }

  function update(next: TvSceneState) {
    if (disposed) return;
    const animate = Boolean(state && visible && active && !reduced.matches);
    const now = performance.now();
    if (state?.cameraView !== next.cameraView) {
      fromView = current;
      viewStart = animate ? now : 0;
      click = undefined;
    }
    if (state?.shellReveal !== next.shellReveal) {
      fromReveal = reveal;
      shellStart = animate ? now : 0;
    }
    state = next;
    if (drawable()) stage.requestFrame(draw);
  }

  function pause() {
    click = undefined;
    previous = 0;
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
    click = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (click?.id === event.pointerId && Math.hypot(event.clientX - click.x, event.clientY - click.y) > 8) click = undefined;
  }, options);
  canvas.addEventListener('pointerup', event => {
    if (click?.id !== event.pointerId) return;
    const { x, y } = click;
    click = undefined;
    if (reveal < 25 || Math.cos(current.yaw) > .1 || Math.hypot(event.clientX - x, event.clientY - y) > 8) return;
    const bounds = canvas.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) return;
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    caster.setFromCamera(pointer, stage.camera);
    const hit = caster.intersectObjects(pickBoxes, false)[0];
    if (hit) onSelect(hit.object.userData.id as TvPartId);
  }, options);
  canvas.addEventListener('lostpointercapture', () => { click = undefined; }, options);
  canvas.addEventListener('pointercancel', () => { click = undefined; }, options);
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
    if (drawable()) stage.requestFrame(draw);
  }
  window.addEventListener('blur', freeze, options);
  window.addEventListener('focus', resume, options);
  window.addEventListener('pagehide', event => { if (event.persisted) freeze(); else destroy(); }, options);
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); }, options);
  window.addEventListener('scroll', () => { click = undefined; }, { ...options, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) freeze(); else resume(); }, options);
  reduced.addEventListener('change', () => {
    viewStart = shellStart = 0;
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
    (beads.geometry === arrowGeometry ? beadGeometry : arrowGeometry).dispose();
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
