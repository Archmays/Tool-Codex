import { benchElements, setupBench, revealLabel } from './bench';
import { rovingGroup } from '../../packages/ui/input';
import { cameraMaterialLabels, cameraParts } from './data/camera-optics-parts';
import {
  applyCameraAction, CAMERA_QUIZ_QUESTIONS, checkCameraQuizAnswer, createCameraState, deriveCameraSnapshot,
  type CameraAction, type CameraAperture, type CameraExposureStatus, type CameraShutter, type CameraSnapshot,
} from './camera-optics-model';
import type { mountCamera3d, CameraPartId, CameraView } from './camera-optics-3d';

type Mode = 1 | 2 | 3 | 4;
type Question = typeof CAMERA_QUIZ_QUESTIONS[number]['id'];
type Fault = Extract<CameraAction, {type:'fault'}>['fault'];
type Diagram = 'lens' | 'bayer';
type PhotoReadings = Pick<CameraSnapshot,'defocusBlurPx'|'motionBlurPx'|'sensorLightPct'> & {exposureStatus:string};

const modes = ['试试对焦','拍张照片','成像原理','故障实验'];
const views: Record<CameraView, string> = {
  overview:'全景', 'sensor-closeup':'感光芯片近景', 'back-screen':'机背屏幕', 'lens-cutaway':'镜头侧剖',
};
const faults: Record<Exclude<Fault,'shutter-stuck'>, {label:string;view:CameraView}> = {
  'lens-cap': {label:'忘摘镜头盖',view:'overview'},
  defocus: {label:'近处景物没对焦',view:'lens-cutaway'},
  'motion-blur': {label:'慢快门拍转动风车',view:'back-screen'},
  underexposed: {label:'小光圈配快快门',view:'sensor-closeup'},
};
const exposures: Record<CameraExposureStatus, string> = {
  'cap-dark':'镜头盖挡光', 'shutter-stuck':'快门卡住', underexposed:'太暗', balanced:'明暗合适', overexposed:'过亮',
};
const safety = '绝不能透过相机镜头或放大镜看太阳，也别把镜头对准强激光。聚起的强光会伤眼，也会烧坏感光芯片。收好相机时盖上镜头盖，别用手摸镜片。';

const root = document.querySelector<HTMLElement>('.cam-page')!;
const poster = root.querySelector<HTMLElement>('.stage-poster')!;
const { $, $$, setText, pressed } = benchElements(root);
const choice = (key:string,value:string|number,name:string) =>
  `<button type="button" data-${key}="${value}" aria-pressed="false">${name}</button>`;
const command = (action:string,name:string) => `<button type="button" data-action="${action}">${name}</button>`;
const panel = (id:Mode,className:string) =>
  `<section id="cam-panel-${id}" class="${className}" role="tabpanel" aria-labelledby="cam-tab-${id}"${id===1?'':' hidden'}>`;
const range = (name:string,label:string,min:number,max:number,step:number) =>
  `<label class="cam-range"><span>${label}</span><output data-reading="${name}" for="cam-${name}"></output>
    <input type="range" id="cam-${name}" data-range="${name}" aria-label="${label}" min="${min}" max="${max}" step="${step}">
  </label>`;
const readings = () => `<dl class="cam-readings" aria-label="照片实时读数">
  <div><dt>对焦</dt><dd data-reading="sharpness"></dd></div>
  <div><dt>进光量</dt><dd data-reading="light"></dd></div>
  <div><dt>运动拖影</dt><dd data-reading="motion"></dd></div>
</dl>`;
const photos = () => `<div class="cam-photos">
  <figure><canvas width="320" height="200" role="img" data-photo="sensor" aria-label="芯片上的上下左右倒像"></canvas><figcaption>CMOS 上还是倒的</figcaption></figure>
  <figure><canvas width="320" height="200" role="img" data-photo="screen" aria-label="机背屏幕上的正像"></canvas><figcaption>机背屏幕翻正成片</figcaption></figure>
</div>`;

root.innerHTML = `
<header><h1>镜片动一动，照片会怎样？</h1></header>
<div class="cam-tabs" role="tablist" aria-label="选择观察方式">${modes.map((name,index)=>
  `<button type="button" id="cam-tab-${index+1}" role="tab" aria-controls="cam-panel-${index+1}" data-mode="${index+1}">${name}</button>`).join('')}</div>
${panel(1,'cam-layout first-look')}
  <section class="cam-card first-action" aria-label="对焦实验">
    <h2>拖动滑块，看风车</h2>
    <canvas class="focus-photo" width="320" height="200" data-photo="screen" role="img" aria-label="风车照片预览"></canvas>
    <svg class="focus-path" role="img" aria-label="来自同一点的光经过镜片后，在芯片附近会合。位置变化已放大。" viewBox="0 0 320 86">
      <path d="M252 20V78" stroke="#77def1" stroke-width="6"/>
      <text x="252" y="14">芯片</text>
      <g id="focus-lens"><path d="M0 19 Q17 47 0 78 Q-17 47 0 19" fill="#64cbe9" stroke="#b2ecff"/>
        <text y="14">镜片</text></g>
      <g id="focus-light" stroke="#ffc463" stroke-width="2" fill="none">
        <path id="focus-beam"/><path id="focus-extension" stroke-dasharray="3 4"/>
        <circle id="focus-dot" cy="48" r="4" fill="#fff3bf"/>
      </g>
    </svg>
    <input type="range" id="first-focus" aria-label="移动镜片对焦" data-range="position" min="0" max="18" step="0.1">
    <div class="first-buttons">
      ${command('defocus','试试失焦')}${command('focus','自动对焦')}
    </div>
    <p id="focus-result" class="first-result" role="status"></p>
    <button type="button" id="focus-reset" data-action="restore" hidden>恢复正常拍照</button>
  </section>
  <div id="overview-slot" class="first-scene"></div>
  <aside class="cam-card cam-aside"><h2 id="part-title"></h2><p id="part-explanation"></p>
    <div id="part-materials" class="cam-materials"></div>${readings()}
    <div class="cam-options">${choice('toggle','lensCapOn','盖上镜头盖')}</div>
    <p class="cam-safety">${safety}</p>
  </aside>
</section>
${panel(2,'cam-layout')}
  <div id="experiment-slot"></div>
  <aside class="cam-card cam-aside"><h2>试拍一张照片</h2>${photos()}${readings()}
    <div class="cam-settings">
      ${range('distance','景物远近',35,200,1)}${range('focus','镜组前移',0,18,0.01)}
      <div><div class="cam-setting-label">光圈 · 每秒进多少光</div>
        <div class="cam-options cam-numeric" role="group" aria-label="调光圈">${[2,4,8].map(n=>choice('aperture',n,`f/${n}`)).join('')}</div>
      </div>
      <div><div class="cam-setting-label">快门 · 让光进来多久</div>
        <div class="cam-options cam-numeric" role="group" aria-label="调快门速度">${[15,125,1000].map(n=>choice('shutter',n,`1/${n} s`)).join('')}</div>
      </div>
      <div class="cam-options cam-settings-actions">
        ${command('focus','自动对焦 AF')}${choice('toggle','subjectMoving','让风车转起来')}${command('capture','拍下这张')}
      </div>
    </div>
    <p class="cam-note cam-photo-status" id="photo-status" role="status"></p>
  </aside>
</section>
${panel(3,'')}
  <div class="cam-options" id="diagram-choices" role="group" aria-label="选择原理图">
    ${choice('diagram','lens','凸透镜倒立成像')}${choice('diagram','bayer','拜耳滤色与感光')}
  </div>
  <div id="lens-panel" class="cam-layout">
    <article class="cam-card"><h2>光线在哪里交叉？</h2><div class="cam-diagram" id="svg-lens-inversion"></div></article>
    <aside class="cam-card cam-aside"><h2>先倒着成像，再把照片翻正</h2>
      <p>树顶的光经过凸透镜折向下方，树根的光折向上方。穿过镜片中心的光线，在这个模型里近似直行。</p>
      <p class="cam-note">光在芯片上聚成倒立、缩小的实像，上下左右都会倒过来。处理芯片把照片转正，再交给屏幕。</p>
    </aside>
  </div>
  <div id="bayer-panel" class="cam-layout" hidden>
    <article class="cam-card"><h2>感光格怎样记录颜色？</h2><div class="cam-diagram" id="svg-bayer-cmos"></div></article>
    <aside class="cam-card cam-aside"><h2>每个小格先记下一种颜色</h2>
      <p>拜耳滤色片用一红、两绿、一蓝的四格重复排列。每格只让自己那一色的光通过。</p>
      <p class="cam-note">硅片把收到的光变成电信号。处理芯片参照旁边的小格，推算每处的红、绿、蓝，拼成彩色照片。</p>
    </aside>
  </div>
</section>
${panel(4,'cam-layout cam-fault')}
  <div class="cam-scene-slot" id="fault-slot"></div>
  <aside class="cam-card cam-aside cam-fault-controls">
    <h2>选一种拍照故障</h2>
    <div class="cam-options cam-fault-switches" role="group" aria-label="模拟故障">${Object.entries(faults).map(([key,fault])=>choice('fault',key,fault.label)).join('')}</div>
    <div class="cam-correction" role="group" aria-label="修复或检查故障">
      ${command('restore','恢复正常拍照')}${choice('toggle','shutterStuck','让快门帘卡住')}${command('freeze','改用 1/1000 s')}
    </div>
    <p class="cam-note cam-callout" id="fault-status" role="status"></p>
  </aside>
  <aside class="cam-card cam-aside cam-compare"><h2>两处画面有何变化？</h2>${photos()}${readings()}</aside>
  <article class="cam-card cam-quiz"><h2>判断一下</h2>
    <div class="cam-options" id="question-choices" role="group" aria-label="选择判断题">${CAMERA_QUIZ_QUESTIONS.map(({id})=>choice('question',id,`第 ${id} 题`)).join('')}</div>
    ${CAMERA_QUIZ_QUESTIONS.map(({id,prompt,choices})=>`<div data-quiz-panel="${id}"${id===1?'':' hidden'}><h3>${prompt}</h3><div class="cam-options" role="group" aria-label="选择答案">${choices.map(answer=>choice('answer',answer.id,answer.label)).join('')}</div></div>`).join('')}
    <p class="cam-note" id="quiz-feedback" role="status">选一个答案看看。</p>
  </article>
</section>
<footer class="cam-card cam-rules"><details><summary>科学来源与模型说明</summary>
  <p>展品用一片等效凸透镜表示真实镜组。对焦小图放大了镜片的移动，虚线表示假如没有芯片，光会怎样继续走。光路、景深和模糊量是教学示意，实际照片还受镜头设计、感光度与环境亮度影响。</p>
  <a href="./camera-optics-sources.md" tabindex="0" target="_blank" rel="noopener">看科学来源 →</a></details></footer>`;

const scenePanel = document.createElement('article');
scenePanel.className = 'cam-card';
scenePanel.innerHTML = `
<div class="cam-options cam-views" role="group" aria-label="切换视角">${Object.entries(views).map(([id,label])=>choice('view',id,label)).join('')}</div>
<div class="cam-stage" id="camera-stage" tabindex="0" role="group" aria-label="微单相机三维剖面。点部件或用下方按钮查看。方向键切换视角。"></div>
<p class="cam-note" id="no-webgl" role="status" hidden>三维暂时打不开，还能用按钮、照片和原理图做实验。</p>
<div class="cam-options cam-shell" role="group" aria-label="外壳透视">${[0,30,65,100].map(value=>choice('reveal',value,revealLabel(value))).join('')}</div>
<div class="cam-options cam-parts" role="group" aria-label="查看相机部件">${Object.entries(cameraParts).map(([id,part])=>choice('part',id,part.label)).join('')}</div>`;

$('#overview-slot').append(scenePanel);
const host = $('#camera-stage');
const bench = setupBench(host, poster, cameraParts, views, [
  ['convex-lens-group', '凸透镜', 348, 193, 'lens-cutaway'],
  ['shutter-and-cmos', '感光芯片', 659, 193, 'sensor-closeup'],
  ['aperture-iris', '光圈', 563, 205, 'lens-cutaway'],
  ['screen-and-processor', '机背屏幕', 692, 290, 'back-screen'],
], (id, level, view) => {
  selectedPart = id;
  shellReveal = level;
  if (view) cameraView = view;
}, render);
root.removeAttribute('aria-busy');

let camera = createCameraState();
let mode: Mode = 1;
let cameraView: CameraView = 'overview';
let shellReveal = 65;
let selectedPart: CameraPartId | null = null;
let diagram: Diagram = 'lens';
let question: Question = 1;
let currentFault: keyof typeof faults | null = null;
let displayedPart: CameraPartId | undefined;
let scene: ReturnType<typeof mountCamera3d> | undefined;
let disposed = false;
const answers: Partial<Record<Question,string>> = {};
const slots = {1:'#overview-slot',2:'#experiment-slot',4:'#fault-slot'} as const;
const photoOriginal = document.createElement('canvas');
photoOriginal.width = 320;
photoOriginal.height = 200;
const landscape = photoOriginal.getContext('2d')!;

function path(ctx:CanvasRenderingContext2D, fill:string, points:readonly (readonly [number,number])[]) {
  ctx.beginPath();
  for (const [i,[x,y]] of points.entries()) {
    if (i===0) ctx.moveTo(x,y);
    else ctx.lineTo(x,y);
  }
  ctx.closePath();
  ctx.fillStyle=fill;
  ctx.fill();
}

function drawLandscape(motionBlurPx:number, rotorAngle:number) {
  const c=landscape;
  const sky=c.createLinearGradient(0,0,0,140);
  sky.addColorStop(0,'#adccd1');
  sky.addColorStop(1,'#e7e5cc');
  c.fillStyle=sky;
  c.fillRect(0,0,320,200);
  c.fillStyle='#f7edd2';
  c.beginPath();c.arc(255,38,15,0,Math.PI*2);c.fill();
  c.fillStyle='#eceddf';
  for (const [x,y,r] of [[54,40,17],[70,39,10],[112,54,19],[129,52,13]]) {
    c.beginPath();c.ellipse(x,y,r,5,0,0,Math.PI*2);c.fill();
  }
  c.beginPath();c.moveTo(0,104);c.bezierCurveTo(46,73,81,79,109,102);c.bezierCurveTo(158,67,220,75,275,104);c.lineTo(320,90);c.lineTo(320,200);c.lineTo(0,200);c.closePath();
  c.fillStyle='#8ea09b';c.fill();
  c.beginPath();c.moveTo(0,126);c.bezierCurveTo(105,99,146,134,204,119);c.bezierCurveTo(257,106,278,119,320,110);c.lineTo(320,200);c.lineTo(0,200);
  c.fillStyle='#91a382';c.fill();
  c.beginPath();c.moveTo(0,170);c.bezierCurveTo(92,154,153,166,320,142);c.lineTo(320,200);c.lineTo(0,200);
  c.fillStyle='#b7ad86';c.fill();
  path(c,'#c9bc96',[[69,200],[144,161],[184,141],[197,146],[168,168],[133,200]]);
  c.fillStyle='#715744';c.fillRect(75,101,10,48);
  for (const [x,y,w,h,fill] of [
    [77,105,36,25,'#446d57'],[57,111,20,15,'#537c60'],[91,99,23,22,'#5c8062'],
    [75,83,23,18,'#527b5e'],[67,88,15,11,'#65896a'],[89,87,12,12,'#64866a'],
  ] as const) {
    c.fillStyle=fill;c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fill();
  }
  c.fillStyle='#e9d7b5';c.fillRect(161,108,63,47);
  path(c,'#c8ad87',[[224,108],[243,117],[243,149],[224,155]]);
  path(c,'#a86250',[[150,109],[181,81],[216,84],[235,111]]);
  path(c,'#824d45',[[216,84],[247,111],[235,111],[222,99]]);
  c.fillStyle='#627f82';c.fillRect(170,118,14,14);c.fillRect(207,118,9,12);
  c.fillStyle='#a28265';c.fillRect(190,129,12,26);
  c.fillStyle='#ebdfc5';c.fillRect(176,118,2,14);c.fillRect(170,124,14,2);
  path(c,'#d8d5c3',[[249,160],[255,118],[266,118],[273,160]]);
  path(c,'#766f61',[[250,121],[260,107],[271,121]]);
  const rotor=(angle:number,alpha:number)=>{
    c.save();c.translate(260,118);c.rotate(angle);c.globalAlpha=alpha;
    for(let i=0;i<4;i++){
      path(c,'#506b69',[[0,-2],[6,-28],[15,-26],[12,-16],[3,2]]);
      path(c,'#e5d7b6',[[6,-25],[12,-23],[9,-18],[4,-13]]);
      c.rotate(Math.PI/2);
    }
    c.fillStyle='#627572';c.beginPath();c.arc(0,0,4,0,Math.PI*2);c.fill();
    c.restore();
  };
  if(motionBlurPx>0){
    for(let n=5;n>0;n--) rotor(rotorAngle-n*motionBlurPx*.019,.12+n*.017);
  }
  rotor(rotorAngle,1);
  c.strokeStyle='#827f68';c.lineWidth=1.4;c.beginPath();
  for(const [x,y] of [[24,168],[38,183],[65,171],[221,178],[232,187],[288,178],[307,165]]){
    c.moveTo(x,y);c.lineTo(x-4,y-7);c.moveTo(x,y);c.lineTo(x+3,y-5);
  }
  c.stroke();
}

function paintPhoto(ctx:CanvasRenderingContext2D,width:number,height:number,s:PhotoReadings,inverted:boolean,rotorAngle=.41) {
  const blocked = s.sensorLightPct===0;
  ctx.save();
  ctx.clearRect(0,0,width,height);
  ctx.fillStyle=blocked ? '#1a2424' : '#838973';
  ctx.fillRect(0,0,width,height);
  if(!blocked){
    drawLandscape(s.motionBlurPx,rotorAngle);
    if(inverted){ctx.translate(width,height);ctx.rotate(Math.PI);}
    const blur=Math.min(12,s.defocusBlurPx*.56)*width/320;
    const margin=Math.ceil(blur*2);
    const brightness = Math.min(1.5,Math.sqrt(s.sensorLightPct/50));
    ctx.filter=`blur(${blur}px) brightness(${brightness})`;
    ctx.drawImage(photoOriginal,-margin,-margin,width+2*margin,height+2*margin);
    ctx.filter='none';
    if(s.exposureStatus==='overexposed'){
      ctx.fillStyle=`rgba(255,249,227,${Math.min(.74,(s.sensorLightPct-65)/48)})`;
      ctx.fillRect(0,0,width,height);
    }
  }
  ctx.restore();
}

function svg(label:string,height:number,content:string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ${height}" role="img" aria-label="${label}">${content}</svg>`;
}
function caption(x:number,y:number,label:string,color='#564b42') {
  return `<text data-svg-caption x="${x}" y="${y}" text-anchor="middle" fill="${color}">${label}</text>`;
}
function stroke(d:string,color:string,width=4,dash='') {
  return `<path data-svg-obstacle d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
}
function shape(d:string,fill:string) {
  return `<path data-svg-obstacle d="${d}" fill="${fill}"/>`;
}
function rect(x:number,y:number,w:number,h:number,fill:string,border='none',radius=0) {
  return `<rect data-svg-obstacle x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${border}" stroke-width="2"/>`;
}
function dot(x:number,y:number,r:number,fill:string) {
  return `<circle data-svg-obstacle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
}

function lensDiagram() {
  const top='#b36e3f', bottom='#658695', tree='#527763', dark='#5a757b';
  const treeSilhouette='M0 -37l-16 27h7l-16 20h50L9 -10h7z';
  const treeAt=(x:number,y:number,scale:number)=>`<g transform="translate(${x},${y}) scale(${scale})">
    ${rect(-4,4,8,19,'#92705d')}${shape(treeSilhouette,tree)}</g>`;
  $('#svg-lens-inversion').innerHTML=svg('树顶和树根的光交叉，在凸透镜右方的芯片上形成倒立缩小的树。镜片中心的光近似直行，处理器把照片转正。',624,`
    ${caption(111,53,'景物 · 树是正的')}${caption(351,53,'凸透镜中心')}${caption(596,53,'芯片上的倒像')}
    ${stroke('M46 233H674','#bab3a4',2,'7 8')}
    ${rect(550,136,96,191,'#dbddd4',dark,5)}
    ${shape('M351 118c-38 56-38 174 0 228c38-54 38-172 0-228z','#b6d2d7')}
    ${stroke('M351 118c-38 56-38 174 0 228c38-54 38-172 0-228z',dark,2)}
    ${treeAt(106,245,2.27)}${treeAt(603,224,-1.81)}
    ${stroke('M106 161L591 303',top,3)}${stroke('M106 161H346L591 303',top,3)}
    ${stroke('M106 297L591 170',bottom,3)}${stroke('M106 297H346L591 170',bottom,3)}
    ${dot(351,233,5,'#fcf8eb')}${dot(591,303,5,top)}${dot(591,170,5,bottom)}
    ${caption(351,412,'过中心的光线近似直行',dark)}
    ${rect(165,465,94,64,'#e6e8df',dark,8)}${treeAt(212,499,-.82)}
    ${stroke('M282 497h155',dark,4)}${shape('M433 487l17 10-17 10z',dark)}
    ${rect(461,465,94,64,'#e6e8df',dark,8)}${treeAt(508,499,.82)}
    ${caption(360,594,'处理芯片把照片转正',dark)}`);
}

function bayerDiagram() {
  const red='#c38374', green='#77a28b', blue='#7b9db4', ink='#597777';
  const cells=[[red,green],[green,blue]] as const;
  const mosaic=cells.map((row,y)=>row.map((color,x)=>rect(59+x*57,170+y*57,49,49,color,'#fff9ef',4)).join('')).join('');
  const pixel=['#c9ad88','#d4c5a3','#94aca2','#748c94','#e0caa6','#b1b184','#a69a6f','#c37861','#778c61','#c1a97a','#817852','#57765e'];
  $('#svg-bayer-cmos').innerHTML=svg('拜耳滤镜由一红、两绿、一蓝四格组成。透过滤色片的光到达感光硅井，变成电信号。处理芯片从周围格点推算颜色。',463,`
    ${caption(111,51,'拜耳滤色片')}${caption(359,51,'硅感光格')}${caption(600,51,'彩色照片')}
    ${rect(47,151,128,129,'#f6eee1','#b5a391',9)}${mosaic}
    ${stroke('M200 215h49',ink,4)}${shape('M245 205l16 10-16 10z',ink)}
    ${rect(298,199,124,82,'#8aa2a5','#587479',9)}
    ${shape('M308 208h21v29h-21zm28 0h21v43h-21zm28 0h21v31h-21zm28 0h21v24h-21z','#dbe0d2')}
    ${[red,green,green,blue].map((color,i)=>{
      const x=319+i*28;
      return `${dot(x,158,5,color)}${dot(x,179,5,color)}${stroke(`M${x} 193v30`,color,4)}`;
    }).join('')}
    ${stroke('M313 300h19l12-11 14 16 14-8 14 1h22',ink,4)}
    ${stroke('M445 215h52',ink,4)}${shape('M493 205l16 10-16 10z',ink)}
    ${rect(536,152,132,125,'#ebe1cd','#a79b89',9)}
    ${pixel.map((fill,i)=>rect(547+(i%4)*28,170+Math.floor(i/4)*29,26,27,fill,'none',2)).join('')}
    ${caption(111,371,'一红、两绿、一蓝',ink)}${caption(359,371,'把光变成电信号',ink)}${caption(600,371,'合成彩色像素',ink)}`);
}

function describe(s:CameraSnapshot) {
  if(s.exposureStatus==='cap-dark') return '镜头盖挡住了光。摘下盖子，芯片才会收到画面。';
  if(s.exposureStatus==='shutter-stuck') return '快门帘没有打开，光照不到芯片。让快门恢复，再试拍一次。';
  if(s.motionBlurPx>=10) return '快门开得久，风车转过了一段距离，叶片在照片里拖成弧。试试快快门。';
  if(!s.isInFocus) return '光线在别处聚拢，芯片上只留下发虚的边缘。把镜组挪到合焦位置。';
  if(s.exposureStatus==='underexposed') return '进来的光太少，暗处看不清。开大光圈，或让快门开久一点。';
  if(s.exposureStatus==='overexposed') return '进来的光太多，亮处失去细节。缩小光圈，或让快门早点关上。';
  return '光线在芯片上聚成倒像。背屏把同一幅画面转正，可以拍下这张。';
}
function showFocus(s: CameraSnapshot) {
  // Enlarge the gap to the sensor. Dashes extrapolate the interrupted rays.
  const lens = 134 - 5*s.lensOffsetMm;
  const meet = 252 + 5*(s.imageDistanceMm-s.lensToSensorMm);
  const spread = 24*Math.sqrt(s.apertureFraction);
  const edge = spread*(252-meet)/(meet-lens);
  $('#focus-lens').setAttribute('transform',`translate(${lens} 0)`);
  $('#focus-beam').setAttribute('d',
    `M252 ${48+edge} L${lens} ${48-spread} 6 48 ${lens} ${48+spread} 252 ${48-edge}`);
  $('#focus-extension').setAttribute('d',meet>252?`M252 ${48+edge}L${meet} 48 252 ${48-edge}`:'');
  $('#focus-dot').setAttribute('cx',String(meet));
  $('#focus-light').style.display=s.lightPathActive?'':'none';
  // In this side view, moving left increases the lens-to-sensor distance.
  const position=$<HTMLInputElement>('#first-focus');
  position.value=String(Number(position.max)-s.lensOffsetMm);
  $('#focus-reset').hidden = s.lightPathActive && !s.motionBlurPx && s.exposureStatus==='balanced';
  setText($('#focus-result'),!s.lightPathActive || s.motionBlurPx>=10 ? describe(s)
    : s.isInFocus ? '光聚在芯片上，合焦了。'
    : meet>252 ? '光还没聚拢，镜片往左移 ←'
    : '光聚在芯片前，镜片往右移 →');
}
function renderQuiz() {
  pressed('[data-question]',node=>Number(node.dataset.question)===question);
  for(const node of $$('[data-quiz-panel]')) node.hidden=Number(node.dataset.quizPanel)!==question;
  for(const node of $$('[data-answer]')){
    const id=Number(node.closest<HTMLElement>('[data-quiz-panel]')!.dataset.quizPanel) as Question;
    node.setAttribute('aria-pressed',String(node.dataset.answer===answers[id]));
  }
  const answer=answers[question];
  const feedback=$('#quiz-feedback');
  if(!answer){delete feedback.dataset.correct;setText(feedback,'选一个答案看看。');return;}
  const result=checkCameraQuizAnswer(question,answer);
  feedback.dataset.correct=String(result.correct);
  setText(feedback,`${result.correct?'答对了。':'再想一想。'}${result.message}`);
}
function render() {
  bench.sync(selectedPart, shellReveal, mode);
  const s=deriveCameraSnapshot(camera);
  if(mode===1) showFocus(s);
  const destination=mode===3?'':`#cam-panel-${mode}`;
  if(destination){
    for(const card of root.querySelectorAll<HTMLCanvasElement>(`${destination} [data-photo]`)){
      const ctx=card.getContext('2d');
      if(ctx) paintPhoto(ctx,card.width,card.height,s,card.dataset.photo==='sensor');
      card.dataset.exposure=s.exposureStatus;
      card.dataset.blur=String(Math.round(s.defocusBlurPx));
      card.dataset.motion=String(s.motionBlurPx);
    }
  }
  const report={
    sharpness:!s.lightPathActive?'无画面':s.isInFocus?'已合焦':'发虚',
    light:`${Math.round(s.sensorLightPct)}%`,
    motion:!s.lightPathActive?'无画面':s.motionBlurPx ? `${s.motionBlurPx} px` : '无拖影',
    distance:`${s.subjectDistanceCm} cm`,focus:`${s.lensOffsetMm.toFixed(2)} mm`,
  };
  for(const node of $$('[data-reading]')) setText(node,report[node.dataset.reading as keyof typeof report]);
  $<HTMLInputElement>('[data-range="distance"]').value=String(s.subjectDistanceCm);
  $<HTMLInputElement>('#cam-focus').value=s.lensOffsetMm.toFixed(2);

  const partId=selectedPart??'convex-lens-group';
  if(displayedPart!==partId){
    const part=cameraParts[partId];
    setText($('#part-title'),part.title);
    setText($('#part-explanation'),part.explanation);
    $('#part-materials').innerHTML=part.materials.map(id=>
      `<a href="../?play=structure-explorer&amp;material=${id}" tabindex="0" target="_top">${cameraMaterialLabels[id]} →</a>`).join('');
    displayedPart=partId;
  }
  pressed('[data-view]',node=>node.dataset.view===cameraView);
  pressed('[data-reveal]',node=>Number(node.dataset.reveal)===shellReveal);
  pressed('[data-part]',node=>node.dataset.part===selectedPart);
  pressed('[data-aperture]',node=>Number(node.dataset.aperture)===s.apertureFStop);
  pressed('[data-shutter]',node=>Number(node.dataset.shutter)===s.shutterDenominator);
  pressed('[data-toggle]',node=>s[node.dataset.toggle as 'lensCapOn'|'shutterStuck'|'subjectMoving']);
  setText($('[data-toggle="lensCapOn"]'),s.lensCapOn?'摘下镜头盖':'盖上镜头盖');
  setText($('[data-toggle="subjectMoving"]'),s.subjectMoving?'让风车停下来':'让风车转起来');
  setText($('[data-toggle="shutterStuck"]'),s.shutterStuck?'让快门恢复':'让快门帘卡住');
  pressed('[data-fault]',node=>node.dataset.fault===currentFault);
  $('.cam-parts').hidden=mode!==1;
  const freeze=$<HTMLButtonElement>('[data-action="freeze"]');
  freeze.hidden=!s.subjectMoving;
  $('#lens-panel').hidden=diagram!=='lens';
  $('#bayer-panel').hidden=diagram!=='bayer';
  pressed('[data-diagram]',node=>node.dataset.diagram===diagram);
  const photoStatus=$('#photo-status');
  if(s.lastCapture) photoStatus.dataset.capture=String(s.lastCapture.number);
  setText(photoStatus, s.lastCapture
    ? `上次拍摄 · ${exposures[s.lastCapture.exposureStatus]}。${describe(s)}` : describe(s));
  const faultStatus=$('#fault-status');
  faultStatus.dataset.alert=String(currentFault!==null||s.shutterStuck);
  setText(faultStatus, s.lightPathActive&&s.subjectMoving&&s.shutterDenominator===1000
    ? '更快的快门把风车定住了。光进来得少，照片也比刚才暗。'
    : currentFault||s.shutterStuck ? describe(s) : '先选一种情况。看看为什么会拍黑、拍虚或留下一道拖影。');
  if(mode===4) renderQuiz();
  if(mode!==3) scene?.update({...s,cameraView,shellReveal,selectedPart:mode===1?selectedPart:null});
  roving.forEach(group=>group.refresh());
}

function changeMode(next:Mode) {
  if(next!==mode){
    scene?.setActive(false);
    if(next!==3) $(slots[next]).append(scenePanel);
    cameraView=next===4?'overview':next===2?'lens-cutaway':'overview';
    shellReveal=next===1?65:100;
  }
  mode=next;
  for(const [index] of modes.entries()){
    $(`#cam-tab-${index+1}`).setAttribute('aria-selected',String(index+1===next));
    $(`#cam-panel-${index+1}`).hidden=index+1!==next;
  }
  scene?.setActive(next!==3);
  render();
}
function update(action:CameraAction){camera=applyCameraAction(camera,action);}

root.addEventListener('input',event=>{
  if(!(event.target instanceof HTMLInputElement))return;
  const {range}=event.target.dataset;
  const value=event.target.valueAsNumber;
  if(range==='distance') update({type:'set-distance',cm:value});
  else if(range==='position') update({type:'set-focus',mm:Number(event.target.max)-value});
  else if(range==='focus') update({type:'set-focus',mm:value});
  else return;
  render();
});
root.addEventListener('click',event=>{
  if(!(event.target instanceof Element))return;
  const target=event.target.closest<HTMLButtonElement>('button');
  if(!target)return;
  const data=target.dataset;
  if(data.mode){changeMode(Number(data.mode) as Mode);return;}
  if(data.view) cameraView=data.view as CameraView;
  else if(data.reveal) shellReveal=Number(data.reveal);
  else if(data.part) bench.pick(data.part as CameraPartId, target, true);
  else if(data.aperture) update({type:'set-aperture',fStop:Number(data.aperture) as CameraAperture});
  else if(data.shutter) update({type:'set-shutter',denominator:Number(data.shutter) as CameraShutter});
  else if(data.toggle){
    const field=data.toggle as 'lensCapOn'|'shutterStuck'|'subjectMoving';
    update({type:'toggle',field});
    if(field==='shutterStuck') cameraView='sensor-closeup';
  } else if(data.diagram) diagram=data.diagram as Diagram;
  else if(data.question) question=Number(data.question) as Question;
  else if(data.answer) answers[question]=data.answer;
  else if(data.fault){
    const fault=data.fault as keyof typeof faults;
    currentFault=fault;
    update({type:'fault',fault});
    cameraView=faults[fault].view;
  } else if(data.action==='defocus') update({type:'set-focus',mm:15});
  else if(data.action==='focus') update({type:'auto-focus'});
  else if(data.action==='capture') update({type:'capture'});
  else if(data.action==='freeze') update({type:'set-shutter',denominator:1000});
  else if(data.action==='restore'){
    update({type:'restore'});
    if(target.id==='focus-reset') $('#first-focus').focus({preventScroll:true});
    currentFault=null;
    cameraView='overview';
  } else return;
  render();
});

const roving=[
  rovingGroup($('.cam-tabs'),{items:'button',columns:()=>4}),
  rovingGroup($('.cam-views'),{items:'button',columns:()=>4}),
  rovingGroup($('.cam-fault-switches'),{items:'button',columns:()=>2}),
  ...$$('.cam-shell,.cam-parts,.cam-numeric,#diagram-choices,#question-choices,[data-quiz-panel] .cam-options')
    .map(group=>rovingGroup(group,{items:'button'})),
];
window.addEventListener('pagehide',event=>{
  scene?.setActive(false);
  if(event.persisted)return;
  disposed=true;
  roving.forEach(group=>group.destroy());
  scene?.destroy();
});
window.addEventListener('pageshow',event=>{
  if(event.persisted){scene?.setActive(mode!==3);render();}
});
Object.defineProperty(window,'cameraOpticsDemo',{value:Object.freeze({
  state:()=>({mode,cameraView,shellReveal,selectedPart,diagram,question,currentFault,ready:host.dataset.threeReady==='true',...deriveCameraSnapshot(camera)}),
})});

lensDiagram();
bayerDiagram();
changeMode(1);
void import('./camera-optics-3d').then(({mountCamera3d})=>{
  if(disposed)return;
  scene=mountCamera3d(host,id=>{
    if(mode!==1)return;
    bench.pick(id,host);
    render();
  },paintPhoto);
  scene.setActive(mode!==3);
  render();
}).catch(()=>{
  if(!disposed) bench.fallback();
});
