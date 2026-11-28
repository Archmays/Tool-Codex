import assert from "node:assert/strict";
import test from "node:test";
import {
  TOILET_QUIZ_QUESTIONS,
  applyToiletAction,
  checkToiletQuizAnswer,
  createToiletState,
  deriveToiletSnapshot,
  stepToiletCycle,
  triggerFlush,
} from "../games/structure-explorer/toilet-and-water-model.ts";

const read = state => deriveToiletSnapshot(state);
const toggle = (state, field) => applyToiletAction(state, { type: "toggle", field });
const tick = (state, seconds) => stepToiletCycle(state, seconds);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≈ ${expected}`);

test("a full tank rests with the float high, supply shut and normal water seal", () => {
  const snapshot = read(createToiletState());
  assert.deepEqual([snapshot.tankWaterL, snapshot.bowlWaterL, snapshot.bowlSealL, snapshot.floatFraction], [6, 1.1, 1.1, 1]);
  assert.equal(snapshot.phase, "ready");
  assert.equal(snapshot.electricWatts, 0);
  assert.equal(snapshot.odorSealed, true);
  assert.equal(snapshot.inletOpen || snapshot.flapperOpen || snapshot.flowActive, false);
  assert.equal(snapshot.canFlush, true);
});

test("gravity releases the selected volume; half and full both start a siphon by one second", () => {
  for (const [mode, litres] of [["half", 3], ["full", 6]]) {
    const started = triggerFlush(createToiletState(), mode);
    assert.equal(read(started).phase, "flushing-drop");
    assert.equal(read(started).flapperOpen, true);
    const siphon = read(tick(started, 1));
    assert.equal(siphon.phase, "siphon-suction");
    assert.equal(siphon.siphonActive && siphon.flowActive, true);
    assert.equal(siphon.electricWatts, 0);
    assert.ok(siphon.floatFraction < 1);
    const settled = read(tick(started, 2.6));
    near(settled.lastFlushL, litres);
    near(settled.tankWaterL, 6 - litres);
    assert.equal(settled.siphonActive, false);
    assert.equal(settled.floorWet, false);
  }
});

test("the siphon breaks on air, returns retained water and refills only through the inlet", () => {
  const start = triggerFlush(createToiletState(), "full");
  const breaking = read(tick(start, 2.35));
  assert.equal(breaking.cycleStage, "seal-recovery");
  assert.equal(breaking.siphonActive, false);
  assert.ok(breaking.bowlSealL < 1.1);
  assert.equal(breaking.odorSealed, false);
  const refill = read(tick(start, 4));
  assert.equal(refill.phase, "refilling");
  assert.equal(refill.inletOpen, true);
  assert.equal(refill.flapperOpen, false);
  near(refill.bowlSealL, 1.1);
  assert.equal(refill.odorSealed, true);
  const done = read(tick(start, 30));
  assert.equal(done.phase, "ready");
  assert.equal(done.tankWaterL, 6);
  assert.equal(done.flowActive, false);
});

test("closing the angle valve preserves existing water, allows one full flush and prevents refill", () => {
  const shut = toggle(createToiletState(), "valveOpen");
  assert.equal(read(shut).phase, "no-water");
  assert.equal(read(shut).tankWaterL, 6);
  const started = triggerFlush(shut, "full");
  assert.equal(read(tick(started, 1)).siphonActive, true);
  const done = tick(started, 30);
  const snapshot = read(done);
  near(snapshot.tankWaterL, 0);
  near(snapshot.bowlSealL, 1.1);
  assert.equal(snapshot.phase, "no-water");
  assert.equal(snapshot.inletOpen || snapshot.flowActive || snapshot.canFlush, false);
  assert.equal(triggerFlush(done, "full"), done);
  assert.equal(read(tick(toggle(done, "valveOpen"), 20)).phase, "ready");
});

test("a partial tank uses only the available water and cannot start a siphon below the crest", () => {
  const drained = { ...createToiletState(), valveOpen: false, tankWaterL: 0.5 };
  const started = triggerFlush(drained, "full");
  const done = read(tick(started, 5));
  near(done.lastFlushL, 0.5);
  near(done.tankWaterL, 0);
  near(done.bowlSealL, 1.1);
  assert.equal(done.siphonActive, false);
  assert.equal(done.floorWet, false);
});

test("the overflow standpipe bypasses a full tank into a clear trap without wetting the floor", () => {
  const stuck = toggle(createToiletState(), "overflowFault");
  const snapshot = read(tick(stuck, 100));
  assert.equal(snapshot.phase, "overflow-bypass");
  assert.equal(snapshot.overflowActive, true);
  assert.equal(snapshot.inletOpen && snapshot.flowActive, true);
  assert.deepEqual([snapshot.tankWaterL, snapshot.bowlWaterL, snapshot.floorWet], [6, 1.1, false]);
  assert.equal(snapshot.electricWatts, 0);
});

test("an open overflow path cannot prevent bowl overflow when its downstream trap is blocked", () => {
  const both = toggle(toggle(createToiletState(), "overflowFault"), "clogged");
  const snapshot = read(tick(both, 100));
  assert.equal(snapshot.overflowActive, true);
  assert.equal(snapshot.phase, "clog-rise");
  assert.deepEqual([snapshot.tankWaterL, snapshot.bowlWaterL, snapshot.floorWet], [6, 4.2, true]);
});

test("an aged flapper drips and periodically reopens the inlet as the float falls", () => {
  const leaking = toggle(createToiletState(), "flapLeak");
  const partial = read(tick(leaking, 4));
  assert.equal(partial.phase, "slow-leak");
  assert.equal(partial.inletOpen, false);
  assert.equal(partial.flowActive, true);
  assert.ok(partial.tankWaterL < 6 && partial.tankWaterL > 5.6);
  const filling = read(tick(leaking, 9));
  assert.equal(filling.inletOpen, true);
  assert.equal(filling.phase, "slow-leak");
  const long = read(tick(leaking, 10_000));
  assert.ok(long.tankWaterL >= 5.6 && long.tankWaterL <= 6);
  assert.equal(long.floorWet, false);
});

test("clogging prevents siphoning, raises the bowl and refuses a second flush while high", () => {
  const clogged = toggle(createToiletState(), "clogged");
  const started = triggerFlush(clogged, "half");
  const high = tick(started, 3);
  const snapshot = read(high);
  assert.equal(snapshot.phase, "clog-rise");
  assert.equal(snapshot.clogWarning, true);
  assert.equal(snapshot.siphonActive || snapshot.canFlush, false);
  near(snapshot.bowlWaterL, 4.1);
  assert.equal(snapshot.floorWet, false);
  assert.equal(triggerFlush(high, "full"), high);
  const cleared = tick(toggle(high, "clogged"), 5);
  near(cleared.bowlWaterL, 1.1);
  assert.equal(read(cleared).clogWarning, false);
  assert.equal(read(cleared).canFlush, true);
});

test("an obstruction introduced during siphoning cancels suction immediately", () => {
  const committed = triggerFlush(createToiletState(), "full");
  const siphoning = tick(committed, 1);
  const interrupted = read(toggle(siphoning, "clogged"));
  assert.equal(interrupted.siphonActive, false);
  assert.equal(interrupted.phase, "clog-rise");
  assert.equal(read(tick(interrupted, 30)).siphonActive, false);
});

test("model steps are immutable, bounded and partition independent under healthy cycling", () => {
  const initial = Object.freeze(createToiletState());
  for (const dt of [0, -1, Number.NaN, Infinity]) assert.equal(tick(initial, dt), initial);
  const start = triggerFlush(initial, "full");
  const continuous = tick(start, 5.5);
  const subdivided = [0.5, 0.25, 1, 2, 0.75, 1].reduce(tick, start);
  near(continuous.tankWaterL, subdivided.tankWaterL);
  near(continuous.bowlWaterL, subdivided.bowlWaterL);
  assert.equal(read(continuous).phase, read(subdivided).phase);
  assert.equal(initial.tankWaterL, 6);
  assert.equal(read(tick(toggle(start, "clogged"), 1_000_000)).electricWatts, 0);
  assert.deepEqual(applyToiletAction(continuous, { type: "restore" }), initial);
});

test("each judgment card accepts its correct choice and explains all attempts", () => {
  assert.deepEqual(TOILET_QUIZ_QUESTIONS.map(q => q.answerId), ["water-seal", "float-lever", "overflow-pipe"]);
  for (const question of TOILET_QUIZ_QUESTIONS) {
    for (const choice of question.choices) {
      const result = checkToiletQuizAnswer(question.id, choice.id);
      assert.equal(result.correct, choice.id === question.answerId);
      assert.equal(result.message, question.explanation);
    }
  }
});
