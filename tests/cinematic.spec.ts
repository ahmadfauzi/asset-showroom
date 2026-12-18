import { expect, test, type Page } from '@playwright/test';

// App tests for cinematic mode (PRD 17.7), against the fixture set. Until the button and the C key exist, the tests
// start and stop it through the fixture hook.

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
  await room(page, 'Bedroom').click();
  await expect.poll(() => hash(page)).toContain('room=bedroom');
  expect((await state(page)).running).toBe(false);
  // The Living room kept the time it had before cinematic mode.
  await room(page, 'Living room').click();
  await expect.poll(() => hash(page)).toContain('room=living');
  expect(await clock(page)).toBe(time);
  expect(errors).toEqual([]);
});
