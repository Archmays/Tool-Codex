export const HV_BUS_VOLTAGE = 384;
export const LV_BATTERY_VOLTAGE = 12;
export const CELL_VOLTAGE = 3.7;

export type DriveMode = "park" | "ac-charge" | "dc-charge" | "drive" | "regen";
export type FlowDirection = "to-battery" | "to-motor" | "idle";
export type EvPowerStatus = "ready" | "lv-dead" | "hv-fault";

export interface EvCircuitState {
  readonly driveMode: DriveMode;
  readonly throttle: number;
  readonly headlightsOn: boolean;
  readonly lvBatteryOk: boolean;
  readonly hvFaultActive: boolean;
  readonly soc: number;
}

export interface EvCircuitSnapshot extends EvCircuitState {
  readonly hvContactorClosed: boolean;
  readonly hvBusVoltage: number;
  readonly lvVoltage: number;
  readonly headlightsPowered: boolean;
  readonly obcActive: boolean;
  readonly dcChargeActive: boolean;
  readonly inverterActive: boolean;
  readonly powerKw: number;
  readonly wheelRpmFactor: number;
  readonly flowDirection: FlowDirection;
  readonly signalActive: boolean;
  readonly powerStatus: EvPowerStatus;
  readonly faultReason: "bms-cutoff" | null;
}

export function createEvCircuit(): EvCircuitState {
  return {
    driveMode: "park",
    throttle: 40,
    headlightsOn: true,
    lvBatteryOk: true,
    hvFaultActive: false,
    soc: 62,
  };
}

const driveModes: readonly DriveMode[] = ["park", "ac-charge", "dc-charge", "drive", "regen"];

function percent(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;
}

export function readEvCircuit(state: EvCircuitState): EvCircuitSnapshot {
  const driveMode = driveModes.includes(state.driveMode) ? state.driveMode : "park";
  const throttle = percent(state.throttle, 0);
  const soc = percent(state.soc, 62);
  const lvBatteryOk = state.lvBatteryOk === true;
  const headlightsOn = state.headlightsOn === true;
  const hvFaultActive = state.hvFaultActive === true;
  const hvContactorClosed = lvBatteryOk && !hvFaultActive;
  const headlightsPowered = lvBatteryOk && headlightsOn;
  const obcActive = hvContactorClosed && driveMode === "ac-charge";
  const dcChargeActive = hvContactorClosed && driveMode === "dc-charge";
  const driving = hvContactorClosed && driveMode === "drive" && throttle > 0;
  const regenerating = hvContactorClosed && driveMode === "regen";

  let powerKw = 0;
  let wheelRpmFactor = 0;
  let flowDirection: FlowDirection = "idle";
  if (obcActive || dcChargeActive || regenerating) {
    powerKw = obcActive ? 7 : dcChargeActive ? 60 : 24;
    wheelRpmFactor = regenerating ? 0.45 : 0;
    flowDirection = "to-battery";
  } else if (driving) {
    const outputKw = Math.round(throttle / 100 * 90);
    powerKw = outputKw === 0 ? 0 : -outputKw;
    wheelRpmFactor = 0.2 + throttle / 100 * 0.8;
    flowDirection = "to-motor";
  }

  // The teaching model changes state immediately. Actual responders and DC bus
  // discharge take vehicle-dependent time. Pack cells retain their voltage.
  return {
    driveMode,
    throttle,
    headlightsOn,
    lvBatteryOk,
    hvFaultActive,
    soc,
    hvContactorClosed,
    hvBusVoltage: hvContactorClosed ? HV_BUS_VOLTAGE : 0,
    lvVoltage: lvBatteryOk ? LV_BATTERY_VOLTAGE : 0,
    headlightsPowered,
    obcActive,
    dcChargeActive,
    inverterActive: driving || regenerating,
    powerKw,
    wheelRpmFactor,
    flowDirection,
    signalActive: headlightsPowered || (hvContactorClosed && (driveMode === "drive" || regenerating)),
    powerStatus: !lvBatteryOk ? "lv-dead" : hvFaultActive ? "hv-fault" : "ready",
    faultReason: hvFaultActive ? "bms-cutoff" : null,
  };
}

export function computePackVoltage(seriesCells: number): number {
  if (!Number.isFinite(seriesCells) || seriesCells <= 0) return 0;
  const count = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(seriesCells));
  // Keep the displayed one-decimal voltages exact for the teaching examples.
  return count * 37 / 10;
}

export type EvQuizQuestionId = 1 | 2 | 3;
export type EvQuizAnswerId = "ac" | "dc" | "both" | "battery" | "wheel" | "socket" | "contactor" | "empty" | "lights";

const quiz: Record<EvQuizQuestionId, {
  readonly answer: EvQuizAnswerId;
  readonly explanation: string;
}> = {
  1: {
    answer: "ac",
    explanation: "交流慢充经车载充电机，把交流变成电池能接收的直流。快充桩已经提供直流，可以绕过车载充电机。",
  },
  2: {
    answer: "battery",
    explanation: "下坡时车轮带动电机发电，电能经电控回到高压电池。",
  },
  3: {
    answer: "contactor",
    explanation: "小电瓶没电，控制系统无法唤醒并闭合高压主继电器。即使大电池里还有电，也送不到驱动电机。",
  },
};

export function evaluateEvQuiz(questionId: EvQuizQuestionId, answerId: EvQuizAnswerId): { correct: boolean; message: string } {
  const question = quiz[questionId];
  return { correct: question.answer === answerId, message: question.explanation };
}
