import { expect, it } from 'vitest';
import { AirPen, type Gesture, type Point } from '../packages/air-writing/pen';

it('separates the two strokes of 十 and requires positioning after tracking loss', () => {
  const pen = new AirPen(), strokes: Point[][] = [];
  let time = 0;
  function hold(mode: Gesture, x: number, y: number) {
    for (let i = 0; i < 3; i++) pen.sample(mode, {x,y}, time += 35, strokes);
  }
  hold('lift', .2, .5);
  for (const x of [.2,.4,.6,.8]) hold('write', x, .5);
  hold('lift', .8, .5);
  hold('lift', .65, .35);
  hold('lift', .5, .2);
  for (const y of [.2,.4,.6,.8]) hold('write', .5, y);
  pen.reset();
  hold('write', .7, .7);
  expect(strokes).toHaveLength(2);
  expect(strokes[0].every(p => p.y === .5)).toBe(true);
  expect(strokes[1].every(p => p.x === .5)).toBe(true);
  hold('lift', .7, .7);
  hold('write', .7, .7);
  hold('stop', .7, .7);
  expect(strokes[2]).toEqual([{x:.7, y:.7}]);
});
