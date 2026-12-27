export const sizes = [4, 6, 9] as const;
export type Size = typeof sizes[number];
export const levels = 24;
export const boxWidth = (n: Size) => n === 4 ? 2 : 3;

export function relation(n: Size, a: number, b: number) {
  const width = boxWidth(n), height = n / width;
  if (Math.floor(a / n) === Math.floor(b / n)) return "行";
  if (a % n === b % n) return "列";
  if (Math.floor(a / n / height) === Math.floor(b / n / height)
    && Math.floor(a % n / width) === Math.floor(b % n / width)) return "宫";
  return "";
}

function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function shuffled(items: number[], random: () => number) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function candidates(n: Size, board: number[], index: number) {
  const options = new Set(Array.from({ length: n }, (_, i) => i + 1));
  board.forEach((value, i) => {
    if (index !== i && value && relation(n, index, i)) options.delete(value);
  });
  return [...options];
}

// Every removal must leave a path of forced moves. That path also proves uniqueness.
function forcedPath(n: Size, clues: number[], peers: number[][]) {
  const board = clues.slice();
  let changed;
  do {
    changed = false;
    for (let i = 0; i < board.length; i++) {
      if (board[i]) continue;
      let mask = (1 << n) - 1;
      for (const j of peers[i]) if (board[j]) mask &= ~(1 << (board[j] - 1));
      if (!mask) return false;
      if ((mask & (mask - 1)) === 0) {
        board[i] = 32 - Math.clz32(mask);
        changed = true;
      }
    }
  } while (changed);
  return !board.includes(0);
}

export function puzzle(n: Size, seed: number, level: number) {
  const random = randomSource(seed);
  const indices = Array.from({ length: n * n }, (_, i) => i);
  const peers = indices.map(i => indices.filter(j => j !== i && relation(n, i, j)));
  const solution = indices.map(() => 0);
  function fill(remaining: number): boolean {
    if (!remaining) return true;
    let target = -1, choices: number[] = [];
    for (const i of indices) {
      if (solution[i]) continue;
      const options = candidates(n, solution, i);
      if (!options.length) return false;
      if (target < 0 || options.length < choices.length) {
        target = i;
        choices = options;
        if (choices.length === 1) break;
      }
    }
    for (const value of shuffled(choices, random)) {
      solution[target] = value;
      if (fill(remaining - 1)) return true;
    }
    solution[target] = 0;
    return false;
  }
  if (!fill(n * n)) throw new Error("无法生成数独");
  const clues = solution.slice();
  const [start, end] = { 4: [4, 11], 6: [9, 24], 9: [20, 51] }[n];
  const blanks = Math.round(start + (end - start) * (level - 1) / (levels - 1));
  let removed = 0;
  for (const i of shuffled(indices, random)) {
    clues[i] = 0;
    if (!forcedPath(n, clues, peers)) clues[i] = solution[i];
    else if (++removed === blanks) break;
  }
  return { clues, solution };
}

export function levelPuzzle(n: Size, level: number) {
  return puzzle(n, (n * 100 + level) * 7919, level);
}

export function nextMove(n: Size, board: number[], preferred = -1) {
  const forced = (i: number) => board[i] === 0 && candidates(n, board, i).length === 1;
  return forced(preferred) ? preferred : board.findIndex((_, i) => forced(i));
}
