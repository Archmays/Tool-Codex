export type Floor = 1 | 2 | 3 | 4;
export type SafetyLockId = "1f" | "2f" | "3f" | "4f" | "car" | "emergency" | "governor";
type HallLocks = readonly [boolean, boolean, boolean, boolean];

export interface ElevatorSafetyLocks {
  readonly hallDoorsClosed: HallLocks;
  readonly carDoorClosed: boolean;
  readonly emergencyStopOk: boolean;
  readonly overspeedGovernorOk: boolean;
}

export interface ElevatorState extends ElevatorSafetyLocks {
  readonly carFloor: number;
  readonly targetFloor: Floor;
  readonly lightCurtainBlocked: boolean;
  readonly loadKg: number;
  readonly mainsPowerOn: boolean;
  readonly arrived?: boolean;
}

export type ElevatorStatus =
  | "idle" | "door-open" | "light-curtain" | "overload"
  | "power-outage" | "safety-trip" | "moving-up" | "moving-down";

export interface ElevatorReading extends ElevatorState {
  readonly overloaded: boolean;
  readonly effectiveCarDoorClosed: boolean;
  readonly safetyChainClosed: boolean;
  readonly openLocks: readonly SafetyLockId[];
  readonly canMove: boolean;
  readonly travelDelta: number;
  readonly moving: boolean;
  readonly direction: "idle" | "up" | "down";
  readonly counterFloor: number;
  readonly brakeEngaged: boolean;
  readonly motorPowerKw: number;
  readonly signalActive: boolean;
  readonly stepIndex: 1 | 2 | 3 | 4 | 5;
  readonly statusCode: ElevatorStatus;
}

export const RATED_LOAD_KG = 800;

const FLOORS_PER_SECOND = 0.85;
const FLOOR_TOLERANCE = 0.001;
const floorLocks = ["1f", "2f", "3f", "4f"] as const;

export function createElevatorState(): ElevatorState {
  return {
    carFloor: 1,
    targetFloor: 1,
    hallDoorsClosed: [true, true, true, true],
    carDoorClosed: true,
    emergencyStopOk: true,
    overspeedGovernorOk: true,
    lightCurtainBlocked: false,
    loadKg: 240,
    mainsPowerOn: true,
  };
}

export function evaluateSafetyChain(locks: ElevatorSafetyLocks): { closed: boolean; openLocks: SafetyLockId[] } {
  const openLocks: SafetyLockId[] = floorLocks.filter((_, index) => !locks.hallDoorsClosed[index]);
  if (!locks.carDoorClosed) openLocks.push("car");
  if (!locks.emergencyStopOk) openLocks.push("emergency");
  if (!locks.overspeedGovernorOk) openLocks.push("governor");
  return { closed: openLocks.length === 0, openLocks };
}

export function readElevatorState(state: ElevatorState): ElevatorReading {
  const overloaded = state.loadKg > RATED_LOAD_KG;
  const effectiveCarDoorClosed = state.carDoorClosed && !state.lightCurtainBlocked && !overloaded;
  const chain = evaluateSafetyChain({ ...state, carDoorClosed: effectiveCarDoorClosed });
  const canMove = state.mainsPowerOn && chain.closed;
  const travelDelta = state.targetFloor - state.carFloor;
  const tripRequested = Math.abs(travelDelta) > FLOOR_TOLERANCE;
  const moving = canMove && tripRequested;
  const direction = !moving ? "idle" : travelDelta > 0 ? "up" : "down";

  let statusCode: ElevatorStatus = "idle";
  if (!state.mainsPowerOn) statusCode = "power-outage";
  else if (!state.emergencyStopOk || !state.overspeedGovernorOk) statusCode = "safety-trip";
  else if (state.lightCurtainBlocked) statusCode = "light-curtain";
  else if (overloaded) statusCode = "overload";
  else if (!chain.closed) statusCode = "door-open";
  else if (direction === "up") statusCode = "moving-up";
  else if (direction === "down") statusCode = "moving-down";

  return {
    ...state,
    overloaded,
    effectiveCarDoorClosed,
    safetyChainClosed: chain.closed,
    openLocks: chain.openLocks,
    canMove,
    travelDelta,
    moving,
    direction,
    counterFloor: 5 - state.carFloor,
    brakeEngaged: !moving,
    motorPowerKw: !moving ? 0 : direction === "up" ? 8.5 : 4.2,
    signalActive: state.mainsPowerOn && (moving || !chain.closed),
    stepIndex: moving ? 4 : tripRequested ? 2 : state.arrived ? 5 : 1,
    statusCode,
  };
}

export function stepElevator(state: ElevatorState, dtSeconds: number): ElevatorState {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return state;
  const { canMove, travelDelta } = readElevatorState(state);
  if (!canMove || travelDelta === 0) return state;

  const distance = dtSeconds * FLOORS_PER_SECOND;
  if (Math.abs(travelDelta) <= distance + FLOOR_TOLERANCE) {
    return { ...state, carFloor: state.targetFloor, arrived: true };
  }
  return { ...state, carFloor: state.carFloor + Math.sign(travelDelta) * distance, arrived: false };
}

export type ElevatorQuizQuestionId = 1 | 2 | 3;

const quiz: Record<ElevatorQuizQuestionId, { answer: string; explanation: string }> = {
  1: {
    answer: "stop",
    explanation: "任何一扇门没锁好，串联安全链都会断开。控制柜不会让曳引机启动。",
  },
  2: {
    answer: "spring",
    explanation: "停电时电磁铁松手，弹簧把闸瓦压紧制动轮，抱闸让轿厢停住。",
  },
  3: {
    answer: "balance",
    explanation: "对重平衡轿厢和部分乘客重量。好比跷跷板两头较平衡，电机带起来更省力。",
  },
};

export function evaluateElevatorQuiz(questionId: ElevatorQuizQuestionId, answerId: string): { correct: boolean; message: string } {
  const { answer, explanation } = quiz[questionId];
  return { correct: answer === answerId, message: explanation };
}
