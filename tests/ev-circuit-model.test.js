import assert from "node:assert/strict";
import test from "node:test";
import {
  computePackVoltage,
  createEvCircuit,
  evaluateEvQuiz,
  readEvCircuit,
} from "../games/structure-explorer/ev-circuit-model.ts";

const inMode = (driveMode, patch = {}) => readEvCircuit({ ...createEvCircuit(), driveMode, ...patch });

test("park keeps the 12 V controls and simplified high-voltage bus ready without traction power", () => {
  const parked = inMode("park");
  assert.deepEqual(
    [parked.soc, parked.throttle, parked.lvVoltage, parked.hvBusVoltage, parked.powerKw, parked.wheelRpmFactor],
    [62, 40, 12, 384, 0, 0],
  );
  assert.equal(parked.headlightsPowered, true);
  assert.equal(parked.hvContactorClosed, true);
  assert.equal(parked.flowDirection, "idle");
  assert.equal(parked.signalActive, true);
  assert.equal(inMode("park", { headlightsOn: false }).signalActive, false);
});

test("a depleted 12 V battery isolates propulsion and both charge paths even with pack energy", () => {
  for (const mode of ["park", "ac-charge", "dc-charge", "drive", "regen"]) {
    const state = inMode(mode, { lvBatteryOk: false, soc: 100 });
    assert.equal(state.powerStatus, "lv-dead");
    assert.equal(state.soc, 100);
    assert.equal(state.lvVoltage, 0);
    assert.equal(state.headlightsPowered, false);
    assert.equal(state.hvContactorClosed, false);
    assert.equal(state.hvBusVoltage, 0);
    assert.equal(state.obcActive || state.dcChargeActive || state.inverterActive || state.signalActive, false);
    assert.deepEqual([state.powerKw, state.wheelRpmFactor, state.flowDirection], [0, 0, "idle"]);
  }
});

test("AC charging uses OBC while DC charging reaches the battery without OBC", () => {
  const ac = inMode("ac-charge");
  assert.deepEqual([ac.obcActive, ac.dcChargeActive, ac.inverterActive, ac.powerKw, ac.flowDirection],
    [true, false, false, 7, "to-battery"]);
  const dc = inMode("dc-charge");
  assert.deepEqual([dc.obcActive, dc.dcChargeActive, dc.inverterActive, dc.powerKw, dc.flowDirection],
    [false, true, false, 60, "to-battery"]);
});

test("drive power output and wheel rate increase monotonically with the pedal", () => {
  const stopped = inMode("drive", { throttle: 0, headlightsOn: false });
  assert.deepEqual([stopped.inverterActive, stopped.powerKw, stopped.flowDirection, stopped.wheelRpmFactor],
    [false, 0, "idle", 0]);
  assert.equal(stopped.signalActive, true);
  let previous = stopped;
  for (const throttle of [10, 40, 75, 100]) {
    const state = inMode("drive", { throttle });
    assert.ok(state.powerKw < previous.powerKw);
    assert.ok(state.wheelRpmFactor > previous.wheelRpmFactor);
    assert.equal(state.inverterActive, true);
    assert.equal(state.flowDirection, "to-motor");
    previous = state;
  }
  assert.equal(inMode("drive").powerKw, -36);
  assert.equal(previous.powerKw, -90);
  assert.equal(previous.wheelRpmFactor, 1);
});

test("regeneration reverses energy direction and keeps the wheels turning", () => {
  const regen = inMode("regen", { throttle: 0, headlightsOn: false });
  assert.equal(regen.inverterActive, true);
  assert.deepEqual([regen.powerKw, regen.flowDirection, regen.wheelRpmFactor], [24, "to-battery", 0.45]);
  assert.equal(regen.signalActive, true);
});

test("an insulation fault immediately isolates the model bus without erasing pack energy or healthy 12 V power", () => {
  for (const driveMode of ["ac-charge", "dc-charge", "drive", "regen"]) {
    const initial = { ...createEvCircuit(), driveMode };
    const active = readEvCircuit(initial);
    const cut = readEvCircuit({ ...initial, hvFaultActive: true });
    assert.notEqual(active.powerKw, 0);
    assert.deepEqual([cut.powerStatus, cut.faultReason, cut.hvContactorClosed, cut.hvBusVoltage],
      ["hv-fault", "bms-cutoff", false, 0]);
    assert.equal(cut.obcActive || cut.dcChargeActive || cut.inverterActive, false);
    assert.deepEqual([cut.powerKw, cut.wheelRpmFactor, cut.flowDirection], [0, 0, "idle"]);
    assert.deepEqual([cut.soc, cut.lvVoltage, cut.headlightsPowered], [62, 12, true]);
    assert.equal(readEvCircuit({ ...initial, hvFaultActive: false }).powerKw, active.powerKw);
  }
  const combined = inMode("drive", { hvFaultActive: true, lvBatteryOk: false });
  assert.deepEqual([combined.powerStatus, combined.faultReason, combined.signalActive],
    ["lv-dead", "bms-cutoff", false]);
});

test("percentages stay finite and bounded without altering the caller state", () => {
  const input = Object.freeze({ ...createEvCircuit(), driveMode: "drive", throttle: 130, soc: -4 });
  assert.deepEqual([readEvCircuit(input).throttle, readEvCircuit(input).soc, input.throttle, input.soc],
    [100, 0, 130, -4]);
  const invalid = inMode("drive", { throttle: Number.NaN, soc: Number.POSITIVE_INFINITY });
  assert.deepEqual([invalid.throttle, invalid.soc, invalid.powerKw], [0, 62, 0]);
});

test("serial cell voltages add using whole counts, and invalid counts produce a finite zero", () => {
  assert.deepEqual([1, 10, 104].map(computePackVoltage), [3.7, 37, 384.8]);
  assert.deepEqual([0, -3, Number.NaN, Number.POSITIVE_INFINITY].map(computePackVoltage), [0, 0, 0, 0]);
  assert.equal(computePackVoltage(1.9), 3.7);
  assert.equal(Number.isFinite(computePackVoltage(Number.MAX_VALUE)), true);
});

test("the three judgment cards explain both correct and incorrect attempts", () => {
  for (const [questionId, expected, wrong] of [
    [1, "ac", ["dc", "both"]],
    [2, "battery", ["wheel", "socket"]],
    [3, "contactor", ["empty", "lights"]],
  ]) {
    const solved = evaluateEvQuiz(questionId, expected);
    assert.equal(solved.correct, true);
    assert.ok(solved.message.length > 16);
    for (const guess of wrong) {
      const feedback = evaluateEvQuiz(questionId, guess);
      assert.equal(feedback.correct, false);
      assert.equal(feedback.message, solved.message);
    }
  }
});
