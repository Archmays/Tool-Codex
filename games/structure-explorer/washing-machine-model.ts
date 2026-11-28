export type WashingStage =
  | "ready" | "filling" | "washing" | "draining" | "spinning"
  | "door-locked-hold" | "drain-blocked" | "imbalance-limit" | "no-water" | "power-off";

type WashingCycleStage = "ready" | "filling" | "washing" | "draining" | "spinning";
export type WashingFault = Exclude<WashingStage, WashingCycleStage>;
export type WashingToggleField = "tapOpen" | "drainClear" | "balancedLoad" | "powerPlugged" | "warmWash";

export interface WashingState {
  readonly powerPlugged: boolean;
  readonly tapOpen: boolean;
  readonly drainClear: boolean;
  readonly balancedLoad: boolean;
  readonly warmWash: boolean;
  readonly waterLevelPct: number;
  readonly clothesMoisturePct: number;
  readonly drumRpm: number;
  readonly cycleStage: WashingCycleStage;
  readonly stageElapsedS: number;
  readonly waterWaitS: number;
  readonly doorAttempted: boolean;
}

export interface WashingSnapshot extends WashingState {
  readonly stage: WashingStage;
  readonly airTubePressureKpa: number;
  readonly doorLocked: boolean;
  readonly remainingWaterPct: number;
  readonly washTempC: 20 | 40;
  readonly powerWatts: number;
  readonly drumDirection: -1 | 0 | 1;
  readonly inletActive: boolean;
  readonly pumpActive: boolean;
  readonly spinActive: boolean;
  readonly flowActive: boolean;
  readonly canStart: boolean;
  readonly canAdvance: boolean;
  readonly canOpenDoor: boolean;
}

export type WashingAction =
  | { type: "start" }
  | { type: "step"; seconds: number }
  | { type: "open-door" }
  | { type: "toggle"; field: WashingToggleField }
  | { type: "fault"; fault: WashingFault }
  | { type: "restore" };

const FILL_TARGET_PCT = 75;
const DOOR_WATER_LIMIT_PCT = 8;
const WET_MOISTURE_PCT = 85;
const SPUN_MOISTURE_PCT = 18;
const FILL_RATE = FILL_TARGET_PCT / 6;
const DRAIN_RATE = FILL_TARGET_PCT / 4;
const WASH_SECONDS = 8;
const SPIN_SECONDS = 6;
const WATER_TIMEOUT_SECONDS = 2;
const EPSILON = 1e-9;

export function createWashingState(): WashingState {
  return {
    powerPlugged: true, tapOpen: true, drainClear: true, balancedLoad: true, warmWash: false,
    waterLevelPct: 0, clothesMoisturePct: 0, drumRpm: 0, cycleStage: "ready",
    stageElapsedS: 0, waterWaitS: 0, doorAttempted: false,
  };
}

function washDirection(elapsed: number): -1 | 0 | 1 {
  if (elapsed < 3) return 1;
  if (elapsed >= 4 && elapsed < 7) return -1;
  return 0;
}

function cycleRpm(state: WashingState): number {
  if (!state.powerPlugged) return 0;
  if (state.cycleStage === "washing") return washDirection(state.stageElapsedS) === 0 ? 0 : 45;
  if (state.cycleStage !== "spinning" || !state.drainClear || state.waterLevelPct > EPSILON) return 0;
  return state.balancedLoad ? 1000 : 90;
}

function updateCycle(state: WashingState, changes: Partial<WashingState>): WashingState {
  const next = { ...state, ...changes };
  return { ...next, drumRpm: cycleRpm(next) };
}

function beginStage(state: WashingState, cycleStage: WashingCycleStage, changes: Partial<WashingState> = {}): WashingState {
  return updateCycle(state, { ...changes, cycleStage, stageElapsedS: 0, waterWaitS: 0, doorAttempted: false });
}

export function deriveWashingSnapshot(state: WashingState): WashingSnapshot {
  const { powerPlugged, cycleStage, drainClear, tapOpen, balancedLoad, warmWash } = state;
  const waterLevelPct = Math.max(0, Math.min(100, state.waterLevelPct));
  const clothesMoisturePct = Math.max(0, Math.min(100, state.clothesMoisturePct));
  const spinStage = cycleStage === "spinning";
  const drainBlocked = !drainClear && (cycleStage === "draining" || spinStage);
  const noWater = cycleStage === "filling" && !tapOpen && state.waterWaitS >= WATER_TIMEOUT_SECONDS;
  const imbalance = spinStage && !balancedLoad;
  const drumRpm = !powerPlugged || (spinStage && (drainBlocked || waterLevelPct > EPSILON))
    ? 0 : imbalance ? Math.min(90, state.drumRpm) : state.drumRpm;
  const drumDirection = drumRpm === 0 ? 0 : cycleStage === "washing" ? washDirection(state.stageElapsedS) : 1;
  const remainingHazard = waterLevelPct > DOOR_WATER_LIMIT_PCT || drumRpm > 0;
  const doorLocked = remainingHazard || (powerPlugged && cycleStage !== "ready" && !noWater);
  const inletActive = powerPlugged && cycleStage === "filling" && tapOpen && waterLevelPct < FILL_TARGET_PCT;
  const spinActive = powerPlugged && spinStage && drumRpm === 1000;
  const pumpActive = powerPlugged && drainClear &&
    ((cycleStage === "draining" && waterLevelPct > EPSILON) || spinActive);

  let stage: WashingStage = cycleStage;
  if (!powerPlugged) stage = "power-off";
  else if (drainBlocked) stage = "drain-blocked";
  else if (noWater) stage = "no-water";
  else if (imbalance) stage = "imbalance-limit";
  if (powerPlugged && doorLocked && state.doorAttempted) stage = "door-locked-hold";

  let powerWatts = 0;
  if (powerPlugged) {
    if (cycleStage === "washing") powerWatts = warmWash ? 1600 : 125;
    else if (spinActive) powerWatts = 420;
    else if (drumRpm === 90) powerWatts = 160;
    else if (pumpActive) powerWatts = 105;
    else if (cycleStage === "filling" && !noWater) powerWatts = 75;
    else powerWatts = 2;
  }

  return {
    ...state, waterLevelPct, clothesMoisturePct, stage, drumRpm, drumDirection,
    airTubePressureKpa: Number((101.3 + waterLevelPct * 0.042).toFixed(2)),
    doorLocked, remainingWaterPct: clothesMoisturePct, washTempC: warmWash ? 40 : 20, powerWatts,
    inletActive, pumpActive, spinActive, flowActive: inletActive || pumpActive,
    canStart: powerPlugged && cycleStage === "ready" && !remainingHazard,
    canAdvance: powerPlugged && cycleStage !== "ready" && !drainBlocked && !noWater && !imbalance,
    canOpenDoor: !doorLocked,
  };
}

export function startCycle(state: WashingState): WashingState {
  if (!deriveWashingSnapshot(state).canStart) return state;
  return beginStage(state, "filling");
}

export function attemptWashingDoor(state: WashingState): WashingState {
  if (!deriveWashingSnapshot(state).doorLocked) return state;
  return { ...state, doorAttempted: true };
}

function showFault(state: WashingState, fault: WashingFault): WashingState {
  const demo = { ...createWashingState(), warmWash: state.warmWash };
  switch (fault) {
    case "door-locked-hold":
      return attemptWashingDoor(updateCycle(demo, {
        cycleStage: "washing", stageElapsedS: 3.5, waterLevelPct: FILL_TARGET_PCT, clothesMoisturePct: WET_MOISTURE_PCT,
      }));
    case "drain-blocked":
      return beginStage(demo, "draining", {
        drainClear: false, waterLevelPct: FILL_TARGET_PCT, clothesMoisturePct: WET_MOISTURE_PCT,
      });
    case "imbalance-limit":
      return beginStage(demo, "spinning", { balancedLoad: false, clothesMoisturePct: WET_MOISTURE_PCT });
    case "no-water":
      return updateCycle(demo, { cycleStage: "filling", tapOpen: false, waterWaitS: WATER_TIMEOUT_SECONDS });
    case "power-off":
      return updateCycle(state, { powerPlugged: false, doorAttempted: false });
  }
}

export function applyWashingAction(state: WashingState, action: WashingAction): WashingState {
  switch (action.type) {
    case "start": return startCycle(state);
    case "step": return stepWashingCycle(state, action.seconds);
    case "open-door": return attemptWashingDoor(state);
    case "toggle":
      return updateCycle(state, {
        [action.field]: !state[action.field],
        doorAttempted: false,
        waterWaitS: action.field === "tapOpen" ? 0 : state.waterWaitS,
      });
    case "fault": return showFault(state, action.fault);
    case "restore": return { ...createWashingState(), warmWash: state.warmWash };
  }
}

export function stepWashingCycle(initial: WashingState, dtSeconds: number): WashingState {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || !initial.powerPlugged || initial.cycleStage === "ready") return initial;

  let state = initial.doorAttempted ? { ...initial, doorAttempted: false } : initial;
  let remaining = dtSeconds;

  while (remaining > EPSILON) {
    switch (state.cycleStage) {
      case "ready":
        return state;
      case "filling": {
        if (!state.tapOpen) {
          const wait = Math.min(WATER_TIMEOUT_SECONDS, state.waterWaitS + remaining);
          return wait === state.waterWaitS ? state : { ...state, waterWaitS: wait };
        }

        const untilFull = Math.max(0, (FILL_TARGET_PCT - state.waterLevelPct) / FILL_RATE);
        const elapsed = Math.min(remaining, untilFull);
        const waterLevelPct = Math.min(FILL_TARGET_PCT, state.waterLevelPct + elapsed * FILL_RATE);
        const clothesMoisturePct = Math.max(state.clothesMoisturePct, 50 * waterLevelPct / FILL_TARGET_PCT);
        state = remaining + EPSILON >= untilFull
          ? beginStage(state, "washing", { waterLevelPct: FILL_TARGET_PCT, clothesMoisturePct })
          : updateCycle(state, { waterLevelPct, clothesMoisturePct, stageElapsedS: state.stageElapsedS + elapsed });
        remaining -= elapsed;
        break;
      }
      case "washing": {
        const untilWashed = Math.max(0, WASH_SECONDS - state.stageElapsedS);
        const elapsed = Math.min(remaining, untilWashed);
        const stageElapsedS = state.stageElapsedS + elapsed;
        const clothesMoisturePct = Math.max(state.clothesMoisturePct,
          50 + (WET_MOISTURE_PCT - 50) * stageElapsedS / WASH_SECONDS);
        state = remaining + EPSILON >= untilWashed
          ? beginStage(state, "draining", { clothesMoisturePct: WET_MOISTURE_PCT })
          : updateCycle(state, { stageElapsedS, clothesMoisturePct });
        remaining -= elapsed;
        break;
      }
      case "draining": {
        if (!state.drainClear) return state;
        const untilEmpty = Math.max(0, state.waterLevelPct / DRAIN_RATE);
        const elapsed = Math.min(remaining, untilEmpty);
        state = remaining + EPSILON >= untilEmpty
          ? beginStage(state, "spinning", { waterLevelPct: 0 })
          : updateCycle(state, {
            waterLevelPct: Math.max(0, state.waterLevelPct - elapsed * DRAIN_RATE), stageElapsedS: state.stageElapsedS + elapsed,
          });
        remaining -= elapsed;
        break;
      }
      case "spinning": {
        if (!state.drainClear || !state.balancedLoad || state.waterLevelPct > EPSILON) return state;
        const untilDry = Math.max(0, SPIN_SECONDS - state.stageElapsedS);
        const elapsed = Math.min(remaining, untilDry);
        const stageElapsedS = state.stageElapsedS + elapsed;
        const clothesMoisturePct = Math.min(state.clothesMoisturePct,
          WET_MOISTURE_PCT - (WET_MOISTURE_PCT - SPUN_MOISTURE_PCT) * stageElapsedS / SPIN_SECONDS);
        state = remaining + EPSILON >= untilDry
          ? beginStage(state, "ready", { clothesMoisturePct: Math.min(state.clothesMoisturePct, SPUN_MOISTURE_PCT) })
          : updateCycle(state, { stageElapsedS, clothesMoisturePct });
        remaining -= elapsed;
        break;
      }
    }
  }
  return state;
}

export type WashingQuizQuestionId = 1 | 2 | 3;

interface WashingQuizQuestion {
  readonly id: WashingQuizQuestionId;
  readonly prompt: string;
  readonly choices: readonly { readonly id: string; readonly label: string }[];
  readonly answerId: string;
  readonly explanation: string;
}

export const WASHING_QUIZ_QUESTIONS: readonly WashingQuizQuestion[] = [
  {
    id: 1,
    prompt: "电路不碰水，进水阀怎么知道该关？",
    choices: [
      { id: "water-timer", label: "数进水的秒数" },
      { id: "air-pressure", label: "感测气管压力" },
      { id: "drum-speed", label: "数滚筒的转数" },
    ],
    answerId: "air-pressure",
    explanation: "水位升高，气管里的空气受到挤压。压力达到设定值，进水阀就会关闭。",
  },
  {
    id: 2,
    prompt: "滚筒旁为什么装着很重的水泥块？",
    choices: [
      { id: "counterweights", label: "让外筒更稳" },
      { id: "water-heater", label: "让洗衣水变热" },
      { id: "add-water", label: "让滚筒多装水" },
    ],
    answerId: "counterweights",
    explanation: "增加外筒的重量，再用弹簧和减震器缓冲，甩干时就不容易晃动。",
  },
  {
    id: 3,
    prompt: "洗衣机里还有水，为什么拉不开门？",
    choices: [
      { id: "strong-handle", label: "把手需要更大力" },
      { id: "dry-clothes", label: "衣服没完全干" },
      { id: "safety-lock", label: "安全门锁卡住了" },
    ],
    answerId: "safety-lock",
    explanation: "筒里有水或还在转，安全门锁会挡住开门动作。等水排完、内筒停稳才能开。",
  },
];

export function checkWashingQuizAnswer(questionId: WashingQuizQuestionId, choiceId: string): { correct: boolean; message: string } {
  const question = WASHING_QUIZ_QUESTIONS.find(candidate => candidate.id === questionId);
  if (!question) return { correct: false, message: "请选择一道题。" };
  return { correct: question.answerId === choiceId, message: question.explanation };
}
