import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { ElevatorReading, Floor } from '../../games/structure-explorer/elevator-circuit-model';

const basePath=process.env.STRUCTURE_BASE_URL?new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/,'/'):'/';
const directory=`${basePath}?play=structure-explorer`;
const exhibit=`${directory}&exhibit=elevator-circuit`;
const frame=(page:Page)=>page.frameLocator('[data-exhibit-frame="elevator-circuit"]');
const stage=(page:Page)=>frame(page).locator('#lift-stage');
type Demo = ElevatorReading & {
  mode:number; stepIndex:number; requestedFloor:Floor; shaftReveal:number; cameraView:string;
  selectedPart:string|null; doorsOpen:boolean; ready:boolean; brakePowered:boolean; question:number;
};
const state=(page:Page)=>stage(page).evaluate(el=>(el.ownerDocument.defaultView as unknown as {elevatorCircuitDemo:{state():Demo}}).elevatorCircuitDemo.state());

const test=base.extend<{cleanRuntime:void}>({
  cleanRuntime:[async({page,baseURL},use)=>{
    const external:string[]=[], errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
    page.on('response',response=>{if(response.status()>=400) errors.push(`${response.status()} ${response.url()}`);});
    page.on('requestfailed',request=>{if(request.failure()?.errorText!=='net::ERR_ABORTED') errors.push(`${request.failure()?.errorText} ${request.url()}`);});
    page.on('request',request=>{if(/^https?:/.test(request.url())&&new URL(request.url()).origin!==new URL(baseURL!).origin) external.push(request.url());});
    await use();
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  },{auto:true}],
});
test.beforeEach(async({},info)=>{
  test.skip(!['desktop-1440','mobile-390'].includes(info.project.name),'Design review profiles');
});

async function tabTo(page:Page,target:Locator) {
  for(let presses=0;presses<100;presses++){
    if(await target.evaluate(el=>el.ownerDocument.activeElement===el)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Could not reach the control with Tab');
}
async function ready(page:Page) {
  await expect(stage(page)).toHaveAttribute('data-three-ready','true');
  expect((await state(page)).ready).toBe(true);
}

async function checkBudget(page:Page) {
  const budget=await stage(page).evaluate(el=>{
    const canvas=el.querySelector('canvas')!;
    return {calls:Number(el.dataset.drawCalls),triangles:Number(el.dataset.triangles),ratio:canvas.width/canvas.clientWidth};
  });
  expect(budget.calls).toBeGreaterThan(0);
  expect(budget.calls).toBeLessThanOrEqual(35);
  expect(budget.triangles).toBeGreaterThan(0);
  expect(budget.triangles).toBeLessThanOrEqual(25000);
  if(page.viewportSize()!.width<=390) expect(budget.ratio).toBeLessThanOrEqual(1.75);
}

async function diagramClear(figure:Locator){
  const result=await figure.evaluate(svg=>{
    const labels=Array.from(svg.querySelectorAll<SVGTextElement>('[data-svg-caption]'));
    const obstacles=Array.from(svg.querySelectorAll<SVGGraphicsElement>('[data-svg-obstacle]'));
    const bounds=svg.getBoundingClientRect();
    let nearest=Infinity, clipped=false;
    for(const label of labels){
      const a=label.getBoundingClientRect();
      clipped ||= a.left<bounds.left||a.right>bounds.right||a.top<bounds.top||a.bottom>bounds.bottom;
      for(const obstacle of obstacles){
        const b=obstacle.getBoundingClientRect();
        const stroke=(parseFloat(getComputedStyle(obstacle).strokeWidth)||0)*(obstacle.getScreenCTM()?.a??1)/2;
        nearest=Math.min(nearest,Math.max(b.left-a.right,a.left-b.right,b.top-a.bottom,a.top-b.bottom)-stroke);
      }
    }
    return {labels:labels.length,nearest,clipped};
  });
  expect(result.labels).toBeGreaterThanOrEqual(7);
  expect(result.clipped).toBe(false);
  expect(result.nearest,'caption clearance in rendered CSS px').toBeGreaterThanOrEqual(14);
}

test('four known exhibits, poster first, ready 3D, perspectives and directory focus',async({page,context},info)=>{
  await page.goto(`${basePath}?world=my-game-world`);
  const entry=page.locator('[data-world-structure-link]');
  const touch=Boolean(info.project.use.hasTouch);
  if(touch) await entry.tap(); else {await tabTo(page,entry);await page.keyboard.press('Enter');}
  for(const id of ['pencil','house-wiring','ev-circuit','elevator-circuit']){
    await expect(page.locator(`[data-structure-exhibit="${id}"]`)).toBeVisible();
  }
  expect(await page.locator('[data-structure-exhibit]').count()).toBeGreaterThanOrEqual(4);
  const firstRow=await page.locator('[data-structure-exhibit]').evaluateAll(cards=>
    cards[0].getBoundingClientRect().top===cards[1].getBoundingClientRect().top
  );
  expect(firstRow).toBe(!touch);
  const card=page.locator('[data-structure-exhibit="elevator-circuit"]');

  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  await context.route(/\/elevator-circuit-3d(?:-[^/]+\.js|\.ts)(?:\?|$)/,async route=>{await hold;await route.continue();});
  try{
    if(touch) await card.tap(); else {await tabTo(page,card);await page.keyboard.press('Enter');}
    const poster=frame(page).locator('.stage-poster img');
    await expect(poster).toBeVisible();
    await poster.evaluate(image=>(image as HTMLImageElement).decode());
    await expect(frame(page).locator('canvas')).toHaveCount(0);
  }finally{release();}
  await ready(page);
  await expect(frame(page).locator('.stage-poster')).toBeHidden();
  const f=frame(page);
  expect((await state(page)).shaftReveal).toBe(65);
  await f.locator('#shaft-reveal').press('Home');
  expect((await state(page)).shaftReveal).toBe(0);
  await f.locator('#shaft-snap').click();
  expect((await state(page)).shaftReveal).toBe(100);
  await f.locator('[data-camera-view="machine"]').click();
  expect((await state(page)).cameraView).toBe('machine');
  await f.locator('[data-part="travelCable"]').click();
  await expect(f.locator('#part-title')).toContainText('电缆');
  await checkBudget(page);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await stage(page).evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.defaultView!.innerWidth)).toBe(true);
  await page.locator('[data-structure-directory]').click();
  await expect(page).toHaveURL(/play=structure-explorer$/);
  await expect(card).toBeFocused();
});

test('dispatch and counterweight, all safety contacts and two SVGs with clearance',async({page})=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="2"]').click();
  await f.locator('#lift-panel-2 [data-floor="4"]').click();
  expect(await state(page)).toMatchObject({carFloor:4,counterFloor:1,stepIndex:5,brakeEngaged:true,doorsOpen:true});
  await expect(f.locator('[data-step="5"]')).toHaveAttribute('aria-current','step');

  await f.locator('[data-mode="3"]').click();
  await f.locator('[data-lock="car"]').click();
  expect((await state(page)).safetyChainClosed).toBe(true);
  const chain=f.locator('#chain-diagram svg');
  await diagramClear(chain);
  for(const id of ['1f','2f','3f','4f','car','emergency']){
    const contact=f.locator(`[data-lock="${id}"]`);
    await contact.click();
    expect(await state(page)).toMatchObject({safetyChainClosed:false,brakeEngaged:true});
    await expect(f.locator('#chain-title')).toHaveText('安全继电器失电');
    await diagramClear(chain);
    await contact.click();
    expect((await state(page)).safetyChainClosed).toBe(true);
  }
  await f.locator('#governor').click();
  expect((await state(page)).openLocks).toEqual(['governor']);
  await diagramClear(chain);
  await f.locator('#governor').click();
  await f.locator('[data-diagram="brake"]').click();
  const brake=f.locator('#brake-diagram svg');
  for(const [id,title] of [['on','通电松闸'],['off','断电夹紧']]){
    await f.locator(`[data-brake="${id}"]`).click();
    expect((await state(page)).brakePowered).toBe(id==='on');
    await expect(f.locator('#brake-title')).toHaveText(title);
    await diagramClear(brake);
  }
});

test('light curtain and load block travel, loss of power freezes an actual trip, keyboard quiz',async({page},info)=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="4"]').click();
  const curtain=f.locator('#fault-curtain');
  if(info.project.use.hasTouch) await curtain.tap(); else await curtain.click();
  expect(await state(page)).toMatchObject({lightCurtainBlocked:true,carFloor:1,doorsOpen:true,canMove:false,brakeEngaged:true});
  await f.locator('#restore-lift').click();
  await f.locator('#fault-load').click();
  expect(await state(page)).toMatchObject({loadKg:920,overloaded:true,doorsOpen:true,canMove:false});
  await f.locator('#restore-lift').click();
  await f.locator('#lift-panel-4 [data-floor="4"]').click();
  await expect.poll(async()=>(await state(page)).carFloor).toBeGreaterThan(1.10);
  const enRoute=await state(page);
  expect(enRoute).toMatchObject({moving:true,direction:'up',brakeEngaged:false});
  expect(enRoute.counterFloor).toBeCloseTo(5-enRoute.carFloor,6);
  await f.locator('#fault-power').click();
  const stopped=await state(page);
  expect(stopped).toMatchObject({mainsPowerOn:false,moving:false,brakeEngaged:true,motorPowerKw:0,doorsOpen:false});
  expect(stopped.carFloor).toBeGreaterThan(1);
  expect(stopped.carFloor).toBeLessThan(4);
  await page.waitForTimeout(350);
  expect((await state(page)).carFloor).toBe(stopped.carFloor);

  const first=f.locator('[data-question="1"]');
  await tabTo(page,first);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect((await state(page)).question).toBe(2);
  const answer=f.locator('[data-quiz-panel="2"] button').first();
  await tabTo(page,answer);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(f.locator('#quiz-feedback')).toHaveAttribute('data-correct','true');
  await page.emulateMedia({reducedMotion:'reduce'});
  await f.locator('#restore-lift').click();
  expect(await state(page)).toMatchObject({mainsPowerOn:true,brakeEngaged:true,moving:false,carFloor:4});
});
