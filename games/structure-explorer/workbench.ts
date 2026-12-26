import '../../packages/ui/editorial-tokens.css';
import './styles.css';
import './materials.css';
import { exhibits } from './data/exhibits';
import { materialIds, materials } from './data/materials';
import { materialStory, swatch } from './material-story';

const DIRECTORY = '?play=structure-explorer';
const exhibitURL = (id: string) => `${DIRECTORY}&amp;exhibit=${encodeURIComponent(id)}`;

export function mountStructureExplorer(root: HTMLElement): { destroy(): void } {
  const query = new URLSearchParams(window.location.search);
  const requested = query.getAll('exhibit');
  const exhibit = requested.length === 1 ? exhibits.find(item => item.id === requested[0]) : undefined;
  const isPencil = exhibit?.id === 'pencil';
  const requestedMaterial = query.getAll('material');
  const openedMaterial = !exhibit && requestedMaterial.length === 1
    ? materialIds.find(id => id === requestedMaterial[0]) : undefined;
  const unknown = requested.length > 0 && !exhibit;
  root.className = 'structure-explorer-mount';
  root.innerHTML = `<main class="structure-explorer" data-structure-view="${exhibit?.id ?? 'directory'}">
    <header class="structure-header"><div><p class="structure-eyebrow">科学 · 原理与剖面</p><h1>结构探索馆</h1></div>
      <nav aria-label="探索馆导航">${exhibit ? `<a tabindex="0" class="structure-nav-btn" href="${DIRECTORY}" data-structure-directory>← 返回探索馆</a>` : ''}<a tabindex="0" class="structure-nav-btn" href="?world=my-game-world" data-structure-home>← 返回工具箱</a></nav>
    </header>
    ${exhibit ? `<section class="structure-exhibit" aria-label="${isPencil ? '铅笔工作原理演示' : exhibit.title}"><iframe title="${exhibit.title}交互演示" src="${exhibit.entry}" data-exhibit-frame="${exhibit.id}"${isPencil ? ' data-pencil-frame' : ''}></iframe></section><footer class="structure-footer"><a tabindex="0" class="structure-nav-btn" href="${DIRECTORY}">← 返回探索馆</a><a tabindex="0" class="structure-nav-btn" href="?world=my-game-world">← 返回工具箱</a></footer>` : `
    <section class="structure-intro"><h2>小小物件，里面藏着什么？</h2></section>
    ${unknown ? '<p role="status">这个展品还没有开放，先来看看铅笔吧。</p>' : ''}
    <section class="structure-catalog" aria-label="选择一个展品">${exhibits.map(item => `
      <a tabindex="0" class="structure-card" href="${exhibitURL(item.id)}" data-structure-exhibit="${item.id}"${item.id === 'pencil' ? ' data-structure-pencil' : ''}>
        <img src="${item.preview}" width="900" height="430" alt="${item.alt}">
        <div><h2>${item.title}</h2><p>${item.summary}</p><span class="structure-card-action">${item.action} <span aria-hidden="true">→</span></span></div>
      </a>`).join('')}</section>
    <section class="structure-materials" aria-labelledby="directory-material-title">
      <h2 id="directory-material-title">材料图鉴</h2><p>看看这些东西都是什么做的。</p>
      <div class="directory-materials">${materialIds.map(id => {
        const material = materials[id];
        const materialHook = material.usedInExhibits.includes('pencil') ? 'data-directory-material' : 'data-wiring-material';
        return `<details class="directory-material" ${materialHook}="${id}"${id === openedMaterial ? ' open' : ''}>
          <summary>${swatch(material.swatchColor)}<span><strong>${material.name}</strong><small>${material.category}</small></span></summary>
          <div class="directory-material-story">${materialStory(material)}<h3>用到它的展品</h3>
          ${exhibits.filter(item => material.usedInExhibits.includes(item.id)).map(item => `<a tabindex="0" href="${exhibitURL(item.id)}">${item.action} →</a>`).join('')}</div>
        </details>`;
      }).join('')}</div>
    </section>`}
  </main>`;

  const frame = root.querySelector<HTMLIFrameElement>('[data-exhibit-frame]');
  let documentHeight = 1300;
  let inspecting = false;
  const fitInspector = (): void => {
    frame?.contentDocument?.documentElement.style.setProperty('--outer-height', window.innerHeight+'px');
    frame?.contentDocument?.documentElement.toggleAttribute('data-short-view', window.innerHeight <= 500);
    if (frame && inspecting) frame.style.height = `${window.innerHeight}px`;
  };
  frame?.addEventListener('load', fitInspector);
  const resize = (event: MessageEvent): void => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== window.location.origin) return;
    const message = event.data;
    if ((message?.type === 'pencil-inspector' || message?.type === 'exhibit-inspector') && typeof message.open === 'boolean') {
      inspecting = message.open;
      if (inspecting) { fitInspector(); frame.scrollIntoView({ block: 'start' }); }
      else frame.style.height = `${documentHeight}px`;
      return;
    }
    if ((message?.type !== 'pencil-height' && message?.type !== 'exhibit-height') || !Number.isFinite(message.height)) return;
    documentHeight = Math.max(500, Math.min(20000, message.height));
    if (!inspecting) frame.style.height = `${documentHeight}px`;
  };
  window.addEventListener('message', resize);
  window.addEventListener('resize', fitInspector);
  const cancelInput = (): void => {
    frame?.contentWindow?.postMessage({ type: 'pencil-cancel-input' }, window.location.origin);
    frame?.contentWindow?.postMessage({ type: 'exhibit-cancel-input' }, window.location.origin);
  };
  window.addEventListener('scroll', cancelInput, { passive: true });
  if (openedMaterial) {
    root.querySelector<HTMLElement>(`[data-directory-material="${openedMaterial}"] > summary, [data-wiring-material="${openedMaterial}"] > summary`)?.focus();
  } else if (!exhibit && document.referrer) {
    const from = new URL(document.referrer);
    const previous = from.searchParams.getAll('exhibit');
    if (from.origin === location.origin && previous.length === 1) {
      const fromExhibit = exhibits.find(item => item.id === previous[0]);
      if (fromExhibit) root.querySelector<HTMLAnchorElement>(`[data-structure-exhibit="${fromExhibit.id}"]`)?.focus();
    }
  }
  return { destroy() { window.removeEventListener('message', resize); window.removeEventListener('resize', fitInspector); window.removeEventListener('scroll', cancelInput); if (frame) frame.remove(); root.replaceChildren(); } };
}
