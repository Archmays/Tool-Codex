import "./styles.css";
import type { MountedGame } from "../../packages/game-core";
import { ACTIVE_CHILD_PRODUCTS } from "../../packages/data/gamePortfolio";
import { beadPlate, englishPlate, hanziPlate, structurePlate, sudokuPlate } from "./editorial-plates";
import { mountWorldSettings, type WorldSettingsHandle } from "./ui/WorldSettings";
import { WORLD_COPY } from "./world-copy";
import {
  BEAD_GENERATOR_ROUTE,
  CLASSIC_HUB_FROM_WORLD_ROUTE,
  MY_GAME_WORLD_ROUTE,
} from "./world-routes";
import {
  readWorldHomeState,
  updateWorldSettings,
  type WorldHomeStorageLike,
  type WorldHomeState,
} from "./world-state";

export interface MyGameWorldOptions {
  readonly storage?: WorldHomeStorageLike;
}

export interface MyGameWorldHandle extends MountedGame {
  getState(): WorldHomeState;
}

function browserStorage(): WorldHomeStorageLike {
  // Access to localStorage itself can be denied, before getItem is called.
  try { return window.localStorage; }
  catch { return { getItem() { throw new Error("Storage unavailable"); }, setItem() { throw new Error("Storage unavailable"); } }; }
}

function addPageClass(name: string): void {
  document.documentElement.classList.add(name);
  document.body.classList.add(name);
}

function removePageClass(name: string): void {
  document.documentElement.classList.remove(name);
  document.body.classList.remove(name);
}

export function mountMyGameWorld(root: HTMLElement, options: MyGameWorldOptions = {}): MyGameWorldHandle {
  const storage = options.storage ?? browserStorage();
  let state = readWorldHomeState(storage);
  let settings: WorldSettingsHandle | null = null;
  let destroyed = false;

  addPageClass("my-game-world-page");
  document.documentElement.dataset.register = "curated-hub";
  root.className = "my-game-world-mount";
  const activeProductIds = ACTIVE_CHILD_PRODUCTS.map((record) => record.id).join(" ");
  root.innerHTML = `<main class="my-game-world" data-testid="my-game-world" data-recovered="${String(state.recoveredCalmly)}" data-active-child-products="${activeProductIds}">
    ${new URLSearchParams(window.location.search).get("notice")?.startsWith("retired-") ? '<p class="world-retired-notice" role="status">这个旧游戏已移除。原有存档仍保留在本机。</p>' : ""}
    <header class="world-header">
      <div>
        <p class="world-kicker">日常自学 · 动手探索</p>
        <h1>${WORLD_COPY.title}</h1>
      </div>
      <button class="world-icon-button" type="button" data-world-settings-open>${WORLD_COPY.settingsAction}</button>
    </header>
    <div class="world-grid">
      <section class="world-hanzi-tool" aria-label="中文工具">
        <a tabindex="0" href="?play=hanzi-stroke-lab" data-world-stroke-link>
          ${hanziPlate}
          <div class="world-card-copy">
            <h2>汉字书房</h2><p>查字与笔顺，也能手写找字</p>
            <span class="world-card-action" aria-hidden="true">进入 <span>→</span></span>
          </div>
        </a>
      </section>
      <section class="world-hanzi-tool world-english-tool" aria-label="英语工具">
        <a tabindex="0" href="?play=english-study" data-world-english-link>
          ${englishPlate}
          <div class="world-card-copy">
            <h2>英语书房</h2><p>查词，逐笔看大写和小写字母</p>
            <span class="world-card-action" aria-hidden="true">进入 <span>→</span></span>
          </div>
        </a>
      </section>
      <section class="world-hanzi-tool" aria-label="结构与工作原理">
        <a tabindex="0" href="?play=structure-explorer" data-world-structure-link>
          ${structurePlate}
          <div class="world-card-copy">
            <h2>结构探索馆</h2><p>拆开看看，试试怎样工作</p>
            <span class="world-card-action" aria-hidden="true">进入 <span>→</span></span>
          </div>
        </a>
      </section>
      <section class="world-hanzi-tool" aria-label="拼豆工具">
        <a tabindex="0" href="${BEAD_GENERATOR_ROUTE}" data-world-bead-link>
          ${beadPlate}
          <div class="world-card-copy">
            <h2>MARD 拼豆图纸生成器</h2><p>用图片生成带色号的拼豆图纸</p>
            <span class="world-card-action" aria-hidden="true">进入 <span>→</span></span>
          </div>
        </a>
      </section>
      <section class="world-hanzi-tool" aria-label="数独游戏">
        <a tabindex="0" href="?play=sudoku" data-world-sudoku-link>
          ${sudokuPlate}
          <div class="world-card-copy">
            <h2>数独</h2><p>用数字或角色填满棋盘</p>
            <span class="world-card-action" aria-hidden="true">进入 <span>→</span></span>
          </div>
        </a>
      </section>
    </div>
    <nav class="world-more" aria-label="游戏列表" data-testid="world-treasure-box"><a tabindex="0" href="${CLASSIC_HUB_FROM_WORLD_ROUTE}" data-world-treasure-link>${WORLD_COPY.treasureTitle}<span aria-hidden="true">→</span></a></nav>
    <div class="world-modal-layer" data-world-modal-layer></div>
  </main>`;

  const modalHost = root.querySelector<HTMLElement>("[data-world-modal-layer]");
  if (!modalHost) throw new Error("My Game World mount surface is incomplete");
  const applySettings = (): void => {
    root.dataset.reducedMotion = String(state.settings.reducedMotion);
  };
  applySettings();

  // Navigation-only state belongs to this history entry, never to a save key.
  const entries = ["stroke", "english", "structure", "bead", "sudoku", "treasure"] as const;
  for (const entry of entries) {
    root.querySelector(`[data-world-${entry}-link]`)?.addEventListener("click", () => {
      window.history.replaceState({ ...window.history.state, worldHomeReturn: { entry, scrollY: window.scrollY } }, "");
    });
  }
  const restoreEntry = (): void => {
    if (destroyed || settings) return;
    const saved = window.history.state?.worldHomeReturn;
    let entry = entries.includes(saved?.entry) ? saved.entry as typeof entries[number] : null;
    if (!entry && document.referrer) {
      const referrer = new URL(document.referrer);
      if (referrer.origin === window.location.origin && referrer.pathname === new URL(BEAD_GENERATOR_ROUTE, window.location.href).pathname) entry = "bead";
      else if (referrer.origin === window.location.origin && referrer.pathname === window.location.pathname) {
        const query = referrer.searchParams;
        if (query.get("hub") === "classic") entry = "treasure";
        else if (query.get("play") === "hanzi-stroke-lab") entry = "stroke";
        else if (query.get("play") === "english-study") entry = "english";
        else if (query.get("play") === "structure-explorer") entry = "structure";
        else if (query.get("play") === "sudoku") entry = "sudoku";
      }
    }
    if (!entry) return;
    const link = root.querySelector<HTMLElement>(`[data-world-${entry}-link]`);
    link?.focus({ preventScroll: true });
    if (Number.isFinite(saved?.scrollY) && saved.scrollY >= 0) window.scrollTo(0, saved.scrollY);
    else link?.scrollIntoView({ block: "nearest" });
  };
  const restoreAfterLayout = (): void => { requestAnimationFrame(restoreEntry); };
  window.addEventListener("pageshow", restoreAfterLayout);
  restoreAfterLayout();

  const closeModal = (): void => {
    settings?.destroy();
    settings = null;
    modalHost.replaceChildren();
    root.querySelector<HTMLElement>("[data-world-settings-open]")?.focus();
  };

  root.querySelector<HTMLElement>("[data-world-settings-open]")?.addEventListener("click", () => {
    closeModal();
    settings = mountWorldSettings(modalHost, state.settings, (patch) => {
      const update = updateWorldSettings(storage, state, patch);
      state = update.state;
      applySettings();
      return update.ok;
    }, closeModal);
  });

  if (new URLSearchParams(window.location.search).get("parent") === "observation") {
    closeModal();
    settings = mountWorldSettings(modalHost, state.settings, (patch) => {
      const update = updateWorldSettings(storage, state, patch);
      state = update.state;
      applySettings();
      return update.ok;
    }, closeModal, { openObservation: true });
  }

  return {
    getState: () => state,
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      settings?.destroy();
      window.removeEventListener("pageshow", restoreAfterLayout);
      removePageClass("my-game-world-page");
      delete document.documentElement.dataset.register;
      root.replaceChildren();
    },
  };
}

export { CLASSIC_HUB_FROM_WORLD_ROUTE, MY_GAME_WORLD_ROUTE } from "./world-routes";
export { MY_GAME_WORLD_SETTINGS_KEY, readWorldHomeState, updateWorldSettings } from "./world-state";
