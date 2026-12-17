import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { WashingSnapshot } from '../../games/structure-explorer/washing-machine-model';

const prefix=process.env.STRUCTURE_BASE_URL?new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/,'/'):'/';
const directory=`${prefix}?play=structure-explorer`;
const exhibit=`${directory}&exhibit=washing-machine`;
const frame=(page:Page)=>page.frameLocator('[data-exhibit-frame="washing-machine"]');
const stage=(page:Page)=>frame(page).locator('#washing-stage');
type Demo=WashingSnapshot & {mode:number;cameraView:string;shellReveal:number;selectedPart:string|null;diagram:string;question:number;ready:boolean};
const state=(page:Page)=>stage(page).evaluate(el=>(el.ownerDocument.defaultView as unknown as {washingMachineDemo:{state():Demo}}).washingMachineDemo.state());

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
  expect(positions.labels).toBeGreaterThanOrEqual(4);
  expect(positions.clipped).toBe(false);
  expect(positions.minimum,'label and geometry clearance in CSS px').toBeGreaterThanOrEqual(clearance);
}


test('eight exhibits in the catalog, poster before WebGL, views, parts and return focus', async ({page, context}, info)=>{
  await page.goto(directory);
  const cards = page.locator('[data-structure-exhibit]');
  await expect.poll(()=>cards.count()).toBeGreaterThanOrEqual(8);
  const card = page.locator('[data-structure-exhibit="washing-machine"]');
  await expect(card).toBeVisible();
  if (await cards.count() === 8 && !info.project.use.hasTouch) {
    const grid = await cards.evaluateAll(elements=>{
      const boxes = elements.map(e=>e.getBoundingClientRect());
      const middle = (boxes[0].left + boxes[2].right) / 2;
      return {
        rows: [...new Set(boxes.map(b=>b.top))].map(top=>boxes.filter(b=>b.top===top).length),
        offset: Math.abs((boxes[6].left + boxes[7].right) / 2 - middle),
      };
    });
    expect(grid.rows).toEqual([3,3,2]);
    expect(grid.offset).toBeLessThan(1);
  } else if (info.project.use.hasTouch) {
    const columns = await cards.evaluateAll(elements=>[...new Set(elements.map(e=>e.getBoundingClientRect().left))]);
    expect(columns).toHaveLength(1);
  }
  let release!:()=>void;
  const hold = new Promise<void>(resolve=>{ release=resolve; });
  await context.route(/\/washing-machine-3d(?:-[^/]+\.js|\.ts)(?:\?|$)/, async route=>{
    await hold;
    await route.continue();
  });
  try {
    if (info.project.use.hasTouch) await card.tap();
    else { await tabTo(page,card); await page.keyboard.press('Enter'); }
    await expect(page).toHaveURL(exhibit);
    const poster = frame(page).locator('.stage-poster img');
    await expect(poster).toBeVisible();
    await poster.evaluate(img=>(img as HTMLImageElement).decode());
    await expect(frame(page).locator('canvas')).toHaveCount(0);
  } finally { release(); }
  await ready(page);
  const f = frame(page);
  await expect(f.locator('.stage-poster')).toBeHidden();
  expect(await state(page)).toMatchObject({cameraView:'overview',shellReveal:65,stage:'ready',drumRpm:0});
  for (const reveal of [0,30,65,100]) {
    await f.locator(`[data-reveal="${reveal}"]`).click();
    expect((await state(page)).shellReveal).toBe(reveal);
    await budget(page);
  }
  for (const [id, part] of [['drum-closeup','drum-and-lifters'],['base-pump','door-lock-and-pump'],['air-tube-side','air-tube-and-valve'],['overview','counterweight-and-springs']]) {
    await f.locator(`[data-camera-view="${id}"]`).click();
    expect((await state(page)).cameraView).toBe(id);
    await f.locator(`[data-part="${part}"]`).click();
    await expect(stage(page).locator('.discovery')).toBeVisible();
    expect(await state(page)).toMatchObject({cameraView:id,selectedPart:part});
  }
  await expect(f.locator('.wm-safety')).toContainText('别硬扳门把手');
  expect(await stage(page).evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.defaultView!.innerWidth)).toBe(true);
  await page.locator('[data-structure-directory]').click();
  await expect(page).toHaveURL(directory);
  await expect(card).toBeFocused();
});

test('warm wash, natural cycle, speed and moisture readouts, both diagrams', async ({page}, info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f = frame(page);
  await f.locator('[data-temperature="40"]').click();
  await f.locator('[data-mode="2"]').click();
  const flow = f.locator('#wm-panel-2');
  const start = flow.locator('[data-action="start"]'), step = flow.locator('[data-action="step"]');
  await start.click();
  expect(await state(page)).toMatchObject({stage:'filling',inletActive:true,drumRpm:0,washTempC:40});
  await expect(start).toBeDisabled();
  await expect(step).toBeFocused();
  for (let index=1; index<=9; index++) {
    await page.keyboard.press('Enter');
    const current = await state(page);
    if (index===1) {
      expect(current.waterLevelPct).toBeGreaterThan(0);
      expect(current.airTubePressureKpa).toBeGreaterThan(101.3);
    }
    if (index===3) expect(current).toMatchObject({stage:'washing',inletActive:false,waterLevelPct:75,powerWatts:1600,doorLocked:true,drumRpm:45});
    if (index===7) expect(current).toMatchObject({stage:'draining',pumpActive:true,drumRpm:0});
  }
  expect(await state(page)).toMatchObject({stage:'spinning',spinActive:true,drumRpm:1000,doorLocked:true});
  await expect(flow.locator('[data-reading="rpm"]')).toHaveText('1000 rpm');
  await budget(page);
  await flow.locator('[data-action="finish"]').click();
  expect(await state(page)).toMatchObject({stage:'ready',waterLevelPct:0,drumRpm:0,doorLocked:false,clothesMoisturePct:18});
  await expect(flow.locator('progress')).toHaveAttribute('value','18');
  await expect(start).toBeFocused();

  await f.locator('[data-mode="3"]').click();
  const minimum = info.project.use.hasTouch ? 14 : 24;
  await verifyDiagram(f.locator('#svg-air-pressure svg'), minimum);
  await f.locator('[data-diagram="spin"]').click();
  await verifyDiagram(f.locator('#svg-centrifugal-spin svg'), minimum);
  const arrows = await f.locator('#svg-centrifugal-spin [data-spin-arrow]').evaluateAll(groups =>
    groups.map(group => {
      const [shaft, head] = group.querySelectorAll('path');
      const rim = group.parentElement!.querySelectorAll<SVGCircleElement>('circle[r="108"]');
      const origin = shaft.getPointAtLength(0), end = shaft.getPointAtLength(shaft.getTotalLength());
      const drum = rim[origin.x < 360 ? 0 : 1];
      const rx = origin.x - drum.cx.baseVal.value, ry = origin.y - drum.cy.baseVal.value;
      const dx = end.x - origin.x, dy = end.y - origin.y;
      // In SVG, Y increases downwards. A clockwise tangent is (-ry, rx).
      const length = Math.hypot(dx,dy);
      const tip = head.getPointAtLength(head.getTotalLength()/3);
      return {
        kind: group.getAttribute('data-spin-arrow'),
        clockwise: rx*dy - ry*dx > 0,
        forward: (tip.x-end.x)*dx + (tip.y-end.y)*dy > 0,
        radial: (rx*dx + ry*dy)/length,
        offset: Math.hypot(rx,ry)-drum.r.baseVal.value,
      };
    }));
  expect(arrows.map(a=>a.kind)).toEqual(['drum','drum','water','water']);
  for (const arrow of arrows) {
    expect(arrow.clockwise && arrow.forward).toBe(true);
    if (arrow.kind === 'water') {
      expect(arrow.radial).toBeCloseTo(0, 5);
      expect(arrow.offset).toBeCloseTo(0, 5);
    }
  }
});

test('faults protect water and speed, power-off keeps the safety lock, keyboard quiz', async ({page}, info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f = frame(page);
  await f.locator('[data-mode="4"]').click();
  const fault = f.locator('[data-fault="door-locked-hold"]');
  if (info.project.use.hasTouch) await fault.tap(); else await fault.click();
  expect(await state(page)).toMatchObject({stage:'door-locked-hold',doorLocked:true});
  expect((await state(page)).waterLevelPct).toBeGreaterThan(8);

  const power = f.locator('[data-power]');
  await power.click();
  expect(await state(page)).toMatchObject({stage:'power-off',doorLocked:true,drumRpm:0,powerWatts:0,flowActive:false});
  const restore = f.locator('[data-action="restore"]');
  await restore.click();

  await f.locator('[data-fault="drain-blocked"]').click();
  expect(await state(page)).toMatchObject({stage:'drain-blocked',drainClear:false,doorLocked:true,drumRpm:0,spinActive:false});
  expect((await state(page)).waterLevelPct).toBeGreaterThan(8);

  await f.locator('[data-fault="imbalance-limit"]').click();
  expect(await state(page)).toMatchObject({stage:'imbalance-limit',balancedLoad:false,drumRpm:90,doorLocked:true,spinActive:false});
  await budget(page);

  await f.locator('[data-fault="no-water"]').click();
  expect(await state(page)).toMatchObject({stage:'no-water',tapOpen:false,waterLevelPct:0,inletActive:false,drumRpm:0});
  await restore.click();
  expect(await state(page)).toMatchObject({stage:'ready',powerPlugged:true,tapOpen:true,drainClear:true,balancedLoad:true});
  await tabTo(page,f.locator('[data-question="1"]'));
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  const answers = f.locator('[data-quiz-panel="3"] button');
  await tabTo(page,answers.first());
  const answerIndex = await answers.evaluateAll(elements=>elements.findIndex(element=>element.dataset.answer==='safety-lock'));
  expect(answerIndex).toBeGreaterThanOrEqual(0);
  for (let index=0; index<answerIndex; index++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(f.locator('#quiz-feedback')).toHaveAttribute('data-correct','true');
});
