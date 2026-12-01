import assert from "node:assert/strict";
import test from "node:test";
import {
  CAMERA_QUIZ_QUESTIONS,
  applyCameraAction,
  checkCameraQuizAnswer,
  createCameraState,
  deriveCameraSnapshot,
  restoreNormalCamera,
  snapBestFocus,
  triggerCapture,
} from "../games/structure-explorer/camera-optics-model.ts";

const read = deriveCameraSnapshot;
const withSettings = (overrides = {}) => read({ ...createCameraState(), ...overrides });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≈ ${expected}`);

test("the 100 cm default is sharply focused with balanced exposure and an inverted sensor image", () => {
  const normal = withSettings();
  assert.deepEqual(
    [normal.subjectDistanceCm, normal.apertureFStop, normal.shutterDenominator, normal.focalLengthMm],
    [100, 4, 125, 50],
  );
  near(normal.idealOffsetMm, 50 * 1000 / 950 - 50);
  near(normal.lensOffsetMm, normal.idealOffsetMm);
  assert.deepEqual([
    normal.imageInvertedOnSensor, normal.isInFocus, normal.exposureStatus, normal.lightPathActive,
    normal.exposureScore, normal.sensorLightPct, normal.defocusBlurPx, normal.motionBlurPx,
  ], [true, true, "balanced", true, 1, 50, 0, 0]);
  assert.ok(normal.imageMagnification < 0 && normal.imageMagnification > -1);
});

test("thin-lens focus moves farther forward for close subjects, and coefficients satisfy 1/f = 1/u + 1/v", () => {
  for (const [distance, ideal] of [[35, 8.333333333333336], [100, 2.6315789473684186], [200, 1.2820512820512846]]) {
    const camera = withSettings({ subjectDistanceCm: distance });
    near(camera.idealOffsetMm, ideal);
    near(1 / camera.focalLengthMm, 1 / (distance * 10) + 1 / camera.imageDistanceMm);
    near(camera.imageMagnification, -camera.imageDistanceMm / (distance * 10));
  }
});

test("manual defocus and auto focus preserve other settings and bound the focus blur", () => {
  const standard = createCameraState();
  const nearSubject = applyCameraAction(standard, { type: "set-distance", cm: 35 });
  const blurred = read(nearSubject);
  assert.equal(blurred.isInFocus, false);
  assert.ok(blurred.defocusBlurPx > 10);
  const focused = read(snapBestFocus(Object.freeze(nearSubject)));
  assert.equal(focused.isInFocus, true);
  assert.equal(focused.defocusBlurPx, 0);
  assert.equal(focused.subjectDistanceCm, 35);
  assert.equal(focused.apertureFStop, 4);
  assert.equal(standard.subjectDistanceCm, 100);

  const exact = focused.idealOffsetMm;
  assert.equal(read({ ...focused, lensOffsetMm: exact + 0.6 }).isInFocus, true);
  assert.equal(read({ ...focused, lensOffsetMm: exact + 0.61 }).isInFocus, false);
  assert.ok(withSettings({ lensOffsetMm: 18, subjectDistanceCm: 200, apertureFStop: 2 }).defocusBlurPx <= 34);
});

test("a smaller aperture gives deeper field limits and weaker defocus blur", () => {
  const small = withSettings({ apertureFStop: 8 });
  const wide = withSettings({ apertureFStop: 2 });
  assert.ok(small.depthOfFieldNearCm < wide.depthOfFieldNearCm && wide.depthOfFieldNearCm < 100);
  assert.ok(small.depthOfFieldFarCm > wide.depthOfFieldFarCm && wide.depthOfFieldFarCm > 100);
  assert.equal(withSettings({ lensOffsetMm: 0 }).depthOfFieldFarCm, null);
  assert.ok(withSettings({ apertureFStop: 8, lensOffsetMm: 4 }).defocusBlurPx <
    withSettings({ apertureFStop: 2, lensOffsetMm: 4 }).defocusBlurPx);
});

test("aperture area follows inverse f-number squared and exposure also follows shutter time", () => {
  const wide = withSettings({ apertureFStop: 2 });
  const middle = withSettings();
  const small = withSettings({ apertureFStop: 8 });
  near(wide.apertureArea / middle.apertureArea, 4);
  near(wide.apertureArea / small.apertureArea, 16);
  near(wide.exposureScore / middle.exposureScore, 4);
  near(withSettings({ shutterDenominator: 15 }).exposureScore / middle.exposureScore, 125 / 15);
  near(withSettings({ shutterDenominator: 1000 }).exposureScore / middle.exposureScore, 125 / 1000);
  assert.deepEqual([wide.apertureFraction, middle.apertureFraction, small.apertureFraction], [1, 0.5, 0.25]);
});

test("blanking the sensor takes precedence over ordinary exposure and leaves no light", () => {
  for (const [changes, status] of [
    [{ lensCapOn: true }, "cap-dark"],
    [{ shutterStuck: true }, "shutter-stuck"],
    [{ lensCapOn: true, shutterStuck: true }, "cap-dark"],
  ]) {
    const dark = withSettings({ apertureFStop: 2, shutterDenominator: 15, ...changes });
    assert.deepEqual([dark.exposureStatus, dark.sensorLightPct, dark.exposureScore, dark.lightPathActive], [status, 0, 0, false]);
  }
});

test("balanced, very dark and blown exposure have ordered sensor readings", () => {
  const dark = withSettings({ apertureFStop: 8, shutterDenominator: 1000 });
  const bright = withSettings({ apertureFStop: 2, shutterDenominator: 15 });
  assert.equal(dark.exposureStatus, "underexposed");
  assert.equal(bright.exposureStatus, "overexposed");
  assert.equal(withSettings({ apertureFStop: 2, shutterDenominator: 1000 }).exposureStatus, "balanced");
  assert.equal(withSettings({ apertureFStop: 8, shutterDenominator: 15 }).exposureStatus, "balanced");
  assert.ok(dark.sensorLightPct > 0 && dark.sensorLightPct < 5);
  assert.ok(bright.sensorLightPct > 95 && bright.sensorLightPct <= 100);
});

test("slower shutters leave a motion trace only when the subject moves", () => {
  const traces = [15, 125, 1000].map(shutterDenominator => withSettings({ shutterDenominator, subjectMoving: true }).motionBlurPx);
  assert.ok(traces[0] >= 10 && traces[0] > traces[1] && traces[1] > traces[2]);
  assert.equal(traces[2], 0);
  for (const shutterDenominator of [15, 125, 1000]) {
    assert.equal(withSettings({ shutterDenominator }).motionBlurPx, 0);
  }
});

test("slider actions clamp physical ranges and remain immutable", () => {
  const start = Object.freeze(createCameraState());
  const atNear = applyCameraAction(start, { type: "set-distance", cm: 3 });
  const atFar = applyCameraAction(atNear, { type: "set-distance", cm: 999 });
  assert.deepEqual([atNear.subjectDistanceCm, atFar.subjectDistanceCm, start.subjectDistanceCm], [35, 200, 100]);
  const zero = applyCameraAction(atFar, { type: "set-focus", mm: -1 });
  const end = applyCameraAction(zero, { type: "set-focus", mm: 21 });
  const invalid = applyCameraAction(end, { type: "set-focus", mm: Number.NaN });
  assert.deepEqual([zero.lensOffsetMm, end.lensOffsetMm, invalid.lensOffsetMm], [0, 18, 18]);
});

test("capture snapshots the current optics and counts dark attempts as observations", () => {
  const off = applyCameraAction(createCameraState(), { type: "fault", fault: "lens-cap" });
  assert.equal(off.lastCapture, null);
  const dark = triggerCapture(Object.freeze(off));
  assert.equal(dark.captureCount, 1);
  assert.deepEqual(dark.lastCapture, {
    number: 1, exposureStatus: "cap-dark", sensorLightPct: 0, isInFocus: true,
    defocusBlurPx: 0, motionBlurPx: 0, imageInvertedOnSensor: true,
  });
  const next = applyCameraAction(dark, { type: "toggle", field: "lensCapOn" });
  assert.equal(next.lastCapture, dark.lastCapture);
  const second = triggerCapture(next);
  assert.equal(second.captureCount, 2);
  assert.equal(second.lastCapture.exposureStatus, "balanced");
  assert.equal(second.lastCapture.number, 2);
});

test("one-click faults isolate their optical cause and restore restores ordinary settings", () => {
  const standard = createCameraState();
  const fault = key => read(applyCameraAction(standard, { type: "fault", fault: key }));
  assert.equal(fault("lens-cap").exposureStatus, "cap-dark");
  assert.equal(fault("shutter-stuck").exposureStatus, "shutter-stuck");
  assert.equal(fault("defocus").isInFocus, false);
  assert.equal(fault("defocus").exposureStatus, "balanced");
  assert.equal(fault("motion-blur").exposureStatus, "balanced");
  assert.ok(fault("motion-blur").motionBlurPx >= 10);
  assert.equal(fault("underexposed").exposureStatus, "underexposed");

  const recorded = triggerCapture(fault("lens-cap"));
  const restored = read(restoreNormalCamera(recorded));
  assert.deepEqual([restored.captureCount, restored.exposureStatus, restored.lastCapture.exposureStatus], [1, "balanced", "cap-dark"]);
  assert.deepEqual(restoreNormalCamera(), standard);
});

test("all three reasoning cards explain their answer for correct and incorrect guesses", () => {
  assert.deepEqual(CAMERA_QUIZ_QUESTIONS.map(question => question.answerId), ["crossing-rays", "fast-shutter", "bayer-filter"]);
  for (const question of CAMERA_QUIZ_QUESTIONS) {
    for (const choice of question.choices) {
      const result = checkCameraQuizAnswer(question.id, choice.id);
      assert.equal(result.correct, choice.id === question.answerId);
      assert.equal(result.message, question.explanation);
    }
  }
});
