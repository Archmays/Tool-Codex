import type {Handwriting, Match} from './handwriting';
import { Shelf, type CharacterIndex, type StrokeData } from './model';
import { StrokeView } from './stroke-view';


export interface Card {
  mirror?:HTMLElement; id:string; char:string; position:number; alive:boolean; node:HTMLElement; glyph:HTMLElement;
  data:StrokeData|null; loading:Promise<void>; renderer:StrokeView|null;
}
function studyState(root:HTMLElement,onExit?:()=>void) {
  const abort=new AbortController(),opts={signal:abort.signal};
  const shelf=new Shelf({getItem:k=>window.localStorage.getItem(k),setItem:(k,v)=>window.localStorage.setItem(k,v)});
  // Data/request identity is by character; all mutable state is by occurrence.
  const cache=new Map<string,Promise<StrokeData>>();
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const text = (selector: string, value: string) => { el(selector).textContent = value; };
  const listen = (selector: string, fn: (event: Event) => void) => el(selector).addEventListener('click', fn, opts);
  return {
    root, onExit, abort, opts, shelf, cache, el, text, button: listen,
    index: {} as CharacterIndex, destroyed: false, revision: 0, cards: [] as Card[],
    query: '', selected: 0, composing: false, compositionUntil: 0,
    detail: null as Card | null, preview: null as Card | null, detailScroll: 0, handChoice: '',
    queue: 'idle' as 'idle' | 'running' | 'paused', cursor: 0, queueRevision: 0, skipped: [] as string[],
    get input() { return el<HTMLInputElement>('#hsl-input'); },
    get grid() { return el<HTMLInputElement>('[data-grid]'); },
    get dialog() { return el<HTMLDialogElement>('[data-detail]'); },
  };
}

export interface StudyContext extends ReturnType<typeof studyState> {
  hand: Handwriting;
  group(selector:string,values:string[],choose:(char:string,i:number)=>void,labels?:(char:string,i:number)=>string):void;
  renderCandidates(matches:Match[]):void;
  setHand(open:boolean,focus?:boolean):void;
  updateShelf():void;
  loadData(char:string):Promise<StrokeData>;
  makeCard(char:string,position:number):Card;
  renderer(card:Card):StrokeView|null;
  updateCard(card:Card):void;
  stopCards(except?:Card):void;
  exitQueue():void;
  pauseAll():void;
  singlePlay(card:Card):void;
  updateQueue():void;
  advance(token:number):Promise<void>;
  playGroup(restart?:boolean):void;
  selectCard():void;
  historyWrite(push:boolean):void;
  openDetail(card:Card,push?:boolean):void;
  populateDetail(card:Card):void;
  updateDetail():void;
  closeDetail(push?:boolean,focus?:boolean):void;
  buildQuery(value:string):void;
  search(value:string):void;
  restore():void;
}

// All actions are installed before input handlers are bound.
export function createStudyContext(...args: Parameters<typeof studyState>) {
  return studyState(...args) as StudyContext;
}
