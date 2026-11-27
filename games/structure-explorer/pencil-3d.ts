import * as THREE from 'three';
import { pencilParts, type PencilPartId } from './data/pencil-parts';
import { createPencilGeometry, createCrossSection, createLongitudinalSection, PENCIL_DIMENSIONS } from './pencil-geometry';
import { StudioStage } from './studio-stage';

export type StructureView = 'assembled' | 'xray' | 'exploded' | 'cross' | 'longitudinal';
export type StructureState = { rotation: [number, number]; pan: [number, number]; dragMode: 'rotate' | 'pan'; scale: number; selected: string | null; gesturing: boolean; ready: boolean; view: StructureView; exploded: boolean; explodeAmount: number; inspecting: boolean; contextLost: boolean };
type Anchor = { id: PencilPartId; x: number; y: number };
const groupedParts: Partial<Record<PencilPartId, PencilPartId[]>> = {
  seam: ['wood-upper', 'wood-lower'], tip: ['wood-upper', 'wood-lower', 'core'],
};
const offsets: Record<string, number> = { 'paint-upper': 3.3, 'wood-upper': 1.65, core: 0, 'wood-lower': -1.65, 'paint-lower': -3.3 };

/** The same meshes are assembled, exploded and ray-picked. No projected SVG substitutes. */
export function createPencil3D(host: HTMLElement, notify: (state: StructureState) => void, picked: (id: PencilPartId) => void, projectLabels: (points: Anchor[], referenceBottom: number) => void) {
  const stage = new StudioStage(host, resize);
  const { scene, canvas } = stage;
  canvas.id = 'pencil-3d'; canvas.setAttribute('aria-label', '三维铅笔。选择旋转或平移后拖动，滚轮或双指缩放；点击部件，在原位看它的材料。');
  host.prepend(canvas);
  const guides = new THREE.Group();
  const guideMaterial = new THREE.LineDashedMaterial({ color: '#a89178', transparent: true, depthWrite: false, dashSize: .075, gapSize: .065 });
  for (const x of [-2.55, 2.55]) {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, -3.3, -.19), new THREE.Vector3(x, 3.3, -.19)]);
    const line = new THREE.Line(geometry, guideMaterial);
    line.computeLineDistances();
    line.renderOrder = -1;
    guides.add(line);
  }
  const pivot = new THREE.Group(); scene.add(pivot); pivot.add(guides);
  const { root, parts } = createPencilGeometry(); pivot.add(root);
  const cross = createCrossSection(), longitudinal = createLongitudinalSection(); pivot.add(cross, longitudinal);
  // The segmented line identifies the joint on the end face, with a readable width at phone sizes.
  const seam = new THREE.Group(); seam.name = 'seam'; seam.userData.partId = 'seam';
  const seamMaterial = new THREE.MeshStandardMaterial({ color: '#886342' });
  const dashGeometry = new THREE.BoxGeometry(.004, .011, .036);
  for (const sign of [-1, 1]) {
    for (const distance of [.136, .203, .27]) {
      const dash = new THREE.Mesh(dashGeometry, seamMaterial);
      dash.position.set(.074, 0, sign * distance);
      dash.name = 'seam'; dash.userData.partId = 'seam';
      seam.add(dash);
    }
  }
  cross.add(seam);
  const tailSeam = new THREE.Group();
  const tailSeamMaterial = new THREE.MeshStandardMaterial({ color: '#966a47', roughness: .9 });
  const tailSeamGeometry = new THREE.BoxGeometry(.0008, .004, .22);
  for (const sign of [-1, 1]) {
    const join = new THREE.Mesh(tailSeamGeometry, tailSeamMaterial);
    join.position.set(PENCIL_DIMENSIONS.tail + .001, 0, sign * .22);
    join.userData.partId = 'seam';
    tailSeam.add(join);
  }
  root.add(tailSeam);
  const meshes = [root, cross, longitudinal].flatMap(group => {
    const records: { mesh: THREE.Mesh; id: PencilPartId; materials: THREE.MeshStandardMaterial[] }[] = [];
    const originals = new Set<THREE.MeshStandardMaterial>();
    group.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const materials = (Array.isArray(node.material) ? node.material : [node.material]).map(material => {
        originals.add(material);
        return material.clone();
      });
      node.material = Array.isArray(node.material) ? materials : materials[0];
      records.push({ mesh: node, id: node.userData.partId, materials });
    });
    originals.forEach(material => material.dispose());
    return records;
  });
  const cutReference = createPencilGeometry().root;
  cutReference.scale.setScalar(.48); cutReference.position.set(0, 2.5, 0);
  cutReference.rotation.set(.38, .28, 0);
  cutReference.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      material.transparent = true;
      material.opacity = .45;
      material.depthWrite = false;
    }
  });
  pivot.add(cutReference);
  const cuttingPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ color: '#ad674c', transparent: true, opacity: .4, side: THREE.DoubleSide, depthWrite: false }));
  cutReference.add(cuttingPlane);
  const ray = new THREE.Raycaster();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let view: StructureView = 'assembled', selected: PencilPartId | null = null, isolated: PencilPartId | null = null, scale = 1, rotation: [number, number] = [.79, -.29];
  let pan = [0, 0], amount = 0, desired = 0, active = true, disposed = false, contextLost = false, firstFrame = false;
  let frameWidth = 12.2, frameHeight = 4.5;
  let opening: { from: number; start: number } | null = null;
  let dragMode: 'rotate' | 'pan' = 'rotate', dragAction: 'rotate' | 'pan' = 'rotate';
  let saved: { rotation: [number, number]; scale: number; pan: number[] } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let initial: { rotation: [number, number]; scale: number; pan: number[] } | null = null;
  let down: { x: number; y: number } | null = null, moved = false, multi = false;
  const state = (): StructureState => ({ rotation: [...rotation], pan: [pan[0], pan[1]], dragMode, scale, selected, gesturing: pointers.size > 0, ready: firstFrame && !disposed && !contextLost, view, exploded: desired > 0, explodeAmount: amount, inspecting: isolated !== null, contextLost });
  function publish() { host.dataset.view = view; host.dataset.selected = selected ?? ''; host.dataset.exploded = String(desired > 0); host.dataset.explodeAmount = String(amount); host.dataset.inspecting = String(!!isolated); notify(state()); }
  function layout() {
    const section = !isolated && (view === 'cross' || view === 'longitudinal');
    root.visible = !section; cross.visible = section && view === 'cross'; longitudinal.visible = section && view === 'longitudinal';
    cutReference.visible = section;
    cuttingPlane.rotation.set(view === 'longitudinal' ? Math.PI / 2 : 0, view === 'cross' ? Math.PI / 2 : 0, 0);
    cuttingPlane.scale.set(view === 'cross' ? 1 : 9, 1, 1);
    const aspect = Math.max(.2, host.clientWidth / Math.max(1, canvas.clientHeight));
    const compactCross = cross.visible && (aspect < 1.25 || canvas.clientHeight < 260);
    cross.rotation.set(0, -Math.PI / 2, 0);
    cross.scale.setScalar(compactCross ? 4.7 : 5.6);
    cross.position.y = -.5;
    cutReference.position.y = compactCross ? 2.65 : 2.5;
    longitudinal.rotation.x = -Math.PI / 2; longitudinal.position.y = -.5;
    const isolatedParts = isolated ? groupedParts[isolated] ?? [isolated] : null;
    for (const [id, group] of parts) {
      group.visible = !isolatedParts || isolated === 'tip' || isolatedParts.includes(id as PencilPartId);
      group.position.set(0, isolated || section || view === 'xray' ? 0 : offsets[id] * amount, 0);
      const groove = id === 'wood-upper' ? -.9 : id === 'wood-lower' ? .9 : 0;
      group.rotation.x = groove * (isolated === id ? 1.2 : isolated || section || view === 'xray' ? 0 : amount);
    }
    const focusIds = selected ? [selected, ...(groupedParts[selected] ?? [])] : [];
    for (const { mesh, id, materials } of meshes) {
      const focused = !isolated && focusIds.includes(id);
      const xray = view === 'xray' && !isolated;
      const shell = xray && id !== 'core';
      const ghost = !isolated && !!selected && !focused;
      const opacity = shell ? .14 * (ghost ? .75 : 1) : ghost && !xray ? .22 : 1;
      const transparent = opacity < 1;
      for (const material of materials) {
        material.opacity = opacity;
        if (material.transparent !== transparent) {
          material.transparent = transparent;
          material.needsUpdate = true;
        }
        material.depthWrite = !transparent;
        material.emissive.set(focused ? '#a96c23' : '#000000');
        material.emissiveIntensity = focused ? .28 : 0;
      }
      mesh.renderOrder = shell ? id.startsWith('wood') ? 1 : 2 : 0;
    }
    const tilt = isolated && isolated !== 'tip' && aspect < 1 ? .9 : section || isolated ? -.04 : .46;
    pivot.rotation.set(rotation[0], rotation[1], tilt);
    pivot.position.set(pan[0] + (isolated === 'tip' ? 4.3 : 0), pan[1], 0);
    guides.visible = !isolated && view === 'exploded' && amount > .01;
    guides.scale.y = amount;
    guideMaterial.opacity = amount * .58;
    tailSeam.visible = !isolated && !section && view === 'assembled' && amount < .01;
    const width = isolated && isolated !== 'tip' && aspect < 1 ? 8 : isolated ? 11.2 : view === 'cross' ? 6.4 : 11.7;
    frameHeight = Math.max(isolated && aspect < 1 ? 10.8 : isolated ? 2.4 : view === 'exploded' ? 8.7 : section ? 6.2 : 4.5, width / aspect);
    frameWidth = frameHeight * aspect;
    stage.frame({ orthographic: section, width: frameWidth, height: frameHeight, zoom: scale });
    stage.contact({
      x: pan[0],
      y: (section ? -2.38 : -.70 - amount * 2.6) + pan[1],
      width: cross.visible ? 4.6 : 13,
      height: cross.visible ? 1.05 : .89,
      opacity: isolated === 'tip' ? 0 : section ? .34 : .68 - amount * .23,
      angle: section || isolated ? 0 : .16,
    });
  }
  const point = new THREE.Vector3();
  const referenceBounds = new THREE.Box3();
  function project() {
    const { camera } = stage;
    const group = cross.visible ? cross : longitudinal.visible ? longitudinal : root;
    const points: Anchor[] = [];
    if (!isolated) for (const node of group.children) {
      const id: PencilPartId | undefined = node.userData.partId;
      if (!id || !node.visible) continue;
      const paint = id.startsWith('paint');
      const half = id.endsWith('upper') ? 1 : -1;
      if (group === cross) {
        if (id === 'seam') point.set(.077, 0, -.23);
        else if (id === 'core') point.set(.077, 0, 0);
        else point.set(.077, half * (paint ? .298 : .22), paint ? .172 : 0);
      } else if (id === 'core') {
        point.set(-2, group === longitudinal ? -.002 : 0, 0);
      } else if (group === longitudinal) {
        point.set(paint ? 3 : .6, -.002, paint ? -.344 : -.19);
      } else {
        point.set(paint ? 2.9 : .6, half * (paint ? .298 : .18), paint ? .172 : 0);
      }
      node.localToWorld(point).project(camera);
      if (Math.abs(point.x) < 1 && Math.abs(point.y) < 1) points.push({ id, x: (point.x + 1) * canvas.clientWidth / 2, y: (1 - point.y) * canvas.clientHeight / 2 });
    }
    let referenceBottom = 0;
    if (cross.visible) {
      referenceBounds.setFromObject(cutReference);
      // This camera looks along Z, so the bounds' lowest world Y gives the visual bottom.
      point.copy(referenceBounds.min).project(camera);
      referenceBottom = (1 - point.y) * canvas.clientHeight / 2;
    }
    projectLabels(points, referenceBottom);
  }
  function draw() {
    if (disposed || contextLost || !active || document.hidden) return;
    layout();
    stage.render();
    if (!firstFrame) {
      firstFrame = true;
      host.dataset.threeReady = 'true';
    }
    publish();
    project();
  }
  function resize() {
    if (disposed || contextLost || !active) return;
    stage.resize();
    draw();
  }
  function animate(time: number) {
    if (!active || disposed || contextLost || document.hidden || !opening) return;
    const progress = THREE.MathUtils.clamp((time - opening.start) / 300, 0, 1);
    amount = progress === 1 ? desired : THREE.MathUtils.lerp(opening.from, desired, 1 - (1 - progress) ** 3);
    draw();
    if (progress < 1) stage.requestFrame(animate);
    else opening = null;
  }
  function settle() {
    stage.cancelFrame();
    opening = null;
    amount = desired;
  }
  function cancel(rollback = true) {
    const ids = [...pointers.keys()]; pointers.clear();
    if (rollback && initial) { rotation = initial.rotation; scale = initial.scale; pan = initial.pan; }
    initial = null; down = null; moved = false; multi = false;
    for (const id of ids) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    draw();
  }
  function reset() {
    cancel();
    rotation = isolated ? [.25, -.15] : view === 'cross' ? [.08, -.08] : view === 'longitudinal' ? [.04, -.05] : [.79, -.29];
    scale = isolated === 'tip' ? 3.2 : 1; pan = [0, 0]; draw();
  }
  function setExplodeAmount(value: number, animateValue = false) {
    if (isolated || !Number.isFinite(value)) return;
    cancel();
    desired = THREE.MathUtils.clamp(value, 0, 1);
    if (view !== 'exploded' && view !== 'assembled') {
      rotation = [.79, -.29]; scale = 1; pan = [0, 0];
    }
    view = desired > 0 ? 'exploded' : 'assembled';
    if (animateValue && !motion.matches && amount !== desired) {
      opening = { from: amount, start: performance.now() };
      stage.requestFrame(animate);
    } else settle();
    draw();
  }
  function setView(next: StructureView) {
    if (isolated) return;
    cancel();
    view = next;
    if (view === 'longitudinal' && selected === 'wood-lower') selected = 'wood-upper';
    if (view === 'longitudinal' && selected === 'paint-lower') selected = 'paint-upper';
    desired = view === 'exploded' ? 1 : 0;
    settle();
    reset();
  }
  function focusPart(id: PencilPartId | null) {
    if (id && !(id in pencilParts)) return;
    cancel(); selected = id; draw();
  }
  function inspect(id: PencilPartId) {
    if (id === 'all' || !(id in pencilParts)) return;
    cancel(); settle();
    saved = { rotation: [...rotation], scale, pan: [...pan] };
    isolated = id;
    reset();
  }
  function returnParts() {
    cancel();
    if (saved) {
      rotation = saved.rotation; scale = saved.scale; pan = saved.pan; saved = null;
    }
    isolated = null; draw();
  }
  function zoom(factor: number) { scale = THREE.MathUtils.clamp(scale * factor, .6, 8); draw(); }
  function turn(x: number, y: number) { rotation[0] += y; rotation[1] += x; draw(); }
  function moveByPixels(dx: number, dy: number) {
    pan[0] += dx * frameWidth / (scale * canvas.clientWidth);
    pan[1] -= dy * frameHeight / (scale * canvas.clientHeight);
    draw();
  }
  function hit(x: number, y: number) {
    if (isolated) return;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), stage.camera);
    const group = view === 'cross' ? cross : view === 'longitudinal' ? longitudinal : root;
    const hits = ray.intersectObject(group, true).filter(h => {
      let node: THREE.Object3D | null = h.object;
      while (node) { if (!node.visible) return false; node = node.parent; }
      return !!h.object.userData.partId;
    });
    const hit = view === 'xray' ? hits.find(h => h.object.userData.partId === 'core') ?? hits[0] : hits[0];
    if (hit) picked(hit.object.userData.partId);
  }
  canvas.addEventListener('pointerdown', e => {
    if (!active || contextLost || e.button !== 0) return;
    host.closest<HTMLElement>('#stage')?.focus({ preventScroll: true });
    settle(); if (!pointers.size) { initial = { rotation: [...rotation], scale, pan: [...pan] }; down = { x: e.clientX, y: e.clientY }; moved = false; multi = false; dragAction = e.shiftKey ? 'pan' : dragMode; }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); multi ||= pointers.size > 1;
    canvas.setPointerCapture(e.pointerId); draw();
  });
  canvas.addEventListener('pointermove', e => {
    const previous = pointers.get(e.pointerId); if (!previous) return;
    const before = [...pointers.values()]; pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) moved = true;
    if (pointers.size === 1 && moved) {
      if (dragAction === 'pan') moveByPixels(e.clientX - previous.x, e.clientY - previous.y);
      else turn((e.clientX - previous.x) * .012, (e.clientY - previous.y) * .012);
    }
    else if (pointers.size === 2) {
      const after = [...pointers.values()]; const distance = (ps: { x: number; y: number }[]) => Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      const old = distance(before); if (old > 2) zoom(distance(after) / old);
      const dx = (after[0].x + after[1].x - before[0].x - before[1].x) / 2, dy = (after[0].y + after[1].y - before[0].y - before[1].y) / 2;
      moveByPixels(dx, dy);
    }
  });
  canvas.addEventListener('pointerup', e => {
    if (!pointers.has(e.pointerId)) return;
    const click = !moved && !multi; pointers.delete(e.pointerId);
    if (!pointers.size) initial = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    draw(); if (click) hit(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointercancel', () => cancel());
  canvas.addEventListener('lostpointercapture', e => { if (pointers.has(e.pointerId)) cancel(); });
  canvas.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey || !active) return; e.preventDefault(); cancel(); zoom(Math.exp(-e.deltaY * .002)); }, { passive: false });
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    contextLost = true;
    firstFrame = false;
    delete host.dataset.threeReady;
    settle();
    cancel();
    publish();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    stage.restoreEnvironment();
    contextLost = false;
    resize();
  });
  const stop = () => { settle(); cancel(); };
  window.addEventListener('blur', stop);
  const hidden = () => { if (document.hidden) stop(); else resize(); };
  document.addEventListener('visibilitychange', hidden);
  const scroll = () => { if (pointers.size || amount !== desired) stop(); };
  window.addEventListener('scroll', scroll, { passive: true });
  const hidePage = (event: PageTransitionEvent) => { if (event.persisted) stop(); else destroy(); };
  const showPage = (event: PageTransitionEvent) => { if (event.persisted && !disposed) resize(); };
  window.addEventListener('pagehide', hidePage); window.addEventListener('pageshow', showPage);
  function destroy() {
    if (disposed) return;
    disposed = true;
    stop();
    delete host.dataset.threeReady;
    window.removeEventListener('blur', stop); window.removeEventListener('scroll', scroll); window.removeEventListener('pagehide', hidePage); window.removeEventListener('pageshow', showPage); document.removeEventListener('visibilitychange', hidden);
    stage.dispose();
  }
  resize();
  return { state, refresh: draw, setView, setExplodeAmount, focusPart, inspect, returnParts, reset, zoom, turn, setDragMode(next: 'rotate' | 'pan') { cancel(); dragMode = next; draw(); }, pan(x: number, y: number) { pan[0] += x; pan[1] += y; draw(); }, cancel, suspend: stop, setActive(value: boolean) { stop(); active = value; if (active) resize(); }, destroy };
}
