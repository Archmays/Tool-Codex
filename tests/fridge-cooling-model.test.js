import assert from "node:assert/strict";
import test from "node:test";
import {
  FRIDGE_QUIZ_QUESTIONS,
  applyFridgeAction,
  checkFridgeQuizAnswer,
  createFridgeState,
  deriveFridgeSnapshot,
  stepFridgeThermal,
} from "../games/structure-explorer/fridge-cooling-model.ts";

const read = (overrides = {}) => deriveFridgeSnapshot({ ...createFridgeState(), ...overrides });
const bill = reading => [reading.heatMovedW, reading.compressorWorkW, reading.rearRejectedW, reading.powerWatts];
const toggle = (state, field) => applyFridgeAction(state, { type: "toggle", field });

test("normal cooling has distinct compartment targets, a warm rear coil and a balanced heat bill", () => {
  const snapshot = read();
  assert.deepEqual([snapshot.fridgeTempC, snapshot.freezerTempC, snapshot.roomTempC], [6.5, -16, 25]);
  assert.deepEqual([snapshot.targetFridgeC, snapshot.targetFreezerC], [4, -18]);
  assert.equal(snapshot.operatingState, "normal-cooling");
  assert.equal(snapshot.coolingActive, true);
  assert.equal(snapshot.rearCoilTempC, 42);
  assert.deepEqual(bill(snapshot), [160, 75, 235, 93]);
  assert.deepEqual(Object.keys(snapshot.cycleStations), ["evaporator", "compressor", "condenser", "capillary"]);
  assert.equal(snapshot.cycleStations.evaporator.tempC, -22);
  assert.equal(snapshot.cycleStations.compressor.tempC, 65);
  assert.equal(snapshot.cycleStations.condenser.tempC, snapshot.rearCoilTempC);
});

test("thermostat levels adjust both setpoints and cooling power", () => {
  const snapshots = [1, 2, 3].map(targetLevel => read({ targetLevel }));
  assert.deepEqual(snapshots.map(state => [state.targetFridgeC, state.targetFreezerC]), [[6, -16], [4, -18], [2, -20]]);
  assert.ok(snapshots[0].powerWatts < snapshots[1].powerWatts);
  assert.ok(snapshots[1].powerWatts < snapshots[2].powerWatts);
});

test("plugging out takes precedence over retained faults and removes all simulated flow", () => {
  const snapshot = read({ plugged: false, doorClosed: false, rearClear: false, warmSoupLoaded: true });
  assert.equal(snapshot.operatingState, "power-off-warming");
  assert.equal(snapshot.coolingActive, false);
  assert.deepEqual(bill(snapshot), [0, 0, 0, 0]);
});

test("an obstructed condenser runs hotter and draws more power while moving less heat", () => {
  const clear = read();
  const blocked = read({ rearClear: false });
  assert.equal(blocked.operatingState, "rear-blocked-overheat");
  assert.ok(blocked.compressorWorkW > clear.compressorWorkW);
  assert.ok(blocked.powerWatts > clear.powerWatts);
  assert.ok(blocked.heatMovedW < clear.heatMovedW);
  assert.ok(blocked.cop < clear.cop);
  assert.ok(blocked.rearCoilTempC >= 52 && blocked.rearCoilTempC <= 62);
});

test("open doors leak incoming heat and the model never reaches standby", () => {
  let state = toggle(createFridgeState(), "doorClosed");
  assert.equal(deriveFridgeSnapshot(state).operatingState, "door-open-leak");
  for (let count = 0; count < 16; count++) state = stepFridgeThermal(state, 600);
  assert.equal(state.compressorRunning, true);
  assert.ok(state.fridgeTempC > 6.5 && state.fridgeTempC < state.roomTempC);
  assert.ok(state.freezerTempC > -16 && state.freezerTempC < state.roomTempC);
});

test("hot soup keeps the compressor working with a greater heat load", () => {
  const working = createFridgeState();
  const soup = toggle(working, "warmSoupLoaded");
  assert.equal(deriveFridgeSnapshot(soup).operatingState, "heavy-heat-load");
  assert.equal(deriveFridgeSnapshot(soup).powerWatts, 145);
  assert.ok(stepFridgeThermal(soup, 600).fridgeTempC > working.fridgeTempC);
  assert.ok(stepFridgeThermal(soup, 600).fridgeTempC > stepFridgeThermal(working, 600).fridgeTempC);
});

test("the heat ledger remains exact for each level and every combination of switches", () => {
  for (const targetLevel of [1, 2, 3]) {
    for (let bits = 0; bits < 32; bits++) {
      const state = read({
        targetLevel, plugged: !!(bits & 1), compressorRunning: !!(bits & 2),
        doorClosed: !!(bits & 4), rearClear: !!(bits & 8), warmSoupLoaded: !!(bits & 16),
      });
      assert.equal(state.heatMovedW + state.compressorWorkW, state.rearRejectedW);
      if (state.coolingActive) {
        assert.ok(state.compressorWorkW >= 42 && state.compressorWorkW <= 115);
        assert.ok(state.powerWatts >= 65 && state.powerWatts <= 145);
      } else {
        assert.deepEqual(bill(state), [0, 0, 0, state.plugged ? 4 : 0]);
      }
    }
  }
});

test("10-minute turns visibly cool both compartments and then enter standby", () => {
  const initial = createFridgeState();
  const first = stepFridgeThermal(initial, 600);
  assert.ok(first.fridgeTempC < initial.fridgeTempC - 1);
  assert.ok(first.freezerTempC < initial.freezerTempC - 1);
  assert.equal(first.compressorRunning, true);
  const second = stepFridgeThermal(first, 600);
  const reached = deriveFridgeSnapshot(second);
  assert.equal(reached.operatingState, "standby-reached");
  assert.equal(reached.coolingActive, false);
  assert.deepEqual(bill(reached), [0, 0, 0, 4]);
  assert.ok(second.fridgeTempC >= 4 && second.fridgeTempC <= 4.1);
  assert.ok(second.freezerTempC >= -18 && second.freezerTempC <= -17.9);
});

test("a thermostat holding band restarts the compressor and remains bounded across long steps", () => {
  const reached = stepFridgeThermal(createFridgeState(), 1200);
  assert.equal(stepFridgeThermal(reached, 600).compressorRunning, false);
  assert.equal(stepFridgeThermal(reached, 1500).compressorRunning, true);
  const aDay = stepFridgeThermal(reached, 86_400);
  assert.ok(aDay.fridgeTempC >= 4 && aDay.fridgeTempC <= 4.9000001);
  assert.ok(aDay.freezerTempC >= -18 && aDay.freezerTempC <= -16.7999999);
});

test("power-off warming approaches room temperature without overshooting or resuming cooling", () => {
  const off = toggle(createFridgeState(), "plugged");
  const warmer = stepFridgeThermal(off, 600);
  assert.equal(warmer.compressorRunning, false);
  assert.ok(warmer.fridgeTempC > off.fridgeTempC && warmer.fridgeTempC < warmer.roomTempC);
  assert.ok(warmer.freezerTempC > off.freezerTempC && warmer.freezerTempC < warmer.roomTempC);
  const late = stepFridgeThermal(off, 1e9);
  assert.deepEqual([late.fridgeTempC, late.freezerTempC], [25, 25]);
  assert.equal(deriveFridgeSnapshot(late).powerWatts, 0);
});

test("thermal time is immutable and ignores nonpositive or nonfinite values", () => {
  const start = Object.freeze(createFridgeState());
  for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(stepFridgeThermal(start, dt), start);
  }
  const oneStep = stepFridgeThermal(start, 2050);
  const manySteps = [100, 600, 400, 300, 650].reduce((state, dt) => stepFridgeThermal(state, dt), start);
  assert.ok(Math.abs(oneStep.fridgeTempC - manySteps.fridgeTempC) < 1e-9);
  assert.ok(Math.abs(oneStep.freezerTempC - manySteps.freezerTempC) < 1e-9);
  assert.equal(oneStep.compressorRunning, manySteps.compressorRunning);
  assert.equal(start.fridgeTempC, 6.5);
});

test("restore preserves current temperatures and chosen level while correcting faults", () => {
  const warm = stepFridgeThermal(toggle(toggle(createFridgeState(), "doorClosed"), "plugged"), 600);
  const level = applyFridgeAction(warm, { type: "set-level", level: 3 });
  const restored = applyFridgeAction(level, { type: "restore" });
  assert.deepEqual([restored.fridgeTempC, restored.freezerTempC, restored.targetLevel], [warm.fridgeTempC, warm.freezerTempC, 3]);
  assert.equal(deriveFridgeSnapshot(restored).operatingState, "normal-cooling");
  const reached = stepFridgeThermal(restored, 3600);
  const sensible = applyFridgeAction(reached, { type: "set-level", level: 1 });
  assert.equal(sensible.compressorRunning, false);
});

test("all judgment cards explain the principle after either a correct or incorrect choice", () => {
  assert.deepEqual(FRIDGE_QUIZ_QUESTIONS.map(question => question.answerId), ["adds-heat", "extra-heat", "airflow"]);
  for (const question of FRIDGE_QUIZ_QUESTIONS) {
    for (const choice of question.choices) {
      const feedback = checkFridgeQuizAnswer(question.id, choice.id);
      assert.equal(feedback.correct, choice.id === question.answerId);
      assert.equal(feedback.message, question.explanation);
    }
  }
});
