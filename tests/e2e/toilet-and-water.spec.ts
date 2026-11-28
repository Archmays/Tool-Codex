import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { ToiletSnapshot } from '../../games/structure-explorer/toilet-and-water-model';

const prefix=process.env.STRUCTURE_BASE_URL?new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/,'/'):'/';
const directory=`${prefix}?play=structure-explorer`;
const exhibit=`${directory}&exhibit=toilet-and-water`;
const frame=(page:Page)=>page.frameLocator('[data-exhibit-frame="toilet-and-water"]');
const stage=(page:Page)=>frame(page).locator('#toilet-stage');
type Demo=ToiletSnapshot & {mode:number;cameraView:string;shellReveal:number;selectedPart:string|null;diagram:string;question:number;ready:boolean};
const state=(page:Page)=>stage(page).evaluate(el=>(el.ownerDocument.defaultView as unknown as {toiletAndWaterDemo:{state():Demo}}).toiletAndWaterDemo.state());

const test=base.extend<{cleanRuntime:void}>({
  cleanRuntime:[async({page,baseURL},use)=>{
    const external:string[]=[], errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
    page.on('response',r=>{if(r.status()>=400) errors.push(`${r.status()} ${r.url()}`);});
    page.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED') errors.push(`${r.failure()?.errorText} ${r.url()}`);});
    page.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(baseURL!).origin) external.push(r.url());});
    await use();
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  },{auto:true}],
});
test.beforeEach(async({},info)=>{
  test.skip(!['desktop-1440','mobile-390'].includes(info.project.name),'Design review profiles');
});
async function tabTo(page:Page,target:Locator) {
  for(let n=0;n<100;n++){
    if(await target.evaluate(el=>el.ownerDocument.activeElement===el)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Could not reach the control with Tab');
}
async function ready(page:Page) {
  await expect(stage(page)).toHaveAttribute('data-three-ready','true');
  expect((await state(page)).ready).toBe(true);
}
async function budget(page:Page) {
  const sample=await stage(page).evaluate(el=>{
    const canvas=el.querySelector('canvas')!;
    return {calls:Number(el.dataset.drawCalls),triangles:Number(el.dataset.triangles),ratio:canvas.width/canvas.clientWidth};
  });
  expect(sample.calls).toBeGreaterThan(0);
  expect(sample.calls).toBeLessThanOrEqual(35);
  expect(sample.triangles).toBeGreaterThan(0);
  expect(sample.triangles).toBeLessThanOrEqual(25000);
  if(page.viewportSize()!.width<=390) expect(sample.ratio).toBeLessThanOrEqual(1.75);
}
async function verifyDiagram(figure:Locator,clearance:number){
  const positions=await figure.evaluate(svg=>{
    const labels=[...svg.querySelectorAll<SVGTextElement>('[data-svg-caption]')];
    const obstacles=[...svg.querySelectorAll<SVGGraphicsElement>('[data-svg-obstacle]')];
    const frame=svg.getBoundingClientRect();
    let minimum=Infinity, clipped=false;
    for(const label of labels){
      const a=label.getBoundingClientRect();
      clipped ||= a.left<frame.left||a.right>frame.right||a.top<frame.top||a.bottom>frame.bottom;
      for(const other of [...obstacles,...labels]){
        if(other===label) continue;
        const b=other.getBoundingClientRect();
        const stroke=(parseFloat(getComputedStyle(other).strokeWidth)||0)*(other.getScreenCTM()?.a??1)/2;
        minimum=Math.min(minimum,Math.max(b.left-a.right,a.left-b.right,b.top-a.bottom,a.top-b.bottom)-stroke);
      }
    }
    return {labels:labels.length,minimum,clipped};
  });
  expect(positions.labels).toBeGreaterThanOrEqual(5);
  expect(positions.clipped).toBe(false);
  expect(positions.minimum,'label and geometry clearance in CSS px').toBeGreaterThanOrEqual(clearance);
}

test('seven known exhibits route and restore focus, toilet poster first and 3D parts',async({page,context},info)=>{
  await page.goto(`${prefix}?world=my-game-world`);
  const entry=page.locator('[data-world-structure-link]');
  const touch=Boolean(info.project.use.hasTouch);
  if(touch) await entry.tap();else {await tabTo(page,entry);await page.keyboard.press('Enter');}
  const cards=page.locator('[data-structure-exhibit]');
  await expect.poll(()=>cards.count()).toBeGreaterThanOrEqual(7);
  for(const id of ['pencil','house-wiring','ev-circuit','elevator-circuit','tv-circuit','fridge-cooling']){
    const knownCard=page.locator(`[data-structure-exhibit="${id}"]`);
    await expect(knownCard).toBeVisible();
    if(touch) await knownCard.tap();else {await tabTo(page,knownCard);await page.keyboard.press('Enter');}
    await expect(page).toHaveURL(`${directory}&exhibit=${id}`);
    await expect(page.locator(`[data-exhibit-frame="${id}"]`)).toBeVisible();
    const back=page.locator('[data-structure-directory]');
    if(touch) await back.tap();else {await tabTo(page,back);await page.keyboard.press('Enter');}
    await expect(page).toHaveURL(directory);
    await expect(knownCard).toBeFocused();
  }
  const card=page.locator('[data-structure-exhibit="toilet-and-water"]');
  await expect(card).toBeVisible();
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  await context.route(/\/toilet-and-water-3d(?:-[^/]+\.js|\.ts)(?:\?|$)/,async route=>{await hold;await route.continue();});
  try{
    if(touch) await card.tap();else {await tabTo(page,card);await page.keyboard.press('Enter');}
    await expect(page).toHaveURL(exhibit);
    const poster=frame(page).locator('.stage-poster img');
    await expect(poster).toBeVisible();
    await poster.evaluate(img=>(img as HTMLImageElement).decode());
    await expect(frame(page).locator('canvas')).toHaveCount(0);
  }finally{release();}
  await ready(page);
  await expect(frame(page).locator('.stage-poster')).toBeHidden();
  const f=frame(page);
  expect(await state(page)).toMatchObject({cameraView:'overview',shellReveal:65,phase:'ready',electricWatts:0});
  for(const amount of [0,30,65,100]){
    await f.locator(`[data-reveal="${amount}"]`).click();
    expect((await state(page)).shellReveal).toBe(amount);
  }
  await f.locator('[data-camera-view="tank-closeup"]').click();
  await f.locator('[data-part="float-valve"]').click();
  await expect(f.locator('#part-title')).toHaveText('浮球与进水杠杆');
  await expect(f.locator('.tw-safety')).toContainText('湿巾');
  await budget(page);
  expect(await stage(page).evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.defaultView!.innerWidth)).toBe(true);
  await page.locator('[data-structure-directory]').click();
  await expect(page).toHaveURL(/play=structure-explorer$/);
  await expect(card).toBeFocused();
});

test('half and full flush, siphon, restored seal and both diagram clearances',async({page},info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="2"]').click();
  const flow=f.locator('#tw-panel-2');
  for(const [id,litres] of [['half',3],['full',6]] as const){
    await flow.locator(`[data-flush="${id}"]`).click();
    expect(await state(page)).toMatchObject({phase:'flushing-drop',electricWatts:0});
    await flow.locator('[data-step="1"]').click();
    const suction=await state(page);
    expect(suction).toMatchObject({phase:'siphon-suction',siphonActive:true,flowActive:true,electricWatts:0});
    expect(suction.tankWaterL).toBeLessThan(6);
    await budget(page);
    await flow.locator('[data-step="30"]').click();
    expect(await state(page)).toMatchObject({phase:'ready',tankWaterL:6,bowlSealL:1.1,odorSealed:true,lastFlushL:litres,flowActive:false});
  }
  await f.locator('[data-mode="3"]').click();
  const minimum=info.project.use.hasTouch?14:24;
  await verifyDiagram(f.locator('#svg-float-lever svg'),minimum);
  await f.locator('[data-diagram="siphon"]').click();
  await verifyDiagram(f.locator('#svg-siphon-seal svg'),minimum);
});

test('overflow route, slow leak, blocked bowl with reflush guard, shutoff and keyboard quiz',async({page},info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="4"]').click();
  const panel=f.locator('#tw-panel-4');
  const overflow=f.locator('[data-fault="overflowFault"]');
  if(info.project.use.hasTouch) await overflow.tap();else await overflow.click();
  expect(await state(page)).toMatchObject({phase:'overflow-bypass',overflowActive:true,floorWet:false});
  await f.locator('#restore-toilet').click();

  await f.locator('[data-fault="flapLeak"]').click();
  await panel.locator('[data-step="1"]').click();
  expect(await state(page)).toMatchObject({phase:'slow-leak',flowActive:true});
  expect((await state(page)).tankWaterL).toBeLessThan(6);
  await f.locator('#restore-toilet').click();

  await f.locator('[data-fault="clogged"]').click();
  const flush=panel.locator('[data-flush]');
  await flush.click();
  await panel.locator('[data-step="1"]').click();
  const clogged=await state(page);
  expect(clogged).toMatchObject({phase:'clog-rise',clogWarning:true,siphonActive:false,floorWet:false});
  expect(clogged.bowlWaterL).toBeGreaterThan(3.5);
  await expect(flush).toBeDisabled();
  await expect(f.locator('#fault-status')).toContainText('别再按冲水');
  await f.locator('#restore-toilet').click();

  await f.locator('[data-fault="valveOpen"]').click();
  await flush.click();
  for(let n=0;n<5;n++)await panel.locator('[data-step="1"]').click();
  expect(await state(page)).toMatchObject({phase:'no-water',valveOpen:false,inletOpen:false,flowActive:false,electricWatts:0});
  expect((await state(page)).tankWaterL).toBeLessThan(.1);
  await f.locator('#restore-toilet').click();

  await tabTo(page,f.locator('[data-question="1"]'));
  await page.keyboard.press('Enter');
  const choices=f.locator('[data-quiz-panel="1"] button');
  await tabTo(page,choices.first());
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(f.locator('#quiz-feedback')).toHaveAttribute('data-correct','true');
});
