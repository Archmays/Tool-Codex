import {bank} from './practice-data';
import type {StoragePort} from './model';

export const reviewKey = 'family-games/english-study/spelling/v1';

export function createReview(port: StoragePort) {
  const words = new Set<string>();
  let snapshot: string | null = null;
  let warning = '';
  try {
    snapshot = port.getItem(reviewKey);
    if (snapshot !== null) {
      const value = JSON.parse(snapshot);
      if (value?.version !== 1 || !Array.isArray(value.words) ||
          !value.words.every((word: unknown) => typeof word === 'string' && bank.has(word))) {
        throw new Error('Invalid practice list');
      }
      for (const word of value.words) words.add(word);
    }
  } catch {
    warning = '本机记录无法读取，已保留原记录。本次只在这里练习。';
  }
  function mark(word: string, pending: boolean) {
    if (!bank.has(word) || pending === words.has(word)) return;
    if (pending) words.add(word);
    else words.delete(word);
    if (warning) return;
    try {
      if (port.getItem(reviewKey) !== snapshot) {
        warning = '另一个页面更新了错词。请刷新后再练，当前改动未保存。';
        return;
      }
      const next = JSON.stringify({version: 1, words: [...words]});
      port.setItem(reviewKey, next);
      snapshot = next;
    } catch {
      warning = '错词暂时只保留在本页，关闭后无法保存这次改动。';
    }
  }
  return {words, mark, get warning() {return warning;}};
}
