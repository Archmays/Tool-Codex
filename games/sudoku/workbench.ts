import { MY_GAME_WORLD_ROUTE } from "../../apps/my-game-world/world-routes";
import { ignoreGameKey, rovingGroup } from "../../packages/ui/input";
import { sizes, boxWidth, levelPuzzle, levels, nextMove, puzzle, relation, type Size } from "./puzzle";
import { initial, parseSave, saveKey } from "./progress";
import { packKey, parsePack, symbol, type Theme } from "./themes";
import "./styles.css";

const icon = (path: string) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const logo = `<svg width="42" height="42" viewBox="0 0 44 44" aria-hidden="true">
  <rect x="1" y="1" width="19" height="19" rx="5" fill="#177e75"/>
  <rect x="24" y="24" width="19" height="19" rx="5" fill="#244760"/>
  <rect x="1" y="24" width="19" height="19" rx="5" fill="#ee7957"/>
  <path fill="#f5b637" d="M33 0Q35 9 44 11Q35 13 33 22Q31 13 22 11Q31 9 33 0"/>
  <path fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" d="M8 8l3-2v9M30 31c1-5 9-3 6 1l-6 6h7"/>
</svg>`;

export function mountSudoku(root: HTMLElement) {
  root.innerHTML = `<main class="sdk" data-register="play-table">
    <div class="sdk-wrap">
      <header>
        <a tabindex="0" href="${MY_GAME_WORLD_ROUTE}">${icon("M20 12H4m7-7-7 7 7 7")}工具箱</a>
        <h1>${logo}数独</h1>
        <label class="sdk-theme">${icon("M12 3a9 9 0 1 0 0 18c4 0-1-6 4-6h2c5 0 3-12-6-12M7 12h.1M10 8h.1M15 8h.1M17 11h.1")}<select aria-label="切换数字或角色"></select></label>
        <input type="file" hidden accept=".json,application/json">
      </header>
      <div class="sdk-options">
        <div class="sdk-segment" aria-label="棋盘大小" role="group">
          ${sizes.map(n => `<button data-size="${n}">${n}×${n}</button>`).join("")}
        </div>
        <div class="sdk-segment" aria-label="游戏模式" role="group">
          <button data-mode="levels">关卡</button><button data-mode="endless">无尽</button>
        </div>
      </div>
      <div class="sdk-game">
        <section class="sdk-left">
          <div class="sdk-round">
            <select aria-label="选择关卡"></select>
            <button data-fresh hidden>${icon("M3 11a9 9 0 1 1 2 7M3 4v7h7")}换一题</button>
            <div class="sdk-progress"><progress aria-label="已填空格"></progress><span></span></div>
          </div>
          <div class="sdk-frame"><div class="sdk-board" role="group" aria-label="数独棋盘"></div></div>
        </section>
        <section class="sdk-tray">
          <h2>每行、每列、每宫都不能重复</h2>
          <div class="sdk-message" role="status"></div>
          <div class="sdk-pad" role="group" aria-label="填入"></div>
          <div class="sdk-actions">
            <button data-undo>${icon("M9 4 3 10l6 6M4 10h10a7 7 0 0 1 7 7v2")}撤销</button>
            <button data-erase>${icon("m3 14 10-11 8 8-9 10H9zM7 10l8 8m-4 3h10")}擦除</button>
            <button data-hint>${icon("M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4")}提示</button>
          </div>
          <div class="sdk-win" hidden>
            <div aria-hidden="true">✦ ★ ✦</div>
            <button data-next></button><button data-again>再玩这题</button>
          </div>
        </section>
      </div>
      <p class="sdk-note" role="status"></p>
      <p class="sdk-warning" role="status"></p>
    </div>
  </main>`;
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const app = get(".sdk"), grid = get(".sdk-board"), pad = get(".sdk-pad");
  const theme = get<HTMLSelectElement>("header select"), file = get<HTMLInputElement>("input");
  const level = get<HTMLSelectElement>(".sdk-round select"), fresh = get("[data-fresh]");
  const progress = get<HTMLProgressElement>("progress"), status = get(".sdk-message");
  const warning = get(".sdk-warning"), note = get(".sdk-note"), next = get("[data-next]");
  const undo = get<HTMLButtonElement>("[data-undo]"), erase = get<HTMLButtonElement>("[data-erase]");
  let state = initial(), themes: Theme[] = [];
  try {
    const raw = localStorage.getItem(saveKey);
    if (raw !== null) state = parseSave(raw);
  } catch { warning.textContent = "原进度暂时读不到，这次可以玩，但不会覆盖原进度。"; }
  try {
    const raw = localStorage.getItem(packKey) ?? root.dataset.characters;
    if (raw) themes = parsePack(raw);
  } catch { note.textContent = "角色包暂时读不到，可以重新导入。"; }

  function save() {
    if (warning.textContent) return;
    try { localStorage.setItem(saveKey, JSON.stringify(state)); }
    catch { warning.textContent = "本次进度无法保存，仍可继续玩。"; }
  }

  let n: Size = state.size, key = "", selected = 0;
  let board: number[], clues: number[], solution: number[];
  let cells: HTMLButtonElement[], keys: HTMLButtonElement[];
  const history: { index: number; value: number }[] = [];
  const trayColumns = () => getComputedStyle(pad).gridTemplateColumns.split(" ").length;
  const navigation = rovingGroup(pad, { items: "button", columns: trayColumns });
  const isEndless = () => state.mode === "endless";
  const display = (value: number) => symbol(state.theme, themes, value);

  function draw(button: HTMLElement, value: number) {
    const token = state.theme + "/" + value;
    if (button.dataset.token === token) return;
    button.dataset.token = token;
    button.replaceChildren();
    if (!value) return;
    const { src, text } = display(value);
    if (src) {
      const img = new Image();
      img.alt = "";
      img.draggable = false;
      img.src = src;
      button.append(img);
    } else button.textContent = text;
  }

  function render(message = "", conflicts: number[] = [], hint = 0) {
    const left = board.filter(v => !v).length;
    const won = left === 0 && board.every((v, i) => v === solution[i]);
    const total = clues.filter(v => !v).length;
    progress.max = total;
    progress.value = total - left;
    get(".sdk-progress span").textContent = left ? `还剩 ${left} 格` : won ? "完成" : "检查棋盘";
    app.classList.toggle("sdk-pictures", state.theme !== "数字");
    cells.forEach((cell, i) => {
      const value = board[i], fixed = !!clues[i];
      cell.tabIndex = selected === i ? 0 : -1;
      cell.classList.toggle("given", fixed);
      cell.classList.toggle("peer", !!relation(n, selected, i));
      cell.classList.toggle("same", !!value && value === board[selected]);
      cell.classList.toggle("conflict", conflicts.includes(i));
      cell.setAttribute("aria-pressed", String(i === selected));
      const label = value ? display(value).name + (fixed ? "，题目" : "，已填") : "空格";
      cell.setAttribute("aria-label", `第${Math.floor(i / n) + 1}行第${i % n + 1}列，${label}`);
      draw(cell, value);
    });
    keys.forEach((button, i) => {
      const value = i + 1;
      draw(button, value);
      const name = display(value).name;
      button.title = name;
      button.setAttribute("aria-label", `填入${name}`);
      button.classList.toggle("suggest", hint === value);
    });
    undo.setAttribute("aria-disabled", String(!history.length));
    erase.setAttribute("aria-disabled", String(!!clues[selected] || !board[selected]));
    pad.hidden = get(".sdk-actions").hidden = won;
    get(".sdk-win").hidden = !won;
    const allDone = state.done[n].length === levels;
    if (won) {
      message = isEndless() ? "填满啦，每一组都齐了！" : allDone ? `${n}×${n} 的 ${levels} 关都完成啦！` : `第 ${state.level[n]} 关完成啦！`;
      next.textContent = isEndless() ? "再来一题 →" : allDone ? "玩无尽模式 →" : "下一关 →";
    }
    status.classList.toggle("attention", !!conflicts.length);
    status.textContent = message || (clues[selected] ? "这是题目给的，选一个空格吧。" :
      board[selected] ? "可以换一个，也可以擦掉。" :
      `选好格子，点${state.theme === "数字" ? "数字" : "图案"}填进去。`);
  }

  function showLevels() {
    level.replaceChildren(...Array.from({ length: levels }, (_, i) =>
      new Option(`第 ${i + 1} 关${state.done[n].includes(i + 1) ? " ✓" : ""}`, String(i + 1))));
    level.value = String(state.level[n]);
  }

  function openRound(focus = false) {
    n = state.size;
    key = n + "-" + (isEndless() ? "endless" : state.level[n]);
    if (isEndless()) state.seeds[n] ??= Math.floor(Math.random() * 2 ** 32);
    ({ clues, solution } = isEndless() ? puzzle(n, state.seeds[n]!, 16) : levelPuzzle(n, state.level[n]));
    board = clues.map((v, i) => v || state.entries[key]?.[i] || 0);
    history.length = 0;
    selected = nextMove(n, board);
    if (selected < 0) selected = Math.max(0, board.findIndex((v, i) => v !== solution[i]));
    for (const b of app.querySelectorAll<HTMLElement>("[data-size]")) b.setAttribute("aria-pressed", String(Number(b.dataset.size) === n));
    for (const b of app.querySelectorAll<HTMLElement>("[data-mode]")) b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode));
    level.hidden = isEndless();
    fresh.hidden = !isEndless();
    showLevels();
    app.style.setProperty("--n", String(n));
    app.dataset.n = String(n);
    cells = clues.map((_, i) => {
      const button = document.createElement("button");
      button.dataset.cell = String(i);
      const width = boxWidth(n);
      if (i % n && i % width === 0) button.classList.add("box-left");
      if (i >= n && Math.floor(i / n) % (n / width) === 0) button.classList.add("box-top");
      return button;
    });
    grid.replaceChildren(...cells);
    keys = Array.from({ length: n }, (_, i) => {
      const button = document.createElement("button");
      button.onclick = () => enter(i + 1);
      return button;
    });
    pad.replaceChildren(...keys);
    render();
    navigation.refresh();
    if (focus) (pad.hidden ? next : cells[selected]).focus();
    save();
  }

  function select(i: number, focus = false) {
    selected = i;
    render();
    if (focus) cells[i].focus();
  }

  function record(message = "") {
    state.entries[key] = board.slice();
    if (board.every((v, i) => v === solution[i])) {
      if (!isEndless() && !state.done[n].includes(state.level[n])) {
        state.done[n].push(state.level[n]);
        showLevels();
      }
      render();
      next.focus();
    } else render(message);
    save();
  }

  function enter(value: number) {
    if (pad.hidden) return;
    if (clues[selected]) return render("这是题目给的，换个空格吧。");
    if (board[selected] === value) return render();
    if (value) {
      const duplicates = board.flatMap((v, i) => v === value && relation(n, selected, i) ? [i] : []);
      if (duplicates.length) {
        const unit = relation(n, selected, duplicates[0]);
        return render(`这一${unit}已有${display(value).name}，换一个试试。`, duplicates);
      }
    }
    history.push({ index: selected, value: board[selected] });
    board[selected] = value;
    if (value && board.every(Boolean) && board.some((v, i) => v !== solution[i])) return record("再看一看，点提示检查。");
    record(value ? "再选一个空格吧。" : "这里可以重新填。");
  }

  undo.onclick = () => {
    const last = history.pop();
    if (!last) return;
    selected = last.index;
    board[selected] = last.value;
    record("已撤销上一步。");
  };
  erase.onclick = () => enter(0);
  get("[data-hint]").onclick = () => {
    const wrong = board.findIndex((v, i) => v && v !== solution[i]);
    if (wrong >= 0) {
      selected = wrong;
      return render("这一格会让后面无解，擦掉再试试。", [wrong]);
    }
    selected = nextMove(n, board, selected);
    const value = solution[selected];
    render(`排除同行、同列、同宫已有的，只剩${display(value).name}。`, [], value);
  };
  grid.onclick = event => {
    const cell = (event.target as Element).closest<HTMLElement>("[data-cell]");
    if (cell) select(Number(cell.dataset.cell));
  };
  grid.onkeydown = event => {
    if (ignoreGameKey(event, grid, true)) return;
    const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n };
    if (Object.hasOwn(delta, event.key) || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const count = board.length;
      select(event.key === "Home" ? 0 : event.key === "End" ? count - 1 : (selected + delta[event.key] + count) % count, true);
    } else if (!event.repeat && (/^[1-9]$/.test(event.key) && Number(event.key) <= n || ["Backspace", "Delete"].includes(event.key))) {
      event.preventDefault();
      enter(Number(event.key) || 0);
    }
  };
  for (const size of sizes) get(`[data-size="${size}"]`).onclick = () => {
    if (n !== size) { state.size = size; openRound(); }
  };
  for (const mode of ["levels", "endless"] as const) get(`[data-mode="${mode}"]`).onclick = () => {
    if (state.mode !== mode) { state.mode = mode; openRound(); }
  };
  level.onchange = () => { state.level[n] = Number(level.value); openRound(); };
  function newEndless() {
    const old = state.seeds[n];
    state.mode = "endless";
    state.seeds[n] = ((old ?? 0) + 1 + Math.floor(Math.random() * 0xffffffff)) >>> 0;
    delete state.entries[n + "-endless"];
    openRound(true);
  }
  fresh.onclick = () => {
    if (pad.hidden || !board.some((v, i) => v && !clues[i]) || confirm("换一题会替换这盘无尽数独，继续吗？")) newEndless();
  };
  next.onclick = () => {
    if (isEndless()) return newEndless();
    if (state.done[n].length === levels) { state.mode = "endless"; return openRound(true); }
    do { state.level[n] = state.level[n] % levels + 1; } while (state.done[n].includes(state.level[n]));
    openRound(true);
  };
  get("[data-again]").onclick = () => { delete state.entries[key]; openRound(true); };

  function listThemes() {
    theme.replaceChildren(...["数字", "小动物", ...themes.map(t => t.name)].map(name => new Option(name, name)),
      new Option("导入角色包…", ""));
    theme.value = state.theme;
    if (!theme.value) theme.value = state.theme = "数字";
  }
  theme.onchange = () => {
    if (!theme.value) {
      theme.value = state.theme;
      file.click();
      return;
    }
    state.theme = theme.value;
    render();
    save();
  };
  file.onchange = async () => {
    const pack = file.files?.[0];
    if (!pack) return;
    file.value = "";
    try {
      if (pack.size > 4_000_000) throw new Error("文件过大");
      const raw = await pack.text();
      const sets = parsePack(raw);
      await Promise.all(sets.flatMap(s => s.items.map(item => {
        const image = new Image();
        image.src = item.src;
        return image.decode();
      })));
      if (!app.isConnected) return;
      themes = sets;
      state.theme = themes[0].name;
      listThemes();
      for (const b of [...cells, ...keys]) delete b.dataset.token;
      render();
      try {
        localStorage.setItem(packKey, raw);
        note.textContent = "已导入 " + sets.length + " 组角色，只保存在这个浏览器里。";
      } catch { note.textContent = "角色包仅本次可用，浏览器空间不足或禁止保存。"; }
      save();
    } catch { note.textContent = "角色包没有读成功，请选择数独角色包 JSON 文件。"; }
  };
  listThemes();
  openRound();
  return { destroy() { navigation.destroy(); app.remove(); } };
}
