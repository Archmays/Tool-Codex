import { benchElements, setupBench, revealLabel } from './bench';
import { rovingGroup } from '../../packages/ui/input';
import { washingMaterialLabels, washingParts } from './data/washing-machine-parts';
import {
  applyWashingAction, checkWashingQuizAnswer, createWashingState, deriveWashingSnapshot, WASHING_QUIZ_QUESTIONS,
  type WashingAction, type WashingSnapshot, type WashingStage,
} from './washing-machine-model';
import type { mountWashing3d, WashingPartId, WashingView } from './washing-machine-3d';

type Mode = 1 | 2 | 3 | 4;
type Question = typeof WASHING_QUIZ_QUESTIONS[number]['id'];
type Fault = Extract<WashingAction, {type:'fault'}>['fault'];
type Diagram = 'pressure' | 'spin';

const modes = ['拆看滚筒','洗衣过程','水位甩干','排查故障'];
const views: Record<WashingView, string> = {
  overview: '全景', 'drum-closeup': '内筒近景', 'air-tube-side': '气压管侧面', 'base-pump': '底部与排水泵',
};
const stages: Record<WashingStage, string> = {
  ready: '待命', filling: '进水', washing: '摔打洗涤', draining: '排水', spinning: '高速甩干',
  'door-locked-hold': '门锁拦住了', 'drain-blocked': '排水堵住了', 'imbalance-limit': '降速匀衣',
  'no-water': '没有进水', 'power-off': '断电停机',
};
const faults = {
  'door-locked-hold': { label: '有水时试开门', view: 'drum-closeup' },
  'drain-blocked': { label: '硬币堵住排水管', view: 'base-pump' },
  'imbalance-limit': { label: '只洗一条湿毛毯', view: 'overview' },
  'no-water': { label: '忘开水龙头', view: 'air-tube-side' },
} satisfies Partial<Record<Fault, {label:string;view:WashingView}>>;
const safety = '运行中、内筒还在转或里面有水时，别硬扳门把手。别单洗一件很沉的衣物，也别爬进或伸手进滚筒。';

const root = document.querySelector<HTMLElement>('.wm-page')!;
const poster = root.querySelector<HTMLElement>('.stage-poster')!;
const { $, $$, setText, text, pressed } = benchElements(root);
const choice = (key: string, value: string | number, name: string) =>
  `<button type="button" data-${key}="${value}" aria-pressed="false">${name}</button>`;
const command = (action: string, name: string) =>
  `<button type="button" data-action="${action}">${name}</button>`;
const panel = (id: Mode, className: string) =>
  `<section id="wm-panel-${id}" class="${className}" role="tabpanel" aria-labelledby="wm-tab-${id}"${id === 1 ? '' : ' hidden'}>`;
const readings = () => `<dl class="wm-readings" aria-label="洗衣机实时读数">
  <div><dt>当前步骤</dt><dd data-reading="stage"></dd></div>
  <div><dt>外筒水位</dt><dd><span data-reading="water"></span><small class="wm-water-pressure" data-reading="pressure"></small></dd></div>
  <div><dt>内筒转速</dt><dd data-reading="rpm"></dd></div>
  <div><dt>安全门锁</dt><dd data-reading="lock"></dd></div>
</dl>`;
const meter = `<label class="wm-meter"><span>衣物含水量</span><strong data-reading="moisture"></strong><progress max="100" value="0"></progress></label>`;

root.innerHTML = `
<header><h1>洗衣机排完水，为什么还要甩？</h1></header>
<div class="wm-tabs" role="tablist" aria-label="选择观察方式">${modes.map((name, index) =>
  `<button type="button" id="wm-tab-${index + 1}" role="tab" aria-controls="wm-panel-${index + 1}" data-mode="${index + 1}">${name}</button>`).join('')}</div>
${panel(1, 'wm-layout first-look')}
  <section class="wm-card first-action" aria-labelledby="experiment-title">
    <h2 id="experiment-title">看筒里的水，再看衣服里的水</h2>
    <svg class="experiment-picture" viewBox="0 0 300 92" aria-hidden="true">
      <defs><clipPath id="inner-drum"><circle cx="54" cy="46" r="37"/></clipPath></defs>
      <circle cx="54" cy="46" r="39" fill="#ecf6fa" stroke="#637e93" stroke-width="5"/>
      <g clip-path="url(#inner-drum)">
        <rect id="wash-level" x="15" width="78" height="80" fill="#61c7ef"/>
        <path id="shirt" d="M45 26q9 12 18 0l15 10-6 11-6-3v22H42V44l-6 3-6-11z" fill="#ffb94c" stroke="#ad520d" stroke-width="2"/>
      </g>
      <path id="spray" d="M13 20l-6-5m3 30H3m10 27-6 5m88-57 6-5m-3 30h7M95 72l6 5" stroke="#1687b9" stroke-width="4" stroke-linecap="round"/>
      <g text-anchor="start"><text x="123" y="22" id="wash-phase"></text>
      <text x="123" y="51">筒内水位</text><text x="123" y="79">衣服含水</text></g>
      <text x="262" y="51" data-reading="water"></text><text x="262" y="79" data-reading="moisture"></text>
    </svg>
    <div class="first-buttons"><button type="button" id="wash-next"></button><button type="button" id="wash-reset">重新开始</button></div>
    <p class="first-result" role="status"></p>
  </section>
  <div class="first-scene" id="overview-slot"></div>
  <aside class="wm-card wm-aside"><h2 id="part-title"></h2><p id="part-explanation"></p><div id="part-materials" class="wm-materials"></div>
    ${readings()}<div class="wm-options" id="temperature-choices" role="group" aria-label="选择水温">${choice('temperature','20','常温 20°C')}${choice('temperature','40','温水 40°C')}</div>
    <p class="wm-safety">${safety}</p>
  </aside>
</section>
${panel(2, 'wm-layout')}
  <div id="flow-slot"></div>
  <aside class="wm-card wm-aside"><h2>从进水到甩干</h2>${readings()}${meter}
    <p class="wm-power">整机用电 <strong data-reading="power"></strong> · <span data-reading="temperature"></span></p>
    <div class="wm-options wm-flow-actions" role="group" aria-label="推进洗衣程序">
      ${command('start','开始洗衣')}${command('step','推进这一步 +2 秒')}${command('finish','快进到甩干完成')}
    </div>
    <ol class="wm-steps" aria-label="洗衣过程">
      <li data-stage="filling">进水</li><li data-stage="washing">摔打</li><li data-stage="draining">排水</li><li data-stage="spinning">甩干</li>
    </ol>
    <p class="wm-note wm-callout" id="flow-status" role="status" tabindex="-1"></p>
  </aside>
</section>
${panel(3, '')}
  <div class="wm-options" id="diagram-choices" role="group" aria-label="选择原理图">
    ${choice('diagram','pressure','细气压管测水位')}${choice('diagram','spin','高速甩干脱水')}
  </div>
  <div id="pressure-panel" class="wm-layout">
    <article class="wm-card"><h2>水位升高，空气来报信</h2><div class="wm-diagram" id="svg-air-pressure"></div></article>
    <aside class="wm-card wm-aside"><h2>气压通知进水阀</h2>
      <p>水从下方挤压细管里的密封空气。气压升到设定值后，顶部膜片推动开关，进水阀就关闭。</p>
      <p class="wm-note">水留在外筒下部。顶部开关只接触空气，因此可以隔着一根管测水位。</p>
    </aside>
  </div>
  <div id="spin-panel" class="wm-layout" hidden>
    <article class="wm-card"><h2>衣服留在筒里，水穿过小孔</h2><div class="wm-diagram" id="svg-centrifugal-spin"></div></article>
    <aside class="wm-card wm-aside"><h2>小孔让水离开内筒</h2>
      <p>高速旋转时，衣服贴住筒壁。水穿过小孔，离开内筒后沿切线飞走，再由外筒底部收集。</p>
      <p class="wm-note">衣物偏到一侧会让滚筒晃动。洗衣机先降速，把衣服抖匀后才会再提速。</p>
    </aside>
  </div>
</section>
${panel(4, 'wm-layout wm-fault')}
  <div class="wm-scene-slot" id="fault-slot"></div>
  <aside class="wm-card wm-aside wm-fault-controls"><h2>选一个故障，看看为什么停住</h2>${readings()}
    <div class="wm-options wm-fault-switches" role="group" aria-label="模拟故障">${Object.entries(faults).map(([key, fault])=>choice('fault',key,fault.label)).join('')}</div>
    <div class="wm-options" role="group" aria-label="恢复与断电">${command('restore','恢复正常')}${choice('power','toggle','模拟拔掉电源')}</div>
    <p class="wm-note wm-callout" id="fault-status" role="status"></p>
  </aside>
  <article class="wm-card wm-quiz"><h2>判断一下</h2>
    <div class="wm-options" id="question-choices" role="group" aria-label="选择判断题">${WASHING_QUIZ_QUESTIONS.map(({id})=>choice('question',id,`第 ${id} 题`)).join('')}</div>
    ${WASHING_QUIZ_QUESTIONS.map(({id,prompt,choices})=>`<div data-quiz-panel="${id}"${id === 1 ? '' : ' hidden'}><h3>${prompt}</h3><div class="wm-options" role="group" aria-label="选择答案">${choices.map(answer=>choice('answer',answer.id,answer.label)).join('')}</div></div>`).join('')}
    <p class="wm-note" id="quiz-feedback" role="status">选一个答案看看。</p>
  </article>
</section>
<footer class="wm-card wm-rules"><details><summary>科学来源与模型说明</summary><p>水位按模型刻度显示。压力、转速、功率和用时为演示值，实际参数因机型和程序而异。门锁有多种设计，展品采用热敏 PTC 锁示意。</p>
  <a href="./washing-machine-sources.md" tabindex="0" target="_blank" rel="noopener">看科学来源 →</a></details></footer>`;

const scenePanel = document.createElement('article');
scenePanel.className = 'wm-card';
scenePanel.innerHTML = `
<div class="wm-options wm-views" role="group" aria-label="切换视角">${Object.entries(views).map(([id,label])=>choice('camera-view',id,label)).join('')}</div>
<div class="wm-stage" id="washing-stage" tabindex="0" role="group" aria-label="滚筒洗衣机三维剖面。点部件或用下方按钮查看。方向键切换视角。"></div>
<p class="wm-note" id="no-webgl" role="status" hidden>三维暂时打不开，还能用按钮和原理图做实验。</p>
<div class="wm-options wm-shell" role="group" aria-label="外壳透视">${[0,30,65,100].map(value=>choice('reveal',value,revealLabel(value))).join('')}</div>
<div class="wm-options wm-parts" role="group" aria-label="查看洗衣机部件">${Object.entries(washingParts).map(([id,part])=>choice('part',id,part.label)).join('')}</div>`;
$('#overview-slot').append(scenePanel);
const host = $('#washing-stage');
const bench = setupBench(host, poster, washingParts, views, [
  ['counterweight-and-springs', '减震弹簧', 311, 169, 'overview'],
  ['air-tube-and-valve', '气压管', 612, 180, 'air-tube-side'],
  ['drum-and-lifters', '内筒', 410, 236, 'drum-closeup'],
  ['door-lock-and-pump', '排水泵', 525, 357, 'base-pump'],
], (id, level, view) => {
  selectedPart = id;
  shellReveal = level;
  if (view) cameraView = view;
}, render);
root.removeAttribute('aria-busy');

let machine = createWashingState();
let mode: Mode = 1;
let cameraView: WashingView = 'overview';
let shellReveal = 65;
let selectedPart: WashingPartId | null = null;
let diagram: Diagram = 'pressure';
let question: Question = 1;
let displayedPart: WashingPartId | undefined;
const answers: Partial<Record<Question, string>> = {};
let scene: ReturnType<typeof mountWashing3d> | undefined;
let disposed = false;
const slots = {1:'#overview-slot', 2:'#flow-slot', 4:'#fault-slot'} as const;



function svg(label: string, height: number, content: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ${height}" role="img" aria-label="${label}">${content}</svg>`;
}
function caption(x: number, y: number, label: string, color = '#564b42') {
  return `<text data-svg-caption x="${x}" y="${y}" text-anchor="middle" fill="${color}">${label}</text>`;
}
function stroke(d: string, color: string, width = 4) {
  return `<path data-svg-obstacle d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function shape(d: string, fill: string) {
  return `<path data-svg-obstacle d="${d}" fill="${fill}"/>`;
}
function rect(x: number, y: number, w: number, h: number, fill: string, border = 'none', radius = 0) {
  return `<rect data-svg-obstacle x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${border}" stroke-width="2"/>`;
}
function circle(x: number, y: number, r: number, fill: string, border = 'none', width = 0) {
  return `<circle data-svg-obstacle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${border}" stroke-width="${width}"/>`;
}

function pressureDiagram() {
  const air = '#bf9464', steel = '#71817e', blue = '#487c8b', water = '#bddfe3';
  const cell = (x: number, high: boolean) => {
    const level = high ? 213 : 313;
    return `${rect(x,190,178,148,'#f8f4eb',steel,12)}
      ${rect(x+8,level,162,330-level,water,'none',5)}${stroke(`M${x+8} ${level}h162`,blue,3)}
      ${stroke(`M${x+164} 321h47V152`,steel,13)}
      ${stroke(`M${x+164} 321h47V144`,air,7)}
      ${stroke(`M${x+164} 321h47v-${high ? 108 : 9}`,blue,7)}
      ${rect(x+192,125,37,30,'#ece5d9',steel,5)}
      ${stroke(high ? `M${x+196} 141q14-15 29 0` : `M${x+196} 142h29`,air,3)}
      ${stroke(high ? `M${x+222} 126l24-13m10 10h15` : `M${x+221} 125h50`,steel,4)}
      ${circle(x+250,125,4,steel)}
      ${high ? shape(`M${x+205} 195h12l-6-10z`,air) : ''}`;
  };
  $('#svg-air-pressure').innerHTML = svg('左侧：水少，气压低，电路接通。右侧：水升高，管中空气受压，膜片打开开关，停止进水。', 478, `
    ${caption(206,47,'水少 · 气压低')}${caption(535,47,'水满 · 气压高')}
    ${cell(67,false)}${cell(396,true)}
    ${caption(206,414,'膜片平放 · 阀门进水',blue)}${caption(535,414,'膜片上顶 · 进水停下',blue)}`);
}

function spinDiagram() {
  const steel = '#879794', teal = '#50869a', cloth = '#bd876e';
  const barrel = (x: number) => `${circle(x,236,108,'#eeeee7',steel,9)}
    ${circle(x,236,94,'#f8f6ed',steel,2)}
    ${Array.from({length:20},(_,i)=>{
      const angle = i * Math.PI / 10;
      return circle(x+99*Math.cos(angle),236+99*Math.sin(angle),2.7,'#526661');
    }).join('')}
    <g data-spin-arrow="drum">
      ${stroke(`M${x-74} 177q59-75 129-18`,steel,4)}${shape(`M${x+58} 152l8 15-17-3z`,steel)}
    </g>`;
  $('#svg-centrifugal-spin').innerHTML = svg('洗衣机内筒高速转动。织物贴着筒壁，水从小孔穿出，在离开之后沿切线飞走。', 478, `
    ${caption(198,51,'织物贴住筒壁')}${caption(520,51,'水从小孔穿出')}
    ${barrel(198)}${barrel(520)}
    ${shape('M112 263q21 25 43 26q28 20 55 24q-34 12-65-10q-20-14-33-40z',cloth)}
    ${shape('M230 314q23-14 31-35l17-19q-5 38-48 54z','#d6ac98')}
    ${shape('M443 267q27 30 66 49q-36 10-57-19z',cloth)}
    <g data-spin-arrow="water">
      ${circle(628,236,6,teal)}${stroke('M628 236V294',teal,4)}${shape('M620 290l8 16 8-16z',teal)}
    </g>
    <g data-spin-arrow="water">
      ${circle(520,344,6,teal)}${stroke('M520 344H462',teal,4)}${shape('M466 336l-16 8 16 8z',teal)}
    </g>
    ${caption(198,429,'衣服留在内筒','#825744')}${caption(520,429,'水滴沿切线飞走',teal)}`);
}

function describe(s: WashingSnapshot) {
  switch (s.stage) {
    case 'ready': return s.clothesMoisturePct === 18
      ? '水已排净，内筒停稳后解锁。衣服甩掉了大部分水，还带一点潮气。'
      : '按开始洗衣，再分步观察进水、摔打、排水和甩干。';
    case 'filling': return '进水阀打开。水位升高时，细管里的空气也被压紧。';
    case 'washing': return s.drumRpm === 0
      ? '滚筒短暂停一下。下次启动会换方向，让衣服翻得更匀。'
      : '进水阀关闭。提升筋带着衣服转上去，再让衣服摔回水里。';
    case 'draining': return '排水泵把污水送进排水管。先排走外筒里的水，再开始甩干。';
    case 'spinning': return '内筒每分钟转一千圈。水穿过小孔，外筒收住它，再经排水泵送走。';
    case 'door-locked-hold': return '筒内水还没排净，门锁会拦住。等水排走、内筒停稳才能开门。';
    case 'drain-blocked': return '硬币卡在排水路上。水位降不下去，洗衣机就不会开始甩干。';
    case 'imbalance-limit': return '湿毛毯挤到一边，内筒晃动变大。洗衣机降到 90 rpm，先试着抖匀衣服。';
    case 'no-water': return '墙边龙头没有打开，水位和气压都升不起来，洗涤程序暂时停住。';
    case 'power-off': return s.doorLocked
      ? '电机和水泵停止。筒内还有水，安全锁仍然拦住机门。'
      : '电机和水泵都已停止。';
  }
}

function renderQuiz() {
  pressed('[data-question]', node=>Number(node.dataset.question) === question);
  for (const node of $$('[data-quiz-panel]')) node.hidden = Number(node.dataset.quizPanel) !== question;
  for (const node of $$('[data-answer]')) {
    const id = Number(node.closest<HTMLElement>('[data-quiz-panel]')!.dataset.quizPanel) as Question;
    node.setAttribute('aria-pressed', String(node.dataset.answer === answers[id]));
  }
  const answer = answers[question];
  const feedback = $('#quiz-feedback');
  if (!answer) {
    delete feedback.dataset.correct;
    setText(feedback, '选一个答案看看。');
    return;
  }
  const result = checkWashingQuizAnswer(question, answer);
  feedback.dataset.correct = String(result.correct);
  setText(feedback, `${result.correct ? '答对了。' : '再想一想。'}${result.message}`);
}

function render() {
  bench.sync(selectedPart, shellReveal, mode);
  const s = deriveWashingSnapshot(machine);
  const phase=s.cycleStage;
  const blocked=!s.canAdvance&&!s.canStart;
  const done=phase==='ready'&&s.clothesMoisturePct>0;
  const steps={
    ready:['启动进水',done?'水从小孔飞出，衣服还有点湿，需要晾干。':'先让水流进筒里，看看衣服会吸进多少水。'],
    filling:['看翻滚','水位升高，衣服也开始吸水。'],
    washing:['看排水','内筒把衣服带高再摔下，水浸透了衣服。'],
    draining:['看甩干','排水泵在抽水。筒里水少了，衣服里的水也少了吗？'],
    spinning:['看结果','内筒转得快，水穿过小孔飞出去，衣服留在筒里。'],
  };
  text('#wash-phase',done?'洗完了':stages[s.stage]);
  text('#wash-next',blocked?'恢复模型':steps[phase][0]);
  text('.first-result',blocked?'机器停下了。恢复模型，再试一次。':steps[phase][1]);
  $('#wash-level').setAttribute('y',String(84-s.waterLevelPct*.76));
  $('#shirt').setAttribute('transform',phase==='spinning'?'rotate(120 54 46) translate(0 -12)':phase==='washing'?'rotate(-50 54 46)':'translate(0 10)');
  $('#spray').setAttribute('visibility',s.spinActive?'visible':'hidden');
  const report = {
    stage: stages[s.stage], water: `${s.waterLevelPct.toFixed(0)}%`, pressure: `${s.airTubePressureKpa.toFixed(2)} kPa`,
    rpm: `${s.drumRpm} rpm`, lock: s.doorLocked ? '已锁' : '可开', power: `${s.powerWatts} W`,
    moisture: `${s.clothesMoisturePct.toFixed(0)}%`, temperature: `${s.washTempC}°C`,
  };
  for (const node of $$('[data-reading]')) setText(node, report[node.dataset.reading as keyof typeof report]);
  $('progress').setAttribute('value', String(s.clothesMoisturePct));
  const partId = selectedPart ?? 'drum-and-lifters';
  if (displayedPart !== partId) {
    const part = washingParts[partId];
    setText($('#part-title'), part.title);
    setText($('#part-explanation'), part.explanation);
    $('#part-materials').innerHTML = part.materials.map(id =>
      `<a href="../?play=structure-explorer&amp;material=${id}" tabindex="0" target="_top">${washingMaterialLabels[id]} →</a>`).join('');
    displayedPart = partId;
  }
  pressed('[data-camera-view]', node=>node.dataset.cameraView === cameraView);
  pressed('[data-reveal]', node=>Number(node.dataset.reveal) === shellReveal);
  pressed('[data-part]', node=>node.dataset.part === selectedPart);
  pressed('[data-temperature]', node=>Number(node.dataset.temperature) === s.washTempC);
  pressed('[data-fault]', node=>node.dataset.fault === s.stage);
  pressed('[data-power]', ()=>!s.powerPlugged);
  setText($('[data-power]'), s.powerPlugged ? '模拟拔掉电源' : '接回模型电源');
  $('.wm-parts').hidden = mode !== 1;
  $<HTMLButtonElement>('[data-action="start"]').disabled = !s.canStart;
  for (const action of ['step', 'finish']) $<HTMLButtonElement>(`[data-action="${action}"]`).disabled = !s.canAdvance;
  for (const node of $$('[data-stage]')) {
    if (node.dataset.stage === s.cycleStage) node.setAttribute('aria-current','step');
    else node.removeAttribute('aria-current');
  }
  for (const id of ['#flow-status', '#fault-status']) {
    const status = $(id);
    status.dataset.alert = String(['door-locked-hold','drain-blocked','imbalance-limit','no-water','power-off'].includes(s.stage));
    setText(status, mode === 4 && s.stage === 'ready' ? '先选一处故障。观察转速、水位或门锁怎样变化。' : describe(s));
  }
  $('#pressure-panel').hidden = diagram !== 'pressure';
  $('#spin-panel').hidden = diagram !== 'spin';
  pressed('[data-diagram]', node=>node.dataset.diagram === diagram);
  if (mode === 4) renderQuiz();
  if (mode !== 3) scene?.update({...s, cameraView, shellReveal, selectedPart: mode === 1 ? selectedPart : null});
  roving.forEach(group=>group.refresh());
}

function changeMode(next: Mode) {
  if (next !== mode) {
    scene?.setActive(false);
    if (next !== 3) $(slots[next]).append(scenePanel);
    cameraView = next === 2 ? 'drum-closeup' : 'overview';
    shellReveal = next === 1 ? 65 : 100;
  }
  mode = next;
  for (const [index] of modes.entries()) {
    $(`#wm-tab-${index+1}`).setAttribute('aria-selected', String(index+1 === next));
    $(`#wm-panel-${index+1}`).hidden = index+1 !== next;
  }
  scene?.setActive(next !== 3);
  render();
}

function update(action: WashingAction) {
  machine = applyWashingAction(machine, action);
}

root.addEventListener('click', event=>{
  if (!(event.target instanceof Element)) return;
  const target = event.target.closest<HTMLButtonElement>('button');
  if (!target) return;
  const data = target.dataset;
  if (data.mode) {
    changeMode(Number(data.mode) as Mode);
    return;
  }
  if (target.id==='wash-next'||target.id==='wash-reset') {
    const s=deriveWashingSnapshot(machine);
    if(target.id==='wash-reset'||(!s.canAdvance&&!s.canStart)) update({type:'restore'});
    else {
      if(s.canStart) update({type:'start'});
      // Stop between stages so the two water readings can be compared at leisure.
      else for(let time=0;time<60&&machine.cycleStage===s.cycleStage;time++) update({type:'step',seconds:1});
      if(machine.cycleStage!=='ready') update({type:'step',seconds:2});
    }
    cameraView=machine.cycleStage==='draining'?'base-pump':'overview';
  } else if (data.cameraView) cameraView = data.cameraView as WashingView;
  else if (data.reveal) shellReveal = Number(data.reveal);
  else if (data.part) bench.pick(data.part as WashingPartId, target, true);
  else if (data.temperature && deriveWashingSnapshot(machine).washTempC !== Number(data.temperature)) update({type:'toggle',field:'warmWash'});
  else if (data.diagram) diagram = data.diagram as Diagram;
  else if (data.question) question = Number(data.question) as Question;
  else if (data.answer) answers[question] = data.answer;
  else if (data.fault) {
    const fault = data.fault as keyof typeof faults;
    update({type:'fault',fault});
    cameraView = faults[fault].view;
  } else if (data.power) update({type:'toggle',field:'powerPlugged'});
  else if (data.action === 'start') {
    update({type:'start'});
    render();
    const step = $<HTMLButtonElement>('[data-action="step"]');
    if (!step.disabled) step.focus({preventScroll:true});
    else $('#flow-status').focus({preventScroll:true});
    return;
  } else if (data.action === 'step' || data.action === 'finish') {
    update({type:'step',seconds:data.action === 'step' ? 2 : 60});
    if (!deriveWashingSnapshot(machine).canAdvance) {
      render();
      const start = $<HTMLButtonElement>('[data-action="start"]');
      if (!start.disabled) start.focus({preventScroll:true});
      else $('#flow-status').focus({preventScroll:true});
      return;
    }
  } else if (data.action === 'restore') {
    update({type:'restore'});
    cameraView = 'overview';
  } else return;
  render();
});

const roving = [
  rovingGroup($('.wm-tabs'), {items:'button', columns:()=>4}),
  rovingGroup($('.wm-views'), {items:'button', columns:()=>4}),
  rovingGroup($('.wm-fault-switches'), {items:'button', columns:()=>2}),
  ...$$('.wm-shell,.wm-parts,.wm-flow-actions,#temperature-choices,#diagram-choices,#question-choices,[data-quiz-panel] .wm-options')
    .map(group=>rovingGroup(group,{items:'button'})),
];
window.addEventListener('pagehide', event=>{
  scene?.setActive(false);
  if (event.persisted) return;
  disposed = true;
  roving.forEach(group=>group.destroy());
  scene?.destroy();
});
window.addEventListener('pageshow', event=>{
  if (event.persisted) {
    scene?.setActive(mode !== 3);
    render();
  }
});
Object.defineProperty(window, 'washingMachineDemo', {value:Object.freeze({
  state: ()=>({mode,cameraView,shellReveal,selectedPart,diagram,question,ready:host.dataset.threeReady === 'true',...deriveWashingSnapshot(machine)}),
})});

pressureDiagram();
spinDiagram();
changeMode(1);
void import('./washing-machine-3d').then(({mountWashing3d})=>{
  if (disposed) return;
  scene = mountWashing3d(host, id=>{
    if (mode !== 1) return;
    bench.pick(id,host);
    render();
  });
  scene.setActive(mode !== 3);
  render();
}).catch(()=>{
  if (!disposed) bench.fallback();
});
