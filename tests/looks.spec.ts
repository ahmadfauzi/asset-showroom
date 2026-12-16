import { expect, test, type Page } from '@playwright/test';

// App tests for the mood meter (PRD 17.6) and recipes (17.5), against the fixture set.

const open = async (page: Page, hash = '') => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto(`/${hash}`);
  await expect(page.locator('#loader')).toHaveClass(/done/);
  return errors;
};
const hash = (page: Page) => page.evaluate(() => decodeURIComponent(location.hash));
const slot = (page: Page, name: string) => page.locator('.slot:not(.piece)', { hasText: name });
const tab = (page: Page, name: string) => page.locator('#tabs button', { hasText: name });
const preset = (page: Page, name: string) => page.locator('#daylight .presets button', { hasText: name });
const sentence = (page: Page) => page.locator('#mood-sentence');
const MOODS = ['cozy', 'bright', 'moody'] as const;
// The three tiles' percentages as numbers. A tile with no number (or NaN) gives NaN, which fails the checks.
const tiles = async (page: Page) => {
  const values = await Promise.all(MOODS.map((mood) => page.locator(`#mood-${mood} .value`).textContent()));
  return Object.fromEntries(MOODS.map((mood, i) => [mood, Number(values[i]!.replace('%', ''))])) as Record<(typeof MOODS)[number], number>;
};
type MoodSurface = { slot: string; textureName: string; area: number };
const surfaces = (page: Page) => page.evaluate(() => (window as any).showroom.moodSurfaces() as MoodSurface[]);
const area = async (page: Page, name: string) => (await surfaces(page)).find((s) => s.slot === name)!.area;
const upload = (page: Page, name: string) => page.locator('#upload-input').setInputFiles(`tests/fixtures/uploads/${name}`);
const uploadSwatches = (page: Page) => page.locator('.upload-swatch');

test('the meter shows three percentages that add up to 100 and a sentence', async ({ page }) => {
  const errors = await open(page);
  await expect(sentence(page)).not.toBeEmpty();
  const values = await tiles(page);
  expect(values.cozy + values.bright + values.moody).toBe(100);
  // The sentence names the texture on a surface, by the names the room shows.
  const named = (await surfaces(page)).filter((s) => s.area > 0).map((s) => s.textureName);
  const text = (await sentence(page).textContent())!;
  expect(named.some((name) => text.includes(name))).toBe(true);
  expect(text).toMatch(/ in midday sun\. It reads (cozy|bright|moody)/);
  expect(errors).toEqual([]);
});

test('the meter changes when a surface or the time changes', async ({ page }) => {
  await open(page);
  await expect(sentence(page)).toContainText('Oak Fixture');
  const before = await tiles(page);
  // Walnut is darker than the default oak floor.
  await slot(page, 'Floor').click();
  await tab(page, 'Wood').click();
  await page.locator('#swatches .swatch[title="Walnut Fixture"]').click();
  await expect.poll(() => hash(page)).toContain('floor=walnut-fixture');
  await expect.poll(async () => {
    const after = await tiles(page);
    return after.bright < before.bright || after.moody > before.moody;
  }).toBe(true);
  const day = await tiles(page);
  await preset(page, 'Night').click();
  await expect(sentence(page)).toContainText('in lamplight');
  const night = await tiles(page);
  expect(night.moody).toBeGreaterThan(day.moody);
  expect(night.bright).toBeLessThan(day.bright);
  // Which mood wins here is not checked. With the lamps fully on, Cozy is W × S and Moody is 1 − L, so GLOW_BASE and
  // GLOW_SPAN can't change the winner, and this room (default textures, walnut floor) reads about cozy 50, moody 48.
  // Moody winning after dark is checked with the Moody recipes in "each fixture recipe reads its own mood" (Task 9).
});

test('the meter reads the new area when a piece is removed or added', async ({ page }) => {
  await open(page);
  await expect(sentence(page)).not.toBeEmpty();
  const all = await area(page, 'upholstery');
  expect(all).toBeGreaterThan(0);
  // Remove the sofa: less Upholstery. Undo puts it back.
  await page.locator('#slot-list .slot.piece', { hasText: 'Sofa' }).click();
  await page.keyboard.press('Delete');
  await expect.poll(() => hash(page)).toContain('fr=sofa');
  await expect.poll(() => area(page, 'upholstery')).toBeLessThan(all);
  await page.keyboard.press('Control+z');
  await expect.poll(() => area(page, 'upholstery')).toBeCloseTo(all, 6);
  // Without the sofa, the armchair and the four chairs there is no Upholstery, so the sentence can't name it.
  await open(page, '#v=2&room=living&fr=sofa&fr=armchair&fr=chair-1&fr=chair-2&fr=chair-3&fr=chair-4');
  await expect.poll(() => area(page, 'upholstery')).toBe(0);
  for (const time of ['Midday', 'Golden hour', 'Night']) {
    await preset(page, time).click();
    await expect(sentence(page)).not.toContainText('Upholstery');
  }
  // An added copy of a chair brings some Upholstery back.
  await page.locator('#tabs button', { hasText: 'Furniture' }).click();
  await page.locator('#furniture-swatches .swatch').filter({ has: page.locator('.label', { hasText: /^Dining chair$/ }) }).click();
  await expect.poll(() => hash(page)).toContain('fa=chair,');
  await expect.poll(() => area(page, 'upholstery')).toBeGreaterThan(0);
});

test('an upload with no mood yet reads as neutral, then updates', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  // Watch the tiles the whole time, so a NaN that shows for one frame is caught.
  await page.evaluate(() => {
    (window as any).sawNaN = false;
    new MutationObserver(() => {
      if (/NaN|undefined/.test(document.getElementById('mood')!.textContent!)) (window as any).sawNaN = true;
    }).observe(document.getElementById('mood')!, { subtree: true, childList: true, characterData: true });
  });
  await upload(page, 'texture-metal.zip');
  await tab(page, 'Uploads').click();
  await expect(uploadSwatches(page)).toHaveCount(1, { timeout: 150_000 });
  await slot(page, 'Floor').click();
  await uploadSwatches(page).locator('.swatch').click();
  await expect.poll(() => hash(page)).toMatch(/floor=u-[0-9a-f]{8}/);
  await expect(sentence(page)).toContainText('texture-metal');
  const values = await tiles(page);
  expect(values.cozy + values.bright + values.moody).toBe(100);
  expect(await page.evaluate(() => (window as any).sawNaN)).toBe(false);
  expect(errors).toEqual([]);
});

test('the meter keeps working under an HDRI', async ({ page }) => {
  test.slow();
  const errors = await open(page, '#v=2&room=garden');
  await upload(page, 'hdri-hdr.zip');
  await tab(page, 'Uploads').click();
  await expect(uploadSwatches(page).locator('.swatch')).toBeEnabled({ timeout: 150_000 });
  await uploadSwatches(page).locator('.swatch').click();
  await expect.poll(() => hash(page)).toMatch(/sky=u-[0-9a-f]{8}/);
  await expect(sentence(page)).toContainText("in the sky's light");
  const values = await tiles(page);
  expect(values.cozy + values.bright + values.moody).toBe(100);
  // Back to the drawn sky, back to the clock's light words.
  await page.locator('#time-of-day').click();
  await expect(sentence(page)).toContainText('in midday sun');
  expect(errors).toEqual([]);
});

test('at 375 px the meter shows the winner only and does not overlap the tray', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  const meter = page.locator('#mood');
  await expect(meter).toBeVisible();
  await expect(page.locator('#mood .tile:visible')).toHaveCount(1);
  await expect(page.locator('#mood .tile:visible')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#mood .tile:visible .value')).toHaveText(/^\d+%$/);
  await expect(page.locator('#mood .bar').first()).toBeHidden();
  await expect(sentence(page)).toBeHidden();
  const box = (await meter.boundingBox())!;
  for (const other of ['#tray', '#rooms', '#toolbar']) {
    const o = (await page.locator(other).boundingBox())!;
    const apart = box.y + box.height <= o.y || o.y + o.height <= box.y || box.x + box.width <= o.x || o.x + o.width <= box.x;
    expect(apart, other).toBe(true);
  }
});

test('the meter is announced politely and its tiles have accessible names', async ({ page }) => {
  await open(page);
  const group = page.getByRole('group', { name: 'Mood' });
  await expect(group).toBeVisible();
  for (const name of ['Cozy', 'Bright', 'Moody']) {
    const tile = group.getByRole('meter', { name });
    await expect(tile).toBeVisible();
    await expect(tile).toHaveAttribute('aria-valuetext', /^\d+%$/);
  }
  await expect(page.locator('#mood .tile[aria-current="true"]')).toHaveCount(1);
  await expect(sentence(page)).toHaveAttribute('role', 'status');
  await expect(sentence(page)).toHaveAttribute('aria-live', 'polite');
  // Names from uploads are set as text, so markup in a name never becomes HTML.
  expect(await sentence(page).evaluate((node) => node.children.length)).toBe(0);
});

test('the bars do not animate with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const transition = await page.locator('#mood .bar span').first().evaluate((node) => getComputedStyle(node).transitionDuration);
  expect(transition).toMatch(/^0s/);
});

const look = (page: Page, name: string) => page.locator('#looks .look', { hasText: name });
const ROOM_KEYS = ['living', 'bedroom', 'bathroom', 'garden'] as const;
const steps = (page: Page) => page.evaluate(() => (window as any).showroom.steps() as number);
const textureOf = (hashText: string, slot: string) => hashText.match(new RegExp(`[#&]${slot}=([^&]*)`))?.[1];

test('a recipe sets textures and time in one undo step', async ({ page }) => {
  const errors = await open(page, '#v=2&room=living');
  await expect(look(page, 'Cozy')).toBeVisible();
  await expect(look(page, 'Cozy')).toHaveAttribute('aria-pressed', 'false');
  const recipe = await page.evaluate(async () => (await import('/src/textures/fixture.json')).default.recipes.living.cozy);
  const before = await hash(page);
  const stepsBefore = await steps(page);
  await look(page, 'Cozy').click();
  await expect.poll(() => hash(page)).toContain('t=18.5');
  const after = await hash(page);
  for (const [slot, slug] of Object.entries(recipe.textures)) expect(textureOf(after, slot), slot).toBe(slug);
  // It changed at least the floor or the walls.
  expect(['floor', 'walls'].some((slot) => textureOf(after, slot) !== textureOf(before, slot))).toBe(true);
  await expect(page.locator('#daylight .clock')).toHaveText('18:30');
  expect(await steps(page)).toBe(stepsBefore + 1);
  await page.keyboard.press('Control+z');
  await expect.poll(() => hash(page)).toBe(before);
  await expect(page.locator('#daylight .clock')).toHaveText('12:00');
  expect(errors).toEqual([]);
});

test('a recipe leaves furniture, models and snow alone', async ({ page }) => {
  test.slow();
  const errors = await open(page, '#v=2&room=garden&fr=planter&snow=1');
  await upload(page, 'model-glb.zip');
  await tab(page, 'Uploads').click();
  await expect(uploadSwatches(page)).toHaveCount(1, { timeout: 150_000 });
  await uploadSwatches(page).locator('.swatch').click();
  await expect.poll(() => page.evaluate(() => (window as any).showroom.placed().length)).toBe(1);
  await page.keyboard.press('Escape');
  const keep = async () => {
    const text = await hash(page);
    return { furniture: text.match(/[#&]f[ra]?=[^&]*/g), models: text.match(/[#&]m=[^&]*/g), snow: text.match(/[#&]snow=[^&]*/g) };
  };
  const before = await keep();
  expect(before.furniture).toEqual(['&fr=planter']);
  expect(before.models).toHaveLength(1);
  expect(before.snow).toEqual(['&snow=1']);
  for (const name of ['Cozy', 'Bright', 'Moody']) {
    await look(page, name).click();
    await expect(look(page, name)).toHaveAttribute('aria-pressed', 'true');
    expect(await keep()).toEqual(before);
  }
  await expect(page.locator('#snow')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('a recipe puts the drawn sky back over an HDRI', async ({ page }) => {
  test.slow();
  const errors = await open(page, '#v=2&room=garden');
  await upload(page, 'hdri-hdr.zip');
  await tab(page, 'Uploads').click();
  await expect(uploadSwatches(page).locator('.swatch')).toBeEnabled({ timeout: 150_000 });
  await uploadSwatches(page).locator('.swatch').click();
  await expect.poll(() => hash(page)).toMatch(/sky=u-[0-9a-f]{8}/);
  // Under an HDRI no card is selected, since a card would put the drawn sky back.
  await expect(page.locator('#looks .look[aria-pressed="true"]')).toHaveCount(0);
  await look(page, 'Cozy').click();
  await expect.poll(() => hash(page)).not.toContain('sky=');
  await expect(page.locator('.time input')).toHaveAttribute('aria-label', 'Time of day');
  await expect(page.locator('#daylight .presets button').first()).toBeEnabled();
  await expect(page.locator('#daylight .clock')).toHaveText('18:30');
  await expect(look(page, 'Cozy')).toHaveAttribute('aria-pressed', 'true');
  // Undo brings the HDRI back.
  await page.keyboard.press('Control+z');
  await expect.poll(() => hash(page)).toMatch(/sky=u-[0-9a-f]{8}/);
  expect(errors).toEqual([]);
});

test('a recipe card is selected only while the room matches', async ({ page }) => {
  await open(page, '#v=2&room=living');
  await look(page, 'Cozy').click();
  await expect(look(page, 'Cozy')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#looks .look[aria-pressed="true"]')).toHaveCount(1);
  const recipe = await page.evaluate(async () => (await import('/src/textures/fixture.json')).default.recipes.living.cozy);
  const floor = recipe.textures.floor as string;
  // Another floor breaks the match. The recipe's floor again brings it back.
  await slot(page, 'Floor').click();
  const other = floor === 'walnut-fixture' ? 'Oak Fixture' : 'Walnut Fixture';
  await tab(page, 'Wood').click();
  await page.locator(`#swatches .swatch[title="${other}"]`).click();
  await expect(page.locator('#looks .look[aria-pressed="true"]')).toHaveCount(0);
  const name = await page.evaluate(async (slug) => (await import('/src/textures/fixture.json')).default.textures.find((t: any) => t.slug === slug).name, floor);
  await tab(page, floor.includes('marble') || floor.includes('concrete') ? 'Stone' : 'Wood').click();
  await page.locator(`#swatches .swatch[title="${name}"]`).click();
  await expect(look(page, 'Cozy')).toHaveAttribute('aria-pressed', 'true');
  // So does another time, from the slider or a preset.
  await preset(page, 'Midday').click();
  await expect(look(page, 'Cozy')).toHaveAttribute('aria-pressed', 'false');
});

// The tuning test (PRD 17.11): with the fixture set's known colours, each recipe reads its own mood in every room.
test('each fixture recipe reads its own mood', async ({ page }) => {
  test.slow();
  for (const room of ROOM_KEYS) {
    await open(page, `#v=2&room=${room}`);
    // The rocks carry a surface, so their area counts once the models are in.
    await page.waitForFunction(() => (window as any).showroom.rooms().models.then(() => true));
    for (const name of ['Cozy', 'Bright', 'Moody']) {
      await look(page, name).click();
      await expect(look(page, name)).toHaveAttribute('aria-pressed', 'true');
      // Wait for every surface to have its texture, so none counts with its placeholder.
      await expect.poll(() => page.evaluate(() => (window as any).showroom.settled())).toBe(true);
      const mood = name.toLowerCase();
      await expect(page.locator(`#mood-${mood}`), `${room}/${mood}`).toHaveAttribute('aria-current', 'true');
      const values = await tiles(page);
      expect(values.cozy + values.bright + values.moody, `${room}/${mood}`).toBe(100);
    }
  }
});

// The free set's recipes, read with the free set's mood values and each room's surface areas (the areas don't
// depend on the set). This is the check that stops Task 9 if the free set is too narrow to give each look its mood.
test('free recipes read their own mood', async ({ page }) => {
  test.slow();
  for (const room of ROOM_KEYS) {
    await open(page, `#v=2&room=${room}`);
    await page.waitForFunction(() => (window as any).showroom.rooms().models.then(() => true));
    const result = await page.evaluate(async (key) => {
      const free = (await import('/src/textures/free.json')).default as any;
      const { moodOfColour, read } = await import('/src/mood.ts');
      const { lightAt } = await import('/src/daylight.ts');
      const { PLACEHOLDER } = await import('/src/room.ts');
      const { untextured } = await import('/src/rooms/parts.ts');
      const { RECIPE_KEYS } = await import('/src/recipes.ts');
      const showroom = (window as any).showroom;
      const surfaces = showroom.moodSurfaces() as { slot: string; slotName: string; area: number }[];
      return RECIPE_KEYS.map((name: string) => {
        const recipe = free.recipes[key][name];
        const list = surfaces.map((s) => {
          const slug = recipe.textures[s.slot] ?? free.defaults[key]?.[s.slot];
          const texture = free.textures.find((t: any) => t.slug === slug);
          // A surface the free set has no texture for (the Garden's Ground) keeps its placeholder's values.
          const mood = texture?.mood ?? moodOfColour((PLACEHOLDER as any)[s.slot], untextured(s.slot as never).roughness);
          return { slot: s.slot, slotName: s.slotName, textureName: texture?.name ?? 'Plain colour', area: s.area, ...mood };
        });
        return { name, reading: read(list, { ...lightAt(recipe.time), hdri: false, hours: recipe.time }) };
      });
    }, room);
    for (const { name, reading } of result) {
      expect(reading.winner, `${room}/${name}: ${JSON.stringify(reading)}`).toBe(name);
      expect(reading.cozy + reading.bright + reading.moody).toBe(100);
    }
  }
});

test('at 375 px the recipes are buttons in the tray and nothing overlaps', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '#v=2&room=living');
  const cards = page.locator('#tray #looks .look');
  await expect(cards).toHaveCount(3);
  await expect(cards).toHaveText(['Cozy', 'Bright', 'Moody']);
  await expect(page.locator('#tray #looks .stripes').first()).toBeHidden();
  const boxes = await Promise.all([0, 1, 2].map(async (i) => (await cards.nth(i).boundingBox())!));
  const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.y + a.height <= b.y || b.y + b.height <= a.y || a.x + a.width <= b.x || b.x + b.width <= a.x;
  for (const [i, box] of boxes.entries()) {
    expect(box.width).toBeGreaterThan(40);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    for (const other of boxes.slice(i + 1)) expect(apart(box, other)).toBe(true);
    for (const selector of ['#tabs', '#chip', '#tray .time', '#mood', '#toolbar']) {
      const o = (await page.locator(selector).boundingBox())!;
      expect(apart(box, o), selector).toBe(true);
    }
  }
  await cards.first().click();
  await expect.poll(() => hash(page)).toContain('t=18.5');
  await expect(cards.first()).toHaveAttribute('aria-pressed', 'true');
});
