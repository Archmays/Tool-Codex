import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { CameraSnapshot } from '../../games/structure-explorer/camera-optics-model';

const prefix=process.env.STRUCTURE_BASE_URL?new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/,'/'):'/';
const directory=`${prefix}?play=structure-explorer`;
const exhibit=`${directory}&exhibit=camera-optics`;
const frame=(page:Page)=>page.frameLocator('[data-exhibit-frame="camera-optics"]');
const stage=(page:Page)=>frame(page).locator('#camera-stage');
type Demo=CameraSnapshot & {mode:number;cameraView:string;shellReveal:number;selectedPart:string|null;diagram:string;question:number;ready:boolean};
const state=(page:Page)=>stage(page).evaluate(el=>(el.ownerDocument.defaultView as unknown as {cameraOpticsDemo:{state():Demo}}).cameraOpticsDemo.state());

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



test('nine catalog entries, poster first, all views and focus return',async({page,context},info)=>{
  await page.goto(directory);
  const cards=page.locator('[data-structure-exhibit]');
  await expect.poll(()=>cards.count()).toBeGreaterThanOrEqual(9);
  const card=page.locator('[data-structure-exhibit="camera-optics"]');
  const mobile=Boolean(info.project.use.hasTouch);
  if(await cards.count()===9){
    const rows=await cards.evaluateAll(elements=>{
      const tops=elements.map(e=>e.getBoundingClientRect().top);
      return [...new Set(tops)].map(top=>tops.filter(value=>value===top).length);
    });
    expect(rows).toEqual(mobile?Array(9).fill(1):[3,3,3]);
  }
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  await context.route(/\/camera-optics-3d(?:-[^/]+\.js|\.ts)(?:\?|$)/,async route=>{await hold;await route.continue();});
  try{
    if(mobile) await card.tap();
    else{await tabTo(page,card);await page.keyboard.press('Enter');}
    await expect(page).toHaveURL(exhibit);
    const poster=frame(page).locator('.stage-poster img');
    await expect(poster).toBeVisible();
    await poster.evaluate(img=>(img as HTMLImageElement).decode());
    await expect(frame(page).locator('#camera-stage canvas')).toHaveCount(0);
  }finally{release();}
  await ready(page);
  const f=frame(page);
  await expect(f.locator('.stage-poster')).toBeHidden();
  expect(await state(page)).toMatchObject({cameraView:'overview',shellReveal:65,isInFocus:true,imageInvertedOnSensor:true});
  for(const reveal of [0,30,65,100]){
    await f.locator(`[data-reveal="${reveal}"]`).click();
    expect((await state(page)).shellReveal).toBe(reveal);
    await budget(page);
  }
  for(const [cameraView,selectedPart] of [['overview','convex-lens-group'],['lens-cutaway','aperture-iris'],['sensor-closeup','shutter-and-cmos'],['back-screen','screen-and-processor']]){
    await f.locator(`[data-view="${cameraView}"]`).click();
    expect((await state(page)).cameraView).toBe(cameraView);
    await f.locator(`[data-part="${selectedPart}"]`).click();
    expect(await state(page)).toMatchObject({cameraView:selectedPart==='convex-lens-group'?'lens-cutaway':cameraView,selectedPart});
  }
  await expect(f.locator('.cam-safety')).toContainText('不能透过相机镜头或放大镜看太阳');
  expect(await stage(page).evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.defaultView!.innerWidth)).toBe(true);
  await page.locator('[data-structure-directory]').click();
  await expect(page).toHaveURL(directory);
  await expect(card).toBeFocused();
});

async function photoPair(panel:Locator){
  return panel.locator('[data-photo]').evaluateAll(elements=>{
    const [sensor,screen]=elements as HTMLCanvasElement[];
    const {width,height}=screen;
    const a=sensor.getContext('2d')!.getImageData(0,0,width,height).data;
    const b=screen.getContext('2d')!.getImageData(0,0,width,height).data;
    let turned=0, direct=0, span=0;
    for(let y=12;y<height-12;y+=7){
      for(let x=12;x<width-12;x+=7){
        const i=(y*width+x)*4;
        const mirror=((height-1-y)*width+(width-1-x))*4;
        for(let channel=0;channel<3;channel++){
          turned+=Math.abs(a[i+channel]-b[mirror+channel]);
          direct+=Math.abs(a[i+channel]-b[i+channel]);
          span+=Math.abs(b[i+channel]-b[channel]);
        }
      }
    }
    return {turned,direct,span,blur:screen.dataset.blur,motion:screen.dataset.motion,exposure:screen.dataset.exposure};
  });
}

test('focus and exposure controls change the live 180° pair, shutters freeze motion, diagrams have clearance',async({page},info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="2"]').click();
  const panel=f.locator('#cam-panel-2');
  const pair=await photoPair(panel);
  expect(pair.direct).toBeGreaterThan(10000);
  expect(pair.turned).toBeLessThan(pair.direct*.1);
  expect(pair.blur).toBe('0');
  const distance=panel.locator('[data-range="distance"]');
  await tabTo(page,distance);
  await page.keyboard.press('Home');
  expect(await state(page)).toMatchObject({subjectDistanceCm:35,isInFocus:false});
  expect(Number((await photoPair(panel)).blur)).toBeGreaterThan(5);
  const focus=panel.locator('[data-range="focus"]');
  await page.keyboard.press('Tab');
  await expect(focus).toBeFocused();
  await page.keyboard.press('End');
  expect((await state(page)).lensOffsetMm).toBe(18);
  await panel.locator('[data-action="focus"]').click();
  expect(await state(page)).toMatchObject({isInFocus:true});
  expect((await state(page)).lensOffsetMm).toBeCloseTo(8.33,2);

  await panel.locator('[data-aperture="2"]').click();
  await panel.locator('[data-shutter="15"]').click();
  await panel.locator('[data-toggle="subjectMoving"]').click();
  expect(await state(page)).toMatchObject({exposureStatus:'overexposed',subjectMoving:true});
  expect(Number((await photoPair(panel)).motion)).toBeGreaterThanOrEqual(10);
  await panel.locator('[data-shutter="1000"]').click();
  expect(await state(page)).toMatchObject({motionBlurPx:0,exposureStatus:'balanced'});
  expect((await photoPair(panel)).motion).toBe('0');
  await panel.locator('[data-action="capture"]').click();
  expect((await state(page)).lastCapture).toMatchObject({number:1,isInFocus:true,motionBlurPx:0});
  await expect(panel.locator('#photo-status')).toHaveAttribute('data-capture','1');
  await budget(page);

  await f.locator('[data-mode="3"]').click();
  const gap=info.project.use.hasTouch?14:24;
  await verifyDiagram(f.locator('#svg-lens-inversion svg'),gap);
  await f.locator('[data-diagram="bayer"]').click();
  await verifyDiagram(f.locator('#svg-bayer-cmos svg'),gap);
});

test('cap and curtain block the image, defocus and dim states are distinct, keyboard quiz',async({page},info)=>{
  await page.goto(exhibit);
  await ready(page);
  const f=frame(page);
  await f.locator('[data-mode="4"]').click();
  const panel=f.locator('#cam-panel-4'), cap=panel.locator('[data-fault="lens-cap"]');
  if(info.project.use.hasTouch) await cap.tap(); else await cap.click();
  expect(await state(page)).toMatchObject({exposureStatus:'cap-dark',sensorLightPct:0,lightPathActive:false});
  expect(await photoPair(panel)).toMatchObject({span:0,exposure:'cap-dark'});
  await panel.locator('[data-fault="defocus"]').click();
  expect(await state(page)).toMatchObject({cameraView:'lens-cutaway',isInFocus:false,lightPathActive:true});
  expect(Number((await photoPair(panel)).blur)).toBeGreaterThan(5);
  await panel.locator('[data-fault="motion-blur"]').click();
  expect(Number((await photoPair(panel)).motion)).toBeGreaterThanOrEqual(10);
  await panel.locator('[data-action="freeze"]').click();
  expect(await state(page)).toMatchObject({motionBlurPx:0,subjectMoving:true});
  await panel.locator('[data-fault="underexposed"]').click();
  expect(await state(page)).toMatchObject({exposureStatus:'underexposed',lightPathActive:true});
  expect((await photoPair(panel)).span).toBeGreaterThan(0);
  await panel.locator('[data-toggle="shutterStuck"]').click();
  expect(await state(page)).toMatchObject({exposureStatus:'shutter-stuck',sensorLightPct:0});
  expect((await photoPair(panel)).span).toBe(0);
  await panel.locator('[data-action="restore"]').click();
  expect(await state(page)).toMatchObject({exposureStatus:'balanced',isInFocus:true,subjectMoving:false});
  await tabTo(page,f.locator('[data-question="1"]'));
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  const answers=f.locator('[data-quiz-panel="3"] button');
  await tabTo(page,answers.first());
  const index=await answers.evaluateAll(elements=>elements.findIndex(node=>node.dataset.answer==='bayer-filter'));
  expect(index).toBeGreaterThanOrEqual(0);
  for(let n=0;n<index;n++)await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(f.locator('#quiz-feedback')).toHaveAttribute('data-correct','true');
});
