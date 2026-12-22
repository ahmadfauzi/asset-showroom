import { expect, test, type Page } from '@playwright/test';

// App tests for cinematic mode (PRD 17.7), against the fixture set. The runner's tests start and stop it through the
// fixture hook. The tests at the end go through the toolbar button, the C key and the inputs that stop it.

const open = async (page: Page, hash = '') => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto(`/${hash}`);
  await expect(page.locator('#loader')).toHaveClass(/done/);
  // Steady frames for the camera checks.
  await page.evaluate(() => ((window as any).showroom.gtao.enabled = false));
  return errors;
};
const hash = (page: Page) => page.evaluate(() => decodeURIComponent(location.hash));
const clock = (page: Page) => page.locator('#daylight .clock').textContent();
const undo = (page: Page) => page.locator('#toolbar [data-action="undo"]');
const redo = (page: Page) => page.locator('#toolbar [data-action="redo"]');
const room = (page: Page, name: string) => page.locator('#rooms button', { hasText: name });
const state = (page: Page) => page.evaluate(() => (window as any).showroom.cinematic() as { running: boolean; shot: number });
const start = (page: Page) => page.evaluate(() => (window as any).showroom.startCinematic());
const stop = (page: Page) => page.evaluate(() => (window as any).showroom.stopCinematic());
const camera = (page: Page) =>
  page.evaluate(() => {
    const { camera, controls } = (window as any).showroom;
    return { position: camera.position.toArray() as number[], target: controls.target.toArray() as number[] };
  });
const closeTo = (a: number[], b: number[]) => a.forEach((value, i) => expect(value).toBeCloseTo(b[i], 3));
// Turns the camera round its target at the same distance, so the wheel's ease leaves it there.
const orbit = (page: Page, radians: number) =>
  page.evaluate((radians) => {
    const { camera, controls } = (window as any).showroom;
    const offset = camera.position.clone().sub(controls.target);
    const turned = offset.clone();
    turned.x = offset.x * Math.cos(radians) + offset.z * Math.sin(radians);
    turned.z = -offset.x * Math.sin(radians) + offset.z * Math.cos(radians);
    camera.position.copy(controls.target).add(turned);
    controls.update();
  }, radians);
const ROOMS = ['living', 'bedroom', 'bathroom', 'garden'];
const H = 2.7; // wall height

test('every room has 4 to 6 shots, one from above, all inside the orbit limits', async ({ page }) => {
  for (const key of ROOMS) {
    await open(page, `#v=2&room=${key}`);
    const result = await page.evaluate(async () => {
      const { shotPosition, spherical } = await import('/src/cinematic.ts');
      const { controls, rooms } = (window as any).showroom;
      const built = rooms();
      return {
        view: built.view,
        bounds: built.bounds,
        polar: [controls.minPolarAngle, controls.maxPolarAngle],
        shots: built.shots.map((shot: any) => ({
          ...spherical(shot),
          // Where the drift starts and ends.
          start: shotPosition(shot, built.view, 0),
          end: shotPosition(shot, built.view, 1),
          target: shot.target.toArray(),
        })),
      };
    });
    const { view, bounds, polar, shots } = result;
    expect(shots.length, key).toBeGreaterThanOrEqual(4);
    expect(shots.length, key).toBeLessThanOrEqual(6);
    // From above: within about 20 degrees of straight down.
    expect(shots.some((shot) => shot.polar < 0.35), `${key} has a shot from above`).toBe(true);
    for (const [i, shot] of shots.entries()) {
      const name = `${key} shot ${i + 1}`;
      expect(shot.distance, name).toBeGreaterThanOrEqual(view.minDistance);
      expect(shot.distance, name).toBeLessThanOrEqual(view.maxDistance);
      expect(shot.polar, name).toBeGreaterThanOrEqual(polar[0]);
      expect(shot.polar, name).toBeLessThanOrEqual(polar[1]);
      for (const [x, y, z] of [shot.start, shot.end]) {
        const azimuth = Math.atan2(x - shot.target[0], z - shot.target[2]);
        expect(azimuth, name).toBeGreaterThanOrEqual(view.minAzimuth);
        expect(azimuth, name).toBeLessThanOrEqual(view.maxAzimuth);
        // Never inside the room's walls: outside the floor box, or above the walls.
        const inside = x > bounds.x0 - 0.3 && x < bounds.x1 + 0.3 && z > bounds.z0 - 0.3 && z < bounds.z1 + 0.3;
        expect(!inside || y > H + 0.2, `${name} is not inside the room`).toBe(true);
      }
      // The drift keeps the distance.
      const [x, y, z] = shot.end;
      expect(Math.hypot(x - shot.target[0], y - shot.target[1], z - shot.target[2])).toBeCloseTo(shot.distance, 6);
    }
  }
});

test('starting it moves the camera between shots and cycles the time without touching the link or undo', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  // One undo step, so the check covers an enabled Undo too.
  await page.locator('#daylight .presets button', { hasText: 'Morning' }).click();
  await expect.poll(() => clock(page)).toBe('08:00');
  const link = await hash(page);
  const steps = await page.evaluate(() => (window as any).showroom.steps());
  const canUndo = await undo(page).isEnabled();
  const canRedo = await redo(page).isEnabled();
  const before = await camera(page);
  await start(page);
  expect((await state(page)).running).toBe(true);
  await expect.poll(async () => (await state(page)).shot, { timeout: 20_000 }).toBe(1);
  const during = await camera(page);
  expect(during.position).not.toEqual(before.position);
  // The camera drifts during a shot.
  await page.waitForTimeout(1000);
  expect((await camera(page)).position).not.toEqual(during.position);
  await expect.poll(async () => (await state(page)).shot, { timeout: 20_000 }).toBe(2);
  expect(await clock(page)).not.toBe('08:00');
  expect(await hash(page)).toBe(link);
  expect(await page.evaluate(() => (window as any).showroom.steps())).toBe(steps);
  expect(await undo(page).isEnabled()).toBe(canUndo);
  expect(await redo(page).isEnabled()).toBe(canRedo);
  await stop(page);
  expect(await hash(page)).toBe(link);
  expect(errors).toEqual([]);
});

test('stopping puts back the camera, the time and the HDRI turn', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await page.locator('#daylight .presets button', { hasText: 'Golden hour' }).click();
  await expect.poll(() => clock(page)).toBe('18:30');
  await orbit(page, 0.4);
  await page.waitForTimeout(500);
  const before = await camera(page);
  const link = await hash(page);
  await start(page);
  await expect.poll(async () => (await state(page)).shot, { timeout: 20_000 }).toBe(1);
  expect(await clock(page)).not.toBe('18:30');
  await stop(page);
  expect((await state(page)).running).toBe(false);
  const after = await camera(page);
  closeTo(after.position, before.position);
  closeTo(after.target, before.target);
  expect(await clock(page)).toBe('18:30');
  // Still there a few frames later: the wheel's ease and the orbit damping leave it alone.
  await page.waitForTimeout(500);
  closeTo((await camera(page)).position, before.position);
  expect(await hash(page)).toBe(link);

  // The Garden with an HDRI sky turned to 90 degrees: the sky turns, the time doesn't, and both come back.
  await page.locator('#upload-input').setInputFiles('tests/fixtures/uploads/hdri-hdr.zip');
  await room(page, 'Garden').click();
  await expect.poll(() => hash(page)).toContain('room=garden');
  await page.locator('#tabs button', { hasText: 'Uploads' }).click();
  await expect(page.locator('.upload-swatch .swatch')).toBeEnabled({ timeout: 150_000 });
  await page.locator('.upload-swatch .swatch').click();
  await expect.poll(() => hash(page)).toMatch(/sky=u-[0-9a-f]{8}/);
  await page.getByRole('slider', { name: 'Turn sky' }).evaluate((input: HTMLInputElement) => {
    input.value = '90';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => hash(page)).toContain('sr=90');
  const turn = () => page.evaluate(() => (window as any).showroom.scene.backgroundRotation.y as number);
  expect(await turn()).toBeCloseTo(Math.PI / 2, 3);
  const gardenLink = await hash(page);
  const gardenCamera = await camera(page);
  const time = await page.evaluate(() => (window as any).showroom.committed().time);
  await start(page);
  await expect.poll(turn).not.toBeCloseTo(Math.PI / 2, 2);
  await page.waitForTimeout(1000);
  await stop(page);
  expect(await turn()).toBeCloseTo(Math.PI / 2, 3);
  closeTo((await camera(page)).position, gardenCamera.position);
  expect(await hash(page)).toBe(gardenLink);
  expect(await page.evaluate(() => (window as any).showroom.committed().time)).toBe(time);
  expect(errors).toEqual([]);
});

test('with reduced motion it cuts and the time stays', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await open(page);
  const time = await clock(page);
  await start(page);
  const shots = await page.evaluate(() => (window as any).showroom.rooms().shots.map((s: any) => s.position.toArray() as number[]));
  // The first shot shows at once, exactly, and stays still until the cut.
  closeTo((await camera(page)).position, shots[0]);
  await page.waitForTimeout(2000);
  closeTo((await camera(page)).position, shots[0]);
  await expect.poll(async () => (await state(page)).shot, { timeout: 20_000 }).toBe(1);
  closeTo((await camera(page)).position, shots[1]);
  expect(await clock(page)).toBe(time);
  await stop(page);
  expect(errors).toEqual([]);
});

test('switching rooms stops it', async ({ page }) => {
  const errors = await open(page);
  const time = await clock(page);
  await start(page);
  await page.waitForTimeout(1500);
  expect(await clock(page)).not.toBe(time);
  // The HUD is hidden while it runs and any press stops it, so the switch comes from the button's click alone.
  await room(page, 'Bedroom').evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(() => hash(page)).toContain('room=bedroom');
  expect((await state(page)).running).toBe(false);
  // The Living room kept the time it had before cinematic mode.
  await room(page, 'Living room').click();
  await expect.poll(() => hash(page)).toContain('room=living');
  expect(await clock(page)).toBe(time);
  expect(errors).toEqual([]);
});

// The toolbar button, the C key, the toast and stopping (PRD 17.7, Task 11).
const button = (page: Page) => page.locator('#toolbar [data-action="cinematic"]');
const toast = (page: Page) => page.locator('#toast');
const running = (page: Page) => expect.poll(async () => (await state(page)).running);
const STOP = 'Press any key to stop.';
const pieceTurn = (page: Page, id: string) =>
  page.evaluate((id) => (window as any).showroom.present().find((p: { id: string }) => p.id === id)?.turn as number | undefined, id);
const centre = (page: Page) => ({ x: page.viewportSize()!.width / 2, y: page.viewportSize()!.height / 2 });

test('C and the button start and stop it, and the HUD hides', async ({ page }) => {
  const errors = await open(page);
  const link = await hash(page);
  await page.keyboard.press('c');
  await running(page).toBe(true);
  await expect(page.locator('#tray')).toBeHidden();
  await expect(page.locator('#toolbar')).toBeHidden();
  await expect(page.locator('#side')).toBeHidden();
  await expect(toast(page)).toHaveText(STOP);
  await expect(toast(page)).toHaveClass(/show/);
  // The toast stays while it runs, past the 4 s other toasts last.
  await page.waitForTimeout(5000);
  await expect(toast(page)).toHaveClass(/show/);
  await page.keyboard.press('c');
  await running(page).toBe(false);
  await expect(page.locator('#tray')).toBeVisible();
  await expect(toast(page)).not.toHaveClass(/show/);

  await button(page).click();
  await running(page).toBe(true);
  await expect(page.locator('#tray')).toBeHidden();
  await page.keyboard.press('C');
  await running(page).toBe(false);
  await expect(page.locator('#toolbar')).toBeVisible();
  expect(await hash(page)).toBe(link);

  // An interface hidden with / before it starts stays hidden after it stops.
  await page.keyboard.press('/');
  await expect(page.locator('#tray')).toBeHidden();
  await page.keyboard.press('c');
  await running(page).toBe(true);
  await page.keyboard.press('c');
  await running(page).toBe(false);
  await expect(page.locator('#tray')).toBeHidden();
  await page.keyboard.press('/');
  await expect(page.locator('#tray')).toBeVisible();
  expect(errors).toEqual([]);
});

test('any key stops it and does nothing else', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  // One undo step, so Ctrl+Z would have something to undo.
  await page.locator('#daylight .presets button', { hasText: 'Morning' }).click();
  await expect.poll(() => clock(page)).toBe('08:00');
  await page.locator('#slot-list .slot.piece', { hasText: 'Pouf' }).click();
  await expect(page.locator('#model-bar')).toBeVisible();
  const turn = await pieceTurn(page, 'pouf');
  const link = await hash(page);
  const steps = await page.evaluate(() => (window as any).showroom.steps());

  for (const key of ['q', 'e', 'Delete', 'Backspace', 'ArrowUp', 'Control+z', 'r', ']', '/', '?']) {
    await page.keyboard.press('c');
    await running(page).toBe(true);
    const during = await camera(page);
    await page.keyboard.press(key);
    await running(page).toBe(false);
    // Give a key that did act time to show.
    await page.waitForTimeout(300);
    expect(await pieceTurn(page, 'pouf'), key).toBe(turn);
    expect(await hash(page), key).toBe(link);
    expect(await page.evaluate(() => (window as any).showroom.steps()), key).toBe(steps);
    expect(await clock(page), key).toBe('08:00');
    await expect(page.locator('#help'), key).toBeHidden();
    await expect(page.locator('#tray'), key).toBeVisible();
    expect((await camera(page)).position, key).not.toEqual(during.position);
  }
  // The pouf is still selected and its keys work again.
  await page.keyboard.press('e');
  await expect.poll(() => pieceTurn(page, 'pouf')).not.toBe(turn);
  expect(errors).toEqual([]);
});

test('a click, a drag and a touch stop it', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = await open(page);
  const before = await camera(page);
  const link = await hash(page);
  const { x, y } = centre(page);

  // A click on the room stops it and selects nothing.
  await page.keyboard.press('c');
  await running(page).toBe(true);
  await page.mouse.click(x, y);
  await running(page).toBe(false);
  await expect(page.locator('#chip')).toContainText('Select a surface');
  closeTo((await camera(page)).position, before.position);

  // A drag stops it and doesn't turn the room.
  await page.keyboard.press('c');
  await running(page).toBe(true);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 200, y + 100, { steps: 5 });
  await page.mouse.up();
  await running(page).toBe(false);
  await page.waitForTimeout(500);
  closeTo((await camera(page)).position, before.position);

  // A touch stops it.
  await page.keyboard.press('c');
  await running(page).toBe(true);
  await page.touchscreen.tap(x, y);
  await running(page).toBe(false);
  await expect(page.locator('#chip')).toContainText('Select a surface');
  closeTo((await camera(page)).position, before.position);
  expect(await hash(page)).toBe(link);
  expect(errors).toEqual([]);
  await context.close();
});

test('C does nothing while focus is in a size field or on the time slider', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await page.locator('#upload-input').setInputFiles('tests/fixtures/uploads/texture-metal.zip');
  await page.locator('.slot:not(.piece)', { hasText: 'Floor' }).click();
  await page.locator('#tabs button', { hasText: 'Uploads' }).click();
  await expect(page.locator('.upload-swatch .swatch')).toBeEnabled({ timeout: 150_000 });
  await page.locator('.upload-swatch .swatch').click();
  await expect.poll(() => hash(page)).toMatch(/floor=u-/);
  const width = page.getByLabel('Width (cm)');
  await width.click();
  await width.press('c');
  await width.press('C');
  await page.waitForTimeout(500);
  expect((await state(page)).running).toBe(false);
  expect(await page.evaluate(() => (window as any).showroom.cinematicLoaded())).toBe(false);
  await expect(page.locator('#tray')).toBeVisible();

  const slider = page.locator('.time input');
  await slider.focus();
  await slider.press('c');
  await page.waitForTimeout(500);
  expect((await state(page)).running).toBe(false);
  expect(errors).toEqual([]);
});

test('Copy link, Save picture, Undo and Redo do nothing while it runs', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#daylight .presets button', { hasText: 'Morning' }).click();
  await expect.poll(() => clock(page)).toBe('08:00');
  const link = await hash(page);
  const steps = await page.evaluate(() => (window as any).showroom.steps());
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.keyboard.press('c');
  await running(page).toBe(true);
  // The buttons are hidden and any press stops it, so this clicks them without a press, as a script could.
  for (const action of ['copy', 'save', 'undo', 'redo']) {
    await page.locator(`#toolbar [data-action="${action}"]`).evaluate((b: HTMLButtonElement) => b.click());
  }
  await page.waitForTimeout(1000);
  expect(downloads).toBe(0);
  await expect(toast(page)).toHaveText(STOP);
  expect((await state(page)).running).toBe(true);
  expect(await page.evaluate(() => (window as any).showroom.steps())).toBe(steps);
  await stop(page);
  expect(await hash(page)).toBe(link);
  expect(await clock(page)).toBe('08:00');
  expect(errors).toEqual([]);
});

test('the toolbar button has an accessible name and a pressed state', async ({ page }) => {
  const errors = await open(page);
  const named = page.getByRole('button', { name: 'Cinematic camera' });
  await expect(named).toBeVisible();
  await expect(named).toHaveAttribute('aria-pressed', 'false');
  await expect(named).toHaveAttribute('title', 'Cinematic camera (C)');
  await expect(named).toHaveAttribute('aria-keyshortcuts', 'C');
  // From the keyboard: Tab to it and press Enter.
  await named.focus();
  await page.keyboard.press('Enter');
  await running(page).toBe(true);
  await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift');
  await running(page).toBe(false);
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('at 375 px the toolbar still fits with the cinematic button', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const errors = await open(page);
  // Upload's longest label, while an upload runs.
  await page.locator('#toolbar [data-action="upload"]').evaluate((b) => (b.textContent = 'Uploading…'));
  const fits = await page.locator('#toolbar').evaluate((bar) => {
    const box = bar.getBoundingClientRect();
    return (
      bar.scrollWidth <= bar.clientWidth &&
      [...bar.querySelectorAll('button')].every((b) => {
        const r = b.getBoundingClientRect();
        return r.left >= box.left && r.right <= box.right;
      })
    );
  });
  expect(fits).toBe(true);
  await expect(button(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('the help lists C', async ({ page }) => {
  await open(page);
  await page.locator('#toolbar [data-action="help"]').click();
  await expect(page.locator('#help h3', { hasText: 'Cinematic camera' })).toBeVisible();
  await expect(page.locator('#help tr', { has: page.locator('kbd', { hasText: /^C$/ }) })).toContainText('cinematic camera');
});
