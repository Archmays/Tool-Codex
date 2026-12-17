import { orbitControls } from './orbit';
import * as THREE from 'three';
import { StudioStage, manageScene } from './studio-stage';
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
  'front-screen': { target: [0, 2.94, .12], yaw: .12, pitch: .066, width: 8.78, height: 5.81 },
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
  const stage = new StudioStage(host, () => life.resize());
  const model = createTvGeometry();
  const { root, cover, coverMaterial, coverMarks, rails, cones, backlight, status, pcb, display, parts } = model;
  const canvas = stage.canvas;
  canvas.id = 'tv-circuit-3d';
  canvas.setAttribute('aria-label', '电视机三维剖面。可点选零件，也可用下方部件按钮。');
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
  function drawable() { return state && life.drawable(); }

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
    const preset = views[reading.cameraView];
    // The upper bezel is about two world units above the target. Leave the HUD 64 CSS px.
    const target = reading.cameraView === 'front-screen'
      ? { ...preset, height: Math.max(preset.height, 2.03 / (.5 - 64 / host.clientHeight)) }
      : preset;
    const t = settled(now, viewStart, 325), opacityT = settled(now, shellStart, 235);
    current = blend(fromView, target, t);
    reveal = THREE.MathUtils.lerp(fromReveal, reading.shellReveal, opacityT);
    if (t === 1) viewStart = 0;
    if (opacityT === 1) shellStart = 0;
    const front = Math.cos(current.yaw + orbit.yaw) > .10;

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

    root.rotation.set(current.pitch + orbit.pitch, current.yaw + orbit.yaw, 0);
    root.position.copy(destination.set(...current.target).applyQuaternion(root.quaternion)).negate();
    const aspect = Math.max(.30, host.clientWidth / host.clientHeight);
    const height = Math.max(current.height, current.width / aspect);
    orbit.frame(height, aspect, outline);
    stage.contact({ x: .07, y: -2.33, width: 8.65, height: 1.49, opacity: reading.cameraView.includes('closeup') ? 0 : .88, angle: -.04 });
    const flowing = showRhythm(reading, front, now);
    stage.render();

    if (!reduced.matches && life.live() && (viewStart || shellStart || flowing)) stage.requestFrame(draw);
  }

  function update(next: TvSceneState) {
    if (life.disposed) return;
    const animate = Boolean(state && life.live() && !reduced.matches);
    const now = performance.now();
    if (state?.cameraView !== next.cameraView) {
      fromView = current;
      viewStart = animate ? now : 0;
      orbit.reset();
    }
    if (state?.shellReveal !== next.shellReveal) {
      fromReveal = reveal;
      shellStart = animate ? now : 0;
    }
    state = next;
    if (drawable()) stage.requestFrame(draw);
  }

  const orbit = orbitControls(host, stage, draw, onSelect, ray => {
    if (reveal < 25 || Math.cos(current.yaw + orbit.yaw) > .1) return null;
    const hit = ray.intersectObjects(pickBoxes, false)[0];
    return hit ? hit.object.userData.id as TvPartId : null;
  });
  const life = manageScene(host, stage, {
    draw, motion: reduced,
    pause() { orbit.cancel(); previous = 0; },
    settle() { viewStart = shellStart = 0; },
    cleanup() {
      (beads.geometry === arrowGeometry ? beadGeometry : arrowGeometry).dispose();
      orbit.dispose();
    },
  });
  return { update, destroy: life.destroy, setActive: life.setActive };
}
