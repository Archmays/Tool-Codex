import { benches, discovery, updateGestureGuide } from './stage-feedback';
import { ignoreGameKey, rovingGroup } from '../../packages/ui/input';

export function revealLabel(value: number) {
  const label = value === 0 ? '看外壳' : value === 30 ? '微透' : value === 65 ? '透视' : '看内部';
  return `${label}<small>${value}%</small>`;
}

// Coordinates refer to the 900 × 430 cutaway illustrations, independent of the GPU.
type Spot<K, V> = [id: K, name: string, x: number, y: number, view: V];
type Part = { title: string; explanation: string } | { name: string; detail: string };

export function setupBench<K extends string, V extends string>(
  host: HTMLElement, poster: HTMLElement, parts: Record<K, Part>, views: Record<V, string>,
  spots: Spot<NoInfer<K>, NoInfer<V>>[],
  change: (id: K | null, level: number, view?: V) => void, render: () => void,
) {
  host.append(poster);
  host.classList.add('model-stage');
  host.setAttribute('aria-label', host.getAttribute('aria-label') + ' 上下键调整俯仰，加减键缩放。');
  const panel = host.parentElement!;
  const header = document.createElement('div');
  header.className = 'bench-head';
  header.innerHTML = '<span role="status"></span><button type="button">看零件图</button>';
  const guide = header.querySelector('span')!;
  const toggle = header.querySelector('button')!;
  const chart = document.createElement('div');
  chart.className = 'cutaway';
  chart.hidden = true;
  chart.setAttribute('role','group');
  chart.setAttribute('aria-label','按图找零件');
  const image = poster.querySelector('img')!.cloneNode() as HTMLImageElement;
  image.alt = '零件位置示意图';
  const rail = (start: number) => spots.slice(start,start+2).map(([,name]) =>
    `<button type="button" aria-pressed="false">${name}</button>`).join('');
  chart.innerHTML = `${rail(0)}<div class="drawing"><svg aria-hidden="true" viewBox="0 0 900 430">
    ${spots.map(([, ,x,y],i) => {
      const from = i % 2 ? 675 : 225, edge = i < 2 ? 0 : 430;
      return `<g><path d="M${from} ${edge} L${from} ${edge ? 400 : 30} L${x} ${y}"/><circle cx="${x}" cy="${y}" r="10"/><circle class="hit" cx="${x}" cy="${y}" r="36"/></g>`;
    }).join('')}
    </svg></div>${rail(2)}<button class="map-return" type="button"></button>`;
  chart.querySelector('.drawing')!.prepend(image);
  panel.prepend(header,chart);
  const back = chart.querySelector<HTMLButtonElement>('.map-return')!;
  const pins = [...chart.querySelectorAll('g')];
  const buttons = [...chart.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
  let flat = false;
  let current: K | null = null, reveal = 65;
  const show = discovery(host, panel.closest('main')!.querySelector<HTMLElement>('#part-title,#w-part-title')!);
  const shell = document.createElement('div');
  shell.className = 'shell-tip';
  shell.hidden = true;
  shell.innerHTML = '<span role="status">外壳盖着呢</span><button type="button">透视看里面</button>';
  host.append(shell);
  shell.querySelector('button')!.onclick = e => {
    e.stopPropagation();
    change(current, 65);
    render();
    host.focus({preventScroll:true});
  };
  benches.set(host, {
    canPick: () => !header.hidden || host.matches('.w-stage,.ev-stage'),
    name(id) {
      const part = parts[id as K];
      return 'name' in part ? part.name : part.title;
    },
    miss() { shell.hidden = reveal >= 25; },
  });
  let opener: HTMLElement | null = null;
  function pick(id: K, source: HTMLElement, focus = false) {
    if (!Object.hasOwn(parts, id)) return;
    opener = source;
    const view = focus ? spots.find(spot => spot[0] === id)?.[4] : undefined;
    change(id, focus || reveal < 30 ? Math.max(65, reveal) : reveal, view);
  }
  let liveDetail: string | undefined;
  function refresh() {
    const open = !chart.hidden;
    panel.classList.toggle('reading-map', open);
    toggle.textContent = open ? (flat ? '看操作按钮' : '回到模型') : '看零件图';
    const index = spots.findIndex(([id]) => id === current);
    const part = current ? parts[current] : null;
    const title = part && ('name' in part ? part.name : part.title);
    shell.hidden = true;
    show(header.hidden ? undefined : title ?? undefined, liveDetail ?? (part ? ('detail' in part ? part.detail : part.explanation) : ''));
    const next = open ? '点名称，沿线找零件' : flat ? '用零件图找部件' : reveal < 25 ? '调高透视，看看里面'
      : current ? `已选 · ${spots[index]?.[1] ?? title}` : '拖动转一转，点选部件';
    if (guide.textContent !== next) guide.textContent = next;
    if (!open) return;
    buttons.forEach((btn,i) => {
      btn.setAttribute('aria-pressed', String(i === index));
      pins[i].classList.toggle('lit', i === index);
    });
    back.hidden = flat || index < 0;
    if (index >= 0) back.textContent = '在模型中看' + spots[index][1] + ' →';
  }
  const root = panel.closest('main')!;
  const resize = new ResizeObserver(() => {
    if (parent !== window) parent.postMessage({type:'exhibit-height', height:Math.ceil(root.getBoundingClientRect().height)}, location.origin);
  });
  resize.observe(root);
  window.addEventListener('pagehide', e => { if (!e.persisted) resize.disconnect(); });
  const angles = [...panel.querySelectorAll<HTMLButtonElement>('[class*="-views"] button')];
  root.addEventListener('keydown', e => {
    if (ignoreGameKey(e, root, true)) return;
    if (e.key === 'Escape' && !chart.hidden) {
      e.preventDefault();
      toggle.click();
      toggle.focus();
      return;
    }
    if (e.key === 'Escape' && current) {
      change(null, reveal);
      opener?.focus({preventScroll:true});
      opener = null;
    }
    else if (e.target === host && e.key === 'End') change(current, 100);
    else if (e.target === host && ['ArrowLeft','ArrowRight','Home'].includes(e.key)) {
      const at = angles.findIndex(button => button.getAttribute('aria-pressed') === 'true');
      const next = e.key === 'Home' ? 0 : (at + (e.key === 'ArrowRight' ? 1 : -1) + angles.length) % angles.length;
      e.preventDefault();
      angles[next].click();
      return;
    } else return;
    e.preventDefault();
    render();
  });
  root.addEventListener('click', e => {
    if (!chart.hidden && e.target instanceof Element && !panel.contains(e.target) && e.target.closest('button')) {
      chart.hidden = true;
      refresh();
    }
  }, true);
  const keys = rovingGroup(chart, { items:'button[aria-pressed]', columns:()=>2 });
  toggle.onclick = e => {
    e.stopPropagation();
    chart.hidden = !chart.hidden;
    refresh();
    keys.refresh();
  };
  pins.forEach((pin,i) => pin.addEventListener('click', () => buttons[i].click()));
  back.onclick = e => {
    e.stopPropagation();
    if (current) pick(current, host, true);
    toggle.click();
    render();
    host.focus({preventScroll:true});
  };
  buttons.forEach((button,i) => button.onclick = e => {
    e.stopPropagation();
    pick(spots[i][0], host, true);
    render();
  });
  function sync(id: K | null, level: number, mode: number, detail?: string) {
    if (detail === liveDetail && id === current && level === reveal && header.hidden === (mode !== 1) && guide.textContent) return;
    liveDetail = detail;
    current = id;
    reveal = level;
    if (header.hidden !== (mode !== 1)) {
      header.hidden = mode !== 1;
      updateGestureGuide(host);
    }
    if (header.hidden) chart.hidden = true;
    refresh();
  }
  function fallback() {
    flat = true;
    const note = panel.querySelector<HTMLElement>('#no-webgl,#w-webgl-note')!;
    note.hidden = false;
    if (!header.hidden) chart.hidden = false;
    refresh();
    keys.refresh();
  }
  return { sync, pick, fallback };
}

export function benchElements(root: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const $$ = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
  function setText(node: HTMLElement, value: string) {
    if (node.textContent !== value) node.textContent = value;
  }
  function pressed(selector: string, active: (node: HTMLElement) => boolean) {
    for (const node of $$(selector)) {
      const value = String(active(node));
      if (node.getAttribute('aria-pressed') !== value) node.setAttribute('aria-pressed', value);
    }
  }
  return { $, $$, setText, text: (selector: string, value: string) => setText($(selector), value), pressed };
}
