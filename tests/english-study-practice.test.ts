import {describe,it,expect} from 'vitest';
import {existsSync} from 'node:fs';
import {bank,sets,lessons} from '../games/english-study/practice-data';
import {createReview} from '../games/english-study/practice-review';
import {WORD_BY_KEY} from '../games/english-study/model';

describe('English practice',()=>{
  it('matches the eight sets and reconstructs every masked word',()=>{
    expect(sets.map(group=>group.map(x=>x.word).join(' '))).toEqual([
      'cat at can man bed red',
      'big in it ten hot dog',
      'up let get yes on and',
      'fish this thin check lunch such',
      'black milk desk test west rest',
      'make lake name bike like kite',
      'home hope note ride time nine',
      'boat road goal play stay train'
    ]);
    expect(bank.size).toBe(48);
    expect(lessons.length).toBe(sets.length);
    for (const {word,parts,tip,missing} of bank.values()) {
      expect(WORD_BY_KEY.has(word)).toBe(true);
      expect(existsSync('public/english-study/practice/'+word+'.mp3')).toBe(true);
      expect(tip).toBeTruthy();
      expect(missing).toMatch(/^[a-z]{1,2}$/);
      expect(parts.filter(x=>x.focus).map(x=>x.text).join('')).toBe(missing);
    }
  });
  it('does not overwrite invalid or concurrent saves',()=>{
    for (const initial of ['bad','{"version":2,"words":[]}', '{"version":1,"words":["unknown"]}',null]) {
      let raw:string|null=initial;
      const store=createReview({getItem:()=>raw,setItem:(_,value)=>{raw=value;}});
      const before=raw=initial??'{"version":1,"words":["cat"]}';
      store.mark('fish',true);
      expect(raw).toBe(before);
      expect(store.warning).toBeTruthy();
    }
  });
  it('keeps the session playable without storage',()=>{
    const store=createReview({getItem:()=>null,setItem:()=>{throw Error('full');}});
    store.mark('fish',true);
    expect(store.warning).toBeTruthy();
    expect(store.words.has('fish')).toBe(true);
    store.mark('fish',false);
    expect(store.words.size).toBe(0);
  });
});
