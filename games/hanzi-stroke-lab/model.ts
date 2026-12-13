import { StudyShelf, type StoragePort, type ShelfData } from '../../packages/ui/study-shelf';
export type { StoragePort } from '../../packages/ui/study-shelf';
export type Point = [number, number];
export type Strokes = Point[][];
export type IndexRow = [string, number, string, string, string];
export type CharacterIndex = Record<string, IndexRow>;
export interface StrokeData { strokes: string[]; medians: Point[][]; }
export const INPUT_LIMIT = 48;
export const STORAGE_KEY = 'family-games/hanzi-stroke-lab/v1';
export const isHan = (char: string): boolean => /^\p{Script=Han}$/u.test(char) || char === '〇';
export function parseQuery(text: string): {chars: string[]; message: string; valid: boolean} {
  const points = [...text];
  if (points.length > INPUT_LIMIT) return {chars:[], message:`一次最多输入 ${INPUT_LIMIT} 个字符；当前有 ${points.length} 个，请分次查询。`, valid:false};
  const chars = points.filter(isHan);
  const ignored = points.filter(c => !isHan(c));
  return {chars, valid:chars.length > 0, message:!chars.length ? '请输入汉字，或在手写区写一个字。' : ignored.length ? `已忽略 ${ignored.length} 个空格、标点或非汉字；汉字仍按原顺序排列。` : `${chars.length} 个字，按输入顺序排列；重复字保留各自位置。`};
}
export interface ShelfState extends ShelfData { grid: boolean }
export const emptyShelf = (): ShelfState => ({version:1, recent:[], favorites:[], grid:true});
export class Shelf extends StudyShelf<ShelfState> {
  constructor(storage: StoragePort) {
    super(storage, STORAGE_KEY, emptyShelf(), c => [...c].length === 1 && isHan(c));
  }
}
export function normalizeStrokes(strokes:Strokes):Strokes {
  // Keep positions in the square; the upstream recognizer performs its own normalization.
  return strokes.map(s=>s.map(([x,y])=>[Math.round(Math.max(0,Math.min(255,x))),Math.round(Math.max(0,Math.min(255,y)))]));
}
