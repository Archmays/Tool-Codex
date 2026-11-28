import assert from "node:assert/strict";
import test from "node:test";
import {
  WASHING_QUIZ_QUESTIONS,
  applyWashingAction,
  attemptWashingDoor,
  checkWashingQuizAnswer,
  createWashingState,
  deriveWashingSnapshot,
  startCycle,
  stepWashingCycle,
} from "../games/structure-explorer/washing-machine-model.ts";

const read = deriveWashingSnapshot;
const tick = stepWashingCycle;
const begin = () => startCycle(createWashingState());
const toggle = (state, field) => applyWashingAction(state, { type: "toggle", field });
const fault = (state, name) => applyWashingAction(state, { type: "fault", fault: name });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≈ ${expected}`);

test("a ready washer rests, consumes 2 W and permits opening or starting", () => {
  const state = createWashingState();
  const snapshot = read(state);
  assert.deepEqual(
    [snapshot.stage, snapshot.waterLevelPct, snapshot.drumRpm, snapshot.airTubePressureKpa, snapshot.powerWatts, snapshot.washTempC],
    ["ready", 0, 0, 101.3, 2, 20],
  );
  assert.equal(snapshot.canStart && snapshot.canOpenDoor, true);
  assert.equal(snapshot.doorLocked || snapshot.canAdvance || snapshot.flowActive, false);
  assert.equal(tick(state, 30), state);
});

test("fill locks the door before the valve runs and stops it at the air pressure threshold", () => {
  const started = begin();
  assert.equal(read(started).stage, "filling");
  assert.equal(read(started).inletActive && read(started).doorLocked, true);
  assert.equal(startCycle(started), started);
  const part = read(tick(started, 2));
  assert.deepEqual([part.waterLevelPct, part.airTubePressureKpa, part.powerWatts], [25, 102.35, 75]);
  const full = read(tick(started, 6));
  assert.deepEqual([full.stage, full.waterLevelPct, full.airTubePressureKpa, full.inletActive], ["washing", 75, 104.45, false]);
});

test("washing alternates forward, pause, reverse and pause with the same wet-load safety lock", () => {
  const cycle = begin();
  for (const [elapsed, rpm, direction] of [[6.5, 45, 1], [9.5, 0, 0], [10.3, 45, -1], [13.5, 0, 0]]) {
    const snapshot = read(tick(cycle, elapsed));
    assert.equal(snapshot.stage, "washing");
    assert.deepEqual([snapshot.drumRpm, snapshot.drumDirection, snapshot.doorLocked], [rpm, direction, true]);
  }
});

test("warm washing reads 40°C and uses heating power during washing only", () => {
  const warm = startCycle(toggle(createWashingState(), "warmWash"));
  assert.deepEqual([read(warm).washTempC, read(warm).powerWatts], [40, 75]);
  assert.equal(read(tick(warm, 7)).powerWatts, 1600);
  assert.equal(read(tick(warm, 15)).powerWatts, 105);
  assert.equal(read(tick(warm, 19)).powerWatts, 420);
});

test("the pump drains pooled water before 1000 rpm spinning removes moisture", () => {
  const started = begin();
  const draining = read(tick(started, 16));
  assert.equal(draining.stage, "draining");
  assert.equal(draining.pumpActive, true);
  assert.equal(draining.spinActive || draining.inletActive, false);
  assert.ok(draining.waterLevelPct > 0 && draining.waterLevelPct < 75);
  const spinning = read(tick(started, 18));
  assert.deepEqual([
    spinning.stage, spinning.waterLevelPct, spinning.drumRpm, spinning.clothesMoisturePct,
    spinning.spinActive, spinning.doorLocked, spinning.powerWatts,
  ], ["spinning", 0, 1000, 85, true, true, 420]);
  const later = read(tick(started, 21));
  assert.ok(later.remainingWaterPct < spinning.remainingWaterPct);
  const done = read(tick(started, 30));
  assert.deepEqual([done.stage, done.drumRpm, done.waterLevelPct, done.remainingWaterPct, done.doorLocked, done.flowActive],
    ["ready", 0, 0, 18, false, false]);
});

test("a door attempt is rejected if pooled water or motion remains", () => {
  const base = createWashingState();
  for (const input of [{ waterLevelPct: 8.01 }, { drumRpm: 1 }]) {
    const attempted = read(attemptWashingDoor({ ...base, ...input }));
    assert.deepEqual([attempted.stage, attempted.doorLocked, attempted.canOpenDoor], ["door-locked-hold", true, false]);
  }
  assert.equal(read({ ...base, waterLevelPct: 8 }).doorLocked, false);
  const active = attemptWashingDoor(tick(begin(), 11));
  assert.equal(read(active).stage, "door-locked-hold");
  assert.equal(read(active).canAdvance, true);
  assert.equal(read(tick(active, 7)).stage, "spinning");
  assert.equal(attemptWashingDoor(base), base);
});

test("blocked drain preserves water, prevents spinning and requires clearing the path", () => {
  const started = toggle(tick(begin(), 10), "drainClear");
  const blocked = tick(started, 90);
  const snapshot = read(blocked);
  assert.deepEqual([snapshot.stage, snapshot.waterLevelPct, snapshot.drumRpm, snapshot.doorLocked], ["drain-blocked", 75, 0, true]);
  assert.equal(snapshot.canAdvance || snapshot.spinActive || snapshot.pumpActive, false);
  assert.equal(tick(blocked, 25), blocked);
  assert.equal(read(tick(toggle(blocked, "drainClear"), 4)).drumRpm, 1000);
});

test("unbalanced clothes stay at 90 rpm and balanced clothes can spin at 1000 rpm", () => {
  const unbalanced = toggle(begin(), "balancedLoad");
  const limit = tick(unbalanced, 90);
  const snapshot = read(limit);
  assert.deepEqual([snapshot.stage, snapshot.waterLevelPct, snapshot.drumRpm, snapshot.doorLocked], ["imbalance-limit", 0, 90, true]);
  assert.equal(snapshot.canAdvance || snapshot.spinActive, false);
  assert.equal(snapshot.clothesMoisturePct, 85);
  assert.equal(tick(limit, 10), limit);
  const balanced = toggle(limit, "balancedLoad");
  assert.equal(read(balanced).drumRpm, 1000);
  assert.equal(read(tick(balanced, 6)).clothesMoisturePct, 18);
});

test("with the tap shut, the fill wait times out and opens no flow until supply returns", () => {
  const noTap = startCycle(toggle(createWashingState(), "tapOpen"));
  assert.equal(read(noTap).stage, "filling");
  assert.equal(read(tick(noTap, 1)).canAdvance, true);
  const waiting = tick(noTap, 2);
  const snapshot = read(waiting);
  assert.deepEqual([snapshot.stage, snapshot.waterLevelPct, snapshot.inletActive, snapshot.canAdvance], ["no-water", 0, false, false]);
  assert.equal(tick(waiting, 20), waiting);
  assert.equal(read(tick(toggle(waiting, "tapOpen"), 6)).stage, "washing");
});

test("unplugging instantly stops rotation and flow but retains the water hazard", () => {
  const working = tick(begin(), 7);
  const unplugged = toggle(working, "powerPlugged");
  const snapshot = read(unplugged);
  assert.deepEqual([snapshot.stage, snapshot.powerWatts, snapshot.drumRpm, snapshot.waterLevelPct, snapshot.doorLocked],
    ["power-off", 0, 0, 75, true]);
  assert.equal(snapshot.flowActive || snapshot.canAdvance || snapshot.canOpenDoor, false);
  assert.equal(tick(unplugged, 40), unplugged);
  assert.equal(read(toggle(unplugged, "powerPlugged")).drumRpm, 45);
});

test("one-click examples enter prescribed faults and restore a fresh safe cycle", () => {
  const warm = toggle(createWashingState(), "warmWash");
  for (const [key, water, rpm, locked] of [
    ["door-locked-hold", 75, 0, true],
    ["drain-blocked", 75, 0, true],
    ["imbalance-limit", 0, 90, true],
    ["no-water", 0, 0, false],
    ["power-off", 0, 0, false],
  ]) {
    const demo = fault(warm, key);
    const snapshot = read(demo);
    assert.deepEqual([snapshot.stage, snapshot.waterLevelPct, snapshot.drumRpm, snapshot.doorLocked], [key, water, rpm, locked]);
    const restored = read(applyWashingAction(demo, { type: "restore" }));
    assert.deepEqual([restored.stage, restored.washTempC, restored.doorLocked, restored.canStart], ["ready", 40, false, true]);
  }
});

test("time is immutable, ignores invalid intervals and can be partitioned across all transitions", () => {
  const state = Object.freeze(begin());
  for (const dt of [0, -1, Number.NaN, Infinity]) assert.equal(tick(state, dt), state);
  const uninterrupted = read(tick(state, 21.25));
  const partitioned = read([2, 3, 7, 3, 6.25].reduce(tick, state));
  assert.deepEqual([uninterrupted.stage, uninterrupted.drumRpm], [partitioned.stage, partitioned.drumRpm]);
  near(uninterrupted.clothesMoisturePct, partitioned.clothesMoisturePct);
  near(uninterrupted.waterLevelPct, partitioned.waterLevelPct);
  assert.equal(state.waterLevelPct, 0);
});

test("the judgment cards explain each mechanism for correct and incorrect choices", () => {
  assert.deepEqual(WASHING_QUIZ_QUESTIONS.map(question => question.answerId), ["air-pressure", "counterweights", "safety-lock"]);
  for (const question of WASHING_QUIZ_QUESTIONS) {
    for (const choice of question.choices) {
      const result = checkWashingQuizAnswer(question.id, choice.id);
      assert.equal(result.correct, choice.id === question.answerId);
      assert.equal(result.message, question.explanation);
    }
  }
});
