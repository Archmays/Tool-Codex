export type CameraExposureStatus = "cap-dark" | "shutter-stuck" | "underexposed" | "balanced" | "overexposed";
export type CameraAperture = 2 | 4 | 8;
export type CameraShutter = 15 | 125 | 1000;
export type CameraToggleField = "lensCapOn" | "shutterStuck" | "subjectMoving";
export type CameraFault = "lens-cap" | "defocus" | "motion-blur" | "underexposed" | "shutter-stuck";

export interface CameraCapture {
  readonly number: number;
  readonly exposureStatus: CameraExposureStatus;
  readonly sensorLightPct: number;
  readonly isInFocus: boolean;
  readonly defocusBlurPx: number;
  readonly motionBlurPx: number;
  readonly imageInvertedOnSensor: true;
}

export interface CameraState {
  readonly lensCapOn: boolean;
  readonly shutterStuck: boolean;
  readonly subjectMoving: boolean;
  readonly subjectDistanceCm: number;
  readonly lensOffsetMm: number;
  readonly apertureFStop: CameraAperture;
  readonly shutterDenominator: CameraShutter;
  readonly focalLengthMm: 50;
  readonly captureCount: number;
  readonly lastCapture: CameraCapture | null;
}

export interface CameraSnapshot extends CameraState {
  readonly idealOffsetMm: number;
  readonly imageDistanceMm: number;
  readonly lensToSensorMm: number;
  readonly imageMagnification: number;
  readonly focusErrorMm: number;
  readonly isInFocus: boolean;
  readonly defocusBlurPx: number;
  readonly depthOfFieldNearCm: number;
  readonly depthOfFieldFarCm: number | null;
  readonly apertureDiameterMm: number;
  readonly apertureArea: number;
  readonly apertureFraction: number;
  readonly exposureTimeS: number;
  readonly exposureScore: number;
  readonly exposureStatus: CameraExposureStatus;
  readonly sensorLightPct: number;
  readonly imageInvertedOnSensor: true;
  readonly motionBlurPx: number;
  readonly lightPathActive: boolean;
}

export type CameraAction =
  | { type: "toggle"; field: CameraToggleField }
  | { type: "set-distance"; cm: number }
  | { type: "set-focus"; mm: number }
  | { type: "set-aperture"; fStop: CameraAperture }
  | { type: "set-shutter"; denominator: CameraShutter }
  | { type: "auto-focus" }
  | { type: "capture" }
  | { type: "restore" }
  | { type: "fault"; fault: CameraFault };

const FOCAL_LENGTH_MM = 50;
const DEFAULT_DISTANCE_CM = 100;
const MIN_DISTANCE_CM = 35;
const MAX_DISTANCE_CM = 200;
const MAX_OFFSET_MM = 18;
const ACCEPTABLE_SENSOR_CIRCLE_MM = 0.03;
const FOCUS_TOLERANCE_MM = 0.6;
const motionBlur = { 15: 14, 125: 2, 1000: 0 } as const;

function clamp(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

function imageDistance(subjectDistanceMm: number): number {
  return FOCAL_LENGTH_MM * subjectDistanceMm / (subjectDistanceMm - FOCAL_LENGTH_MM);
}

export function createCameraState(): CameraState {
  return {
    lensCapOn: false, shutterStuck: false, subjectMoving: false,
    subjectDistanceCm: DEFAULT_DISTANCE_CM,
    lensOffsetMm: imageDistance(DEFAULT_DISTANCE_CM * 10) - FOCAL_LENGTH_MM,
    apertureFStop: 4, shutterDenominator: 125, focalLengthMm: FOCAL_LENGTH_MM,
    captureCount: 0, lastCapture: null,
  };
}

export function deriveCameraSnapshot(state: CameraState): CameraSnapshot {
  const subjectDistanceCm = clamp(state.subjectDistanceCm, MIN_DISTANCE_CM, MAX_DISTANCE_CM, DEFAULT_DISTANCE_CM);
  const subjectDistanceMm = subjectDistanceCm * 10;
  const imageDistanceMm = imageDistance(subjectDistanceMm);
  const idealOffsetMm = imageDistanceMm - FOCAL_LENGTH_MM;
  const lensOffsetMm = clamp(state.lensOffsetMm, 0, MAX_OFFSET_MM, idealOffsetMm);
  const lensToSensorMm = FOCAL_LENGTH_MM + lensOffsetMm;
  const focusErrorMm = Math.abs(lensOffsetMm - idealOffsetMm);
  const apertureFStop = state.apertureFStop;
  const apertureDiameterMm = FOCAL_LENGTH_MM / apertureFStop;
  const apertureArea = Math.PI * (apertureDiameterMm / 2) ** 2;

  // The preview magnifies blur to make defocus visible. Physical depth of field
  // below uses the allowable diameter of a blur circle on the sensor itself.
  const defocusBlurPx = Math.min(34, 2.4 * focusErrorMm * (4 / apertureFStop));
  const focusDioptersPerMm = lensOffsetMm / (FOCAL_LENGTH_MM * lensToSensorMm);
  const blurTolerancePerMm = ACCEPTABLE_SENSOR_CIRCLE_MM / (apertureDiameterMm * lensToSensorMm);
  const farDioptersPerMm = focusDioptersPerMm - blurTolerancePerMm;
  const exposureTimeS = 1 / state.shutterDenominator;
  const lightPathActive = !state.lensCapOn && !state.shutterStuck;
  // Relative to f/4 at 1/125 s in the model's fixed light.
  const exposureScore = lightPathActive ? (4 / apertureFStop) ** 2 * (125 * exposureTimeS) : 0;

  let exposureStatus: CameraExposureStatus = "balanced";
  if (state.lensCapOn) exposureStatus = "cap-dark";
  else if (state.shutterStuck) exposureStatus = "shutter-stuck";
  else if (exposureScore < 0.5) exposureStatus = "underexposed";
  else if (exposureScore > 2.2) exposureStatus = "overexposed";

  return {
    ...state, subjectDistanceCm, lensOffsetMm, focalLengthMm: FOCAL_LENGTH_MM,
    idealOffsetMm, imageDistanceMm, lensToSensorMm, imageMagnification: -imageDistanceMm / subjectDistanceMm,
    focusErrorMm, isInFocus: focusErrorMm <= FOCUS_TOLERANCE_MM + 1e-9, defocusBlurPx,
    depthOfFieldNearCm: 0.1 / (focusDioptersPerMm + blurTolerancePerMm),
    depthOfFieldFarCm: farDioptersPerMm > 0 ? 0.1 / farDioptersPerMm : null,
    apertureDiameterMm, apertureArea, apertureFraction: 2 / apertureFStop, exposureTimeS, exposureScore, exposureStatus,
    sensorLightPct: 100 * exposureScore / (1 + exposureScore),
    imageInvertedOnSensor: true, motionBlurPx: state.subjectMoving ? motionBlur[state.shutterDenominator] : 0,
    lightPathActive,
  };
}

export function snapBestFocus(state: CameraState): CameraState {
  const subjectDistanceCm = clamp(state.subjectDistanceCm, MIN_DISTANCE_CM, MAX_DISTANCE_CM, DEFAULT_DISTANCE_CM);
  return { ...state, subjectDistanceCm, lensOffsetMm: imageDistance(subjectDistanceCm * 10) - FOCAL_LENGTH_MM };
}

export function triggerCapture(state: CameraState): CameraState {
  const {
    exposureStatus, sensorLightPct, isInFocus, defocusBlurPx, motionBlurPx, imageInvertedOnSensor,
  } = deriveCameraSnapshot(state);
  const captureCount = state.captureCount + 1;
  return {
    ...state, captureCount, lastCapture: {
      number: captureCount, exposureStatus, sensorLightPct, isInFocus, defocusBlurPx, motionBlurPx, imageInvertedOnSensor,
    },
  };
}

export function restoreNormalCamera(state?: CameraState): CameraState {
  const normal = createCameraState();
  return state ? { ...normal, captureCount: state.captureCount, lastCapture: state.lastCapture } : normal;
}

function simulateFault(state: CameraState, fault: CameraFault): CameraState {
  const normal = restoreNormalCamera(state);
  switch (fault) {
    case "lens-cap": return { ...normal, lensCapOn: true };
    case "shutter-stuck": return { ...normal, shutterStuck: true };
    case "defocus": return { ...normal, subjectDistanceCm: MIN_DISTANCE_CM };
    case "motion-blur": return { ...normal, subjectMoving: true, shutterDenominator: 15, apertureFStop: 8 };
    case "underexposed": return { ...normal, shutterDenominator: 1000, apertureFStop: 8 };
  }
}

export function applyCameraAction(state: CameraState, action: CameraAction): CameraState {
  switch (action.type) {
    case "toggle": return { ...state, [action.field]: !state[action.field] };
    case "set-distance":
      return { ...state, subjectDistanceCm: clamp(action.cm, MIN_DISTANCE_CM, MAX_DISTANCE_CM, state.subjectDistanceCm) };
    case "set-focus": return { ...state, lensOffsetMm: clamp(action.mm, 0, MAX_OFFSET_MM, state.lensOffsetMm) };
    case "set-aperture": return { ...state, apertureFStop: action.fStop };
    case "set-shutter": return { ...state, shutterDenominator: action.denominator };
    case "auto-focus": return snapBestFocus(state);
    case "capture": return triggerCapture(state);
    case "restore": return restoreNormalCamera(state);
    case "fault": return simulateFault(state, action.fault);
  }
}

export type CameraQuizQuestionId = 1 | 2 | 3;
interface CameraQuizQuestion {
  readonly id: CameraQuizQuestionId;
  readonly prompt: string;
  readonly choices: readonly { readonly id: string; readonly label: string }[];
  readonly answerId: string;
  readonly explanation: string;
}

export const CAMERA_QUIZ_QUESTIONS: readonly CameraQuizQuestion[] = [
  {
    id: 1,
    prompt: "为什么感光芯片上的图像是倒立的？",
    choices: [
      { id: "crossing-rays", label: "透镜让光线交叉" },
      { id: "screen-rotation", label: "屏幕转动芯片" },
      { id: "mirror", label: "镜头里有平面镜" },
    ],
    answerId: "crossing-rays",
    explanation: "光线穿过凸透镜后交叉。树梢的光落在芯片下方，树根的光落在上方。",
  },
  {
    id: 2,
    prompt: "拍奔跑的小狗，怎样减少拖影？",
    choices: [
      { id: "slow-shutter", label: "把快门开得更久" },
      { id: "fast-shutter", label: "用更短的快门时间" },
      { id: "lens-cap", label: "先盖上镜头盖" },
    ],
    answerId: "fast-shutter",
    explanation: "快门开得越短，小狗在曝光时移动得越少，毛发和轮廓就更清楚。",
  },
  {
    id: 3,
    prompt: "硅芯片怎样辨认照片里的颜色？",
    choices: [
      { id: "count-alone", label: "只数光就够了" },
      { id: "shutter-color", label: "靠快门帘染色" },
      { id: "bayer-filter", label: "靠红绿蓝滤色网" },
    ],
    answerId: "bayer-filter",
    explanation: "红、绿、蓝滤色片各自让一部分光通过。芯片记录亮度，处理器再合成彩色图像。",
  },
];

export function checkCameraQuizAnswer(questionId: CameraQuizQuestionId, choiceId: string): { correct: boolean; message: string } {
  const question = CAMERA_QUIZ_QUESTIONS.find(candidate => candidate.id === questionId);
  if (!question) return { correct: false, message: "请选择一道题。" };
  return { correct: question.answerId === choiceId, message: question.explanation };
}
