import { bindInputLifecycle, ignoreGameKey, rovingGroup } from '../../packages/ui/input';
import { createCircuit, evaluateLabChallenge, leakWasher, readCircuit, repairWasher, toggleCircuit, type CircuitControlId } from './house-wiring-model';
import type { CameraView, createHouseWiring3D } from './house-wiring-3d';
import { wiringParts } from './data/house-wiring-parts';

type Mode = 1 | 2 | 3 | 4;
type LabId = 1 | 2 | 3;
type Placement = 'lighting' | 'kitchen';
type LabLoad = 'livingLight' | 'fan' | 'kettle' | 'oven';
const modes = ['跟着电走', '墙后规律', '为什么跳闸？', '小小布线师'];
const cameras: Record<CameraView, string> = { overview:'全屋总览', breakers:'强电箱', rooms:'客厅与卧室', utility:'厨房与卫生间' };
const breakers = { main:'2P 总开', lighting:'C10 照明', living:'C16 客厅', kitchen:'C20 厨房', bath:'C16 洗衣机' };
const breakerText = { on:'合闸', off:'断开', tripped:'已跳闸' };
const quick = { livingLight:'客厅灯', bedroomA:'卧室门口', bedroomB:'卧室床头', deskLamp:'台灯', fan:'风扇', kettle:'烧水壶', main:'总开关' };
const loads = { livingLight:'客厅灯 · 12 W', fan:'电风扇 · 55 W', kettle:'烧水壶 · 2000 W', oven:'电烤箱 · 1500 W' };
const actionIds = new Set([...Object.keys(breakers), ...Object.keys(quick),'microwave','oven','washer']);
const root = document.querySelector<HTMLElement>('.wiring-page')!;
const poster = root.querySelector<HTMLElement>('.stage-poster')!;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
const $$ = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const button = (attr: string, value: string, name: string) => `<button type="button" data-${attr}="${value}" aria-pressed="false">${name}</button>`;
const action = (id: string, name: string) => button('action',id,name);
const choice = (key: string, values: Record<string,string>) => Object.entries(values).map(([id,label])=>
  `<button type="button" data-lab-choice="${key}" data-value="${id}" aria-pressed="false">${label}</button>`).join('');

root.innerHTML = `
<header class="wiring-intro"><h1>墙后面的电：家里电路怎么走？</h1><p>拉透墙皮看电表、强电箱和暗线，弄懂灯怎么亮、插座怎么保护人。</p></header>
<div class="w-mode-tabs" role="tablist" aria-label="选择观察方式">${modes.map((label,i)=>`<button type="button" id="w-mode-${i+1}" data-w-mode="${i+1}" role="tab" aria-controls="w-panel-${i+1}">${i+1} ${label}</button>`).join('')}</div>
<section id="w-panel-1" role="tabpanel" aria-labelledby="w-mode-1" class="w-layout">
  <div id="scene-home"></div>
  <aside class="w-card w-part" aria-labelledby="w-part-title">
    <div class="w-meter"><p>电表 · 全屋当前功率</p><output id="meter-watts"></output></div>
    <h2 id="w-part-title"></h2><p id="w-part-detail"></p><p id="w-part-state" class="w-tag"></p>
    <p id="w-part-question" class="w-note"></p><a id="w-material" tabindex="0" target="_top">查看材料来源 →</a>
  </aside>
</section>
<section id="w-panel-2" role="tabpanel" aria-labelledby="w-mode-2" hidden>
  <div class="w-choices w-section-tabs" role="group" aria-label="选择放大图">${button('closeup','socket','五孔插座')}${button('closeup','twoway','双控开关')}</div>
  <div class="w-layout" id="w-socket"><article class="w-card"><h2>长地脚先接触</h2><div class="w-diagram" id="socket-diagram"></div>
    <div class="w-choices"><button type="button" id="socket-cover">拆开面板</button><button type="button" id="socket-step">插到接地位置</button></div>
    <label class="w-slider" for="socket-insertion">插入三脚插头 <output id="socket-percent">0%</output><input type="range" id="socket-insertion" min="0" max="100" value="0"></label></article>
    <aside class="w-card"><h2>谁先接通？</h2><ul class="w-legend w-legend-list"><li><i class="n"></i>左零 N · 蓝</li><li><i class="l"></i>右火 L · 红</li><li><i class="pe"></i>上接地 PE · 黄绿</li></ul>
    <p id="socket-feedback" class="w-note" role="status"></p><p>地脚比另两脚长，插入时先接地，拔出时最后离开。</p></aside></div>
  <div class="w-layout" id="w-twoway" hidden><article class="w-card"><h2>门口与床头控制同一盏灯</h2><div class="w-diagram" id="switch-diagram"></div>
    <div class="w-choices"><button type="button" id="switch-cover">拆开面板</button>${action('bedroomA','扳门口开关')}${action('bedroomB','扳床头开关')}</div></article>
    <aside class="w-card"><h2>跨接线走哪一条？</h2><p id="switch-feedback" class="w-note" role="status"></p>
    <p>火线从门口开关进入，经一条跨接线到床头开关。两端选择同一条线，灯的回路才闭合。</p><p>灯的零线直接回到电源。</p></aside></div>
</section>
<section id="w-panel-3" role="tabpanel" aria-labelledby="w-mode-3" hidden>
  <div class="w-choices w-section-tabs" role="group" aria-label="选择实验">${button('experiment','overload','厨房过载')}${button('experiment','leakage','洗衣机漏电')}</div>
  <div class="w-layout w-experiment-layout"><div id="experiment-scene"></div>
  <aside class="w-card" id="overload-experiment"><h2>三台一起开，会怎样？</h2>
    <p>厨房电器合计需要 <output id="kitchen-amps">0.0 A</output>。</p>
    <div class="w-current" role="meter" aria-label="厨房电流需求" aria-valuemin="0" aria-valuemax="24" aria-valuenow="0"><i></i><b></b></div>
    <div class="w-scale"><span>0 A</span><span>20 A 额定线</span></div>
    <div class="w-choices w-appliances">${action('kettle','烧水壶 · 9.1 A')}${action('microwave','微波炉 · 5.5 A')}${action('oven','电烤箱 · 6.8 A')}</div>
    ${action('kitchen','扳动厨房分路')}<p id="overload-feedback" class="w-note" role="status"></p>
    <p class="w-small">模拟用额定值演示过载。真实断路器的动作时间会随电流与条件变化。</p></aside>
  <aside class="w-card" id="leakage-experiment" hidden><h2>少回来的电去了哪儿？</h2>
    <div class="w-choices">${action('washer','洗衣机')}<button type="button" id="simulate-leak">模拟洗衣机外壳漏电</button><button type="button" id="repair-leak">修好绝缘并复位</button></div>
    <p id="leakage-label" class="w-small"></p><dl class="w-readings">
      <div><dt><i class="l"></i>火线送出</dt><dd id="leak-line"></dd></div>
      <div><dt><i class="n"></i>零线返回</dt><dd id="leak-neutral"></dd></div>
      <div><dt><i class="pe"></i>PE 分流</dt><dd id="leak-earth"></dd></div>
    </dl><p id="leakage-feedback" class="w-note" role="status"></p></aside></div>
</section>
<section id="w-panel-4" role="tabpanel" aria-labelledby="w-mode-4" hidden>
  <div class="w-choices w-section-tabs" role="group" aria-label="选择布线题">${button('challenge','1','安全点灯')}${button('challenge','2','两盏灯各自亮')}${button('challenge','3','给电器分路')}</div>
  <div class="w-layout"><article class="w-card"><h2 id="lab-title"></h2><div class="w-diagram" id="lab-diagram"></div><p id="lab-feedback" class="w-note" role="status"></p></article>
  <aside class="w-card"><div data-lab-panel="1"><h2>先选线路，再放开关</h2>
    <div class="w-choices" role="group" aria-label="电源连接">${choice('connection',{closed:'两端接 L 与 N',open:'只接一端',short:'火零直接相接'})}</div>
    <div class="w-choices" role="group" aria-label="开关位置">${choice('switchLine',{L:'开关在火线 L',N:'开关在零线 N',none:'暂不装开关'})}</div></div>
  <div data-lab-panel="2" hidden><h2>接好两盏灯，再分别试开关</h2>
    <div class="w-choices" role="group" aria-label="两灯接法">${choice('topology',{parallel:'并联',series:'串联',shared:'共用总开关'})}</div>
    <div class="w-choices">${button('lab-toggle','a','开关 1')}${button('lab-toggle','b','开关 2')}</div></div>
  <div data-lab-panel="3" hidden><h2>把电器分到两条路</h2><p>C10 照明 2200 W，C20 大功率 4400 W。</p>
    ${Object.entries(loads).map(([id,label])=>`<label class="w-placement">${label}<select data-lab-place="${id}"><option value="lighting">C10 照明</option><option value="kitchen">C20 大功率</option></select></label>`).join('')}</div></aside></div>
</section>
<footer class="w-safety"><h2>屏幕上放心试，家里交给大人</h2><p>屏幕上的强电箱和插座可以放心试跳闸。家里有危险的 220 V 市电。不要把手或金属物品伸进插座孔，也不要碰破皮电线。发现异常立刻告诉大人。</p>
<details><summary>交流电与模型说明</summary><p>中国家庭常见单相电源是 220 V、50 Hz，电流每秒换向 100 次。光珠和箭头表示能量传递与闭合回路，不是电子的实际运动。布局为教学微缩示意，不作施工图。</p><a tabindex="0" href="./house-wiring-sources.md" target="_blank" rel="noopener">查看科学来源与示意边界</a></details></footer>`;

const scenePanel = document.createElement('article');
scenePanel.className = 'w-card w-scene-card';
scenePanel.innerHTML = `
<div class="w-choices w-views" role="group" aria-label="切换观察位置">${Object.entries(cameras).map(([id,label])=>button('camera-view',id,label)).join('')}</div>
<div class="w-stage" id="wiring-stage" tabindex="0" role="group" aria-label="三维房屋。点击部件操作，也可用下方按钮。方向键切换视角。"></div>
<p id="w-webgl-note" class="w-note" role="status" hidden>暂时无法打开三维。你仍可用图和按钮完成实验。</p>
<div class="w-wall-controls"><label class="w-slider" for="wall-reveal">墙皮透视 <output id="wall-percent">65%</output>
<input type="range" id="wall-reveal" min="0" max="100" value="65" aria-label="墙皮透视"></label><button type="button" id="wall-snap">全透看线</button></div>
<ul class="w-legend" aria-label="导线图例"><li><i class="l"></i>火线 L</li><li><i class="n"></i>零线 N</li><li><i class="pe"></i>保护地线 PE</li></ul>
<div class="w-choices w-quick" role="group" aria-label="电器和开关">${Object.entries(quick).map(([id,label])=>action(id,label)).join('')}
${button('inspect','meter','看电表')}${button('inspect','socket','看插座')}${button('inspect','ground','看接地')}</div>
<div class="w-board" role="group" aria-label="强电箱分路开关">${Object.entries(breakers).map(([id,label])=>`<button type="button" data-action="${id}" aria-pressed="true"><span>${label}</span><small data-breaker-indicator="${id}">合闸</small></button>`).join('')}</div>`;
$('#scene-home').append(scenePanel);
const host = $('#wiring-stage');
host.append(poster);
root.removeAttribute('aria-busy');

let circuit = createCircuit();
let mode: Mode = 1;
let cameraView: CameraView = 'overview';
let wallReveal = 65;
let selectedPart: string | null = null;
let partOpener: HTMLElement | null = null;
let closeupTab: 'socket' | 'twoway' = 'socket';
let socketOpen = false, switchOpen = false, insertion = 0;
let experiment: 'overload' | 'leakage' = 'overload';
let labChallenge: LabId = 1;
let connection: 'closed' | 'open' | 'short' = 'open';
let switchLine: 'L' | 'N' | 'none' = 'none';
let topology: 'parallel' | 'series' | 'shared' = 'series';
let switchA = true, switchB = true;
const branches: Record<LabLoad,Placement> = {livingLight:'lighting',fan:'lighting',kettle:'lighting',oven:'lighting'};
let scene: ReturnType<typeof createHouseWiring3D> | undefined;
let disposed = false;

function svg(name: string, content: string): string {
  return `<svg viewBox="0 0 720 390" role="img" aria-label="${name}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="porcelain" x2="0" y2="1"><stop stop-color="#fffdf7"/><stop offset="1" stop-color="#ded2bf"/></linearGradient>
    <linearGradient id="pin" x2="0" y2="1"><stop stop-color="#f5cd83"/><stop offset=".55" stop-color="#bf7944"/><stop offset="1" stop-color="#925932"/></linearGradient>
    <pattern id="earth" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="14" height="14" fill="#D6AD34"/><path d="M3 0v14m8-14v14" stroke="#4F8A5B" stroke-width="5"/></pattern>
    <radialGradient id="lamp"><stop stop-color="#fff5b7"/><stop offset="1" stop-color="#e6aa4b"/></radialGradient>
  </defs>${content}</svg>`;
}
function text(selector: string, value: string) {
  const element = $(selector);
  if (element.textContent !== value) element.textContent = value;
}
function pressed(selector: string, test: (element: HTMLElement)=>boolean) {
  $$(selector).forEach(element => element.setAttribute('aria-pressed',String(test(element))));
}
function renderSocket() {
  const earth = insertion >= 45, power = insertion === 100;
  const x = 104 * insertion / 100;
  const contacts = socketOpen
    ? `<path d="M126 304V109h32m-32 143h26" fill="none" stroke="#4A7C9B" stroke-width="10"/><path d="M296 304V109h-28m28 143h-29" fill="none" stroke="#C85A53" stroke-width="10"/><path d="M213 305v-93" stroke="url(#earth)" stroke-width="12"/>
    <g fill="url(#pin)" stroke="#886045"><rect x="155" y="92" width="28" height="36" rx="6"/><rect x="247" y="92" width="28" height="36" rx="6"/><rect x="200" y="179" width="29" height="44" rx="5"/><rect x="144" y="231" width="26" height="37" rx="5" transform="rotate(27 156 251)"/><rect x="250" y="231" width="26" height="37" rx="5" transform="rotate(-27 262 251)"/></g>`
    : '<path d="M161 93h17v31h-17zM252 93h17v31h-17zM205 182h19v34h-19zM158 232l-16 29 16 8 16-29zM261 232l16 29-16 8-16-29z" fill="#494037"/>';
  $('#socket-diagram').innerHTML = svg('五孔插座正面和三脚插头侧面，地脚比另外两脚长', `
    <rect x="75" y="58" width="254" height="255" rx="23" fill="#cbbda7" opacity=".5" transform="translate(0 8)"/>
    <rect x="75" y="58" width="254" height="255" rx="23" fill="url(#porcelain)" stroke="#ad9c83" stroke-width="2"/>
    ${contacts}
    <path d="M214 176V52M146 273l-29 29M270 273l30 28" fill="none" stroke="#97826a" stroke-width="1.6"/>
    <text x="214" y="42" text-anchor="middle" fill="#426f50">上接地 PE</text><text x="84" y="342" fill="#426783">左零 N</text><text x="258" y="342" fill="#a24742">右火 L</text>
    <path d="M383 111v192" stroke="#dacdbb" stroke-dasharray="4 6"/>
    <text x="434" y="89" fill="#4a3b32">三脚插头 · 侧视</text>
    <g fill="#5b8c6a"><circle cx="425" cy="143" r="9" opacity="${earth?1:.24}"/><circle cx="425" cy="212" r="9" fill="#4A7C9B" opacity="${power?1:.24}"/><circle cx="425" cy="254" r="9" fill="#C85A53" opacity="${power?1:.24}"/></g>
    <g transform="translate(${-x} 0)">
      <path d="M560 130h64q31 0 34 25v102q-3 29-34 29h-64z" fill="url(#porcelain)" stroke="#ad9c83" stroke-width="2"/>
      <path d="M657 194h15q14 0 14 15v80" fill="none" stroke="#a49781" stroke-width="14" stroke-linecap="round"/>
      <path d="M561 143h-89m89 69h-32m32 42h-32" stroke="url(#pin)" stroke-width="10" fill="none" stroke-linecap="round"/>
    </g>
    <text x="433" y="338" fill="#426749">${power?'PE、L、N 已接通':earth?'地脚 PE 先接通':'插头尚未接触'}</text>`);
  $('#w-socket').dataset.peConnected = String(earth);
  $('#w-socket').dataset.powerConnected = String(power);
  text('#socket-cover',socketOpen?'盖上面板':'拆开面板');
  $('#socket-cover').setAttribute('aria-pressed',String(socketOpen));
  text('#socket-percent',`${insertion}%`);
  $<HTMLInputElement>('#socket-insertion').value = String(insertion);
  text('#socket-step',insertion<45?'插到接地位置':insertion<100?'完全插入':'拔出插头');
  text('#socket-feedback',power?'火线与零线已经接通，地脚早一步就接好了。':
    earth?'最长的地脚已接到 PE。左零、右火这时还未接通。':'慢慢移动滑杆，看哪一脚先亮。');
}
function renderSwitches() {
  const a = circuit.bedroomSwitchA, b = circuit.bedroomSwitchB;
  const lit = readCircuit(circuit).powered.bedroomLight;
  const y = (bit: number) => bit === 0 ? 123 : 249;
  const fixture = (left: number,pivot: number,tip: number,bit: number,label: string) => `
    <rect x="${left}" y="86" width="150" height="199" rx="18" fill="url(#porcelain)" fill-opacity="${switchOpen?.49:1}" stroke="#bca98d" stroke-width="2"/>
    ${switchOpen ? `<path d="M${pivot} 187L${tip} ${y(bit)}" stroke="${lit?'#c76643':'#aa7952'}" stroke-width="10" stroke-linecap="round"/>
      <g fill="#bb8554"><circle cx="${pivot}" cy="187" r="9"/><circle cx="${tip}" cy="123" r="9"/><circle cx="${tip}" cy="249" r="9"/></g>` :
      `<rect x="${left+43}" y="135" width="64" height="96" rx="8" fill="#efe6d8" stroke="#b8a388"/><path d="M${left+47} ${bit?188:170}h56" stroke="#a79379" stroke-width="2"/>`}
    <text x="${left+75}" y="69" text-anchor="middle" fill="#584a3e">${label}</text>`;
  $('#switch-diagram').innerHTML = svg('双控开关的公共端、两根跨接线及顶灯状态',`
    <path d="M178 123H398M178 249H398" fill="none" stroke="#c6a185" stroke-width="7" stroke-linecap="round"/>
    ${switchOpen&&lit?`<path d="M178 ${y(a)}H398" stroke="#c76643" stroke-width="10"/>`:''}
    <path d="M44 187H94M470 187H590" stroke="#C85A53" stroke-width="8" stroke-linecap="round"/>
    <path d="M628 225V308H45" stroke="#4A7C9B" stroke-width="8" stroke-linecap="round" fill="none"/>
    ${bulb(628,187,lit?1:0)}
    ${fixture(58,94,178,a,'门口开关')}${fixture(384,470,398,b,'床头开关')}
    <g fill="#77563d" text-anchor="middle"><text x="288" y="106">跨接线 L1</text><text x="288" y="278">跨接线 L2</text><text x="628" y="132">${lit?'灯亮':'灯灭'}</text></g>
    <text x="44" y="173" fill="#a24742">L</text><text x="45" y="338" fill="#426783">N 返回</text>`);
  text('#switch-cover',switchOpen?'盖上面板':'拆开面板');
  $('#switch-cover').setAttribute('aria-pressed',String(switchOpen));
  text('#switch-feedback',lit?`两个开关都接到 L${a+1}，回路闭合，灯亮了。`:
    a===b?'两个开关已接到同一条跨接线。照明分路目前断电。':'两个摆臂选了不同的跨接线，回路没闭合。扳动任意一边试试。');
}
function renderCloseup() {
  $('#w-socket').hidden = closeupTab !== 'socket';
  $('#w-twoway').hidden = closeupTab !== 'twoway';
  pressed('[data-closeup]',el=>el.dataset.closeup===closeupTab);
  if (closeupTab==='socket') renderSocket(); else renderSwitches();
}
function bulb(x: number,y: number,brightness: number) {
  return `<circle cx="${x}" cy="${y}" r="38" fill="${brightness?'url(#lamp)':'#e8e0d4'}" opacity="${brightness>0&&brightness<1?.62:1}" stroke="#9d7c52" stroke-width="2"/>
  <path d="M${x-18} ${y-18}l36 36m-36 0 36-36" stroke="#98764d" stroke-width="3" fill="none"/>`;
}
function renderLab() {
  $$('[data-lab-panel]').forEach(el=>el.hidden=Number(el.dataset.labPanel)!==labChallenge);
  pressed('[data-challenge]',el=>Number(el.dataset.challenge)===labChallenge);
  const values: Record<string,string> = {connection,switchLine,topology};
  pressed('[data-lab-choice]',el=>values[el.dataset.labChoice!]===el.dataset.value);
  pressed('[data-lab-toggle]',el=>el.dataset.labToggle==='a'?switchA:switchB);
  let status: { status: string; message: string };
  let graphic: string;
  if(labChallenge===1) {
    const result = evaluateLabChallenge(1,{connection,switchLine});
    status = result;
    text('#lab-title','安全点亮一盏灯');
    const short = connection==='short', open = connection==='open';
    graphic = svg('一盏灯的去路、回路与开关位置',`
      <path d="M109 100h450v54" fill="none" stroke="#C85A53" stroke-width="8" stroke-linecap="round"/>
      <path d="M109 303h${open?280:450}${open?'':'v-73'}" fill="none" stroke="#4A7C9B" stroke-width="8" stroke-linecap="round"/>
      ${short?'<path d="M251 101v202" stroke="#B66D4D" stroke-width="8"/><text x="269" y="207" fill="#a24742">短接</text>':''}
      ${switchLine!=='none'&&!short?`<path d="M285 ${switchLine==='L'?100:303}h43" stroke="#ad8058" stroke-width="13"/><text x="277" y="${switchLine==='L'?79:339}" fill="#59483a">开关</text>`:''}
      ${bulb(559,192,result.lampOn?1:0)}
      <text x="61" y="107" fill="#a24742">L</text><text x="61" y="310" fill="#426783">N</text>
      <text x="559" y="271" text-anchor="middle" fill="#59483a">${result.lampOn?'灯亮':'灯灭'}</text>`);
  } else if(labChallenge===2) {
    const result = evaluateLabChallenge(2,{topology,switchA,switchB});
    status = result;
    text('#lab-title','两盏灯怎样各自亮？');
    const blade = (x: number,y: number,on: boolean) => `<path d="M${x} ${y}l35 ${on?0:-20}" stroke="#a46e47" stroke-width="7" stroke-linecap="round"/>`;
    const series = topology==='series';
    const shared = topology==='shared';
    const path = series
      ? `<path d="M112 190h50m35 0h55m76 0h54m35 0h67m76 0h49" stroke="#a57556" stroke-width="7" fill="none"/>
        ${blade(162,190,switchA)}${blade(382,190,switchB)}${bulb(290,190,result.lampA)}${bulb(522,190,result.lampB)}`
      : `<path d="M112 80h${shared?62:448}${shared?'m35 0h351':''}" stroke="#C85A53" stroke-width="7" fill="none"/>
        <path d="M112 305h448" stroke="#4A7C9B" stroke-width="7"/>
        <path d="M320 80v55m0 30v8m0 76v56M560 80v55m0 30v8m0 76v56" stroke="#a57556" stroke-width="7" fill="none"/>
        ${shared ? `${blade(174,80,switchA)}<path d="M320 134v32m240-32v32" stroke="#a57556" stroke-width="7"/>`
          : `<path d="M320 135l${switchA?0:17} 30M560 135l${switchB?0:17} 30" stroke="#a46e47" stroke-width="7" stroke-linecap="round"/>`}
        ${bulb(320,211,result.lampA)}${bulb(560,211,result.lampB)}`;
    graphic = svg('两盏灯的连接与当前亮度',`${path}
      <g fill="#59483a"><text x="71" y="${series?197:86}">L</text><text x="${series?625:71}" y="${series?197:311}">N</text>
      <text x="${series?270:300}" y="${series?264:351}">灯 1</text><text x="${series?502:540}" y="${series?264:351}">灯 2</text></g>`);
  } else {
    const result = evaluateLabChallenge(3,{branches});
    status = result;
    text('#lab-title','合理分路，避免一起跳闸');
    const bars = [[110,'C10 照明',result.lightingWatts,2200],[255,'C20 大功率',result.kitchenWatts,4400]] as const;
    graphic = svg('两路电器功率与额定功率对照',bars.map(([y,label,watts,limit])=>`
      <g fill="#59483a"><text x="55" y="${y-25}">${label}</text><text x="665" y="${y-25}" text-anchor="end">${watts} / ${limit} W</text>
      <text x="55" y="${y+61}">${watts>limit?'超过额定功率 · 模拟跳闸':'在额定功率范围内'}</text></g>
      <rect x="55" y="${y}" width="610" height="29" rx="14" fill="#e7ddcd"/><rect x="55" y="${y}" width="${Math.min(610,watts/limit*610)}" height="29" rx="14" fill="${watts>limit?'#b36b51':'#69856b'}"/>`).join(''));
  }
  labKeys.forEach(group=>group.refresh());
  $('#lab-diagram').innerHTML = graphic;
  $('#lab-diagram').dataset.labStatus = status.status;
  text('#lab-feedback',status.message);
}

function isBreaker(id: string): id is keyof typeof breakers {
  return Object.hasOwn(breakers,id);
}
function physicalSwitch(id: string): boolean {
  if(isBreaker(id)) return circuit.breakerStates[id] === 'on';
  if(id==='bedroomA') return circuit.bedroomSwitchA===1;
  if(id==='bedroomB') return circuit.bedroomSwitchB===1;
  return Boolean(circuit[(id+'On') as keyof typeof circuit]);
}
function operate(id: string, opener: HTMLElement) {
  if(!Object.hasOwn(wiringParts,id)) return;
  selectedPart = id;
  partOpener = opener;
  if(actionIds.has(id)) circuit = toggleCircuit(circuit,id as CircuitControlId);
}
function renderExperiment(reading: ReturnType<typeof readCircuit>) {
  const overload = experiment==='overload';
  pressed('[data-experiment]',el=>el.dataset.experiment===experiment);
  $('#overload-experiment').hidden = !overload;
  $('#leakage-experiment').hidden = overload;
  text('#kitchen-amps',`${reading.kitchenAmps.toFixed(1)} A`);
  const meter = $('.w-current');
  meter.setAttribute('aria-valuenow',String(reading.kitchenAmps));
  meter.style.setProperty('--current',`${Math.min(100,reading.kitchenAmps/24*100)}%`);
  meter.dataset.high = String(reading.kitchenAmps>=17);
  const living = reading.powered.livingLight?'客厅顶灯还亮着。':'照明分路与厨房独立。';
  const fan = reading.powered.fan?'客厅风扇还在转。':'';
  const tripped = reading.tripReasons.kitchen==='overload';
  text('#overload-feedback',tripped
    ? (reading.kitchenAmps>20?`厨房已跳闸。${living}${fan}先关掉一台，再合上厨房分路。`:`厨房已减载。${living}可以合闸。`)
    : reading.powered.kitchen?'逐台打开厨房电器，观察电流条与 C20 分路。':'厨房分路当前断电。合闸后再试电器。');
  const leaked = reading.leakAmps>0;
  for(const [selector,amps] of [['#leak-line',reading.bathLineAmps],['#leak-neutral',reading.bathNeutralAmps],['#leak-earth',reading.leakAmps]] as const) {
    text(selector,`${Math.round(amps*1000)} mA`);
  }
  text('#leakage-label',leaked?'跳闸前瞬间的电流记录':'漏保比较火线与零线电流');
  text('#leakage-feedback',leaked?'有 50 mA 沿 PE 保护通路分流，超过 30 mA。漏保已切断洗衣机分路，现在没有漏电电流。':
    reading.powered.bath?'在模型里模拟绝缘破损，找找多出来的一条路。':'洗衣机分路当前断电。合闸后再试模拟漏电。');
  $<HTMLButtonElement>('#simulate-leak').disabled = circuit.washerLeakFault || !reading.powered.bath;
  $<HTMLButtonElement>('#repair-leak').disabled = !circuit.washerLeakFault;
}
function render() {
  const reading = readCircuit(circuit);
  const part = wiringParts[selectedPart ?? 'meter'];
  root.dataset.mode = String(mode);
  text('#wall-percent',`${wallReveal}%`);
  $<HTMLInputElement>('#wall-reveal').value = String(wallReveal);
  text('#wall-snap',wallReveal===100?'恢复白墙':'全透看线');
  pressed('[data-camera-view]',el=>el.dataset.cameraView===cameraView);
  pressed('[data-action]',el=>physicalSwitch(el.dataset.action!));
  pressed('[data-inspect]',el=>el.dataset.inspect===selectedPart);
  $$('[data-breaker-indicator]').forEach(el=>{
    const id = el.dataset.breakerIndicator!;
    if(!isBreaker(id)) return;
    const status = reading.breakerStates[id];
    el.dataset.breakerState=status;
    el.textContent=breakerText[status];
  });
  text('#meter-watts',`${reading.watts} W`);
  text('#w-part-title',part.name);
  text('#w-part-detail',part.detail);
  text('#w-part-question',part.question);
  const id = selectedPart ?? 'meter';
  const powered = id==='meter'?reading.powered.main:reading.powered[id as keyof typeof reading.powered];
  text('#w-part-state',isBreaker(id)?breakerText[reading.breakerStates[id]]:
    typeof powered==='boolean'?(powered?'正在供电':'当前无负载电流'):'结构观察');
  $<HTMLAnchorElement>('#w-material').href=`../?play=structure-explorer&material=${encodeURIComponent(part.material)}`;
  scene?.update({
    cameraView, wallReveal, selectedPart, powered:reading.powered, breakerStates:reading.breakerStates,
    watts:reading.watts, kitchenAmps:reading.kitchenAmps, leakShown:reading.leakAmps>0, bedroomTraveler:circuit.bedroomSwitchA,
  });
  if(mode===2) renderCloseup();
  if(mode===3) renderExperiment(reading);
  if(mode===4) renderLab();
}

function experimentView() {
  cameraView = experiment==='overload'?'breakers':'overview';
  if(experiment==='leakage') wallReveal = 100;
}
function changeMode(next: Mode) {
  mode = next;
  scene?.cancel();
  if(next===1) { $('#scene-home').append(scenePanel); cameraView='overview'; }
  if(next===3) { $('#experiment-scene').append(scenePanel); experimentView(); }
  modes.forEach((_,i)=>{
    $(`#w-panel-${i+1}`).hidden=mode!==i+1;
    $(`#w-mode-${i+1}`).setAttribute('aria-selected',String(mode===i+1));
  });
  scene?.setActive(next===1||next===3);
  render();
}

root.addEventListener('click',event=>{
  if(!(event.target instanceof Element)) return;
  const target = event.target.closest<HTMLButtonElement>('button');
  if(!target) return;
  const data = target.dataset;
  if(data.wMode) { changeMode(Number(data.wMode) as Mode); return; }
  if(data.action || data.inspect) operate((data.action??data.inspect)!,target);
  else if(data.cameraView) cameraView=data.cameraView as CameraView;
  else if(data.closeup) closeupTab=data.closeup as typeof closeupTab;
  else if(data.experiment) { experiment=data.experiment as typeof experiment; experimentView(); }
  else if(data.challenge) labChallenge=Number(data.challenge) as LabId;
  else if(data.labChoice==='connection') connection=data.value as typeof connection;
  else if(data.labChoice==='switchLine') switchLine=data.value as typeof switchLine;
  else if(data.labChoice==='topology') topology=data.value as typeof topology;
  else if(data.labToggle==='a') switchA=!switchA;
  else if(data.labToggle==='b') switchB=!switchB;
  else if(target.id==='wall-snap') wallReveal=wallReveal===100?0:100;
  else if(target.id==='socket-cover') socketOpen=!socketOpen;
  else if(target.id==='switch-cover') switchOpen=!switchOpen;
  else if(target.id==='socket-step') insertion=insertion<45?45:insertion<100?100:0;
  else if(target.id==='simulate-leak') {
    circuit=leakWasher(circuit);
    selectedPart='ground';
    partOpener=target;
  } else if(target.id==='repair-leak') {
    circuit=repairWasher(circuit);
    selectedPart='washer';
    partOpener=target;
  } else return;
  render();
  if(target.id==='simulate-leak') $('#repair-leak').focus({preventScroll:true});
  if(target.id==='repair-leak') $('#simulate-leak').focus({preventScroll:true});
});
root.addEventListener('input',event=>{
  const target=event.target;
  if(target instanceof HTMLInputElement && target.id==='wall-reveal') wallReveal=target.valueAsNumber;
  else if(target instanceof HTMLInputElement && target.id==='socket-insertion') insertion=target.valueAsNumber;
  else if(target instanceof HTMLSelectElement && target.dataset.labPlace) branches[target.dataset.labPlace as LabLoad]=target.value as Placement;
  else return;
  render();
});
root.addEventListener('keydown',event=>{
  if(ignoreGameKey(event,root,true)) return;
  if(event.key==='Escape' && selectedPart) {
    selectedPart=null;
    partOpener?.focus({preventScroll:true});
    partOpener=null;
  } else if(event.target===host && ['ArrowLeft','ArrowRight','Home'].includes(event.key)) {
    const ids=Object.keys(cameras) as CameraView[];
    cameraView=event.key==='Home'?'overview':ids[(ids.indexOf(cameraView)+(event.key==='ArrowRight'?1:3))%ids.length];
  } else return;
  event.preventDefault();
  render();
});
const modeKeys=rovingGroup($('.w-mode-tabs'),{items:'[data-w-mode]',columns:()=>innerWidth<=470?2:4});
const labKeys=['[data-lab-choice="connection"]','[data-lab-choice="switchLine"]','[data-lab-choice="topology"]','[data-challenge]']
  .map(items=>rovingGroup($(items).parentElement!,{items}));
const cleanupInputs=bindInputLifecycle(root,()=>scene?.cancel());
function cancelFromParent(event: MessageEvent) {
  if(event.origin===location.origin && event.source===window.parent && event.data?.type==='exhibit-cancel-input') scene?.cancel();
}
window.addEventListener('message',cancelFromParent);
const resize=new ResizeObserver(()=>{
  if(window.parent!==window) window.parent.postMessage({type:'exhibit-height',height:Math.ceil(root.getBoundingClientRect().height)},location.origin);
});
resize.observe(root);
window.addEventListener('pagehide',event=>{
  if(event.persisted) { scene?.cancel(); return; }
  disposed=true;
  cleanupInputs();
  modeKeys.destroy();
  labKeys.forEach(group=>group.destroy());
  resize.disconnect();
  window.removeEventListener('message',cancelFromParent);
  scene?.dispose();
});
window.addEventListener('pageshow',event=>{if(event.persisted) {scene?.setActive(mode===1||mode===3); render();}});

Object.defineProperty(window,'houseWiringDemo',{value:Object.freeze({state:()=>({
  mode, wallReveal, cameraView, circuit:structuredClone(readCircuit(circuit)), selectedPart,
  closeupTab, labChallenge, ready:host.dataset.threeReady==='true',
  insertion, peConnected:insertion>=45, socketPowered:insertion===100,
})})});
changeMode(1);
void import('./house-wiring-3d').then(({createHouseWiring3D})=>{
  if(disposed) return;
  scene=createHouseWiring3D(host,id=>{operate(id,host); render();});
  scene.setActive(mode===1||mode===3);
  render();
}).catch(()=>{
  if(!disposed) $('#w-webgl-note').hidden=false;
});
