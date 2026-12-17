import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { EvCircuitSnapshot } from '../../games/structure-explorer/ev-circuit-model';

const prefix=process.env.STRUCTURE_BASE_URL?new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/,'/'):'/';
const directory=`${prefix}?play=structure-explorer`;
const exhibit=`${directory}&exhibit=ev-circuit`;
const frame=(page:Page)=>page.frameLocator('[data-exhibit-frame="ev-circuit"]');
const stage=(page:Page)=>frame(page).locator('#ev-stage');
interface Snapshot {
  mode:number; shellReveal:number; cameraView:string; circuit:EvCircuitSnapshot; ready:boolean;
  selectedPart:string|null; diagram:string; seriesCells:number; path:string; question:number;
}
const state=(page:Page)=>stage(page).evaluate(()=>(
  window as unknown as {evCircuitDemo:{state():Snapshot}}
).evCircuitDemo.state());
const test=base.extend<{runtime:void}>({
  runtime:[async({page,baseURL},use)=>{
    const errors:string[]=[], external:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error') errors.push(message.text());});
    page.on('response',response=>{if(response.status()>=400) errors.push(`${response.status()} ${response.url()}`);});
    page.on('requestfailed',request=>{if(request.failure()?.errorText!=='net::ERR_ABORTED') errors.push(`${request.failure()?.errorText} ${request.url()}`);});
    page.on('request',request=>{if(/^https?:/.test(request.url())&&new URL(request.url()).origin!==new URL(baseURL!).origin) external.push(request.url());});
    await use();
    expect(errors,'runtime and network errors').toEqual([]);
    expect(external,'external requests').toEqual([]);
  },{auto:true}],
});
test.beforeEach(async({},info)=>{
  test.skip(!['desktop-1440','mobile-390'].includes(info.project.name),'Design review profiles');
});
async function ready(page:Page) {
  await expect(stage(page)).toHaveAttribute('data-three-ready','true');
  expect((await state(page)).ready).toBe(true);
}
async function tabTo(page:Page,target:Locator) {
  for(let count=0;count<100;count++){
    if(await target.evaluate(el=>el.ownerDocument.activeElement===el)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Target cannot be reached with Tab');
}
async function checkSceneBudget(page:Page) {
  const sample=await stage(page).evaluate(el=>({draws:Number(el.dataset.drawCalls),triangles:Number(el.dataset.triangles)}));
  expect(sample.draws).toBeGreaterThan(0);
  expect(sample.draws).toBeLessThanOrEqual(35);
  expect(sample.triangles).toBeLessThanOrEqual(25000);
}
async function diagramClear(figure:Locator) {
  const details=await figure.evaluate(svg=>{
    const labels=[...svg.querySelectorAll<SVGTextElement>('[data-svg-caption]')];
    const obstacles=[...svg.querySelectorAll<SVGGraphicsElement>('[data-svg-obstacle]')];
    let closest=Infinity;
    let clipped=false;
    const frame=svg.getBoundingClientRect();
    for(const label of labels) {
      const box=label.getBoundingClientRect();
      clipped ||= box.left<frame.left||box.right>frame.right||box.top<frame.top||box.bottom>frame.bottom;
      for(const obstacle of obstacles){
        const edge=obstacle.getBoundingClientRect();
        const scale=obstacle.getScreenCTM()?.a??1;
        const stroke=(parseFloat(getComputedStyle(obstacle).strokeWidth)||0)*scale/2;
        closest=Math.min(closest,Math.max(edge.left-box.right,box.left-edge.right,edge.top-box.bottom,box.top-edge.bottom)-stroke);
      }
    }
    return {labels:labels.length,closest,clipped};
  });
  expect(details.labels).toBeGreaterThan(2);
  expect(details.clipped).toBe(false);
  expect(details.closest,'caption to geometry clearance in rendered CSS px').toBeGreaterThanOrEqual(14);
}

test('required exhibits, first-paint poster, WebGL, overview controls and return focus',async({page,context},info)=>{
  await page.goto(`${prefix}?world=my-game-world`);
  const entry=page.locator('[data-world-structure-link]');
  const touch=Boolean(info.project.use.hasTouch);
  if(touch) await entry.tap();
  else {await tabTo(page,entry);await page.keyboard.press('Enter');}
  for(const id of ['pencil','house-wiring','ev-circuit']) await expect(page.locator(`[data-structure-exhibit="${id}"]`)).toBeVisible();
  expect(await page.locator('[data-structure-exhibit]').count()).toBeGreaterThanOrEqual(3);
  const card=page.locator('[data-structure-exhibit="ev-circuit"]');
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  await context.route(/\/ev-circuit-3d(?:-[^/]+\.js|\.ts)(?:\?|$)/,async route=>{await hold;await route.continue();});
  try {
    if(touch) await card.tap();
    else {await tabTo(page,card);await page.keyboard.press('Enter');}
    const poster=frame(page).locator('.stage-poster img');
    await expect(poster).toBeVisible();
    await poster.evaluate(image=>(image as HTMLImageElement).decode());
    await expect(frame(page).locator('canvas')).toHaveCount(0);
  }finally{release();}
  await ready(page);
  await expect(frame(page).locator('.stage-poster')).toBeHidden();
  const f=frame(page);
  expect((await state(page)).shellReveal).toBe(65);
  await f.locator('#shell-reveal').press('Home');
  expect((await state(page)).shellReveal).toBe(0);
  await f.locator('#shell-snap').click();
  expect((await state(page)).shellReveal).toBe(100);
  await f.locator('[data-camera-view="battery"]').click();
  expect((await state(page)).cameraView).toBe('battery');
  const light=f.locator('#toggle-headlights');
  if(touch) await light.tap(); else await light.click();
  expect((await state(page)).circuit.headlightsPowered).toBe(false);
  await f.locator('[data-part="lowBattery"]').click();
  await expect(f.locator('#part-title')).toContainText('12 V');
  await checkSceneBudget(page);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await stage(page).evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.defaultView!.innerWidth)).toBe(true);
  await page.locator('[data-structure-directory]').click();
  await expect(page).toHaveURL(new RegExp('play=structure-explorer$'));
  await expect(card).toBeFocused();
});

test('charge and drive workflows, motion budget and diagrams without caption overlap',async({page})=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="2"]').click();
  await expect(f.locator('.ev-quick')).toBeHidden();
  await f.locator('[data-drive-mode="ac-charge"]').click();
  expect((await state(page)).circuit).toMatchObject({powerKw:7,obcActive:true,flowDirection:'to-battery'});
  await f.locator('[data-drive-mode="dc-charge"]').click();
  expect((await state(page)).circuit).toMatchObject({powerKw:60,obcActive:false,dcChargeActive:true});
  await f.locator('[data-drive-mode="drive"]').click();
  await f.locator('#throttle').press('End');
  expect((await state(page)).circuit).toMatchObject({throttle:100,powerKw:-90,flowDirection:'to-motor',inverterActive:true});
  await checkSceneBudget(page);
  await f.locator('[data-drive-mode="regen"]').click();
  expect((await state(page)).circuit).toMatchObject({powerKw:24,flowDirection:'to-battery'});
  await f.locator('[data-drive-mode="park"]').click();
  expect((await state(page)).circuit).toMatchObject({powerKw:0,wheelRpmFactor:0});

  await f.locator('[data-mode="3"]').click();
  for(const [count,value] of [[1,'3.7 V'],[10,'37 V'],[104,'384.8 V']] as const){
    await f.locator(`[data-series-size="${count}"]`).click();
    await expect(f.locator('#series-value')).toHaveText(value);
    await diagramClear(f.locator('#series-diagram svg'));
  }
  await f.locator('[data-diagram="paths"]').click();
  const symbols=await f.locator('#paths-diagram [data-svg-symbol]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-svg-symbol')));
  expect(symbols).toEqual([
    'ac','ac-to-dc','battery',
    'dc','battery',
    'battery','dc-to-dc','battery','lamp',
  ]);
  for(const id of ['ac','dc','low']){
    await f.locator(`[data-path="${id}"]`).click();
    expect((await state(page)).path).toBe(id);
    await diagramClear(f.locator('#paths-diagram svg'));
  }
});

test('12 V loss, HV fault isolation, safe restore and real keyboard quiz',async({page})=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="4"]').click();
  await expect(f.locator('.ev-quick')).toBeHidden();
  await f.locator('#fault-lv').click();
  expect((await state(page)).circuit).toMatchObject({hvBusVoltage:0,lvVoltage:0,headlightsPowered:false,hvContactorClosed:false});
  await f.locator('#restore-ev').click();
  expect((await state(page)).circuit).toMatchObject({hvBusVoltage:384,driveMode:'park'});
  await f.locator('#fault-hv').click();
  expect((await state(page)).circuit).toMatchObject({faultReason:'bms-cutoff',hvBusVoltage:0,lvVoltage:12,headlightsPowered:true});
  await expect(f.locator('#safety-relay')).toHaveText('已断开');
  await f.locator('#restore-ev').click();
  await expect(f.locator('#safety-relay')).toHaveText('闭合');

  const selectQuestion=f.locator('[data-question="1"]');
  await tabTo(page,selectQuestion);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect((await state(page)).question).toBe(2);
  const answer=f.locator('[data-quiz-panel="2"] [data-answer="battery"]');
  await tabTo(page,answer);
  await page.keyboard.press('Enter');
  await expect(f.locator('#quiz-feedback')).toHaveAttribute('data-correct','true');
});
