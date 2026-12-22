import { expect, test, type Page } from '@playwright/test';

// Furniture editing tests from PRD 17.3 and 17.8, against the fixture set.

const open = async (page: Page, hash = '') => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto(`/${hash}`);
  await expect(page.locator('#loader')).toHaveClass(/done/);
  return errors;
};
const hash = (page: Page) => page.evaluate(() => decodeURIComponent(location.hash));

type PieceInfo = { id: string; x: number; y: number; z: number; turn: number };
const pieces = (page: Page) => page.evaluate((): PieceInfo[] => (window as any).showroom.pieces());
const piece = async (page: Page, id: string) => (await pieces(page)).find((p) => p.id === id)!;
const steps = (page: Page) => page.evaluate(() => (window as any).showroom.steps() as number);
const cameraPosition = (page: Page) => page.evaluate(() => (window as any).showroom.camera.position.toArray() as number[]);
const lamps = (page: Page) => page.evaluate(() => (window as any).showroom.rooms().lampPositions().map((p: any) => p.toArray() as number[]));
// The scene's lamp lights: all of them, and the ones placed at a lamp.
const lights = (page: Page) =>
  page.evaluate(() => (window as any).showroom.scene.children.filter((c: any) => c.isPointLight).map((c: any) => c.position.toArray() as number[]));
const bar = (page: Page) => page.locator('#model-bar');
const pieceButtons = (page: Page) => page.locator('#slot-list .slot.piece');
const pressedPieces = (page: Page) => page.locator('#slot-list .slot.piece[aria-pressed="true"]');
// The f= entries in the link, as [id, x, z, turn].
const moves = async (page: Page) =>
  [...(await hash(page)).matchAll(/[#&]f=([^&]*)/g)].map((m) => m[1].split(',')).map(([id, x, z, turn]) => [id, Number(x), Number(z), Number(turn)] as const);
const DEG = Math.PI / 180;

// Where a point in the room shows on the canvas.
const pointOnScreen = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([x, y, z]) => {
    const { camera } = (window as any).showroom;
    camera.updateMatrixWorld();
    const point = camera.position.clone().set(x, y, z).project(camera);
    return { x: ((point.x + 1) / 2) * innerWidth, y: ((1 - point.y) / 2) * innerHeight };
  }, [x, y, z]);

// A point on the canvas that shows the piece, near where its middle is, up metres above the ground.
const pointOn = (page: Page, id: string, up = 0.3) =>
  page.evaluate(
    async ([id, up]) => {
      const showroom = (window as any).showroom;
      await showroom.rooms().models;
      const group = showroom.rooms().pieces.find((p: any) => p.id === id).group;
      showroom.camera.updateMatrixWorld();
      const point = group.position.clone();
      point.y += up;
      point.project(showroom.camera);
      const cx = ((point.x + 1) / 2) * innerWidth;
      const cy = ((1 - point.y) / 2) * innerHeight;
      const canvas = document.getElementById('scene');
      for (let r = 0; r < 240; r += 3) {
        for (let a = 0; a < 16; a++) {
          const x = Math.round(cx + r * Math.cos((a * Math.PI) / 8));
          const y = Math.round(cy + r * Math.sin((a * Math.PI) / 8));
          if (document.elementFromPoint(x, y) === canvas && showroom.pieceAt(x, y) === id) return { x, y };
        }
      }
      throw new Error(`${id} is not on screen`);
    },
    [id, up] as const,
  );

// Where to release a drag that pressed the piece at `press`, so that the piece's middle lands at (x, z). A drag
// keeps the offset between the piece and the point where the pointer's ray meets the plane at the piece's height.
const releaseFor = (page: Page, press: { x: number; y: number }, id: string, x: number, z: number) =>
  page.evaluate(
    ({ press, id, x, z }) => {
      const { camera, rooms } = (window as any).showroom;
      camera.updateMatrixWorld();
      const { position } = rooms().pieces.find((p: any) => p.id === id).group;
      const ray = camera.position.clone().set((press.x / innerWidth) * 2 - 1, -(press.y / innerHeight) * 2 + 1, 0.5).unproject(camera).sub(camera.position);
      const grab = camera.position.clone().addScaledVector(ray, (position.y - camera.position.y) / ray.y);
      const target = grab.clone().set(x - position.x + grab.x, position.y, z - position.z + grab.z).project(camera);
      return { x: ((target.x + 1) / 2) * innerWidth, y: ((1 - target.y) / 2) * innerHeight };
    },
    { press, id, x, z },
  );

const drag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }, moves = 8) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: moves });
  await page.mouse.up();
};
const click = async (page: Page, at: { x: number; y: number }) => page.mouse.click(at.x, at.y);

// A second finger: it presses on the canvas, then moves and lifts on the window, as the browser sends them.
const finger = (page: Page, type: 'pointerdown' | 'pointermove' | 'pointerup', at: { x: number; y: number }) =>
  page.evaluate(
    ({ type, x, y }) => {
      const target = type === 'pointerdown' ? document.getElementById('scene')! : window;
      target.dispatchEvent(new PointerEvent(type, { pointerId: 99, pointerType: 'touch', isPrimary: false, button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true }));
    },
    { type, x: at.x, y: at.y },
  );
const orbitOn = (page: Page) => page.evaluate(() => (window as any).showroom.controls.enabled as boolean);

// While one drag holds, a second finger on a piece starts no drag. Lifting it doesn't turn orbit back on; the end of
// the first drag does.
const secondFinger = async (page: Page, hold: { x: number; y: number }, other: { x: number; y: number }) => {
  const armchair = await piece(page, 'armchair');
  await page.mouse.move(hold.x, hold.y);
  await page.mouse.down();
  await finger(page, 'pointerdown', other);
  await finger(page, 'pointermove', { x: other.x + 120, y: other.y });
  await finger(page, 'pointerup', { x: other.x + 120, y: other.y });
  expect(await orbitOn(page)).toBe(false);
  await page.mouse.move(hold.x + 60, hold.y + 20, { steps: 5 });
  await page.mouse.up();
  expect(await orbitOn(page)).toBe(true);
  expect(await piece(page, 'armchair')).toEqual(armchair);
};

test('a piece can be dragged to a new spot, as one undo step', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  const sofa = await piece(page, 'sofa');
  const camera = await cameraPosition(page);
  const before = await steps(page);
  const from = await pointOn(page, 'sofa', 0.45);
  await drag(page, from, { x: from.x + 100, y: from.y });
  await expect.poll(() => hash(page)).toMatch(/[#&]f=sofa,/);
  const moved = await piece(page, 'sofa');
  expect(Math.abs(moved.x - sofa.x)).toBeGreaterThan(0.05);
  const [[, x, z, turn]] = await moves(page);
  expect([x, z, turn]).toEqual([moved.x, moved.z, 0]);
  const after = await cameraPosition(page);
  for (let i = 0; i < 3; i++) expect(after[i]).toBeCloseTo(camera[i], 3);
  expect(await steps(page)).toBe(before + 1);
  await page.keyboard.press('Control+z');
  await expect.poll(() => hash(page)).not.toMatch(/[#&]f=/);
  expect(await piece(page, 'sofa')).toEqual(sofa);
  expect(errors).toEqual([]);
});

test('keys move, turn and remove a selected piece, one undo step each', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  await click(page, await pointOn(page, 'armchair', 0.45));
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toHaveAttribute('aria-label', 'Selected piece');
  await expect(pressedPieces(page)).toHaveText(['Armchair']);
  const before = await steps(page);
  const hashes = [await hash(page)];
  const press = async (key: string) => {
    await page.keyboard.press(key);
    await expect.poll(() => hash(page)).not.toBe(hashes.at(-1));
    hashes.push(await hash(page));
  };
  const start = await piece(page, 'armchair');
  await press('ArrowUp');
  const moved = await piece(page, 'armchair');
  expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeCloseTo(0.1, 1);
  expect(await moves(page)).toEqual([['armchair', moved.x, moved.z, 0]]);
  await press('E');
  expect((await moves(page))[0][3]).toBe(15);
  expect((await piece(page, 'armchair')).turn).toBeCloseTo(start.turn + 15 * DEG, 6);
  await press('E');
  expect((await moves(page))[0][3]).toBe(30);
  await press('Q');
  expect((await moves(page))[0][3]).toBe(15);
  await press('Delete');
  expect(await hash(page)).toContain('fr=armchair');
  expect(await moves(page)).toEqual([]);
  await expect(bar(page)).toBeHidden();
  await expect(pieceButtons(page).filter({ hasText: 'Armchair' })).toHaveCount(0);
  expect(await steps(page)).toBe(before + 5);
  // Each undo step takes back one key.
  for (let i = hashes.length - 2; i >= 0; i--) {
    await page.keyboard.press('Control+z');
    await expect.poll(() => hash(page)).toBe(hashes[i]);
  }
  expect(await piece(page, 'armchair')).toEqual(start);
  await expect(pieceButtons(page).filter({ hasText: 'Armchair' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('a second pointer on a piece does not drag it while another piece drags', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  await secondFinger(page, await pointOn(page, 'sofa', 0.45), await pointOn(page, 'armchair', 0.45));
  await expect.poll(() => hash(page)).toMatch(/[#&]f=sofa,/);
  expect((await moves(page)).map(([id]) => id)).toEqual(['sofa']);
  expect(errors).toEqual([]);
});

test('a second pointer on a piece does not drag it while a model drags, and the bar has an accessible name for each', async ({ page }) => {
  test.slow();
  const errors = await open(page, '#v=2&room=living');
  await page.locator('#upload-input').setInputFiles('tests/fixtures/uploads/model-glb.zip');
  await page.locator('#tabs button', { hasText: 'Uploads' }).click();
  await expect(page.locator('.upload-swatch')).toHaveCount(1, { timeout: 150_000 });
  await page.locator('.upload-swatch .swatch').dragTo(page.locator('#scene'), { targetPosition: await pointOnScreen(page, 1, 0, 1.2) });
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toHaveAttribute('aria-label', 'Selected model');
  const placed = () => page.evaluate(() => (window as any).showroom.placed() as { x: number; y: number; z: number }[]);
  const [model] = await placed();
  await secondFinger(page, await pointOnScreen(page, model.x, model.y + 0.25, model.z), await pointOn(page, 'armchair', 0.45));
  await expect.poll(async () => (await placed())[0].x).not.toBe(model.x);
  expect(await moves(page)).toEqual([]);
  await pieceButtons(page).filter({ hasText: 'Pouf' }).click();
  await expect(bar(page)).toHaveAttribute('aria-label', 'Selected piece');
  expect(errors).toEqual([]);
});

test('a second press before the editing code loads does not drag or turn orbit back on', async ({ page }) => {
  // The editing code waits until the test lets it load.
  let letLoad!: () => void;
  const held = new Promise<void>((resolve) => (letLoad = resolve));
  await page.route(/\/src\/furniture\/edit\.ts/, async (route) => {
    await held;
    await route.continue();
  });
  const errors = await open(page, '#v=2&room=living');
  const armchair = await piece(page, 'armchair');
  const sofa = await pointOn(page, 'sofa', 0.45);
  const other = await pointOn(page, 'armchair', 0.45);
  await page.mouse.move(sofa.x, sofa.y);
  await page.mouse.down();
  await finger(page, 'pointerdown', other);
  await finger(page, 'pointerup', other);
  expect(await orbitOn(page)).toBe(false);
  const loaded = page.waitForResponse(/\/src\/furniture\/edit\.ts/);
  letLoad();
  await loaded;
  await page.waitForTimeout(1000); // the module runs
  expect(await orbitOn(page)).toBe(false);
  await page.mouse.move(sofa.x + 100, sofa.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => hash(page)).toMatch(/[#&]f=sofa,/);
  expect(await orbitOn(page)).toBe(true);
  expect(await piece(page, 'armchair')).toEqual(armchair);
  expect((await moves(page)).map(([id]) => id)).toEqual(['sofa']);
  expect(errors).toEqual([]);
});

test("a rock's first turn is 15 degrees from where it was built", async ({ page }) => {
  const errors = await open(page, '#v=2&room=garden');
  const rock = await piece(page, 'rock-1');
  expect(rock.turn).toBeCloseTo(0.6, 6);
  await click(page, await pointOn(page, 'rock-1', 0.2));
  await expect(pressedPieces(page)).toHaveCount(1);
  await page.keyboard.press('e');
  await expect.poll(() => hash(page)).toMatch(/[#&]f=rock-1,/);
  expect(await moves(page)).toEqual([['rock-1', 3.4, 1.6, 15]]);
  expect((await piece(page, 'rock-1')).turn).toBeCloseTo(0.6 + 15 * DEG, 6);
  expect(errors).toEqual([]);
});

test('a piece stays at its last good spot over a wall, the sky and off the ground', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  const sofa = await piece(page, 'sofa');
  const before = await hash(page);
  const from = await pointOn(page, 'sofa', 0.45);
  const offPlinth = await pointOnScreen(page, 5.5, 0, 4);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  // Straight to the top of the canvas (a wall or the sky), then past the plinth edge.
  await page.mouse.move(from.x, 2);
  expect(await piece(page, 'sofa')).toEqual(sofa);
  await page.mouse.move(offPlinth.x, offPlinth.y);
  expect(await piece(page, 'sofa')).toEqual(sofa);
  await page.mouse.up();
  expect(await piece(page, 'sofa')).toEqual(sofa);
  expect(await hash(page)).toBe(before);
  expect(before).not.toContain('NaN');
  expect(errors).toEqual([]);
});

test('pieces that sit on others move with them', async ({ page }) => {
  test.slow(); // two rooms
  const errors = await open(page, '#v=2&room=living');
  // The plant is the last child of the coffee table's group.
  const plant = () =>
    page.evaluate(() => {
      const group = (window as any).showroom.rooms().pieces.find((p: any) => p.id === 'coffee-table').group;
      const model = group.children.at(-1);
      return model.getWorldPosition(model.position.clone()).toArray() as number[];
    });
  const table = await piece(page, 'coffee-table');
  const plantBefore = await plant();
  const from = await pointOn(page, 'coffee-table', 0.36);
  await drag(page, from, { x: from.x - 80, y: from.y + 40 });
  await expect.poll(() => hash(page)).toMatch(/[#&]f=coffee-table,/);
  const moved = await piece(page, 'coffee-table');
  const plantAfter = await plant();
  expect(plantAfter[0] - plantBefore[0]).toBeCloseTo(moved.x - table.x, 6);
  expect(plantAfter[2] - plantBefore[2]).toBeCloseTo(moved.z - table.z, 6);

  // A nightstand's lamp, and its light, go with it.
  await page.locator('#rooms button', { hasText: 'Bedroom' }).click();
  await expect.poll(() => hash(page)).toContain('room=bedroom');
  const lampsBefore = await lamps(page);
  const lightCount = (await lights(page)).length;
  const stand = await pointOn(page, 'nightstand-2', 0.3);
  await drag(page, stand, { x: stand.x + 60, y: stand.y + 60 });
  await expect.poll(() => hash(page)).toMatch(/[#&]f=nightstand-2,/);
  const lampsAfter = await lamps(page);
  expect(lampsAfter).toHaveLength(lampsBefore.length);
  const changed = lampsAfter.filter((p, i) => p.some((v, k) => Math.abs(v - lampsBefore[i][k]) > 1e-6));
  expect(changed).toHaveLength(1);
  // A lamp light stands at the moved lamp, and the number of lights is the same.
  const now = await lights(page);
  expect(now).toHaveLength(lightCount);
  expect(now.some((p) => p.every((v, k) => Math.abs(v - changed[0][k]) < 1e-6))).toBe(true);
  expect(errors).toEqual([]);
});

test('a path light stays on the lawn or the path', async ({ page }) => {
  const errors = await open(page, '#v=2&room=garden');
  // Onto the deck: it stops before the deck, on the lawn.
  const from = await pointOn(page, 'path-light-1', 0.3);
  await drag(page, from, await releaseFor(page, from, 'path-light-1', -3.5, -3), 20);
  await expect.poll(() => hash(page)).toMatch(/[#&]f=path-light-1,/);
  const stopped = await piece(page, 'path-light-1');
  expect(stopped.z).toBeGreaterThan(-1.62);
  expect(stopped.y).toBe(0);
  // Onto the path: it stands on the slabs.
  const light = await pointOn(page, 'path-light-1', 0.3);
  await drag(page, light, await releaseFor(page, light, 'path-light-1', -2.15, 2.5), 20);
  await expect.poll(async () => (await piece(page, 'path-light-1')).y).toBeCloseTo(0.03, 6);
  const [[id, x, z]] = await moves(page);
  expect([id, Math.abs(x + 2.15) < 0.05, Math.abs(z - 2.5) < 0.05]).toEqual(['path-light-1', true, true]);
  expect(await hash(page)).not.toContain('NaN');
  expect(errors).toEqual([]);
});

test('the table set can go from the deck to the lawn', async ({ page }) => {
  const errors = await open(page, '#v=2&room=garden');
  expect((await piece(page, 'table-set')).y).toBeCloseTo(0.18, 6);
  const from = await pointOn(page, 'table-set', 0.6);
  await drag(page, from, await releaseFor(page, from, 'table-set', -3.5, 1.5), 20);
  await expect.poll(() => hash(page)).toMatch(/[#&]f=table-set,/);
  expect((await piece(page, 'table-set')).y).toBe(0);
  const [[id, x, z]] = await moves(page);
  expect([id, Math.abs(x + 3.5) < 0.05, Math.abs(z - 1.5) < 0.05]).toEqual(['table-set', true, true]);
  await page.keyboard.press('Control+z');
  await expect.poll(() => hash(page)).not.toMatch(/[#&]f=/);
  expect((await piece(page, 'table-set')).y).toBeCloseTo(0.18, 6);
  expect(errors).toEqual([]);
});

test('the wall-mounted Bathroom items are not pieces', async ({ page }) => {
  const errors = await open(page, '#v=2&room=bathroom');
  // The mirror, a towel and the shower screen.
  for (const [x, y, z] of [[1.175, 1.6, -1.7], [-0.42, 1.2, -1.63], [-0.8, 1.6, -1.25]]) {
    const at = await pointOnScreen(page, x, y, z);
    expect(await page.evaluate(([x, y]) => (window as any).showroom.pieceAt(x, y), [at.x, at.y])).toBeNull();
    await click(page, at);
    await expect(bar(page)).toBeHidden();
    await expect(pressedPieces(page)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("a removed lamp's light is gone", async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  const before = await lamps(page);
  const lightCount = (await lights(page)).length;
  await pieceButtons(page).filter({ hasText: 'Floor lamp' }).click();
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('Delete');
  await expect.poll(() => hash(page)).toContain('fr=floor-lamp');
  expect(await lamps(page)).toHaveLength(before.length - 1);
  expect(await lights(page)).toHaveLength(lightCount);
  expect(errors).toEqual([]);
});

test('pieces are listed in the slot panel and can be picked with the keyboard', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  await expect(pieceButtons(page)).toHaveText([
    'Sofa',
    'Armchair',
    'Coffee table',
    'Rug',
    'Pouf',
    'Sideboard',
    'Floor lamp',
    'Dining table',
    'Dining chair 1',
    'Dining chair 2',
    'Dining chair 3',
    'Dining chair 4',
  ]);
  await pieceButtons(page).first().click();
  await expect(pieceButtons(page).first()).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await expect(pieceButtons(page).nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(pieceButtons(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(pieceButtons(page).first()).toHaveAttribute('aria-pressed', 'false');
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('e');
  await expect.poll(() => moves(page)).toHaveLength(1);
  expect((await moves(page))[0][0]).toBe('armchair');
  expect((await moves(page))[0][3]).toBe(15);
  expect(errors).toEqual([]);
});

test('selecting a piece clears the selected model and the other way round', async ({ page }) => {
  test.slow();
  const errors = await open(page, '#v=2&room=living');
  await page.locator('#upload-input').setInputFiles('tests/fixtures/uploads/model-glb.zip');
  await page.locator('#tabs button', { hasText: 'Uploads' }).click();
  await expect(page.locator('.upload-swatch')).toHaveCount(1, { timeout: 150_000 });
  await page.locator('.upload-swatch .swatch').click();
  const model = page.locator('#slot-list .slot.model');
  await expect(model).toHaveAttribute('aria-pressed', 'true');
  await pieceButtons(page).filter({ hasText: 'Pouf' }).click();
  await expect(model).toHaveAttribute('aria-pressed', 'false');
  await expect(pressedPieces(page)).toHaveText(['Pouf']);
  await model.click();
  await expect(model).toHaveAttribute('aria-pressed', 'true');
  await expect(pressedPieces(page)).toHaveCount(0);
  // The keys act on the model only.
  await page.keyboard.press('e');
  await expect.poll(() => hash(page)).toMatch(/&m=[^&]*,15$|&m=[^&]*,15&/);
  expect(await moves(page)).toEqual([]);
  // The model buttons stay above the piece buttons.
  const classes = await page.locator('#slot-list .slot').evaluateAll((buttons) => buttons.map((b) => b.className));
  expect(classes.indexOf('slot model')).toBeLessThan(classes.indexOf('slot piece'));
  expect(errors).toEqual([]);
});

test("arrow keys on the time slider don't move a selected piece, and Esc deselects", async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  await pieceButtons(page).filter({ hasText: 'Pouf' }).click();
  await expect(bar(page)).toBeVisible();
  const slider = page.getByRole('slider', { name: 'Time of day' });
  await slider.focus();
  const time = (await hash(page)).match(/t=[^&]*/)?.[0];
  await slider.press('ArrowRight');
  await expect.poll(async () => (await hash(page)).match(/t=[^&]*/)?.[0]).not.toBe(time);
  await slider.press('e');
  await slider.press('Backspace');
  await slider.press('Delete');
  await expect(slider).toBeFocused();
  expect(await hash(page)).not.toMatch(/[#&]f[ra]?=/);
  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeHidden();
  await expect(pressedPieces(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

const LINK = '#v=2&room=living&f=sofa,1.00,0.50,30&fr=pouf&fa=armchair,0.50,1.00,90&t=12';

test('a link with f, fr and fa restores the room after a reload, before the loader finishes', async ({ page }) => {
  test.slow(); // two loads
  // What the room holds at the moment the loader hides.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.getElementById('loader')?.classList.contains('done')) return;
      observer.disconnect();
      const w = window as any;
      w.atDone = {
        pieces: w.showroom.pieces(),
        buttons: [...document.querySelectorAll('#slot-list .slot.piece')].map((b) => b.textContent),
        meshes: (() => {
          let count = 0;
          w.showroom.rooms().group.traverse((o: any) => o.isMesh && count++);
          return count;
        })(),
      };
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  const errors = await open(page, LINK);
  const atDone = await page.evaluate(() => (window as any).atDone);
  const sofa = atDone.pieces.find((p: PieceInfo) => p.id === 'sofa');
  expect([sofa.x, sofa.z]).toEqual([1, 0.5]);
  expect(sofa.turn).toBeCloseTo(30 * DEG, 6);
  expect(atDone.buttons).not.toContain('Pouf');
  expect(atDone.buttons).toContain('Armchair 2');
  expect(await hash(page)).toContain('f=sofa,1.00,0.50,30&fr=pouf&fa=armchair,0.50,1.00,90&');
  // After a reload the room is the same.
  await page.reload();
  await expect(page.locator('#loader')).toHaveClass(/done/);
  expect(await page.evaluate(() => (window as any).atDone)).toEqual(atDone);
  expect(errors).toEqual([]);
});

test('undo after a reload still restores a piece', async ({ page }) => {
  const errors = await open(page, LINK);
  const sofa = await piece(page, 'sofa');
  const link = await hash(page);
  await pieceButtons(page).filter({ hasText: 'Sofa' }).click();
  await page.keyboard.press('e');
  await expect.poll(async () => (await moves(page))[0]).toEqual(['sofa', 1, 0.5, 45]);
  await page.keyboard.press('Control+z');
  await expect.poll(() => hash(page)).toBe(link);
  expect(await piece(page, 'sofa')).toEqual(sofa);
  expect(errors).toEqual([]);
});

test('a v3 link opens as before and does not fetch the editing code', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.getElementById('loader')?.classList.contains('done')) return;
      observer.disconnect();
      (window as any).requestsAtDone = performance.getEntriesByType('resource').map((entry) => entry.name);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  const link = '#v=2&room=living&floor=oak-fixture&t=12';
  const errors = await open(page, link);
  const atDone: string[] = await page.evaluate(() => (window as any).requestsAtDone);
  expect(atDone.filter((url) => url.includes('/src/furniture/edit'))).toEqual([]);
  expect(atDone.some((url) => url.includes('/src/main.ts'))).toBe(true);
  expect(await hash(page)).not.toMatch(/[#&]f[ra]?=/);
  expect(errors).toEqual([]);
});

test.describe('on a narrow touch screen', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test('on a narrow screen a tapped piece shows the bar', async ({ page }) => {
    const errors = await open(page, '#v=2&room=living');
    const at = await pointOn(page, 'sofa', 0.45);
    await page.touchscreen.tap(at.x, at.y);
    await expect(bar(page)).toBeVisible();
    await page.waitForTimeout(500); // the bar is moved each frame
    const box = (await bar(page).boundingBox())!;
    const tray = (await page.locator('#tray').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y + box.height).toBeLessThanOrEqual(812);
    expect(box.y + box.height <= tray.y || tray.y + tray.height <= box.y).toBe(true);
    expect(errors).toEqual([]);
  });
});

// The Furniture tab: adding pieces, putting removed ones back and putting the room back (PRD 17.4), and placed
// models on pieces that change (PRD 17.3).
const furnitureTab = (page: Page) => page.locator('#tabs button', { hasText: 'Furniture' });
const typeSwatches = (page: Page) => page.locator('#furniture-swatches .swatch');
const typeSwatch = (page: Page, name: string) => typeSwatches(page).filter({ has: page.locator('.label', { hasText: new RegExp(`^${name}$`) }) });
const swatchNames = (page: Page) => typeSwatches(page).locator('.label').allTextContents();
const putBack = (page: Page) => page.locator('#furniture-swatches .reset');
const toast = (page: Page) => page.locator('#toast');
const openFurniture = async (page: Page) => {
  await furnitureTab(page).click();
  await expect(typeSwatches(page).first()).toBeVisible();
};
// The fa= entries in the link, as [type, x, z, turn].
const adds = async (page: Page) =>
  [...(await hash(page)).matchAll(/[#&]fa=([^&]*)/g)].map((m) => m[1].split(',')).map(([type, x, z, turn]) => [type, Number(x), Number(z), Number(turn)] as const);
// The pieces in the room now, added copies included. A copy's id has a + in it.
const present = (page: Page) => page.evaluate((): (PieceInfo & { type: string })[] => (window as any).showroom.present());
const copies = async (page: Page) => (await present(page)).filter((p) => p.id.includes('+'));
type Placement = { id: string; x: number; y: number; z: number; turn: number };
const placed = (page: Page) => page.evaluate((): Placement[] => (window as any).showroom.placed());

test("the Furniture tab lists the room's own types", async ({ page }) => {
  test.slow(); // two rooms
  const errors = await open(page, '#v=2&room=living');
  // It is never dimmed, even with a surface selected, and it stays open when a surface is picked.
  await page.locator('#slot-list .slot:not(.piece)').first().click();
  await expect(furnitureTab(page)).toBeEnabled();
  await openFurniture(page);
  await expect(page.locator('#swatches')).toBeHidden();
  await expect(putBack(page)).toBeVisible();
  expect(await swatchNames(page)).toEqual(expect.arrayContaining(['Sofa', 'Armchair', 'Dining chair', 'Floor lamp']));
  expect(await swatchNames(page)).not.toContain('Bathtub');
  // One swatch per type: four dining chairs give one.
  expect((await swatchNames(page)).filter((name) => name === 'Dining chair')).toHaveLength(1);
  // Each swatch gets a picture of its piece.
  await expect(typeSwatch(page, 'Sofa').locator('img')).toBeVisible();
  await page.locator('#slot-list .slot:not(.piece)').nth(1).click();
  await expect(page.locator('#furniture-swatches')).toBeVisible();
  await page.locator('#rooms button', { hasText: 'Bathroom' }).click();
  await expect.poll(() => hash(page)).toContain('room=bathroom');
  await openFurniture(page);
  await expect.poll(() => swatchNames(page)).toContain('Bathtub');
  expect(await swatchNames(page)).not.toContain('Sofa');
  expect(errors).toEqual([]);
});

test('clicking a swatch adds a copy in the middle of the view, or the floor centre', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  await openFurniture(page);
  const before = await steps(page);
  // Where the middle of the view meets the floor. Furniture in the way doesn't count.
  const middle = await page.evaluate(() => {
    const { camera } = (window as any).showroom;
    camera.updateMatrixWorld();
    const ray = camera.position.clone().set(0, 0, 0.5).unproject(camera).sub(camera.position);
    const point = camera.position.clone().addScaledVector(ray, -camera.position.y / ray.y);
    return [point.x, point.z];
  });
  await typeSwatch(page, 'Armchair').click();
  await expect.poll(() => adds(page)).toHaveLength(1);
  const [[type, x, z, turn]] = await adds(page);
  expect([type, turn]).toEqual(['armchair', 0]);
  expect(x).toBeCloseTo(middle[0], 1);
  expect(z).toBeCloseTo(middle[1], 1);
  const [copy] = await copies(page);
  expect([copy.type, copy.x, copy.y, copy.z]).toEqual(['armchair', x, 0, z]);
  expect(await steps(page)).toBe(before + 1);
  // The copy is selected, and named after the built one.
  await expect(bar(page)).toBeVisible();
  await expect(pressedPieces(page)).toHaveText(['Armchair 2']);
  // Look straight at the back wall, then click in the same task, before the orbit limits turn the camera back.
  await page.evaluate(() => {
    const { camera } = (window as any).showroom;
    camera.position.set(0, 1.5, 0);
    camera.lookAt(0, 1.5, -2.5);
    camera.updateMatrixWorld();
    document.querySelector<HTMLButtonElement>('#furniture-swatches .swatch[data-type="armchair"]')!.click();
  });
  await expect.poll(() => adds(page)).toHaveLength(2);
  expect((await adds(page))[1]).toEqual(['armchair', 0, 0, 0]);
  await expect(pressedPieces(page)).toHaveText(['Armchair 3']);
  expect(await steps(page)).toBe(before + 2);
  await page.keyboard.press('r');
  // An added copy moves, turns and goes like a built piece, and undo brings it back.
  await page.keyboard.press('e');
  await expect.poll(async () => (await adds(page))[1]).toEqual(['armchair', 0, 0, 15]);
  await page.keyboard.press('Delete');
  await expect.poll(() => adds(page)).toHaveLength(1);
  await page.keyboard.press('Control+z');
  await expect.poll(() => adds(page)).toHaveLength(2);
  expect(await hash(page)).not.toContain('NaN');
  expect(errors).toEqual([]);
});

test('dragging a swatch onto the floor adds a copy there', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  await openFurniture(page);
  await typeSwatch(page, 'Pouf').dragTo(page.locator('#scene'), { targetPosition: await pointOnScreen(page, 1, 0, 1.2) });
  await expect.poll(() => adds(page)).toHaveLength(1);
  const [[type, x, z, turn]] = await adds(page);
  expect([type, turn]).toEqual(['pouf', 0]);
  expect(x).toBeCloseTo(1, 1);
  expect(z).toBeCloseTo(1.2, 1);
  await expect(pressedPieces(page)).toHaveText(['Pouf 2']);
  expect(errors).toEqual([]);
});

test('the 11th added piece is refused', async ({ page }) => {
  test.slow();
  const errors = await open(page, '#v=2&room=living');
  await openFurniture(page);
  for (let i = 1; i <= 10; i++) {
    await typeSwatch(page, 'Pouf').click();
    await expect.poll(() => adds(page)).toHaveLength(i);
  }
  const before = await steps(page);
  await typeSwatch(page, 'Pouf').click();
  await expect(toast(page)).toHaveText('This room has 10 added pieces. Remove one first.');
  expect(await adds(page)).toHaveLength(10);
  expect(await steps(page)).toBe(before);
  expect(await copies(page)).toHaveLength(10);
  expect(errors).toEqual([]);
});

test('a lamp past the lamp limit is refused', async ({ page }) => {
  test.slow(); // two rooms
  // The Garden's 4 path lights fill the lamp lights.
  const errors = await open(page, '#v=2&room=garden');
  await openFurniture(page);
  await typeSwatch(page, 'Path light').click();
  await expect(toast(page)).toHaveText('This room has 4 lamps. Remove one first.');
  expect(await adds(page)).toEqual([]);
  // The Living room has 2 lamps (the floor lamp and the dining table's pendant), so it takes 2 more.
  await page.locator('#rooms button', { hasText: 'Living room' }).click();
  await expect.poll(() => hash(page)).toContain('room=living');
  await openFurniture(page);
  for (let i = 1; i <= 2; i++) {
    await typeSwatch(page, 'Floor lamp').click();
    await expect.poll(() => adds(page)).toHaveLength(i);
  }
  await page.evaluate(() => (document.getElementById('toast')!.textContent = ''));
  await typeSwatch(page, 'Dining table').click();
  await expect(toast(page)).toHaveText('This room has 4 lamps. Remove one first.');
  expect(await adds(page)).toHaveLength(2);
  // Every lamp has a light: 4 lamps, and the copies' lights stand at their shades.
  await expect.poll(async () => (await lamps(page)).length).toBe(4);
  const shades = await lamps(page);
  const now = await lights(page);
  for (const shade of shades) expect(now.some((p) => p.every((v, k) => Math.abs(v - shade[k]) < 1e-6))).toBe(true);
  // A non-lamp piece still goes in.
  await typeSwatch(page, 'Pouf').click();
  await expect.poll(() => adds(page)).toHaveLength(3);
  expect(errors).toEqual([]);
});

test('a removed built piece comes back from its swatch without counting', async ({ page }) => {
  // The pouf is removed and the room already has 10 added copies.
  const errors = await open(page, `#v=2&room=living&fr=pouf${'&fa=armchair,0.00,0.00,0'.repeat(10)}`);
  const home = await piece(page, 'pouf');
  await openFurniture(page);
  const before = await steps(page);
  await typeSwatch(page, 'Pouf').click();
  await expect.poll(() => hash(page)).not.toContain('fr=pouf');
  expect(await hash(page)).not.toContain('fa=pouf');
  expect(await adds(page)).toHaveLength(10);
  expect(await steps(page)).toBe(before + 1);
  expect([home.x, home.z, home.turn]).toEqual([1.2, 0.2, 0]);
  expect(await piece(page, 'pouf')).toEqual(home);
  await expect(pressedPieces(page)).toHaveText(['Pouf']);
  // With none removed, the 11th copy is refused.
  await typeSwatch(page, 'Pouf').click();
  await expect(toast(page)).toHaveText('This room has 10 added pieces. Remove one first.');
  await page.keyboard.press('Control+z');
  await expect.poll(() => hash(page)).toContain('fr=pouf');
  expect(errors).toEqual([]);
});

test('Put furniture back is one undo step', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  const start = await pieces(page);
  const link = await hash(page);
  await openFurniture(page);
  // Move two pieces, remove one and add one.
  const select = async (name: string) => {
    await pieceButtons(page).filter({ hasText: new RegExp(`^${name}$`) }).click();
    await expect(pressedPieces(page)).toHaveText([name]);
  };
  await select('Armchair');
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => hash(page)).toMatch(/[#&]f=armchair,/);
  await select('Pouf');
  await page.keyboard.press('e');
  await expect.poll(() => hash(page)).toMatch(/[#&]f=pouf,/);
  await select('Floor lamp');
  await page.keyboard.press('Delete');
  await expect.poll(() => hash(page)).toContain('fr=floor-lamp');
  await typeSwatch(page, 'Sofa').click();
  await expect.poll(() => adds(page)).toHaveLength(1);
  const changed = await hash(page);
  const before = await steps(page);
  await putBack(page).click();
  await expect.poll(() => hash(page)).toBe(link);
  expect(await hash(page)).not.toMatch(/[#&]f[ra]?=/);
  expect(await steps(page)).toBe(before + 1);
  expect(await pieces(page)).toEqual(start);
  expect(await copies(page)).toEqual([]);
  await expect(pieceButtons(page).filter({ hasText: 'Floor lamp' })).toHaveCount(1);
  await expect(bar(page)).toBeHidden();
  // One undo brings every change back.
  await page.keyboard.press('Control+z');
  await expect.poll(() => hash(page)).toBe(changed);
  expect(await copies(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('added pieces come back after a reload', async ({ page }) => {
  test.slow(); // two loads
  const errors = await open(page, '#v=2&room=living');
  await openFurniture(page);
  await typeSwatch(page, 'Armchair').click();
  await expect.poll(() => adds(page)).toHaveLength(1);
  await typeSwatch(page, 'Pouf').dragTo(page.locator('#scene'), { targetPosition: await pointOnScreen(page, 1, 0, 1.2) });
  await expect.poll(() => adds(page)).toHaveLength(2);
  await page.keyboard.press('e');
  await expect.poll(async () => (await adds(page))[1][3]).toBe(15);
  const link = await hash(page);
  const without = (list: (PieceInfo & { type: string })[]) => list.map(({ id: _id, ...rest }) => rest);
  const before = without(await copies(page));
  await page.reload();
  await expect(page.locator('#loader')).toHaveClass(/done/);
  expect(await hash(page)).toBe(link);
  await expect.poll(async () => without(await copies(page))).toEqual(before);
  await expect(pieceButtons(page).filter({ hasText: /^Armchair [12]$/ })).toHaveCount(2);
  expect(errors).toEqual([]);
});

test.describe('placed models on pieces', () => {
  test.describe.configure({ mode: 'serial' });
  let page: Page;
  let errors: string[];
  // Each model by where it was dropped: on the coffee table, and on the sideboard.
  const onTable = async () => (await placed(page))[0];
  const onSideboard = async () => (await placed(page))[1];

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });
  test.afterAll(() => page.close());

  test('a model on a table drops when the table moves or is removed, in the same undo step', async () => {
    test.slow(); // an upload
    errors = await open(page, '#v=2&room=living');
    await page.locator('#upload-input').setInputFiles('tests/fixtures/uploads/model-glb.zip');
    await page.locator('#tabs button', { hasText: 'Uploads' }).click();
    await expect(page.locator('.upload-swatch')).toHaveCount(1, { timeout: 150_000 });
    const swatch = page.locator('.upload-swatch .swatch');
    // The coffee table's top is at about 0.36 m, the sideboard's at 0.7 m.
    await swatch.dragTo(page.locator('#scene'), { targetPosition: await pointOnScreen(page, -0.5, 0.36, -0.7) });
    await expect.poll(async () => (await placed(page)).length).toBe(1);
    await swatch.dragTo(page.locator('#scene'), { targetPosition: await pointOnScreen(page, -3.25, 0.7, -0.4) });
    await expect.poll(async () => (await placed(page)).length).toBe(2);
    const table = await onTable();
    const sideboard = await onSideboard();
    expect(table.y).toBeGreaterThan(0.3);
    expect(sideboard.y).toBeGreaterThan(0.6);

    // Moving the sofa changes neither model.
    const sofa = await pointOn(page, 'sofa', 0.45);
    await drag(page, sofa, { x: sofa.x + 60, y: sofa.y });
    await expect.poll(() => hash(page)).toMatch(/[#&]f=sofa,/);
    expect(await placed(page)).toEqual([table, sideboard]);

    // Dragging the coffee table away drops its model to the floor where it stood, in one undo step.
    const before = await steps(page);
    const linked = await hash(page);
    const from = await pointOn(page, 'coffee-table', 0.36);
    await drag(page, from, await releaseFor(page, from, 'coffee-table', 1.5, 1.5), 20);
    await expect.poll(() => hash(page)).toMatch(/[#&]f=coffee-table,/);
    expect(await onTable()).toEqual({ ...table, y: 0 });
    expect(await onSideboard()).toEqual(sideboard);
    expect(await steps(page)).toBe(before + 1);
    await page.keyboard.press('Control+z');
    await expect.poll(() => hash(page)).toBe(linked);
    expect(await placed(page)).toEqual([table, sideboard]);

    // Removing the coffee table drops it too.
    await pieceButtons(page).filter({ hasText: /^Coffee table$/ }).click();
    await expect(pressedPieces(page)).toHaveText(['Coffee table']);
    await page.keyboard.press('Delete');
    await expect.poll(() => hash(page)).toContain('fr=coffee-table');
    expect(await onTable()).toEqual({ ...table, y: 0 });
    await page.keyboard.press('Control+z');
    await expect.poll(() => hash(page)).toBe(linked);
    expect(await onTable()).toEqual(table);
    expect(await hash(page)).not.toContain('NaN');
    expect(errors).toEqual([]);
  });

  test('a model on a moved table drops when the furniture is put back', async () => {
    const table = await onTable();
    const sideboard = await onSideboard();
    // Drag the coffee table to open floor: its model drops.
    const from = await pointOn(page, 'coffee-table', 0.36);
    await drag(page, from, await releaseFor(page, from, 'coffee-table', 1.5, 1.5), 20);
    await expect.poll(() => hash(page)).toMatch(/[#&]f=coffee-table,/);
    expect((await onTable()).y).toBe(0);
    // Put the model back on the moved table, then put the furniture back.
    const moved = await piece(page, 'coffee-table');
    const at = await pointOnScreen(page, moved.x - 0.4, 0.36, moved.z);
    const model = await pointOnScreen(page, table.x, 0.25, table.z);
    await drag(page, model, at, 20);
    await expect.poll(async () => (await onTable()).y).toBeGreaterThan(0.3);
    const raised = await onTable();
    await openFurniture(page);
    const before = await steps(page);
    await putBack(page).click();
    await expect.poll(() => hash(page)).not.toMatch(/[#&]f=/);
    expect(await onTable()).toEqual({ ...raised, y: 0 });
    expect(await onSideboard()).toEqual(sideboard);
    expect(await steps(page)).toBe(before + 1);
    // One undo puts the table and its model back together.
    await page.keyboard.press('Control+z');
    await expect.poll(() => hash(page)).toMatch(/[#&]f=coffee-table,/);
    expect(await onTable()).toEqual(raised);
    expect(errors).toEqual([]);
  });
});

test('the help explains furniture', async ({ page }) => {
  await open(page);
  await page.locator('#toolbar [data-action="help"]').click();
  const help = page.locator('#help');
  await expect(help.locator('h3', { hasText: 'Arrange the furniture' })).toBeVisible();
  for (const does of ['Move', 'Turn', 'Remove']) await expect(help.getByText(`${does} the selected furniture or model`, { exact: true })).toBeVisible();
});
