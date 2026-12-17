import { benches, updateGestureGuide } from './stage-feedback';
import { Raycaster, Vector2, Vector3, type Object3D } from 'three';
import type { StudioStage } from './studio-stage';
import './orbit.css';

type View = { yaw: number; pitch: number; zoom: number; x: number; y: number };
type Point = { x: number; y: number };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);
// Pan is a fraction of the visible frame, independent of aspect ratio and zoom.
export function directView<K extends string>(host: HTMLElement, stage: StudioStage, config: {
  home(): View; draw(): void; probe?: (ray: Raycaster) => K | null;
  pick(id: K): void; name(id: K): string; miss?(): void;
  hover?(id: K | null): void; enabled?(): boolean; begin?(): void; heldChange?(): void;
}) {
  const canvas = stage.canvas, ray = new Raycaster(), uv = new Vector2();
  const events = new AbortController(), options = { signal: events.signal };
  const view = config.home();
  const points = new Map<number, Point>();
  let moved = false, multi = false, pan = false, right = false;
  let last: (Point & { time: number; type: string }) | undefined;
  let animation = 0, hovered: K | null = null;
  const hint = document.createElement('span'), tip = document.createElement('span');
  hint.className = 'gesture-guide';
  tip.className = 'part-tip';
  tip.hidden = true;
  host.append(hint, tip);
  updateGestureGuide(host);
  matchMedia('(pointer: coarse)').addEventListener('change', () => updateGestureGuide(host), options);
  const resetButton = host.querySelector<HTMLButtonElement>('[data-home]')!;
  function sync() {
    resetButton.title = '复位 · 当前缩放 ' + Math.round(view.zoom*100) + '%';
    const home = config.home();
    resetButton.classList.toggle('changed', (Object.keys(view) as (keyof View)[]).some(k => Math.abs(view[k]-home[k]) > .0001));
  }
  function clearHover() {
    tip.hidden = true;
    canvas.style.cursor = '';
    if (hovered) { hovered = null; config.hover?.(null); }
  }
  function interrupt() {
    host.classList.add('explored');
    cancelAnimationFrame(animation);
    animation = 0;
    clearHover();
  }
  function apply(yaw = 0, pitch = 0, factor = 1, x = 0, y = 0) {
    interrupt();
    view.yaw += yaw;
    view.pitch = clamp(view.pitch + pitch, -1.5, 1.5);
    view.zoom = clamp(view.zoom * factor, .65, 3.5);
    view.x = clamp(view.x + x, -.35, .35);
    view.y = clamp(view.y + y, -.35, .35);
    sync();
    config.draw();
  }
  function release(id: number) {
    points.delete(id);
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function cancel() {
    cancelAnimationFrame(animation);
    animation = 0;
    const held = points.size;
    for (const id of points.keys()) release(id);
    last = undefined;
    clearHover();
    if (held) config.heldChange?.();
  }
  function reset(smooth = false) {
    cancel();
    const home = config.home(), start = {...view}, time = performance.now();
    function step(t: number) {
      const rest = (1 - clamp((t-time)/240, 0, 1)) ** 3;
      for (const k of Object.keys(view) as (keyof View)[]) view[k] = home[k] + (start[k]-home[k])*rest;
      sync();
      config.draw();
      animation = rest ? requestAnimationFrame(step) : 0;
    }
    if (smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches) animation = requestAnimationFrame(step);
    else step(time+240);
  }
  function probe(p: Point, r: DOMRect) {
    uv.set(2*(p.x-r.left)/r.width-1, 1-2*(p.y-r.top)/r.height);
    ray.setFromCamera(uv, stage.camera);
    return config.probe?.(ray) ?? null;
  }
  const point = (e: PointerEvent) => ({x:e.clientX, y:e.clientY});
  canvas.addEventListener('pointerdown', e => {
    if (config.enabled?.() === false || e.button > 2 || points.size >= 2) return;
    interrupt();
    if (!points.size) {
      config.begin?.();
      moved = multi = false;
      pan = e.button !== 0 || e.shiftKey;
      right = e.button === 2;
    } else multi = true;
    if (pan || multi) last = undefined;
    if (e.button !== 0) e.preventDefault();
    points.set(e.pointerId, point(e));
    canvas.setPointerCapture(e.pointerId);
    config.heldChange?.();
  }, options);
  canvas.addEventListener('pointermove', e => {
    const prev = points.get(e.pointerId), p = point(e);
    if (!prev) {
      if (points.size || e.pointerType !== 'mouse' || e.buttons || config.enabled?.() === false) return;
      const r = canvas.getBoundingClientRect(), id = probe(p,r);
      if (!id) return clearHover();
      if (hovered !== id) {
        hovered = id;
        config.hover?.(id);
        tip.textContent = config.name(id);
        tip.hidden = false;
        canvas.style.cursor = 'pointer';
      }
      tip.style.left = clamp(p.x-r.left+12, 4, r.width-tip.offsetWidth-4)+'px';
      tip.style.top = (p.y-r.top < 42 ? p.y-r.top+16 : p.y-r.top-38)+'px';
      return;
    }
    if (!multi && !moved && distance(prev,p) < 8) return;
    moved = true;
    last = undefined;
    points.set(e.pointerId, p);
    const dx = (p.x-prev.x)/canvas.clientWidth, dy = (p.y-prev.y)/canvas.clientHeight;
    if (multi) {
      const other = [...points.values()].find(q => q !== p);
      if (other) apply(0,0,Math.max(4,distance(p,other))/Math.max(4,distance(prev,other)),dx/2,dy/2);
    } else if (pan) apply(0,0,1,dx,dy);
    else apply(dx*4,dy*2);
  }, options);
  canvas.addEventListener('pointerup', e => {
    const prev = points.get(e.pointerId);
    if (!prev) return;
    release(e.pointerId);
    config.heldChange?.();
    const p = point(e), r = canvas.getBoundingClientRect();
    if (multi || moved || pan || distance(p,prev)>=8 || p.x<r.left || p.x>r.right || p.y<r.top || p.y>r.bottom) return;
    const id = probe(p,r);
    if (id) { last = undefined; config.pick(id); }
    else if (last && last.type === e.pointerType && e.timeStamp-last.time < 400 && distance(last,p)<24) reset(true);
    else { last = {...p,time:e.timeStamp,type:e.pointerType}; config.miss?.(); }
  }, options);
  canvas.addEventListener('contextmenu', e => { if (right && (moved || points.size)) e.preventDefault(); }, options);
  canvas.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey || config.enabled?.() === false) return;
    e.preventDefault();
    cancel();
    apply(0,0,Math.exp(-e.deltaY*(e.deltaMode ? .04 : .002)));
  }, {...options, passive:false});
  canvas.addEventListener('pointerleave', clearHover, options);
  canvas.addEventListener('pointercancel', cancel, options);
  canvas.addEventListener('lostpointercapture', e => { if (points.has(e.pointerId)) cancel(); }, options);
  window.addEventListener('scroll', cancel, {...options, passive:true});
  window.addEventListener('blur', cancel, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); }, options);
  window.addEventListener('message', e => {
    if (e.source === parent && e.origin === location.origin && e.data?.type === 'exhibit-cancel-input') cancel();
  }, options);
  host.addEventListener('click', () => host.classList.add('explored'), options);
  return { view, apply, cancel, reset, sync, get held() { return !!points.size; },
    dispose() { events.abort(); cancelAnimationFrame(animation); cancel(); hint.remove(); tip.remove(); } };
}

export function orbitControls<K extends string>(host: HTMLElement, stage: StudioStage, draw: () => void,
  pick: (id: K) => void, probe?: (ray: Raycaster) => K | null) {
  const hud = document.createElement('div'), fine = document.createElement('details');
  hud.className = 'model-hud';
  fine.className = 'fine-view';
  const labels = ['左转','右转','俯看','仰看','缩小','放大','复位','左移','右移','上移','下移'];
  const button = (i: number, text = labels[i]) => `<button type="button" data-action-index="${i}" aria-label="${labels[i]}" title="${labels[i]}" ${i===6?'data-home':''}>${text}</button>`;
  hud.innerHTML = button(5,'+')+button(4,'−')+button(6,'↺');
  fine.innerHTML = '<summary>方向微调</summary><div>'+[0,1,2,3,7,8,9,10].map(i=>button(i)).join('')+'</div>';
  host.append(hud);
  host.after(fine);
  const center = new Vector3();
  const input = directView(host,stage,{
    home:()=>({ yaw:0,pitch:0,zoom:1,x:0,y:0 }), draw:()=>stage.requestFrame(draw),
    probe:ray => benches.get(host)!.canPick() ? probe?.(ray) ?? null : null,
    pick, name:id=>benches.get(host)!.name(id), miss:()=>benches.get(host)!.miss(),
  });
  const v = input.view;
  function action(i: number) {
    input.cancel();
    if (i===6) return input.reset(true);
    input.apply(i===0?-.32:i===1?.32:0, i===2?.2:i===3?-.2:0, i===4?1/1.2:i===5?1.2:1,
      i===7?-.08:i===8?.08:0, i===9?-.08:i===10?.08:0);
  }
  for (const panel of [hud,fine]) panel.onclick = e => {
    e.stopPropagation();
    const button = (e.target as Element).closest('button');
    host.classList.add('explored');
    if (button) action(Number(button.dataset.actionIndex));
  };
  const events = new AbortController(), options = { signal:events.signal };
  host.addEventListener('keydown', e => {
    if (e.target !== host || e.keyCode === 229 || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
    const index = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','-','+','Home'].indexOf(e.key === '=' ? '+' : e.key);
    if (index >= 2 && index < 6) { e.preventDefault(); action(index); }
    if (e.key === 'Escape') input.cancel();
  }, options);
  host.parentElement?.querySelector('[class*="-views"]')?.addEventListener('click', e => {
    if ((e.target as Element).closest('button')) input.reset();
  }, options);
  return {
    get yaw() { return v.yaw; }, get pitch() { return v.pitch; },
    cancel:input.cancel, reset:input.reset,
    frame(height: number, aspect: number, target: Object3D) {
      stage.frame({ orthographic:true, width:height*aspect, height, zoom:v.zoom });
      if (target.visible && v.zoom > 1) target.getWorldPosition(center).multiplyScalar(Math.min(1,(v.zoom-1)*1.5));
      else center.set(0,0,0);
      stage.camera.position.set(center.x-v.x*height*aspect/v.zoom, center.y+v.y*height/v.zoom, 24);
    },
    dispose() { events.abort(); input.dispose(); hud.remove(); fine.remove(); },
  };
}
