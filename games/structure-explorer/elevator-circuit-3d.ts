import { orbitControls } from './orbit';
import * as THREE from 'three';
import { StudioStage, manageScene } from './studio-stage';
import { carX, counterX, createElevatorGeometry, floorY, machineY, type ElevatorPartId, type Point } from './elevator-circuit-geometry';

export type { ElevatorPartId } from './elevator-circuit-geometry';
export type ElevatorView = 'overview' | 'machine' | 'car' | 'pit';
export type ElevatorSceneState = {
  carFloor: number;
  counterFloor: number;
  travel: 'idle' | 'up' | 'down';
  paused: boolean;
  showMotion: boolean;
  moving: boolean;
  direction: 'idle' | 'up' | 'down';
  brakeEngaged: boolean;
  signalActive: boolean;
  mainsPowerOn: boolean;
  effectiveCarDoorClosed: boolean;
  hallDoorsClosed?: readonly boolean[];
  lightCurtainBlocked: boolean;
  overloaded: boolean;
  safetyChainClosed: boolean;
  doorsOpen: boolean;
  shaftReveal: number;
  cameraView: ElevatorView;
  selectedPart: ElevatorPartId | null;
};

type View = { target: Point; pitch: number; yaw: number; width: number; height: number };

function viewAt(view: ElevatorView, floor: number): View {
  switch (view) {
    case 'machine': return { target: [-.12, 9.06, .02], pitch: .29, yaw: -.25, width: 4.86, height: 3.52 };
    case 'car': return { target: [carX -.08, floorY(floor) + .54, .27], pitch: .23, yaw: -.19, width: 3.64, height: 2.85 };
    case 'pit': return { target: [.45, 1.64, .07], pitch: .34, yaw: -.48, width: 4.24, height: 3.81 };
    case 'overview': return { target: [-.07, 4.83, .06], pitch: .16, yaw: -.42, width: 6.37, height: 11.34 };
  }
}

function blend(from: View, to: View, amount: number): View {
  const lerp = THREE.MathUtils.lerp;
  return {
    target: [lerp(from.target[0], to.target[0], amount), lerp(from.target[1], to.target[1], amount), lerp(from.target[2], to.target[2], amount)],
    pitch: lerp(from.pitch, to.pitch, amount),
    yaw: lerp(from.yaw, to.yaw, amount),
    width: lerp(from.width, to.width, amount),
    height: lerp(from.height, to.height, amount),
  };
}

function easedTime(now: number, start: number, duration: number) {
  const linear = start ? THREE.MathUtils.clamp((now - start) / duration, 0, 1) : 1;
  return 1 - (1 - linear) ** 3;
}

const beadCount = 75;
const beadSize = new THREE.Vector3(0, 1, 0);

export function mountElevator3d(host: HTMLElement, onSelect: (part: ElevatorPartId) => void) {
  const studio = new StudioStage(host, () => life.resize());
  const scene = createElevatorGeometry();
  const { root, jaws, carDoors, hallDoors, hallDoorFaces, facade, shaftMaterial, cabinLamp, panelLamp, brakeLamp, curtain, powerRoute, weakRoute, driveRail } = scene;
  const canvas = studio.canvas;
  canvas.id = 'elevator-circuit-3d';
  canvas.setAttribute('aria-label', '四层电梯井道三维模型。可点选零件，也可使用下方部件按钮。');
  host.prepend(canvas);
  studio.scene.add(root);

  // Project the rope and its two ends with the very same camera as the shaft.
  const guide = document.createElementNS('http://www.w3.org/2000/svg','svg');
  guide.classList.add('lift-guide');
  guide.setAttribute('aria-hidden','true');
  guide.innerHTML = `<polyline stroke="#895228" fill="none" stroke-width="2.5" stroke-linejoin="round"/>
    ${['#126762','#91451c'].map(color=>`<g fill="${color}">
      <path stroke="${color}" stroke-width="2"/><circle r="4" stroke="white" stroke-width="2"/>
      <rect width="76" height="28" rx="8"/>
      <text fill="white" text-anchor="middle" font-size="14" font-weight="700"></text></g>`).join('')}`;
  host.append(guide);
  const markers = [...guide.querySelectorAll('g')];
  const point = new THREE.Vector3();
  const rope = guide.querySelector('polyline')!;
  function track(reading: ElevatorSceneState) {
    const visible = reading.showMotion && reading.cameraView==='overview' && reveal>=25 && !reading.selectedPart;
    guide.style.display = visible ? 'block' : 'none';
    if (!visible) return;
    const width=host.clientWidth, height=host.clientHeight;
    const project=(x:number,y:number,z:number)=>{
      point.set(x,y,z).applyMatrix4(root.matrixWorld).project(studio.camera);
      return [(1+point.x)*width/2,(1-point.y)*height/2];
    };
    const car = floorY(reading.carFloor), weight = floorY(reading.counterFloor);
    const radius=(counterX-carX)/2;
    const path=[project(carX,car+1.57,-.125)];
    for(let i=0;i<=16;i++){
      const a=Math.PI*i/16;
      path.push(project(carX+radius*(1-Math.cos(a)),machineY+radius*Math.sin(a),-.125));
    }
    path.push(project(counterX,weight+1.11,-.125));
    rope.setAttribute('points',path.join(' '));
    const ends=[project(carX,car+.72,.53),project(counterX,weight+.53,.01)];
    markers.forEach((marker,i)=>{
      const [x,y]=ends[i];
      const left = x < ends[1-i][0] || (x===ends[1-i][0] && !i);
      const tx = left ? 46 : width-46;
      const ty = THREE.MathUtils.clamp(y, left?22:72, height-22);
      marker.style.display = x<0 || x>width || y<0 || y>height ? 'none' : 'block';
      marker.setAttribute('transform',`translate(${x} ${y})`);
      marker.querySelector('path')!.setAttribute('d',`M0 0L${tx-x} ${ty-y}`);
      marker.querySelector('rect')!.setAttribute('transform',`translate(${tx-x-38} ${ty-y-14})`);
      const label=marker.querySelector('text')!;
      label.setAttribute('transform',`translate(${tx-x} ${ty-y+5})`);
      const arrow = reading.travel==='idle' ? '' : (reading.travel==='up')===!i ? ' ↑' : ' ↓';
      const copy=(i?'对重块':'轿厢')+arrow;
      if(label.textContent!==copy) label.textContent=copy;
    });
  }

  const arrowsGeometry = new THREE.ConeGeometry(.55, 1.44, 6);
  const beadGeometry = new THREE.SphereGeometry(1, 7, 5);
  const beadPaint = new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: false });
  // Both signal colors are instances of the same geometry and draw call.
  const beads = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(beadGeometry, beadPaint, beadCount);
  beads.count = 0;
  beads.frustumCulled = false;
  beads.renderOrder = 5;
  root.add(beads);

  const box = new THREE.BoxGeometry();
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({
    color: '#a35840', transparent: true, opacity: .79, depthTest: false,
  }));
  const rayMaterial = new THREE.MeshBasicMaterial();
  const pickHitBoxes = new Map<ElevatorPartId, THREE.Mesh>();
  for (const { id } of scene.parts()) {
    const mesh = new THREE.Mesh(box, rayMaterial);
    mesh.visible = false;
    root.add(mesh);
    pickHitBoxes.set(id, mesh);
  }
  outline.renderOrder = 6;
  root.add(outline);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const target = new THREE.Vector3();
  const drawPose = new THREE.Object3D();
  const position = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const powerColor = new THREE.Color('#ffac79');
  const signalColor = new THREE.Color('#9de4d7');

  let state: ElevatorSceneState | undefined;
  let currentView = viewAt('overview', 1);
  let fromView = currentView;
  let reveal = 65, revealFrom = 65, revealStart = 0, viewStart = 0, doorsStart = 0, phase = 0, previousTime = 0;
  let carDoorOpen = 0, carDoorFrom = 0, carDoorTo = 0;
  const landOpen = [0, 0, 0, 0], landFrom = [...landOpen], landTo = [...landOpen];
  function shouldDraw() { return state && life.drawable(); }

  function renderBeads(reading: ElevatorSceneState, now: number) {
    const rolling = reading.moving;
    const animated = rolling && !reading.paused && !reducedMotion.matches;
    if (animated && previousTime) phase += Math.min(40, now - previousTime) / 1000;
    previousTime = animated ? now : 0;
    beads.geometry = animated ? beadGeometry : arrowsGeometry;
    let count = 0;
    function instances(curve: THREE.Curve<THREE.Vector3>, strength: 'control' | 'power', offset: number) {
      const high = strength === 'power';
      const length = curve.getLength();
      const quantity = Math.min(28, Math.max(high ? 3 : 4, Math.round(length * (animated ? 3.6 : 1.4))));
      for (let index = 0; index < quantity && count < beadCount; index++) {
        const t = (index / quantity + offset + (animated ? phase * (high ? 1.35 : 1) / Math.max(length, .5) : 0)) % 1;
        curve.getPointAt(t, position);
        drawPose.position.set(position.x, position.y, position.z + .066);
        drawPose.scale.setScalar(high ? (animated ? .069 : .146) : (animated ? .042 : .119));
        if (animated) drawPose.quaternion.identity();
        else drawPose.quaternion.setFromUnitVectors(beadSize, curve.getTangentAt(t, direction).normalize());
        drawPose.updateMatrix();
        beads.setMatrixAt(count, drawPose.matrix);
        beads.setColorAt(count, high ? powerColor : signalColor);
        count++;
      }
    }
    if (reveal > 14 && reading.mainsPowerOn) {
      if (reading.signalActive || rolling) {
        instances(scene.motionPath, 'control', .048);
        if (reading.safetyChainClosed) instances(weakRoute, 'control', .035);
      }
      if (rolling && !reading.brakeEngaged) instances(powerRoute, 'power', .09);
    }
    beads.count = count;
    beads.visible = count > 0;
    if (count) {
      beads.instanceMatrix.needsUpdate = true;
      if (beads.instanceColor) beads.instanceColor.needsUpdate = true;
    }
    return animated && count > 0;
  }

  function setOpenings(now: number) {
    const t = easedTime(now, doorsStart, 280);
    carDoorOpen = THREE.MathUtils.lerp(carDoorFrom, carDoorTo, t);
    carDoors[0].position.x = -(.27 + .47 * carDoorOpen);
    carDoors[1].position.x = .27 + .47 * carDoorOpen;
    for (let i = 0; i < hallDoors.length; i++) {
      landOpen[i] = THREE.MathUtils.lerp(landFrom[i], landTo[i], t);
      hallDoors[i][0].position.x = carX - (.344 + .61 * landOpen[i]);
      hallDoors[i][1].position.x = carX + .344 + .61 * landOpen[i];
    }
    if (t === 1) doorsStart = 0;
  }

  function draw(now = performance.now()) {
    if (!state || !shouldDraw()) return;
    const reading = state;
    const shaftT = easedTime(now, revealStart, 245);
    const viewT = easedTime(now, viewStart, 330);
    reveal = THREE.MathUtils.lerp(revealFrom, reading.shaftReveal, shaftT);
    currentView = blend(fromView, viewAt(reading.cameraView, reading.carFloor), viewT);
    if (shaftT === 1) revealStart = 0;
    if (viewT === 1) viewStart = 0;

    facade.visible = reveal < 99.8;
    shaftMaterial.opacity = (1 - reveal / 100) ** 1.52;
    shaftMaterial.depthWrite = reveal < 2;
    const transparent = reveal >= 2;
    if (shaftMaterial.transparent !== transparent) {
      shaftMaterial.transparent = transparent;
      shaftMaterial.needsUpdate = true;
    }
    hallDoorFaces.opacity = .87 + .13 * (1 - reveal / 100);

    scene.place(reading.carFloor, reading.counterFloor);
    setOpenings(now);
    const separation = reading.brakeEngaged ? .584 : .75;
    jaws[0].position.set(.46 - separation, machineY, 0);
    jaws[1].position.set(.46 + separation, machineY, 0);
    brakeLamp.material.color.set(reading.brakeEngaged ? '#f3b477' : '#b4ddd0');
    panelLamp.material.color.set(!reading.mainsPowerOn ? '#685e5c' : reading.safetyChainClosed ? '#94d2a6' : '#e58d56');
    cabinLamp.material.color.set(reading.mainsPowerOn ? '#ffdea7' : '#917965');
    curtain.visible = reading.lightCurtainBlocked && reveal >= 12;
    driveRail.material.color.set(reading.moving ? '#c56b56' : '#a26856');

    for (const part of scene.parts()) {
      const hit = pickHitBoxes.get(part.id)!;
      hit.position.set(...part.at);
      hit.scale.set(...part.size);
      if (part.id === reading.selectedPart) {
        outline.position.copy(hit.position);
        outline.scale.copy(hit.scale).multiplyScalar(1.08);
      }
    }
    outline.visible = Boolean(reading.selectedPart && (reveal > 14 || reading.cameraView === 'machine'));

    root.rotation.set(currentView.pitch + orbit.pitch, currentView.yaw + orbit.yaw, 0);
    root.position.copy(target.set(...currentView.target).applyQuaternion(root.quaternion)).negate();
    const aspect = Math.max(.3, host.clientWidth / host.clientHeight);
    const height = Math.max(currentView.height, currentView.width / aspect);
    orbit.frame(height, aspect, outline);
    studio.contact({ x: -.24, y: -4.75, width: 6.5, height: 1.39, opacity: reading.cameraView === 'overview' ? .80 : 0, angle: -.05 });

    const flowing = renderBeads(reading, now);
    studio.render();
    track(reading);

    if (!reducedMotion.matches && life.live() && (flowing || doorsStart || viewStart || revealStart)) studio.requestFrame(draw);
  }

  function update(next: ElevatorSceneState) {
    if (life.disposed) return;
    const changed = performance.now();
    const animate = Boolean(state && !reducedMotion.matches && life.live());
    if (next.shaftReveal !== state?.shaftReveal) {
      revealFrom = reveal;
      revealStart = animate ? changed : 0;
    }
    if (next.cameraView !== state?.cameraView) {
      fromView = currentView;
      viewStart = animate ? changed : 0;
      orbit.reset();
    }
    const openCar = next.doorsOpen || !next.effectiveCarDoorClosed;
    const atLanding = Math.abs(Math.round(next.carFloor) - next.carFloor) < .005;
    const landTargets = landTo.map((_, index) => next.hallDoorsClosed?.[index] === false || (openCar && atLanding && index + 1 === Math.round(next.carFloor)) ? 1 : 0);
    if (Number(openCar) !== carDoorTo || landTargets.some((amount, index) => landTo[index] !== amount)) {
      carDoorFrom = carDoorOpen;
      carDoorTo = Number(openCar);
      for (let index = 0; index < landTo.length; index++) {
        landFrom[index] = landOpen[index];
        landTo[index] = landTargets[index];
      }
      doorsStart = animate ? changed : 0;
    }
    state = next;
    if (shouldDraw()) studio.requestFrame(draw);
  }

  const orbit = orbitControls(host, studio, draw, onSelect, ray => {
    const hit = ray.intersectObjects([...pickHitBoxes.values()], false)[0]?.object;
    for (const [id, candidate] of pickHitBoxes) {
      if (candidate === hit && (reveal >= 25 || state?.cameraView === 'machine')) return id;
    }
    return null;
  });
  const life = manageScene(host, studio, {
    draw, motion: reducedMotion,
    pause() { orbit.cancel(); previousTime = 0; },
    settle() { viewStart = revealStart = doorsStart = 0; },
    cleanup() {
      // One may be detached from the mesh after switching motion preferences.
      const detached = beads.geometry === arrowsGeometry ? beadGeometry : arrowsGeometry;
      detached.dispose();
      orbit.dispose();
    },
  });
  return { update, destroy: life.destroy, setActive: life.setActive };
}
