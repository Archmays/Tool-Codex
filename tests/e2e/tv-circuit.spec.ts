import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { TvSnapshot } from '../../games/structure-explorer/tv-circuit-model';

const prefix=process.env.STRUCTURE_BASE_URL?new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/,'/'):'/';
const directory=`${prefix}?play=structure-explorer`;
const exhibit=`${directory}&exhibit=tv-circuit`;
const frame=(page:Page)=>page.frameLocator('[data-exhibit-frame="tv-circuit"]');
const stage=(page:Page)=>frame(page).locator('#tv-stage');
type Demo=TvSnapshot & {mode:number;cameraView:string;shellReveal:number;selectedPart:string|null;diagram:string;question:number;ready:boolean};
const state=(page:Page)=>stage(page).evaluate(el=>(el.ownerDocument.defaultView as unknown as {tvCircuitDemo:{state():Demo}}).tvCircuitDemo.state());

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
  expect(positions.labels).toBeGreaterThanOrEqual(7);
  expect(positions.clipped).toBe(false);
  expect(positions.minimum,'label and geometry clearance in CSS px').toBeGreaterThanOrEqual(clearance);
}

test('five exhibits, rear poster first, four shell levels, parts and return focus',async({page,context},info)=>{
  await page.goto(`${prefix}?world=my-game-world`);
  const entry=page.locator('[data-world-structure-link]');
  const touch=Boolean(info.project.use.hasTouch);
  if(touch) await entry.tap();else {await tabTo(page,entry);await page.keyboard.press('Enter');}
  const cards=page.locator('[data-structure-exhibit]');
  for(const id of ['pencil','house-wiring','ev-circuit','elevator-circuit','tv-circuit']){
    await expect(page.locator(`[data-structure-exhibit="${id}"]`)).toBeVisible();
  }
  expect(await cards.count()).toBeGreaterThanOrEqual(5);
  const rows=await cards.evaluateAll(cards=>{
    const counts=new Map<number,number>();
    for(const card of cards.slice(0,5)){
      const y=card.getBoundingClientRect().top;
      counts.set(y,(counts.get(y)??0)+1);
    }
    return [...counts.values()];
  });
  expect(rows).toEqual(touch?[1,1,1,1,1]:[3,2]);
  const card=page.locator('[data-structure-exhibit="tv-circuit"]');
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  await context.route(/\/tv-circuit-3d(?:-[^/]+\.js|\.ts)(?:\?|$)/,async route=>{await hold;await route.continue();});
  try{
    if(touch) await card.tap();else {await tabTo(page,card);await page.keyboard.press('Enter');}
    const poster=frame(page).locator('.stage-poster img');
    await expect(poster).toBeVisible();
    await poster.evaluate(img=>(img as HTMLImageElement).decode());
    await expect(frame(page).locator('canvas')).toHaveCount(0);
  }finally{release();}
  await ready(page);
  await expect(frame(page).locator('.stage-poster')).toBeHidden();
  const f=frame(page);
  expect(await state(page)).toMatchObject({cameraView:'overview',shellReveal:65,screenState:'normal-picture'});
  for(const amount of [0,30,65,100]){
    await f.locator(`[data-reveal="${amount}"]`).click();
    expect((await state(page)).shellReveal).toBe(amount);
  }
  await f.locator('[data-camera-view="psu-closeup"]').click();
  await f.locator('[data-part="psu-board"]').click();
  await expect(f.locator('#part-title')).toHaveText('电源板');
  await expect(f.locator('#tv-panel-1 .tv-safety')).toContainText('高压电容');
  await budget(page);
  expect(await stage(page).evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.defaultView!.innerWidth)).toBe(true);
  await page.locator('[data-structure-directory]').click();
  await expect(page).toHaveURL(/play=structure-explorer$/);
  await expect(card).toBeFocused();
});

test('RGB shutters, speaker vibration, standby and fuse, label clearances and current paths',async({page},info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="2"]').click();
  await expect(stage(page).locator('.gesture-guide')).toHaveText(
    info.project.use.hasTouch ? '单指转动 · 双指缩放' : '拖动旋转 · 滚轮缩放');
  expect((await state(page)).cameraView).toBe('front-screen');
  await f.locator('[data-preset="white"]').click();
  expect(await state(page)).toMatchObject({red:100,green:100,blue:100,rgbMix:{cssColor:'rgb(255, 255, 255)'}});
  await f.locator('#red').press('Home');
  expect(await state(page)).toMatchObject({red:0,rgbMix:{cssColor:'rgb(0, 255, 255)'}});
  await expect(f.locator('#pixel-diagram svg')).toContainText('红 0%');
  await f.locator('#volume').press('End');
  const loud=(await state(page)).powerWatts;
  await f.locator('[data-mute]').click();
  expect((await state(page)).audioActive).toBe(false);
  expect((await state(page)).powerWatts).toBeLessThan(loud);
  await f.locator('[data-mute]').click();
  await f.locator('[data-listen]').filter({visible:true}).click();
  await budget(page);

  await f.locator('[data-mode="3"]').click();
  const power=f.locator('#power-diagram svg'), minimum=info.project.use.hasTouch?14:24;
  await verifyDiagram(power,minimum);
  const standby=f.locator('#power-panel [data-power]');
  await standby.click();
  expect(await state(page)).toMatchObject({screenState:'standby',powerWatts:.5,rail5vActive:true,rail12vActive:false});
  await verifyDiagram(power,minimum);
  await f.locator('#fuse-switch').click();
  expect(await state(page)).toMatchObject({fuseIntact:false,screenState:'off-no-power',powerWatts:0});
  await verifyDiagram(power,minimum);
  await f.locator('#fuse-switch').click();
  await standby.click();
  await f.locator('[data-diagram="lcd"]').click();
  await verifyDiagram(f.locator('#lcd-diagram svg'),minimum);
});

test('unplug combinations, same-state readouts, reconnect and keyboard reasoning',async({page},info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="4"]').click();
  await expect(stage(page).locator('.gesture-guide')).toHaveText(
    info.project.use.hasTouch ? '单指转动 · 双指缩放' : '拖动旋转 · 滚轮缩放');
  const backlight=f.locator('[data-fault="backlightCableConnected"]');
  if(info.project.use.hasTouch) await backlight.tap(); else await backlight.click();
  expect(await state(page)).toMatchObject({screenState:'dark-image-no-backlight',tconSignalActive:true,audioActive:true});
  await expect(f.locator('#fault-feedback')).toContainText('黑屏但有声');
  await backlight.click();
  const tcon=f.locator('[data-fault="tconCableConnected"]');
  await tcon.click();
  expect(await state(page)).toMatchObject({screenState:'white-glow-no-image',railBacklightActive:true,audioActive:true});
  await backlight.click();
  expect(await state(page)).toMatchObject({screenState:'dark-image-no-backlight',tconSignalActive:false,railBacklightActive:false});
  await f.locator('#restore-tv').click();
  await f.locator('[data-fault="speakerCableConnected"]').click();
  expect(await state(page)).toMatchObject({screenState:'normal-picture',audioActive:false});
  await f.locator('[data-fault="wallPlugged"]').click();
  expect(await state(page)).toMatchObject({screenState:'off-no-power',rail220vActive:false,audioActive:false,powerWatts:0});
  await expect(f.locator('#tv-panel-4 [data-reading="lamp"]')).toHaveText('熄灭');
  await f.locator('#restore-tv').click();
  expect(await state(page)).toMatchObject({screenState:'normal-picture',audioActive:true,rail220vActive:true});

  await tabTo(page,f.locator('[data-question="1"]'));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect((await state(page)).question).toBe(2);
  await tabTo(page,f.locator('[data-quiz-panel="2"] button').first());
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(f.locator('#quiz-feedback')).toHaveAttribute('data-correct','true');
});
