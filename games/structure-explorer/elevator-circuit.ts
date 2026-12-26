import { benchElements, setupBench } from './bench';
import { rovingGroup } from '../../packages/ui/input';
import { elevatorParts } from './data/elevator-circuit-parts';
import {
  createElevatorState, evaluateElevatorQuiz, readElevatorState, stepElevator,
  type ElevatorQuizQuestionId, type ElevatorReading, type ElevatorState, type Floor, type SafetyLockId,
} from './elevator-circuit-model';
import type { ElevatorPartId, ElevatorSceneState, mountElevator3d } from './elevator-circuit-3d';

type Mode = 1 | 2 | 3 | 4;
type View = ElevatorSceneState['cameraView'];
const modes = ['坐电梯','怎样停稳','安全回路','故障实验'];
const views: Record<View,string> = { overview:'井道全景', machine:'顶部机房', car:'轿厢与门锁', pit:'对重与底坑' };
const floors = [1,2,3,4] as const;
const chainLocks = [
  ['1f','1F 门锁'],['2f','2F 门锁'],['3f','3F 门锁'],['4f','4F 门锁'],['car','轿门锁'],['emergency','急停开关'],
] as const;
const lockNames: Record<SafetyLockId,string> = {
  ...Object.fromEntries(chainLocks), governor:'限速器开关',
} as Record<SafetyLockId,string>;
const sequence = ['呼梯','查安全链','松抱闸','变频升降','平层开门'];
const questions = [
  {title:'有一层门没锁好，电梯会怎样？', options:[['stop','留在原地'],['skip','跳过那层继续走'],['slow','放慢一点继续走']]},
  {title:'停电时，什么能把轿厢稳稳停住？', options:[['light','应急照明'],['spring','弹簧夹紧抱闸'],['motor','马达继续转']]},
  {title:'井道里那块沉重的对重有什么用？', options:[['push','把轿门顶开'],['light','在停电时照明'],['balance','平衡重量，让马达省力']]},
];
const root = document.querySelector<HTMLElement>('.lift-page')!;
const poster = root.querySelector<HTMLElement>('.stage-poster')!;
const { $, $$, setText, text, pressed } = benchElements(root);
const button = (name:string,value:string|number,label:string) => `<button type="button" data-${name}="${value}" aria-pressed="false">${label}</button>`;
const dispatch = (prefix:string) => `<div class="lift-options lift-floors" role="group" aria-label="选择楼层">${floors.map(floor=>button('floor',floor,`${prefix}${floor}F`)).join('')}</div>`;
const readings = () => `<dl class="lift-readings">
  <div><dt>轿厢位置</dt><dd data-reading="floor">1F</dd></div>
  <div><dt>抱闸</dt><dd data-reading="brake">弹簧夹紧</dd></div>
  <div><dt>安全链</dt><dd data-reading="chain">闭合</dd></div>
</dl>`;
const panel = (id:Mode,className='') => `<section class="${className}" role="tabpanel" id="lift-panel-${id}" aria-labelledby="lift-tab-${id}"${id===1?'':' hidden'}>`;

root.innerHTML = `
<header><h1>轿厢上楼，另一边呢？</h1></header>
<div class="lift-tabs" role="tablist" aria-label="选择观察方式">
  ${modes.map((label,i)=>`<button type="button" role="tab" id="lift-tab-${i+1}" aria-controls="lift-panel-${i+1}" data-mode="${i+1}">${label}</button>`).join('')}
</div>
${panel(1,'lift-layout first-look')}
  <section class="lift-card first-action" aria-label="观察电梯升降">
    <h2>按楼层，看绳子的两头</h2>${dispatch('')}
    <p class="first-result" id="ride-result" role="status"></p>
    <div class="first-buttons">
      <button id="ride-pause" type="button">暂停</button>
      <button id="ride-slow" type="button" aria-pressed="false">慢放</button>
      <button id="ride-repeat" type="button">再看一次</button>
      <button id="ride-restore" type="button" hidden>恢复运行</button>
    </div>
  </section>
  <div class="lift-scene-slot first-scene" id="overview-slot"></div>
  <aside class="lift-card lift-aside">
    ${readings()}
    <h3 id="part-title"></h3><p id="part-explanation"></p>
    <p id="part-prompt" class="lift-note"></p>
    <a id="part-material" tabindex="0" target="_top">查看材料来源 →</a>
  </aside>
</section>
${panel(2,'lift-layout first-look')}
  <section class="lift-card first-action">
    <h2>想去哪一层？</h2>${dispatch('去 ')}
    <p class="first-result" id="travel-feedback" role="status"></p>
  </section>
  <div class="lift-scene-slot first-scene" id="travel-slot"></div>
  <aside class="lift-card lift-aside">
    ${readings()}
    <ol class="lift-steps">${sequence.map((label,i)=>`<li data-step="${i+1}"><span>${i+1}</span><span>${label}</span></li>`).join('')}</ol>
  </aside>
</section>
${panel(3)}
  <div class="lift-options" id="diagram-choices" role="group" aria-label="选择原理图">
    ${button('diagram','chain','串联安全回路')}${button('diagram','brake','失电抱闸')}
  </div>
  <div id="chain-panel" class="lift-layout">
    <article class="lift-card"><h2>断开一处，会发生什么？</h2>
      <div class="lift-diagram" id="chain-diagram"></div>
      <div class="lift-options lift-lab-locks" role="group" aria-label="安全链开关">
        ${chainLocks.map(([id,label])=>button('lock',id,label)).join('')}
      </div>
    </article>
    <aside class="lift-card lift-aside">
      <h2 id="chain-title"></h2><p class="lift-note" id="chain-feedback" role="status"></p>
      <p>门锁、急停和限速器接在一条回路上。每一处接通，安全继电器才有电。</p>
      <button type="button" id="governor" aria-pressed="true">限速器 · 正常</button>
    </aside>
  </div>
  <div id="brake-panel" class="lift-layout" hidden>
    <article class="lift-card"><h2>电磁铁和弹簧怎样配合？</h2>
      <div class="lift-options" id="brake-choices" role="group" aria-label="抱闸供电状态">
        ${button('brake','on','通电松闸')}${button('brake','off','断电夹紧')}
      </div>
      <div class="lift-diagram" id="brake-diagram"></div>
    </article>
    <aside class="lift-card lift-aside">
      <h2 id="brake-title"></h2><p class="lift-note" id="brake-feedback" role="status"></p>
      <p>停车时，抱闸同样靠弹簧保持夹紧。模型把响应过程缩短了。</p>
    </aside>
  </div>
</section>
${panel(4)}
  <div class="lift-layout lift-safety-layout">
    <div class="lift-scene-slot" id="safety-slot"></div>
    <aside class="lift-card lift-aside">
      <h2>试试电梯怎样保护你</h2>
      ${readings()}
      <div class="lift-options lift-experiments">
        <button type="button" id="fault-curtain" aria-pressed="false">伸手挡门（光幕）</button>
        <button type="button" id="fault-load" aria-pressed="false">超载试试（920 kg）</button>
        <button type="button" id="fault-power" aria-pressed="false">模拟突然停电！</button>
        <button type="button" id="restore-lift">恢复正常</button>
      </div>
      <p class="lift-note" id="safety-feedback" role="status"></p>
      ${dispatch('去 ')}
    </aside>
  </div>
  <article class="lift-card lift-quiz">
    <h2>判断一下</h2>
    <div class="lift-options" id="question-choices" role="group" aria-label="选择判断题">${questions.map((_,i)=>button('question',i+1,`第 ${i+1} 题`)).join('')}</div>
    ${questions.map((q,i)=>`<div data-quiz-panel="${i+1}"${i?' hidden':''}><h3>${q.title}</h3>
    <div class="lift-options" role="group" aria-label="选择答案">${q.options.map(([id,label])=>button('answer',id,label)).join('')}</div></div>`).join('')}
    <p class="lift-note" role="status" id="quiz-feedback">选一个答案看看。</p>
  </article>
</section>
<footer class="lift-rules">
  <h2>现实中怎样安全乘梯？</h2>
  <p>屏幕里的开关可以放心试。现实中，门要关上时别用手脚去挡，光幕可能有盲区。不在轿厢里蹦跳，也不强行扒门。遇到停电困梯，按紧急通话按钮，等专业人员来帮忙。</p>
  <details><summary>模型和真实电梯</summary><p>楼层、载重和电压是教学示例。真实电梯还有极限开关、缓冲器和救援装置。</p>
  <a href="./elevator-circuit-sources.md" tabindex="0" target="_blank" rel="noopener">查看科学来源与示意边界</a></details>
</footer>`;

const scenePanel = document.createElement('article');
scenePanel.className = 'lift-card';
scenePanel.innerHTML = `
<div class="lift-options lift-views" role="group" aria-label="切换视角">${Object.entries(views).map(([id,label])=>button('camera-view',id,label)).join('')}</div>
<div class="lift-stage" id="lift-stage" tabindex="0" role="group" aria-label="四层电梯井道三维演示。可点击部件，或用下方按钮查看。方向键切换视角。"></div>
<p class="lift-note" id="no-webgl" role="status" hidden>三维暂时打不开，仍可以按楼层或用原理图做实验。</p>
<div class="lift-range"><label for="shaft-reveal">井道透视 <output id="shaft-value">65%</output><input type="range" id="shaft-reveal" min="0" max="100" value="65" aria-label="井道透视"></label>
<button type="button" id="shaft-snap">全透看线</button></div>
<ul class="lift-legend" aria-label="两种线束"><li><i></i>24 V 控制信号</li><li><i class="power"></i>380 V 曳引动力</li></ul>
<div class="lift-options lift-parts" role="group" aria-label="查看电梯部件">
  ${Object.entries(elevatorParts).map(([id,part])=>button('part',id,part.label)).join('')}
</div>`;
$('#overview-slot').append(scenePanel);
const host = $('#lift-stage');
const bench = setupBench(host, poster, elevatorParts, views, [
  ['controller', '控制柜', 474, 84, 'machine'],
  ['machine', '曳引机', 537, 109, 'machine'],
  ['travelCable', '随行电缆', 461, 291, 'car'],
  ['counterweight', '对重块', 596, 281, 'overview'],
], (id, level, view) => {
  selectedPart = id;
  shaftReveal = level;
  if (view) cameraView = view;
}, render);
root.removeAttribute('aria-busy');

let circuit = createElevatorState();
let mode: Mode = 1;
let cameraView: View = 'overview';
let shaftReveal = 65;
let diagram: 'chain'|'brake' = 'chain';
let brakePowered = false;
let selectedPart: ElevatorPartId|null = null;
let question: ElevatorQuizQuestionId = 1;
const answers: Partial<Record<ElevatorQuizQuestionId,string>> = {};
let scene: ReturnType<typeof mountElevator3d>|undefined;
let disposed = false;

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const slots = {1:'#overview-slot',2:'#travel-slot',4:'#safety-slot'} as const;
let frame = 0;
let lastTime = 0;
let pendingFloor: Floor|null = null;
let checkUntil = 0;
let releaseUntil = 0;
let arrivalDoorOpen = false;
let paused = false, slow = false;
let rideStart = circuit.carFloor;
let sameFloor = false;
let displayedChain = '';

function picture(label:string,height:number,content:string) {
  return `<svg viewBox="0 0 720 ${height}" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${content}</svg>`;
}
function caption(x:number,y:number,label:string) {
  return `<text data-svg-caption x="${x}" y="${y}" text-anchor="middle" fill="#51473e">${label}</text>`;
}
function wire(d:string,color:string,width=4) {
  return `<path data-svg-obstacle d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function box(x:number,y:number,w:number,h:number,fill:string,stroke:string,rx=9) {
  return `<rect data-svg-obstacle x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
}
function circle(x:number,y:number,r:number,fill:string,stroke:string,width=2) {
  return `<circle data-svg-obstacle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
}
function horizontalSwitch(x:number,y:number,closed:boolean,color:string) {
  return `${wire(`M${x-24} ${y}L${x+24} ${closed?y:y-16}`,color)}
    ${circle(x-24,y,4,'#f8f4eb',color)}${circle(x+24,y,4,'#f8f4eb',color)}`;
}
function renderChain(reading:ElevatorReading) {
  const energized = reading.mainsPowerOn && reading.safetyChainClosed;
  const ink = energized?'#3f7e76':'#9e9281';
  const open = '#a45349';
  const centers = [72,187,302,417,532,647];
  const line = 104;
  const contacts = chainLocks.map(([id,label],i)=>{
    const x=centers[i];
    const closed=!reading.openLocks.includes(id);
    return `${caption(x,31,label)}${horizontalSwitch(x,line,closed,closed?ink:open)}
      ${wire(`M${x+28} ${line}H${i<5?centers[i+1]-28:695}`,ink)}`;
  }).join('');
  const governorClosed = circuit.overspeedGovernorOk;
  $('#chain-diagram').innerHTML = picture('六个门锁与急停触点、限速器串联到安全继电器',352,`
    ${contacts}
    ${wire(`M695 ${line}V186`,ink)}${wire('M695 186H553',ink)}
    ${box(452,158,101,56,energized?'#dfede7':'#ede7dc',ink)}
    ${wire('M472 186h12m36 0h13',ink)}
    ${box(484,176,36,20,'none',ink,2)}
    ${wire('M452 186H352',ink)}
    ${horizontalSwitch(324,186,governorClosed,governorClosed?ink:open)}
    ${wire('M296 186H157',ink)}
    ${box(81,158,76,56,'#eee7dc',ink)}
    ${wire('M103 181h32m-32 10h6m7 0h6m7 0h6',ink,3)}
    ${wire('M81 186H25',ink)}${wire(`M25 186V${line}`,ink)}${wire(`M25 ${line}H44`,ink)}
    ${caption(119,284,'24 V 直流')}${caption(324,284,'限速器')}${caption(502,284,'安全继电器')}
    ${caption(360,328,energized?'允许曳引机启动':'禁止曳引机启动')}`);
  text('#chain-title',energized?'安全继电器通电':'安全继电器失电');
  const reason = reading.openLocks.map(id=>lockNames[id]).join('、');
  text('#chain-feedback',energized?'触点全闭合。控制柜收到允许启动的信号。':!reading.mainsPowerOn?'市电已断，控制回路失电。':`${reason}断开。控制柜禁止启动。`);
  pressed('[data-lock]',node=>!reading.openLocks.includes(node.dataset.lock as SafetyLockId));
  for(const node of $$('[data-lock]')){
    const id=node.dataset.lock as SafetyLockId;
    setText(node,`${lockNames[id]} · ${reading.openLocks.includes(id)?'断开':'闭合'}`);
  }
  $('#governor').setAttribute('aria-pressed',String(governorClosed));
  text('#governor',governorClosed?'限速器 · 正常':'限速器 · 已触发');
}
function zigzag(x:number,y:number) {
  return `M${x} ${y}h7l6-12 10 24 10-24 10 24 10-24 7 12h7`;
}
function renderBrake() {
  const spring='#9f633d', steel='#648079', current=brakePowered?'#3b8077':'#a99a8b';
  const left = brakePowered?259:285;
  const right = 720-left;
  $('#brake-diagram').innerHTML=picture('弹簧夹紧式电磁制动器和线圈供电示意',498,`
    ${caption(130,35,'压缩弹簧')}${caption(360,35,'制动轮')}${caption(590,35,'压缩弹簧')}
    ${circle(360,143,57,'#dce6e0',steel,4)}${circle(360,143,19,'#c8d8cf',steel,3)}
    ${box(left,103,18,80,'#ca8d68','#9f633d',6)}${box(right-18,103,18,80,'#ca8d68','#9f633d',6)}
    ${wire('M99 106v74M621 106v74',spring)}
    ${wire(zigzag(99,143),spring)}${wire('M621 143h-7l-6-12-10 24-10-24-10 24-10-24-7 12h-7',spring)}
    ${wire(`M166 143H${left}M554 143H${right}`,spring)}
    ${caption(360,272,brakePowered?'电磁铁拉开闸瓦':'弹簧推动闸瓦夹紧')}
    <g transform="translate(0 36)">${wire('M82 319H158',current)}${horizontalSwitch(186,319,brakePowered,current)}
    ${wire('M214 319H309',current)}
    ${box(309,294,102,49,brakePowered?'#dcece4':'#ede7dc',current)}
    ${wire('M322 319h12c0-17 13-17 13 0s13 17 13 0 13-17 13 0 13 17 13 0h12',current,3)}
    ${wire('M411 319H538',current)}
    ${box(538,294,59,49,'#eee7dc',current)}
    ${wire('M550 313h35m-35 10h7m6 0h8m6 0h8',current,3)}
    ${wire('M597 319H638',current)}${wire('M638 319V363',current)}${wire('M638 363H82',current)}${wire('M82 363V319',current)}</g>
    ${caption(186,474,'松闸供电开关')}${caption(360,474,'电磁线圈')}${caption(567,474,'直流电源')}`);
  text('#brake-title',brakePowered?'通电松闸':'断电夹紧');
  text('#brake-feedback',brakePowered?'线圈通电产生磁力，克服弹簧力，把闸瓦拉开。':'线圈失去电流。弹簧把两边的闸瓦压紧，制动轮停住。');
  pressed('[data-brake]',node=>(node.dataset.brake==='on')===brakePowered);
}
const statusCopy: Record<ElevatorReading['statusCode'],string> = {
  idle:'先选一层，看看电梯收到指令后怎样准备。',
  'door-open':'有门没锁好。安全链断开，电梯留在原地。',
  'light-curtain':'光幕被挡住，轿门保持打开。等门口让出来，再恢复运行。',
  overload:'载重达到 920 kg，超过额定的 800 kg。轿门保持打开，电梯等人卸下重物。',
  'power-outage':'失去松闸电源后，弹簧夹紧制动轮。轿厢在当前位置停住。',
  'safety-trip':'安全开关已断开。抱闸夹紧，曳引机停止。',
  'moving-up':'轿厢向上，对重向下。钢丝绳绕着曳引轮移动。',
  'moving-down':'轿厢向下，对重向上。两边的重量一起分担。',
};
const floorText = (floor:number) => `${Number.isInteger(floor)?floor:floor.toFixed(2)}F`;
function aligned(reading:ElevatorReading) {
  return Math.abs(Math.round(reading.carFloor)-reading.carFloor)<.001;
}
function currentStep(reading:ElevatorReading) {
  if(pendingFloor!==null) return 2;
  if(releaseUntil && reading.moving) return 3;
  return reading.stepIndex;
}
function atOpenLanding(reading:ElevatorReading) {
  return arrivalDoorOpen && reading.mainsPowerOn && reading.openLocks.length===1
    && reading.openLocks[0]==='car' && !reading.overloaded && !reading.lightCurtainBlocked;
}
function describe(reading:ElevatorReading) {
  if(pendingFloor!==null) return '呼梯信号到了。控制柜先检查各个安全触点。';
  if(releaseUntil && reading.moving) return '安全链已闭合。电磁铁通电，拉开抱闸。';
  if(atOpenLanding(reading)) {
    return `到达 ${reading.targetFloor}F。轿厢已经平层，抱闸夹紧，轿门打开。`;
  }
  return statusCopy[reading.statusCode];
}

function showRide(reading:ElevatorReading) {
  const running = pendingFloor!==null || reading.moving;
  const arrived = atOpenLanding(reading);
  const target = pendingFloor ?? reading.targetFloor;
  const up = target > rideStart;
  const motion = up ? '轿厢向上，对重块向下。' : '轿厢向下，对重块向上。';
  const home = reading.statusCode==='idle' || arrived;
  const blocked = !reading.canMove && !arrived && !running;
  const prompt = sameFloor ? '已经在这一层了。换一层试试。' : '你坐的箱子叫轿厢。选另一层，看看对重块往哪儿走。';
  text('#ride-result', paused ? '画面暂停。沿着钢丝绳，找找另一头。'
    : pendingFloor!==null ? '先关门，检查门锁。'
    : reading.moving ? `去 ${target} 楼。${motion}`
    : arrived && !sameFloor ? `到了 ${target} 楼！${motion}` : home ? prompt : describe(reading));
  text('#ride-pause',paused?'继续':'暂停');
  $<HTMLButtonElement>('#ride-pause').disabled=!running;
  $<HTMLButtonElement>('#ride-repeat').disabled=!arrived || rideStart===target;
  $('#ride-slow').setAttribute('aria-pressed',String(slow));
  $('#ride-restore').hidden=!blocked;
  $('#ride-repeat').hidden=blocked || reduceMotion.matches;
  $('#ride-slow').hidden=$('#ride-pause').hidden=blocked || reduceMotion.matches;
  return (reading.moving || (arrived && !sameFloor)) && rideStart!==target ? (up?'up':'down') : 'idle';
}

function renderRun(now:number) {
  const reading=readElevatorState(circuit);
  const nextPhase=currentStep(reading);
  const travel = showRide(reading);
  if(mode===3&&diagram==='chain') {
    const signature=[reading.mainsPowerOn,...reading.openLocks].join('|');
    if(signature!==displayedChain){
      renderChain(reading);
      displayedChain=signature;
    }
  }
  const report={
    floor:floorText(reading.carFloor),
    brake:reading.brakeEngaged?'弹簧夹紧':'通电松开',
    chain:!reading.mainsPowerOn?'失电':reading.safetyChainClosed?'闭合':atOpenLanding(reading)?'到站开门，断开':'断开',
  };
  for(const node of $$('[data-reading]')) setText(node,report[node.dataset.reading as keyof typeof report]);
  for(const node of $$('[data-step]')){
    if(Number(node.dataset.step)===nextPhase) node.setAttribute('aria-current','step');
    else node.removeAttribute('aria-current');
  }
  pressed('[data-floor]',node=>Number(node.dataset.floor)===(pendingFloor??reading.targetFloor));
  text('#travel-feedback',describe(reading));
  const safetyExplanation=reading.statusCode==='idle'?'先试光幕或超载。也可以选一层，在运行途中模拟停电。':describe(reading);
  text('#safety-feedback',safetyExplanation);
  $('#fault-curtain').setAttribute('aria-pressed',String(reading.lightCurtainBlocked));
  $('#fault-load').setAttribute('aria-pressed',String(reading.overloaded));
  $('#fault-power').setAttribute('aria-pressed',String(!reading.mainsPowerOn));
  for(const id of ['#fault-curtain','#fault-load']){
    $<HTMLButtonElement>(id).disabled=!aligned(reading)||!reading.mainsPowerOn||reading.moving;
  }

  if(mode!==3) scene?.update({
    ...reading, travel, paused, showMotion:mode===1 || mode===2,
    doorsOpen:reading.mainsPowerOn&&!reading.effectiveCarDoorClosed&&aligned(reading),
    signalActive:reading.mainsPowerOn&&(pendingFloor!==null||reading.signalActive&&!arrivalDoorOpen),
    cameraView,shaftReveal,selectedPart,
  });

  if(!paused&&!frame&&!document.hidden&&(pendingFloor!==null||reading.moving)&&!disposed) {
    lastTime=now;
    frame=requestAnimationFrame(tick);
  }
}

function arriveIfReady() {
  if(circuit.arrived&&!arrivalDoorOpen){
    arrivalDoorOpen=true;
    circuit={...circuit,carDoorClosed:false};
  }
}
function tick(now:number) {
  frame=0;
  if(disposed||document.hidden||paused) return;
  const elapsed=Math.min(.1,Math.max(0,(now-lastTime)/1000));
  if(pendingFloor!==null&&now>=checkUntil){
    circuit={...circuit,targetFloor:pendingFloor,arrived:false};
    pendingFloor=null;
    releaseUntil=readElevatorState(circuit).moving&&!reduceMotion.matches?now+225:0;
  }else if(pendingFloor===null&&now>=releaseUntil){
    releaseUntil=0;
    circuit=stepElevator(circuit,reduceMotion.matches?10:elapsed*(slow ? .4 : 1));
    arriveIfReady();
  }
  renderRun(now);
}
function setFloor(floor:Floor) {
  paused=false;
  sameFloor=Math.abs(circuit.carFloor-floor)<.001;
  if(sameFloor && arrivalDoorOpen) return;
  rideStart=circuit.carFloor;
  if(arrivalDoorOpen) circuit={...circuit,carDoorClosed:true};
  arrivalDoorOpen=false;
  if(!reduceMotion.matches&&!readElevatorState(circuit).moving&&Math.abs(circuit.carFloor-floor)>.001) {
    pendingFloor=floor;
    checkUntil=performance.now()+240;
    releaseUntil=0;
    return;
  }
  pendingFloor=null;
  releaseUntil=0;
  circuit={...circuit,targetFloor:floor,arrived:false};
  if(reduceMotion.matches) {
    circuit=stepElevator(circuit,10);
    arriveIfReady();
  }
}
function renderQuiz() {
  pressed('[data-question]',node=>Number(node.dataset.question)===question);
  for(const node of $$('[data-quiz-panel]')) node.hidden=Number(node.dataset.quizPanel)!==question;
  const answer=answers[question];
  pressed('[data-answer]',node=>node.dataset.answer===answer);
  const feedback=$('#quiz-feedback');
  if(!answer) {
    delete feedback.dataset.correct;
    setText(feedback,'选一个答案看看。');
    return;
  }
  const result=evaluateElevatorQuiz(question,answer);
  feedback.dataset.correct=String(result.correct);
  setText(feedback,`${result.correct?'答对了。':'再想一想。'}${result.message}`);
}
function render() {
  bench.sync(selectedPart, shaftReveal, mode);
  $<HTMLInputElement>('#shaft-reveal').value=String(shaftReveal);
  text('#shaft-value',`${shaftReveal}%`);
  text('#shaft-snap',shaftReveal===100?'恢复外墙':'全透看线');
  pressed('[data-camera-view]',node=>node.dataset.cameraView===cameraView);
  pressed('[data-part]',node=>node.dataset.part===selectedPart);
  const part=elevatorParts[selectedPart??'counterweight'];
  text('#part-title',part.title);
  text('#part-explanation',part.explanation);
  text('#part-prompt',part.prompt);
  $<HTMLAnchorElement>('#part-material').href=`../?play=structure-explorer&material=${encodeURIComponent(part.material)}`;
  if(mode===3) {
    $('#chain-panel').hidden=diagram!=='chain';
    $('#brake-panel').hidden=diagram!=='brake';
    pressed('[data-diagram]',node=>node.dataset.diagram===diagram);
    if(diagram==='brake') renderBrake();
  }
  if(mode===4) renderQuiz();
  $('.lift-parts').hidden=mode!==1;
  roving.forEach(group=>group.refresh());
  renderRun(performance.now());
}
function changeMode(next:Mode) {
  if(next===mode && next!==1) return;
  scene?.setActive(false);
  paused=slow=false;
  mode=next;
  if(next!==3) $(slots[next]).append(scenePanel);
  if(next===1 || next===2) selectedPart=null;
  for(const [index] of modes.entries()){
    $(`#lift-tab-${index+1}`).setAttribute('aria-selected',String(next===index+1));
    $(`#lift-panel-${index+1}`).hidden=next!==index+1;
  }
  if(next===2||next===4){
    shaftReveal=100;
    cameraView='overview';
  }
  scene?.setActive(next!==3);
  render();
}
function toggleLock(id:SafetyLockId) {
  if(id==='car') {
    arrivalDoorOpen=false;
    circuit={...circuit,carDoorClosed:!circuit.carDoorClosed};
  }else if(id==='emergency') circuit={...circuit,emergencyStopOk:!circuit.emergencyStopOk};
  else if(id==='governor') circuit={...circuit,overspeedGovernorOk:!circuit.overspeedGovernorOk};
  else {
    const index=Number(id[0])-1;
    const locks=[...circuit.hallDoorsClosed] as [boolean,boolean,boolean,boolean];
    locks[index]=!locks[index];
    circuit={...circuit,hallDoorsClosed:locks};
  }
  if(readElevatorState(circuit).brakeEngaged) releaseUntil=0;
}
function simulateFault(id:string,target:HTMLElement) {
  pendingFloor=null;
  releaseUntil=0;
  const wasAligned=aligned(readElevatorState(circuit));
  if(id==='fault-power'){
    circuit={...circuit,mainsPowerOn:false,carDoorClosed:true,arrived:false};
    arrivalDoorOpen=false;
    cameraView='overview';
    bench.pick('brake',target);
  }else if(id==='fault-curtain'){
    circuit={...circuit,lightCurtainBlocked:true};
    cameraView='car';
    bench.pick('curtain',target);
  }else if(id==='fault-load'){
    circuit={...circuit,loadKg:920};
    cameraView='car';
  }else {
    const targetFloor=wasAligned?Math.round(circuit.carFloor) as Floor:circuit.targetFloor;
    circuit={...createElevatorState(),carFloor:circuit.carFloor,targetFloor};
    arrivalDoorOpen=false;
    cameraView='overview';
    selectedPart=null;
    if(reduceMotion.matches) {
      circuit=stepElevator(circuit,10);
      arriveIfReady();
    }
  }
}

root.addEventListener('click',event=>{
  if(!(event.target instanceof Element)) return;
  const target=event.target.closest<HTMLButtonElement>('button');
  if(!target) return;
  const data=target.dataset;
  if(data.mode){ changeMode(Number(data.mode) as Mode); return; }
  if(data.cameraView) cameraView=data.cameraView as View;
  else if(data.part) bench.pick(data.part as ElevatorPartId, target, true);
  else if(data.floor) setFloor(Number(data.floor) as Floor);
  else if(target.id==='ride-restore') {
    simulateFault('restore-lift',target);
    $('#lift-panel-1 [data-floor][tabindex="0"]').focus({preventScroll:true});
  }
  else if(target.id==='ride-slow') slow=!slow;
  else if(target.id==='ride-pause') {
    paused=!paused;
    pause();
  } else if(target.id==='ride-repeat') {
    circuit={...circuit,carFloor:rideStart};
    setFloor(circuit.targetFloor);
  }
  else if(data.diagram) diagram=data.diagram as typeof diagram;
  else if(data.lock || target.id==='governor') toggleLock((data.lock??'governor') as SafetyLockId);
  else if(data.brake) brakePowered=data.brake==='on';
  else if(data.question) question=Number(data.question) as ElevatorQuizQuestionId;
  else if(data.answer) answers[question]=data.answer;
  else if(target.id==='shaft-snap') shaftReveal=shaftReveal===100?0:100;
  else if(['fault-power','fault-curtain','fault-load','restore-lift'].includes(target.id)) simulateFault(target.id,target);
  else return;
  render();
});
$<HTMLInputElement>('#shaft-reveal').addEventListener('input',event=>{
  shaftReveal=(event.currentTarget as HTMLInputElement).valueAsNumber;
  render();
});


const roving = [
  rovingGroup($('.lift-tabs'),{items:'button',columns:()=>4}),
  ...$$('.lift-floors').map(group=>rovingGroup(group,{items:'button',columns:()=>4})),
  rovingGroup($('.lift-views'),{items:'button',columns:()=>4}),
  rovingGroup($('.lift-lab-locks'),{items:'button',columns:()=>3}),
  ...$$('.lift-parts,#diagram-choices,#brake-choices,#question-choices,[data-quiz-panel] .lift-options')
    .map(group=>rovingGroup(group,{items:'button'})),
];
function pause(){
  cancelAnimationFrame(frame);
  frame=0;
}
function resume(){
  if(reduceMotion.matches) paused=slow=false;
  if(!document.hidden) render();
  else pause();
}
document.addEventListener('visibilitychange',resume);
reduceMotion.addEventListener('change',resume);
window.addEventListener('pagehide',event=>{
  pause();
  scene?.setActive(false);
  if(event.persisted) return;
  disposed=true;
  document.removeEventListener('visibilitychange',resume);
  reduceMotion.removeEventListener('change',resume);
  roving.forEach(group=>group.destroy());
  scene?.destroy();
});
window.addEventListener('pageshow',event=>{
  if(event.persisted){
    scene?.setActive(mode!==3);
    render();
  }
});
Object.defineProperty(window,'elevatorCircuitDemo',{value:Object.freeze({
  state:()=>{
    const reading=readElevatorState(circuit);
    return {mode,shaftReveal,cameraView,selectedPart,diagram,brakePowered,question,ready:host.dataset.threeReady==='true',
      ...reading,stepIndex:currentStep(reading),requestedFloor:pendingFloor??reading.targetFloor,
      doorsOpen:reading.mainsPowerOn&&!reading.effectiveCarDoorClosed&&aligned(reading)};
  },
})});

changeMode(1);
void import('./elevator-circuit-3d').then(({mountElevator3d})=>{
  if(disposed) return;
  scene=mountElevator3d(host,id=>{
    if(mode!==1) return;
    bench.pick(id,host);
    render();
  });
  scene.setActive(mode!==3);
  render();
}).catch(()=>{
  if(!disposed) bench.fallback();
});
