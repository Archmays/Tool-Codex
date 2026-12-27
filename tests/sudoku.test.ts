import { candidates, levelPuzzle, levels, nextMove, puzzle, sizes } from "../games/sudoku/puzzle";
import { initial, parseSave } from "../games/sudoku/progress";
import { existsSync } from "node:fs";
import { symbol, themes } from "../games/sudoku/themes";

describe("Sudoku", () => {
  for (const n of sizes) {
    it(`${n}×${n} has distinct, forced solutions for every level and sampled endless games`, () => {
      const seen = new Set<string>();
      const width = n === 4 ? 2 : 3, height = n / width;
      for (let i = 1; i <= levels + 12; i++) {
        const { clues, solution } = i <= levels ? levelPuzzle(n, i) : puzzle(n, i * 123456, 16);
        expect(seen.has(clues.join(""))).toBe(false);
        seen.add(clues.join(""));
        const board = clues.slice();
        expect(board).toContain(0);
        while (board.includes(0)) {
          const move = nextMove(n, board);
          expect(move).toBeGreaterThanOrEqual(0);
          const row = Math.floor(move / n), col = move % n;
          const forbidden = board.filter((_, j) => Math.floor(j / n) === row || j % n === col ||
            (Math.floor(j / (height * n)) === Math.floor(row / height) &&
             Math.floor(j % n / width) === Math.floor(col / width)));
          const allowed = Array.from({ length: n }, (_, k) => k + 1).filter(v => !forbidden.includes(v));
          expect(allowed).toEqual([solution[move]]);
          expect(candidates(n, board, move)).toEqual(allowed);
          board[move] = allowed[0];
        }
        expect(board).toEqual(solution);
        for (let j = 0; j < board.length; j++) expect(candidates(n, board, j)).toEqual([board[j]]);
      }
    });
  }

  it("round-trips independent slots and refuses invalid or future records", () => {
    const data = initial();
    data.seeds[6] = 27;
    data.entries["6-endless"] = puzzle(6, 27, 16).clues;
    data.entries["9-2"] = levelPuzzle(9, 2).clues;
    expect(parseSave(JSON.stringify(data))).toEqual(data);
    expect(() => parseSave(JSON.stringify({ ...data, version: 2 }))).toThrow();
    expect(() => parseSave(JSON.stringify({ ...data, entries: { "4-1": [7] } }))).toThrow();
    expect(() => parseSave(JSON.stringify({ ...data, seeds: {} }))).toThrow();
  });

  it("ships distinct local characters for all boards, including the mixed set", () => {
    expect(themes.size).toBe(19);
    for (const [title, items] of themes) {
      expect(items).toHaveLength(9);
      expect(new Set(items.map(item => item.src)).size).toBe(9);
      items.forEach(({ name, src }, index) => {
        expect(symbol(title, index + 1).name).toBe(name);
        expect(existsSync("public/" + src.slice(import.meta.env.BASE_URL.length))).toBe(true);
      });
    }
  });
});
