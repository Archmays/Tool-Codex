export type TvScreenState =
  | "off-no-power" | "standby" | "dark-image-no-backlight"
  | "white-glow-no-image" | "normal-picture";

export interface TvState {
  readonly wallPlugged: boolean;
  readonly fuseIntact: boolean;
  readonly powerOn: boolean;
  readonly backlightCableConnected: boolean;
  readonly tconCableConnected: boolean;
  readonly speakerCableConnected: boolean;
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly muted: boolean;
  readonly volume: number;
}

export interface TvRgbMix {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly name: string;
  readonly description: string;
  readonly cssColor: string;
}

export interface TvSnapshot extends TvState {
  readonly rail220vActive: boolean;
  readonly rail5vActive: boolean;
  readonly rail12vActive: boolean;
  readonly railBacklightActive: boolean;
  readonly tconSignalActive: boolean;
  readonly audioActive: boolean;
  readonly screenState: TvScreenState;
  readonly powerWatts: number;
  readonly rgbMix: TvRgbMix;
}

export type TvToggleField =
  | "wallPlugged" | "fuseIntact" | "powerOn" | "backlightCableConnected"
  | "tconCableConnected" | "speakerCableConnected" | "muted";
type TvPercentField = "red" | "green" | "blue" | "volume";
export type TvAction =
  | { type: "toggle"; field: TvToggleField }
  | { type: "set-percent"; field: TvPercentField; value: number }
  | { type: "set-rgb"; red: number; green: number; blue: number }
  | { type: "restore-wiring" };

const defaultState: TvState = {
  wallPlugged: true,
  fuseIntact: true,
  powerOn: true,
  backlightCableConnected: true,
  tconCableConnected: true,
  speakerCableConnected: true,
  red: 85,
  green: 65,
  blue: 25,
  muted: false,
  volume: 60,
};

export function createTvState(): TvState {
  return { ...defaultState };
}

function percent(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;
}

export function applyTvAction(state: TvState, action: TvAction): TvState {
  switch (action.type) {
    case "toggle": return { ...state, [action.field]: !state[action.field] };
    case "set-percent":
      return { ...state, [action.field]: percent(action.value, state[action.field]) };
    case "set-rgb":
      return {
        ...state,
        red: percent(action.red, state.red),
        green: percent(action.green, state.green),
        blue: percent(action.blue, state.blue),
      };
    case "restore-wiring":
      return {
        ...defaultState,
        red: state.red, green: state.green, blue: state.blue, volume: state.volume, muted: state.muted,
      };
  }
}

const interruptedPictures = {
  "off-no-power": {
    name: "没有供电",
    description: "模型的电源通路断开，各路供电停止，屏幕和指示灯都熄灭。",
    cssColor: "rgb(0, 0, 0)",
  },
  standby: {
    name: "红灯待机",
    description: "5 V 待机支路仍在工作。只有红灯亮，背光还没开启。",
    cssColor: "rgb(0, 0, 0)",
  },
  "dark-image-no-backlight": {
    name: "背光断开，屏幕发黑",
    description: "背光没有亮，屏幕发黑。声音由扬声器支路决定。",
    cssColor: "rgb(0, 0, 0)",
  },
  "white-glow-no-image": {
    name: "背光亮着，没有图像",
    description: "这台模型的逻辑线断开后，液晶无法按图像挡光，白色背光仍亮。",
    cssColor: "rgb(255, 255, 255)",
  },
} satisfies Record<Exclude<TvScreenState, "normal-picture">, Omit<TvRgbMix, "red" | "green" | "blue">>;

function mixName(red: number, green: number, blue: number): string {
  const strongest = Math.max(red, green, blue);
  const weakest = Math.min(red, green, blue);
  if (strongest === 0) return "深黑";
  if (weakest >= 90) return "明亮白光";
  if (strongest - weakest <= 8) return strongest >= 55 ? "灰白光" : "灰光";
  const enough = strongest * 0.68;
  if (red >= enough && green >= enough && blue < enough) return "暖黄光";
  if (red >= enough && blue >= enough && green < enough) return "品红紫";
  if (green >= enough && blue >= enough && red < enough) return "青绿光";
  if (red === strongest) return "偏红的光";
  if (green === strongest) return "偏绿的光";
  return "偏蓝的光";
}

export function describeRgbMix(r: number, g: number, b: number, screenState: TvScreenState): TvRgbMix {
  const red = percent(r, defaultState.red);
  const green = percent(g, defaultState.green);
  const blue = percent(b, defaultState.blue);
  if (screenState !== "normal-picture") return { red, green, blue, ...interruptedPictures[screenState] };

  const name = mixName(red, green, blue);
  const description = red + green + blue === 0
    ? "三个液晶小窗全关，光几乎透不过来，像素呈深黑。"
    : "透过红、绿、蓝三色滤片的光叠在一起，组成眼前的颜色。";
  const channels = [red, green, blue].map(value => Math.round(value * 255 / 100));
  return { red, green, blue, name, description, cssColor: `rgb(${channels.join(", ")})` };
}

export function deriveTvSnapshot(state: TvState): TvSnapshot {
  const volume = percent(state.volume, defaultState.volume);
  const rail220vActive = state.wallPlugged && state.fuseIntact;
  const rail5vActive = rail220vActive;
  const rail12vActive = rail220vActive && state.powerOn;
  const railBacklightActive = rail12vActive && state.backlightCableConnected;
  const tconSignalActive = rail12vActive && state.tconCableConnected;
  const audioActive = rail12vActive && state.speakerCableConnected && !state.muted && volume > 0;

  let screenState: TvScreenState = "normal-picture";
  if (!rail220vActive) screenState = "off-no-power";
  else if (!rail12vActive) screenState = "standby";
  else if (!railBacklightActive) screenState = "dark-image-no-backlight";
  else if (!tconSignalActive) screenState = "white-glow-no-image";

  const rgbMix = describeRgbMix(state.red, state.green, state.blue, screenState);
  const { red, green, blue } = rgbMix;
  const soundWatts = audioActive ? 4 * volume / 100 : 0;

  // These illustrative values show each branch's contribution to the power draw.
  let watts = 0;
  switch (screenState) {
    case "standby": watts = 0.5; break;
    case "dark-image-no-backlight": watts = 14 + soundWatts; break;
    case "white-glow-no-image": watts = 42; break;
    case "normal-picture": watts = 35 + 46 * (red + green + blue) / 300 + soundWatts; break;
  }

  return {
    ...state, red, green, blue, volume,
    rail220vActive, rail5vActive, rail12vActive, railBacklightActive, tconSignalActive, audioActive,
    screenState, powerWatts: Math.round(watts * 10) / 10, rgbMix,
  };
}

export type TvQuizQuestionId = 1 | 2 | 3;
interface TvQuizQuestion {
  readonly id: TvQuizQuestionId;
  readonly prompt: string;
  readonly choices: readonly { readonly id: string; readonly label: string }[];
  readonly answerId: string;
  readonly explanation: string;
}

export const TV_QUIZ_QUESTIONS: readonly TvQuizQuestion[] = [
  {
    id: 1,
    prompt: "电视只亮红灯时，哪一路还在供电？",
    choices: [
      { id: "standby-5v", label: "5 V 待机电源" },
      { id: "main-12v", label: "12 V 主电源" },
      { id: "led-power", label: "LED 背光电源" },
    ],
    answerId: "standby-5v",
    explanation: "5 V 待机电源让遥控接收头等候开机信号，所以关掉画面后仍有红灯。",
  },
  {
    id: 2,
    prompt: "屏幕发黑，扬声器仍发声。哪根线可能松了？",
    choices: [
      { id: "tcon-cable", label: "T-CON 逻辑排线" },
      { id: "speaker-cable", label: "扬声器连接线" },
      { id: "backlight-cable", label: "LED 背光供电线" },
    ],
    answerId: "backlight-cable",
    explanation: "背光线断开，屏幕失去照明。扬声器走另一条支路，还能发声。",
  },
  {
    id: 3,
    prompt: "红、绿、蓝全开时，混出来是什么颜色？",
    choices: [
      { id: "black", label: "深黑色" },
      { id: "white", label: "明亮的白色" },
      { id: "yellow", label: "明亮的黄色" },
    ],
    answerId: "white",
    explanation: "红、绿、蓝三束光一起透过，既明亮又均衡，眼睛就看见白光。",
  },
];

export function checkTvQuizAnswer(questionId: TvQuizQuestionId, choiceId: string): { correct: boolean; message: string } {
  const question = TV_QUIZ_QUESTIONS.find(candidate => candidate.id === questionId);
  if (!question) return { correct: false, message: "请选择一道题。" };
  return { correct: question.answerId === choiceId, message: question.explanation };
}
