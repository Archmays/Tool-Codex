import assert from "node:assert/strict";
import test from "node:test";
import {
  createElevatorState,
  evaluateElevatorQuiz,
  evaluateSafetyChain,
  readElevatorState,
  stepElevator,
} from "../games/structure-explorer/elevator-circuit-model.ts";

const callToFour = () => ({ ...createElevatorState(), targetFloor: 4 });

test("the idle car starts at 1F with the counterweight at 4F and the brake engaged", () => {
  const state = createElevatorState();
  const reading = readElevatorState(state);
  assert.deepEqual([reading.carFloor, reading.targetFloor, reading.counterFloor, reading.loadKg], [1, 1, 4, 240]);
  assert.deepEqual(evaluateSafetyChain(state), { closed: true, openLocks: [] });
  assert.deepEqual(
    [reading.safetyChainClosed, reading.canMove, reading.moving, reading.brakeEngaged, reading.signalActive],
    [true, true, false, true, false],
  );
  assert.deepEqual([reading.direction, reading.statusCode, reading.stepIndex, reading.motorPowerKw], ["idle", "idle", 1, 0]);
  assert.equal(stepElevator(state, 1), state);
});

test("any one of the six interactive locks breaks the series circuit and prevents movement", () => {
  const cases = [
    ...["1f", "2f", "3f", "4f"].map((id, index) => [id, {
      hallDoorsClosed: Array.from({ length: 4 }, (_, floor) => floor !== index),
    }]),
    ["car", { carDoorClosed: false }],
    ["emergency", { emergencyStopOk: false }],
  ];
  for (const [id, change] of cases) {
    const state = { ...callToFour(), ...change };
    assert.deepEqual(evaluateSafetyChain(state), { closed: false, openLocks: [id] });
    const reading = readElevatorState(state);
    assert.equal(reading.safetyChainClosed, false, id);
    assert.equal(reading.canMove, false, id);
    assert.equal(reading.moving, false, id);
    assert.equal(reading.brakeEngaged, true, id);
    assert.equal(reading.motorPowerKw, 0, id);
    assert.equal(reading.statusCode, id === "emergency" ? "safety-trip" : "door-open", id);
    assert.equal(stepElevator(state, 30), state, id);
  }
});

test("the governor is also in series and combined faults retain every open lock", () => {
  const faults = {
    ...callToFour(), hallDoorsClosed: [false, true, false, true], carDoorClosed: false,
    emergencyStopOk: false, overspeedGovernorOk: false,
  };
  assert.deepEqual(evaluateSafetyChain(faults), {
    closed: false,
    openLocks: ["1f", "3f", "car", "emergency", "governor"],
  });
  const governorTrip = { ...callToFour(), overspeedGovernorOk: false };
  const reading = readElevatorState(governorTrip);
  assert.deepEqual(reading.openLocks, ["governor"]);
  assert.deepEqual([reading.statusCode, reading.canMove, reading.brakeEngaged], ["safety-trip", false, true]);
  assert.equal(stepElevator(governorTrip, 4), governorTrip);
});

test("a blocked light curtain holds the car door open even when requested closed", () => {
  const blocked = { ...callToFour(), lightCurtainBlocked: true };
  const reading = readElevatorState(blocked);
  assert.equal(blocked.carDoorClosed, true);
  assert.equal(reading.effectiveCarDoorClosed, false);
  assert.equal(reading.safetyChainClosed, false);
  assert.equal(reading.canMove, false);
  assert.equal(reading.signalActive, true);
  assert.equal(reading.statusCode, "light-curtain");
  assert.deepEqual(reading.openLocks, ["car"]);
  assert.equal(stepElevator(blocked, 1), blocked);
  assert.equal(readElevatorState({ ...blocked, lightCurtainBlocked: false }).canMove, true);
});

test("rated load is allowed and 920 kg holds the doors open and refuses departure", () => {
  const rated = readElevatorState({ ...callToFour(), loadKg: 800 });
  assert.deepEqual([rated.overloaded, rated.effectiveCarDoorClosed, rated.canMove], [false, true, true]);
  const overloaded = { ...callToFour(), loadKg: 920 };
  const reading = readElevatorState(overloaded);
  assert.deepEqual(
    [reading.overloaded, reading.effectiveCarDoorClosed, reading.canMove, reading.brakeEngaged, reading.statusCode],
    [true, false, false, true, "overload"],
  );
  assert.equal(stepElevator(overloaded, 1), overloaded);
});

test("a power cut during travel clamps the brake and freezes the exact fractional floor", () => {
  const traveling = stepElevator(callToFour(), 1);
  const before = readElevatorState(traveling);
  assert.equal(before.carFloor, 1.85);
  assert.deepEqual([before.direction, before.brakeEngaged, before.motorPowerKw], ["up", false, 8.5]);
  const outage = { ...traveling, mainsPowerOn: false };
  const cut = readElevatorState(outage);
  assert.deepEqual(
    [cut.statusCode, cut.canMove, cut.safetyChainClosed, cut.brakeEngaged, cut.signalActive, cut.motorPowerKw],
    ["power-outage", false, true, true, false, 0],
  );
  assert.equal(stepElevator(outage, 120), outage);
  assert.equal(cut.carFloor, before.carFloor);
  assert.equal(cut.counterFloor, before.counterFloor);
  assert.equal(stepElevator({ ...outage, mainsPowerOn: true }, 1).carFloor > cut.carFloor, true);
});

test("steps move smoothly in both directions, stop exactly on arrival and place the counterweight opposite", () => {
  let state = callToFour();
  for (let index = 0; index < 35; index++) {
    const before = state;
    state = stepElevator(state, 0.1);
    assert.ok(state.carFloor > before.carFloor && state.carFloor < 4);
    assert.ok(Math.abs(readElevatorState(state).counterFloor - (5 - state.carFloor)) < 1e-9);
  }
  const arrived = stepElevator(state, 0.1);
  const reading = readElevatorState(arrived);
  assert.deepEqual([reading.carFloor, reading.counterFloor, reading.brakeEngaged, reading.moving, reading.stepIndex], [4, 1, true, false, 5]);
  const descending = { ...arrived, targetFloor: 1, arrived: false };
  const down = readElevatorState(descending);
  assert.deepEqual([down.direction, down.motorPowerKw, down.statusCode], ["down", 4.2, "moving-down"]);
  assert.equal(stepElevator(descending, 1).carFloor, 3.15);
  assert.equal(stepElevator(descending, 30).carFloor, 1);
});

test("nonpositive or nonfinite time leaves the caller state intact", () => {
  const original = Object.freeze(callToFour());
  for (const seconds of [0, -1, Number.NaN, Infinity]) {
    assert.equal(stepElevator(original, seconds), original);
  }
  assert.equal(stepElevator(original, 0.2).carFloor, 1.17);
  assert.equal(original.carFloor, 1);
});

test("each judgment card gives a reusable explanation for right and wrong answers", () => {
  for (const [question, correct] of [[1, "stop"], [2, "spring"], [3, "balance"]]) {
    const right = evaluateElevatorQuiz(question, correct);
    assert.equal(right.correct, true);
    assert.ok(right.message.length > 16);
    assert.deepEqual(evaluateElevatorQuiz(question, "other"), { correct: false, message: right.message });
  }
});
