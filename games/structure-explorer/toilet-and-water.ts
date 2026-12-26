import { benchElements, setupBench, revealLabel } from './bench';
import { rovingGroup } from '../../packages/ui/input';
import { toiletMaterialLabels, toiletParts } from './data/toilet-and-water-parts';
import {
  applyToiletAction, checkToiletQuizAnswer, createToiletState, deriveToiletSnapshot, TOILET_QUIZ_QUESTIONS,
  type ToiletAction, type ToiletFlushMode, type ToiletPhase, type ToiletSnapshot, type ToiletToggleField,
} from './toilet-and-water-model';
import type { mountToilet3d, ToiletPartId, ToiletSceneState } from './toilet-and-water-3d';

type Mode=1|2|3|4;
type View=ToiletSceneState['cameraView'];
type Question=typeof TOILET_QUIZ_QUESTIONS[number]['id'];
const modes = ['拆看水箱','冲水过程','浮球弯管','排查故障'];
const views:Record<View,string>={overview:'全景','tank-closeup':'水箱近景','bowl-siphon':'便盆与弯道','valve-closeup':'墙角进水阀'};
const faults=[
  {field:'overflowFault',set:'卡住浮球',clear:'放开浮球',normal:false},
  {field:'flapLeak',set:'让拍盖漏水',clear:'封好拍盖',normal:false},
  {field:'clogged',set:'让湿巾卡住 S 弯',clear:'清除模型堵塞',normal:false},
  {field:'valveOpen',set:'关掉供水角阀',clear:'打开供水角阀',normal:true},
] as const;
const captions:Record<ToiletPhase,string>={
  ready:'待命', 'flushing-drop':'重力冲落', 'siphon-suction':'虹吸进行中', refilling:'自动补水',
  'overflow-bypass':'溢流分流', 'slow-leak':'拍盖慢漏', 'clog-rise':'水位升高', 'no-water':'供水已关',
};
const safety='湿巾和小玩具会卡住弯管，别扔进马桶。真实马桶的角阀和沉重的瓷盖请大人处理，你可以在模型里观察。';
const root=document.querySelector<HTMLElement>('.tw-page')!;
const poster=root.querySelector<HTMLElement>('.stage-poster')!;
const { $, $$, setText, text, pressed } = benchElements(root);
const button=(key:string,value:string|number,label:string)=>`<button type="button" data-${key}="${value}" aria-pressed="false">${label}</button>`;
const panel=(id:Mode,className:string)=>`<section id="tw-panel-${id}" role="tabpanel" aria-labelledby="tw-tab-${id}" class="${className}"${id===1?'':' hidden'}>`;
const readings=()=>`<dl class="tw-readings" aria-live="polite">
  <div><dt>水箱存水</dt><dd data-reading="tank"></dd></div><div><dt>便盆水封</dt><dd data-reading="seal"></dd></div>
  <div><dt>S 弯虹吸</dt><dd data-reading="siphon"></dd></div><div><dt>整机用电</dt><dd data-reading="power"></dd></div>
</dl>`;
root.innerHTML=`
<header><h1>水箱装满了，谁让水停下来？</h1></header>
<div class="tw-tabs" role="tablist" aria-label="选择观察方式">${modes.map((name,i)=>`<button type="button" id="tw-tab-${i+1}" role="tab" aria-controls="tw-panel-${i+1}" data-mode="${i+1}">${name}</button>`).join('')}</div>
${panel(1,'tw-layout first-look')}
  <section class="tw-card first-action" aria-labelledby="experiment-title">
    <h2 id="experiment-title">冲一次，盯住黄色浮球</h2>
    <svg class="experiment-picture" viewBox="0 0 300 92" aria-hidden="true">
      <path d="M14 6v78h158V6" fill="#eaf4f9" stroke="#637f94" stroke-width="4"/>
      <rect x="16" width="154" fill="#74cff7" id="tank-level"/>
      <path d="M1 12h35v13" fill="none" stroke="#366281" stroke-width="8"/>
      <path d="M36 24v52" stroke-dasharray="6 3" stroke="#0274bc" stroke-width="5" id="inflow"/>
      <line id="lever-arm" x1="36" y1="16" x2="132" stroke="#366281" stroke-width="4"/>
      <circle cx="36" cy="16" r="5" fill="#193951"/>
      <circle cx="132" r="10" fill="#ffcf45" stroke="#a9650a" stroke-width="2" id="tank-float"/>
      <text x="234" y="25">水箱剩余</text><text x="234" y="51" id="remaining-water"></text><text x="234" y="78" id="inlet-state"></text>
    </svg>
    <div class="first-buttons"><button type="button" id="half-test">半冲</button><button type="button" id="full-test">全冲</button><button type="button" id="refill-test"></button></div>
    <p class="first-result" role="status"></p>
  </section>
  <div class="first-scene" id="overview-slot"></div>
  <aside class="tw-card tw-aside"><h2 id="part-title"></h2><p id="part-explanation"></p><div id="part-materials" class="tw-materials"></div>
    ${readings()}<div class="tw-options"><button type="button" id="valve-toggle" aria-pressed="false">关掉模型角阀</button></div>
    <p class="tw-safety">${safety}</p>
  </aside>
</section>
${panel(2,'tw-layout')}
  <div id="flow-slot"></div>
  <aside class="tw-card tw-aside"><h2>跟着水走一遍</h2>${readings()}
    <div class="tw-options tw-flow-actions" role="group" aria-label="选择冲水量">${button('flush','half','半冲 · 3.0 L')}${button('flush','full','全冲 · 6.0 L')}</div>
    <div class="tw-actions"><button type="button" data-step="1">推进这一秒</button><button type="button" data-step="30">快进完成补水</button></div>
    <ol class="tw-steps" aria-label="冲水过程">
      <li data-stage="drop">冲落</li><li data-stage="siphon">虹吸</li><li data-stage="seal">留水封</li><li data-stage="refill">补水</li>
    </ol>
    <p class="tw-note tw-callout" id="flow-status" role="status"></p>
  </aside>
</section>
${panel(3,'')}
  <div class="tw-options tw-mode-head" id="diagram-choices" role="group" aria-label="选择原理图">
    ${button('diagram','lever','浮球杠杆关水')}${button('diagram','siphon','虹吸与防臭水封')}
  </div>
  <div id="lever-panel" class="tw-layout">
    <article class="tw-card"><h2>水满了，谁来关阀？</h2><div class="tw-diagram" id="svg-float-lever"></div></article>
    <aside class="tw-card tw-aside"><h2>浮球带动杠杆</h2>
      <p>浮球里包着空气。水面下降，杠杆打开进水阀。水面升高，杠杆把阀压紧。</p>
      <p class="tw-note">溢流口高于正常水位。阀门关不严时，多余的水可以从这里流进便盆。</p>
    </aside>
  </div>
  <div id="siphon-panel" class="tw-layout" hidden>
    <article class="tw-card"><h2>让水越过高点，再留下水封</h2><div class="tw-diagram" id="svg-siphon-seal"></div></article>
    <aside class="tw-card tw-aside"><h2>一条弯管，两种作用</h2>
      <p>冲水时，水越过 S 弯高点，灌满下行管，连续水柱把便盆里的水带走。</p>
      <p class="tw-note">空气进来后，虹吸中断。随后补进的一点水留在 U 弯，挡住下水道臭气。</p>
    </aside>
  </div>
</section>
${panel(4,'tw-layout tw-fault')}
  <div class="tw-scene-slot" id="fault-slot"></div>
  <aside class="tw-card tw-aside tw-fault-controls"><h2>改一处，看看水往哪里走</h2>${readings()}
    <div class="tw-options tw-fault-switches" role="group" aria-label="设置故障">${faults.map(({field,set})=>button('fault',field,set)).join('')}</div>
    <div class="tw-options"><button type="button" data-flush="full">试冲一次</button><button type="button" data-step="1">推进一秒</button><button type="button" id="restore-toilet">恢复正常</button></div>
    <p class="tw-note tw-callout" id="fault-status" role="status"></p>
  </aside>
  <article class="tw-card tw-quiz"><h2>判断一下</h2>
    <div class="tw-options" id="question-choices" role="group" aria-label="选择判断题">${TOILET_QUIZ_QUESTIONS.map(({id})=>button('question',id,`第 ${id} 题`)).join('')}</div>
    ${TOILET_QUIZ_QUESTIONS.map(({id,prompt,choices})=>`<div data-quiz-panel="${id}"${id===1?'':' hidden'}><h3>${prompt}</h3>
      <div class="tw-options" role="group" aria-label="选择答案">${choices.map(choice=>button('answer',choice.id,choice.label)).join('')}</div></div>`).join('')}
    <p class="tw-note" id="quiz-feedback" role="status">选一个答案看看。</p>
  </article>
</section>
<footer class="tw-card tw-rules"><details><summary>科学来源与模型说明</summary><p>展品演示重力虹吸式坐便器。实际机型的冲水量、弯道和补水时间可能不同。</p>
  <a href="./toilet-and-water-sources.md" tabindex="0" target="_blank" rel="noopener">看科学来源 →</a></details></footer>`;

const scenePanel=document.createElement('article');
scenePanel.className='tw-card';
scenePanel.innerHTML=`
<div class="tw-options tw-views" role="group" aria-label="切换视角">${Object.entries(views).map(([id,label])=>button('camera-view',id,label)).join('')}</div>
<div class="tw-stage" id="toilet-stage" tabindex="0" role="group" aria-label="马桶水路三维剖面。点击部件或用下方按钮查看。方向键切换视角。"></div>
<p class="tw-note" id="no-webgl" role="status" hidden>三维暂时打不开，还能用按钮和原理图做实验。</p>
<div class="tw-options tw-shell" role="group" aria-label="瓷体透视">${[0,30,65,100].map(value=>button('reveal',value,revealLabel(value))).join('')}</div>
<div class="tw-options tw-parts" role="group" aria-label="查看马桶部件">${Object.entries(toiletParts).map(([id,part])=>button('part',id,part.label)).join('')}</div>`;
$('#overview-slot').append(scenePanel);
const host=$('#toilet-stage');
const bench = setupBench(host, poster, toiletParts, views, [
  ['float-valve', '浮球', 346, 152, 'tank-closeup'],
  ['flapper-and-overflow', '排水拍盖', 374, 216, 'tank-closeup'],
  ['siphon-bend', '虹吸弯道', 422, 249, 'bowl-siphon'],
  ['odor-water-seal', '防臭水封', 498, 321, 'bowl-siphon'],
], (id, level, view) => {
  selectedPart = id;
  shellReveal = level;
  if (view) cameraView = view;
}, render);
root.removeAttribute('aria-busy');

let circuit=createToiletState();
let mode:Mode=1;
let cameraView:View='overview';
let shellReveal=65;
let selectedPart:ToiletPartId|null=null;
let diagram:'lever'|'siphon'='lever';
let question:Question=1;
let displayedPart:ToiletPartId|undefined;
const answers:Partial<Record<Question,string>>={};
let scene:ReturnType<typeof mountToilet3d>|undefined;
let disposed=false;
const slots={1:'#overview-slot',2:'#flow-slot',4:'#fault-slot'} as const;

function svg(label:string,height:number,content:string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ${height}" role="img" aria-label="${label}">${content}</svg>`;
}
function caption(x:number,y:number,label:string,color='#53473c') {
  return `<text data-svg-caption x="${x}" y="${y}" text-anchor="middle" fill="${color}">${label}</text>`;
}
function stroke(d:string,color:string,width=4,dash='') {
  return `<path data-svg-obstacle d="${d}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}"${dash?` stroke-dasharray="${dash}"`:''}/>`;
}
function rect(x:number,y:number,w:number,h:number,fill:string,color='none',rx=0) {
  return `<rect data-svg-obstacle x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${color}" stroke-width="2"/>`;
}
function circle(x:number,y:number,r:number,fill:string) {
  return `<circle data-svg-obstacle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
}
function triangle(d:string,color:string) {
  return `<path data-svg-obstacle d="${d}" fill="${color}"/>`;
}
function leverDiagram(){
  const wall='#a89b86',water='#81b6bb',teal='#457f85',brass='#ae8156';
  const tank=(x:number,y:number,full:boolean)=>{
    const waterTop=full?y+92:y+179, floatY=waterTop-11;
    return `${rect(x,y,224,204,'#fbf6eb',wall,15)}
      ${rect(x+9,waterTop,206,y+195-waterTop,'#c8e4df','none',3)}
      ${stroke(`M${x+9} ${waterTop}h206`,teal,3)}
      ${stroke(`M${x+38} ${y+191}v-154h38`,brass,8)}
      ${circle(x+76,y+37,7,brass)}
      ${stroke(`M${x+76} ${y+37}L${x+129} ${floatY}`,'#76665a',5)}${circle(x+133,floatY,19,teal)}
      ${stroke(`M${x+181} ${y+190}v-113`,'#ae9180',14)}
      ${stroke(`M${x+174} ${y+77}h14`,'#ae9180',5)}
      ${full?'':`${stroke(`M${x+76} ${y+52}v31`,water,4,'4 7')}${triangle(`M${x+68} ${y+85}h16l-8 12z`,teal)}`}`;
  };
  $('#svg-float-lever').innerHTML=svg('浮球低时开阀补水，浮球高时关闭进水',528,`
    ${caption(179,52,'水位低 · 开阀')}${caption(541,52,'水位高 · 关阀')}
    ${tank(67,118,false)}${tank(429,118,true)}
    ${caption(179,393,'浮球落下',teal)}${caption(541,393,'浮球升起',teal)}
    ${caption(360,487,'溢流口高于正常水位','#875d45')}`);
}
function siphonDiagram(){
  const ceramic='#d9cbb5',light='#f1e9dc',blue='#558e9e',smoke='#9e7961';
  const bend='M82 159H170C182 159 181 225 232 225C280 225 288 136 349 136C419 136 416 241 455 241H633';
  const seal='M100 404H187C202 404 197 481 252 481C307 481 300 404 322 404H623';
  $('#svg-siphon-seal').innerHTML=svg('上方是冲水虹吸，下方是补水后留下的 U 形防臭水封',602,`
    ${caption(123,50,'冲水时')}${caption(359,50,'S 弯最高点')}${caption(583,50,'下水管出口')}
    ${stroke('M311 105h89',smoke,3,'5 6')}
    ${stroke(bend,ceramic,42)}${stroke(bend,light,34)}${stroke(bend,blue,20)}
    ${triangle('M615 230l18 11-18 11z','#f0f8f8')}
    ${caption(205,331,'补水后的 U 形水封',blue)}${caption(548,331,'臭气被挡住',smoke)}
    ${stroke(seal,ceramic,42)}${stroke(seal,light,34)}
    ${stroke('M201 446C209 466 224 481 252 481C280 481 294 466 304 446',blue,22)}
    ${stroke('M608 405c-25-25-38 20-62 0s-38 20-63 0-38 19-64 0',smoke,4)}
    ${triangle('M420 395l-16 10 16 10z',smoke)}${stroke('M331 391v31',blue,5)}
    ${caption(252,575,'水封留在弯底',blue)}`);
}
function describe(s:ToiletSnapshot) {
  if(s.clogWarning){
    return s.floorWet?'排水不畅，水已经漫出便盆。到这里就停，请大人帮忙。':'排水不畅，便盆水位升高。别再按冲水，请大人帮忙。';
  }
  switch(s.phase){
    case 'ready': return s.clogged?'湿巾卡在弯道里。试冲一次，观察便盆水位。':'水箱装满，进水阀关闭。U 弯里留着防臭水封。';
    case 'flushing-drop': return '拍盖抬起。水从高处流进便盆，水位开始升高。';
    case 'siphon-suction': return '水越过 S 弯高点。满管的下行水柱把便盆里的水带走。';
    case 'refilling': return s.cycleStage==='seal-recovery'?'空气进来，虹吸中断。小股补水重新留住水封。':'浮球落下，打开进水阀。水位升高后，杠杆会把阀关紧。';
    case 'overflow-bypass': return '多余的水从溢流立管进便盆。排水畅通时，水箱不会漫出来。';
    case 'slow-leak': return '拍盖缝隙漏水。水箱一少水就要补，漏得慢也会浪费水。';
    case 'clog-rise': return '堵塞让水过不去，便盆水位升高。别再冲水，请大人帮忙。';
    case 'no-water': return s.tankWaterL>.1?'角阀关了。水箱还有存水，放完后不会自动补上。':'角阀关了，水箱用完后无法补水。弯底还可以留住水封。';
  }
}
function renderQuiz(){
  pressed('[data-question]',node=>Number(node.dataset.question)===question);
  for(const node of $$('[data-quiz-panel]')) node.hidden=Number(node.dataset.quizPanel)!==question;
  for(const node of $$('[data-answer]')){
    const id=Number(node.closest<HTMLElement>('[data-quiz-panel]')!.dataset.quizPanel) as Question;
    node.setAttribute('aria-pressed',String(node.dataset.answer===answers[id]));
  }
  const answer=answers[question], feedback=$('#quiz-feedback');
  if(!answer){
    delete feedback.dataset.correct;
    setText(feedback,'选一个答案看看。');
    return;
  }
  const result=checkToiletQuizAnswer(question,answer);
  feedback.dataset.correct=String(result.correct);
  setText(feedback,`${result.correct?'答对了。':'再想一想。'}${result.message}`);
}
function render(){
  bench.sync(selectedPart, shellReveal, mode);
  const s=deriveToiletSnapshot(circuit);
  const surface=82-60*s.floatFraction;
  $('#tank-level').setAttribute('y',String(surface));
  $('#tank-level').setAttribute('height',String(82-surface));
  const floatY=Math.min(surface-4,72);
  const floatX=36+Math.sqrt(96**2-(floatY-16)**2);
  $('#lever-arm').setAttribute('x2',String(floatX));
  $('#lever-arm').setAttribute('y2',String(floatY));
  $('#tank-float').setAttribute('cx',String(floatX));
  $('#tank-float').setAttribute('cy',String(floatY));
  $('#inflow').setAttribute('visibility',s.inletOpen?'visible':'hidden');
  text('#remaining-water',s.tankWaterL.toFixed(1)+' 升');
  text('#inlet-state',s.inletOpen?'正在进水':'进水停止');
  const fault=!s.valveOpen||s.overflowFault||s.clogged||s.flapLeak;
  const full=s.floatFraction===1 && s.phase==='ready';
  for(const button of root.querySelectorAll<HTMLButtonElement>('#half-test,#full-test')) button.disabled=!full||fault;
  $('#refill-test').classList.toggle('continue-refill',!full||fault);
  text('#refill-test',fault?'复原':full?'已装满':s.inletOpen?'看水停下':'看补水');
  $<HTMLButtonElement>('#refill-test').disabled=full&&!fault;
  text('.first-result',fault?'水路有故障。点复原，再观察浮球。':
    full?'水托起浮球，杠杆关住进水阀。半冲和全冲，哪次浮球落得更低？':
    s.inletOpen?'进水阀打开了。水面升高，浮球也跟着升高。':'水流进便盆，浮球跟着水面落下。接着看水箱怎样补水。');
  const report={
    tank:`${s.tankWaterL.toFixed(1)} L`,
    seal:s.odorSealed?'稳妥':'暂未形成',
    siphon:s.siphonActive?'正在吸走':'未启动',
    power:`${s.electricWatts} W`,
  };
  for(const node of $$('[data-reading]')) setText(node,report[node.dataset.reading as keyof typeof report]);
  const partId=selectedPart??'float-valve';
  if(displayedPart!==partId){
    const part=toiletParts[partId];
    text('#part-title',part.title);
    text('#part-explanation',part.explanation);
    $('#part-materials').innerHTML=part.materials.map(id=>`<a href="../?play=structure-explorer&amp;material=${id}" tabindex="0" target="_top">${toiletMaterialLabels[id]} →</a>`).join('');
    displayedPart=partId;
  }
  text('#valve-toggle',s.valveOpen?'关掉模型角阀':'打开模型角阀');
  pressed('#valve-toggle',()=>!s.valveOpen);
  pressed('[data-camera-view]',node=>node.dataset.cameraView===cameraView);
  pressed('[data-reveal]',node=>Number(node.dataset.reveal)===shellReveal);
  pressed('[data-part]',node=>node.dataset.part===selectedPart);
  pressed('#tw-panel-2 [data-flush]',node=>node.dataset.flush===s.flushMode);
  $('.tw-parts').hidden=mode!==1;
  for(const fault of faults){
    const active=s[fault.field]!==fault.normal;
    const selector=`[data-fault="${fault.field}"]`;
    pressed(selector,()=>active);
    text(selector,active?fault.clear:fault.set);
  }
  const trial=$<HTMLButtonElement>('#tw-panel-4 [data-flush]');
  trial.dataset.flush=s.clogged?'half':'full';
  setText(trial,s.clogged?'试半冲一次':'试冲一次');
  for(const item of root.querySelectorAll<HTMLButtonElement>('[data-flush]')) item.disabled=!s.canFlush;
  const steps={drop:s.phase==='flushing-drop',siphon:s.siphonActive,seal:s.cycleStage==='seal-recovery',refill:s.phase==='refilling'&&s.cycleStage==='idle'};
  for(const item of $$('[data-stage]')){
    if(steps[item.dataset.stage as keyof typeof steps]) item.setAttribute('aria-current','step');
    else item.removeAttribute('aria-current');
  }
  for(const id of ['#flow-status','#fault-status']){
    const status=$(id);
    status.dataset.alert=String(s.clogWarning);
    setText(status,`${captions[s.phase]}。${describe(s)}`);
  }
  if(mode===3){
    $('#lever-panel').hidden=diagram!=='lever';
    $('#siphon-panel').hidden=diagram!=='siphon';
    pressed('[data-diagram]',node=>node.dataset.diagram===diagram);
  }
  if(mode===4) renderQuiz();
  if(mode!==3) scene?.update({...s,cameraView,shellReveal,selectedPart:mode===1?selectedPart:null});
  roving.forEach(group=>group.refresh());
}
function changeMode(next:Mode){
  if(next!==mode){
    scene?.setActive(false);
    if(next!==3) $(slots[next]).append(scenePanel);
    cameraView=next===2?'bowl-siphon':'overview';
    if(next===2||next===4) shellReveal=100;
  }
  mode=next;
  for(const [i] of modes.entries()){
    $(`#tw-tab-${i+1}`).setAttribute('aria-selected',String(i+1===next));
    $(`#tw-panel-${i+1}`).hidden=i+1!==next;
  }
  scene?.setActive(next!==3);
  render();
}
function update(action:ToiletAction){ circuit=applyToiletAction(circuit,action); }
root.addEventListener('click',event=>{
  if(!(event.target instanceof Element)) return;
  const target=event.target.closest<HTMLButtonElement>('button');
  if(!target) return;
  const data=target.dataset;
  if(data.mode){changeMode(Number(data.mode) as Mode);return;}
  if(target.closest('.first-buttons')) {
    cameraView='tank-closeup';
    const s=deriveToiletSnapshot(circuit);
    if(target.id!=='refill-test'){
      update({type:'flush',mode:target.id==='half-test'?'half':'full'});
      update({type:'step',seconds:2});
      $<HTMLButtonElement>('#refill-test').disabled=false;
      $('#refill-test').focus({preventScroll:true});
    } else if(!s.valveOpen||s.overflowFault||s.clogged||s.flapLeak) update({type:'restore'});
    else update({type:'step',seconds:s.inletOpen?20:3});
    render();
    if($<HTMLButtonElement>('#refill-test').disabled) $('#half-test').focus({preventScroll:true});
    return;
  } else if(data.cameraView) cameraView=data.cameraView as View;
  else if(data.reveal) shellReveal=Number(data.reveal);
  else if(data.part) bench.pick(data.part as ToiletPartId, target, true);
  else if(data.diagram) diagram=data.diagram as typeof diagram;
  else if(data.question) question=Number(data.question) as Question;
  else if(data.answer) answers[question]=data.answer;
  else if(data.flush) {
    update({type:'flush',mode:data.flush as ToiletFlushMode});
    cameraView='bowl-siphon';
  }else if(data.step) update({type:'step',seconds:Number(data.step)});
  else if(data.fault){
    const field=data.fault as ToiletToggleField;
    update({type:'toggle',field});
    cameraView=field==='valveOpen'?'valve-closeup':field==='clogged'?'bowl-siphon':'tank-closeup';
  }else if(target.id==='valve-toggle') update({type:'toggle',field:'valveOpen'});
  else if(target.id==='restore-toilet'){
    update({type:'restore'});
    cameraView='overview';
  }else return;
  render();
});

const roving=[
  rovingGroup($('.tw-tabs'),{items:'button',columns:()=>4}),
  rovingGroup($('.tw-views'),{items:'button',columns:()=>4}),
  rovingGroup($('.tw-fault-switches'),{items:'button',columns:()=>2}),
  ...$$('.tw-shell,.tw-parts,.tw-flow-actions,#diagram-choices,#question-choices,[data-quiz-panel] .tw-options')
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
Object.defineProperty(window,'toiletAndWaterDemo',{value:Object.freeze({
  state:()=>({mode,cameraView,shellReveal,selectedPart,diagram,question,ready:host.dataset.threeReady==='true',...deriveToiletSnapshot(circuit)}),
})});

leverDiagram();
siphonDiagram();
changeMode(1);
void import('./toilet-and-water-3d').then(({mountToilet3d})=>{
  if(disposed) return;
  scene=mountToilet3d(host,id=>{
    if(mode!==1) return;
    bench.pick(id,host);
    render();
  });
  scene.setActive(mode!==3);
  render();
}).catch(()=>{if(!disposed) bench.fallback();});
