import { StudyShelf, type StoragePort, type ShelfData } from '../../packages/ui/study-shelf';
export type { StoragePort } from '../../packages/ui/study-shelf';
import type { Unit } from '../../packages/air-writing';
import words from './words.json';

export interface WordEntry {
  word: string;
  zh: string;
  definition: string;
  partOfSpeech: string;
  example: string;
  exampleZh: string;
  phonetic: string;
  rank: number;
  source: 'curated' | 'ecdict';
}

export const WORDS = words as WordEntry[];
export const WORD_BY_KEY = new Map(WORDS.map(row => [row.word, row]));
export const STORAGE_KEY = 'family-games/english-study/v1';
export const STARTER_WORDS = ['cat', 'dog', 'book', 'apple', 'run', 'red', 'one', 'water'];
export const displayWord = (word: string): string => word === 'i' ? 'I' : word;
export const lookupKey = (word: string): string => word.replace(/\u2019/g, "'").toLowerCase();
export const spellingLetters = (word: string): string[] => [...displayWord(word)];

export interface LookupResult { units?: Unit[]; words: string[]; message: string; valid: boolean; }

export function parseLookup(raw: string): LookupResult {
  const input = raw.trim();
  if (!input) return { words: [], message: '输入英语单词，或输入中文意思查找已收录的词。', valid: false };
  if ([...input].length > 120) return { words: [], message: '一次最多输入 120 个字符，请分次查找。', valid: false };
  if (/\p{Script=Han}/u.test(input)) {
    const matches: string[] = [];
    for (const row of WORDS) {
      if (row.zh.includes(input) || row.exampleZh.includes(input)) matches.push(row.word);
      if (matches.length === 24) break;
    }
    return { words: matches, message: matches.length ? `找到 ${matches.length} 个相关词；中文查找只覆盖本地词库。` : '本地词库里暂时没有这个中文意思。', valid: matches.length > 0 };
  }
  if (/[^A-Za-z'\u2019\-\s,.!?;:“”"()，。！？；：]/u.test(input))
    return { words: [], message: '请使用英文字母和常用句子标点。', valid: false };
  const units: Unit[] = [];
  let prefix = '';
  for (const part of input.match(/[A-Za-z'\u2019-]+|[^\s]/gu) ?? []) {
    if (/^[A-Za-z]+(?:['\u2019-][A-Za-z]+)*$/.test(part)) {
      units.push({ text: displayWord(part), before: prefix }); prefix = '';
    } else if (/[A-Za-z'\u2019-]/u.test(part)) {
      return { words: [], message: '撇号或连字符需放在字母之间，请检查拼写。', valid: false };
    } else if (!units.length || /[“(]/u.test(part)) prefix += part;
    else {
      const last = units[units.length-1];
      last.after = (last.after ?? '') + part;
    }
  }
  if (!units.length || prefix) return {words:[],message:'请输入英语单词或句子，检查标点位置。',valid:false};
  const tokens = units.map(u => u.text);
  if (tokens.length > 12) return { words: [], message: '一次最多查 12 个英语词，请分次查找。', valid: false };
  if (tokens.some(word => word.length > 32)) return { words: [], message: '一个词最多输入 32 个字符，请检查拼写。', valid: false };
  return { units, words: tokens, message: `${tokens.length} 个词，按输入顺序排列；重复词保留。未收录的词仍可看字母写法。`, valid: true };
}

export type ShelfState = ShelfData;
export class Shelf extends StudyShelf<ShelfData> {
  constructor(storage: StoragePort) {
    super(storage, STORAGE_KEY, {version:1, recent:[], favorites:[]}, word => WORD_BY_KEY.has(word));
  }
}
