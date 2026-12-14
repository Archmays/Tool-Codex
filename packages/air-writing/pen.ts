export type Point = { x: number; y: number };
export type Gesture = 'lift' | 'write' | 'stop';
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Measure extension relative to finger length, independent of hand size and roll.
export function gesture(hand: Point[], aspect: number): Gesture {
  const p = hand.map(({ x, y }) => ({ x: x * aspect, y }));
  const extension = (i: number) => {
    const length = distance(p[i], p[i+1]) + distance(p[i+1], p[i+2]) + distance(p[i+2], p[i+3]);
    return (distance(p[0], p[i+3]) - distance(p[0], p[i])) / length;
  };
  if (!(extension(5) > .68 && extension(13) < .48 && extension(17) < .48)) return 'stop';
  const middle = extension(9);
  return middle > .68 ? 'lift' : middle < .28 ? 'write' : 'stop';
}

export class AirPen {
  ready = false;
  private start: Point[] = [];
  private line?: Point[];
  private last?: Point;
  private time = 0;
  private lifted = 0;
  private lastLift = 0;
  private tail: { point: Point; time: number }[] = [];
  get writing() { return !!this.line; }

  reset() {
    this.ready = false;
    this.line = this.last = undefined;
    this.lifted = 0;
    this.start = [];
    this.tail = [];
  }

  sample(mode: Gesture, point: Point, now: number, strokes: Point[][]) {
    if (this.last && (now - this.time > 240 || distance(this.last, point) > .32)) this.reset();
    this.time = now;
    this.last = point;
    if (mode !== 'write') {
      if (this.line || this.start.length) this.ready = false;
      // A changing middle finger must stop ink immediately. Keep the last
      // confirmed endpoint, but discard a sudden exit motion during release.
      if (this.line && this.tail.length) {
        const end = this.line[this.line.length - 1];
        for (const {point: p} of this.tail) {
          if (distance(end,p) > .055) break;
          this.line.push(p);
        }
      }
      this.tail = [];
      this.start = [];
      this.line = undefined;
      if (mode === 'lift') {
        this.lastLift = now;
        this.lifted++;
        if (this.lifted >= 2) this.ready = true;
      } else {
        this.lifted = 0;
        // Allow a brief intermediate pose while the middle finger folds.
        if (now - this.lastLift > 350) this.ready = false;
      }
      return;
    }
    this.lifted = 0;
    if (!this.ready) return;
    if (!this.line) {
      this.start.push(point);
      if (this.start.length < 2) return;
      this.line = [this.start[0]];
      strokes.push(this.line);
      this.start = [];
    }
    const last = this.tail.at(-1)?.point ?? this.line[this.line.length - 1];
    const d = distance(last, point);
    if (d > .004) {
      const gain = Math.min(1, .42 + d * 13);
      this.tail.push({point: { x: last.x + gain*(point.x-last.x), y: last.y + gain*(point.y-last.y) }, time: now});
    }
    while (this.tail.length && now - this.tail[0].time >= 48) this.line.push(this.tail.shift()!.point);
  }
  preview() { return this.tail.map(t => t.point); }
}
