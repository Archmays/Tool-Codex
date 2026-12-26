import { benchElements, setupBench, revealLabel } from './bench';
import { rovingGroup } from '../../packages/ui/input';
import { fridgeParts } from './data/fridge-cooling-parts';
import {
  applyFridgeAction, checkFridgeQuizAnswer, createFridgeState, deriveFridgeSnapshot, FRIDGE_QUIZ_QUESTIONS,
  type FridgeAction, type FridgeSnapshot, type FridgeOperatingState,
} from './fridge-cooling-model';
import type { mountFridge3d, FridgePartId, FridgeSceneState } from './fridge-cooling-3d';

type Mode=1|2|3|4;
type View=FridgeSceneState['cameraView'];
type Question=typeof FRIDGE_QUIZ_QUESTIONS[number]['id'];
const modes = ['拆看冰箱','比比冷热','搬热循环','排查故障'];
const views:Record<View,string>={overview:'全景','compressor-closeup':'压缩机近景','interior-feel':'箱内分区','rear-coil':'后背散热'};
const faults=[
  {field:'doorClosed',set:'没关严冰箱门',clear:'把冰箱门关好',normal:true},
  {field:'rearClear',set:'后背贴紧墙壁',clear:'让后背通风',normal:true},
  {field:'warmSoupLoaded',set:'放进一锅热汤',clear:'取出热汤',normal:false},
  {field:'plugged',set:'拔掉墙上插头',clear:'接回墙上插头',normal:true},
] as const;
const statusLabels:Record<FridgeOperatingState,string>={
  'normal-cooling':'正在搬热','standby-reached':'暂停保温','door-open-leak':'门缝漏热',
  'rear-blocked-overheat':'后背过热','heavy-heat-load':'热汤带来负荷','power-off-warming':'断电后回温',
};
const safety='别用尖东西铲冰霜，刺破管路可能漏出可燃制冷剂。压缩机和后背散热部件可能烫手，别伸手摸，通风缝也别堵住。';
const root=document.querySelector<HTMLElement>('.fr-page')!;
const poster=root.querySelector<HTMLElement>('.stage-poster')!;
const { $, $$, setText, text, pressed } = benchElements(root);
const button=(key:string,value:string|number,label:string)=>`<button type="button" data-${key}="${value}" aria-pressed="false">${label}</button>`;
const panel=(id:Mode,className:string)=>`<section id="fr-panel-${id}" role="tabpanel" aria-labelledby="fr-tab-${id}" class="${className}"${id===1?'':' hidden'}>`;
const readings=()=>`<dl class="fr-readings" aria-live="polite">
  <div><dt>冷冻室</dt><dd data-reading="freezer"></dd></div><div><dt>冷藏室</dt><dd data-reading="fridge"></dd></div>
  <div><dt>后背散热管</dt><dd data-reading="rear"></dd></div><div><dt>整机功率</dt><dd data-reading="power"></dd></div>
</dl>`;
const ledgerReadings=()=>`<dl class="fr-heat-values">
  <div><dt>箱内吸热</dt><dd data-reading="moved"></dd></div><div><dt>压缩机做功</dt><dd data-reading="work"></dd></div><div><dt>后背排热</dt><dd data-reading="rejected"></dd></div>
</dl>`;
root.innerHTML=`
<header><h1>冰箱里面冷，背后为什么热？</h1></header>
<div class="fr-tabs" role="tablist" aria-label="选择观察方式">${modes.map((name,i)=>`<button type="button" id="fr-tab-${i+1}" role="tab" aria-controls="fr-panel-${i+1}" data-mode="${i+1}">${name}</button>`).join('')}</div>
${panel(1,'fr-layout first-look')}
  <section class="fr-card first-action" aria-labelledby="experiment-title">
    <h2 id="experiment-title">门没关好，十分钟后会怎样？</h2>
    <svg class="experiment-picture" viewBox="0 0 300 92" aria-hidden="true">
      <rect x="20" y="6" width="108" height="80" rx="9" fill="#d8f3ff"/>
      <path id="cold-door" d="M23 10v72" stroke="#2285ad" stroke-width="6" stroke-linecap="round"/>
      <g id="heat-in" fill="#d55316"><path d="M0 43h20v-6l12 10-12 10v-6H0z"/></g>
      <g fill="#16547d"><text x="77" y="36" id="door-state"></text><text x="77" y="64" id="inside-temp"></text></g>
      <g id="heat-transfer" fill="#d56118"><path d="M135 43h25v-7l13 11-13 11v-7h-25z"/></g>
      <rect x="180" y="6" width="116" height="80" rx="9" fill="#ffe6ce"/>
      <g fill="#913810"><text x="238" y="36">背后散热管</text><text x="238" y="64" id="coil-temp"></text></g>
    </svg>
    <div class="first-buttons"><button type="button" id="door-test"></button><button type="button" id="ten-minutes">过10分钟</button><button type="button" id="fridge-reset">回到起点</button></div>
    <p class="first-result" role="status"></p>
  </section>
  <div class="first-scene" id="overview-slot"></div>
  <aside class="fr-card fr-aside">
    <h2 id="part-title"></h2><p id="part-explanation"></p><div id="part-materials" class="fr-materials"></div>
    ${readings()}
    <div class="fr-options"><button type="button" id="power-toggle" aria-pressed="true">断开电源</button><button type="button" id="pause-toggle" aria-pressed="false">暂停搬热</button></div>
    <p class="fr-note" id="overview-status" role="status"></p><p class="fr-safety">${safety}</p>
  </aside>
</section>
${panel(2,'fr-layout fr-thermal')}
  <div id="thermal-slot"></div>
  <aside class="fr-card fr-aside">
    <h2>里面降温，后背排热</h2>${readings()}
    <div class="fr-options fr-levels" id="level-choices" role="group" aria-label="制冷档位">${['柔冷','标准','强冷'].map((label,i)=>button('level',i+1,`${i+1} ${label}`)).join('')}</div>
    <div class="fr-actions"><button id="soup-toggle" type="button" aria-pressed="false">放进一锅刚出锅的热汤</button><button type="button" data-step>推进时间 · 加 10 分钟</button></div>
    <p class="fr-note" id="thermal-status" role="status"></p>
    <h3>热量账单</h3>${ledgerReadings()}<p class="fr-muted">整机用电另计。账单只把压缩机做功加到箱内吸热上。</p>
  </aside>
</section>
${panel(3,'')}
  <div class="fr-options fr-mode-head" id="diagram-choices" role="group" aria-label="选择原理图">
    ${button('diagram','cycle','四步相变循环')}${button('diagram','ledger','热量去哪儿了')}
  </div>
  <div class="fr-layout" id="cycle-panel">
    <article class="fr-card"><h2>跟着制冷剂走一圈</h2><div class="fr-diagram" id="svg-cycle"></div></article>
    <aside class="fr-card fr-aside"><h2>同一股制冷剂，换了状态</h2>
      <p>蒸发时从箱内吸热，冷凝时把热放到屋里。压缩机和毛细管让制冷剂在高压、低压两边循环。</p>
      <p id="cycle-status" class="fr-note" role="status"></p>
      <div class="fr-options"><button type="button" data-schematic-power>断开电源看变化</button></div>
    </aside>
  </div>
  <div class="fr-layout" id="ledger-panel" hidden>
    <article class="fr-card"><h2>后背多排出的热从哪来？</h2><div class="fr-diagram" id="svg-heat-ledger"></div></article>
    <aside class="fr-card fr-aside"><h2>两笔合起来，才是排热</h2>
      <p>后背排热等于箱内搬出的热，加上压缩机做功。冰箱门敞开时，两笔热量仍都回到同一个房间。</p>
      <p id="ledger-status" class="fr-note" role="status"></p>
      <div class="fr-options"><button type="button" data-schematic-power>断开电源看变化</button></div>
    </aside>
  </div>
</section>
${panel(4,'fr-layout fr-fault')}
  <div class="fr-scene-slot" id="fault-slot"></div>
  <aside class="fr-card fr-aside fr-fault-controls">
    <h2>改一处，看看哪里变热</h2>${readings()}
    <div class="fr-options fr-fault-switches" role="group" aria-label="设置观察情景">${faults.map(({field,set})=>button('fault',field,set)).join('')}</div>
    <div class="fr-options"><button type="button" id="restore-fridge">恢复正常运行</button><button type="button" data-step>加 10 分钟</button></div>
    <p class="fr-note" id="fault-status" role="status"></p>
  </aside>
  <article class="fr-card fr-quiz">
    <h2>判断一下</h2>
    <div class="fr-options" id="question-choices" role="group" aria-label="选择判断题">${FRIDGE_QUIZ_QUESTIONS.map(({id})=>button('question',id,`第 ${id} 题`)).join('')}</div>
    ${FRIDGE_QUIZ_QUESTIONS.map(({id,prompt,choices})=>`<div data-quiz-panel="${id}"${id===1?'':' hidden'}><h3>${prompt}</h3>
      <div class="fr-options" role="group" aria-label="选择答案">${choices.map(choice=>button('answer',choice.id,choice.label)).join('')}</div></div>`).join('')}
    <p class="fr-note" id="quiz-feedback" role="status">选一个答案看看。</p>
  </article>
</section>
<footer class="fr-card fr-rules">
  <details><summary>科学来源与模型说明</summary><p>温度、功率和步进速度都是教学示意。热汤实验只比较一大锅汤带来的热负荷。现实中可把剩汤分到浅容器里并尽快冷藏。</p>
  <a href="./fridge-cooling-sources.md" tabindex="0" target="_blank" rel="noopener">看科学来源 →</a></details>
</footer>`;

const scenePanel=document.createElement('article');
scenePanel.className='fr-card';
scenePanel.innerHTML=`
<div class="fr-options fr-views" role="group" aria-label="切换视角">${Object.entries(views).map(([id,label])=>button('camera-view',id,label)).join('')}</div>
<div class="fr-stage" id="fridge-stage" tabindex="0" role="group" aria-label="冰箱三维剖面。点击部件或用下方按钮查看。方向键切换视角。"></div>
<p class="fr-note" id="no-webgl" role="status" hidden>三维暂时打不开，还能用按钮和原理图做实验。</p>
<div class="fr-options fr-shell" role="group" aria-label="外壳透视">${[0,30,65,100].map(value=>button('reveal',value,revealLabel(value))).join('')}</div>
<ul class="fr-legend" aria-label="制冷剂状态配色"><li><i class="cold"></i>低温吸热</li><li><i></i>蒸发成气体</li><li><i class="hot"></i>高温放热</li><li><i class="warm"></i>冷凝成液体</li></ul>
<div class="fr-options fr-parts" role="group" aria-label="查看冰箱部件">${Object.entries(fridgeParts).map(([id,part])=>button('part',id,part.label)).join('')}</div>`;
$('#overview-slot').append(scenePanel);
const host=$('#fridge-stage');
const bench = setupBench(host, poster, fridgeParts, views, [
  ['evaporator-coil', '蒸发器', 455, 120, 'interior-feel'],
  ['condenser-grid', '冷凝管', 602, 184, 'rear-coil'],
  ['foam-and-gasket', '门封', 341, 315, 'overview'],
  ['compressor-unit', '压缩机', 595, 344, 'compressor-closeup'],
], (id, level, view) => {
  selectedPart = id;
  shellReveal = level;
  if (view) cameraView = view;
}, render);
root.removeAttribute('aria-busy');

let circuit=createFridgeState();
let comparison='';
let mode:Mode=1;
let cameraView:View='overview';
let shellReveal=65;
let selectedPart:FridgePartId|null=null;
let diagram:'cycle'|'ledger'='cycle';
let question:Question=1;
const answers:Partial<Record<Question,string>>={};
let scene:ReturnType<typeof mountFridge3d>|undefined;
let disposed=false;
const slots={1:'#overview-slot',2:'#thermal-slot',4:'#fault-slot'} as const;

const degrees=(value:number)=>`${value.toFixed(1).replace('-','−')} °C`;
const watts=(value:number)=>`${value} W`;
function svg(label:string,height:number,content:string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ${height}" role="img" aria-label="${label}">${content}</svg>`;
}
function caption(x:number,y:number,label:string,color='#55473b') {
  return `<text data-svg-caption x="${x}" y="${y}" text-anchor="middle" fill="${color}">${label}</text>`;
}
function stroke(d:string,color:string,active=true,width=4) {
  return `<path data-svg-obstacle d="${d}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}"${active?'':' stroke-dasharray="8 8"'}/>`;
}
function rect(x:number,y:number,w:number,h:number,fill:string,color='#8c7e6c',rx=11) {
  return `<rect data-svg-obstacle x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${color}" stroke-width="2"/>`;
}
function arrow(from:number,to:number,y:number,color:string,active:boolean) {
  const dir=Math.sign(to-from);
  return `${stroke(`M${from} ${y}H${to-10*dir}`,color,active)}<path data-svg-obstacle d="M${to} ${y}l${-12*dir} -6v12z" fill="${color}"/>`;
}

function renderCycle(s:FridgeSnapshot) {
  const active=s.coolingActive;
  const cold=active?'#507f97':'#a49b8e', hot=active?'#ac6652':'#a49b8e', warm=active?'#9f7c40':'#a49b8e', teal=active?'#4d8174':'#a49b8e';
  $('#svg-cycle').innerHTML=svg('蒸发、压缩、冷凝和降压顺时针循环',568,`
    ${caption(165,50,'蒸发器吸热')}${caption(555,50,'压缩机升温')}
    ${rect(92,109,146,78,'#e1ecef',cold)}${stroke('M114 134h91v11h-82v11h82v11h-91',cold,true,6)}
    ${rect(482,109,146,78,'#f5e3d9',hot)}${stroke('M521 162v-22q0-18 18-18h32q18 0 18 18v22z',hot,true,5)}${stroke('M543 142h23m-11-9 11 9-11 9',hot,true,4)}
    ${arrow(239,481,148,teal,active)}${stroke('M629 148H684',hot,active)}${stroke('M684 148V422',hot,active)}
    ${caption(165,252,'液态 → 气态',cold)}${caption(555,252,'低压气 → 热气',hot)}
    ${caption(165,323,'毛细管降压')}${caption(555,323,'冷凝器放热')}
    ${rect(92,383,146,78,'#e4eee8',teal)}${stroke('M112 412h34l12 8h22l12-8h25m-105 17h34l12-8h22l12 8h25',teal,true,4)}
    ${rect(482,383,146,78,'#f3e9d5',warm)}${stroke('M503 401h103v12h-103v12h103v12h-103',warm,true,6)}
    ${arrow(683,629,422,hot,active)}${arrow(481,239,422,warm,active)}${stroke('M91 422H36',cold,active)}${stroke('M36 422V148',cold,active)}${arrow(37,91,148,cold,active)}
    ${caption(165,525,'高压液体 → 低温',teal)}${caption(555,525,'热气 → 高压液体',warm)}`);
  text('#cycle-status',active?'制冷剂沿箭头循环，温度和状态在四站间改变。':'压缩机停下了。虚线表示这时没有持续流动。');
}
function renderLedger(s:FridgeSnapshot) {
  const cold='#507f97',work='#af7059',out='#94764c';
  const parts=[
    {x:165,label:'箱内搬出的热',value:s.heatMovedW,color:cold,fill:'#dae7ec'},
    {x:555,label:'压缩机输入的功',value:s.compressorWorkW,color:work,fill:'#eedfd7'},
  ];
  $('#svg-heat-ledger').innerHTML=svg('箱内吸热加压缩机做功，等于后背排热',540,`
    ${parts.map(({x,label,value,color,fill})=>`${caption(x,49,label,color)}${caption(x,120,watts(value),color)}
      ${rect(x-74,173,148,30,fill,color,7)}${value?rect(x-67,180,Math.min(134,Math.max(9,value*.72)),16,color,color,4):''}
      ${stroke(`M${x} 205V267`,color,!!value)}${stroke(`M${x} 267H360`,color,!!value)}`).join('')}
    ${stroke('M360 267V320',out,s.coolingActive)}<path data-svg-obstacle d="M354 320h12l-6 11z" fill="${out}"/>
    ${rect(266,337,188,38,'#f0e4d0',out,8)}${s.rearRejectedW?rect(274,345,Math.min(172,s.rearRejectedW*.66),22,out,out,5):''}
    ${caption(360,441,'后背排到房间的热',out)}${caption(360,507,watts(s.rearRejectedW),out)}`);
  text('#ledger-status',`${watts(s.heatMovedW)} ＋ ${watts(s.compressorWorkW)} ＝ ${watts(s.rearRejectedW)}。每秒搬出的热量和输入的功一起排到房间。`);
}
function describe(s:FridgeSnapshot) {
  switch(s.operatingState){
    case 'power-off-warming': return '断电后，压缩机停转。箱里的温度会慢慢靠近室温。';
    case 'standby-reached': return '压缩机暂停。通电的温控电路仍在等下一次启动。';
    case 'door-open-leak': return '门缝让屋里的暖空气进来。压缩机继续运转，箱内仍不容易降温。';
    case 'rear-blocked-overheat': return '后背空气流不动。散热管更烫，压缩机用电更多，搬走的热却更少。';
    case 'heavy-heat-load': return '热汤给箱里添了不少热量。压缩机会多做功，把额外的热搬出去。';
    case 'normal-cooling': return `冷藏目标约 ${degrees(s.targetFridgeC)}。热量从箱里搬到后背，再散进房间。`;
  }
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
  const result=checkFridgeQuizAnswer(question,answer);
  feedback.dataset.correct=String(result.correct);
  setText(feedback,`${result.correct?'答对了。':'再看一次实验。'}${result.message}`);
}

let displayedPart:FridgePartId|undefined;
function render() {
  bench.sync(selectedPart, shellReveal, mode);
  const s=deriveFridgeSnapshot(circuit);
  text('#inside-temp',degrees(s.fridgeTempC));
  text('#coil-temp',degrees(s.rearCoilTempC));
  text('#door-state',s.doorClosed?'门已关好':'门开着');
  text('#door-test',s.doorClosed?'打开门':'关好门');
  $('#cold-door').setAttribute('transform',s.doorClosed?'':'rotate(15 23 10)');
  $('#heat-in').setAttribute('visibility',s.doorClosed?'hidden':'visible');
  $('#heat-transfer').setAttribute('visibility',s.coolingActive?'visible':'hidden');
  text('.first-result',comparison || (!s.plugged?'电源已断开。点回到起点，再比较开门和关门。':
    !s.doorClosed?'门一开，屋里的热就往里跑。过十分钟，比比开门和关门的温度。':
    s.coolingActive?'冰箱把里面的热搬到背后。打开门，看看热还会从哪儿来。':'已经足够冷，压缩机暂停搬热。'));
  const report={
    fridge:degrees(s.fridgeTempC),freezer:degrees(s.freezerTempC),rear:degrees(s.rearCoilTempC),power:watts(s.powerWatts),
    moved:watts(s.heatMovedW),work:watts(s.compressorWorkW),rejected:watts(s.rearRejectedW),
  };
  for(const node of $$('[data-reading]')) setText(node,report[node.dataset.reading as keyof typeof report]);

  const partId=selectedPart??'evaporator-coil';
  if(displayedPart!==partId){
    const part=fridgeParts[partId];
    const names={copper:'紫铜',rubber:'橡胶门封','polyurethane-foam':'保温泡沫',refrigerant:'制冷剂'} as const;
    text('#part-title',part.title);
    text('#part-explanation',part.explanation);
    $('#part-materials').innerHTML=part.materials.map(id=>`<a href="../?play=structure-explorer&amp;material=${id}" tabindex="0" target="_top">${names[id as keyof typeof names]} →</a>`).join('');
    displayedPart=partId;
  }
  text('#power-toggle',s.plugged?'断开电源':'接回电源');
  text('#pause-toggle',s.compressorRunning?'暂停搬热':'继续搬热');
  text('#soup-toggle',s.warmSoupLoaded?'从箱里取出热汤':'放进一锅刚出锅的热汤');
  $<HTMLButtonElement>('#pause-toggle').disabled=!s.plugged;
  pressed('#power-toggle',()=>s.plugged);
  pressed('#pause-toggle',()=>!s.compressorRunning);
  pressed('#soup-toggle',()=>s.warmSoupLoaded);
  pressed('[data-camera-view]',node=>node.dataset.cameraView===cameraView);
  pressed('[data-reveal]',node=>Number(node.dataset.reveal)===shellReveal);
  pressed('[data-part]',node=>node.dataset.part===selectedPart);
  pressed('[data-level]',node=>Number(node.dataset.level)===s.targetLevel);
  $('.fr-parts').hidden=mode!==1;
  $('.fr-legend').hidden=mode!==1;

  text('#overview-status',describe(s));
  text('#thermal-status',describe(s));
  for(const fault of faults){
    const active=s[fault.field]!==fault.normal;
    const selector=`[data-fault="${fault.field}"]`;
    pressed(selector,()=>active);
    text(selector,active?fault.clear:fault.set);
  }
  text('#fault-status',`${statusLabels[s.operatingState]}。${describe(s)}`);
  if(mode===3){
    $('#cycle-panel').hidden=diagram!=='cycle';
    $('#ledger-panel').hidden=diagram!=='ledger';
    pressed('[data-diagram]',node=>node.dataset.diagram===diagram);
    for(const node of $$('[data-schematic-power]')) setText(node,s.plugged?'断开电源看变化':'接回电源');
    if(diagram==='cycle') renderCycle(s); else renderLedger(s);
  }
  if(mode===4) renderQuiz();
  if(mode!==3) scene?.update({...s,compressorRunning:s.coolingActive,cameraView,shellReveal,selectedPart:mode===1?selectedPart:null});
  roving.forEach(group=>group.refresh());
}

function changeMode(next:Mode) {
  if(next!==mode){
    scene?.setActive(false);
    if(next!==3) $(slots[next]).append(scenePanel);
    cameraView=next===2?'interior-feel':'overview';
    if(next===2||next===4) shellReveal=100;
  }
  mode=next;
  for(const [i] of modes.entries()){
    $(`#fr-tab-${i+1}`).setAttribute('aria-selected',String(i+1===next));
    $(`#fr-panel-${i+1}`).hidden=i+1!==next;
  }
  scene?.setActive(next!==3);
  render();
}

function update(action:FridgeAction) {
  comparison='';
  circuit=applyFridgeAction(circuit,action);
}
root.addEventListener('click',event=>{
  if(!(event.target instanceof Element)) return;
  const target=event.target.closest<HTMLButtonElement>('button');
  if(!target) return;
  const data=target.dataset;
  if(data.mode){changeMode(Number(data.mode) as Mode);return;}
  if(target.id==='ten-minutes') {
    const other=applyFridgeAction(circuit,{type:'toggle',field:'doorClosed'});
    const alternate=applyFridgeAction(other,{type:'step',seconds:600});
    update({type:'step',seconds:600});
    const [closed,open]=circuit.doorClosed?[circuit,alternate]:[alternate,circuit];
    comparison=`同一温度起步，10 分钟后关门 ${degrees(closed.fridgeTempC)}，开门 ${degrees(open.fridgeTempC)}。开门时热会跑进来。`;
  } else if(target.id==='fridge-reset') {
    comparison='';
    circuit=createFridgeState();
    cameraView='overview';
  } else if(data.cameraView) cameraView=data.cameraView as View;
  else if(data.reveal) shellReveal=Number(data.reveal);
  else if(data.part) bench.pick(data.part as FridgePartId, target, true);
  else if(data.diagram) diagram=data.diagram as typeof diagram;
  else if(data.question) question=Number(data.question) as Question;
  else if(data.answer) answers[question]=data.answer;
  else if(data.level) update({type:'set-level',level:Number(data.level) as 1|2|3});
  else if(data.fault || target.id==='door-test') {
    const field=(data.fault ?? 'doorClosed') as typeof faults[number]['field'];
    update({type:'toggle',field});
    if(field==='doorClosed') {
      cameraView='overview';
      if(!circuit.doorClosed) shellReveal=65;
    }
    if(field==='rearClear') cameraView=circuit.rearClear?'overview':'rear-coil';
    if(field==='warmSoupLoaded'&&circuit.warmSoupLoaded) cameraView='interior-feel';
  }else if(target.hasAttribute('data-step')) update({type:'step',seconds:600});
  else if(target.id==='power-toggle'||target.hasAttribute('data-schematic-power')) update({type:'toggle',field:'plugged'});
  else if(target.id==='pause-toggle') update({type:'toggle',field:'compressorRunning'});
  else if(target.id==='soup-toggle') update({type:'toggle',field:'warmSoupLoaded'});
  else if(target.id==='restore-fridge'){
    update({type:'restore'});
    cameraView='overview';
  }else return;
  render();
});

const roving=[
  rovingGroup($('.fr-tabs'),{items:'button',columns:()=>4}),
  rovingGroup($('.fr-views'),{items:'button',columns:()=>4}),
  rovingGroup($('.fr-fault-switches'),{items:'button',columns:()=>2}),
  ...$$('.fr-shell,.fr-parts,#level-choices,#diagram-choices,#question-choices,[data-quiz-panel] .fr-options')
    .map(group=>rovingGroup(group,{items:'button'})),
];
window.addEventListener('pagehide',event=>{
  scene?.setActive(false);
  if(event.persisted) return;
  disposed=true;
  roving.forEach(group=>group.destroy());
  scene?.destroy();
});
window.addEventListener('pageshow',event=>{
  if(event.persisted){scene?.setActive(mode!==3);render();}
});
Object.defineProperty(window,'fridgeCoolingDemo',{value:Object.freeze({
  state:()=>({mode,cameraView,shellReveal,selectedPart,diagram,question,ready:host.dataset.threeReady==='true',...deriveFridgeSnapshot(circuit)}),
})});

changeMode(1);
void import('./fridge-cooling-3d').then(({mountFridge3d})=>{
  if(disposed) return;
  scene=mountFridge3d(host,id=>{
    if(mode!==1) return;
    bench.pick(id,host);
    render();
  });
  scene.setActive(mode!==3);
  render();
}).catch(()=>{if(!disposed) bench.fallback();});
