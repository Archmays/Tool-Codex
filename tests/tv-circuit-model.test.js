import assert from "node:assert/strict";
import test from "node:test";
import {
  TV_QUIZ_QUESTIONS,
  applyTvAction,
  checkTvQuizAnswer,
  createTvState,
  deriveTvSnapshot,
  describeRgbMix,
} from "../games/structure-explorer/tv-circuit-model.ts";

const read = (overrides = {}) => deriveTvSnapshot({ ...createTvState(), ...overrides });
const rails = s => [s.rail220vActive, s.rail5vActive, s.rail12vActive, s.railBacklightActive, s.tconSignalActive];
const toggle = (state, field) => applyTvAction(state, { type: "toggle", field });

test("initial power, color settings and isolated active rails match the teaching model", () => {
  const snapshot = read();
  assert.deepEqual(rails(snapshot), [true, true, true, true, true]);
  assert.deepEqual([snapshot.red, snapshot.green, snapshot.blue, snapshot.muted, snapshot.volume], [85, 65, 25, false, 60]);
  assert.equal(snapshot.rgbMix.name, "暖黄光");
  assert.equal(snapshot.rgbMix.cssColor, "rgb(217, 166, 64)");
  assert.equal(snapshot.audioActive, true);
  assert.equal(snapshot.screenState, "normal-picture");
  assert.ok(snapshot.powerWatts >= 35 && snapshot.powerWatts <= 85);
});

test("either disconnected mains or a blown fuse stops all rails", () => {
  for (const fault of [{ wallPlugged: false }, { fuseIntact: false }]) {
    const snapshot = read(fault);
    assert.deepEqual(rails(snapshot), [false, false, false, false, false]);
    assert.deepEqual([snapshot.screenState, snapshot.powerWatts, snapshot.audioActive], ["off-no-power", 0, false]);
    assert.equal(snapshot.rgbMix.cssColor, "rgb(0, 0, 0)");
  }
});

test("standby keeps 5 V available and does not activate image, backlight or sound", () => {
  const snapshot = read({ powerOn: false, backlightCableConnected: false, tconCableConnected: false });
  assert.deepEqual(rails(snapshot), [true, true, false, false, false]);
  assert.deepEqual([snapshot.screenState, snapshot.powerWatts, snapshot.audioActive], ["standby", 0.5, false]);
  assert.equal(snapshot.rgbMix.name, "红灯待机");
});

test("a disconnected backlight darkens the screen without stopping the logic signal or sound", () => {
  const fault = { backlightCableConnected: false };
  const snapshot = read(fault);
  assert.deepEqual(rails(snapshot), [true, true, true, false, true]);
  assert.equal(snapshot.screenState, "dark-image-no-backlight");
  assert.equal(snapshot.rgbMix.cssColor, "rgb(0, 0, 0)");
  assert.equal(snapshot.audioActive, true);
  assert.equal(read({ ...fault, muted: true }).powerWatts, 14);
  assert.equal(read({ ...fault, volume: 100 }).powerWatts, 18);
});

test("a disconnected T-CON line leaves a steady white glow and independent working sound", () => {
  const snapshot = read({ tconCableConnected: false, red: 0, green: 0, blue: 0 });
  assert.deepEqual(rails(snapshot), [true, true, true, true, false]);
  assert.deepEqual([snapshot.screenState, snapshot.powerWatts, snapshot.audioActive], ["white-glow-no-image", 42, true]);
  assert.equal(snapshot.rgbMix.cssColor, "rgb(255, 255, 255)");
});

test("a silent speaker does not alter the picture or video signal", () => {
  for (const sound of [{ speakerCableConnected: false }, { muted: true }, { volume: 0 }]) {
    const snapshot = read(sound);
    assert.deepEqual([snapshot.screenState, snapshot.audioActive, snapshot.tconSignalActive], ["normal-picture", false, true]);
    assert.ok(read().powerWatts > snapshot.powerWatts);
  }
});

test("combined faults use the missing backlight for the visible screen and preserve independent clues", () => {
  const snapshot = read({ backlightCableConnected: false, tconCableConnected: false, speakerCableConnected: false });
  assert.equal(snapshot.screenState, "dark-image-no-backlight");
  assert.equal(snapshot.tconSignalActive, false);
  assert.equal(snapshot.audioActive, false);
  assert.equal(snapshot.powerWatts, 14);
});

test("black and white bracket the 35–85 W picture range, with gradual brightness and volume changes", () => {
  const dark = { red: 0, green: 0, blue: 0, volume: 0 };
  const bright = { red: 100, green: 100, blue: 100, volume: 100 };
  assert.equal(read(dark).powerWatts, 35);
  assert.equal(read(bright).powerWatts, 85);
  assert.ok(read({ ...dark, red: 50 }).powerWatts > read(dark).powerWatts);
  assert.ok(read({ ...bright, volume: 50 }).powerWatts < read(bright).powerWatts);
});

test("RGB additive mixtures name white, yellow, magenta, cyan and black", () => {
  for (const [r, g, b, name, color] of [
    [100, 100, 100, "明亮白光", "rgb(255, 255, 255)"],
    [85, 65, 25, "暖黄光", "rgb(217, 166, 64)"],
    [95, 20, 88, "品红紫", "rgb(242, 51, 224)"],
    [10, 88, 95, "青绿光", "rgb(26, 224, 242)"],
    [0, 0, 0, "深黑", "rgb(0, 0, 0)"],
  ]) {
    const mix = describeRgbMix(r, g, b, "normal-picture");
    assert.deepEqual([mix.red, mix.green, mix.blue, mix.name, mix.cssColor], [r, g, b, name, color]);
    assert.ok(mix.description.length > 10);
  }
});

test("actions are immutable, bounded and restore wiring without losing mix or volume preferences", () => {
  const initial = Object.freeze(createTvState());
  const absent = toggle(initial, "backlightCableConnected");
  const mute = toggle(absent, "muted");
  const volume = applyTvAction(mute, { type: "set-percent", field: "volume", value: -1 });
  const mixed = applyTvAction(volume, { type: "set-rgb", red: 130, green: Number.NaN, blue: 42 });
  const restored = applyTvAction(toggle(toggle(mixed, "fuseIntact"), "wallPlugged"), { type: "restore-wiring" });
  assert.deepEqual([restored.red, restored.green, restored.blue, restored.volume, restored.muted], [100, 65, 42, 0, true]);
  assert.equal(deriveTvSnapshot(restored).screenState, "normal-picture");
  assert.equal(initial.backlightCableConnected, true);
  assert.equal(initial.red, 85);
});

test("each judgment card accepts its correct choice and explains all other attempts", () => {
  assert.deepEqual(TV_QUIZ_QUESTIONS.map(q => q.answerId), ["standby-5v", "backlight-cable", "white"]);
  for (const question of TV_QUIZ_QUESTIONS) {
    for (const choice of question.choices) {
      const result = checkTvQuizAnswer(question.id, choice.id);
      assert.equal(result.correct, choice.id === question.answerId);
      assert.equal(result.message, question.explanation);
    }
  }
});
