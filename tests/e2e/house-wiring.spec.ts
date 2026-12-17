import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { CircuitSnapshot } from '../../games/structure-explorer/house-wiring-model';

const path = process.env.STRUCTURE_BASE_URL ? new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/, '/') : '/';
const directory = `${path}?play=structure-explorer`;
const house = `${directory}&exhibit=house-wiring`;
const frame = (page: Page) => page.frameLocator('[data-exhibit-frame="house-wiring"]');
const stage = (page: Page) => frame(page).locator('#wiring-stage');
type Demo = {
  mode: number; wallReveal: number; cameraView: string; circuit: CircuitSnapshot; ready: boolean;
  selectedPart: string | null; labChallenge: number; peConnected: boolean; socketPowered: boolean;
};
const state = (page: Page) => stage(page).evaluate(() => (window as unknown as {houseWiringDemo: {state(): Demo}}).houseWiringDemo.state());
const test = base.extend<{cleanRuntime:void}>({
  cleanRuntime: [async ({page,baseURL},use) => {
    const errors: string[] = [], external: string[] = [];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error') errors.push(message.text());});
    page.on('response',response=>{if(response.status()>=400) errors.push(`${response.status()} ${response.url()}`);});
    page.on('requestfailed',request=>{if(request.failure()?.errorText!=='net::ERR_ABORTED') errors.push(`${request.failure()?.errorText} ${request.url()}`);});
    page.on('request',request=>{if(/^https?:/.test(request.url()) && new URL(request.url()).origin!==new URL(baseURL!).origin) external.push(request.url());});
    await use();
    expect(errors,'Runtime and network errors').toEqual([]);
    expect(external,'External requests').toEqual([]);
  },{auto:true}],
});
test.beforeEach(async ({},info)=>{
  test.skip(!['desktop-1440','mobile-390'].includes(info.project.name),'Design review profiles');
});

async function tabTo(page: Page,target: Locator) {
  for(let i=0;i<80;i++) {
    if(await target.evaluate(el=>el.ownerDocument.activeElement===el)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Target cannot be reached by Tab');
}
async function openMode(page: Page,mode: number) {
  await frame(page).locator(`[data-w-mode="${mode}"]`).click();
  expect((await state(page)).mode).toBe(mode);
}
async function ready(page: Page) {
  await expect(stage(page)).toHaveAttribute('data-three-ready','true');
  expect((await state(page)).ready).toBe(true);
}

test('directory, immediate poster, released 3D, perspective and focus restoration',async ({page,context},info)=>{
  await page.goto(`${path}?world=my-game-world`);
  const entry = page.locator('[data-world-structure-link]');
  if(info.project.use.hasTouch) await entry.tap();
  else {await tabTo(page,entry); await page.keyboard.press('Enter');}
  const card=page.locator('[data-structure-exhibit="house-wiring"]');
  await expect(card).toBeVisible();
  await expect(page.locator('[data-structure-pencil]')).toBeVisible();
  expect(await page.locator('[data-structure-exhibit]').count()).toBeGreaterThanOrEqual(2);
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  const chunk=/\/house-wiring-3d(?:-[^/]+\.js|\.ts)(?:\?|$)/;
  await context.route(chunk,async route=>{await hold; await route.continue();});
  try {
    if(info.project.use.hasTouch) await card.tap();
    else {await tabTo(page,card); await page.keyboard.press('Enter');}
    const poster=frame(page).locator('.stage-poster img');
    await expect(poster).toBeVisible();
    await poster.evaluate(image=>(image as HTMLImageElement).decode());
    await expect(frame(page).locator('canvas')).toHaveCount(0);
  }finally{release();}
  await ready(page);
  await expect(frame(page).locator('.stage-poster')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await stage(page).evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.defaultView!.innerWidth)).toBe(true);
  const f=frame(page);
  expect((await state(page)).wallReveal).toBe(65);
  await f.locator('#wall-reveal').press('Home');
  expect((await state(page)).wallReveal).toBe(0);
  await f.locator('#wall-snap').click();
  expect((await state(page)).wallReveal).toBe(100);
  await f.locator('[data-camera-view="breakers"]').click();
  expect((await state(page)).cameraView).toBe('breakers');
  const geometry=await stage(page).evaluate(el=>({calls:Number(el.dataset.drawCalls),triangles:Number(el.dataset.triangles)}));
  expect(geometry.calls).toBeGreaterThan(0);
  expect(geometry.calls).toBeLessThanOrEqual(38);
  expect(geometry.triangles).toBeLessThanOrEqual(25000);
  await page.locator('[data-structure-directory]').click();
  await expect(page).toHaveURL(new RegExp('play=structure-explorer$'));
  await expect(card).toBeFocused();
});

test('parallel lighting, overload, neutral and protective-earth experiment',async ({page})=>{
  await page.goto(house);
  await ready(page);
  const f=frame(page);
  const light=f.locator('.w-quick [data-action="livingLight"]');
  await light.click();
  expect((await state(page)).circuit.powered.livingLight).toBe(false);
  await light.click();
  expect((await state(page)).circuit.powered.livingLight).toBe(true);
  await openMode(page,3);
  await expect(f.locator('.w-quick')).toBeHidden();
  await expect(f.locator('.w-board')).toBeVisible();
  const overload=f.locator('#overload-experiment');
  for(const id of ['kettle','microwave']) await overload.locator(`[data-action="${id}"]`).click();
  expect((await state(page)).circuit.kitchenAmps).toBeCloseTo(3200/220);
  expect((await state(page)).circuit.breakerStates.kitchen).toBe('on');
  await overload.locator('[data-action="oven"]').click();
  expect((await state(page)).circuit.breakerStates.kitchen).toBe('tripped');
  await expect(f.locator('.w-board [data-breaker-indicator="kitchen"]')).toHaveAttribute('data-breaker-state','tripped');
  expect((await state(page)).circuit.powered.livingLight).toBe(true);
  await expect(f.locator('#overload-feedback')).toContainText('客厅顶灯还亮着');
  await overload.locator('[data-action="kitchen"]').click();
  expect((await state(page)).circuit.breakerStates.kitchen).toBe('tripped');
  await overload.locator('[data-action="oven"]').click();
  await overload.locator('[data-action="kitchen"]').click();
  expect((await state(page)).circuit.breakerStates.kitchen).toBe('on');
  await f.locator('[data-experiment="leakage"]').click();
  await f.locator('#leakage-experiment [data-action="washer"]').click();
  await f.locator('#simulate-leak').click();
  const tripped=(await state(page)).circuit;
  expect(tripped.breakerStates.bath).toBe('tripped');
  expect(tripped.leakAmps).toBeCloseTo(.05);
  expect(tripped.bathLineAmps-tripped.bathNeutralAmps).toBeCloseTo(.05);
  await expect(f.locator('#leak-earth')).toHaveText('50 mA');
  await f.locator('#repair-leak').click();
  expect((await state(page)).circuit.breakerStates.bath).toBe('on');
  expect((await state(page)).circuit.leakAmps).toBe(0);
});

test('protective contact first, dual switch, and keyboard wiring practice',async ({page})=>{
  await page.goto(house);
  const f=frame(page);
  await ready(page);
  await openMode(page,2);
  await expect(f.locator('#socket-contacts text')).toHaveText(['PE','N','L']);
  await f.locator('#socket-cover').click();
  await f.locator('#socket-step').click();
  expect(await state(page)).toMatchObject({peConnected:true,socketPowered:false});
  await f.locator('#socket-insertion').press('End');
  expect(await state(page)).toMatchObject({peConnected:true,socketPowered:true});
  await f.locator('[data-closeup="twoway"]').click();
  await f.locator('#switch-cover').click();
  const wasOn=(await state(page)).circuit.powered.bedroomLight;
  for(const id of ['bedroomA','bedroomB']) {
    const previous=(await state(page)).circuit.powered.bedroomLight;
    await f.locator(`#w-twoway [data-action="${id}"]`).click();
    expect((await state(page)).circuit.powered.bedroomLight).toBe(!previous);
  }
  expect((await state(page)).circuit.powered.bedroomLight).toBe(wasOn);

  const selectedMode=f.locator('[data-w-mode="2"]');
  await tabTo(page,selectedMode);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  expect((await state(page)).mode).toBe(4);
  await expect(f.locator('[data-lab-panel="1"] h3')).toHaveText(['1. 接通电源','2. 开关位置']);
  const connect=f.locator('[data-lab-choice="connection"][data-value="closed"]');
  await tabTo(page,connect);
  await page.keyboard.press('Enter');
  const chooseL=f.locator('[data-lab-choice="switchLine"][data-value="L"]');
  await tabTo(page,chooseL);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(f.locator('#lab-diagram')).toHaveAttribute('data-lab-status','hazard');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(f.locator('#lab-diagram')).toHaveAttribute('data-lab-status','pass');
  await f.locator('[data-challenge="2"]').click();
  await expect(f.locator('[data-lab-panel="2"] h3')).toHaveText(['1. 两灯接法','2. 试扳开关']);
});
