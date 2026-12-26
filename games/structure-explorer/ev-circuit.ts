import { benchElements, setupBench } from './bench';
import { bindInputLifecycle, rovingGroup } from '../../packages/ui/input';
import { computePackVoltage, createEvCircuit, evaluateEvQuiz, readEvCircuit, type DriveMode, type EvQuizAnswerId, type EvQuizQuestionId } from './ev-circuit-model';
import type { createEvCircuit3D, EvView } from './ev-circuit-3d';
import { evParts } from './data/ev-circuit-parts';

type Mode = 1 | 2 | 3 | 4;
type Diagram = 'series' | 'paths';
type PathId = 'ac' | 'dc' | 'low';
type SeriesSize = 1 | 10 | 104;

const modes = ['透视整车','行驶充电','电路原理','排查故障'];
const views: Record<EvView,string> = {overview:'整车透视',battery:'电池与高压',motor:'电控与电机','low-voltage':'12 V 与车灯'};
const conditions: Record<DriveMode,string> = {park:'停车待机','ac-charge':'交流慢充 · 7 kW','dc-charge':'直流快充 · 60 kW',drive:'踩电门加速',regen:'下坡动能回收 · 24 kW'};
const pathNames: Record<PathId,string> = {ac:'交流慢充',dc:'直流快充',low:'给 12 V 补电'};
const questions: {title:string; options:[EvQuizAnswerId,string][]}[] = [
  {title:'哪种充电要经过车载充电机 OBC？',options:[['ac','交流慢充'],['dc','直流快充'],['both','两种都要']]},
  {title:'下坡回收时，能量最后回到哪里？',options:[['battery','底盘大电池'],['wheel','车轮'],['socket','充电口']]},
  {title:'小电瓶没电，大电池满电，为什么还是开不动？',options:[['contactor','主继电器不能闭合'],['empty','大电池已经没电'],['lights','因为车灯关着']]},
];
const root = document.querySelector<HTMLElement>('.ev-page')!;
const poster = root.querySelector<HTMLElement>('.stage-poster')!;
const { $, $$, text, pressed } = benchElements(root);
const button = (name: string, value: string | number, text: string) => `<button type="button" data-${name}="${value}" aria-pressed="false">${text}</button>`;

root.innerHTML = `
<header><h1>电动汽车减速时，电能往哪儿走？</h1></header>
<div class="ev-tabs" role="tablist" aria-label="选择观察方式">${modes.map((name,i)=>`<button type="button" id="ev-tab-${i+1}" role="tab" aria-controls="ev-panel-${i+1}" data-mode="${i+1}">${name}</button>`).join('')}</div>

<section id="ev-panel-1" class="ev-layout first-look" role="tabpanel" aria-labelledby="ev-tab-1">
  <section class="ev-card first-action" aria-labelledby="experiment-title">
    <h2 id="experiment-title">先行驶，再试试刹车回收</h2>
    <svg class="experiment-picture" viewBox="0 0 300 92" aria-hidden="true">
      <g stroke="#146b69" stroke-width="3" fill="#d4f4eb">
        <rect x="5" y="21" width="43" height="28" rx="5"/><path d="M49 30h4v10h-4M26 25l-7 12h9l-4 9 12-13H25" fill="#146b69"/>
        <rect x="87" y="16" width="42" height="38" rx="7"/><path d="M93 35q7-17 15 0t15 0" fill="none"/>
        <circle cx="191" cy="35" r="21"/><path d="M181 44V26l10 12 10-12v18" fill="none"/>
        <circle cx="272" cy="35" r="19" stroke="#374952" stroke-width="9"/><path d="M272 21v28m-14-14h28"/>
      </g>
      <g id="energy-arrows" fill="#c35211"><path id="arrow" d="M57 32h14v-6l11 9-11 9v-6H57z"/><use href="#arrow" x="82"/><use href="#arrow" x="164"/></g>
      <text x="28" y="80">电池</text><text x="108" y="80">逆变器</text><text x="191" y="80">电机</text><text x="272" y="80">车轮</text>
    </svg>
    <div class="first-buttons"><button type="button" id="quick-drive">轻踩行驶</button><button type="button" id="brake">刹车回收</button><button type="button" id="park">停车</button></div>
    <p class="first-result" role="status"></p>
  </section>
  <div class="first-scene" id="overview-scene"></div>
  <aside class="ev-card ev-part">
    <dl class="ev-power-readings"><div><dt>高压总线</dt><dd id="overview-hv">384 V</dd></div><div><dt>小电瓶</dt><dd id="overview-lv">12 V</dd></div></dl>
    <h2 id="part-title"></h2><p id="part-explanation"></p><p class="ev-note" id="part-question"></p>
    <a id="part-material" tabindex="0" target="_top">查看材料来源 →</a>
  </aside>
</section>

<section id="ev-panel-2" role="tabpanel" aria-labelledby="ev-tab-2" hidden>
  <div class="ev-options ev-conditions" role="group" aria-label="工况">${Object.entries(conditions).map(([id,label])=>button('drive-mode',id,label)).join('')}</div>
  <div class="ev-layout">
    <div id="drive-scene"></div>
    <aside class="ev-card ev-drive">
      <h2 id="drive-heading">停车待机</h2><p id="drive-power" class="ev-value"></p><p id="drive-flow" class="ev-note" role="status"></p>
      <label for="throttle" id="throttle-group" class="ev-range" hidden>踏板开度 <output id="throttle-value">40%</output><input type="range" min="10" max="100" value="40" id="throttle"></label>
      <dl class="ev-compare">
        <div data-charge-compare="ac"><dt>交流慢充 · 7 kW</dt><dd>交流桩 → OBC 变直流 → 大电池</dd></div>
        <div data-charge-compare="dc"><dt>直流快充 · 60 kW</dt><dd>快充桩已送出直流，绕过 OBC 进入大电池</dd></div>
      </dl>
      <p id="drive-electronics" class="ev-small"></p>
    </aside>
  </div>
</section>

<section id="ev-panel-3" role="tabpanel" aria-labelledby="ev-tab-3" hidden>
  <div class="ev-options ev-section-options" role="group" aria-label="选择原理图">
    ${button('diagram','series','电芯串联')}${button('diagram','paths','双电池怎么分工')}
  </div>
  <div id="series-panel" class="ev-layout">
    <article class="ev-card"><h2>把电芯的电压叠起来</h2>
      <div class="ev-options" role="group" aria-label="串联节数">${button('series-size',1,'1 节 · 3.7 V')}${button('series-size',10,'10 串 · 37 V')}${button('series-size',104,'104 串 · 约 384 V')}</div>
      <div class="ev-diagram" id="series-diagram"></div>
    </article>
    <aside class="ev-card"><h2 id="series-value"></h2><p id="series-explanation"></p><p class="ev-note">图中用缩略分组展示首尾连接。BMS 监测电池状态，主继电器控制高压总线的连接。</p></aside>
  </div>
  <div id="paths-panel" class="ev-layout" hidden>
    <article class="ev-card"><h2>跟一条电路走</h2>
      <div class="ev-options" role="group" aria-label="选择通路">${Object.entries(pathNames).map(([id,label])=>button('path',id,label)).join('')}</div>
      <div class="ev-diagram" id="paths-diagram"></div>
    </article>
    <aside class="ev-card"><h2 id="path-title"></h2><p id="path-explanation" class="ev-note" role="status"></p><p>橙色表示高压一侧，蓝绿色表示 12 V 一侧。箭头表示本工况下能量传递的方向。</p></aside>
  </div>
</section>

<section id="ev-panel-4" role="tabpanel" aria-labelledby="ev-tab-4" hidden>
  <div class="ev-layout ev-safety-layout">
    <aside class="ev-card ev-fault">
      <h2>哪一个开关会断开？</h2>
      <dl class="ev-power-readings"><div><dt>模拟高压总线</dt><dd id="safety-hv">384 V</dd></div><div><dt>主继电器</dt><dd id="safety-relay">闭合</dd></div></dl>
      <div class="ev-options ev-experiments">
        <button type="button" id="fault-lv" aria-pressed="false">模拟 12 V 小电瓶亏电</button>
        <button type="button" id="fault-hv" aria-pressed="false">模拟高压绝缘故障</button>
        <button type="button" id="restore-ev">恢复正常</button>
      </div>
      <p class="ev-note" id="safety-feedback" role="status"></p>
    </aside>
    <div id="safety-scene"></div>
  </div>
  <article class="ev-card ev-quiz">
    <h2>判断一下</h2><div class="ev-options" role="group" aria-label="选择判断题">${questions.map((_,i)=>button('question',i+1,`第 ${i+1} 题`)).join('')}</div>
    ${questions.map((q,i)=>`<div data-quiz-panel="${i+1}"${i?' hidden':''}><h3>${q.title}</h3>
      <div class="ev-options" role="group" aria-label="选择答案">${q.options.map(([value,label])=>button('answer',value,label)).join('')}</div></div>`).join('')}
    <p class="ev-note" id="quiz-feedback" role="status">选一个答案看看。</p>
  </article>
</section>

<footer class="ev-safety-note">
  <h2>高压线路交给专业人员</h2>
  <p>屏幕里的电池包和橙色高压线可以放心观察。现实中看到汽车里的橙色粗线，里面可能有几百伏高压，绝对不要触碰或拆卸。充电操作由大人完成。</p>
  <details><summary>模型与实车的区别</summary><p>电压和功率为教学示例。光点表示能量或信号的传递方向，模拟总线显示 0 V 时，大电池内部仍可能有危险电压。实车的断开与放电时间因系统而异。</p>
  <a href="./ev-circuit-sources.md" tabindex="0" target="_blank" rel="noopener">查看科学来源与示意边界</a></details>
</footer>`;

const scenePanel = document.createElement('article');
scenePanel.className='ev-card ev-scene';
scenePanel.innerHTML = `
<div class="ev-options ev-views" role="group" aria-label="切换视角">${Object.entries(views).map(([id,label])=>button('camera-view',id,label)).join('')}</div>
<div class="ev-stage" id="ev-stage" tabindex="0" role="group" aria-label="电动汽车三维模型。可以点击部件，或者用下方按钮观察。方向键切换视角。"></div>
<p id="no-webgl" class="ev-note" role="status" hidden>三维暂未打开。你可以继续用图和按钮观察电路。</p>
<div class="ev-shell-control"><label for="shell-reveal" class="ev-range">车壳透视 <output id="shell-value">65%</output><input id="shell-reveal" type="range" value="65" min="0" max="100" aria-label="车壳透视"></label><button type="button" id="shell-snap">全透看线</button></div>
<ul class="ev-legend" aria-label="导线颜色"><li><i class="orange"></i>高压能量</li><li><i class="teal"></i>12 V 供电与信号</li></ul>
<div class="ev-options ev-quick" role="group" aria-label="车灯与部件">
  <button type="button" id="toggle-headlights" aria-pressed="true">大灯开关</button>
  ${[['battery','大电池'],['lowBattery','小电瓶'],['bms','电池管家'],['inverter','逆变器'],['motor','驱动电机']].map(([id,label])=>button('part',id,label)).join('')}
</div>`;
$('#overview-scene').append(scenePanel);
const host=$('#ev-stage');
const bench = setupBench(host, poster, evParts, views, [
  ['lowBattery', '小电瓶', 163, 229, 'low-voltage'],
  ['battery', '大电池', 511, 204, 'battery'],
  ['headlights', '前灯', 95, 230, 'low-voltage'],
  ['port', '充电口', 763, 215, 'overview'],
], (id, level, view) => {
  selectedPart = id;
  shellReveal = level;
  if (view) cameraView = view;
}, render);
root.removeAttribute('aria-busy');

let circuit=createEvCircuit();
let mode: Mode=1;
let cameraView: EvView='overview';
let shellReveal=65;
let selectedPart: string|null=null;
let diagram: Diagram='series';
let seriesCells: SeriesSize=104;
let path: PathId='ac';
let question: EvQuizQuestionId=1;
const answers: Partial<Record<EvQuizQuestionId,EvQuizAnswerId>>={};
let scene: ReturnType<typeof createEvCircuit3D>|undefined;
let disposed=false;

function picture(label:string,height:number,content:string) {
  return `<svg viewBox="0 0 720 ${height}" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${content}</svg>`;
}
function caption(x:number,y:number,label:string,fill='#59483c') {
  return `<text data-svg-caption x="${x}" y="${y}" text-anchor="middle" fill="${fill}">${label}</text>`;
}
function trace(command:string,color:string,extra='') {
  return `<path data-svg-obstacle d="${command}" stroke="${color}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" fill="none" ${extra}/>`;
}
function arrow(from:number,to:number,y:number,color:string) {
  return `${trace(`M${from} ${y}H${to-9}`,color)}<path data-svg-obstacle d="M${to-12} ${y-7}l12 7-12 7z" fill="${color}"/>`;
}
function renderSeries() {
  const count=seriesCells===1?1:seriesCells===10?10:8;
  const width=seriesCells===1?104:seriesCells===10?36:49;
  const gap=seriesCells===10?21:25;
  const full=count*width+(count-1)*gap;
  const first=(720-full)/2;
  const cells=Array.from({length:count},(_,i)=>{
    const x=first+i*(width+gap);
    return `${i?trace(`M${x-gap} 142H${x}`,'#ba7347'):''}
      <rect data-svg-obstacle x="${x}" y="99" width="${width}" height="86" rx="8" fill="url(#ev-cell-sheen)" stroke="#577482" stroke-width="2"/>
      <path d="M${x+7} 113h${width-14}" stroke="#b6c7c9" stroke-width="2" stroke-linecap="round"/>
      <path d="M${x+6} 142h7m${width-26} 0h7m-3.5-3.5v7" fill="none" stroke="#e0eceb" stroke-width="1.6" opacity=".85"/>`;
  }).join('');
  const title=seriesCells===104?'104 节串联 · 分组示意':`${seriesCells} 节电芯${seriesCells===1?'':'首尾串联'}`;
  const tail=first+full;
  const positive=tail+28;
  $('#series-diagram').innerHTML=picture('电芯串联、BMS 监测和主继电器',408,`
    <defs><linearGradient id="ev-cell-sheen" x2="0%" y2="100%"><stop stop-color="#6c8e99"/><stop offset=".55" stop-color="#557783"/><stop offset="1" stop-color="#3d5e6e"/></linearGradient></defs>
    ${caption(360,48,title)}${cells}
    ${trace(`M${first-28} 142H${first}M${tail} 142H${positive}V286H578`,'#bd6330')}
    ${trace(`M${first+width/2} 187V232H234V258`,'#44837c','stroke-dasharray="5 6"')}
    <rect data-svg-obstacle x="159" y="258" width="150" height="57" rx="12" fill="#e1ede7" stroke="#64887a" stroke-width="2"/>
    <rect data-svg-obstacle x="428" y="258" width="150" height="57" rx="12" fill="#f5e3d2" stroke="#be8660" stroke-width="2"/>
    ${arrow(309,428,286,'#4d8880')}
    <g fill="none" stroke="#53796e" stroke-width="3"><rect x="211" y="273" width="46" height="28" rx="5"/><path d="M218 287h7l5-7 7 14 5-7h8"/></g>
    <path d="M448 287h31m53 0h26m-79 0 45-14" fill="none" stroke="#a86c49" stroke-width="4" stroke-linecap="round"/>
    ${caption(234,374,'BMS 监测与控制','#3e6b61')}${caption(503,374,'高压主继电器','#855331')}`);
  const volts=computePackVoltage(seriesCells);
  text('#series-value',`${volts} V`);
  text('#series-explanation',seriesCells===104?'104 × 3.7 V = 384.8 V。展品总线的标称值是 384 V。':`${seriesCells} × 3.7 V = ${volts} V。首尾串联时，每节电芯的电压会相加。`);
}

const pathSymbols = {
  ac:'M-19 0C-12 -13 -6 -13 0 0S12 13 19 0',
  dc:'M-19 -5H19M-19 5h9m5 0h10m5 0h9',
  'ac-to-dc':'M-32 0c4-8 7-8 11 0s7 8 11 0M-5 0H7M3-4l4 4-4 4M12-5H32M12 5h5m3 0h5m3 0h4',
  'dc-to-dc':'M-32-6H-12M-32 6h5m3 0h5m3 0h4M-6 0H7M3-4l4 4-4 4M13-3H30M13 3h4m3 0h4m3 0h3',
  battery:'M-23 0H-4M-4-13V13M4-8V8M4 0H23',
  lamp:'M-23 0H-12M12 0H23M-12 0a12 12 0 1 0 24 0a12 12 0 1 0-24 0M-8-8 8 8M8-8-8 8',
} as const;
type PathNode = {center:number;label:string;symbol:keyof typeof pathSymbols};
const mainBattery = {label:'384 V 大电池',symbol:'battery'} as const;
const paths: {id:PathId;nodes:PathNode[];colors:string[]}[] = [
  {id:'ac',nodes:[
    {center:105,label:'交流慢充桩',symbol:'ac'},
    {center:360,label:'车载充电机 OBC',symbol:'ac-to-dc'},
    {center:615,...mainBattery},
  ],colors:['#ad652e','#b95b2d']},
  {id:'dc',nodes:[
    {center:105,label:'直流快充桩',symbol:'dc'},
    {center:615,...mainBattery},
  ],colors:['#b95b2d']},
  {id:'low',nodes:[
    {center:90,...mainBattery},
    {center:270,label:'DC-DC 降压盒',symbol:'dc-to-dc'},
    {center:450,label:'12 V 小电瓶',symbol:'battery'},
    {center:630,label:'车灯和电脑',symbol:'lamp'},
  ],colors:['#b95b2d','#397b76','#397b76']},
];
const pathCopy: Record<PathId,string> = {
  ac:'交流桩送出交流电。OBC 先把它转换为直流，能量才进入底盘大电池。',
  dc:'快充桩内部已完成转换，送出直流电。能量绕过车载 OBC，经受控高压充电路径进入电池。',
  low:'DC-DC 把高压直流降为低压，给小电瓶补电，并为车灯、车载电脑等低压器件供电。',
};
function renderPaths() {
  const rows=paths.map((row,index)=>{
    const top=156*index;
    const active=row.id===path;
    const blocks=row.nodes.map(({center,label,symbol},i)=>{
      const shaded=active?(row.id==='low'&&i>=2?'#dfeee8':'#f9e7d5'):'#efe8dc';
      const border=active?(row.id==='low'&&i>=2?'#518378':'#b67853'):'#b8a997';
      const y=top+70;
      return `${caption(center,top+24,label)}
      <rect data-svg-obstacle x="${center-43}" y="${y}" width="86" height="49" rx="10" fill="${shaded}" stroke="${border}" stroke-width="2"/>
      <path data-svg-symbol="${symbol}" d="${pathSymbols[symbol]}" transform="translate(${center} ${top+94})" fill="none" stroke="${border}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`;
    }).join('');
    const arrows=row.nodes.slice(1).map(({center},i)=>arrow(row.nodes[i].center+44,center-44,top+94,active?row.colors[i]:'#a89784')).join('');
    return `${blocks}${arrows}`;
  }).join('');
  $('#paths-diagram').innerHTML=picture('交流慢充、直流快充与低压补电三条通路',451,rows);
  text('#path-title',pathNames[path]);
  text('#path-explanation',pathCopy[path]);
}
function renderDiagram() {
  $('#series-panel').hidden=diagram!=='series';
  $('#paths-panel').hidden=diagram!=='paths';
  pressed('[data-diagram]',element=>element.dataset.diagram===diagram);
  pressed('[data-series-size]',element=>Number(element.dataset.seriesSize)===seriesCells);
  pressed('[data-path]',element=>element.dataset.path===path);
  if(diagram==='series') renderSeries(); else renderPaths();
}

const driveCopy: Record<DriveMode,string> = {
  park:'车轮停着。小电瓶仍可给车灯和电脑供电。',
  'ac-charge':'能量充入电池。交流先经过车载充电机 OBC，变成直流。',
  'dc-charge':'能量充入电池。外部快充桩送出直流，绕过 OBC。',
  drive:'踏板发出青色控制信号。橙色高压线给电机供电，车轮转动。',
  regen:'车轮带动电机发电。能量经过逆变器，沿高压线路回到大电池。',
};
function renderDrive(reading: ReturnType<typeof readEvCircuit>) {
  const driveMode=reading.driveMode;
  pressed('[data-drive-mode]',element=>element.dataset.driveMode===driveMode);
  text('#drive-heading',conditions[driveMode]);
  const power=reading.powerKw;
  const sign=power>0?'+':power<0?'−':'';
  text('#drive-power',`${sign}${Math.abs(power)} kW`);
  text('#drive-flow',reading.hvContactorClosed?driveCopy[driveMode]:'主继电器已断开，模拟动力与充电路径都停下了。可以到「安全与排故」复位。');
  text('#drive-electronics',reading.inverterActive?
    (driveMode==='regen'?'逆变器把电机发出的交流电转换为直流，供电池回收。':'逆变器把直流变成三相交流，带动电机。'):
    reading.obcActive?'OBC 正在转换交流。':reading.dcChargeActive?'OBC 待机，直流充电路径导通。':'OBC 和驱动逆变器当前待机。');
  $('#throttle-group').hidden=driveMode!=='drive';
  $<HTMLInputElement>('#throttle').value=String(reading.throttle);
  text('#throttle-value',`${reading.throttle}%`);
  $$('[data-charge-compare]').forEach(element=>element.dataset.active=String(
    (element.dataset.chargeCompare==='ac'&&reading.obcActive)||(element.dataset.chargeCompare==='dc'&&reading.dcChargeActive)
  ));
}
function renderSafety(reading: ReturnType<typeof readEvCircuit>) {
  text('#safety-hv',`${reading.hvBusVoltage} V`);
  text('#safety-relay',reading.hvContactorClosed?'闭合':'已断开');
  $('#fault-lv').setAttribute('aria-pressed',String(!reading.lvBatteryOk));
  $('#fault-hv').setAttribute('aria-pressed',String(reading.hvFaultActive));
  $<HTMLButtonElement>('#restore-ev').disabled=reading.hvContactorClosed;
  const fault=reading.powerStatus==='lv-dead'?'小电瓶亏电，电脑没能唤醒，车灯熄灭。主继电器断开，模拟总线显示 0 V。':
    reading.powerStatus==='hv-fault'?'发现绝缘异常，模型中的安全系统断开主继电器。模拟总线显示 0 V，12 V 系统仍可供电。':
    '任选一个实验，再看看主继电器与高压总线的读数。';
  text('#safety-feedback',fault);

  $$('[data-quiz-panel]').forEach(el=>el.hidden=Number(el.dataset.quizPanel)!==question);
  pressed('[data-question]',element=>Number(element.dataset.question)===question);
  const answer=answers[question];
  const response=answer?evaluateEvQuiz(question,answer):undefined;
  pressed('[data-answer]',element=>element.dataset.answer===answer);
  text('#quiz-feedback',response?.message??'选一个答案看看。');
  $('#quiz-feedback').dataset.correct=response?String(response.correct):'';
  quizKeys.forEach(group=>group.refresh());
}
function render() {
  bench.sync(selectedPart, shellReveal, mode);
  const reading=readEvCircuit(circuit);
  const driving=reading.flowDirection==='to-motor';
  const braking=reading.driveMode==='regen' && reading.hvContactorClosed;
  $('#energy-arrows').setAttribute('transform',braking?'translate(301 0) scale(-1 1)':'');
  $('#energy-arrows').setAttribute('visibility',driving||braking?'visible':'hidden');
  $('#brake').setAttribute('aria-pressed',String(braking));
  $<HTMLButtonElement>('#brake').disabled=!reading.hvContactorClosed;
  text('#park',reading.hvContactorClosed?'停车':'恢复');
  text('.first-result',!reading.hvContactorClosed?'保护开关断开了。点恢复，再试行驶。':
    braking?'车轮带着电机发电，一部分能量回到电池。':
    driving?'电池供电，电机带动车轮。刹车时，箭头会往哪边指？':
    reading.flowDirection==='to-battery'?'充电桩在给电池充电，能量不经过车轮。':
    '停车时，电机不带动车轮。点轻踩行驶，看能量从哪里出发。');
  root.dataset.mode=String(mode);
  $<HTMLInputElement>('#shell-reveal').value=String(shellReveal);
  text('#shell-value',`${shellReveal}%`);
  text('#shell-snap',shellReveal===100?'恢复车壳':'全透看线');
  pressed('[data-camera-view]',element=>element.dataset.cameraView===cameraView);
  pressed('[data-part]',element=>element.dataset.part===selectedPart);
  $('#toggle-headlights').setAttribute('aria-pressed',String(reading.headlightsPowered));
  $('#quick-drive').setAttribute('aria-pressed',String(reading.driveMode==='drive'));
  text('#quick-drive',reading.driveMode==='drive'?'行驶中':'轻踩行驶');
  $<HTMLButtonElement>('#quick-drive').disabled=mode===4||!reading.hvContactorClosed;

  const item=evParts[selectedPart??'battery'];
  text('#overview-hv',`${reading.hvBusVoltage} V`);
  text('#overview-lv',`${reading.lvVoltage} V`);
  text('#part-title',item.title);
  text('#part-explanation',item.explanation);
  text('#part-question',item.question);
  $<HTMLAnchorElement>('#part-material').href=`../?play=structure-explorer&material=${encodeURIComponent(item.material)}`;

  scene?.update({
    cameraView, shellReveal, selectedPart, driveMode:reading.driveMode, hvContactorClosed:reading.hvContactorClosed,
    headlightsOn:reading.headlightsOn, lvBatteryOk:reading.lvBatteryOk, flowDirection:reading.flowDirection,
    signalActive:reading.signalActive,wheelRpmFactor:reading.wheelRpmFactor,powerKw:reading.powerKw,
  });
  if(mode===2) renderDrive(reading);
  if(mode===3) renderDiagram();
  if(mode===4) renderSafety(reading);
}
function changeMode(next:Mode) {
  mode=next;
  scene?.cancel();
  $('.ev-quick').hidden = next !== 1;
  if(next===1) $('#overview-scene').append(scenePanel);
  if(next===2) $('#drive-scene').append(scenePanel);
  if(next===4) {
    $('#safety-scene').append(scenePanel);
    cameraView='battery';
    shellReveal=100;
  }
  modes.forEach((_,i)=>{
    $(`#ev-panel-${i+1}`).hidden=next!==i+1;
    $(`#ev-tab-${i+1}`).setAttribute('aria-selected',String(next===i+1));
  });
  scene?.setActive(mode!==3);
  render();
}
function changeDrive(next:DriveMode) {
  circuit={...circuit,driveMode:next};
  if(next!=='park') shellReveal=100;
}
root.addEventListener('click',event=>{
  if(!(event.target instanceof Element)) return;
  const target=event.target.closest<HTMLButtonElement>('button');
  if(!target) return;
  const data=target.dataset;
  if(data.mode) { changeMode(Number(data.mode) as Mode); return; }
  if(target.id==='brake') changeDrive('regen');
  else if(target.id==='park') {
    if(!readEvCircuit(circuit).hvContactorClosed) circuit=createEvCircuit();
    changeDrive('park');
  } else if(data.cameraView) cameraView=data.cameraView as EvView;
  else if(data.part) bench.pick(data.part, target, true);
  else if(data.driveMode) changeDrive(data.driveMode as DriveMode);
  else if(data.diagram) diagram=data.diagram as Diagram;
  else if(data.seriesSize) seriesCells=Number(data.seriesSize) as SeriesSize;
  else if(data.path) path=data.path as PathId;
  else if(data.question) question=Number(data.question) as EvQuizQuestionId;
  else if(data.answer) answers[question]=data.answer as EvQuizAnswerId;
  else if(target.id==='shell-snap') shellReveal=shellReveal===100?0:100;
  else if(target.id==='toggle-headlights') circuit={...circuit,headlightsOn:!circuit.headlightsOn};
  else if(target.id==='quick-drive') changeDrive('drive');
  else if(target.id==='fault-lv') {
    circuit={...circuit,lvBatteryOk:false,hvFaultActive:false};
    bench.pick('lowBattery',target);
  } else if(target.id==='fault-hv') {
    circuit={...circuit,lvBatteryOk:true,hvFaultActive:true};
    bench.pick('contactor',target);
  } else if(target.id==='restore-ev') {
    circuit={...circuit,lvBatteryOk:true,hvFaultActive:false,driveMode:'park'};
    bench.pick('contactor',target);
  } else return;
  render();
  if(target.id==='restore-ev') $('#fault-lv').focus({preventScroll:true});
});
root.addEventListener('input',event=>{
  if(!(event.target instanceof HTMLInputElement)) return;
  if(event.target.id==='shell-reveal') shellReveal=event.target.valueAsNumber;
  else if(event.target.id==='throttle') circuit={...circuit,throttle:event.target.valueAsNumber};
  else return;
  render();
});


const modeKeys=rovingGroup($('.ev-tabs'),{items:'[data-mode]',columns:()=>4});
const quizKeys=[$('[data-question]').parentElement!, ...$$('[data-quiz-panel] .ev-options')].map(
  element=>rovingGroup(element,{items:'button'})
);
const cleanupInputs=bindInputLifecycle(root,()=>scene?.cancel());
function fromParent(event:MessageEvent) {
  if(event.origin===location.origin&&event.source===window.parent&&event.data?.type==='exhibit-cancel-input') scene?.cancel();
}
window.addEventListener('message',fromParent);
window.addEventListener('pagehide',event=>{
  if(event.persisted) {scene?.cancel();return;}
  disposed=true;
  cleanupInputs();
  modeKeys.destroy();
  quizKeys.forEach(group=>group.destroy());
  window.removeEventListener('message',fromParent);
  scene?.dispose();
});
window.addEventListener('pageshow',event=>{if(event.persisted) {scene?.setActive(mode!==3);render();}});

Object.defineProperty(window,'evCircuitDemo',{value:Object.freeze({
  state:()=>({mode,shellReveal,cameraView,selectedPart,diagram,seriesCells,path,question,
    circuit:readEvCircuit(circuit),ready:host.dataset.threeReady==='true'}),
})});
changeMode(1);
void import('./ev-circuit-3d').then(({createEvCircuit3D})=>{
  if(disposed) return;
  scene=createEvCircuit3D(host,id=>{bench.pick(id,host);render();});
  scene.setActive(mode!==3);
  render();
}).catch(()=>{
  if(!disposed) bench.fallback();
});
