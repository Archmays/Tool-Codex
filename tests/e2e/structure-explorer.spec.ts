import { test as base, expect, type Page, type Locator } from '@playwright/test';

type StructureState = { rotation: [number, number]; pan: [number, number]; scale: number; selected: string | null; gesturing: boolean; ready: boolean; view: string; exploded: boolean; explodeAmount: number; inspecting: boolean; contextLost: boolean };
type DemoState = { mode: number; open: number; pos: number; auto: boolean; marks: number[]; crumbs: number; pressure: number; grade: string; zoom: number; view: string; part: string; processStep: number; structure: StructureState };
// Preserve a Pages subdirectory when an explicitly requested remote base is used.
const basePath = process.env.STRUCTURE_BASE_URL ? new URL(process.env.STRUCTURE_BASE_URL).pathname.replace(/\/?$/, '/') : '/';
const expectedCommit = process.env.STRUCTURE_EXPECTED_COMMIT?.toLowerCase();
const directory = `${basePath}?play=structure-explorer`;
const pencil = `${directory}&exhibit=pencil`;
const frame = (page: Page) => page.frameLocator('[data-pencil-frame]');
const stage = (page: Page) => frame(page).locator('#stage');
async function state(page: Page): Promise<DemoState> {
  return stage(page).evaluate(() => (window as unknown as { pencilDemo: { state(): DemoState } }).pencilDemo.state());
}
const ink = (s: DemoState) => s.marks.reduce((sum, value) => sum + value, 0);
const parts = ['wood-upper', 'wood-lower', 'core', 'paint-upper', 'paint-lower', 'tip', 'seam'];
async function ready3d(page: Page) {
  await expect(frame(page).locator('canvas#pencil-3d')).toBeVisible({timeout:15000});
  await expect.poll(async () => (await state(page)).structure.ready).toBe(true);
  expect((await state(page)).structure.contextLost).toBe(false);
  if (expectedCommit) {
    await expect(page.locator('html'), 'Parent page must serve the expected commit').toHaveAttribute('data-build-commit', expectedCommit);
    await expect(frame(page).locator('html'), 'Pencil iframe must serve the same expected commit').toHaveAttribute('data-build-commit', expectedCommit);
  }
}
async function revealControl(target: Locator) {
  const details = target.locator('xpath=ancestor::details').last();
  if (await details.count() && await details.getAttribute('open') === null) await details.locator('summary').first().click();
  await expect(target).toBeVisible();
}
async function canvasPoint(page: Page) {
  const canvas = frame(page).locator('canvas#pencil-3d');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Visible 3D canvas missing');
  return { x: box.x + box.width * .55, y: box.y + box.height * .55, box };
}
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate(el => el === el.ownerDocument.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Target cannot be reached with actual Tab navigation');
}
async function point(page: Page) {
  await stage(page).scrollIntoViewIfNeeded();
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('Visible pencil stage missing');
  return { x: box.x + box.width * .78, y: box.y + box.height * .65 };
}

const test = base.extend<{ runtimeGuard: void }>({
  runtimeGuard: [async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    const external: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    page.on('requestfailed', request => { if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(`${request.failure()?.errorText} ${request.url()}`); });
    page.on('request', request => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && url.origin !== new URL(baseURL!).origin) external.push(url.href);
    });
    await use();
    expect(errors, 'Uncaught runtime errors').toEqual([]);
    expect(external, 'Unexpected external runtime requests').toEqual([]);
  }, { auto: true }],
});

test('BOOM stops after opening and closing; writing motion starts explicitly, pauses and resets', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1440', 'Normal motion on representative desktop');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(pencil);
  await ready3d(page);
  expect((await state(page)).auto).toBe(false);
  await expect(frame(page).locator('#auto')).not.toBeVisible();
  const canvas = frame(page).locator('canvas#pencil-3d');
  // Keep the crop at the same document position. Button auto-scroll otherwise places the
  // canvas top just outside the viewport and clips a row, even when restored geometry is identical.
  const capture = async () => {
    const documentTop = (await canvas.boundingBox())!.y + await page.evaluate(() => window.scrollY);
    await page.evaluate(top => window.scrollTo({ top: Math.max(0, Math.floor(top) - 32), behavior: 'instant' }), documentTop);
    const box = (await canvas.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    return canvas.screenshot();
  };
  await frame(page).locator('#view-reset').click();
  await expect(frame(page).locator('.gesture-guide')).toHaveCSS('opacity','0');
  const assembled = await capture();
  for (const exploded of [true, false]) {
    await frame(page).locator('#boom').click();
    await expect.poll(async () => (await state(page)).structure.exploded).toBe(exploded);
    await expect.poll(async () => (await state(page)).open).toBe(exploded ? 1 : 0);
    expect((await state(page)).auto).toBe(false);
    // open is an immediate semantic value. Compare rendered canvas pixels after the bounded
    // transition so this verifies a stable visual result, rather than an automatic oscillation.
    const settled = await capture();
    await page.waitForTimeout(200);
    expect((await capture()).equals(settled), 'BOOM stays at its completed visual position').toBe(true);
    expect(settled.equals(assembled), 'Opening changes the rendered geometry; closing restores it').toBe(!exploded);
  }
  await frame(page).locator('[data-mode="2"]').click();
  await frame(page).locator('#auto').click();
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(5);
  await frame(page).locator('#auto').click();
  expect((await state(page)).auto).toBe(false);
  const paused = await state(page);
  await page.waitForTimeout(250);
  expect(await state(page)).toEqual(paused);
  await frame(page).locator('#auto').click();
  expect((await state(page)).auto).toBe(true);
  await frame(page).locator('[data-mode="3"]').click();
  expect((await state(page)).auto).toBe(false);
  await frame(page).locator('#reset').click();
  expect(ink(await state(page))).toBe(0);
});

test('keyboard: home → directory → pencil, native controls, return and reload', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1440', 'Full actual keyboard playthrough on desktop');
  await page.goto(`${basePath}?world=my-game-world`);
  const entrance = page.getByRole('button', { name: /结构探索馆/ }).or(page.getByRole('link', { name: /结构探索馆/ }));
  await expect(entrance).toBeVisible();
  await tabTo(page, entrance);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-structure-view="directory"]')).toBeVisible();
  await tabTo(page, page.locator('[data-structure-pencil]'));
  await page.keyboard.press('Enter');
  await expect(stage(page)).toBeVisible({timeout:15000});
  await ready3d(page);
  const initialRotation = (await state(page)).structure.rotation;
  await tabTo(page, stage(page));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  expect((await state(page)).structure.rotation).not.toEqual(initialRotation);
  await page.keyboard.press('+');
  expect((await state(page)).structure.scale).toBeGreaterThan(1);
  await page.keyboard.press('-');
  await page.keyboard.press('End');
  await expect.poll(async () => (await state(page)).structure.exploded).toBe(true);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).structure.exploded).toBe(false);
  await page.keyboard.press('Home');
  expect((await state(page)).structure.rotation).toEqual(initialRotation);
  expect((await state(page)).structure.scale).toBe(1);
  await tabTo(page, frame(page).locator('#zoom-in'));
  await page.keyboard.press('Space');
  expect((await state(page)).structure.scale).toBeGreaterThan(1);
  await tabTo(page, frame(page).locator('#view-reset'));
  await page.keyboard.press('Enter');
  expect((await state(page)).structure.scale).toBe(1);
  await tabTo(page, frame(page).locator('#boom'));
  await page.keyboard.press('Space');
  expect((await state(page)).structure.exploded, 'Native Space activates BOOM exactly once').toBe(true);
  const upperWoodLabel = frame(page).locator('[data-inspect-part="wood-upper"]');
  await tabTo(page, frame(page).locator('[data-inspect-part="all"]'));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(upperWoodLabel).toBeFocused();
  await page.keyboard.press('Enter');
  expect((await state(page)).structure.selected).toBe('wood-upper');
  const partDialog = frame(page).locator('#inspector-dialog');
  await expect(partDialog).not.toBeVisible();
  await page.keyboard.press('Tab');
  await expect(frame(page).locator('#observation-tools summary')).toBeFocused();
  const inspect = frame(page).locator('#inspect-part');
  await tabTo(page, inspect);
  await page.keyboard.press('Enter');
  await expect(partDialog).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await partDialog.evaluate(el => el.contains(el.ownerDocument.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(inspect).toBeFocused();
  expect((await state(page)).structure.selected).toBe('wood-upper');
  await page.keyboard.press('Escape');
  expect((await state(page)).structure.selected).toBeNull();
  const modes = frame(page).locator('[data-mode]');
  await tabTo(page, modes.nth(0));
  await page.keyboard.press('ArrowRight');
  await expect(modes.nth(1)).toBeFocused();
  await expect(modes.nth(1)).toHaveAttribute('tabindex', '0');
  await expect(modes.nth(0)).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('Tab');
  await expect(frame(page).locator('[data-map-node="0"]')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Home');
  await expect(modes.nth(0)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(modes.nth(3)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(modes.nth(2)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(frame(page).locator('#expand-view')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(stage(page)).toBeFocused();
  await page.keyboard.press('End');
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(10);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(modes.nth(2)).toBeFocused();
  await page.keyboard.press('End');
  await expect(modes.nth(3)).toBeFocused();
  await tabTo(page, stage(page));
  await page.keyboard.press('End');
  await expect.poll(async () => (await state(page)).crumbs).toBeGreaterThan(0);
  await tabTo(page, frame(page).locator('#reset'));
  await page.keyboard.press('Enter');
  await expect.poll(async () => ink(await state(page))).toBe(0);
  await tabTo(page, page.locator('[data-structure-directory]'));
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-structure-pencil]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-structure-view="directory"]')).toBeVisible();
  await tabTo(page, page.locator('[data-structure-home]'));
  await page.keyboard.press('Enter');
  await expect(entrance).toBeVisible();
});

test('mouse writes, erases, resets, cancels pending taps and stops on blur', async ({ page }) => {
  await page.goto(pencil);
  await frame(page).locator('[data-mode="2"]').click();
  const p = await point(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(100);
  expect(ink(await state(page)), 'Pointerdown does not write before release').toBe(0);
  // Synthetic pointercancel is a diagnostic of the real mouse gesture's cancellation handler.
  await stage(page).dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect(ink(await state(page))).toBe(0);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 30, p.y, { steps: 4 });
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(0);
  await stage(page).dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  expect(ink(await state(page)), 'Canceled drag restores its original paper').toBe(0);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 30, p.y, { steps: 4 });
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(0);
  await page.mouse.wheel(0, 60);
  await expect.poll(async () => ink(await state(page)), 'Wheel scrolling cancels the unfinished drag').toBe(0);
  await page.mouse.up();
  expect(ink(await state(page))).toBe(0);
  const writePoint = await point(page);
  await page.mouse.click(writePoint.x, writePoint.y);
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(10);
  const beforeErase = ink(await state(page));
  await frame(page).locator('[data-mode="3"]').click();
  const eraserPoint = await point(page);
  await page.mouse.click(eraserPoint.x, eraserPoint.y);
  await expect.poll(async () => ink(await state(page))).toBeLessThan(beforeErase);
  await frame(page).locator('#reset').click();
  expect(ink(await state(page))).toBe(0);
  const blankPoint = await point(page);
  await page.mouse.click(blankPoint.x, blankPoint.y);
  await expect.poll(async () => (await state(page)).pos).toBeGreaterThan(.2);
  expect(ink(await state(page)), 'Erasing a blank sheet does not create ink').toBe(0);
  await frame(page).locator('[data-mode="2"]').click();
  const blurPoint = await point(page);
  await page.mouse.move(blurPoint.x, blurPoint.y);
  await page.mouse.down();
  await page.mouse.move(blurPoint.x - 30, blurPoint.y, { steps: 4 });
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(0);
  await stage(page).evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  const stopped = await state(page);
  await page.waitForTimeout(200);
  expect(await state(page)).toEqual(stopped);
  expect(ink(stopped)).toBe(0);
});

test('touch completes writing, erasing, reset and return', async ({ page, context }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, 'Touch profiles only');
  await page.goto(directory);
  await page.locator('[data-structure-pencil]').tap();
  await frame(page).locator('[data-mode="2"]').tap();
  if (testInfo.project.name === 'mobile-390') {
    const cdp = await context.newCDPSession(page);
    const stroke = async () => {
      const { x, y } = await point(page);
      for (const [dx,dy] of [[0,0],[42,0],[8,22]]) {
        await cdp.send('Input.dispatchTouchEvent', { type: dx ? 'touchMove' : 'touchStart', touchPoints:[{x:x+dx,y:y+dy,id:1}] });
      }
      await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
    };
    await stroke();
    const drawn = ink(await state(page));
    expect(drawn).toBeGreaterThan(0);
    await frame(page).locator('[data-mode="3"]').tap();
    await stroke();
    expect(ink(await state(page))).toBeLessThan(drawn);
    await frame(page).locator('#reset').click();
    await expect(frame(page).locator('#seed')).toHaveClass(/empty-paper/);
    await frame(page).locator('[data-mode="2"]').tap();
    await cdp.detach();
  }
  const p = await point(page);
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(10);
  const beforeErase = ink(await state(page));
  await frame(page).locator('[data-mode="3"]').tap();
  const q = await point(page);
  await page.touchscreen.tap(q.x, q.y);
  await expect.poll(async () => ink(await state(page))).toBeLessThan(beforeErase);
  await frame(page).locator('#reset').tap();
  expect(ink(await state(page))).toBe(0);
  await expect(frame(page).locator('#seed')).toHaveClass(/empty-paper/);
  expect(await context.cookies()).toEqual([]);
  await page.locator('[data-structure-directory]').tap();
  await expect(page.locator('[data-structure-pencil]')).toBeVisible();
});

test('unknown and duplicate exhibit safely fall back without changing storage', async ({ page }) => {
  await page.goto(directory);
  const snapshot = () => page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  const original = await snapshot();
  for (const query of ['&exhibit=unknown', '&exhibit=pencil&exhibit=pencil', '&exhibit=']) {
    await page.goto(directory + query);
    await expect(page.locator('[data-structure-view="directory"]')).toBeVisible();
    await expect(page.locator('[data-pencil-frame]')).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('还没有开放');
    expect(await snapshot()).toEqual(original);
  }
});

test('responsive layout and iframe height accommodate every mode', async ({ page }, testInfo) => {
  await page.goto(directory);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('temporary-directory.png'), fullPage: true });
  await page.locator('[data-structure-pencil]').click();
  if (['mobile-360', 'mobile-390'].includes(testInfo.project.name)) {
    const canvas = frame(page).locator('#pencil-3d');
    await expect(canvas).toBeVisible({timeout:15000});
    await expect.poll(async () => {
      const box = await canvas.boundingBox();
      return box !== null && box.y + box.height / 2 < page.viewportSize()!.height;
    }).toBe(true);
  }
  for (const mode of [0, 1, 2, 3]) {
    await frame(page).locator(`[data-mode="${mode}"]`).click();
    await expect.poll(async () => frame(page).locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await expect.poll(async () => frame(page).locator('.page').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`temporary-mode-${mode}.png`), fullPage: true });
  }
  await page.reload();
  await expect(stage(page)).toBeVisible({timeout:15000});
  expect(ink(await state(page))).toBe(0);
});

test('pencil cut guides, upper layers and material map track the rendered objects', async ({page}) => {
  await page.goto(pencil);
  await ready3d(page);
  const f = frame(page);
  await expect(f.locator('.figure-head #expand-view')).toBeVisible();
  await expect(f.locator('#lens-tools.model-hud button')).toHaveCount(4);
  for (const view of ['cross', 'longitudinal']) {
    await f.locator(`[data-view="${view}"]`).click();
    const guide = await f.locator('#three-host').evaluate(host => {
      const [left,top,right,bottom] = host.dataset.cutReference!.split(',').map(Number);
      const canvas = host.querySelector('canvas')!.getBoundingClientRect();
      const hud = host.querySelector('#lens-tools')!.getBoundingClientRect();
      return {
        inside: left >= 0 && top >= 0 && right > left && bottom > top && right <= canvas.width && bottom <= canvas.height,
        clear: canvas.left + right < hud.left || canvas.top + top > hud.bottom,
      };
    });
    expect(guide, view).toEqual({inside:true,clear:true});
  }
  const anchor = (id:string) => f.locator(`[data-part-label="${id}"]`);
  const core = (await anchor('core').boundingBox())!;
  for (const id of ['paint-upper','wood-upper']) {
    const upper = (await anchor(id).boundingBox())!;
    const bubble = (await anchor(id).locator('span').boundingBox())!;
    expect(upper.y, id).toBeLessThan(core.y);
    expect(bubble.y + bubble.height, id).toBeLessThan(upper.y);
  }
  await f.locator('[data-mode="1"]').click();
  const scene = f.locator('.map-scene');
  await expect(scene.locator('[data-map-line]')).toHaveCount(4);
  await expect(scene.locator('[data-map-line="4"]')).toHaveCount(0);
  const verifyMap = async () => {
    const dots = await scene.evaluate(el => {
      const img = el.querySelector('.map-pencil')!.getBoundingClientRect();
      return Array.from(el.querySelectorAll('[data-map-line]'), line => {
        const dot = line.querySelector('circle')!.getBoundingClientRect();
        const path = line.querySelector('path')!;
        const end = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM()!);
        const x = dot.left + dot.width / 2, y = dot.top + dot.height / 2;
        return {
          inside: dot.left >= img.left && dot.right <= img.right && dot.top >= img.top && dot.bottom <= img.bottom,
          gap: Math.hypot(x-end.x,y-end.y),
          // Convert back to the illustration coordinates, then measure distance from the graphite axis.
          u: 108 + (x-img.left)*712/img.width, v: 304.5 + (y-img.top-img.height/2)*712/img.width,
        };
      });
    });
    for (const [i,dot] of dots.entries()) {
      expect(dot.inside).toBe(true);
      expect(dot.gap).toBeLessThan(.5);
      if (i === 3) {
        expect(dot.u).toBeGreaterThan(763);
        expect(dot.u).toBeLessThan(791);
        expect(dot.v).toBeCloseTo(300,0);
      } else {
        const angle = Math.PI / 20;
        const depth = ((dot.u-131)*Math.sin(angle) + (dot.v-326)*Math.cos(angle))/.72;
        expect(dot.u).toBeGreaterThan(200);
        expect(dot.u).toBeLessThan(600);
        expect(depth).toBeCloseTo([-17,0,26.13][i],0);
      }
    }
  };
  await verifyMap();
  await scene.locator('[data-map-node="3"]').click();
  await expect(scene.locator('[data-map-line="3"].active circle')).toBeVisible();
  await scene.locator('[data-map-node="4"]').click();
  await expect(scene.locator('[data-map-line].active')).toHaveCount(0);
  if (page.viewportSize()!.width === 1440) {
    await page.setViewportSize({width:768,height:1024});
    await expect.poll(async () => (await scene.boundingBox())!.width).toBeGreaterThan(550);
    await verifyMap();
  }
  for (const mode of [2,3]) {
    await f.locator(`[data-mode="${mode}"]`).click();
    const controls = f.locator('#lens-tools button:visible');
    await expect(controls).toHaveText(['缩小','放大','复位']);
    for (const button of await controls.all()) {
      const box = (await button.boundingBox())!;
      expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeLessThan(100);
    }
  }
});

test('structure views, part inspection and zoom remain usable in the enlarged dialog', async ({ page }) => {
  await page.goto(pencil);
  await ready3d(page);
  for (const view of ['assembled', 'xray', 'exploded', 'longitudinal', 'cross']) {
    await frame(page).locator('#view-buttons [data-view="' + view + '"]').click();
    expect((await state(page)).structure.view).toBe(view);
    await ready3d(page);
  }
  await frame(page).locator('#view-buttons [data-view="exploded"]').click();
  for (const part of [...parts, 'all']) {
    await frame(page).locator('[data-inspect-part="' + part + '"]').click();
    expect((await state(page)).part).toBe(part);
    expect((await state(page)).structure.selected).toBe(part === 'all' ? null : part);
    await expect(frame(page).locator('#inspector-dialog')).not.toBeVisible();
  }
  const initialZoom = (await state(page)).zoom;
  await revealControl(frame(page).locator('#zoom-in'));
  await frame(page).locator('#zoom-in').click();
  expect((await state(page)).zoom).toBeGreaterThan(initialZoom);
  await frame(page).locator('#zoom-out').click();
  expect((await state(page)).zoom).toBeCloseTo(initialZoom, 8);
  await frame(page).locator('#view-reset').click();
  expect((await state(page)).zoom).toBe(1);
  const opener = frame(page).locator('#expand-view');
  await frame(page).locator('[data-inspect-part="core"]').click();
  const inspect = frame(page).locator('#inspect-part');
  await inspect.click();
  const dialog = frame(page).locator('#inspector-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#stage')).toHaveCount(1);
  await expect(frame(page).locator('#stage')).toHaveCount(1);
  await ready3d(page);
  expect((await state(page)).structure.inspecting).toBe(true);
  await frame(page).locator('#return-parts').click();
  await expect(inspect).toBeFocused();
  expect((await state(page)).structure.selected).toBe('core');
  expect((await state(page)).structure.inspecting).toBe(false);
  await opener.click();
  await expect(dialog).toBeVisible();
  expect((await state(page)).auto).toBe(false);
  // Actual keys exercise both modal boundaries; focus must never escape to the iframe or parent page.
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press(key);
      expect(await dialog.evaluate(el => el.contains(el.ownerDocument.activeElement))).toBe(true);
    }
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await expect(stage(page)).toBeVisible({timeout:15000});
  await opener.click();
  await frame(page).locator('#close-inspector').click();
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
});

test('mouse rotates the 3D pencil without selecting, zooms and inspects each exploded part', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1440', 'Representative mouse gestures on desktop');
  await page.goto(pencil);
  await ready3d(page);
  await frame(page).locator('#boom').click();
  expect((await state(page)).structure.exploded).toBe(true);
  const canvasBox = (await canvasPoint(page)).box;
  // BOOM lays the exposed core through the actual canvas center. This exercises geometry picking,
  // independently of HTML label buttons and the native select alternative.
  await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
  await page.mouse.down();
  expect((await state(page)).structure.selected).toBeNull();
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).structure.selected).toBe('core');
  await expect(frame(page).locator('#inspector-dialog')).not.toBeVisible();
  await frame(page).locator('[data-inspect-part="all"]').click();
  const before = (await state(page)).structure;
  const p = await canvasPoint(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  expect((await state(page)).structure.selected, 'Selection completes only on release').toBeNull();
  await page.mouse.move(p.x + 55, p.y + 25, { steps: 6 });
  await expect.poll(async () => (await state(page)).structure.rotation).not.toEqual(before.rotation);
  await page.mouse.up();
  expect((await state(page)).structure.selected, 'Rotation drag cannot become a part click').toBeNull();
  expect((await state(page)).structure.gesturing).toBe(false);
  const scale = (await state(page)).structure.scale;
  await page.mouse.wheel(0, -120);
  await expect.poll(async () => (await state(page)).structure.scale).toBeGreaterThan(scale);
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await state(page)).structure.scale).toBeLessThan(scale * 1.01);
  for (const part of parts) {
    await frame(page).locator(`[data-inspect-part="${part}"]`).click();
    expect((await state(page)).structure.selected).toBe(part);
    expect((await state(page)).part).toBe(part);
    await frame(page).locator('[data-inspect-part="all"]').click();
    expect((await state(page)).structure.selected).toBeNull();
    expect((await state(page)).structure.exploded).toBe(true);
  }
});

test('right, middle or Shift drag pans, cancels safely and preserves the exploded view on return', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1440', 'Representative actual left-button pan input on desktop');
  await page.goto(pencil);
  await ready3d(page);
  const canvas = frame(page).locator('canvas#pencil-3d');
  const drag = async (release = true, button: 'left'|'right'|'middle' = 'left') => {
    const p = await canvasPoint(page);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down({ button });
    await page.mouse.move(p.x + 36, p.y + 14, { steps: 5 });
    if (release) await page.mouse.up({ button });
  };

  const start = (await state(page)).structure;
  await drag(true,'right');
  const panned = (await state(page)).structure;
  expect(panned.pan).not.toEqual(start.pan);
  expect(panned.rotation).toEqual(start.rotation);
  expect(panned.selected).toBeNull();
  expect(panned.gesturing).toBe(false);
  await drag(false,'right');
  const held463 = (await state(page)).structure.pan;
  expect((await state(page)).structure.pan).not.toEqual(panned.pan);
  // Diagnose pointercancel on an actual held left-button pan, then release the real mouse.
  await canvas.dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up({button:'right'});
  expect((await state(page)).structure.pan).toEqual(held463);
  expect((await state(page)).structure.rotation).toEqual(panned.rotation);
  expect((await state(page)).structure.gesturing).toBe(false);
  await drag(false,'middle');
  const held471 = (await state(page)).structure.pan;
  expect((await state(page)).structure.pan).not.toEqual(panned.pan);
  await stage(page).evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up({button:'middle'});
  expect((await state(page)).structure.pan).toEqual(held471);
  expect((await state(page)).structure.gesturing).toBe(false);
  await frame(page).locator('#view-reset').click();
  const beforeRotate = (await state(page)).structure;
  await drag();
  const rotated = (await state(page)).structure;
  expect(rotated.rotation).not.toEqual(beforeRotate.rotation);
  expect(rotated.pan).toEqual(beforeRotate.pan);
  expect(rotated.selected).toBeNull();
  await page.keyboard.down('Shift');
  try { await drag(); } finally { await page.keyboard.up('Shift'); }
  const shifted = (await state(page)).structure;
  expect(shifted.pan).not.toEqual(rotated.pan);
  expect(shifted.rotation).toEqual(rotated.rotation);

  expect(shifted.selected).toBeNull();
  await frame(page).locator('#view-buttons [data-view="exploded"]').click();

  const box = (await canvasPoint(page)).box;
  const x = box.x + box.width/2, y = box.y + box.height/2;
  await page.mouse.move(x,y);
  await expect(canvas).toHaveCSS('cursor','pointer');
  await expect(frame(page).locator('.part-tip')).toContainText('笔芯');
  await page.mouse.click(x,y);
  await expect(frame(page).locator('.discovery')).toContainText('笔芯');
  expect((await state(page)).structure.selected).toBe('core');
  await frame(page).locator('[data-inspect-part="all"]').click();
  await drag(true,'right');
  const exploded = (await state(page)).structure;
  expect(exploded.exploded).toBe(true);
  expect(exploded.pan).not.toEqual([0, 0]);
  await frame(page).locator('[data-inspect-part="core"]').click();
  await frame(page).locator('#inspect-part').click();
  await expect(frame(page).locator('#inspector-dialog')).toBeVisible();

  const single = (await state(page)).structure;
  await drag(true,'right');
  const singlePanned = (await state(page)).structure;
  expect(singlePanned.pan).not.toEqual(single.pan);
  expect(singlePanned.rotation).toEqual(single.rotation);
  expect(singlePanned.selected).toBe('core');
  await frame(page).locator('#return-parts').click();
  const restored = (await state(page)).structure;
  expect(restored.selected).toBe('core');
  expect(restored.pan).toEqual(exploded.pan);
  expect(restored.rotation).toEqual(exploded.rotation);
  expect(restored.scale).toBe(exploded.scale);
  expect(restored.view).toBe(exploded.view);
});

test('3D gestures clear on cancellation, focus loss, dialog entry and route re-entry', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1440', 'Representative mouse lifecycle on desktop');
  await page.goto(pencil);
  await ready3d(page);
  const beginDrag = async () => {
    const p = await canvasPoint(page);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 35, p.y + 15, { steps: 4 });
    expect((await state(page)).structure.gesturing).toBe(true);
  };
  await beginDrag();
  // Diagnostic cancellation of an actual held mouse gesture, not synthetic gesture coverage.
  await stage(page).dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  expect((await state(page)).structure.gesturing).toBe(false);
  expect((await state(page)).structure.selected).toBeNull();
  await beginDrag();
  await stage(page).evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  expect((await state(page)).structure.gesturing).toBe(false);
  const stopped = (await state(page)).structure.rotation;
  const p = await canvasPoint(page);
  await page.mouse.move(p.x - 30, p.y - 20);
  expect((await state(page)).structure.rotation).toEqual(stopped);
  await beginDrag();
  await tabTo(page, frame(page).locator('#expand-view'));
  await page.keyboard.press('Enter');
  await page.mouse.up();
  await expect(frame(page).locator('#inspector-dialog')).toBeVisible();
  expect((await state(page)).structure.gesturing).toBe(false);
  await page.keyboard.press('Escape');
  await beginDrag();
  await tabTo(page, page.locator('[data-structure-directory]'));
  await page.keyboard.press('Enter');
  await page.mouse.up();
  await page.locator('[data-structure-pencil]').click();
  await ready3d(page);
  expect((await state(page)).structure.gesturing).toBe(false);
  expect((await state(page)).structure.selected).toBeNull();
  const reentered = (await state(page)).structure.rotation;
  const q = await canvasPoint(page);
  await page.mouse.move(q.x + 25, q.y + 10);
  expect((await state(page)).structure.rotation).toEqual(reentered);
});

test('device-emulated touch taps parts, rotates with one finger and pinches with two', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-390', 'Representative Chromium CDP device emulation; not physical-device evidence');
  await page.goto(pencil);
  await ready3d(page);
  await expect(frame(page).locator('.gesture-guide')).toContainText('单指转动');
  await frame(page).locator('#boom').tap();
  await frame(page).locator('[data-inspect-part="wood-upper"]').tap();
  expect((await state(page)).structure.selected).toBe('wood-upper');
  await frame(page).locator('#inspect-part').tap();
  await frame(page).locator('#return-parts').tap();
  await frame(page).locator('[data-inspect-part="all"]').tap();
  expect((await state(page)).structure.selected).toBeNull();
  const cdp = await context.newCDPSession(page);
  const touch = (id: number, x: number, y: number) => ({ id, x, y, radiusX: 4, radiusY: 4, force: 1 });
  try {
    const p = await canvasPoint(page);
    const rotation = (await state(page)).structure.rotation;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(1, p.x, p.y)] });
    for (let step = 1; step <= 4; step++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch(1, p.x + step * 8, p.y + step * 3)] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => (await state(page)).structure.rotation).not.toEqual(rotation);
    expect((await state(page)).structure.selected).toBeNull();
    expect((await state(page)).structure.gesturing).toBe(false);
    const q = await canvasPoint(page);
    const scale = (await state(page)).structure.scale;
    const separation = Math.min(28, q.box.width * .1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(1, q.x - separation, q.y), touch(2, q.x + separation, q.y)] });
    for (let step = 1; step <= 4; step++) {
      const distance = separation + step * 7;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch(1, q.x - distance, q.y), touch(2, q.x + distance, q.y)] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => (await state(page)).structure.scale).toBeGreaterThan(scale);
    expect((await state(page)).structure.gesturing).toBe(false);
    expect((await state(page)).structure.selected).toBeNull();
    const r = await canvasPoint(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(1, r.x, r.y)] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch(1, r.x + 20, r.y + 10)] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    expect((await state(page)).structure.gesturing).toBe(false);
    expect((await state(page)).structure.selected).toBeNull();
    await revealControl(frame(page).locator('#view-reset'));
    await frame(page).locator('#view-reset').tap();
    expect((await state(page)).structure.scale).toBe(1);
    await page.locator('[data-structure-directory]').tap();
    await page.locator('[data-structure-pencil]').tap();
    await ready3d(page);
    expect((await state(page)).structure.gesturing).toBe(false);
  } finally {
    await cdp.detach();
  }
});

test('3D controls and exploded part targets are at least 44px, unobstructed and reachable', async ({ page }, testInfo) => {
  await page.goto(pencil);
  await ready3d(page);
  const checkTarget = async (target: Locator) => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width, 'Interactive target width').toBeGreaterThanOrEqual(44);
    expect(box!.height, 'Interactive target height').toBeGreaterThanOrEqual(44);
    const viewport = page.viewportSize()!;
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(await target.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const hit = el.ownerDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return hit === el || el.contains(hit);
    }), 'Interactive target center must receive input').toBe(true);
  };
  const activate = async (target: Locator) => {
    await checkTarget(target);
    if (testInfo.project.use.hasTouch) await target.tap();
    else await target.click();
  };
  await checkTarget(frame(page).locator('#toggle-labels'));
  await activate(frame(page).locator('#boom'));
  for (const part of parts) {
    await activate(frame(page).locator(`[data-inspect-part="${part}"]`));
    expect((await state(page)).structure.selected).toBe(part);
    await activate(frame(page).locator('[data-inspect-part="all"]'));
    expect((await state(page)).structure.selected).toBeNull();
  }
  await checkTarget(frame(page).locator('#explode-slider'));
  for (const view of await frame(page).locator('#view-buttons [data-view]').all()) await checkTarget(view);
  await revealControl(frame(page).locator('#zoom-in'));
  for (const id of ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'view-reset']) {
    await revealControl(frame(page).locator('#'+id));
    await activate(frame(page).locator(`#${id}`));
  }
  expect((await state(page)).structure.scale).toBe(1);
  expect((await state(page)).structure.gesturing).toBe(false);
});

test('controlled comparisons keep three real traces and survive ordinary paper and setting changes', async ({ page }, testInfo) => {
  await page.goto(pencil);
  const activate = async (target: Locator) => testInfo.project.use.hasTouch ? target.tap() : target.click();
  await activate(frame(page).locator('[data-mode="2"]'));
  const rows = frame(page).locator('[data-comparison-row]');
  for (const kind of ['grade', 'pressure', 'paper', 'passes']) {
    await frame(page).locator('#compare-kind').selectOption(kind);
    await activate(frame(page).locator('#compare-run'));
    await expect(rows).toHaveCount(3);
    const conditions = await rows.evaluateAll(els => els.map(el => {
      const svg = el.querySelector('svg');
      return { density: Number(svg?.getAttribute('data-density')), grade: svg?.getAttribute('data-grade'), pressure: svg?.getAttribute('data-pressure'), paper: svg?.getAttribute('data-paper'), passes: svg?.getAttribute('data-passes') };
    }));
    expect(conditions.every(row => Number.isFinite(row.density) && row.density > 0 && row.density < 1)).toBe(true);
    expect(conditions[0].density).toBeLessThan(conditions[1].density);
    expect(conditions[1].density).toBeLessThan(conditions[2].density);
    for (const fixed of ['grade', 'pressure', 'paper', 'passes'] as const) {
      expect(new Set(conditions.map(row => row[fixed])).size).toBe(fixed === kind ? 3 : 1);
    }
    for (let i = 0; i < 3; i++) await expect(rows.nth(i).locator('svg')).toBeVisible();
    await expect(frame(page).locator('#compare-result')).not.toHaveText('');
  }
  const snapshot = await frame(page).locator('#comparison-results').innerHTML();
  const p = await point(page);
  if (testInfo.project.use.hasTouch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(0);
  const existingMarks = (await state(page)).marks;
  await frame(page).locator('#grade').selectOption('2B');
  await frame(page).locator('#pressure').selectOption('2');
  await frame(page).locator('#paper').selectOption('rough');
  expect((await state(page)).marks, 'Changing a writing condition preserves the marks already on the paper').toEqual(existingMarks);
  await activate(frame(page).locator('#reset'));
  expect(await frame(page).locator('#comparison-results').innerHTML()).toBe(snapshot);
  expect(ink(await state(page))).toBe(0);
});

test('micro process advances and reverses explicitly in writing and erasing modes', async ({ page }, testInfo) => {
  await page.goto(pencil);
  const activate = async (target: Locator) => testInfo.project.use.hasTouch ? target.tap() : target.click();
  for (const mode of [2, 3]) {
    await activate(frame(page).locator(`[data-mode="${mode}"]`));
    const slider = frame(page).locator('#process-step');
    await tabTo(page, slider);
    await page.keyboard.press('Home');
    await expect(slider).toHaveValue('0');
    await expect(frame(page).locator('#micro-process')).toBeVisible();
    const descriptions = new Set<string>();
    for (let step = 0; step <= 3; step++) {
      expect((await state(page)).processStep).toBe(step);
      const description = (await frame(page).locator('#process-description').textContent())?.trim() ?? '';
      expect(description).not.toBe('');
      descriptions.add(description);
      if (step < 3) await activate(frame(page).locator('#process-next'));
    }
    expect(descriptions.size).toBe(4);
    for (let step = 2; step >= 0; step--) {
      await activate(frame(page).locator('#process-prev'));
      expect((await state(page)).processStep).toBe(step);
    }
  }
  await activate(frame(page).locator('#reset'));
  const p = await point(page);
  if (testInfo.project.use.hasTouch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  expect(ink(await state(page))).toBe(0);
  expect((await state(page)).crumbs).toBe(0);
  await expect(frame(page).locator('#picked > *')).toHaveCount(0);
});

test('automatic erasing never draws on blank paper or replaces a faint line', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(pencil);
  await frame(page).locator('[data-mode="3"]').click();
  await frame(page).locator('#auto').click();
  await expect.poll(async () => (await state(page)).pos).toBe(1);
  expect(ink(await state(page)), 'An automatic eraser cannot deposit ink on blank paper').toBe(0);
  expect((await state(page)).crumbs).toBe(0);
  await expect(frame(page).locator('#picked > *')).toHaveCount(0);
  await frame(page).locator('#seed').click();
  await tabTo(page, stage(page));
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('End');
    await expect.poll(async () => (await state(page)).pos).toBe(1);
    await page.keyboard.press('Home');
    await expect.poll(async () => (await state(page)).pos).toBe(0);
  }
  const faint = await state(page);
  expect(faint.marks.every(value => value < .1)).toBe(true);
  expect(ink(faint)).toBeGreaterThan(0);
  await frame(page).locator('#auto').click();
  await expect.poll(async () => (await state(page)).pos).toBe(1);
  const erased = await state(page);
  expect(ink(erased)).toBeLessThan(ink(faint));
  expect(erased.marks.every((value, i) => value <= faint.marks[i])).toBe(true);
});

test('enlarged dialog controls fit the parent viewport and accept real pointer input', async ({ page }, testInfo) => {
  await page.goto(pencil);
  const iframe = page.locator('[data-pencil-frame]');
  await expect(stage(page)).toBeVisible({timeout:15000});
  await expect.poll(async () => frame(page).locator('.page').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 1)).toBe(true);
  const naturalHeight = (await iframe.boundingBox())!.height;
  const activateVisible = async (target: Locator) => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    expect(box).not.toBeNull();
    const viewport = page.viewportSize()!;
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(await target.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const hit = el.ownerDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return hit === el || el.contains(hit);
    }), 'A visible target must receive input at its center').toBe(true);
    if (testInfo.project.use.hasTouch) await target.tap();
    else await target.click();
  };
  await activateVisible(frame(page).locator('#expand-view'));
  const dialog = frame(page).locator('#inspector-dialog');
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(await dialog.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await revealControl(frame(page).locator('#zoom-in'));
  await activateVisible(frame(page).locator('#zoom-in'));
  expect((await state(page)).zoom).toBeGreaterThan(1);
  await activateVisible(frame(page).locator('#view-reset'));
  expect((await state(page)).zoom).toBe(1);
  await activateVisible(frame(page).locator('#close-inspector'));
  await expect(dialog).not.toBeVisible();
  await expect(frame(page).locator('#expand-view')).toBeFocused();
  await expect.poll(async () => Math.abs((await iframe.boundingBox())!.height - naturalHeight)).toBeLessThanOrEqual(2);
});

test('redesign: structure renders and picks, materials explain their sources, writing shows the recipe', async ({ page }, testInfo) => {
  const screenshot = async (name: string) => {
    if (['desktop-1440', 'mobile-390'].includes(testInfo.project.name)) {
      await expect.poll(() => page.locator('[data-pencil-frame]').count().then(count =>
        !count || frame(page).locator('.page').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 1)
      )).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(name + '.png'), fullPage: true, scale: 'css' });
    }
  };
  const activate = (el: Locator) => testInfo.project.use.hasTouch ? el.tap() : el.click();
  const storage = () => page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  await page.goto(directory);
  const initialStorage = await storage();
  await expect(page.locator('[data-directory-material]')).toHaveCount(7);
  const guide = page.locator('[data-directory-material="wood"]');
  await activate(guide.locator('summary').first());
  await expect(guide.locator('.origin-steps li')).toHaveCount(4);
  const guideGrid = await guide.locator('.origin-steps').evaluate(steps => {
    const card = steps.closest('.directory-material')!;
    const cards = card.parentElement!;
    return {
      columns: getComputedStyle(steps).gridTemplateColumns.split(' ').length,
      spansRow: Math.abs(card.getBoundingClientRect().width - cards.getBoundingClientRect().width) < 1,
    };
  });
  expect(guideGrid).toEqual({ columns: page.viewportSize()!.width > 650 ? 2 : 1, spansRow: true });
  await expect(guide.getByRole('link', { name: '探索铅笔 →' })).toBeVisible();
  await screenshot('01-directory');
  await activate(guide.getByRole('link', { name: '探索铅笔 →' }));
  await ready3d(page);
  const pencilFrame = frame(page);
  const canvas = pencilFrame.locator('#pencil-3d');
  const host = pencilFrame.locator('#three-host');
  const view = (name: string) => pencilFrame.locator(`#view-buttons [data-view="${name}"]`);
  // Compare the canvas's local rendered pixels without depending on page scroll or CSS position.
  const pixels = () => canvas.evaluate(element => {
    const target = document.createElement('canvas');
    target.width = 160; target.height = 120;
    const ctx = target.getContext('2d')!;
    // Trigger a normal canvas draw immediately before reading WebGL's drawing buffer.
    window.dispatchEvent(new Event('blur'));
    ctx.drawImage(element as HTMLCanvasElement, 0, 0, 160, 120);
    return target.toDataURL();
  });
  const assembled = await pixels();
  await activate(view('xray'));
  await expect(host).toHaveAttribute('data-view', 'xray');
  expect(await pixels()).not.toBe(assembled);
  await screenshot('02-xray');
  await activate(view('assembled'));
  expect(await pixels()).toBe(assembled);
  const slider = pencilFrame.locator('#explode-slider');
  const renders = [];
  for (const [key, expected] of [['Home', 0], ['PageUp', 50], ['End', 100]] as const) {
    await slider.press(key);
    if (expected === 50) {
      for (let i = 0; i < 4; i++) await slider.press('PageUp');
    }
    await expect(slider).toHaveValue(String(expected));
    await expect(host).toHaveAttribute('data-explode-amount', String(expected / 100));
    renders.push(await pixels());
  }
  expect(new Set(renders).size).toBe(3);
  await expect(pencilFrame.locator('#boom')).toHaveText('合起来');
  await activate(pencilFrame.locator('#boom'));
  await expect(slider).toHaveValue('0');
  await activate(pencilFrame.locator('#boom'));
  await expect(slider).toHaveValue('100');
  await expect(pencilFrame.locator('#part-labels')).toBeVisible();
  await activate(pencilFrame.locator('#toggle-labels'));
  await expect(pencilFrame.locator('#part-labels')).not.toBeVisible();
  await activate(pencilFrame.locator('#toggle-labels'));
  await activate(pencilFrame.locator('[data-inspect-part="core"]'));
  await expect(host).toHaveAttribute('data-selected', 'core');
  await expect(pencilFrame.locator('#part-materials')).toContainText('石墨');
  await expect(pencilFrame.locator('#part-materials')).toContainText('黏土');
  await expect(pencilFrame.locator('#inspector-dialog')).not.toBeVisible();
  await screenshot('03-exploded-focus');
  await activate(pencilFrame.locator('#inspect-part'));
  await expect(host).toHaveAttribute('data-inspecting', 'true');
  await page.keyboard.press('Escape');
  await expect(pencilFrame.locator('#inspect-part')).toBeFocused();
  await expect(host).toHaveAttribute('data-selected', 'core');
  for (const [section, name] of [['cross','04-cross-focus'], ['longitudinal','05-longitudinal-focus']]) {
    await activate(view(section));
    await activate(pencilFrame.locator('[data-inspect-part="all"]'));
    const before = await pixels();
    await canvas.scrollIntoViewIfNeeded();
    const coreAnchor = pencilFrame.locator('[data-part-label="core"]');
    await expect(coreAnchor).toBeVisible();
    const anchor = await coreAnchor.boundingBox();
    expect(anchor).not.toBeNull();
    // Click the projected anchor, which remains on the mesh when the bubble avoids a neighbor.
    const x = anchor!.x + anchor!.width / 2, y = anchor!.y + anchor!.height / 2;
    if (testInfo.project.use.hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await expect(host).toHaveAttribute('data-selected', 'core');
    expect(await pixels()).not.toBe(before);
    await expect(pencilFrame.locator('#inspector-dialog')).not.toBeVisible();
    if (section === 'cross') {
      const bubbles = host.locator('.part-label-anchor:visible span');
      await expect(bubbles).toHaveCount(6);
      const { clipped, overlapping, order, seamOnRight } = await bubbles.evaluateAll(labels => {
        const boxes = labels.map(label => ({
          id: label.closest<HTMLElement>('.part-label-anchor')!.dataset.partLabel,
          box: label.getBoundingClientRect(),
        }));
        const hostBox = labels[0].closest('#three-host')!.getBoundingClientRect();
        const clipped = boxes.filter(({ box }) => box.left < hostBox.left || box.top < hostBox.top ||
          box.right > hostBox.right || box.bottom > hostBox.bottom).map(({ id }) => id);
        const overlapping = boxes.flatMap(({ id, box }, index) => boxes.slice(index + 1)
          .filter(({ box: other }) => box.left < other.right && other.left < box.right &&
            box.top < other.bottom && other.top < box.bottom)
          .map(other => [id, other.id]));
        const layers = boxes.filter(({ id }) => id !== 'seam').sort((a, b) => a.box.top - b.box.top);
        const seam = boxes.find(({ id }) => id === 'seam')!;
        return {
          clipped, overlapping, order: layers.map(({ id }) => id),
          seamOnRight: layers.every(({ box }) => box.right < seam.box.left),
        };
      });
      expect(clipped, 'Cross-section bubbles fit inside the canvas').toEqual([]);
      expect(overlapping, 'Cross-section bubbles do not overlap').toEqual([]);
      expect(order, 'Cross-section labels follow the layers from top to bottom').toEqual([
        'paint-upper', 'wood-upper', 'core', 'wood-lower', 'paint-lower',
      ]);
      expect(seamOnRight, 'The seam label is alongside the layer column').toBe(true);
    }
    await screenshot(name);
  }
  await activate(pencilFrame.locator('#part-origin'));
  await expect(pencilFrame.locator('#material-title')).toBeFocused();
  await expect(pencilFrame.locator('#material-title')).toContainText('石墨');
  const names = ['软质直纹木材', '石墨', '颜料与树脂', '木工胶黏剂', '植物纤维'];
  for (let i = 0; i < names.length; i++) {
    const node = pencilFrame.locator(`[data-map-node="${i}"]`);
    const box = await node.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);
    await activate(node);
    await expect(node).toHaveAttribute('aria-pressed', 'true');
    await expect(pencilFrame.locator('#material-title')).toContainText(names[i]);
    await expect(pencilFrame.locator('#material-story .origin-steps li')).toHaveCount(4);
    const question = pencilFrame.locator('#material-story .material-quiz');
    await activate(question.locator('summary'));
    await expect(question.locator('p')).toBeVisible();
  }
  await activate(pencilFrame.locator('[data-material-choice="rubber"]'));
  await expect(pencilFrame.locator('#material-title')).toContainText('天然橡胶');
  await activate(pencilFrame.locator('[data-map-node="1"]'));
  await activate(pencilFrame.locator('[data-material-choice="clay"]'));
  await expect(pencilFrame.locator('#material-title')).toContainText('细黏土');
  await activate(pencilFrame.locator('[data-map-node="0"]'));
  await screenshot('06-material-map');
  await activate(pencilFrame.locator('[data-mode="2"]'));
  const widths = [];
  for (const grade of ['2H', 'HB', '2B']) {
    await pencilFrame.locator('#grade').selectOption(grade);
    const ratio = pencilFrame.locator('#free-ratio .ratio');
    await expect(ratio).toHaveAttribute('data-ratio-grade', grade);
    widths.push((await ratio.locator('.ratio-bar span').first().boundingBox())!.width);
  }
  expect(widths[0]).toBeLessThan(widths[1]);
  expect(widths[1]).toBeLessThan(widths[2]);
  await pencilFrame.locator('#position').press('End');
  await expect.poll(async () => ink(await state(page))).toBeGreaterThan(10);
  await activate(pencilFrame.locator('#compare-run'));
  await expect(pencilFrame.locator('#comparison-results .ratio')).toHaveCount(3);
  await expect(pencilFrame.locator('#compare-result')).toContainText('石墨比例越高');
  await screenshot('07-writing-comparison');
  await activate(pencilFrame.locator('[data-mode="3"]'));
  await activate(pencilFrame.locator('#seed'));
  await pencilFrame.locator('#position').press('PageUp');
  await pencilFrame.locator('#position').press('PageUp');
  await pencilFrame.locator('#position').press('PageUp');
  expect((await state(page)).crumbs).toBeGreaterThan(0);
  await expect(pencilFrame.locator('#eraser-material')).toBeVisible();
  await screenshot('08-erase');
  await activate(pencilFrame.locator('[data-origin-link="rubber"]'));
  await expect(pencilFrame.locator('#material-title')).toContainText('天然橡胶');
  await expect(pencilFrame.locator('#material-title')).toBeFocused();
  expect(await storage()).toEqual(initialStorage);
});

for (const exhibit of ['house-wiring','washing-machine','ev-circuit','camera-optics','elevator-circuit','tv-circuit','fridge-cooling','toilet-and-water']) {
  test(exhibit + ' direct mouse and touch, blank reset and shell recovery', async ({page,context}, info) => {
    test.skip(info.project.name !== 'mobile-390', 'Mixed mouse and touch on Chromium');
    await page.goto(directory+'&exhibit='+exhibit);
    const f = page.frameLocator('[data-exhibit-frame]');
    const host = f.locator('.model-stage');
    await expect(host).toHaveAttribute('data-three-ready','true',{timeout:15000});
    const canvas = host.locator('canvas'), home = host.locator('[data-home]');
    await expect(canvas).toHaveCSS('touch-action','none');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(240);
    expect(box.height).toBeLessThanOrEqual(330);
    const x = box.x+box.width/2, y = box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.wheel(0,-150);
    await expect.poll(async()=>Number((await home.getAttribute('title'))?.match(/(\d+)%/)?.[1])).toBeGreaterThan(100);
    await page.mouse.dblclick(box.x+9,box.y+10);
    await expect(home).not.toHaveClass(/changed/);
    const before = await page.evaluate(()=>scrollY);
    const cdp = await context.newCDPSession(page);
    const send = (type:'touchStart'|'touchMove'|'touchEnd', ...touchPoints:{x:number;y:number;id:number}[]) =>
      cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',{x,y,id:1});
    await send('touchMove',{x,y:y-48,id:1});
    await send('touchEnd');
    await expect(home).toHaveClass(/changed/);
    expect(await page.evaluate(()=>scrollY)).toBe(before);
    await home.tap();
    const pair = (d:number)=>[{x:x-d,y,id:1},{x:x+d,y,id:2}];
    await send('touchStart',...pair(30));
    await send('touchMove',...pair(54));
    await send('touchEnd');
    await expect(home).toHaveAttribute('title',/180%/);
    await cdp.detach();
    await home.tap();
    const range = f.locator('input[id$="-reveal"]');
    if (await range.count()) await range.press('Home');
    else await f.locator('[data-reveal="0"]').click();
    await canvas.tap({position:{x:9,y:10}});
    await expect(host.locator('.shell-tip')).toContainText('外壳盖着呢');
    await host.getByRole('button',{name:'透视看里面'}).tap();
    await expect(host.locator('.shell-tip')).toBeHidden();
    if (await range.count()) await expect(range).toHaveValue('65');
    else await expect(f.locator('[data-reveal="65"]')).toHaveAttribute('aria-pressed','true');

    const checkButtons = async () => {
      const short = await f.locator('button:visible').evaluateAll(buttons => buttons
        .filter(button => button.getBoundingClientRect().height < 44)
        .map(button => [button.textContent, button.getBoundingClientRect().height]));
      expect(short, exhibit + ' mobile touch targets').toEqual([]);
    };
    await checkButtons();
    await f.getByRole('button',{name:'看零件图'}).tap();
    await checkButtons();
    await f.getByRole('button',{name:'回到模型'}).tap();
    const tabs = f.locator('[role="tablist"] [role="tab"]');
    for (const mode of [2,3,4,1]) {
      await tabs.nth(mode-1).tap();
      await checkButtons();
      if (await host.isVisible()) {
        const pickable = mode === 1 || exhibit === 'house-wiring' || exhibit === 'ev-circuit';
        await expect(host.locator('.gesture-guide')).toHaveText(
          pickable ? '单指转动 · 双指缩放 · 点零件' : '单指转动 · 双指缩放');
      }
    }
  });
}

for (const id of ['house-wiring', 'elevator-circuit', 'camera-optics']) {
  test(id + ' first action keeps the model and its result in view', async ({ page }, info) => {
    await page.goto(directory + '&exhibit=' + id);
    const f = page.frameLocator('[data-exhibit-frame]');
    const lab = f.locator('.first-action:visible');
    const model = f.locator('.model-stage');
    await expect(model).toHaveAttribute('data-three-ready', 'true', {timeout:15000});
    const result = lab.locator('.first-result');
    async function press(selector: string) {
      const button = lab.locator(selector);
      await expect(button).toBeInViewport({ratio:.99});
      if (info.project.use.hasTouch) await button.tap();
      else await button.click();
      await expect(model).toBeInViewport({ratio:.99});
      await expect(result).toBeInViewport({ratio:.99});
    }
    if (id === 'house-wiring') {
      await press('[data-action="livingLight"]');
      await expect(model.locator('.discovery')).toContainText('灯灭了');
      await press('[data-action="lighting"]');
      await press('[data-action="livingLight"]');
      await expect(result).toContainText('分路断开');
      await expect(f.locator('#meter-watts')).toHaveText('0 W');
      await press('[data-action="lighting"]');
      await expect(result).toContainText('灯亮了');
      await expect(f.locator('#meter-watts')).toHaveText('12 W');
    } else if (id === 'elevator-circuit') {
      await press('[data-floor="1"]');
      await expect(result).toContainText('已经在这一层');
      await press('[data-floor="4"]');
      await expect(model.locator('.lift-guide text')).toHaveText(['轿厢 ↑','对重块 ↓']);
      await press('[data-floor="2"]');
      await expect(model.locator('.lift-guide text')).toHaveText(['轿厢 ↓','对重块 ↑']);
    } else {
      await press('[data-action="defocus"]');
      await expect(lab.locator('.focus-photo')).not.toHaveAttribute('data-blur','0');
      await expect(result).toContainText('芯片前');
      await press('[data-action="focus"]');
      await expect(lab.locator('.focus-photo')).toHaveAttribute('data-blur','0');
      await expect(result).toContainText('合焦');
    }
  });
}

for (const id of ['pencil','ev-circuit','tv-circuit','fridge-cooling','toilet-and-water','washing-machine']) {
  test(id + ' first experiment shows cause and effect beside the model', async ({page}, info) => {
    await page.goto(directory + '&exhibit=' + id);
    const f = page.frameLocator('[data-exhibit-frame]');
    async function press(selector: string) {
      const button = f.locator(selector);
      await expect(button).toBeInViewport({ratio:.99});
      if (info.project.use.hasTouch) await button.tap();
      else await button.click();
      await expect(f.locator(id === 'pencil' ? '#stage' : '.model-stage')).toBeInViewport({ratio:.99});
      await expect(f.locator(id === 'pencil' ? '#question' : '.first-result')).toBeInViewport({ratio:.99});
    }
    if (id === 'pencil') {
      await ready3d(page);
      await press('#find-core');
      expect((await state(page)).structure.selected).toBe('core');
      await press('#make-mark');
      const before = (await state(page)).marks;
      await press('#trace-rub');
      const after = await state(page);
      expect(after.crumbs).toBeGreaterThan(0);
      expect(after.marks[10]).toBeLessThan(before[10]);
      expect(after.marks.slice(-10)).toEqual(before.slice(-10));
      await press('#trace-back');
      return;
    }
    await expect(f.locator('.model-stage')).toHaveAttribute('data-three-ready','true',{timeout:15000});
    if (id === 'ev-circuit') {
      const arrows = f.locator('#energy-arrows');
      await press('#quick-drive');
      await expect(arrows).toBeVisible();
      await press('#brake');
      await expect(arrows).toHaveAttribute('transform', /scale\(-1/);
      await press('#park');
      await expect(arrows).toBeHidden();
    } else if (id === 'tv-circuit') {
      await press('#light-test');
      await expect(f.locator('#display-scene')).toBeHidden();
      await expect(f.locator('.first-action [data-listen]')).toBeEnabled();
      await press('#sound-test');
      await expect(f.locator('.first-action [data-listen]')).toBeDisabled();
      await press('#tv-reset');
      await expect(f.locator('#display-scene')).toBeVisible();
    } else if (id === 'fridge-cooling') {
      const start = (await f.locator('#inside-temp').textContent())!;
      await press('#door-test');
      await expect(f.locator('#inside-temp')).toHaveText(start);
      await press('#ten-minutes');
      await expect(f.locator('.first-result')).toContainText(/关门 .*°C，开门 .*°C/);
      await expect(f.locator('#inside-temp')).not.toHaveText(start);
      await press('#fridge-reset');
      await expect(f.locator('#inside-temp')).toHaveText(start);
    } else if (id === 'toilet-and-water') {
      await press('#half-test');
      await expect(f.locator('#remaining-water')).toHaveText('3.0 升');
      await press('#refill-test');
      await expect(f.locator('#inflow')).toHaveAttribute('visibility','visible');
      await press('#refill-test');
      await expect(f.locator('#inflow')).toHaveAttribute('visibility','hidden');
      await press('#full-test');
      await expect(f.locator('#remaining-water')).toHaveText('0.0 升');
    } else {
      for (const phase of ['进水','摔打洗涤','排水','高速甩干','洗完了']) {
        await press('#wash-next');
        await expect(f.locator('#wash-phase')).toHaveText(phase);
      }
      await expect(f.locator('.first-action [data-reading="water"]')).toHaveText('0%');
      await expect(f.locator('.first-action [data-reading="moisture"]')).not.toHaveText('0%');
      await press('#wash-reset');
      await expect(f.locator('#wash-phase')).toHaveText('待命');
    }
  });
}
