import { benchElements, setupBench, revealLabel } from './bench';
import { rovingGroup } from '../../packages/ui/input';
import { tvParts } from './data/tv-circuit-parts';
import {
  applyTvAction, checkTvQuizAnswer, createTvState, deriveTvSnapshot, TV_QUIZ_QUESTIONS,
  type TvAction, type TvScreenState, type TvSnapshot,
} from './tv-circuit-model';
import type { mountTv3d, TvPartId, TvSceneState } from './tv-circuit-3d';

type Mode = 1|2|3|4;
type View = TvSceneState['cameraView'];
type Question = typeof TV_QUIZ_QUESTIONS[number]['id'];
const modes = ['拆看电视','调色试听','分工原理','排查故障'];
const views:Record<View,string>={overview:'机背全景','front-screen':'正面屏幕','psu-closeup':'电源板近景','tcon-closeup':'逻辑板近景'};
const channels=[['red','红','#b85f59'],['green','绿','#5d8e66'],['blue','蓝','#5779a6']] as const;
const presets=[
  {id:'warm',label:'温暖黄色',red:100,green:85,blue:10},
  {id:'cyan',label:'青绿光',red:12,green:94,blue:92},
  {id:'white',label:'纯白全开',red:100,green:100,blue:100},
] as const;
const faults=[
  ['backlightCableConnected','LED 背光线'],
  ['tconCableConnected','T-CON 排线'],
  ['speakerCableConnected','扬声器插头'],
  ['wallPlugged','墙上插头'],
] as const;
const screenLabels:Record<TvScreenState,string>={
  'off-no-power':'全机无电',standby:'红灯待机','dark-image-no-backlight':'黑屏无背光','white-glow-no-image':'白亮无图','normal-picture':'画面正常',
};
const safety='现实中，拔掉墙插后，电源板的高压电容仍可能存有余电。孩子只研究屏幕里的模型，绝不能拆开真实电视后盖。';
const root=document.querySelector<HTMLElement>('.tv-page')!;
const poster=root.querySelector<HTMLElement>('.stage-poster')!;
const { $, $$, setText, text, pressed } = benchElements(root);
const button=(key:string,value:string|number,label:string)=>`<button type="button" data-${key}="${value}" aria-pressed="false">${label}</button>`;
const panel=(id:Mode,className:string)=>`<section id="tv-panel-${id}" role="tabpanel" aria-labelledby="tv-tab-${id}" class="${className}"${id===1?'':' hidden'}>`;
const readings=()=>`<dl class="tv-readings">
  <div><dt>屏幕</dt><dd data-reading="screen">画面正常</dd></div><div><dt>整机功率</dt><dd data-reading="watts"></dd></div>
  <div><dt>扬声器</dt><dd data-reading="audio"></dd></div><div><dt>指示灯</dt><dd data-reading="lamp"></dd></div>
</dl>`;
const slider=(key:string,label:string,value:number)=>`<label class="tv-range" for="${key}">${label}<output data-value="${key}">${value}%</output><input id="${key}" type="range" min="0" max="100" value="${value}" data-range="${key}"></label>`;

root.innerHTML=`
<header><h1>电视黑屏了，喇叭还能响吗？</h1></header>
<div class="tv-tabs" role="tablist" aria-label="选择观察方式">${modes.map((name,i)=>`<button type="button" id="tv-tab-${i+1}" role="tab" aria-controls="tv-panel-${i+1}" data-mode="${i+1}">${name}</button>`).join('')}</div>

${panel(1,'tv-layout first-look')}
  <section class="tv-card first-action" aria-labelledby="experiment-title">
    <h2 id="experiment-title">试着单独关掉背光或图像</h2>
    <svg class="experiment-picture" viewBox="0 0 300 92" aria-hidden="true">
      <rect x="5" y="7" width="136" height="76" rx="7" fill="#233948"/>
      <rect id="display-light" x="10" y="12" width="126" height="66" rx="3"/>
      <g id="display-scene">
        <circle cx="104" cy="31" r="12" fill="#ffda71"/>
        <path d="M10 64l37-33 47 47H10" fill="#146d77"/><path d="M35 78l48-30 21 13 16-8 16 10v15" fill="#3fb398"/>
      </g>
      <g text-anchor="start">
        <text id="light-state" x="164" y="23"></text><text id="image-state" x="164" y="51"></text><text id="audio-state" x="164" y="79"></text>
      </g>
    </svg>
    <div class="first-buttons"><button type="button" id="light-test"></button><button type="button" id="image-test"></button><button type="button" id="sound-test"></button><button type="button" data-listen>试听</button><button type="button" id="tv-reset">复原</button></div>
    <p class="first-result" role="status"></p>
  </section>
  <div class="first-scene" id="overview-slot"></div>
  <aside class="tv-card tv-aside">
    <h2 id="part-title"></h2><p id="part-explanation"></p>
    <a id="part-material" tabindex="0" target="_top">查看材料来源 →</a>
    ${readings()}<button type="button" data-power aria-pressed="true">切到待机</button>
    <p class="tv-safety">${safety}</p>
  </aside>
</section>

${panel(2,'tv-layout tv-image')}
  <div>
    <div id="image-slot"></div>
    <article class="tv-card tv-pixel"><h2>放大一格像素</h2><div id="pixel-diagram" class="tv-diagram"></div></article>
  </div>
  <aside class="tv-card tv-aside">
    <h2>调一调三种色光</h2>
    ${channels.map(([id,label],i)=>slider(id,label,[85,65,25][i])).join('')}
    <div class="tv-options" id="preset-choices" role="group" aria-label="颜色预设">${presets.map(({id,label})=>button('preset',id,label)).join('')}</div>
    <p id="mix-feedback" class="tv-note" role="status"></p>
    <div class="tv-sound">
      <h3>听见振膜震动</h3>${slider('volume','音量',60)}
      <div class="tv-bars" aria-hidden="true">${[6,10,14,18,13,9,6].map(h=>`<span style="--bar-height:${h}px"></span>`).join('')}</div>
      <div class="tv-options"><button type="button" data-mute aria-pressed="false">静音</button><button type="button" data-listen>试听短音</button></div>
      <p id="sound-feedback" class="tv-muted" role="status"></p>
    </div>
    ${readings()}
  </aside>
</section>

${panel(3,'')}
  <div class="tv-options tv-mode-head" id="diagram-choices" role="group" aria-label="选择科学原理图">
    ${button('diagram','power','电源板怎样分路')}${button('diagram','lcd','液晶怎样成像')}
  </div>
  <div class="tv-layout" id="power-panel">
    <article class="tv-card"><h2>从墙插到三条供电路</h2><div class="tv-diagram" id="power-diagram"></div></article>
    <aside class="tv-card tv-aside"><h2>隔开强电，再分路</h2>
      <p>墙插送来 220 V 交流。保险丝保护线路，变压器用磁场把能量传到隔离的另一侧。</p>
      <p id="rail-feedback" class="tv-note" role="status"></p>
      <div class="tv-options"><button type="button" data-power aria-pressed="true">切到待机</button><button type="button" id="fuse-switch" aria-pressed="false">模拟保险丝断开</button></div>
    </aside>
  </div>
  <div class="tv-layout" id="lcd-panel" hidden>
    <article class="tv-card"><h2>白光穿过哪三层？</h2><div class="tv-diagram" id="lcd-diagram"></div></article>
    <aside class="tv-card tv-aside"><h2>背光、光阀和滤色片</h2>
      <p>背光提供白光。液晶和偏振片像小百叶窗，控制透光量。红、绿、蓝滤色片选出颜色。</p>
      <p id="lcd-feedback" class="tv-note" role="status"></p>
    </aside>
  </div>
</section>

${panel(4,'tv-layout tv-fault')}
  <div class="tv-scene-slot" id="fault-slot"></div>
  <aside class="tv-card tv-aside tv-fault-controls">
    <h2>拔一根线，观察变化</h2>${readings()}
    <div class="tv-options tv-fault-switches" role="group" aria-label="模型接线">${faults.map(([id,label])=>button('fault',id,`拔掉${label}`)).join('')}</div>
    <div class="tv-options"><button type="button" id="restore-tv">全部接好恢复正常</button><button type="button" data-listen>试听短音</button></div>
    <p class="tv-note" id="fault-feedback" role="status"></p><p class="tv-safety">${safety}</p>
  </aside>
  <article class="tv-card tv-quiz">
    <h2>判断一下</h2>
    <div class="tv-options" id="question-choices" role="group" aria-label="选择判断题">${TV_QUIZ_QUESTIONS.map(({id})=>button('question',id,`第 ${id} 题`)).join('')}</div>
    ${TV_QUIZ_QUESTIONS.map(({id,prompt,choices})=>`<div data-quiz-panel="${id}"${id===1?'':' hidden'}><h3>${prompt}</h3>
      <div class="tv-options" role="group" aria-label="选择答案">${choices.map(choice=>button('answer',choice.id,choice.label)).join('')}</div></div>`).join('')}
    <p class="tv-note" id="quiz-feedback" role="status">选一个答案看看。</p>
  </article>
</section>
<footer class="tv-card tv-rules">
  <details><summary>科学来源与模型说明</summary><p>示意电压、功耗及故障表现因真实机型而异。背光供电也可能超过安全低压范围。试听声音是合成的短音。</p>
  <a href="./tv-circuit-sources.md" tabindex="0" target="_blank" rel="noopener">看科学来源 →</a></details>
</footer>`;

const scenePanel=document.createElement('article');
scenePanel.className='tv-card';
scenePanel.innerHTML=`
<div class="tv-options tv-views" role="group" aria-label="切换视角">${Object.entries(views).map(([id,label])=>button('camera-view',id,label)).join('')}</div>
<div class="tv-stage" id="tv-stage" tabindex="0" role="group" aria-label="电视机三维演示。可点击部件，或用下方按钮查看。方向键切换视角。"></div>
<p class="tv-note" id="no-webgl" role="status" hidden>三维暂时打不开，可以继续用按钮和原理图做实验。</p>
<div class="tv-options tv-shell" role="group" aria-label="后盖透视">${[0,30,65,100].map(value=>button('reveal',value,revealLabel(value))).join('')}</div>
<ul class="tv-legend" aria-label="通路颜色"><li><i class="voltage"></i>220 V 强电</li><li><i></i>5 V 待机</li><li><i class="power"></i>12 V 与背光</li><li><i class="video"></i>图像信号</li></ul>
<div class="tv-options tv-parts" role="group" aria-label="查看电视部件">${Object.entries(tvParts).map(([id,part])=>button('part',id,part.label)).join('')}</div>`;
$('#overview-slot').append(scenePanel);
const host=$('#tv-stage');
const bench = setupBench(host, poster, tvParts, views, [
  ['psu-board', '电源板', 309, 217, 'psu-closeup'],
  ['tcon-board', '逻辑板', 443, 116, 'tcon-closeup'],
  ['backlight-and-speakers', '扬声器', 239, 312, 'overview'],
  ['main-board', '主板', 577, 246, 'overview'],
], (id, level, view) => {
  selectedPart = id;
  shellReveal = level;
  if (view) cameraView = view;
}, render);
root.removeAttribute('aria-busy');

let circuit=createTvState();
let mode:Mode=1;
let cameraView:View='overview';
let shellReveal=65;
let selectedPart:TvPartId|null=null;
let diagram:'power'|'lcd'='power';
let question:Question=1;
const answers:Partial<Record<Question,string>>={};
let scene:ReturnType<typeof mountTv3d>|undefined;
let disposed=false;
const slots={1:'#overview-slot',2:'#image-slot',4:'#fault-slot'} as const;

function svg(label:string,height:number,content:string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ${height}" role="img" aria-label="${label}">${content}</svg>`;
}
function caption(x:number,y:number,label:string,fill='#55473b') {
  return `<text data-svg-caption x="${x}" y="${y}" text-anchor="middle" fill="${fill}">${label}</text>`;
}
function stroke(d:string,color:string,active=true,width=4) {
  return `<path data-svg-obstacle d="${d}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}"${active?'':' stroke-dasharray="7 7"'}/>`;
}
function rect(x:number,y:number,w:number,h:number,fill:string,ink:string='#827563',rx=10) {
  return `<rect data-svg-obstacle x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${ink}" stroke-width="2"/>`;
}
function circle(x:number,y:number,r:number,fill:string) {
  return `<circle data-svg-obstacle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
}
function arrow(x:number,to:number,y:number,color:string,active=true) {
  return `${stroke(`M${x} ${y}H${to-10}`,color,active)}<path data-svg-obstacle d="M${to-12} ${y-6}l12 6-12 6z" fill="${color}"/>`;
}

function renderPower(s:TvSnapshot) {
  const inert='#a39687', primary=s.rail220vActive?'#b75d3d':inert;
  const branch=[
    {label:'5 V 待机',x:589,y:116,active:s.rail5vActive,color:'#438379',fill:'#dceee6'},
    {label:'12 V 主板和扬声器',x:589,y:270,active:s.rail12vActive,color:'#a87a32',fill:'#f6e8c8'},
    {label:'LED 背光供电',x:589,y:424,active:s.railBacklightActive,color:'#9a7848',fill:'#f4e8d1'},
  ];
  $('#power-diagram').innerHTML=svg('墙插、保险丝和变压器隔离后的三条供电路径',505,`
    ${caption(78,171,'220 V 墙插')}${caption(221,171,'保险丝')}${caption(383,35,'隔离边界','#835341')}
    ${caption(150,388,'一次侧有危险高压','#87503d')}
    ${rect(41,220,74,60,'#f2e1d4',primary)}
    ${stroke('M57 249c7-15 14-15 21 0s14 15 21 0',primary)}
    ${stroke('M115 250H183',primary,s.wallPlugged)}
    ${rect(183,232,76,36,'#f2e1d4',primary,7)}
    ${stroke(s.fuseIntact?'M196 250h50':'M196 250h15m20 0h15',primary)}
    ${stroke('M259 250H318',primary,s.rail220vActive)}
    ${stroke('M318 250h12v-19c-16 0-16-11 0-11-16 0-16-11 0-11-16 0-16-11 0-11v-12',primary)}
    ${stroke('M383 83V355','#a5785d',false,2)}
    ${stroke('M414 186v12c16 0 16 11 0 11 16 0 16 11 0 11 16 0 16 11 0 11v19h12',s.rail5vActive?'#438379':inert)}
    ${stroke('M427 116V424',s.rail5vActive?'#707e76':inert,s.rail5vActive)}
    ${branch.map(({label,x,y,active,color,fill})=>`${caption(x,y-66,label)}
      ${arrow(428,x-53,y,active?color:inert,active)}
      ${rect(x-53,y-23,106,46,active?fill:'#ede6da',active?color:inert)}
      ${stroke(`M${x-20} ${y-5}h40m-40 10h10m5 0h10m5 0h10`,active?color:inert,true,3)}`).join('')}`);
  const note=!s.rail5vActive?'电源路径断开，三路输出都停了。':
    !s.powerOn?'待机时，只有 5 V 仍给遥控接收电路供电。':
    !s.railBacklightActive?'背光供电已断。5 V 和 12 V 仍在工作。':'开机时，待机、主板和背光三条路都在工作。';
  text('#rail-feedback',note);
}

function renderLcd(s:TvSnapshot) {
  const lights=s.railBacklightActive;
  const signal=s.tconSignalActive;
  const level=(s.red+s.green+s.blue)/300;
  const lamp=lights?'#fff5c7':'#d4cdc1';
  const ray=lights?'#b99550':'#a89b8d';
  const shutters=Array.from({length:5},(_,i)=>{
    const y=161+i*18;
    return stroke(`M249 ${y}l51 ${signal?Math.round((level-.5)*11):0}`,signal?'#527c79':'#a89b8d',true,5);
  }).join('');
  $('#lcd-diagram').innerHTML=svg('电视白光依次通过液晶光阀和三色滤色片',387,`
    ${caption(91,44,'LED 背光')}${caption(272,44,'液晶光阀')}${caption(448,44,'RGB 滤色片')}${caption(626,44,'屏幕画面')}
    ${rect(39,134,104,126,lamp,'#b49460')}
    ${[66,93,120].map(x=>[159,190,224].map(y=>circle(x,y,6,lights?'#c89c55':'#a39784')).join('')).join('')}
    ${arrow(144,219,196,ray,lights)}
    ${rect(219,134,106,126,'#e2efea','#64837e')}${shutters}
    ${arrow(326,394,196,ray,lights&&signal)}
    ${rect(394,134,108,126,'#eae4db','#8c7b67')}
    ${channels.map(([, ,color],i)=>rect(406+i*29,150,23,95,color,color,3)).join('')}
    ${arrow(503,573,196,ray,lights&&signal)}
    ${rect(574,134,104,126,s.rgbMix.cssColor,'#836e57')}
    ${caption(91,344,'提供白光')}${caption(272,344,'调节透光量')}${caption(448,344,'选出三种色光')}${caption(626,344,'色光叠加')}`);
  text('#lcd-feedback',s.rgbMix.description);
}

function renderPixel(s:TvSnapshot) {
  const pixels=channels.map(([id,label,color],i)=>{
    const x=78+i*151, percent=s[id], opening=Math.max(0,Math.round(percent*.82));
    return `${rect(x,16,95,96,'#e7e2d9','#9b8e7b',7)}
      ${rect(x+8,24,79,80,'#cec5b7','#a49684',3)}
      ${opening>0?`<rect x="${x+8}" y="${104-opening}" width="79" height="${opening}" rx="3" fill="${color}"/>`:''}
      ${caption(x+47,157,`${label} ${percent}%`,color)}`;
  }).join('');
  $('#pixel-diagram').innerHTML=svg('RGB 三个亚像素的开合比例',181,`${pixels}${arrow(487,542,65,'#9b846d')}
    ${rect(546,16,104,96,s.rgbMix.cssColor,'#8d7965',7)}${caption(598,157,'混合结果')}`);
}
function faultCopy(s:TvSnapshot) {
  switch(s.screenState) {
    case 'off-no-power': return '电源断开，屏幕、扬声器和指示灯都停了。';
    case 'standby': return '红灯亮着。5 V 待机电路还在等开机指令。';
    case 'dark-image-no-backlight':
      if(!s.tconSignalActive) return '背光和图像信号都断了，屏幕发黑。看看扬声器一栏有什么变化。';
      return s.audioActive?'黑屏但有声。图像信号还在，只是背光没了。':'屏幕发黑，背光已经断开。声音通路此时也没有输出。';
    case 'white-glow-no-image': return '屏幕亮着白光。背光还在，逻辑板的图像信号断了。';
    default: return !s.speakerCableConnected?'画面正常。扬声器插头拔掉后，振膜停了。':
      s.audioActive?'画面和声音都正常。试着拔一根线，再比一比。':'画面正常，音量或静音设置让振膜停了。';
  }
}

let audioContext:AudioContext|undefined;
let activeSample:GainNode|undefined;
function adjustSample(s:TvSnapshot) {
  if(!audioContext||!activeSample) return;
  activeSample.gain.setTargetAtTime(s.audioActive?s.volume*.00065:0,audioContext.currentTime,.025);
}
function playSample() {
  if(activeSample||!deriveTvSnapshot(circuit).audioActive||!window.AudioContext) return;
  try {
    audioContext??=new AudioContext();
    const context=audioContext;
    const start=context.currentTime;
    const mixed=context.createGain();
    const envelope=context.createGain();
    mixed.gain.value=0;
    mixed.connect(envelope);
    envelope.gain.setValueAtTime(0,start);
    envelope.gain.linearRampToValueAtTime(.8,start+.09);
    envelope.gain.setValueAtTime(.8,start+1.7);
    envelope.gain.linearRampToValueAtTime(0,start+1.99);
    envelope.connect(context.destination);
    const tone=context.createOscillator();
    tone.type='sine';
    tone.frequency.setValueAtTime(392,start);
    tone.frequency.setValueAtTime(523.25,start+.65);
    tone.frequency.setValueAtTime(440,start+1.29);
    tone.connect(mixed);
    activeSample=mixed;
    tone.onended=()=>{
      mixed.disconnect();
      envelope.disconnect();
      tone.disconnect();
      if(activeSample===mixed) activeSample=undefined;
    };
    tone.start(start);
    tone.stop(start+2);
    adjustSample(deriveTvSnapshot(circuit));
    void context.resume().catch(()=>undefined);
  }catch{
    activeSample=undefined;
  }
}
function stopSample() {
  if(audioContext&&activeSample) activeSample.gain.setValueAtTime(0,audioContext.currentTime);
  activeSample=undefined;
}
function renderQuiz() {
  pressed('[data-question]',node=>Number(node.dataset.question)===question);
  for(const node of $$('[data-quiz-panel]')) node.hidden=Number(node.dataset.quizPanel)!==question;
  for(const node of $$('[data-answer]')) {
    const id=Number(node.closest<HTMLElement>('[data-quiz-panel]')!.dataset.quizPanel) as Question;
    node.setAttribute('aria-pressed',String(node.dataset.answer===answers[id]));
  }
  const answer=answers[question], feedback=$('#quiz-feedback');
  if(!answer){
    delete feedback.dataset.correct;
    setText(feedback,'选一个答案看看。');
    return;
  }
  const result=checkTvQuizAnswer(question,answer);
  feedback.dataset.correct=String(result.correct);
  setText(feedback,`${result.correct?'答对了。':'再看一眼现象。'}${result.message}`);
}
function render() {
  bench.sync(selectedPart, shellReveal, mode);
  const s=deriveTvSnapshot(circuit);
  $('#display-light').setAttribute('fill',s.screenState==='normal-picture'?'#94e3fc':s.railBacklightActive?'#fff':'#10161d');
  $('#display-scene').setAttribute('visibility',s.screenState==='normal-picture'?'visible':'hidden');
  text('#light-state',s.railBacklightActive?'背光　亮着':'背光　熄灭');
  text('#image-state',s.tconSignalActive?'图像　有信号':'图像　无信号');
  text('#audio-state',s.audioActive?'声音　通路开':'声音　通路关');
  text('#light-test',s.backlightCableConnected?'关背光':'开背光');
  text('#image-test',s.tconCableConnected?'关图像':'开图像');
  text('#sound-test',s.muted?'出声':'静音');
  text('.first-result',!s.rail12vActive?'电视没开机。点复原，再观察三个通路。':
    (!s.railBacklightActive?'没了背光，屏幕就暗了。':!s.tconSignalActive?'只剩背光，屏幕亮着却没有图像。':'背光照亮屏幕，液晶控制明暗和颜色。')+
    (s.audioActive?'喇叭仍能发声，点试听。':'声音通路关了，不影响画面。'));
  const report={
    screen:screenLabels[s.screenState],
    watts:`${s.powerWatts} W`,
    audio:s.audioActive?'有声':'无声',
    lamp:!s.rail5vActive?'熄灭':s.powerOn?'绿灯':'红灯',
  };
  for(const node of $$('[data-reading]')) setText(node,report[node.dataset.reading as keyof typeof report]);
  for(const node of $$('[data-power]')) {
    (node as HTMLButtonElement).disabled=!s.rail220vActive;
    node.setAttribute('aria-pressed',String(s.powerOn));
    setText(node,s.powerOn?'切到待机':'开机');
  }
  for(const node of $$('[data-listen]')) (node as HTMLButtonElement).disabled=!s.audioActive;
  for(const input of $$('[data-range]') as HTMLInputElement[]){
    const id=input.dataset.range as 'red'|'green'|'blue'|'volume';
    input.value=String(s[id]);
    text(`[data-value="${id}"]`,`${s[id]}%`);
  }
  for(const node of $$('[data-fault]')){
    const [id,label]=faults.find(([key])=>key===node.dataset.fault)!;
    node.setAttribute('aria-pressed',String(!s[id]));
    setText(node,`${s[id]?'拔掉':'接回'}${label}`);
  }
  const part=tvParts[selectedPart??'psu-board'];
  text('#part-title',part.title);
  text('#part-explanation',part.explanation);
  $<HTMLAnchorElement>('#part-material').href=`../?play=structure-explorer&material=${part.material}`;
  pressed('[data-camera-view]',el=>el.dataset.cameraView===cameraView);
  pressed('[data-reveal]',el=>Number(el.dataset.reveal)===shellReveal);
  pressed('[data-part]',el=>el.dataset.part===selectedPart);
  $('.tv-parts').hidden=mode!==1;
  $('.tv-shell').hidden=mode!==1;
  $('.tv-legend').hidden=mode!==1;
  $<HTMLImageElement>('.stage-poster img').src=cameraView==='front-screen'?'../structure-explorer/tv-circuit-front-preview.svg':'../structure-explorer/tv-circuit-preview.svg';

  if(mode===2){
    renderPixel(s);
    text('#mix-feedback',s.screenState==='normal-picture'?`${s.rgbMix.name}。${s.rgbMix.description}`:s.rgbMix.description);
    $('#mix-feedback').dataset.color=s.rgbMix.name;
    for(const [i,bar] of $$('.tv-bars span').entries()) bar.dataset.on=String(s.audioActive&&i<(s.volume/100)*7);
    pressed('[data-mute]',()=>s.muted);
    setText($('[data-mute]'),s.muted?'取消静音':'静音');
    pressed('[data-preset]',el=>presets.some(p=>p.id===el.dataset.preset&&p.red===s.red&&p.green===s.green&&p.blue===s.blue));
    text('#sound-feedback',s.audioActive?`振膜随音频信号震动，当前音量为 ${s.volume}%。`:'振膜此时不震动。再看看电源、插头和静音开关。');
  }
  if(mode===3){
    $('#power-panel').hidden=diagram!=='power';
    $('#lcd-panel').hidden=diagram!=='lcd';
    pressed('[data-diagram]',el=>el.dataset.diagram===diagram);
    pressed('#fuse-switch',()=>!s.fuseIntact);
    text('#fuse-switch',s.fuseIntact?'模拟保险丝断开':'恢复保险丝');
    if(diagram==='power') renderPower(s); else renderLcd(s);
  }
  if(mode===4){
    text('#fault-feedback',faultCopy(s));
    renderQuiz();
  }
  if(mode!==3) scene?.update({...s,shellReveal,cameraView,selectedPart});
  adjustSample(s);
  roving.forEach(group=>group.refresh());
}

function changeMode(next:Mode) {
  if(next!==mode){
    scene?.setActive(false);
    if(next!==3) $(slots[next]).append(scenePanel);
    cameraView=next===2||next===4?'front-screen':'overview';
    if(next!==2&&next!==4) stopSample();
  }
  mode=next;
  for(const [i] of modes.entries()) {
    $(`#tv-tab-${i+1}`).setAttribute('aria-selected',String(i+1===next));
    $(`#tv-panel-${i+1}`).hidden=i+1!==next;
  }
  scene?.setActive(next!==3);
  render();
}

function update(action:TvAction) {
  circuit=applyTvAction(circuit,action);
}
root.addEventListener('click',event=>{
  if(!(event.target instanceof Element)) return;
  const target=event.target.closest<HTMLButtonElement>('button');
  if(!target) return;
  const data=target.dataset;
  if(data.mode){changeMode(Number(data.mode) as Mode);return;}
  if(target.hasAttribute('data-listen')) {playSample();return;}
  if(target.closest('.first-buttons')) {
    cameraView='front-screen';
    if(target.id==='tv-reset') circuit=createTvState();
    else update({type:'toggle',field:target.id==='light-test'?'backlightCableConnected':target.id==='image-test'?'tconCableConnected':'muted'});
  } else if(data.cameraView) cameraView=data.cameraView as View;
  else if(data.reveal) shellReveal=Number(data.reveal);
  else if(data.part) bench.pick(data.part as TvPartId, target, true);
  else if(data.diagram) diagram=data.diagram as typeof diagram;
  else if(data.fault) update({type:'toggle',field:data.fault as typeof faults[number][0]});
  else if(data.question) question=Number(data.question) as Question;
  else if(data.answer) answers[question]=data.answer;
  else if(data.preset) {
    const item=presets.find(p=>p.id===data.preset)!;
    update({type:'set-rgb',red:item.red,green:item.green,blue:item.blue});
  }else if(target.hasAttribute('data-power')) update({type:'toggle',field:'powerOn'});
  else if(target.hasAttribute('data-mute')) update({type:'toggle',field:'muted'});
  else if(target.id==='fuse-switch') update({type:'toggle',field:'fuseIntact'});
  else if(target.id==='restore-tv') update({type:'restore-wiring'});
  else return;
  render();
});
root.addEventListener('input',event=>{
  if(!(event.target instanceof HTMLInputElement)||!event.target.dataset.range) return;
  const input=event.target;
  update({type:'set-percent',field:input.dataset.range as 'red'|'green'|'blue'|'volume',value:input.valueAsNumber});
  render();
});

const roving=[
  rovingGroup($('.tv-tabs'),{items:'button',columns:()=>4}),
  rovingGroup($('.tv-views'),{items:'button',columns:()=>4}),
  rovingGroup($('.tv-fault-switches'),{items:'button',columns:()=>2}),
  ...$$('.tv-shell,.tv-parts,#preset-choices,#diagram-choices,#question-choices,[data-quiz-panel] .tv-options')
    .map(group=>rovingGroup(group,{items:'button'})),
];
document.addEventListener('visibilitychange',()=>{if(document.hidden) stopSample();});
window.addEventListener('pagehide',event=>{
  stopSample();
  scene?.setActive(false);
  if(event.persisted) return;
  disposed=true;
  if(audioContext) void audioContext.close().catch(()=>undefined);
  roving.forEach(group=>group.destroy());
  scene?.destroy();
});
window.addEventListener('pageshow',event=>{
  if(event.persisted){scene?.setActive(mode!==3);render();}
});
Object.defineProperty(window,'tvCircuitDemo',{value:Object.freeze({
  state:()=>({mode,cameraView,shellReveal,selectedPart,diagram,question,ready:host.dataset.threeReady==='true',...deriveTvSnapshot(circuit)}),
})});

changeMode(1);
void import('./tv-circuit-3d').then(({mountTv3d})=>{
  if(disposed) return;
  scene=mountTv3d(host,id=>{
    if(mode!==1) return;
    bench.pick(id,host);
    render();
  });
  scene.setActive(mode!==3);
  render();
}).catch(()=>{if(!disposed) bench.fallback();});
