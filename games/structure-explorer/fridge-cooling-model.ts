export type FridgeOperatingState =
  | "power-off-warming" | "standby-reached" | "normal-cooling"
  | "heavy-heat-load" | "door-open-leak" | "rear-blocked-overheat";

export type FridgeTargetLevel = 1 | 2 | 3;
export interface FridgeState {
  readonly plugged: boolean;
  readonly compressorRunning: boolean;
  readonly doorClosed: boolean;
  readonly rearClear: boolean;
  readonly warmSoupLoaded: boolean;
  readonly targetLevel: FridgeTargetLevel;
  readonly fridgeTempC: number;
  readonly freezerTempC: number;
  readonly roomTempC: number;
}

export type FridgeCycleStation = "evaporator" | "compressor" | "condenser" | "capillary";

export interface FridgeSnapshot extends FridgeState {
  readonly operatingState: FridgeOperatingState;
  readonly coolingActive: boolean;
  readonly targetFridgeC: number;
  readonly targetFreezerC: number;
  readonly rearCoilTempC: number;
  readonly heatMovedW: number;
  readonly compressorWorkW: number;
  readonly rearRejectedW: number;
  readonly powerWatts: number;
  readonly cop: number;
  readonly cycleStations: Readonly<Record<FridgeCycleStation, { readonly tempC: number; readonly phaseChange: string }>>;
}

export type FridgeToggleField = "plugged" | "compressorRunning" | "doorClosed" | "rearClear" | "warmSoupLoaded";
export type FridgeAction =
  | { type: "toggle"; field: FridgeToggleField }
  | { type: "set-level"; level: FridgeTargetLevel }
  | { type: "restore" }
  | { type: "step"; seconds: number };

const levels = {
  1: { fridge: 6, freezer: -16, fridgeRate: 0.00165, freezerRate: 0.00145, work: 42, cop: 2.4, rearRise: 15 },
  2: { fridge: 4, freezer: -18, fridgeRate: 0.00215, freezerRate: 0.0019, work: 75, cop: 2.13, rearRise: 17 },
  3: { fridge: 2, freezer: -20, fridgeRate: 0.00265, freezerRate: 0.0023, work: 88, cop: 1.9, rearRise: 21 },
} as const;

const fridgeBand = 0.9;
const freezerBand = 1.2;
const fridgeHoldTime = 36_000;
const freezerHoldTime = 54_000;

export function createFridgeState(): FridgeState {
  return {
    plugged: true, compressorRunning: true, doorClosed: true, rearClear: true, warmSoupLoaded: false,
    targetLevel: 2, fridgeTempC: 6.5, freezerTempC: -16, roomTempC: 25,
  };
}

function hasExtraLoad(state: FridgeState): boolean {
  return !state.doorClosed || !state.rearClear || state.warmSoupLoaded;
}

function thermostat(state: FridgeState): boolean {
  if (!state.plugged) return false;
  if (hasExtraLoad(state)) return true;
  const target = levels[state.targetLevel];
  if (state.fridgeTempC <= target.fridge && state.freezerTempC <= target.freezer) return false;
  return state.compressorRunning ||
    state.fridgeTempC >= target.fridge + fridgeBand || state.freezerTempC >= target.freezer + freezerBand;
}

export function applyFridgeAction(state: FridgeState, action: FridgeAction): FridgeState {
  if (action.type === "step") return stepFridgeThermal(state, action.seconds);

  let next: FridgeState;
  switch (action.type) {
    case "toggle": {
      next = { ...state, [action.field]: !state[action.field] };
      if (action.field === "compressorRunning") {
        return { ...next, compressorRunning: next.plugged && next.compressorRunning };
      }
      break;
    }
    case "set-level": next = { ...state, targetLevel: action.level }; break;
    case "restore": next = { ...state, plugged: true, doorClosed: true, rearClear: true, warmSoupLoaded: false }; break;
  }
  return { ...next, compressorRunning: thermostat(next) };
}

export function deriveFridgeSnapshot(state: FridgeState): FridgeSnapshot {
  const target = levels[state.targetLevel];
  const coolingActive = state.plugged && state.compressorRunning;
  let operatingState: FridgeOperatingState = "normal-cooling";
  if (!state.plugged) operatingState = "power-off-warming";
  else if (!state.compressorRunning) operatingState = "standby-reached";
  else if (!state.rearClear) operatingState = "rear-blocked-overheat";
  else if (!state.doorClosed) operatingState = "door-open-leak";
  else if (state.warmSoupLoaded) operatingState = "heavy-heat-load";

  let compressorWorkW = 0;
  let heatMovedW = 0;
  let powerWatts = state.plugged ? 4 : 0;
  let rearCoilTempC = state.roomTempC;
  if (coolingActive) {
    compressorWorkW = Math.min(115, (state.warmSoupLoaded ? 115 : target.work) +
      (state.doorClosed ? 0 : 11) + (state.rearClear ? 0 : 20));
    heatMovedW = Math.round(compressorWorkW * (state.rearClear ? target.cop : 0.62));
    powerWatts = Math.max(65, Math.min(145, compressorWorkW + (state.warmSoupLoaded ? 30 : 18)));
    rearCoilTempC += (state.rearClear ? target.rearRise : 30 + 2 * state.targetLevel) +
      (state.warmSoupLoaded ? 3 : 0);
  }

  return {
    ...state, operatingState, coolingActive, targetFridgeC: target.fridge, targetFreezerC: target.freezer,
    rearCoilTempC, heatMovedW, compressorWorkW, rearRejectedW: heatMovedW + compressorWorkW, powerWatts,
    cop: compressorWorkW ? heatMovedW / compressorWorkW : 0,
    cycleStations: {
      evaporator: { tempC: coolingActive ? target.freezer - 4 : state.freezerTempC, phaseChange: "低压制冷剂蒸发吸热，液态变成气态" },
      compressor: { tempC: coolingActive ? rearCoilTempC + 23 : state.roomTempC, phaseChange: "低压气体被压缩，成为高温高压气体" },
      condenser: { tempC: rearCoilTempC, phaseChange: "高温制冷剂散热冷凝，气态变成液态" },
      capillary: { tempC: coolingActive ? target.freezer - 5 : state.freezerTempC, phaseChange: "节流后压力和温度下降，部分液体闪蒸" },
    },
  };
}

function relax(current: number, equilibrium: number, seconds: number, timeConstant: number): number {
  return equilibrium + (current - equilibrium) * Math.exp(-seconds / timeConstant);
}

function timeToWarm(current: number, limit: number, room: number, timeConstant: number): number {
  if (current >= limit) return 0;
  if (room <= limit) return Infinity;
  return -timeConstant * Math.log((room - limit) / (room - current));
}

function timeToStart(fridge: number, freezer: number, room: number, level: FridgeTargetLevel): number {
  const target = levels[level];
  return Math.min(
    timeToWarm(fridge, target.fridge + fridgeBand, room, fridgeHoldTime),
    timeToWarm(freezer, target.freezer + freezerBand, room, freezerHoldTime),
  );
}

function cool(current: number, target: number, rate: number, duration: number): number {
  return current <= target ? current : Math.max(target, current - rate * duration);
}

function stepThermostat(state: FridgeState, seconds: number): FridgeState {
  const { roomTempC, targetLevel } = state;
  const target = levels[targetLevel];
  let { fridgeTempC, freezerTempC, compressorRunning } = state;
  let remaining = seconds;

  while (remaining > 0) {
    if (compressorRunning) {
      const finishIn = Math.max(0,
        (fridgeTempC - target.fridge) / target.fridgeRate,
        (freezerTempC - target.freezer) / target.freezerRate);
      const coolingTime = Math.min(remaining, finishIn);
      fridgeTempC = cool(fridgeTempC, target.fridge, target.fridgeRate, coolingTime);
      freezerTempC = cool(freezerTempC, target.freezer, target.freezerRate, coolingTime);
      if (remaining >= finishIn) {
        fridgeTempC = Math.min(fridgeTempC, target.fridge);
        freezerTempC = Math.min(freezerTempC, target.freezer);
        compressorRunning = false;
      }
      remaining -= coolingTime;
    } else {
      const wakeIn = timeToStart(fridgeTempC, freezerTempC, roomTempC, targetLevel);

      // At both setpoints the same cooling cycle repeats, so long intervals can skip whole cycles.
      if (fridgeTempC === target.fridge && freezerTempC === target.freezer && wakeIn < remaining) {
        const fridgeAtWake = relax(fridgeTempC, roomTempC, wakeIn, fridgeHoldTime);
        const freezerAtWake = relax(freezerTempC, roomTempC, wakeIn, freezerHoldTime);
        const cycle = wakeIn + Math.max(
          (fridgeAtWake - target.fridge) / target.fridgeRate,
          (freezerAtWake - target.freezer) / target.freezerRate);
        remaining %= cycle;
        if (remaining === 0) break;
      }

      const holdingTime = Math.min(remaining, wakeIn);
      fridgeTempC = relax(fridgeTempC, roomTempC, holdingTime, fridgeHoldTime);
      freezerTempC = relax(freezerTempC, roomTempC, holdingTime, freezerHoldTime);
      compressorRunning = remaining >= wakeIn;
      remaining -= holdingTime;
    }
  }
  return { ...state, fridgeTempC, freezerTempC, compressorRunning };
}

export function stepFridgeThermal(state: FridgeState, dtSeconds: number): FridgeState {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return state;
  const { fridgeTempC, freezerTempC, roomTempC, doorClosed } = state;
  if (!state.plugged) {
    return {
      ...state, compressorRunning: false,
      fridgeTempC: relax(fridgeTempC, roomTempC, dtSeconds, doorClosed ? 21_600 : 3_600),
      freezerTempC: relax(freezerTempC, roomTempC, dtSeconds, doorClosed ? 32_400 : 6_480),
    };
  }
  if (!hasExtraLoad(state)) return stepThermostat(state, dtSeconds);

  // Faults change the balance between the heat entering each compartment and heat the cycle can move.
  const target = levels[state.targetLevel];
  const fridgeRise = (doorClosed ? 0 : 14) + (state.rearClear ? 0 : 8) + (state.warmSoupLoaded ? 5 : 0);
  const freezerRise = (doorClosed ? 0 : 14) + (state.rearClear ? 0 : 9) + (state.warmSoupLoaded ? 3 : 0);
  return {
    ...state, compressorRunning: true,
    fridgeTempC: relax(fridgeTempC, Math.min(roomTempC, target.fridge + fridgeRise), dtSeconds, 2_800),
    freezerTempC: relax(freezerTempC, Math.min(roomTempC, target.freezer + freezerRise), dtSeconds, 4_400),
  };
}

export type FridgeQuizQuestionId = 1 | 2 | 3;
interface FridgeQuizQuestion {
  readonly id: FridgeQuizQuestionId;
  readonly prompt: string;
  readonly choices: readonly { readonly id: string; readonly label: string }[];
  readonly answerId: string;
  readonly explanation: string;
}

export const FRIDGE_QUIZ_QUESTIONS: readonly FridgeQuizQuestion[] = [
  {
    id: 1,
    prompt: "敞开冰箱门，房间会怎样？",
    choices: [
      { id: "cools-room", label: "房间会变凉" },
      { id: "adds-heat", label: "房间会更暖" },
      { id: "no-change", label: "房温一直不变" },
    ],
    answerId: "adds-heat",
    explanation: "热量搬了一圈仍回到屋里，压缩机用电还加了一份热。",
  },
  {
    id: 2,
    prompt: "热汤刚入箱，冰箱要做什么？",
    choices: [
      { id: "less-work", label: "少搬一点热" },
      { id: "stops", label: "马上停下来" },
      { id: "extra-heat", label: "多搬走一份热" },
    ],
    answerId: "extra-heat",
    explanation: "热汤带进大量热量。压缩机要多花力气，旁边的食物也会变暖。",
  },
  {
    id: 3,
    prompt: "为什么冰箱背后要留空？",
    choices: [
      { id: "airflow", label: "让空气带走热" },
      { id: "hold-cold", label: "把冷气留后面" },
      { id: "cool-the-wall", label: "给墙壁降温" },
    ],
    answerId: "airflow",
    explanation: "留缝让空气流通，把后背管路放出的热带进房间。",
  },
];

export function checkFridgeQuizAnswer(questionId: FridgeQuizQuestionId, choiceId: string): { correct: boolean; message: string } {
  const question = FRIDGE_QUIZ_QUESTIONS.find(candidate => candidate.id === questionId);
  if (!question) return { correct: false, message: "请选择一道题。" };
  return { correct: question.answerId === choiceId, message: question.explanation };
}
