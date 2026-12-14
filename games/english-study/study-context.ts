import { type WordLayout } from './letter-strokes';
import { Shelf, STARTER_WORDS } from './model';
import { WritingPlayer } from './writing-player';
import type { BoardView } from './writing-board';

function studyState(root:HTMLElement) {
  const abort = new AbortController();
  const opts = { signal: abort.signal };
  const shelf = new Shelf({ getItem: key => window.localStorage.getItem(key), setItem: (key, value) => window.localStorage.setItem(key, value) });
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const text = (selector: string, value: string) => { el(selector).textContent = value; };
  const listen = (selector: string, fn: (event: Event) => void) => el(selector).addEventListener('click', fn, opts);
  const state = {
    root, abort, opts, shelf, el, setText: text, listen,
    pauseSentence: ():void=>{}, results: STARTER_WORDS, selectedWord: '', spellStep: 0, spellTimer: 0, spellingPlaying: false,
    wordPlayer: null as WritingPlayer | null, reviewPlayer: null as WritingPlayer | null,
    wordBoards: [] as BoardView[], reviewBoards: [] as BoardView[], wordLayout: null as WordLayout | null,
    reviewMode: false, standaloneReview: false, reviewLetter: 'a',
    wordOpener: null as HTMLElement | null, reviewOpener: null as HTMLElement | null,
    announcedState: '', ghostVisible: true,
    activePlayer: (): WritingPlayer | null => state.reviewMode ? state.reviewPlayer : state.wordPlayer,
    activeBoards: (): BoardView[] => state.reviewMode ? state.reviewBoards : state.wordBoards,
    get dialog() { return el<HTMLDialogElement>('[data-es-word-dialog]'); },
    get input() { return el<HTMLInputElement>('#es-input'); },
  };
  return state;
}

export interface StudyContext extends ReturnType<typeof studyState> {
  renderResults(): void;
  renderShelf(): void;
  refreshZoom(): void;
  syncUi(): void;
  cancelFrame(): void;
  startFrame(): void;
  pauseWriting(): void;
  stopSpelling(): void;
  updateSpelling(): void;
  renderSpelling(): void;
  updateFavorite(): void;
  openWord(word: string, opener: HTMLElement): void;
  openReview(char: string, opener: HTMLElement, standalone: boolean): void;
  renderReview(): void;
  closeDialog(): void;
  returnFromReview(): void;
  speak(): void;
}

// All actions are installed before input handlers are bound.
export function createStudyContext(...args: Parameters<typeof studyState>) {
  return studyState(...args) as StudyContext;
}
