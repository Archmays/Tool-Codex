import {openAir} from '../../packages/air-writing';
import {renderSentence} from './sentence';
import {roving} from '../../packages/ui/study-buttons';
import { displayWord, lookupKey, STARTER_WORDS, WORD_BY_KEY } from './model';
import type { StudyContext } from './study-context';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';
export function createShelfView(ctx: StudyContext) {

function wordButton(word: string, index: number): HTMLButtonElement {
    const entry = WORD_BY_KEY.get(lookupKey(word));
    const button = document.createElement('button'); button.type = 'button';
    const heading = document.createElement('strong'); heading.lang = 'en'; heading.textContent = displayWord(word);
    const sub = document.createElement('span'); sub.textContent = entry ? entry.zh : '未收录词义 · 仍可看完整写法';
    button.append(heading, sub); button.setAttribute('aria-label', `${index + 1}：${displayWord(word)}，${sub.textContent}，查看词卡`);
    button.onclick = () => ctx.openWord(word, button);
    return button;
  }
function renderResults(): void {
    ctx.el('[data-es-reset]').hidden = ctx.results === STARTER_WORDS;
    roving(ctx.el('[data-es-results]'), ctx.results, wordButton);
    ctx.el('[data-es-results]').querySelectorAll<HTMLButtonElement>('button[data-position]').forEach((button,i)=>{
      const card=document.createElement('article'),actions=document.createElement('div');
      button.replaceWith(card);card.append(button,actions);
      const play=document.createElement('button'),air=document.createElement('button');
      play.textContent='自动书写';air.textContent='书空';
      play.onclick=()=>{
        ctx.openWord(ctx.results[i],play);
        ctx.el('[data-es-word-pane] [data-es-control=play]').click();
      };
      air.onclick=()=>{ctx.pauseSentence();openAir([{text:ctx.results[i]}],true,ctx.abort.signal);};
      actions.append(play,air);
    });
    ctx.setText('[data-es-result-count]', `${ctx.results.length} 张词卡`);
  }
function renderShelf(): void {
    const opener = ctx.wordOpener;
    const list = opener?.closest<HTMLElement>('[data-es-recent], [data-es-favorites]');
    const makeChip = (word: string, index: number): HTMLButtonElement => {
      const button = document.createElement('button'); button.type = 'button'; button.lang = 'en'; button.textContent = displayWord(word);
      button.setAttribute('aria-label', `${index + 1}：${displayWord(word)}，查看词卡`);
      button.onclick = () => ctx.openWord(word, button); return button;
    };
    roving(ctx.el('[data-es-recent]'), ctx.shelf.state.recent, makeChip);
    roving(ctx.el('[data-es-favorites]'), ctx.shelf.state.favorites, makeChip);
    if (!ctx.shelf.state.recent.length) ctx.setText('[data-es-recent]', '还没有打开词卡。');
    if (!ctx.shelf.state.favorites.length) ctx.setText('[data-es-favorites]', '还没有收藏的词。');
    if (list) {
      const buttons = [...list.querySelectorAll<HTMLButtonElement>('button')];
      ctx.wordOpener = buttons.find(b => b.textContent === opener?.textContent) ?? buttons[0] ?? ctx.input;
    }
    ctx.setText('[data-es-storage-status]', ctx.shelf.notice);
  }
function updateFavorite(): void {
    const active = ctx.shelf.state.favorites.includes(lookupKey(ctx.selectedWord));
    ctx.setText('[data-es-favorite]', active ? '★ 已收藏' : '☆ 收藏');
    ctx.el('[data-es-favorite]').setAttribute('aria-pressed', String(active));
  }
return {renderResults,renderShelf,updateFavorite};
}
export function bindShelfView(ctx: StudyContext):void {
  for (const target of ['alphabet', 'shelf']) {
    ctx.listen('[data-jump=' + target + ']', () => {
      const section = ctx.el(target === 'alphabet' ? '.es-alphabet-section' : '.es-shelf');
      const focus = section.querySelector<HTMLElement>('button[tabindex="0"]') ?? section;
      section.scrollIntoView({ block: 'start' });
      focus.focus({ preventScroll: true });
    });
  }
  ctx.listen('[data-es-reset]', () => {
    renderSentence(ctx,[]);ctx.input.value = '';
    ctx.results = STARTER_WORDS;
    ctx.renderResults();
    ctx.setText('#es-search-note','可以一次查几个英语词，重复词会各占一张卡。');
    ctx.input.focus();
  });
  roving(ctx.el('[data-es-alphabet]'), [...ALPHABET], (letter, index) => {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = `${letter.toUpperCase()} ${letter}`; button.lang = 'en';
    button.setAttribute('aria-label', `字母 ${index + 1}：${letter.toUpperCase()} 和 ${letter}，查看笔顺`);
    button.addEventListener('click', () => ctx.openReview(letter, button, true), ctx.opts); return button;
  });
  ctx.renderResults(); ctx.renderShelf();
}
