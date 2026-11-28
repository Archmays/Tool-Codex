export type ToiletFlushMode = "half" | "full";
export type ToiletPhase =
  | "ready" | "flushing-drop" | "siphon-suction" | "refilling"
  | "overflow-bypass" | "slow-leak" | "clog-rise" | "no-water";
type ToiletCycleStage = "idle" | "flushing-drop" | "siphon-suction" | "seal-recovery";

export const TOILET_TANK_CAPACITY_L = 6;
export const TOILET_BOWL_CAPACITY_L = 4.2;
export const TOILET_WATER_SEAL_L = 1.1;
const flushLitres = { half: 3, full: 6 } as const;
const flushRates = { half: 3.4, full: 5.2 } as const;
const SIPHON_START_L = 2.5;
const SIPHON_BREAK_L = 0.28;
const SIPHON_RATE = 3.6;
const SEAL_RETURN_RATE = 0.65;
const INLET_RATE = 0.64;
const FLAP_LEAK_RATE = 0.045;
const REFILL_THRESHOLD = 5.6;
const DRAIN_RATE = 0.8;
const EPSILON = 1e-9;

export interface ToiletState {
  readonly valveOpen: boolean;
  readonly overflowFault: boolean;
  readonly flapLeak: boolean;
  readonly clogged: boolean;
  readonly flushMode: ToiletFlushMode;
  readonly tankWaterL: number;
  readonly bowlWaterL: number;
  readonly cycleStage: ToiletCycleStage;
  readonly flushRemainingL: number;
  readonly lastFlushL: number;
  readonly sealReturnL: number;
  readonly refillLatched: boolean;
  readonly floorWet: boolean;
}

export interface ToiletSnapshot extends ToiletState {
  readonly phase: ToiletPhase;
  readonly electricWatts: 0;
  readonly bowlSealL: number;
  readonly floatFraction: number;
  readonly floatAngleDeg: number;
  readonly inletOpen: boolean;
  readonly flapperOpen: boolean;
  readonly siphonActive: boolean;
  readonly odorSealed: boolean;
  readonly overflowActive: boolean;
  readonly flowActive: boolean;
  readonly clogWarning: boolean;
  readonly canFlush: boolean;
}

export type ToiletToggleField = "valveOpen" | "overflowFault" | "flapLeak" | "clogged";
export type ToiletAction =
  | { type: "toggle"; field: ToiletToggleField }
  | { type: "flush"; mode: ToiletFlushMode }
  | { type: "step"; seconds: number }
  | { type: "restore" };

export function createToiletState(): ToiletState {
  return {
    valveOpen: true, overflowFault: false, flapLeak: false, clogged: false, flushMode: "full",
    tankWaterL: TOILET_TANK_CAPACITY_L, bowlWaterL: TOILET_WATER_SEAL_L,
    cycleStage: "idle", flushRemainingL: 0, lastFlushL: 0, sealReturnL: 0, refillLatched: false, floorWet: false,
  };
}

function inletIsOpen(state: ToiletState): boolean {
  return state.valveOpen && state.cycleStage === "idle" &&
    (state.overflowFault ||
      (state.tankWaterL < TOILET_TANK_CAPACITY_L - EPSILON &&
        (!state.flapLeak || state.refillLatched || state.tankWaterL <= REFILL_THRESHOLD + EPSILON)));
}

export function deriveToiletSnapshot(state: ToiletState): ToiletSnapshot {
  const flushStage = state.cycleStage === "flushing-drop" || state.cycleStage === "siphon-suction";
  const siphonActive = state.cycleStage === "siphon-suction" && !state.clogged;
  const flapperOpen = flushStage && state.flushRemainingL > EPSILON;
  const clogWarning = state.clogged && (flushStage || state.bowlWaterL > TOILET_WATER_SEAL_L + EPSILON);
  const inletOpen = inletIsOpen(state);
  const overflowActive = inletOpen && state.overflowFault && state.tankWaterL >= TOILET_TANK_CAPACITY_L - EPSILON;
  const leakActive = state.flapLeak && state.tankWaterL > EPSILON;
  const bowlSealL = Math.min(TOILET_WATER_SEAL_L, state.bowlWaterL);
  const floatFraction = Math.max(0, Math.min(1, state.tankWaterL / TOILET_TANK_CAPACITY_L));

  let phase: ToiletPhase = "ready";
  if (clogWarning) phase = "clog-rise";
  else if (siphonActive) phase = "siphon-suction";
  else if (state.cycleStage === "flushing-drop") phase = "flushing-drop";
  else if (!state.valveOpen) phase = "no-water";
  else if (overflowActive) phase = "overflow-bypass";
  else if (state.cycleStage === "seal-recovery") phase = "refilling";
  else if (state.flapLeak) phase = "slow-leak";
  else if (inletOpen || state.bowlWaterL > TOILET_WATER_SEAL_L + EPSILON) phase = "refilling";

  return {
    ...state, phase, electricWatts: 0, bowlSealL, floatFraction, floatAngleDeg: -26 + floatFraction * 52,
    inletOpen, flapperOpen, siphonActive, overflowActive, clogWarning,
    odorSealed: bowlSealL >= TOILET_WATER_SEAL_L - EPSILON,
    canFlush: state.cycleStage === "idle" && state.tankWaterL > EPSILON && !clogWarning,
    flowActive: flapperOpen || siphonActive || inletOpen || leakActive || state.sealReturnL > EPSILON ||
      (!state.clogged && state.bowlWaterL > TOILET_WATER_SEAL_L + EPSILON),
  };
}

export function triggerFlush(state: ToiletState, mode: ToiletFlushMode): ToiletState {
  if (!deriveToiletSnapshot(state).canFlush) return state;
  return {
    ...state, flushMode: mode, cycleStage: "flushing-drop", lastFlushL: 0,
    flushRemainingL: Math.min(state.tankWaterL, flushLitres[mode]),
  };
}

function withBowlWater(state: ToiletState, waterL: number): ToiletState {
  return {
    ...state, bowlWaterL: Math.max(0, Math.min(TOILET_BOWL_CAPACITY_L, waterL)),
    floorWet: state.floorWet || waterL > TOILET_BOWL_CAPACITY_L + EPSILON,
  };
}

function interruptSiphon(state: ToiletState): ToiletState {
  if (!state.clogged || state.cycleStage !== "siphon-suction") return state;
  return {
    ...withBowlWater(state, state.bowlWaterL + state.sealReturnL), sealReturnL: 0,
    cycleStage: state.flushRemainingL > EPSILON ? "flushing-drop" : "idle",
    refillLatched: true,
  };
}

export function applyToiletAction(state: ToiletState, action: ToiletAction): ToiletState {
  switch (action.type) {
    case "toggle": return interruptSiphon({ ...state, [action.field]: !state[action.field] });
    case "flush": return triggerFlush(state, action.mode);
    case "step": return stepToiletCycle(state, action.seconds);
    case "restore": return createToiletState();
  }
}

function releaseTankWater(state: ToiletState, amount: number): ToiletState {
  return {
    ...state, tankWaterL: Math.max(0, state.tankWaterL - amount),
    flushRemainingL: Math.max(0, state.flushRemainingL - amount), lastFlushL: state.lastFlushL + amount,
  };
}

type CycleAdvance = { state: ToiletState; elapsed: number };

function advanceDrop(state: ToiletState, seconds: number): CycleAdvance {
  const rate = flushRates[state.flushMode];
  const timeToCrest = state.clogged ? Infinity : Math.max(0, (SIPHON_START_L - state.bowlWaterL) / rate);
  const timeToFlapClose = state.flushRemainingL / rate;
  const elapsed = Math.min(seconds, timeToCrest, timeToFlapClose);
  const amount = Math.min(state.flushRemainingL, elapsed * rate);
  const next = withBowlWater(releaseTankWater(state, amount), state.bowlWaterL + amount);
  if (elapsed >= timeToCrest) return { state: { ...next, cycleStage: "siphon-suction" }, elapsed };
  if (elapsed >= timeToFlapClose) {
    return { state: { ...next, cycleStage: "idle", flushRemainingL: 0, refillLatched: true }, elapsed };
  }
  return { state: next, elapsed };
}

function advanceSiphon(state: ToiletState, seconds: number): CycleAdvance {
  const tankRate = state.flushRemainingL > EPSILON ? flushRates[state.flushMode] : 0;
  const timeToFlapClose = tankRate ? state.flushRemainingL / tankRate : Infinity;
  const netDrain = SIPHON_RATE - tankRate;
  const timeToAir = netDrain > 0 ? Math.max(0, (state.bowlWaterL - SIPHON_BREAK_L) / netDrain) : Infinity;
  const elapsed = Math.min(seconds, timeToFlapClose, timeToAir);
  const amount = Math.min(state.flushRemainingL, elapsed * tankRate);
  const drawn = elapsed * SIPHON_RATE;
  const retained = Math.min(TOILET_WATER_SEAL_L - SIPHON_BREAK_L - state.sealReturnL, drawn);
  const next = withBowlWater(releaseTankWater(state, amount), state.bowlWaterL + amount - drawn);
  const sealReturnL = state.sealReturnL + retained;
  if (elapsed >= timeToAir) {
    // Air enters the crest. The bit of water held on the near side settles back into the seal.
    return { state: { ...next, sealReturnL, cycleStage: "seal-recovery" }, elapsed };
  }
  return { state: { ...next, sealReturnL }, elapsed };
}

function advanceSeal(state: ToiletState, seconds: number): CycleAdvance {
  const untilSettled = state.sealReturnL / SEAL_RETURN_RATE;
  const elapsed = Math.min(seconds, untilSettled);
  const returned = Math.min(state.sealReturnL, elapsed * SEAL_RETURN_RATE);
  const next = withBowlWater(state, state.bowlWaterL + returned);
  if (elapsed >= untilSettled) {
    return {
      state: {
        ...next, sealReturnL: 0, cycleStage: state.flushRemainingL > EPSILON ? "flushing-drop" : "idle",
        refillLatched: true,
      },
      elapsed,
    };
  }
  return { state: { ...next, sealReturnL: state.sealReturnL - returned }, elapsed };
}

function settleBowl(state: ToiletState, inputL: number, seconds: number): ToiletState {
  const level = state.bowlWaterL + inputL;
  if (state.clogged) return withBowlWater(state, level);
  const finalLevel = level <= TOILET_WATER_SEAL_L ? level :
    Math.max(TOILET_WATER_SEAL_L, level - DRAIN_RATE * seconds);
  return withBowlWater(state, finalLevel);
}

function advanceIdle(initial: ToiletState, seconds: number): ToiletState {
  let state = initial;
  let remaining = seconds;

  while (remaining > EPSILON) {
    const { tankWaterL, flapLeak, valveOpen, overflowFault } = state;
    const inlet = inletIsOpen(state);
    const leakRate = flapLeak && tankWaterL > EPSILON ? FLAP_LEAK_RATE : 0;

    // A leaky flap repeats the same small drawdown/refill cycle after returning to a full tank.
    if (valveOpen && flapLeak && !overflowFault && tankWaterL === TOILET_TANK_CAPACITY_L) {
      const band = TOILET_TANK_CAPACITY_L - REFILL_THRESHOLD;
      const period = band / FLAP_LEAK_RATE + band / (INLET_RATE - FLAP_LEAK_RATE);
      const complete = Math.floor(remaining / period);
      if (complete > 0) {
        state = settleBowl(state, complete * period * FLAP_LEAK_RATE, complete * period);
        remaining %= period;
        if (remaining <= EPSILON) break;
      }
    }

    const filling = inlet && tankWaterL < TOILET_TANK_CAPACITY_L - EPSILON;
    const overflow = inlet && overflowFault && !filling;
    const minimum = valveOpen ? REFILL_THRESHOLD : 0;
    const timeToLimit = filling ? (TOILET_TANK_CAPACITY_L - tankWaterL) / (INLET_RATE - leakRate) :
      !inlet && leakRate ? Math.max(0, (tankWaterL - minimum) / leakRate) : Infinity;
    const elapsed = Math.min(remaining, timeToLimit);
    const bowlInputRate = overflow ? INLET_RATE : leakRate;
    state = settleBowl(state, bowlInputRate * elapsed, elapsed);
    const reachedLimit = elapsed >= timeToLimit;
    const nextTank = filling ? (reachedLimit ? TOILET_TANK_CAPACITY_L : tankWaterL + elapsed * (INLET_RATE - leakRate)) :
      !inlet && leakRate ? (reachedLimit ? minimum : tankWaterL - elapsed * leakRate) : tankWaterL;
    state = {
      ...state, tankWaterL: nextTank,
      refillLatched: nextTank < TOILET_TANK_CAPACITY_L && (filling || state.refillLatched),
    };
    remaining -= elapsed;
  }
  return state;
}

export function stepToiletCycle(initial: ToiletState, dtSeconds: number): ToiletState {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return initial;
  let state = interruptSiphon(initial);
  let remaining = dtSeconds;

  while (remaining > EPSILON) {
    if (state.cycleStage === "idle") return advanceIdle(state, remaining);
    const next = state.cycleStage === "flushing-drop" ? advanceDrop(state, remaining) :
      state.cycleStage === "siphon-suction" ? advanceSiphon(state, remaining) : advanceSeal(state, remaining);
    state = next.state;
    remaining -= next.elapsed;
  }
  return state;
}

export type ToiletQuizQuestionId = 1 | 2 | 3;
interface ToiletQuizQuestion {
  readonly id: ToiletQuizQuestionId;
  readonly prompt: string;
  readonly choices: readonly { readonly id: string; readonly label: string }[];
  readonly answerId: string;
  readonly explanation: string;
}

export const TOILET_QUIZ_QUESTIONS: readonly ToiletQuizQuestion[] = [
  {
    id: 1,
    prompt: "为什么冲完还留一汪水？",
    choices: [
      { id: "fresh-rinse", label: "留着下次冲洗" },
      { id: "extra-weight", label: "给马桶加重量" },
      { id: "water-seal", label: "挡住臭气和小虫" },
    ],
    answerId: "water-seal",
    explanation: "U 形弯里的水隔开空气，挡住下水道的臭气和小虫。",
  },
  {
    id: 2,
    prompt: "水箱装满，什么让进水停下？",
    choices: [
      { id: "float-lever", label: "浮球带动杠杆" },
      { id: "electric-switch", label: "电动水位开关" },
      { id: "drain-flapper", label: "底部排水拍盖" },
    ],
    answerId: "float-lever",
    explanation: "水涨高后托起浮球，浮球带动杠杆关紧进水阀。",
  },
  {
    id: 3,
    prompt: "进水阀关不住，多出的水去哪儿？",
    choices: [
      { id: "tank-floor", label: "漫出水箱外沿" },
      { id: "overflow-pipe", label: "经溢流管进便盆" },
      { id: "back-to-supply", label: "流回进水软管" },
    ],
    answerId: "overflow-pipe",
    explanation: "水抵达溢流口时会先进入立管，再流进便盆排走。",
  },
];

export function checkToiletQuizAnswer(questionId: ToiletQuizQuestionId, choiceId: string): { correct: boolean; message: string } {
  const question = TOILET_QUIZ_QUESTIONS.find(candidate => candidate.id === questionId);
  if (!question) return { correct: false, message: "请选择一道题。" };
  return { correct: question.answerId === choiceId, message: question.explanation };
}
