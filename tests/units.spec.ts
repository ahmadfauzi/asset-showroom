import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { zipSync } from 'three/examples/jsm/libs/fflate.module.js';

// Runs a function in the browser after loading a static file on the same origin.
// The app does not load, so these tests only check plain modules.
const run = <T>(page: Page, fn: () => Promise<T>) => page.goto('/robots.txt').then(() => page.evaluate(fn));

test('history: commit, undo, redo', async ({ page }) => {
  const result = await run(page, async () => {
    const h = await import('/src/history.ts');
    const id = (s: number) => String(s);
    const history = h.createHistory(1);
    const pushed = [h.commit(history, 2, id), h.commit(history, 2, id), h.commit(history, 3, id)];
    const undone = [h.undo(history), h.undo(history), h.undo(history)];
    const redone = h.redo(history);
    h.commit(history, 9, id);
    return { pushed, undone, redone, future: history.future.length, committed: history.committed };
  });
  expect(result).toEqual({ pushed: [true, false, true], undone: [2, 1, undefined], redone: 2, future: 0, committed: 9 });
});

test('state: v2 round trip, v1 links, bad values', async ({ page }) => {
  const r = await run(page, async () => {
    const s = await import('/src/state.ts');
    return {
      hash: s.toHash('garden', { textures: { ground: 'grass-fixture', floor: 'oak-fixture' }, time: 18.5, snow: true, models: [], sky: null, furniture: { moved: {}, removed: [], added: [] } }),
      v1: s.fromHash('#v=1&floor=concrete-fixture&bedding=linen-fixture&t=18.5'),
      v2: s.fromHash('#v=2&room=bathroom&towels=velvet-fixture&ground=grass-fixture&snow=1&t=9'),
      attic: s.fromHash('#v=2&room=attic&floor=nope&t=30'),
      snowIndoors: s.toHash('living', { textures: {}, time: 12, snow: true, models: [], sky: null, furniture: { moved: {}, removed: [], added: [] } }),
      gardenSnow: s.fromHash('#v=2&room=garden&snow=1'),
      wrongCategory: s.fromHash('#v=2&room=living&floor=linen-fixture'),
    };
  });
  expect(r.hash).toBe('#v=2&room=garden&ground=grass-fixture&t=18.5&snow=1');
  expect(r.v1).toEqual({ room: 'living', textures: { floor: 'concrete-fixture' }, time: 18.5, snow: false, missing: 0, models: [], sky: null, uploadsMissing: 0, furniture: { moved: {}, removed: [], added: [] } });
  expect(r.v2).toEqual({ room: 'bathroom', textures: { towels: 'velvet-fixture' }, time: 9, snow: false, missing: 0, models: [], sky: null, uploadsMissing: 0, furniture: { moved: {}, removed: [], added: [] } });
  expect(r.attic).toEqual({ room: 'living', textures: {}, snow: false, missing: 1, models: [], sky: null, uploadsMissing: 0, furniture: { moved: {}, removed: [], added: [] } });
  expect(r.snowIndoors).toBe('#v=2&room=living&t=12');
  expect(r.gardenSnow).toEqual({ room: 'garden', textures: {}, snow: true, missing: 0, models: [], sky: null, uploadsMissing: 0, furniture: { moved: {}, removed: [], added: [] } });
  expect(r.wrongCategory).toEqual({ room: 'living', textures: {}, snow: false, missing: 0, models: [], sky: null, uploadsMissing: 0, furniture: { moved: {}, removed: [], added: [] } });
});

test('state: uploads, models and sky in the link', async ({ page }) => {
  const r = await run(page, async () => {
    const s = await import('/src/state.ts');
    const known = new Set(['u-0000000a', 'u-0000000b', 'u-0000000c']);
    const state = { textures: { ground: 'u-0000000a' }, time: 12, snow: false, models: [{ id: 'u-0000000b', x: 1.2, y: 0.75, z: -0.456, turn: 90 }], sky: { id: 'u-0000000c', turn: 135 }, furniture: { moved: {}, removed: [], added: [] } };
    const m = (i: number) => `m=u-0000000b,${i},0,0,0`;
    return {
      garden: s.toHash('garden', state),
      living: s.toHash('living', { ...state, textures: { floor: 'u-0000000a' } }),
      back: s.fromHash('#v=2&room=garden&ground=u-0000000a&m=u-0000000b,1.20,0.75,-0.46,90&t=12&sky=u-0000000c&sr=135', known),
      stranger: s.fromHash('#v=2&room=garden&ground=u-0000000a&m=u-0000000b,1,0,0,0&sky=u-0000000c&floor=nope'),
      bad: s.fromHash('#v=2&room=living&m=u-0000000b,NaN,0,0,0&m=u-0000000b,99,0,0,0&m=u-0000000b,0,0,0,10&m=x,0,0,0,0&m=u-0000000b,0,0,0', known),
      eleven: s.fromHash(`#v=2&room=living&${Array.from({ length: 11 }, (_, i) => m(i)).join('&')}`, known).models.length,
      skyIndoors: s.fromHash('#v=2&room=living&sky=u-0000000c', known).sky,
      sr: ['5', '7', '360', '0x2D', '1.5e1', '%2045'].map((sr) => s.fromHash(`#v=2&room=garden&sky=u-0000000c&sr=${sr}`, known).sky),
      negZero: s.toHash('living', { ...state, models: [{ id: 'u-0000000b', x: -0.001, y: 0, z: 0, turn: 0 }] }),
    };
  });
  expect(r.garden).toBe('#v=2&room=garden&ground=u-0000000a&m=u-0000000b%2C1.20%2C0.75%2C-0.46%2C90&t=12&sky=u-0000000c&sr=135');
  expect(r.living).toBe('#v=2&room=living&floor=u-0000000a&m=u-0000000b%2C1.20%2C0.75%2C-0.46%2C90&t=12');
  expect(r.back).toMatchObject({ room: 'garden', textures: { ground: 'u-0000000a' }, models: [{ id: 'u-0000000b', x: 1.2, y: 0.75, z: -0.46, turn: 90 }], sky: { id: 'u-0000000c', turn: 135 }, missing: 0, uploadsMissing: 0, furniture: { moved: {}, removed: [], added: [] } });
  expect(r.stranger).toMatchObject({ textures: {}, models: [], sky: null, missing: 0, uploadsMissing: 3 });
  expect(r.bad.models).toEqual([]);
  expect(r.eleven).toBe(10);
  expect(r.skyIndoors).toBeNull();
  expect(r.sr).toEqual([5, 0, 0, 0, 0, 0].map((turn) => ({ id: 'u-0000000c', turn })));
  expect(r.negZero).toBe('#v=2&room=living&m=u-0000000b%2C0.00%2C0.00%2C0.00%2C0&t=12');
});

test('state: furniture in the link', async ({ page }) => {
  const r = await run(page, async () => {
    const s = await import('/src/state.ts');
    const f = await import('/src/furniture/state.ts');
    const pieces = { ids: new Set(['sofa', 'pouf']), types: new Map([['armchair', { lamp: false }], ['floor-lamp', { lamp: true }]]), bounds: { x0: -3.2, x1: 3.2, z0: -2.2, z1: 2.2 } };
    const base = { textures: {}, time: 12, snow: false, models: [], sky: null };
    const furniture = { moved: { sofa: { x: 1.2, z: -0.35, turn: 30 } }, removed: ['pouf'], added: [{ type: 'armchair', x: 0.5, z: 1, turn: 90 }] };
    return {
      out: s.toHash('living', { ...base, furniture }),
      none: s.toHash('living', { ...base, furniture: f.emptyFurniture() }),
      back: s.fromHash('#v=2&room=living&f=sofa,1.20,-0.35,30&fr=pouf&fa=armchair,0.50,1.00,90&t=12', new Set(), pieces).furniture,
      bad: s.fromHash('#v=2&room=living&f=nope,0,0,0&f=sofa,NaN,0,0&f=sofa,99,0,0&f=sofa,9,0,0&f=sofa,0,0,10&fr=nope&fa=sofa,0,0,0&fa=armchair,0,0,7', new Set(), pieces).furniture,
      eleven: s.fromHash(`#v=2&room=living&${Array.from({ length: 11 }, () => 'fa=armchair,0,0,0').join('&')}`, new Set(), pieces).furniture.added.length,
      both: s.fromHash('#v=2&room=living&f=pouf,1,1,15&fr=pouf', new Set(), pieces).furniture,
      lampCap: s.fromHash(`#v=2&room=living&${Array.from({ length: 4 }, () => 'fa=floor-lamp,0,0,0').join('&')}`, new Set(), { ...pieces, lamps: 2 }).furniture.added.length,
    };
  });
  expect(r.out).toBe('#v=2&room=living&f=sofa%2C1.20%2C-0.35%2C30&fr=pouf&fa=armchair%2C0.50%2C1.00%2C90&t=12');
  expect(r.none).toBe('#v=2&room=living&t=12');
  expect(r.back).toEqual({ moved: { sofa: { x: 1.2, z: -0.35, turn: 30 } }, removed: ['pouf'], added: [{ type: 'armchair', x: 0.5, z: 1, turn: 90 }] });
  expect(r.bad).toEqual({ moved: {}, removed: [], added: [] });
  expect(r.eleven).toBe(10);
  expect(r.both).toEqual({ moved: {}, removed: ['pouf'], added: [] });
  expect(r.lampCap).toBe(2);
});

// The lamp cap counts the lamps present in the room: a removed built lamp frees its light (the Garden has 4).
test('state: a removed lamp frees its light for an added one', async ({ page }) => {
  const r = await run(page, async () => {
    const s = await import('/src/state.ts');
    const pieces = { ids: new Set(['path-light-1', 'rock-1']), lampIds: new Set(['path-light-1']), types: new Map([['path-light', { lamp: true }]]), bounds: { x0: -3, x1: 3, z0: -3, z1: 3 }, lamps: 4 };
    return {
      swapped: s.fromHash('#v=2&room=garden&fr=path-light-1&fa=path-light,1,1,0&fa=path-light,1,2,0', new Set(), pieces).furniture.added.length,
      full: s.fromHash('#v=2&room=garden&fr=rock-1&fa=path-light,1,1,0', new Set(), pieces).furniture.added.length,
    };
  });
  expect(r.swapped).toBe(1);
  expect(r.full).toBe(0);
});

// The link writes pieces in the room's order, whatever order they changed in, so undo sees equal states as equal.
// A piece back at its built place, and a piece on the floor edge, are handled as the room expects.
test('state: furniture follows the room piece order', async ({ page }) => {
  const r = await run(page, async () => {
    const s = await import('/src/state.ts');
    const base = { textures: {}, time: 12, snow: false, models: [], sky: null };
    const order = ['sofa', 'pouf', 'sideboard', 'rug', 'lamp'].map((id) => ({ id, home: { x: 0, z: 0 } }));
    // The rug is back at its built place (-0 included), and the pouf is also removed, so neither has an f.
    const moved = { rug: { x: 0.001, z: -0.001, turn: 0 }, sideboard: { x: -3, z: 0, turn: 15 }, pouf: { x: 2, z: 1, turn: 0 }, sofa: { x: 0.5, z: -1, turn: 0 } };
    const furniture = { moved, removed: ['lamp', 'pouf'], added: [] };
    const pieces = { ids: new Set(['sofa', 'pouf', 'sideboard']), types: new Map(), bounds: { x0: -3.25, x1: 3.5, z0: -2.5, z1: 2.5 } };
    return {
      out: s.toHash('living', { ...base, furniture }, order),
      edge: s.fromHash('#v=2&room=living&fr=pouf&f=pouf,1,1,0&f=sideboard,-3.26,0,0&f=sofa,-3.27,0,0&fr=sofa', new Set(), pieces).furniture,
    };
  });
  expect(r.out).toBe('#v=2&room=living&f=sofa%2C0.50%2C-1.00%2C0&f=sideboard%2C-3.00%2C0.00%2C15&fr=pouf&fr=lamp&t=12');
  expect(r.edge).toEqual({ moved: { sideboard: { x: -3.26, z: 0, turn: 0 } }, removed: ['sofa', 'pouf'], added: [] });
});

test('uploads: kind detection on the example zip lists', async ({ page }) => {
  const r = await run(page, async () => {
    const d = await import('/src/uploads/detect.ts');
    const e = (...names: string[]) => names.map((name) => ({ name, size: 1000 }));
    const kind = (entries: { name: string; size: number }[]) => { try { return d.detectKind(entries); } catch (error) { return (error as Error).message; } };
    return {
      quartzite: kind(e('Poliigon_StoneQuartzite_8060_Preview1.png', '2K/Poliigon_StoneQuartzite_8060_BaseColor.jpg', '2K/Poliigon_StoneQuartzite_8060_Normal.png', '2K/Poliigon_StoneQuartzite_8060_Displacement.tiff', '2K/Poliigon_StoneQuartzite_8060.mtlx')),
      orchid: kind(e('PlantOrchid001_Preview1.png', 'PlantOrchid001.fbx', 'PlantOrchid001_COL_4K_SPECULAR.jpg')),
      monstera: kind(e('PlantMonstera001_preview1.png', 'PlantMonstera001_Blender_Cycles.blend', 'PlantMonstera001_COL_4K_METALNESS.jpg')),
      sunset: kind(e('HdrSkySunset007_preview1.jpg', 'HdrSkySunset007_HDR_8K.exr', 'HdrSkySunset007_JPG_8K.jpg')),
      textureWithExr: kind(e('Wood_COL.jpg', 'Wood_DISP.exr')),
      ambientCG: kind(e('Wood049.png', 'Wood049_1K-JPG.mtlx', 'Wood049_1K-JPG_AmbientOcclusion.jpg', 'Wood049_1K-JPG_Color.jpg', 'Wood049_1K-JPG_Displacement.jpg', 'Wood049_1K-JPG_NormalDX.jpg', 'Wood049_1K-JPG_NormalGL.jpg', 'Wood049_1K-JPG_Roughness.jpg')),
      polyHaven: kind(e('oak_veneer_01_arm_1k.jpg', 'oak_veneer_01_diff_1k.jpg', 'oak_veneer_01_disp_1k.png', 'oak_veneer_01_nor_dx_1k.png', 'oak_veneer_01_nor_gl_1k.png', 'oak_veneer_01_rough_1k.jpg')),
      nothing: kind(e('readme.txt')),
      largestMesh: kind([{ name: 'a.glb', size: 10 }, { name: 'b.fbx', size: 20 }]),
      exrOverHdr: kind([{ name: 'sky.hdr', size: 50 }, { name: 'sky.exr', size: 10 }]),
    };
  });
  expect(r.quartzite).toEqual({ kind: 'texture', main: '2K/Poliigon_StoneQuartzite_8060_BaseColor.jpg' });
  expect(r.orchid).toEqual({ kind: 'model', main: 'PlantOrchid001.fbx' });
  expect(r.monstera).toBe('Export it as .glb or .fbx first.');
  expect(r.sunset).toEqual({ kind: 'hdri', main: 'HdrSkySunset007_HDR_8K.exr' });
  expect(r.textureWithExr).toEqual({ kind: 'texture', main: 'Wood_COL.jpg' });
  expect(r.ambientCG).toEqual({ kind: 'texture', main: 'Wood049_1K-JPG_Color.jpg' });
  expect(r.polyHaven).toEqual({ kind: 'texture', main: 'oak_veneer_01_diff_1k.jpg' });
  expect(r.nothing).toBe('This zip has no texture, model or HDRI we can read.');
  expect(r.largestMesh).toEqual({ kind: 'model', main: 'b.fbx' });
  expect(r.exrOverHdr).toEqual({ kind: 'hdri', main: 'sky.exr' });
});

test('uploads: map roles and size limits', async ({ page }) => {
  const r = await run(page, async () => {
    const d = await import('/src/uploads/detect.ts');
    const fails = (zip: number, entries: { name: string; size: number }[]) => { try { d.checkSizes(zip, entries); return 'ok'; } catch (error) { return (error as Error).message; } };
    return {
      roles: ['X_BaseColor.jpg', 'X_COL_4K.jpg', 'X_Colour.png', 'X_NormalDX.png', 'X_NRM.jpg', 'X_AmbientOcclusion.jpg', 'X_GLOSS_4K.jpg', 'X_Roughness.jpg', 'X_Metallic.jpg', 'X_METALNESS.jpg', 'X_REFL.jpg', 'X_SSS.jpg', 'X_Displacement.tiff', 'X_BaseColor.tiff'].map(d.mapRole),
      // The rule from 21 Nov 2026 (PRD 16.4): ignored words, then words after a size word go, then the last map word.
      named: ['NordicOak_Roughness.jpg', 'GlossyTile_Roughness.jpg', 'ColorfulTiles_Normal.png', 'ColdSteel_NRM.jpg', 'WoodFlooring044_DISP_2K_METALNESS.jpg', 'Poliigon_MetalPainted_7037_Displacement.jpg', 'Poliigon_MetalPainted_7037_Roughness.jpg', 'PlantMonstera001_COL_4K_METALNESS.jpg', 'PlantOrchid001_GLOSS_4K_SPECULAR.jpg', 'HdrSkySunset007_JPG_8K.jpg'].map(d.mapRole),
      // The rule as corrected on 21 Nov 2026: ambientCG and Poly Haven names, ignore words inside a name, and
      // Poliigon's METALNESS workflow word after the size.
      corrected: ['Wood049_1K-JPG_Color.jpg', 'Wood049_1K-JPG_NormalGL.jpg', 'Wood049_1K-JPG_Roughness.jpg', 'Wood049_1K-JPG_AmbientOcclusion.jpg', 'Wood049_1K-JPG_Displacement.jpg', 'Metal032_1K-JPG_Metalness.jpg', 'oak_veneer_01_diff_1k.jpg', 'oak_veneer_01_nor_gl_1k.png', 'oak_veneer_01_rough_1k.jpg', 'oak_veneer_01_disp_1k.png', 'AlphaPine_COL.jpg', 'Poliigon_AlphaPine_COL.jpg', 'HeightsGrass_Roughness.jpg', 'MaskedStone_BaseColor.jpg', 'Wood_1K_COL.jpg', 'Rust_4K_Metalness.jpg', 'PlantMonstera001_METALNESS_4K_METALNESS.jpg'].map(d.mapRole),
      // The words before the one the role came from, which model.ts groups maps by.
      prefix: d.mapWord('PlantMonsteraVase001_COL_4K_METALNESS.jpg'),
      words: d.words('2K/Poliigon_Stone-Quartzite 8060.BaseColor.jpg'),
      ok: fails(250 * 1024 ** 2, [{ name: 'a', size: 1024 ** 3 }]),
      bigZip: fails(250 * 1024 ** 2 + 1, []),
      bigUnzipped: fails(1, [{ name: 'a', size: 1024 ** 3 }, { name: 'b', size: 1 }]),
    };
  });
  expect(r.roles).toEqual(['color', 'color', 'color', 'normal', 'normal', 'ao', 'gloss', 'roughness', 'metalness', 'metalness', null, null, null, null]);
  expect(r.named).toEqual(['roughness', 'roughness', 'normal', 'normal', null, null, 'roughness', 'color', 'gloss', null]);
  expect(r.corrected).toEqual(['color', 'normal', 'roughness', 'ao', null, 'metalness', 'color', 'normal', 'roughness', null, 'color', 'color', 'roughness', 'color', 'color', 'metalness', 'metalness']);
  expect(r.prefix).toEqual({ role: 'color', index: 1 });
  expect(r.words).toEqual(['poliigon', 'stone', 'quartzite', '8060', 'basecolor', 'jpg']);
  expect(r).toMatchObject({ ok: 'ok', bigZip: 'This zip is over 250 MB.', bigUnzipped: 'This zip unpacks to more than 1 GB.' });
});

test('uploads: store round trip, newest first, delete', async ({ page }) => {
  const r = await run(page, async () => {
    const s = await import('/src/uploads/store.ts');
    const blob = new Blob(['x']);
    const upload = (id: string, created: number) => ({ id, kind: 'texture' as const, name: id, created, bytes: 3, thumb: blob, sizeCm: [100, 100] as [number, number], files: { color: blob, normal: blob, orm: blob } });
    await s.putUpload(upload('u-00000001', 1));
    await s.putUpload(upload('u-00000002', 2));
    await s.setSize('u-00000001', [50, 75]);
    const listed = (await s.listUploads()).map((m) => [m.id, m.sizeCm]);
    const files = await s.getFiles('u-00000002');
    await s.deleteUpload('u-00000002');
    return { listed, hasFiles: !!files && 'color' in files, after: (await s.listUploads()).map((m) => m.id), gone: await s.getFiles('u-00000002'), id: s.newId() };
  });
  expect(r.listed).toEqual([['u-00000002', [100, 100]], ['u-00000001', [50, 75]]]);
  expect(r.hasFiles).toBe(true);
  expect(r.after).toEqual(['u-00000001']);
  expect(r.gone).toBeUndefined();
  expect(r.id).toMatch(/^u-[0-9a-f]{8}$/);
});

test('uploads: a full quota gives the PRD message and leaves nothing behind', async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'files') throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  const r = await run(page, async () => {
    const s = await import('/src/uploads/store.ts');
    const blob = new Blob(['x']);
    const message = await s.putUpload({ id: 'u-0000000a', kind: 'model', name: 'a', created: 1, bytes: 1, thumb: blob, files: { glb: blob } }).then(() => 'stored', (error: Error) => error.message);
    return { message, listed: (await s.listUploads()).length };
  });
  expect(r).toEqual({ message: 'Your browser is out of space for uploads. Delete some in Uploads and try again.', listed: 0 });
});

test('uploads: texture processing packs ORM and flips DX normals', async ({ page }) => {
  const zip = (name: string) => [...readFileSync(`tests/fixtures/uploads/${name}`)];
  const r = await run(page, async () => {}).then(() => page.evaluate(async ([metal, gloss]) => {
    const z = await import('/src/uploads/zip.ts');
    const t = await import('/src/uploads/texture.ts');
    const d = await import('/src/uploads/detect.ts');
    const pixel = async (blob: Blob) => {
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const process = async (bytes: number[]) => {
      const data = new Uint8Array(bytes);
      const names = z.listZip(data).map((e) => e.name).filter((n) => d.mapRole(n));
      const { files, thumb } = await t.processTexture(await z.readZip(data, names));
      return { orm: await pixel(files.orm), normal: await pixel(files.normal), color: await pixel(files.color), thumb: (await createImageBitmap(thumb)).width };
    };
    return { metal: await process(metal), gloss: await process(gloss) };
  }, [zip('texture-metal.zip'), zip('texture-gloss.zip')]));
  const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 6);
  expect(near(r.metal.orm, [255, 64, 255])).toBe(true);
  expect(near(r.metal.normal, [128, 127, 255])).toBe(true); // green 128 flipped is 127
  expect(near(r.metal.color, [200, 100, 50])).toBe(true);
  expect(near(r.gloss.orm, [255, 63, 0])).toBe(true); // roughness = 255 - 192
  expect(r.metal.thumb).toBe(64); // never scaled up past the source
});

test('uploads: folder names called Preview or DX change nothing', async ({ page }) => {
  const png = (background: string) => sharp({ create: { width: 8, height: 8, channels: 3, background } }).png().toBuffer().then((b) => new Uint8Array(b));
  const data = zipSync({ 'Preview/Tile_BaseColor.png': await png('#c86432'), 'Preview/DX/Tile_Normal.png': await png('#80c8ff') });
  const r = await run(page, async () => {}).then(() => page.evaluate(async (bytes) => {
    const p = await import('/src/uploads/process.ts');
    const upload = await p.processZip(new File([new Uint8Array(bytes)], 'Tile.zip'), null as never, () => {}, () => {});
    const bitmap = await createImageBitmap((upload.files as { normal: Blob }).normal);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    return { kind: upload.kind, normal: [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)] };
  }, [...data]));
  expect(r.kind).toBe('texture');
  expect(Math.abs(r.normal[1] - 200)).toBeLessThanOrEqual(2); // not flipped to 55
});

test('uploads: a GL normal map wins over a DirectX one, and a dx word flips green', async ({ page }) => {
  const png = (size: number, background: string) => sharp({ create: { width: size, height: size, channels: 3, background } }).png().toBuffer().then((b) => new Uint8Array(b));
  const diff = await png(8, '#c86432');
  const gl = await png(4, '#80c8ff'); // green 200
  const dx = await png(64, '#8032ff'); // green 50, and the bigger file
  expect(dx.length).toBeGreaterThan(gl.length);
  const zips = [
    zipSync({ 'oak_diff_1k.jpg': diff, 'oak_nor_gl_1k.png': gl, 'oak_nor_dx_1k.png': dx }),
    zipSync({ 'oak_diff_1k.jpg': diff, 'oak_nor_dx_1k.png': dx }),
  ].map((data) => [...data]);
  const greens = await run(page, async () => {}).then(() => page.evaluate(async (zips) => {
    const p = await import('/src/uploads/process.ts');
    const green = async (bytes: number[]) => {
      const upload = await p.processZip(new File([new Uint8Array(bytes)], 'oak.zip'), null as never, () => {}, () => {});
      const bitmap = await createImageBitmap((upload.files as { normal: Blob }).normal);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, 1, 1).data[1];
    };
    return [await green(zips[0]), await green(zips[1])];
  }, zips));
  expect(Math.abs(greens[0] - 200)).toBeLessThanOrEqual(2); // the GL map, not flipped
  expect(Math.abs(greens[1] - 205)).toBeLessThanOrEqual(2); // the DX map, flipped from 50
});

test('mood values: a flat colour gives known values', async () => {
  const { moodValues, moodFromMeans, CATEGORY_SOFTNESS } = await import('../scripts/mood-values.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'mood-'));
  try {
    const png = async (name: string, background: string) => {
      const file = join(dir, `${name}.png`);
      await sharp({ create: { width: 128, height: 128, channels: 3, background } }).png().toFile(file);
      return file;
    };
    const rough = await png('rough', '#808080');
    // #c86432 on wood: the PRD 17.6 formulas, rounded to 2 decimals.
    const l = (0.2126 * 200 + 0.7152 * 100 + 0.0722 * 50) / 255;
    const s = 0.5 * (128 / 255) + 0.5 * 0.5;
    expect(await moodValues(await png('warm', '#c86432'), rough, 'wood')).toEqual({ l: Math.round(l * 100) / 100, w: 1, s: Math.round(s * 100) / 100 });
    expect((await moodValues(await png('cold', '#3264c8'), rough, 'wood')).w).toBe(0); // blue over red
    expect((await moodValues(await png('grey', '#808080'), rough, 'wood')).w).toBe(0.5);
    // A little warmer than grey: 0.5 + 32 / 128.
    expect((await moodValues(await png('tan', '#a08080'), rough, 'wood')).w).toBe(0.75);
    // Softness follows the category, and no roughness map counts as mid-grey.
    expect((await moodValues(await png('white', '#ffffff'), null, 'fabric')).s).toBe(Math.round((0.5 * (128 / 255) + 0.45) * 100) / 100);
    expect((await moodValues(rough, await png('smooth', '#000000'), 'stone')).s).toBe(0.13); // 0.125 rounds up
    expect(CATEGORY_SOFTNESS).toEqual({ fabric: 0.9, wall: 0.6, ground: 0.6, wood: 0.5, stone: 0.25 });
    await expect(moodValues(rough, rough, 'metal')).rejects.toThrow('Unknown category');

    // The fixture set's stored values are the ones make-fixtures.mjs works out from its flat colours (roughness #b3b3b3).
    const fixture = JSON.parse(readFileSync('src/textures/fixture.json', 'utf8'));
    const colours: Record<string, string> = JSON.parse(
      `{${readFileSync('scripts/make-fixtures.mjs', 'utf8').match(/const COLOURS = \{([^}]*)\}/)![1].replace(/'/g, '"').replace(/,\s*$/, '')}}`,
    );
    for (const { slug, category, mood } of fixture.textures) {
      const hex = colours[slug].slice(1);
      const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
      expect(mood, slug).toEqual(moodFromMeans(rgb, 0xb3, CATEGORY_SOFTNESS[category as keyof typeof CATEGORY_SOFTNESS]));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('uploads: a texture upload stores its mood values', async ({ page }) => {
  const zip = (name: string) => [...readFileSync(`tests/fixtures/uploads/${name}`)];
  const r = await run(page, async () => {}).then(() => page.evaluate(async ([metal, gloss]) => {
    const p = await import('/src/uploads/process.ts');
    const process = (bytes: number[], name: string) => p.processZip(new File([new Uint8Array(bytes)], name), null as never, () => {}, () => {});
    return { metal: (await process(metal, 'metal.zip')).mood, gloss: (await process(gloss, 'gloss.zip')).mood };
  }, [zip('texture-metal.zip'), zip('texture-gloss.zip')]));
  // Upload softness: half the mean roughness plus half of 0.5, as there is no category.
  const expected = (r: number, g: number, b: number, roughness: number) => ({
    l: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255,
    w: Math.min(1, Math.max(0, 0.5 + (r - b) / 128)),
    s: 0.5 * (roughness / 255) + 0.25,
  });
  const near = (mood: { l: number; w: number; s: number } | undefined, want: ReturnType<typeof expected>) => {
    expect(mood).toBeDefined();
    for (const key of ['l', 'w', 's'] as const) {
      expect(Math.abs(mood![key] - want[key]), key).toBeLessThanOrEqual(0.03);
      expect(Math.round(mood![key] * 100) / 100, `${key} has two decimals`).toBe(mood![key]);
    }
  };
  near(r.metal, expected(200, 100, 50, 64)); // colour #c86432, roughness #404040
  near(r.gloss, expected(90, 60, 40, 255 - 192)); // colour #5a3c28, gloss #c0c0c0
});

test('uploads: an upload without mood values is backfilled', async ({ page }) => {
  const metal = [...readFileSync('tests/fixtures/uploads/texture-metal.zip')];
  const r = await run(page, async () => {}).then(() => page.evaluate(async (bytes) => {
    const p = await import('/src/uploads/process.ts');
    const s = await import('/src/uploads/store.ts');
    const { createLibrary } = await import('/src/uploads/library.ts');
    const upload = await p.processZip(new File([new Uint8Array(bytes)], 'old.zip'), null as never, () => {}, () => {});
    const { mood: worked, ...before } = upload; // as saved by v3
    await s.putUpload({ ...before, id: 'u-0000000b' });
    const library = await createLibrary();
    const first = library.mood('u-0000000b');
    const id = await new Promise<string>((resolve) => library.onMood(resolve));
    return { first, id, after: library.mood('u-0000000b'), worked };
  }, metal));
  expect(r.first).toEqual({ l: 0.5, w: 0.5, s: 0.5 });
  expect(r.id).toBe('u-0000000b');
  // Worked out again from the stored WebP maps, so within a step of rounding of the values at upload.
  for (const key of ['l', 'w', 's'] as const) expect(Math.abs(r.after[key] - r.worked![key]), key).toBeLessThanOrEqual(0.02);
  // Kept in the store, so a new visit has them at once.
  const stored = await run(page, async () => {
    const s = await import('/src/uploads/store.ts');
    const { createLibrary } = await import('/src/uploads/library.ts');
    const library = await createLibrary();
    return { meta: (await s.listUploads()).find((m) => m.id === 'u-0000000b')?.mood, library: library.mood('u-0000000b') };
  });
  expect(stored.meta).toEqual(r.after);
  expect(stored.library).toEqual(r.after);
});

// The model tests need the app's renderer, which the app puts on window.showroom with the fixture set.
const openApp = async (page: Page) => {
  test.slow();
  await page.goto('/');
  await expect(page.locator('#loader')).toHaveClass(/done/);
};

test('uploads: models get metres, a colour map and a sane size', async ({ page }) => {
  await openApp(page);
  const zips = Object.fromEntries(['model-fbx.zip', 'model-glb.zip', 'model-huge.zip', 'model-interleaved.zip'].map((name) => [name, [...readFileSync(`tests/fixtures/uploads/${name}`)]]));
  const r = await page.evaluate(async (zips) => {
    const p = await import('/src/uploads/process.ts');
    const m = await import('/src/uploads/model.ts');
    const { renderer } = (window as any).showroom;
    const results: Record<string, { kind: string; height: number; base: number; map: boolean; color: string; notices: string[]; thumb: number[] }> = {};
    for (const [name, bytes] of Object.entries(zips)) {
      const notices: string[] = [];
      const upload = await p.processZip(new File([new Uint8Array(bytes)], name), renderer, () => {}, (message) => notices.push(message));
      // Loads the stored glb again and measures every mesh.
      const glb = new Uint8Array(await (upload.files as { glb: Blob }).glb.arrayBuffer());
      const object = await m.parseModel({ 'stored.glb': glb }, 'stored.glb', renderer);
      object.updateMatrixWorld(true);
      let box: any = null;
      let map = false;
      let color = '';
      object.traverse((o: any) => {
        if (!o.isMesh) return;
        o.geometry.computeBoundingBox();
        const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        box = box ? box.union(b) : b;
        map ||= !!o.material.map;
        color = o.material.color.getHexString();
      });
      const thumb = await createImageBitmap(upload.thumb);
      results[name] = { kind: upload.kind, height: box.max.y - box.min.y, base: box.min.y, map, color, notices, thumb: [thumb.width, thumb.height] };
    }
    return results;
  }, zips);
  const fbx = r['model-fbx.zip'], glb = r['model-glb.zip'], huge = r['model-huge.zip'];
  // No indices, and position and normal share one bufferView, so GLTFLoader gives interleaved attributes.
  const strided = r['model-interleaved.zip'];
  expect(Math.abs(fbx.height - 0.3)).toBeLessThanOrEqual(0.01);
  expect(fbx.map).toBe(true);
  // The FBX's DiffuseColor (0.5, 0.25, 0.25) doesn't tint the zip's colour map.
  expect(fbx.color).toBe('ffffff');
  expect(Math.abs(glb.height - 0.5)).toBeLessThanOrEqual(0.01);
  expect(Math.abs(strided.height - 0.5)).toBeLessThanOrEqual(0.01);
  expect(Math.abs(huge.height - 1)).toBeLessThanOrEqual(0.01);
  expect(huge.notices).toEqual(["This model's size looked wrong, so it's now 1 m tall."]);
  expect([fbx.notices, glb.notices, strided.notices]).toEqual([[], [], []]);
  for (const model of [fbx, glb, huge, strided]) {
    expect(model.kind).toBe('model');
    expect(Math.abs(model.base)).toBeLessThan(0.001);
    expect(model.thumb).toEqual([256, 256]);
  }
});

test('uploads: the triangle limit', async ({ page }) => {
  await openApp(page);
  const r = await page.evaluate(async () => {
    const m = await import('/src/uploads/model.ts');
    const { renderer } = (window as any).showroom;
    // A glb of 500,001 triangles without indices, every corner at the origin.
    const count = 500_001 * 3;
    const json = JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      buffers: [{ byteLength: count * 12 }],
      bufferViews: [{ buffer: 0, byteLength: count * 12 }],
      accessors: [{ bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }],
    });
    const text = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4, ' '));
    const glb = new Uint8Array(28 + text.length + count * 12);
    const view = new DataView(glb.buffer);
    [0x46546c67, 2, glb.length, text.length, 0x4e4f534a].forEach((value, i) => view.setUint32(i * 4, value, true));
    glb.set(text, 20);
    view.setUint32(20 + text.length, count * 12, true);
    view.setUint32(24 + text.length, 0x004e4942, true);
    const files = { 'Many.glb': glb };
    const triangles = m.countTriangles(await m.parseModel(files, 'Many.glb', renderer));
    const message = await m.processModel(files, 'Many.glb', renderer).then(() => 'processed', (error: Error) => error.message);
    return { triangles, message };
  });
  expect(r).toEqual({ triangles: 500001, message: 'This model has more than 500,000 triangles.' });
});

test('uploads: HDRIs are decoded in a Worker, with the sun found', async ({ page }) => {
  await openApp(page);
  const names = ['hdri-exr.zip', 'hdri-hdr.zip', 'hdri-full.zip', 'hdri-glow.zip', 'hdri-16k.zip', 'hdri-16k-spaced.zip', 'hdri-cut.zip'];
  const zips = Object.fromEntries(names.map((name) => [name, [...readFileSync(`tests/fixtures/uploads/${name}`)]]));
  const r = await page.evaluate(async (zips) => {
    const p = await import('/src/uploads/process.ts');
    const { UploadError } = await import('/src/uploads/types.ts');
    // EXRLoader and three at the URLs Vite gives the Worker's imports, to read the stored file back as floats.
    const worker = await (await fetch('/src/uploads/hdri.worker.ts')).text();
    const { EXRLoader } = await import(worker.match(/from ["']([^"']*EXRLoader[^"']*)["']/)![1]);
    const { FloatType } = await import(worker.match(/from ["']([^"']*deps\/three\.js[^"']*)["']/)![1]);
    const { renderer } = (window as any).showroom;
    type Result = { kind?: string; sun?: unknown; size?: number[]; thumb?: number[]; error?: string; column?: Record<string, number>; lowerError?: number; lowerMax?: number };
    const results: Record<string, Result> = {};
    for (const [name, bytes] of Object.entries(zips)) {
      try {
        const upload = await p.processZip(new File([new Uint8Array(bytes)], name), renderer, () => {}, () => {});
        const exr = new EXRLoader().setDataType(FloatType).parse(await (upload.files as { exr: Blob }).exr.arrayBuffer());
        const thumb = await createImageBitmap(upload.thumb);
        // Rows are bottom first, so the lower half is rows 0 to 127 and row 127 is just below the horizon.
        const { data, width } = exr as { data: Float32Array; width: number };
        const at = (x: number, row: number) => (row * width + x) * 4;
        const luminance = (x: number, row: number) => 0.2126 * data[at(x, row)] + 0.7152 * data[at(x, row) + 1] + 0.0722 * data[at(x, row) + 2];
        // hdri-full's lower half is RGBE (184, 184, 184, 126). three's HDRLoader reads that as 184 / 255 * 2^-2.
        let lowerError = 0, lowerMax = 0;
        for (let i = 0; i < at(0, 128); i += 4) for (let c = 0; c < 3; c++) lowerError = Math.max(lowerError, Math.abs(data[i + c] - (184 / 255) * 0.25));
        for (let row = 0; row < 128; row++) for (let x = 0; x < width; x++) lowerMax = Math.max(lowerMax, luminance(x, row));
        const column = { below: luminance(300, 127), middle: luminance(300, 64), bottom: luminance(300, 2) };
        // How much the columns differ in one row: just below the horizon, and 15 degrees below it (256 / 12 rows).
        const spread = (row: number) => {
          const all = Array.from({ length: width }, (_, x) => luminance(x, row));
          return Math.max(...all) - Math.min(...all);
        };
        Object.assign(column, { spreadBelow: spread(127), spread15: spread(127 - Math.round(256 / 12)) });
        results[name] = { kind: upload.kind, sun: upload.sun, size: [exr.width, exr.height], thumb: [thumb.width, thumb.height], column, lowerError, lowerMax };
      } catch (error) {
        // The toast uploader.ts shows: an UploadError's message, otherwise "Couldn't read this zip.".
        results[name] = { error: error instanceof UploadError ? error.message : "Couldn't read this zip." };
      }
    }
    return results;
  }, zips);
  for (const name of ['hdri-exr.zip', 'hdri-hdr.zip']) {
    const { kind, sun, size, thumb, error } = r[name];
    expect(error, name).toBeUndefined();
    expect(kind).toBe('hdri');
    const { direction, color } = sun as { direction: number[]; color: number[] };
    [0, 0.707, -0.707].forEach((value, i) => expect(Math.abs(direction[i] - value), `${name} direction ${direction}`).toBeLessThanOrEqual(0.05));
    color.forEach((value) => expect(value).toBeCloseTo(1, 3));
    expect(size).toEqual([512, 256]);
    expect(thumb).toEqual([256, 128]);
    // Sky-only: the black lower half is filled from the grey above the horizon, darker towards the bottom.
    const { below, middle, bottom } = r[name].column!;
    expect(middle, `${name} lower half`).toBeGreaterThan(0);
    expect(bottom, `${name} bottom`).toBeLessThan(below);
  }
  // Not sky-only: the mid-grey lower half is kept, within half-float rounding.
  expect(r['hdri-full.zip'].error).toBeUndefined();
  expect(r['hdri-full.zip'].lowerError).toBeLessThan(0.002);
  // A pixel of 1000 just above the horizon of a 0.05 sky: the fill stays at most 3 times the median horizon
  // brightness (0.15, plus half-float rounding), and the sun is still found above the horizon.
  expect(r['hdri-glow.zip'].error).toBeUndefined();
  expect(r['hdri-glow.zip'].lowerMax).toBeLessThanOrEqual(0.15 * 1.001);
  expect((r['hdri-glow.zip'].sun as { direction: number[] } | null)?.direction[1]).toBeGreaterThan(0);
  // The glow under the bright pixel shows just below the horizon (about 0.053 against 0.05), but 15 degrees
  // below, every column has the same colour, so there are no vertical bars.
  const { spreadBelow, spread15 } = r['hdri-glow.zip'].column!;
  expect(spreadBelow).toBeGreaterThan(0.001);
  expect(spread15).toBeLessThan(0.0001);
  expect(r['hdri-16k.zip']).toEqual({ error: 'HDRIs up to 8K only.' });
  // Double spaces, a tab and over 4 KB of comments, which HDRLoader still reads.
  expect(r['hdri-16k-spaced.zip']).toEqual({ error: 'HDRIs up to 8K only.' });
  // A cut EXR throws a RangeError while decoding. It is a read error, not the memory message.
  expect(r['hdri-cut.zip']).toEqual({ error: "Couldn't read this zip." });
});

test('uploads: fillBelowHorizon fills only sky-only images', async ({ page }) => {
  const r = await run(page, async () => {
    const { fillBelowHorizon } = await import('/src/uploads/horizon.ts');
    // `width` x 4, bottom row first: rows 0 and 1 are below the horizon, rows 2 and 3 above it.
    const image = (below: number[], above: (x: number) => number[], width = 8) => {
      const data = new Float32Array(width * 4 * 4);
      for (let row = 0; row < 4; row++) for (let x = 0; x < width; x++) data.set(row < 2 ? below : above(x), (row * width + x) * 4);
      return data;
    };
    const pixel = (data: Float32Array, x: number, row: number, width = 8) => [...data.slice((row * width + x) * 4, (row * width + x) * 4 + 4)];
    const sky = image([0, 0, 0, 1], () => [0.2, 0.4, 0.6, 1]);
    const skyFilled = fillBelowHorizon(sky, 8, 4);
    // 64 wide, a 0.1 sky with a brighter column (0.25, under the cap) at x = 0. The 33 px blur wraps, so columns 1
    // and 63 get the same share of it, and column 32 (out of reach) gets none.
    const seam = image([0, 0, 0, 1], (x) => (x === 0 ? [0.25, 0.25, 0.25, 1] : [0.1, 0.1, 0.1, 1]), 64);
    fillBelowHorizon(seam, 64, 4);
    const full = image([0.1, 0.1, 0.1, 1], () => [1, 1, 1, 1]);
    const before = [...full];
    const fullFilled = fillBelowHorizon(full, 8, 4);
    // Like the sunset HDRI: the sky (0.4) runs 3 rows below the middle of an 8 x 256 image, then black.
    const spill = new Float32Array(8 * 256 * 4);
    for (let row = 0; row < 256; row++) for (let x = 0; x < 8; x++) spill.set(row >= 125 ? [0.4, 0.4, 0.4, 1] : [0, 0, 0, 1], (row * 8 + x) * 4);
    const spillFilled = fillBelowHorizon(spill, 8, 256);
    return {
      spillFilled,
      skyFilled,
      horizon: pixel(sky, 3, 1),
      bottom: pixel(sky, 3, 0),
      seam: [pixel(seam, 1, 1, 64)[0], pixel(seam, 63, 1, 64)[0], pixel(seam, 32, 1, 64)[0]],
      fullFilled,
      fullSame: [...full].every((v, i) => v === before[i]),
    };
  });
  expect(r.skyFilled).toBe(true);
  [0.2, 0.4, 0.6, 1].forEach((v, i) => expect(r.horizon[i]).toBeCloseTo(v, 5));
  [0.1, 0.2, 0.3, 1].forEach((v, i) => expect(r.bottom[i]).toBeCloseTo(v, 5));
  expect(r.seam[0]).toBeCloseTo(0.1 + 0.15 / 33, 5);
  expect(r.seam[1]).toBeCloseTo(r.seam[0], 5);
  expect(r.seam[2]).toBeCloseTo(0.1, 5);
  expect(r.fullFilled).toBe(false);
  expect(r.fullSame).toBe(true);
  // A little sky just below the middle row doesn't stop the fill.
  expect(r.spillFilled).toBe(true);
});

test('pieces: the Living room is built from pieces, with lamps and ground', async ({ page }) => {
  // This one opens the app, then reads the active room's built room through the showroom hook.
  await page.goto('/#v=2&room=living');
  await expect(page.locator('#loader')).toHaveClass(/done/);
  const r = await page.evaluate(() => {
    type Point = { x: number; y: number; z: number };
    type Group = { userData: Record<string, unknown>; position: Point; children: Group[] };
    const built = (window as unknown as {
      showroom: {
        rooms: () => {
          group: Group;
          pieces: { id: string; type: string; group: Group }[];
          types: { type: string }[];
          ground: unknown[];
          bounds: Record<string, number>;
          lampPositions: () => Point[];
        };
      };
    }).showroom.rooms();
    const before = built.lampPositions().map((p) => ({ x: p.x, y: p.y, z: p.z }));
    const lamp = built.pieces.find((p) => p.id === 'floor-lamp')!.group;
    lamp.position.x += 1;
    const after = built.lampPositions().map((p) => ({ x: p.x, y: p.y, z: p.z }));
    lamp.position.x -= 1;
    const groups = new Set(built.pieces.map((p) => p.group));
    return {
      ids: built.pieces.map((p) => p.id),
      tagged: built.pieces.every((p) => p.group.userData.piece === p.id),
      shellUntagged: built.group.children.filter((c) => !groups.has(c)).every((c) => c.userData.piece === undefined),
      ground: built.ground.length,
      bounds: built.bounds,
      before,
      after,
      pieceTypes: [...new Set(built.pieces.map((p) => p.type))],
      types: built.types.map((t) => t.type),
    };
  });
  expect(r.ids).toEqual(['sofa', 'armchair', 'coffee-table', 'rug', 'pouf', 'sideboard', 'floor-lamp', 'dining-table', 'chair-1', 'chair-2', 'chair-3', 'chair-4']);
  expect(r.tagged).toBe(true);
  expect(r.shellUntagged).toBe(true);
  expect(r.ground).toBeGreaterThanOrEqual(1);
  expect(Object.values(r.bounds).every(Number.isFinite)).toBe(true);
  expect(r.bounds).toEqual({ x0: -3.5, x1: 3.5, z0: -2.5, z1: 2.5 });
  expect(r.before).toHaveLength(2);
  expect(r.after).toHaveLength(2);
  // Exactly one lamp moved, by +1 on x, and the other stayed put.
  const moved = r.after.filter((p, i) => Math.abs(p.x - r.before[i].x - 1) < 1e-6 && p.y === r.before[i].y && p.z === r.before[i].z);
  const still = r.after.filter((p, i) => p.x === r.before[i].x && p.y === r.before[i].y && p.z === r.before[i].z);
  expect([moved.length, still.length]).toEqual([1, 1]);
  expect(r.types).toEqual(r.pieceTypes);
  expect(r.types.filter((t) => t === 'chair')).toHaveLength(1);
  await expectPiecesOnGround(page);
});

// Facts about the active room's pieces, after its models have loaded: ids, tags, lamps, and for each piece whether
// its built place is inside the bounds, and the height of the fixed ground there (a downward ray against
// built.ground only), next to the piece group's own height.
const pieceFacts = (page: Page) =>
  page.evaluate(async () => {
    type Point = { x: number; y: number; z: number };
    type Node = { userData: Record<string, unknown>; position: Point; children: Node[]; traverse(fn: (o: Node) => void): void };
    const built = (window as unknown as {
      showroom: {
        rooms: () => {
          group: Node;
          pieces: { id: string; type: string; group: Node; home: { x: number; z: number; turn: number } }[];
          types: { type: string }[];
          ground: Node[];
          bounds: { x0: number; x1: number; z0: number; z1: number };
          lampPositions: () => Point[];
          models: Promise<string[]>;
        };
      };
    }).showroom.rooms();
    const failed = await built.models;
    const { dropBelow } = await import('/src/placement.ts');
    const b = built.bounds;
    const groundAt = (x: number, z: number) => {
      const ys = built.ground
        .map((mesh) => dropBelow({ x, y: 50, z } as never, mesh as never))
        .filter((hit): hit is NonNullable<typeof hit> => hit !== null)
        .map((hit) => hit.y);
      return ys.length ? Math.max(...ys) : null;
    };
    const groups = new Set(built.pieces.map((p) => p.group));
    return {
      failed,
      ids: built.pieces.map((p) => p.id),
      tagged: built.pieces.every((p) => p.group.userData.piece === p.id),
      shellUntagged: built.group.children.filter((c) => !groups.has(c)).every((c) => c.userData.piece === undefined),
      lamps: built.lampPositions().length,
      types: built.types.map((t) => t.type),
      pieceTypes: [...new Set(built.pieces.map((p) => p.type))],
      places: built.pieces.map((p) => ({
        id: p.id,
        inside: p.home.x >= b.x0 && p.home.x <= b.x1 && p.home.z >= b.z0 && p.home.z <= b.z1,
        ground: groundAt(p.home.x, p.home.z),
        y: p.group.position.y,
        turn: p.home.turn,
      })),
      slots: Object.fromEntries(
        built.pieces.map((p) => {
          const slots = new Set<unknown>();
          p.group.traverse((o) => o.userData.slot && slots.add(o.userData.slot));
          return [p.id, [...slots]];
        }),
      ),
    };
  });

// Every piece is built inside the bounds, over fixed ground, at the height of that ground.
async function expectPiecesOnGround(page: Page) {
  const r = await pieceFacts(page);
  for (const place of r.places) {
    expect(place.inside, `${place.id} inside bounds`).toBe(true);
    expect(place.ground, `${place.id} over fixed ground`).not.toBeNull();
    expect(Math.abs(place.y - place.ground!), `${place.id} at ground height`).toBeLessThan(1e-6);
  }
  return r;
}

const openRoom = async (page: Page, room: string) => {
  await page.goto(`/#v=2&room=${room}`);
  await expect(page.locator('#loader')).toHaveClass(/done/);
};

test('pieces: the Bedroom is built from pieces, with three lamps', async ({ page }) => {
  await openRoom(page, 'bedroom');
  const r = await expectPiecesOnGround(page);
  expect(r.failed).toEqual([]);
  expect(r.ids).toEqual(['bed', 'nightstand-1', 'nightstand-2', 'rug', 'dresser', 'desk', 'desk-chair']);
  expect(r.tagged).toBe(true);
  expect(r.shellUntagged).toBe(true);
  expect(r.lamps).toBe(3);
  expect(r.types).toEqual(r.pieceTypes);
  expect(r.slots.bed).toEqual(['woodwork', 'bedding', 'accents']);
});

test('pieces: the Bathroom is built from pieces, and the wall-mounted items are not pieces', async ({ page }) => {
  await openRoom(page, 'bathroom');
  const r = await expectPiecesOnGround(page);
  expect(r.failed).toEqual([]);
  expect(r.ids).toEqual(['bathtub', 'toilet', 'vanity']);
  expect(r.tagged).toBe(true);
  // The shower, towel rail, towels, wall lamp and mirror stay in the room's own group.
  expect(r.shellUntagged).toBe(true);
  expect(r.slots.vanity).toEqual(['vanity', 'countertop']);
  // Only the fixed wall lamp.
  expect(r.lamps).toBe(1);
  // Each wall-mounted item, found by its material or surface, has no piece above it. The vanity is not a lamp.
  const wall = await page.evaluate(() => {
    type Node = { userData: Record<string, unknown>; parent: Node | null; material?: unknown; isMesh?: boolean; traverse(fn: (o: Node) => void): void };
    const built = (window as unknown as {
      showroom: { rooms: () => { group: Node; pieces: { id: string; lamp: boolean }[]; shade: unknown; mirrors: unknown[] } };
    }).showroom.rooms();
    const inPiece = (object: Node) => {
      for (let o: Node | null = object; o; o = o.parent) if (o.userData.piece) return true;
      return false;
    };
    const found: Record<string, boolean[]> = { towels: [], screen: [], shade: [], mirror: [] };
    built.group.traverse((o) => {
      if (!o.isMesh) return;
      const material = o.material as { transparent?: boolean };
      if (o.userData.slot === 'towels') found.towels.push(inPiece(o));
      if (material.transparent) found.screen.push(inPiece(o));
      if (o.material === built.shade) found.shade.push(inPiece(o));
      if (built.mirrors.includes(o.material)) found.mirror.push(inPiece(o));
    });
    return { found, vanityLamp: built.pieces.find((p) => p.id === 'vanity')!.lamp, lamps: built.pieces.filter((p) => p.lamp).map((p) => p.id) };
  });
  for (const [item, inPieces] of Object.entries(wall.found)) {
    expect(inPieces.length, `${item} meshes`).toBeGreaterThan(0);
    expect(inPieces.every((inside) => !inside), `${item} is not in a piece`).toBe(true);
  }
  expect(wall.vanityLamp).toBe(false);
  expect(wall.lamps).toEqual([]);
});

test('pieces: a copy gets its own id and no texture spread overlay', async ({ page }) => {
  await openRoom(page, 'living');
  const r = await page.evaluate(async () => {
    type Node = { userData: Record<string, unknown>; children: Node[]; add(o: Node): void; remove(o: Node): void; clone(): Node; uuid: string };
    const built = (window as unknown as {
      showroom: { rooms: () => { pieces: { id: string; type: string; group: Node }[]; types: { type: string; make(id: string): Promise<Node> }[] } };
    }).showroom.rooms();
    const source = built.pieces.find((p) => p.id === 'chair-1')!.group;
    // An overlay as the spread adds one, next to the piece's meshes.
    const overlay = source.children[0].clone();
    overlay.userData = { overlay: true };
    source.add(overlay);
    const copy = await built.types.find((t) => t.type === 'chair')!.make('chair+1');
    source.remove(overlay);
    return {
      id: copy.userData.piece,
      overlays: copy.children.filter((c) => c.userData.overlay).length,
      children: copy.children.length,
      sourceChildren: source.children.length,
    };
  });
  expect(r.id).toBe('chair+1');
  expect(r.overlays).toBe(0);
  expect(r.children).toBe(r.sourceChildren);
});

test('pieces: the Garden is built from pieces, with rocks, path lights and the table set on the deck', async ({ page }) => {
  await openRoom(page, 'garden');
  const r = await expectPiecesOnGround(page);
  expect(r.failed).toEqual([]);
  expect(r.ids).toEqual(['path-light-1', 'path-light-2', 'path-light-3', 'path-light-4', 'table-set', 'rock-1', 'rock-2', 'shrub-1', 'planter']);
  expect(r.tagged).toBe(true);
  expect(r.shellUntagged).toBe(true);
  expect(r.lamps).toBe(4);
  expect(r.types).toEqual(r.pieceTypes);
  // The rocks keep their Rocks surface and their built turn.
  expect(r.slots['rock-1']).toEqual(['rocks']);
  expect(r.slots['rock-2']).toEqual(['rocks']);
  expect(r.places.find((p) => p.id === 'rock-1')!.turn).toBe(0.6);
  expect(r.places.find((p) => p.id === 'rock-2')!.turn).toBe(2.1);
  // The table set stands on the deck, 0.18 m up.
  expect(r.places.find((p) => p.id === 'table-set')!.y).toBeCloseTo(0.18, 6);
  expect(r.slots['table-set']).toEqual(['cushions']);
});

// Task 7: the mood maths (PRD 17.6). src/mood.ts is pure, so these run in Node with no browser.
test('mood values: the app and the script agree on category bases', async () => {
  const script = await import('../scripts/mood-values.mjs');
  const app = await import('../src/mood.ts');
  expect(app.CATEGORY_SOFTNESS).toEqual(script.CATEGORY_SOFTNESS);
  expect(app.WARMTH_DIVISOR).toBe(script.WARMTH_DIVISOR);
});

const surface = (slot: string, area: number, l: number, w: number, s: number, textureName = `${slot} tex`) => ({ slot, slotName: slot, textureName, area, l, w, s });
const light = (d: number, lamps: number, hours: number, hdri = false) => ({ d, lamps, hdri, hours });

test('mood: a known room gives known scores that add up to 100', async () => {
  const m = await import('../src/mood.ts');
  const room = [surface('floor', 10, 0.8, 0.4, 0.3), surface('walls', 20, 0.9, 0.5, 0.5)];
  const dark = [surface('floor', 10, 0.1, 0.8, 0.9), surface('walls', 20, 0.15, 0.7, 0.6)];
  const day = m.read(room, light(1, 0, 12));
  const night = m.read(dark, light(0, 1, 21));
  expect(day.winner).toBe('bright');
  expect(night.winner).toBe('moody');
  // By hand from PRD 17.6: L = 0.8667, W = 0.4667, S = 0.4333, D = 1, lamps 0.
  // Bright 0.8667, Cozy 0.4667 × 0.4333 × 0.3 = 0.0607, Moody 0. With EPS: 0.8867, 0.0807, 0.02, total 0.9873.
  expect([day.cozy, day.bright, day.moody]).toEqual([8, 90, 2]);
  const sums = [m.read(room, light(0.37, 0, 17)), m.read(dark, light(0.5, 0, 10)), day, night].map((x) => x.cozy + x.bright + x.moody);
  expect(sums).toEqual([100, 100, 100, 100]);
  expect(day.sentence).toMatch(/midday sun\. It reads bright\.$/);
  expect(night.sentence).toMatch(/lamplight\. It reads moody\.$/);
  // An empty room, a surface with no area, and a value that isn't a number all stay finite and add up to 100.
  for (const odd of [m.read([], light(1, 0, 12)), m.read([surface('floor', 0, 0.5, 0.5, 0.5), surface('walls', 5, Number.NaN, 0.5, 0.5)], light(0.5, 0.5, 19))]) {
    expect([odd.cozy, odd.bright, odd.moody].every(Number.isFinite)).toBe(true);
    expect(odd.cozy + odd.bright + odd.moody).toBe(100);
    expect(odd.sentence).not.toMatch(/NaN|undefined/);
  }
  expect(m.read([], light(1, 0, 12)).sentence).toBe('It reads bright.');
});

test('mood: sentence names the two biggest pushes, skips small surfaces, adds the runner-up', async () => {
  const m = await import('../src/mood.ts');
  // 50%, 47% and 3% of the area. Cozy and Bright come out 3 points apart, so the runner-up is named.
  const close = m.read(
    [
      surface('Upholstery', 50, 0.6, 0.8, 0.6, 'Bouclé, Bubbly Rows'),
      surface('Floor', 47, 0.6, 0.8, 0.6, 'Ash Wood Board'),
      surface('Rugs', 3, 0.6, 1, 1, 'Tiny Rug'),
    ],
    light(0.5, 0, 12),
  );
  expect(close.winner).toBe('cozy');
  expect(close.runnerUp).toBe('bright');
  expect(close.cozy - close.bright).toBeLessThanOrEqual(m.CLOSE_POINTS);
  expect(close.sentence).toBe('Bouclé, Bubbly Rows on the Upholstery and Ash Wood Board on the Floor, in midday sun. It reads cozy, with some bright.');

  // The push is the area share times the winning mood's term, so a smaller, darker surface can come first for Moody.
  const moody = m.read([surface('Walls', 60, 0.5, 0.5, 0.5, 'Grey'), surface('Floor', 40, 0.05, 0.5, 0.5, 'Slate')], light(0, 1, 21));
  expect(moody.sentence).toBe('Slate on the Floor and Grey on the Walls, in lamplight. It reads moody.');

  // A surface under 5% is never named, so this room names one. Far apart moods add no runner-up.
  const one = m.read([surface('Floor', 96, 0.9, 0.5, 0.5, 'Chalk'), surface('Accents', 4, 1, 0.5, 0.5, 'White')], light(1, 0, 8));
  expect(one.runnerUp).toBeNull();
  expect(one.sentence).toBe('Chalk on the Floor, in morning light. It reads bright.');

  // The light words, and an HDRI sky.
  const words = [9.99, 10, 15.99, 16, 19.99, 20, 22].map((hours) => m.read([surface('Floor', 1, 0.5, 0.5, 0.5, 'Oak')], light(0.5, 0, hours)).sentence.match(/, in (.*?)\. It reads/)![1]);
  expect(words).toEqual(['morning light', 'midday sun', 'midday sun', 'golden-hour light', 'golden-hour light', 'lamplight', 'lamplight']);
  expect(m.read([surface('Ground', 1, 0.5, 0.5, 0.5, 'Grass')], light(0.5, 0, 21, true)).sentence).toMatch(/^Grass on the Ground, in the sky's light\./);

  // Names are returned as given. The meter sets them with textContent (PRD 17.6).
  expect(m.read([surface('Floor', 1, 0.9, 0.5, 0.5, '<b>oak</b>.zip')], light(1, 0, 12)).sentence).toBe('<b>oak</b>.zip on the Floor, in midday sun. It reads bright.');
});

test('mood: sun strength and HDRI strength', async () => {
  const m = await import('../src/mood.ts');
  expect(m.sunStrength(0)).toBe(0);
  expect(m.sunStrength(Math.PI / 2)).toBe(1);
  expect(m.sunStrength(Math.PI / 6)).toBeCloseTo(0.5, 10);
  expect(m.sunStrength(-0.3)).toBe(0);
  expect(m.hdriStrength({ direction: [0, 0.5, 0.87], color: [1, 1, 1] } as never)).toBe(0.5);
  expect(m.hdriStrength({ direction: [0.6, 0.8, 0], color: [1, 1, 1] } as never)).toBe(0.8);
  expect(m.hdriStrength(null)).toBe(0.5);
});

test('mood: removing a piece changes the area weights', async ({ page }) => {
  await openRoom(page, 'living');
  const r = await page.evaluate(async () => {
    const { surfaceAreas } = await import('/src/areas.ts');
    type Node = { userData: Record<string, unknown>; children: Node[]; position: { x: number }; add(o: Node): void; remove(o: Node): void; clone(): Node };
    const built = (window as unknown as {
      showroom: { rooms: () => { group: Node; pieces: { id: string; group: Node }[]; types: { type: string; make(id: string): Promise<Node> }[] } };
    }).showroom.rooms();
    const areas = () => surfaceAreas(built.group as never) as Record<string, number>;
    const all = areas();
    const sofa = built.pieces.find((p) => p.id === 'sofa')!.group;
    const cached = !!sofa.userData.areas;
    // Moving a piece keeps its areas.
    sofa.position.x += 0.5;
    const moved = areas();
    sofa.position.x -= 0.5;
    // An added copy counts.
    const copy = await built.types.find((t) => t.type === 'chair')!.make('chair+1');
    built.group.add(copy);
    const withCopy = areas();
    const chairOnly = surfaceAreas(copy as never) as Record<string, number>;
    built.group.remove(copy);
    // The sofa, the armchair and the four chairs hold all the Upholstery.
    const upholstered = built.pieces.filter((p) => ['sofa', 'armchair', 'chair-1', 'chair-2', 'chair-3', 'chair-4'].includes(p.id)).map((p) => p.group);
    for (const group of upholstered) built.group.remove(group);
    const without = areas();
    // A placed model has no surface slot, so it adds nothing.
    const model = sofa.children[0].clone();
    delete model.userData.slot;
    built.group.add(model);
    const withModel = areas();
    built.group.remove(model);
    for (const group of upholstered) built.group.add(group);
    return { all, cached, moved, withCopy, chairOnly, without, withModel, back: areas() };
  });
  expect(r.all.upholstery).toBeGreaterThan(0);
  expect(r.all.floor).toBeGreaterThan(30); // the 7 × 5 m floor's top, at least
  expect(r.cached).toBe(true);
  expect(r.moved).toEqual(r.all);
  expect(r.chairOnly.upholstery).toBeGreaterThan(0);
  expect(r.withCopy.upholstery).toBeCloseTo(r.all.upholstery + r.chairOnly.upholstery, 6);
  expect(r.without.upholstery ?? 0).toBe(0);
  expect(r.without.floor).toBeCloseTo(r.all.floor, 6);
  expect(r.withModel).toEqual(r.without);
  // Put back, in another order among the room's children, so the sums may differ in the last bits.
  expect(Object.keys(r.back).sort()).toEqual(Object.keys(r.all).sort());
  for (const slot of Object.keys(r.all)) expect(r.back[slot], slot).toBeCloseTo(r.all[slot], 9);
});

// Task 8: the meter's surface list (PRD 17.6). Pure, so these run in Node too.
test('mood: a placeholder colour gives its own lightness, warmth and softness', async () => {
  const m = await import('../src/mood.ts');
  expect(m.moodOfColour('#ffffff', 1)).toEqual({ l: 1, w: 0.5, s: 0.75 });
  expect(m.moodOfColour('#000000', 0)).toEqual({ l: 0, w: 0.5, s: 0.25 });
  // Warm and cool: (R − B) / 128 is clamped to 0 to 1 after adding 0.5.
  expect(m.moodOfColour('#ff0000', 0.8)).toEqual({ l: 0.21, w: 1, s: 0.65 });
  expect(m.moodOfColour('#0000ff', 0.8)).toEqual({ l: 0.07, w: 0, s: 0.65 });
  // The Living room floor's placeholder, #b89b7a: R 184, G 155, B 122.
  expect(m.moodOfColour('#b89b7a', 0.8)).toEqual({ l: 0.62, w: 0.98, s: 0.65 });
  // A bad colour reads as mid grey, not NaN.
  expect(Object.values(m.moodOfColour('nope', 0.8)).every(Number.isFinite)).toBe(true);
});

test('mood: the surface list uses the texture, the placeholder while it loads, and neutral for an upload with no values', async () => {
  const m = await import('../src/mood.ts');
  const placeholder = { l: 0.6, w: 0.9, s: 0.65 };
  const list = m.roomSurfaces([
    { slot: 'floor', slotName: 'Floor', area: 20, shown: { name: 'Oak', mood: { l: 0.56, w: 1, s: 0.6 }, ready: true }, placeholder },
    { slot: 'walls', slotName: 'Walls', area: 30, shown: { name: 'Plaster', mood: { l: 0.92, w: 0.63, s: 0.65 }, ready: false }, placeholder },
    { slot: 'rugs', slotName: 'Rugs', area: 5, shown: { name: 'texture-metal', mood: undefined, ready: true }, placeholder },
    { slot: 'ground', slotName: 'Ground', area: undefined, shown: undefined, placeholder },
  ]);
  expect(list).toEqual([
    { slot: 'floor', slotName: 'Floor', textureName: 'Oak', area: 20, l: 0.56, w: 1, s: 0.6 },
    { slot: 'walls', slotName: 'Walls', textureName: 'Plaster', area: 30, ...placeholder },
    { slot: 'rugs', slotName: 'Rugs', textureName: 'texture-metal', area: 5, l: 0.5, w: 0.5, s: 0.5 },
    { slot: 'ground', slotName: 'Ground', textureName: m.PLAIN_NAME, area: 0, ...placeholder },
  ]);
  const reading = m.read(list, { d: 0.5, lamps: 0, hdri: false, hours: 12 });
  expect(reading.cozy + reading.bright + reading.moody).toBe(100);
  expect(reading.sentence).not.toMatch(/NaN|undefined/);
});

// Task 9: recipes (PRD 17.5). Pure, so these run in Node.
test('recipes: matches and changes', async () => {
  const r = await import('../src/recipes.ts');
  const cozy = { time: 18.5, textures: { floor: 'oak-fixture', walls: 'clay-fixture' } };
  const room = { floor: 'oak-fixture', walls: 'clay-fixture', rugs: 'velvet-fixture' };
  expect(r.matches(cozy, room, 18.5)).toBe(true);
  // Within 0.01 h of the recipe's time, and not past it.
  expect(r.matches(cozy, room, 18.509)).toBe(true);
  expect(r.matches(cozy, room, 18.52)).toBe(false);
  expect(r.matches(cozy, room, Number.NaN)).toBe(false);
  // Every listed surface has to agree. Surfaces the recipe leaves out don't count.
  expect(r.matches(cozy, { ...room, walls: 'plaster-fixture' }, 18.5)).toBe(false);
  expect(r.matches(cozy, { floor: 'oak-fixture' }, 18.5)).toBe(false);
  expect(r.matches(cozy, { ...room, rugs: 'linen-fixture' }, 18.5)).toBe(true);
  // A recipe with no textures matches on the time alone.
  expect(r.matches({ time: 12, textures: {} }, room, 12)).toBe(true);
  expect(r.matches({ time: 12, textures: {} }, room, 21)).toBe(false);
  // changes lists only the surfaces that would change, with their new texture.
  expect(r.changes(cozy, { floor: 'walnut-fixture', walls: 'clay-fixture' })).toEqual({ floor: 'oak-fixture' });
  expect(r.changes(cozy, room)).toEqual({});
  expect(r.changes(cozy, {})).toEqual({ floor: 'oak-fixture', walls: 'clay-fixture' });
  expect(r.changes({ time: 21, textures: {} }, room)).toEqual({});
  expect(Object.keys(r.RECIPE_NAMES)).toEqual(r.RECIPE_KEYS);
  expect(r.RECIPE_SUBTITLES).toEqual({ cozy: 'golden hour', bright: 'midday', moody: 'after dark' });
});

test('recipes: the app and the set check agree on the times', async () => {
  const script = await import('../scripts/recipes.mjs');
  const app = await import('../src/recipes.ts');
  expect(app.RECIPE_TIMES).toEqual(script.RECIPE_TIMES);
  expect(app.RECIPE_TIMES).toEqual({ cozy: 18.5, bright: 12, moody: 21 });
});

test('cinematic: the time cycles from 06:00 to 22:00 in 60 s, and the HDRI turns once round', async () => {
  const c = await import('../src/cinematic.ts');
  expect(c.CYCLE_SECONDS).toBe(60);
  expect(c.SHOT_SECONDS).toBe(8);
  expect(c.cycleTime(6, 0)).toBe(6);
  expect(c.cycleTime(6, 30)).toBeCloseTo(14, 9);
  expect(c.cycleTime(6, 59.99)).toBeCloseTo(22, 2);
  expect(c.cycleTime(6, 60)).toBeCloseTo(6, 9);
  // It goes on from the time it starts at, and after 22:00 starts again at 06:00.
  expect(c.cycleTime(18.5, 0)).toBe(18.5);
  expect(c.cycleTime(18.5, 15)).toBeCloseTo(6.5, 9);
  expect(c.cycleTime(22, 0)).toBe(6);
  for (let s = 0; s < 200; s += 7.3) {
    const hours = c.cycleTime(12, s);
    expect(hours).toBeGreaterThanOrEqual(6);
    expect(hours).toBeLessThan(22);
  }
  expect(c.cycleTurn(90, 0)).toBe(90);
  expect(c.cycleTurn(90, 15)).toBeCloseTo(180, 9);
  expect(c.cycleTurn(90, 45)).toBeCloseTo(0, 9);
  expect(c.cycleTurn(90, 60)).toBeCloseTo(90, 9);
});

test('cinematic: a shot drifts toward the middle of the azimuth range and keeps its distance and height', async () => {
  const c = await import('../src/cinematic.ts');
  const view = { minAzimuth: -0.2, maxAzimuth: Math.PI / 2 + 0.2 };
  const at = (azimuth: number) => {
    const target = { x: 1, y: 0.5, z: -1 };
    const position = { x: target.x + 5 * Math.sin(azimuth) * 0.8, y: target.y + 3, z: target.z + 5 * Math.cos(azimuth) * 0.8 };
    return { position, target } as any;
  };
  const azimuthOf = (shot: any, [x, , z]: number[]) => Math.atan2(x - shot.target.x, z - shot.target.z);
  // Left of the middle it turns toward +x, right of it toward +z, by DRIFT over the whole shot.
  const low = at(0.1);
  expect(azimuthOf(low, c.shotPosition(low, view as any, 0))).toBeCloseTo(0.1, 9);
  expect(azimuthOf(low, c.shotPosition(low, view as any, 1))).toBeCloseTo(0.1 + c.DRIFT, 9);
  const high = at(1.5);
  expect(azimuthOf(high, c.shotPosition(high, view as any, 1))).toBeCloseTo(1.5 - c.DRIFT, 9);
  // Near a limit it stops short of it.
  const edge = at(view.maxAzimuth - 0.01);
  for (const within of [0, 0.5, 1]) expect(azimuthOf(edge, c.shotPosition(edge, view as any, within))).toBeLessThanOrEqual(view.maxAzimuth);
  for (const within of [0, 0.3, 1]) {
    const [x, y, z] = c.shotPosition(low, view as any, within);
    expect(y).toBeCloseTo(3.5, 9);
    expect(Math.hypot(x - 1, y - 0.5, z + 1)).toBeCloseTo(c.spherical(low).distance, 9);
  }
});
