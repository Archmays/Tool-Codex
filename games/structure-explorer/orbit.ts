import { Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { rovingGroup } from '../../packages/ui/input';
import type { StudioStage } from './studio-stage';

export function orbitControls(host: HTMLElement, stage: StudioStage, draw: () => void, pick: (ray: Raycaster) => void) {
  const canvas = stage.canvas;
  const ray = new Raycaster(), center = new Vector3();
  const events = new AbortController(), options = { signal: events.signal };
  const bar = document.createElement('div');
  bar.className = 'orbit';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', '转动和缩放模型');
  const labels = ['左转', '右转', '俯看', '仰看', '缩小', '放大', '复位'];
  const paths = [
    'M8 5 3 10l5 5M4 10h11a6 6 0 0 1 0 12',
    'm16 5 5 5-5 5m4-5H9a6 6 0 0 0 0 12',
    'M6 9l6-6 6 6M12 3v12M4 20h16',
    'M6 15l6 6 6-6M12 21V9M4 4h16',
    'M5 12h14', 'M5 12h14M12 5v14', 'M4 4v6h6M4 10a9 9 0 1 1 1 7',
  ];
  bar.innerHTML = labels.map((label,i) => `<button type="button" title="${label}" aria-label="${label}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[i]}"/></svg><span>${label}</span></button>`).join('');
  host.after(bar);
  bar.addEventListener('click', e => e.stopPropagation());
  const keys = rovingGroup(bar, { items: 'button', columns: () => labels.length });
  const buttons = [...bar.querySelectorAll('button')];
  let yaw = 0, pitch = 0, zoom = 1;
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number; moved: boolean } | undefined;
  function cancel() {
    if (!drag) return;
    const held = drag;
    drag = undefined;
    if (canvas.hasPointerCapture(held.id)) canvas.releasePointerCapture(held.id);
    if (held.moved) { yaw = held.yaw; pitch = held.pitch; stage.requestFrame(draw); }
  }
  function reset() { cancel(); yaw = pitch = 0; zoom = 1; }
  function move(x: number, y: number) {
    yaw = x;
    pitch = Math.max(-1, Math.min(1, y));
    stage.requestFrame(draw);
  }
  function action(i: number) {
    cancel();
    if (i === 6) reset();
    if (i === 4 || i === 5) zoom = Math.max(.6, Math.min(3, zoom + (i === 4 ? -.2 : .2)));
    move(yaw + (i === 0 ? -.32 : i === 1 ? .32 : 0), pitch + (i === 2 ? .2 : i === 3 ? -.2 : 0));
  }
  buttons.forEach((button, i) => button.onclick = () => action(i));
  host.addEventListener('keydown', e => {
    if (e.keyCode === 229 || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
    const index = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','-','+','Home'].indexOf(e.key === '=' ? '+' : e.key);
    if (index === 6) reset();
    else if (index >= 2) { e.preventDefault(); action(index); }
    if (e.key === 'Escape') cancel();
  }, options);
  host.parentElement?.querySelector('[class*="-views"]')?.addEventListener('click', e => {
    if ((e.target as Element).closest('button')) action(6);
  }, options);
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || drag) { cancel(); return; }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch, moved: false };
    canvas.setPointerCapture(e.pointerId);
  }, options);
  canvas.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx,dy) < 7) return;
    drag.moved = true;
    move(drag.yaw + dx * 4 / canvas.clientWidth, drag.pitch + dy * 2 / canvas.clientHeight);
  }, options);
  canvas.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return;
    const { moved, x, y } = drag;
    drag = undefined;
    if (moved || Math.hypot(e.clientX-x,e.clientY-y) >= 7) return;
    const r = canvas.getBoundingClientRect();
    const u = (e.clientX-r.left)/r.width, v = (e.clientY-r.top)/r.height;
    if (u < 0 || u > 1 || v < 0 || v > 1) return;
    ray.setFromCamera(new Vector2(2*u-1,1-2*v), stage.camera);
    pick(ray);
  }, options);
  canvas.addEventListener('pointercancel', cancel, options);
  canvas.addEventListener('lostpointercapture', cancel, options);
  window.addEventListener('scroll', cancel, { ...options, passive: true });
  window.addEventListener('message', e => {
    if (e.source === parent && e.origin === location.origin && e.data?.type === 'exhibit-cancel-input') cancel();
  }, options);
  return {
    get yaw() { return yaw; }, get pitch() { return pitch; },
    cancel, reset,
    frame(height: number, aspect: number, target: Object3D) {
      stage.frame({ orthographic: true, width: height * aspect, height, zoom });
      // Keep the selected component in view as the magnification increases.
      if (target.visible && zoom > 1) target.getWorldPosition(center).multiplyScalar(Math.min(1,(zoom-1)*1.5));
      else center.set(0,0,0);
      stage.camera.position.set(center.x, center.y, 24);
    },
    dispose() { events.abort(); keys.destroy(); bar.remove(); },
  };
}
