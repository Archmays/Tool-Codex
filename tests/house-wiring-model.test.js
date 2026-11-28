import assert from "node:assert/strict";
import test from "node:test";
import {
  createCircuit,
  evaluateLabChallenge,
  leakWasher,
  readCircuit,
  repairWasher,
  RCD_THRESHOLD_AMPS,
  toggleCircuit,
  VOLTAGE,
  WASHER_LEAK_AMPS,
} from "../games/structure-explorer/house-wiring-model.ts";

const switchAll = (state, ...controls) => controls.reduce(toggleCircuit, state);

test("the main breaker cuts all branches while keeping their switch positions", () => {
  const initial = createCircuit();
  const running = switchAll(initial, "kettle", "fan", "washer");
  assert.equal(readCircuit(initial).watts, 12);
  assert.equal(readCircuit(running).watts, 2567);
  const off = readCircuit(toggleCircuit(running, "main"));
  assert.equal(off.watts, 0);
  assert.ok(Object.values(off.powered).every(bit => !bit));
  assert.equal(off.breakerStates.kitchen, "on");
  assert.equal(off.kettleOn, true);
  assert.equal(readCircuit(toggleCircuit(off, "main")).watts, 2567);
});

test("isolating the living-room sockets leaves the parallel lighting and kitchen energized", () => {
  const state = readCircuit(switchAll(createCircuit(), "fan", "deskLamp", "kettle", "living"));
  assert.equal(state.powered.living, false);
  assert.equal(state.powered.deskLamp, false);
  assert.equal(state.powered.fan, false);
  assert.equal(state.powered.kettle, true);
  assert.equal(state.powered.livingLight, true);
});

test("the bedroom light follows all four two-way switch combinations", () => {
  let state = createCircuit();
  for (const [control, expectedA, expectedB, expectedPowered] of [
    [null, 0, 1, false],
    ["bedroomA", 1, 1, true],
    ["bedroomB", 1, 0, false],
    ["bedroomA", 0, 0, true],
  ]) {
    if (control) state = toggleCircuit(state, control);
    assert.equal(state.bedroomSwitchA, expectedA);
    assert.equal(state.bedroomSwitchB, expectedB);
    assert.equal(readCircuit(state).powered.bedroomLight, expectedPowered);
  }
  assert.equal(readCircuit(toggleCircuit(state, "lighting")).powered.bedroomLight, false);
});

test("the kitchen stays powered at 3200 W and trips at 4700 W while the living-room lamp stays on", () => {
  const state = readCircuit(switchAll(createCircuit(), "kettle", "microwave"));
  assert.equal(state.kitchenAmps, 3200 / VOLTAGE);
  assert.equal(state.watts, 3212);
  assert.equal(state.breakerStates.kitchen, "on");
  const tripped = readCircuit(toggleCircuit(state, "oven"));
  assert.equal(tripped.kitchenAmps, 4700 / VOLTAGE);
  assert.equal(tripped.breakerStates.kitchen, "tripped");
  assert.equal(tripped.tripReasons.kitchen, "overload");
  assert.equal(tripped.powered.kettle, false);
  assert.equal(tripped.powered.oven, false);
  assert.equal(tripped.powered.livingLight, true);
  assert.equal(tripped.powered.living, true);
  assert.equal(tripped.powered.fan, false);
  assert.equal(tripped.watts, 12);
});

test("a restoration attempt at 4700 W trips again, while removing a load allows a manual reset", () => {
  let state = switchAll(createCircuit(), "kettle", "microwave", "oven", "kitchen");
  assert.equal(state.breakerStates.kitchen, "tripped");
  assert.equal(state.tripReasons.kitchen, "overload");
  state = toggleCircuit(state, "oven");
  assert.equal(state.breakerStates.kitchen, "tripped");
  state = readCircuit(toggleCircuit(state, "kitchen"));
  assert.equal(state.breakerStates.kitchen, "on");
  assert.equal(state.tripReasons.kitchen, undefined);
  assert.equal(state.powered.kettle, true);
  assert.equal(state.watts, 3212);
});

test("an open main prevents current while an overload is selected and restoring it applies protection", () => {
  const state = switchAll(createCircuit(), "main", "kettle", "microwave", "oven");
  assert.equal(state.breakerStates.kitchen, "on");
  assert.equal(readCircuit(state).watts, 0);
  assert.equal(toggleCircuit(state, "main").breakerStates.kitchen, "tripped");
});

test("a PE leak trips only the bathroom RCD and records its line-neutral imbalance", () => {
  const running = toggleCircuit(createCircuit(), "washer");
  const tripped = readCircuit(leakWasher(running));
  assert.equal(tripped.breakerStates.bath, "tripped");
  assert.equal(tripped.tripReasons.bath, "rcd");
  assert.equal(tripped.powered.livingLight, true);
  assert.equal(tripped.powered.washer, false);
  assert.equal(tripped.bathAmps, 0);
  assert.equal(tripped.leakAmps, WASHER_LEAK_AMPS);
  assert.ok(tripped.leakAmps > RCD_THRESHOLD_AMPS);
  assert.equal(tripped.bathNeutralAmps, 500 / VOLTAGE);
  assert.equal(tripped.bathLineAmps, 500 / VOLTAGE + WASHER_LEAK_AMPS);
  assert.equal(toggleCircuit(tripped, "bath").breakerStates.bath, "tripped");
  const repaired = readCircuit(repairWasher(tripped));
  assert.equal(repaired.breakerStates.bath, "on");
  assert.equal(repaired.tripReasons.bath, undefined);
  assert.equal(repaired.leakAmps, 0);
  assert.equal(repaired.powered.washer, true);
  assert.equal(repaired.bathLineAmps, repaired.bathNeutralAmps);
});

test("a disconnected bathroom fault draws no leakage until the branch is energized again", () => {
  const state = leakWasher(toggleCircuit(createCircuit(), "bath"));
  assert.equal(state.breakerStates.bath, "off");
  assert.equal(state.leakAmps, 0);
  const tripped = readCircuit(toggleCircuit(state, "bath"));
  assert.equal(tripped.tripReasons.bath, "rcd");
  assert.equal(tripped.bathNeutralAmps, 0);
  assert.equal(tripped.bathLineAmps, WASHER_LEAK_AMPS);
});

test("lab challenge 1 distinguishes open, short, no control, and unsafe neutral switching", () => {
  assert.equal(evaluateLabChallenge(1, { connection: "open", switchLine: "L" }).status, "open");
  assert.equal(evaluateLabChallenge(1, { connection: "short", switchLine: "L" }).status, "short");
  assert.equal(evaluateLabChallenge(1, { connection: "closed", switchLine: "none" }).status, "needs-switch");
  const unsafe = evaluateLabChallenge(1, { connection: "closed", switchLine: "N" });
  assert.equal(unsafe.status, "hazard");
  assert.equal(unsafe.lampSocketLiveWhenOff, true);
  assert.equal(unsafe.lampOn, true);
  const safe = evaluateLabChallenge(1, { connection: "closed", switchLine: "L" });
  assert.equal(safe.status, "pass");
  assert.equal(safe.lampSocketLiveWhenOff, false);
});

test("lab challenge 2 distinguishes independent parallel lights from series and shared control", () => {
  const settings = { switchA: true, switchB: false };
  const parallel = evaluateLabChallenge(2, { topology: "parallel", ...settings });
  assert.deepEqual([parallel.status, parallel.lampA, parallel.lampB], ["pass", 1, 0]);
  const seriesOff = evaluateLabChallenge(2, { topology: "series", ...settings });
  assert.deepEqual([seriesOff.status, seriesOff.lampA, seriesOff.lampB], ["dependent", 0, 0]);
  const seriesOn = evaluateLabChallenge(2, { topology: "series", ...settings, switchB: true });
  assert.deepEqual([seriesOn.lampA, seriesOn.lampB], [0.25, 0.25]);
  const shared = evaluateLabChallenge(2, { topology: "shared", ...settings });
  assert.deepEqual([shared.status, shared.lampA, shared.lampB], ["dependent", 1, 1]);
});

test("lab challenge 3 checks each branch against its own rating", () => {
  const branches = { livingLight: "lighting", fan: "lighting", kettle: "lighting", oven: "lighting" };
  const overload = evaluateLabChallenge(3, { branches });
  assert.equal(overload.status, "overload");
  assert.equal(overload.lightingWatts, 3567);
  assert.equal(overload.lightingTripped, true);
  const balanced = evaluateLabChallenge(3, { branches: { ...branches, kettle: "kitchen", oven: "kitchen" } });
  assert.equal(balanced.status, "pass");
  assert.deepEqual([balanced.lightingWatts, balanced.kitchenWatts, balanced.kitchenTripped], [67, 3500, false]);
});
