export const VOLTAGE = 220;
export const FREQUENCY_HZ = 50;
export const RCD_THRESHOLD_AMPS = 0.03;
export const WASHER_LEAK_AMPS = 0.05;

export const BREAKER_AMPS = {
  main: 40,
  lighting: 10,
  living: 16,
  kitchen: 20,
  bath: 16,
} as const;

export const LOAD_WATTS = {
  livingLight: 12,
  bedroomLight: 12,
  deskLamp: 10,
  fan: 55,
  kettle: 2000,
  microwave: 1200,
  oven: 1500,
  washer: 500,
} as const;

export type BreakerId = keyof typeof BREAKER_AMPS;
export type LoadId = keyof typeof LOAD_WATTS;
export type BreakerState = "on" | "off" | "tripped";
export type TripReason = "overload" | "rcd";

const loadSwitches = {
  livingLight: "livingLightOn",
  deskLamp: "deskLampOn",
  fan: "fanOn",
  kettle: "kettleOn",
  microwave: "microwaveOn",
  oven: "ovenOn",
  washer: "washerOn",
} as const;

const breakersByLoad: Record<LoadId, Exclude<BreakerId, "main">> = {
  livingLight: "lighting",
  bedroomLight: "lighting",
  deskLamp: "living",
  fan: "living",
  kettle: "kitchen",
  microwave: "kitchen",
  oven: "kitchen",
  washer: "bath",
};

export type CircuitControlId = BreakerId | keyof typeof loadSwitches | "bedroomA" | "bedroomB";

export interface CircuitState {
  readonly breakerStates: Readonly<Record<BreakerId, BreakerState>>;
  readonly tripReasons: Readonly<Partial<Record<BreakerId, TripReason>>>;
  readonly livingLightOn: boolean;
  readonly bedroomSwitchA: 0 | 1;
  readonly bedroomSwitchB: 0 | 1;
  readonly deskLampOn: boolean;
  readonly fanOn: boolean;
  readonly kettleOn: boolean;
  readonly microwaveOn: boolean;
  readonly ovenOn: boolean;
  readonly washerOn: boolean;
  readonly washerLeakFault: boolean;
  readonly leakAmps: number;
  readonly bathNeutralAtTripAmps: number;
}

export function createCircuit(): CircuitState {
  return {
    breakerStates: { main: "on", lighting: "on", living: "on", kitchen: "on", bath: "on" },
    tripReasons: {},
    livingLightOn: true,
    bedroomSwitchA: 0,
    bedroomSwitchB: 1,
    deskLampOn: false,
    fanOn: false,
    kettleOn: false,
    microwaveOn: false,
    ovenOn: false,
    washerOn: false,
    washerLeakFault: false,
    leakAmps: 0,
    bathNeutralAtTripAmps: 0,
  };
}

const loadIds = Object.keys(LOAD_WATTS) as LoadId[];

function requested(state: CircuitState, id: LoadId): boolean {
  return id === "bedroomLight"
    ? state.bedroomSwitchA === state.bedroomSwitchB
    : state[loadSwitches[id]];
}

function requestedBranchWatts(state: CircuitState, branch: Exclude<BreakerId, "main">): number {
  return loadIds.reduce((watts, load) => breakersByLoad[load] === branch && requested(state, load)
    ? watts + LOAD_WATTS[load]
    : watts, 0);
}

function setBreaker(state: CircuitState, id: BreakerId, position: BreakerState, reason?: TripReason): CircuitState {
  const tripReasons = { ...state.tripReasons };
  if (reason) tripReasons[id] = reason;
  else delete tripReasons[id];
  return {
    ...state,
    breakerStates: { ...state.breakerStates, [id]: position },
    tripReasons,
  };
}

function applyProtection(state: CircuitState): CircuitState {
  if (state.breakerStates.main !== "on") return state;

  // The fixed kitchen example trips at the nominal rating in this simulation.
  // Actual thermal trip timing depends on the device and conditions.
  if (state.breakerStates.kitchen === "on" &&
      requestedBranchWatts(state, "kitchen") > BREAKER_AMPS.kitchen * VOLTAGE) {
    state = setBreaker(state, "kitchen", "tripped", "overload");
  }
  if (state.breakerStates.bath === "on" && state.washerLeakFault && WASHER_LEAK_AMPS > RCD_THRESHOLD_AMPS) {
    const bathNeutralAtTripAmps = requestedBranchWatts(state, "bath") / VOLTAGE;
    state = {
      ...setBreaker(state, "bath", "tripped", "rcd"),
      leakAmps: WASHER_LEAK_AMPS,
      bathNeutralAtTripAmps,
    };
  }
  return state;
}

function isBreaker(id: CircuitControlId): id is BreakerId {
  return Object.hasOwn(BREAKER_AMPS, id);
}

export function toggleCircuit(state: CircuitState, id: CircuitControlId): CircuitState {
  if (isBreaker(id)) {
    return applyProtection(setBreaker(state, id, state.breakerStates[id] === "on" ? "off" : "on"));
  }
  if (id === "bedroomA") return { ...state, bedroomSwitchA: state.bedroomSwitchA === 0 ? 1 : 0 };
  if (id === "bedroomB") return { ...state, bedroomSwitchB: state.bedroomSwitchB === 0 ? 1 : 0 };
  const field = loadSwitches[id];
  return applyProtection({ ...state, [field]: !state[field] });
}

export function leakWasher(state: CircuitState): CircuitState {
  return applyProtection({ ...state, washerLeakFault: true });
}

export function repairWasher(state: CircuitState): CircuitState {
  return setBreaker({ ...state, washerLeakFault: false, leakAmps: 0, bathNeutralAtTripAmps: 0 }, "bath", "on");
}

export interface CircuitSnapshot extends CircuitState {
  readonly powered: Readonly<Record<BreakerId | LoadId, boolean>>;
  readonly watts: number;
  /** Requested branch current, including devices still switched on after a trip. */
  readonly kitchenAmps: number;
  readonly bathAmps: number;
  /** Compare the measured pair during a leakage event, or live current otherwise. */
  readonly bathLineAmps: number;
  readonly bathNeutralAmps: number;
}

export function readCircuit(state: CircuitState): CircuitSnapshot {
  const main = state.breakerStates.main === "on";
  const live = (id: Exclude<BreakerId, "main">) => main && state.breakerStates[id] === "on";
  const branches = { main, lighting: live("lighting"), living: live("living"), kitchen: live("kitchen"), bath: live("bath") };
  const powered = {
    ...branches,
    livingLight: branches.lighting && state.livingLightOn,
    bedroomLight: branches.lighting && requested(state, "bedroomLight"),
    deskLamp: branches.living && state.deskLampOn,
    fan: branches.living && state.fanOn,
    kettle: branches.kitchen && state.kettleOn,
    microwave: branches.kitchen && state.microwaveOn,
    oven: branches.kitchen && state.ovenOn,
    washer: branches.bath && state.washerOn,
  };
  const watts = loadIds.reduce((total, id) => total + (powered[id] ? LOAD_WATTS[id] : 0), 0);
  const bathAmps = powered.washer ? LOAD_WATTS.washer / VOLTAGE : 0;
  const bathNeutralAmps = state.leakAmps ? state.bathNeutralAtTripAmps : bathAmps;
  return {
    ...state,
    powered,
    watts,
    kitchenAmps: requestedBranchWatts(state, "kitchen") / VOLTAGE,
    bathAmps,
    bathLineAmps: bathNeutralAmps + state.leakAmps,
    bathNeutralAmps,
  };
}

export type LabChallengeId = 1 | 2 | 3;
export type LabBranch = "lighting" | "kitchen";
export type LabLoadId = "livingLight" | "fan" | "kettle" | "oven";
export interface LampLabConfig {
  connection: "closed" | "open" | "short";
  switchLine: "L" | "N" | "none";
}
export interface TwoLampLabConfig {
  topology: "parallel" | "series" | "shared";
  switchA: boolean;
  switchB: boolean;
}
export interface BranchLabConfig {
  branches: Record<LabLoadId, LabBranch>;
}

export interface LampLabResult {
  status: "open" | "short" | "hazard" | "needs-switch" | "pass";
  message: string;
  lampOn: boolean;
  /** Open/short diagrams do not identify the potential of an individual contact. */
  lampSocketLive: boolean | null;
  lampSocketLiveWhenOff: boolean | null;
}
export interface TwoLampLabResult {
  status: "dependent" | "pass";
  message: string;
  lampA: number;
  lampB: number;
}
export interface BranchLabResult {
  status: "overload" | "pass";
  message: string;
  lightingWatts: number;
  kitchenWatts: number;
  lightingTripped: boolean;
  kitchenTripped: boolean;
}

export type LabConfig = LampLabConfig | TwoLampLabConfig | BranchLabConfig;
export type LabResult = LampLabResult | TwoLampLabResult | BranchLabResult;

function evaluateLamp(config: LampLabConfig): LampLabResult {
  if (config.connection === "open") {
    return { status: "open", message: "回路还没连通。灯要接到火线和零线才会亮。", lampOn: false, lampSocketLive: null, lampSocketLiveWhenOff: null };
  }
  if (config.connection === "short") {
    return { status: "short", message: "火线和零线绕过了灯直接相连，成了短路。试试让灯接在回路中间。", lampOn: false, lampSocketLive: null, lampSocketLiveWhenOff: null };
  }
  if (config.switchLine === "N") {
    return { status: "hazard", message: "灯能开关，但关灯后灯座还连着红火线带电，换灯泡很危险！开关应该断在火线上。", lampOn: true, lampSocketLive: true, lampSocketLiveWhenOff: true };
  }
  if (config.switchLine === "none") {
    return { status: "needs-switch", message: "回路连通，灯亮了。加一个开关，试试在哪根线上可以安全控制灯。", lampOn: true, lampSocketLive: true, lampSocketLiveWhenOff: null };
  }
  return { status: "pass", message: "灯亮了！这个回路里，开关装在火线上，关灯时灯座与火线断开。", lampOn: true, lampSocketLive: true, lampSocketLiveWhenOff: false };
}

function evaluateTwoLamps(config: TwoLampLabConfig): TwoLampLabResult {
  const { switchA, switchB } = config;
  if (config.topology === "parallel") {
    return { status: "pass", message: "每盏灯各有自己的回路。试试只按一个开关，看另一盏有没有变化。", lampA: Number(switchA), lampB: Number(switchB) };
  }
  if (config.topology === "series") {
    const brightness = switchA && switchB ? 0.25 : 0;
    return { status: "dependent", message: "两盏灯串在一条路上，一起亮时都较暗。任意一个开关断开，两盏都灭。", lampA: brightness, lampB: brightness };
  }
  return { status: "dependent", message: "两盏灯共用开关 A，只能一起亮或一起灭。给每盏灯各放一个开关试试。", lampA: Number(switchA), lampB: Number(switchA) };
}

function evaluateBranches(config: BranchLabConfig): BranchLabResult {
  const totals = { lighting: 0, kitchen: 0 };
  for (const [load, branch] of Object.entries(config.branches) as [LabLoadId, LabBranch][]) {
    totals[branch] += LOAD_WATTS[load];
  }
  const lightingTripped = totals.lighting > BREAKER_AMPS.lighting * VOLTAGE;
  const kitchenTripped = totals.kitchen > BREAKER_AMPS.kitchen * VOLTAGE;
  return {
    status: lightingTripped || kitchenTripped ? "overload" : "pass",
    message: lightingTripped || kitchenTripped
      ? "有一路超过了额定功率。试试把大功率电器放到容量更大的专线。"
      : "两条支路的合计功率都在额定值内。",
    lightingWatts: totals.lighting,
    kitchenWatts: totals.kitchen,
    lightingTripped,
    kitchenTripped,
  };
}

export function evaluateLabChallenge(challengeId: 1, config: LampLabConfig): LampLabResult;
export function evaluateLabChallenge(challengeId: 2, config: TwoLampLabConfig): TwoLampLabResult;
export function evaluateLabChallenge(challengeId: 3, config: BranchLabConfig): BranchLabResult;
export function evaluateLabChallenge(challengeId: LabChallengeId, config: LabConfig): LabResult;
export function evaluateLabChallenge(challengeId: LabChallengeId, config: LabConfig): LabResult {
  switch (challengeId) {
    case 1: return evaluateLamp(config as LampLabConfig);
    case 2: return evaluateTwoLamps(config as TwoLampLabConfig);
    case 3: return evaluateBranches(config as BranchLabConfig);
  }
}
