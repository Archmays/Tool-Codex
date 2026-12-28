import {roving} from '../../packages/ui/study-buttons';
import {bank, lessons, sets, shuffled, type PracticeWord} from './practice-data';
import {createReview} from './practice-review';
import type {StudyContext} from './study-context';
import './practice.css';

const modes = {sounds:'自然拼读', gaps:'听音补词', spell:'独立听拼', review:'错词复习'};
type Mode = keyof typeof modes;

export function mountPractice(ctx: StudyContext) {
  const host = ctx.el('[data-es-practice]');
  const review = createReview({
    getItem: key => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  });
  host.innerHTML = `
    <div class="ep-bar"><h2>听音拼词</h2>
      <select aria-label="选择练习组">${lessons.map((label,i)=>`<option value="${i}">第 ${i+1} 组 · ${label}</option>`).join('')}</select>
      <span>每组 6 词 · 本机复习跨组</span></div>
    <div class="ep-modes">${Object.entries(modes).map(([key,name],i)=>`
      <button data-mode="${key}"><strong>${name}</strong><span>${['听一听，找字母块','填上空着的字母','不看提示拼整词',''][i]}</span></button>`).join('')}</div>
    <p data-notice role="status"></p>
    <dialog class="es-dialog ep" aria-labelledby="ep-heading">
      <header><h2 id="ep-heading"></h2><button data-exit>结束练习</button></header>
      <div class="ep-steps" aria-hidden="true"></div>
      <div data-round></div>
      <p role="status" data-notice></p>
    </dialog>`;
  const dialog = host.querySelector('dialog')!;
  const select = host.querySelector('select')!;
  const stage = ctx.el('[data-round]');
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  let mode: Mode = 'sounds';
  let queue: PracticeWord[] = [];
  let index = 0;
  let audio: HTMLAudioElement | undefined;
  let assisted = 0;
  let skipped = 0;
  const repeated = new Set<string>();

  function status() {
    const count = review.words.size;
    const button = host.querySelector<HTMLButtonElement>('[data-mode=review]')!;
    button.disabled = count === 0;
    button.querySelector('span')!.textContent = count ? `${count} 词等你再试` : '还没有错词';
    for (const note of host.querySelectorAll('[data-notice]')) note.textContent = review.warning;
  }
  function stopAudio() {
    audio?.pause();
    audio = undefined;
    const note = dialog.querySelector('[data-audio]');
    if (note) note.textContent = '';
  }
  function listen(item: PracticeWord) {
    stopAudio();
    const clip = new Audio(`${import.meta.env.BASE_URL}english-study/practice/${item.word}.mp3`);
    audio = clip;
    el('[data-audio]').textContent = '正在播放练习音';
    clip.onended = () => {
      if (audio === clip) el('[data-audio]').textContent = '';
    };
    void clip.play().catch(() => {
      if (audio === clip) el('[data-audio]').textContent = '练习音未能播放，可以重听或跳过。';
    });
  }
  function start(next: Mode) {
    ctx.pauseSentence();
    mode = next;
    const group = sets[select.selectedIndex];
    queue = mode === 'review' ? shuffled([...review.words].map(w=>bank.get(w)!)).slice(0,6)
      : mode === 'sounds' ? [...group] : shuffled(group);
    index = assisted = skipped = 0;
    repeated.clear();
    if (!dialog.open) dialog.showModal();
    render();
  }
  function advance() {
    index++;
    render();
  }
  function render() {
    stopAudio();
    dialog.scrollTop = 0;
    const item = queue[index];
    el('#ep-heading').textContent = modes[mode] + (item ? ` · ${index+1} / ${queue.length}` : '');
    el('.ep-steps').innerHTML = queue.map((_,i)=>`<i class="${i<index?'done':i===index?'here':''}"></i>`).join('');
    if (!item) {
      stage.innerHTML = `<div class="ep-end"><h3>这一轮结束了</h3>
        ${skipped ? `<p>跳过了 ${skipped} 题，没有计错。</p>` : ''}
        <p>${mode==='sounds'?'试着不看字母，听一听刚才的词。':`本轮有 ${assisted} 次需要再练。待复习共 ${review.words.size} 词。`}</p>
        <button class="es-primary" data-again>${mode==='sounds'?'试试听音补词':review.words.size?'去复习':'再练一轮'}</button>
        <button data-back>回到书房</button></div>`;
      el('[data-again]').onclick = () => start(mode==='sounds'?'gaps':review.words.size?'review':mode==='review'?'spell':mode);
      el('[data-back]').onclick = () => dialog.close();
      el('[data-again]').focus();
      return;
    }
    const phonics = mode==='sounds';
    const gaps = mode==='gaps';
    const target = gaps ? item.missing : item.word;
    const prompt = phonics ? cue(item) : gaps ? '从左到右，只输入空缺的字母。' : '听完，拼出整个单词。';
    stage.innerHTML = `
      <div class="ep-listen"><button class="es-primary" data-replay>▶ 再听一次</button><strong>${phonics || gaps ? item.meaning : ''}</strong></div>
      <p role="status" data-audio></p>
      <p class="ep-prompt">${prompt}</p>
      <div data-task></div><div data-result aria-live="polite"></div>
      <div class="ep-tools"><button data-hint>${phonics?'看看规律':'给我提示'}</button><button data-skip>跳过</button></div>`;
    let helped = false;
    el('[data-replay]').onclick = () => listen(item);
    el('[data-skip]').onclick = () => {skipped++;advance();};
    function finish(answer: string, correct: boolean) {
      el('.ep-listen strong').textContent = item.meaning;
      const retry = !correct || helped;
      if (!phonics && retry) {
        assisted++;
        review.mark(item.word,true);
        // Add at most one delayed attempt. A same-round retry never clears a pending word.
        if (!repeated.has(item.word) && queue.length-index>2) {
          queue.splice(index+3,0,item);
          repeated.add(item.word);
        }
      } else if (mode==='review' && !repeated.has(item.word)) {
        review.mark(item.word,false);
      }
      status();
      el('.ep-tools').hidden = true;
      el('.ep-prompt').hidden = true;
      el('[data-task]').replaceChildren();
      const message = phonics ? (helped?'看看发音的部分':'找到了！')
        : !correct ? '再对照一下，稍后复习' : helped ? '借助提示拼对了，稍后复习' :
          repeated.has(item.word) ? '这次拼对了，稍后再试一次' : '拼对了！';
      const result = el('[data-result]');
      const peer = phonics ? contrast(item) : undefined;
      result.innerHTML = `<h3>${message}</h3>
        ${!correct && answer ? '<p>你填的是 <b lang="en" data-tried></b></p>':''}
        <div class="ep-answer" lang="en">${item.parts.map(part=>part.focus?`<mark>${part.text}</mark>`:part.text).join('')}</div>
        <p>${item.tip}</p>
        ${peer ? `<button data-peer>对比听 · <span lang="en">${peer.word}</span>（${peer.meaning}）</button>` : ''}
        ${!correct && !gaps ? '<p data-difference></p>' : ''}
        <div class="ep-tools"><button data-card>看写法</button><button class="es-primary" data-next>${index+1===queue.length?'完成':'下一个'}</button></div>`;
      if (peer) el('[data-peer]').onclick = () => listen(peer);
      if (!correct && !gaps) {
        const pos = [...item.word].findIndex((letter,i)=>letter!==answer[i]);
        el('[data-difference]').textContent = pos === -1 ? '把末尾多出来的字母去掉。'
          : `从第 ${pos+1} 个字母再看一看，这里是 ${item.word[pos]}。`;
      }
      if (!correct && answer) el('[data-tried]').textContent=answer;
      el('[data-card]').onclick = () => {stopAudio();ctx.openWord(item.word,el('[data-card]'));};
      el('[data-next]').onclick = advance;
      el('[data-next]').focus();
    }
    const task = el('[data-task]');
    if (phonics) {
      task.innerHTML = '<div class="ep-parts" role="group" aria-label="点选拼写块"></div><p role="status" data-nudge></p>';
      roving(el('.ep-parts'),item.parts.map(p=>p.text),(text,i)=>{
        const button = document.createElement('button');
        button.lang='en'; button.textContent=text;
        button.onclick=()=>{
          if(item.parts[i].focus && !(item.focus.includes('_') && text==='e')) finish('',true);
          else {
            helped=true;
            el('[data-nudge]').textContent=item.focus.includes('_') && text==='e'
              ? '末尾 e 不出声，找一找前面读字母名的元音。' : '再听一遍，试试另一块。';
            listen(item);
          }
        };
        return button;
      });
      el('[data-hint]').onclick=()=>{helped=true;finish('',true);};
      el('[data-replay]').focus();
    } else {
      task.innerHTML = `<form>
        ${gaps?`<div class="ep-mask" lang="en">${item.parts.map(p=>p.focus?'＿'.repeat(p.text.length):p.text).join('')}</div>`:''}
        <div class="ep-entry"><input type="text" aria-label="${gaps?'空缺字母':'完整单词'}" lang="en" spellcheck="false" autocomplete="off" autocapitalize="none" autocorrect="off" inputmode="none" maxlength="16">
          <button type="button" data-erase aria-label="删除最后一个字母">⌫</button><button type="submit" class="es-primary" disabled>检查</button></div>
        <p data-clue role="status"></p>
        <div class="ep-keys" role="group" aria-label="字母键"></div></form>`;
      const input = el<HTMLInputElement>('input');
      input.enterKeyHint='done';
      const check = el<HTMLButtonElement>('[type=submit]');
      const update = () => {
        input.value=input.value.toLowerCase().replace(/[^a-z]/g,'');
        check.disabled=!input.value;
      };
      input.oninput=update;
      const erase = () => {input.value=input.value.slice(0,-1);update();};
      el('[data-erase]').onclick=erase;
      roving(el('.ep-keys'),[...'abcdefghijklmnopqrstuvwxyz'],key=>{
        const button=document.createElement('button');
        button.type='button';button.lang='en';button.textContent=key;
        button.onclick=()=>{if(input.value.length<input.maxLength) input.value+=key;update();};
        return button;
      });
      el('form').onsubmit=event=>{
        event.preventDefault();
        if(input.value) finish(input.value,input.value===target);
      };
      el('[data-hint]').onclick=()=>{
        helped=true;
        el('[data-clue]').textContent=gaps ? item.tip : `${item.meaning}。第一个字母是 ${item.word[0]}，共 ${item.word.length} 个字母。`;
        input.focus();
      };
      input.focus();
    }
    listen(item);
  }
  host.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(button=>{
    button.onclick=()=>start(button.dataset.mode as Mode);
  });
  el('[data-exit]').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    if (dialog.open) return;
    stopAudio();
    stage.replaceChildren();
    if (document.activeElement === document.body) select.focus();
  };
  ctx.abort.signal.addEventListener('abort',()=>{stopAudio();dialog.close();},{once:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAudio();},ctx.opts);
  status();
}

function cue(item: PracticeWord) {
  if (item.focus.includes('_')) return '哪一个元音读自己的字母名？点一下，再看谁在末尾帮忙。';
  if (item.focus==='th') return '点出舌尖放在牙齿之间读的那一块。';
  if (item.focus==='a' || item.focus==='e' || item.focus==='i' || item.focus==='o' || item.focus==='u')
    return '慢慢读，点出短元音。';
  if (['ai','ay','oa'].includes(item.focus)) return '哪两个字母一起发长元音？';
  if (item.focus==='y') return '点出开头的辅音。';
  if (item.focus==='ch' || item.focus==='sh' || item.focus==='ck') return '哪一块发 '+({ch:'/tʃ/',sh:'/ʃ/',ck:'/k/'}[item.focus])+'？';
  return item.focus.length===2 ? '听末尾相连的两个辅音，点出这一块。' : '点出最后听到的辅音。';
}

// Contrast the same spelling, or two different ways to make a similar sound.
function contrast(item: PracticeWord) {
  const pairs: Record<string,string> = {
    this:'thin',thin:'this',bike:'big',make:'man',home:'hot',black:'desk',desk:'black',
    boat:'note',note:'boat',play:'train',train:'play',up:'it',yes:'in',in:'on',
    and:'at',on:'in',milk:'desk',fish:'check',red:'bed',it:'in',
  };
  return bank.get(pairs[item.word]) ?? sets.flat().find(other=>other!==item && other.focus===item.focus);
}
