import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { FridgeSnapshot } from '../../games/structure-explorer/fridge-cooling-model';

const prefix=process.env.STRUCTURE_BASE_URL?new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/,'/'):'/';
const directory=`${prefix}?play=structure-explorer`;
const exhibit=`${directory}&exhibit=fridge-cooling`;
const frame=(page:Page)=>page.frameLocator('[data-exhibit-frame="fridge-cooling"]');
const stage=(page:Page)=>frame(page).locator('#fridge-stage');
type Demo=FridgeSnapshot & {mode:number;cameraView:string;shellReveal:number;selectedPart:string|null;diagram:string;question:number;ready:boolean};
const state=(page:Page)=>stage(page).evaluate(el=>(el.ownerDocument.defaultView as unknown as {fridgeCoolingDemo:{state():Demo}}).fridgeCoolingDemo.state());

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
  expect(positions.labels).toBeGreaterThanOrEqual(6);
  expect(positions.clipped).toBe(false);
  expect(positions.minimum,'label and geometry clearance in CSS px').toBeGreaterThanOrEqual(clearance);
}

test('six exhibits, three columns, poster first, perspectives and focus on return',async({page,context},info)=>{
  await page.goto(`${prefix}?world=my-game-world`);
  const entry=page.locator('[data-world-structure-link]');
  const touch=Boolean(info.project.use.hasTouch);
  if(touch) await entry.tap();else {await tabTo(page,entry);await page.keyboard.press('Enter');}
  const cards=page.locator('[data-structure-exhibit]');
  for(const id of ['pencil','house-wiring','ev-circuit','elevator-circuit','tv-circuit','fridge-cooling'])
    await expect(page.locator(`[data-structure-exhibit="${id}"]`)).toBeVisible();
  expect(await cards.count()).toBeGreaterThanOrEqual(6);
  const rows=await cards.evaluateAll(cards=>{
    const counts=new Map<number,number>();
    for(const card of cards.slice(0,6)){
      const y=card.getBoundingClientRect().top;
      counts.set(y,(counts.get(y)??0)+1);
    }
    return [...counts.values()];
  });
  expect(rows).toEqual(touch?[1,1,1,1,1,1]:[3,3]);
  const card=page.locator('[data-structure-exhibit="fridge-cooling"]');
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  await context.route(/\/fridge-cooling-3d(?:-[^/]+\.js|\.ts)(?:\?|$)/,async route=>{await hold;await route.continue();});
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
  expect(await state(page)).toMatchObject({cameraView:'overview',shellReveal:65,operatingState:'normal-cooling'});
  for(const amount of [0,30,65,100]){
    await f.locator(`[data-reveal="${amount}"]`).click();
    expect((await state(page)).shellReveal).toBe(amount);
  }
  await f.locator('[data-camera-view="compressor-closeup"]').click();
  await f.locator('[data-part="compressor-unit"]').click();
  await expect(f.locator('#part-title')).toHaveText('底部压缩机');
  await expect(f.locator('.fr-safety')).toContainText('可燃制冷剂');
  await budget(page);
  expect(await stage(page).evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.defaultView!.innerWidth)).toBe(true);
  await page.locator('[data-structure-directory]').click();
  await expect(page).toHaveURL(/play=structure-explorer$/);
  await expect(card).toBeFocused();
});

test('ten-minute steps, standby and soup, energy ledger and label clearance',async({page},info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  const initial=await state(page);
  await f.locator('[data-mode="2"]').click();
  expect((await state(page)).cameraView).toBe('interior-feel');
  const advance=f.locator('#fr-panel-2 [data-step]');
  await advance.click();
  expect((await state(page)).fridgeTempC).toBeLessThan(initial.fridgeTempC);
  await advance.click();
  expect(await state(page)).toMatchObject({operatingState:'standby-reached',powerWatts:4,coolingActive:false});
  await f.locator('[data-level="3"]').click();
  expect((await state(page)).targetLevel).toBe(3);
  await f.locator('#soup-toggle').click();
  const soup=await state(page);
  expect(soup).toMatchObject({warmSoupLoaded:true,operatingState:'heavy-heat-load',powerWatts:145});
  expect(soup.heatMovedW+soup.compressorWorkW).toBe(soup.rearRejectedW);
  await budget(page);

  await f.locator('[data-mode="3"]').click();
  const minimum=info.project.use.hasTouch?14:24;
  const cycle=f.locator('#svg-cycle svg'), ledger=f.locator('#svg-heat-ledger svg');
  await verifyDiagram(cycle,minimum);
  await f.locator('[data-diagram="ledger"]').click();
  await verifyDiagram(ledger,minimum);
  await expect(f.locator('#ledger-status')).toContainText(`${soup.rearRejectedW} W`);
  await f.locator('#ledger-panel [data-schematic-power]').click();
  expect(await state(page)).toMatchObject({powerWatts:0,heatMovedW:0,rearRejectedW:0});
  await verifyDiagram(ledger,minimum);
  await f.locator('[data-diagram="cycle"]').click();
  await expect(cycle.locator('path[stroke-dasharray]').first()).toHaveAttribute('stroke-dasharray','8 8');
  await verifyDiagram(cycle,minimum);
});

test('door, blocked rear and unpowered warming, restoration and keyboard quiz',async({page},info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  const initial=await state(page);
  await f.locator('[data-mode="4"]').click();
  const door=f.locator('[data-fault="doorClosed"]');
  if(info.project.use.hasTouch) await door.tap(); else await door.click();
  expect(await state(page)).toMatchObject({doorClosed:false,operatingState:'door-open-leak'});
  await door.click();
  await f.locator('[data-fault="rearClear"]').click();
  const blocked=await state(page);
  expect(blocked).toMatchObject({rearClear:false,cameraView:'rear-coil',operatingState:'rear-blocked-overheat'});
  expect(blocked.rearCoilTempC).toBeGreaterThan(initial.rearCoilTempC);
  expect(blocked.heatMovedW).toBeLessThan(initial.heatMovedW);
  await f.locator('[data-fault="plugged"]').click();
  const cut=await state(page);
  expect(cut).toMatchObject({coolingActive:false,powerWatts:0,rearRejectedW:0,operatingState:'power-off-warming'});
  await f.locator('#fr-panel-4 [data-step]').click();
  expect((await state(page)).fridgeTempC).toBeGreaterThan(cut.fridgeTempC);
  await f.locator('#restore-fridge').click();
  expect(await state(page)).toMatchObject({plugged:true,rearClear:true,doorClosed:true,operatingState:'normal-cooling'});

  await tabTo(page,f.locator('[data-question="1"]'));
  await page.keyboard.press('Enter');
  const options=f.locator('[data-quiz-panel="1"] button');
  await tabTo(page,options.first());
  const correct=await options.evaluateAll(nodes=>nodes.findIndex(node=>(node as HTMLElement).dataset.answer==='adds-heat'));
  expect(correct).toBeGreaterThanOrEqual(0);
  for(let i=0;i<correct;i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(f.locator('#quiz-feedback')).toHaveAttribute('data-correct','true');
});
