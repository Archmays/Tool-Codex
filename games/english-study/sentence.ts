import { openAir, type Unit } from '../../packages/air-writing';
import { layoutWord } from './letter-strokes';
import { createBoard, makeSvg, paintBoard, planFor } from './writing-board';
import { createWritingClock } from './writing-clock';
import { WritingPlayer, type WritingSpeed } from './writing-player';
import type { StudyContext } from './study-context';

export function renderSentence(ctx: StudyContext, units: Unit[]) {
  ctx.pauseSentence();
  ctx.pauseSentence = () => {};
  const host = ctx.el('[data-sentence]');
  host.replaceChildren();
  host.hidden = !units.length || (units.length === 1 && !units[0].before && !units[0].after);
  if (host.hidden) return;
  host.innerHTML = `<h2>完整书写</h2><div class="es-line"></div>
    <div class="es-writing-controls"><button class="es-primary" data-run>▶ 自动书写</button>
    <button data-air>书空</button><button data-replay>重播</button><button data-end>完整字形</button>
    <label>速度 <select><option value="slow">慢速</option><option value="standard" selected>标准</option><option value="fast">较快</option></select></label>
    <label><input type="checkbox" checked> 淡色范字</label></div>`;
  const get = <T extends HTMLElement = HTMLElement>(s: string) => host.querySelector<T>(s)!;
  const boards = units.map(unit => {
    const cell = document.createElement('div');
    get('.es-line').append(cell);
    const layout = layoutWord(unit.text);
    const board = createBoard(cell,layout);
    const left = (Math.max(300,layout.width)-layout.width)/2;
    const mark = (text: string, x: number, anchor: string) => {
      const node = makeSvg<SVGTextElement>('text',{x:String(x), y:'90', 'text-anchor':anchor, class:'es-mark'});
      node.textContent = text;
      board.svg.append(node);
      return node.getComputedTextLength();
    };
    const before = mark(unit.before ?? '',left+18,'end');
    const after = mark(unit.after ?? '',left+layout.width-20,'start');
    const width = layout.width+before+after;
    board.svg.setAttribute('viewBox',[left-before,0,width,142].join(' '));
    board.svg.querySelectorAll('line,rect').forEach(el=>{
      el.setAttribute('x1',String(left-before)); el.setAttribute('x2',String(left+layout.width+after));
      el.setAttribute('x',String(left-before)); el.setAttribute('width',String(width));
    });
    cell.style.width = width*.75+'px';
    return {cell,board,player:new WritingPlayer(planFor(board))};
  });
  let index = 0;
  const active = () => boards[index].player;
  const paint = (i: number) => {
    const {board,player,cell} = boards[i];
    paintBoard(board,player,get<HTMLInputElement>('input').checked);
    cell.classList.toggle('es-pending',player.status !== 'completed');
  };
  function sync() {
    paint(index);
    if (active().status === 'completed' && index < boards.length-1) {
      index++;
      active().play();
      const rect = boards[index].cell.getBoundingClientRect();
      if (rect.bottom > innerHeight || rect.top < 0) boards[index].cell.scrollIntoView({block:'center'});
    }
    get('[data-run]').textContent = active().status === 'playing' ? 'Ⅱ 暂停' : active().status === 'paused' ? '▶ 继续' : '▶ 自动书写';
  }
  const clock = createWritingClock(active,sync);
  ctx.pauseSentence = () => { if(active().status === 'playing') clock.pauseWriting(); };
  function begin() {
    clock.cancelFrame(); index=0;
    boards.forEach(({player},i)=>{ player.replay(); player.pause(); paint(i); });
    const rect = boards[0].cell.getBoundingClientRect();
    if (rect.top < 0) boards[0].cell.scrollIntoView({block:'center'});
    active().play(); sync(); clock.startFrame();
  }
  get('[data-run]').onclick = () => {
    if (active().status === 'playing') ctx.pauseSentence();
    else if (active().status === 'paused') { active().play(); sync(); clock.startFrame(); }
    else begin();
  };
  get('[data-air]').onclick = () => { ctx.pauseSentence(); openAir(units,true,ctx.abort.signal); };
  get('[data-replay]').onclick = begin;
  get('select').onchange = () => boards.forEach(({player})=>player.setSpeed(get<HTMLSelectElement>('select').value as WritingSpeed));
  get('input').onchange = () => boards.forEach((_,i)=>paint(i));
  function complete() {
    clock.cancelFrame(); index=boards.length-1;
    boards.forEach(({player},i)=>{player.showAll();paint(i);}); sync();
  }
  get('[data-end]').onclick = complete;
  complete();
}
