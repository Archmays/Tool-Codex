import { levels, sizes, type Size } from "./puzzle";

export const saveKey = "family-games/sudoku/v1";
export type Mode = "levels" | "endless";
export interface Progress {
  version: 1;
  size: Size;
  mode: Mode;
  theme: string;
  level: Record<Size, number>;
  done: Record<Size, number[]>;
  entries: Record<string, number[]>;
  seeds: Partial<Record<Size, number>>;
}

export function initial(): Progress {
  return {
    version: 1, size: 4, mode: "levels", theme: "数字",
    level: { 4: 1, 6: 1, 9: 1 }, done: { 4: [], 6: [], 9: [] },
    entries: {}, seeds: {},
  };
}

const validLevel = (v: number) => Number.isInteger(v) && v > 0 && v <= levels;

export function parseSave(raw: string): Progress {
  const data: Progress = JSON.parse(raw);
  if (data.version !== 1 || !sizes.includes(data.size) || !["levels", "endless"].includes(data.mode)
    || typeof data.theme !== "string" || !data.entries || Array.isArray(data.entries)
    || typeof data.entries !== "object" || !data.seeds || typeof data.seeds !== "object" || Array.isArray(data.seeds))
    throw new Error("无法读取进度");
  for (const n of sizes) {
    if (!validLevel(data.level[n]) || !Array.isArray(data.done[n]) || !data.done[n].every(validLevel)
      || new Set(data.done[n]).size !== data.done[n].length
      || (data.seeds[n] !== undefined && (!Number.isInteger(data.seeds[n]) || data.seeds[n]! < 0 || data.seeds[n]! >= 2 ** 32)))
      throw new Error("无法读取关卡");
  }
  for (const [key, values] of Object.entries(data.entries)) {
    const match = /^([469])-(\d+|endless)$/.exec(key);
    const n = Number(match?.[1]) as Size;
    if (!match || (match[2] === "endless" ? data.seeds[n] === undefined : !validLevel(Number(match[2])))
      || !Array.isArray(values) || values.length !== n * n || values.some(v => !Number.isInteger(v) || v < 0 || v > n))
      throw new Error("无法读取棋盘");
  }
  return data;
}
