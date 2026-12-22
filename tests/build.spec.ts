import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

// Build checks from PRD section 12: the texture script's validation (7.3) and set isolation (7.4).
const root = resolve(import.meta.dirname, '..');

test('the texture script lists every problem and stops', () => {
  // A small project in a temp folder: oak has its maps, linen is missing its roughness map, ghost has no folder.
  const dir = mkdtempSync(join(tmpdir(), 'texture-check-'));
  try {
    mkdirSync(join(dir, 'src/textures'), { recursive: true });
    cpSync(join(root, 'src/textures/slots.json'), join(dir, 'src/textures/slots.json'));
    cpSync(join(root, 'src/rooms.json'), join(dir, 'src/rooms.json'));
    const texture = (slug: string, category: string) => ({ slug, name: slug, category, poliigonUrl: '', sizeCm: [100, 100] });
    writeFileSync(
      join(dir, 'src/textures/fixture.json'),
      JSON.stringify({
        set: 'fixture',
        defaults: { living: { floor: 'linen' } },
        textures: [texture('oak', 'wood'), texture('linen', 'fabric'), texture('ghost', 'wood')],
      }),
    );
    for (const [slug, maps] of [['oak', ['BaseColor', 'Normal', 'Roughness']], ['linen', ['BaseColor', 'Normal']]] as const) {
      mkdirSync(join(dir, 'assets-src/fixture', slug), { recursive: true });
      for (const map of maps) writeFileSync(join(dir, 'assets-src/fixture', slug, `${slug}_${map}.png`), '');
    }

    const run = spawnSync('node', [join(root, 'scripts/build-textures.mjs'), 'fixture'], { cwd: dir, encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('ghost: no folder at');
    expect(run.stderr).toContain('linen: no roughness map');
    expect(run.stderr).toContain('living/walls: no texture in stone or wall');
    expect(run.stderr).toContain('living/floor: default "linen" is missing or not accepted');
    expect(run.stderr).toContain('garden/ground: no texture in ground');
    expect(run.stderr).toContain('bathroom/towels: default "" is missing');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build: every texture in every set has mood values', () => {
  for (const set of ['free', 'fixture', 'premium']) {
    const manifest = JSON.parse(readFileSync(join(root, `src/textures/${set}.json`), 'utf8'));
    for (const { slug, mood } of manifest.textures) {
      expect(Object.keys(mood ?? {}), `${set}/${slug}`).toEqual(['l', 'w', 's']);
      for (const value of Object.values(mood) as number[]) {
        expect(value >= 0 && value <= 1 && Math.round(value * 100) / 100 === value, `${set}/${slug}: ${value}`).toBe(true);
      }
    }
  }
});

test('mood values are written into a manifest, keeping the rest of it and its layout', async () => {
  const { writeMoods } = await import('../scripts/mood-values.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'texture-mood-'));
  try {
    // The hand-written free manifest comes back byte for byte when no mood changes.
    const free = readFileSync(join(root, 'src/textures/free.json'), 'utf8');
    writeFileSync(join(dir, 'free.json'), free);
    writeMoods(join(dir, 'free.json'), {});
    expect(readFileSync(join(dir, 'free.json'), 'utf8')).toBe(free);

    const manifest = {
      set: 'fixture',
      defaults: { living: { floor: 'oak' } },
      textures: [
        { slug: 'oak', name: 'Oak', category: 'wood', poliigonUrl: 'https://www.poliigon.com/', sizeCm: [200, 200] },
        { slug: 'other', name: 'Other', category: 'stone', poliigonUrl: 'https://www.poliigon.com/', mood: { l: 0.1, w: 0.2, s: 0.3 }, sizeCm: [100, 100] },
      ],
    };
    writeFileSync(join(dir, 'fixture.json'), JSON.stringify(manifest));
    writeMoods(join(dir, 'fixture.json'), { oak: { l: 0.46, w: 1, s: 0.5 }, other: { l: 0.9, w: 0.5, s: 0.4 }, ghost: { l: 0, w: 0, s: 0 } });
    const text = readFileSync(join(dir, 'fixture.json'), 'utf8');
    const written = JSON.parse(text);
    expect(written.textures[0]).toEqual({ ...manifest.textures[0], mood: { l: 0.46, w: 1, s: 0.5 } });
    // A new mood goes last. A changed one stays where it was.
    expect(Object.keys(written.textures[0])).toEqual(['slug', 'name', 'category', 'poliigonUrl', 'sizeCm', 'mood']);
    expect(Object.keys(written.textures[1])).toEqual(['slug', 'name', 'category', 'poliigonUrl', 'mood', 'sizeCm']);
    expect(written.textures[1].mood).toEqual({ l: 0.9, w: 0.5, s: 0.4 });
    expect(written.textures).toHaveLength(2); // a slug that isn't in the set adds nothing
    expect(written.defaults).toEqual(manifest.defaults);
    expect(text).toContain('"mood": { "l": 0.46, "w": 1, "s": 0.5 }');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build: recipes are valid in every set', async () => {
  const { recipeErrors } = await import('../scripts/recipes.mjs');
  const rooms = JSON.parse(readFileSync(join(root, 'src/rooms.json'), 'utf8'));
  const slots = JSON.parse(readFileSync(join(root, 'src/textures/slots.json'), 'utf8'));
  for (const set of ['free', 'fixture', 'premium']) {
    const manifest = JSON.parse(readFileSync(join(root, `src/textures/${set}.json`), 'utf8'));
    // The premium set has no textures yet, so it has no recipes either.
    if (!manifest.textures.length) continue;
    expect(recipeErrors(manifest, rooms, slots), set).toEqual([]);
    for (const room of Object.keys(rooms)) expect(Object.keys(manifest.recipes[room]), `${set}/${room}`).toEqual(['cozy', 'bright', 'moody']);
  }
});

// The rock model sizes in v3, from `git show 0806b90:models-built/<id>.glb`. Their textures never show, because
// the Rocks surface replaces their material (PRD 15.9), so v4 builds them without textures (17.9).
const ROCK_BYTES_V3: Record<string, number> = { rock_07: 604572, rock_09: 577048 };

// The JSON chunk of a .glb: a 12-byte header, then the chunk's length, its type and the JSON.
const glbJson = (file: string) => {
  const bytes = readFileSync(file);
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
};

test('build: the rock models carry no textures', () => {
  for (const [id, v3Bytes] of Object.entries(ROCK_BYTES_V3)) {
    const file = join(root, 'models-built', `${id}.glb`);
    const json = glbJson(file);
    expect(json.images ?? [], id).toEqual([]);
    expect(json.textures ?? [], id).toEqual([]);
    expect(readFileSync(file).length, id).toBeLessThan(v3Bytes);
    // The meshes keep their geometry and UVs.
    for (const mesh of json.meshes) {
      for (const primitive of mesh.primitives) expect(Object.keys(primitive.attributes), id).toEqual(expect.arrayContaining(['POSITION', 'NORMAL', 'TEXCOORD_0']));
    }
  }
});

test('the texture script stops on a bad recipe, naming the room, recipe and surface', () => {
  const dir = mkdtempSync(join(tmpdir(), 'recipe-check-'));
  try {
    mkdirSync(join(dir, 'src/textures'), { recursive: true });
    cpSync(join(root, 'src/textures/slots.json'), join(dir, 'src/textures/slots.json'));
    cpSync(join(root, 'src/rooms.json'), join(dir, 'src/rooms.json'));
    const manifest = JSON.parse(readFileSync(join(root, 'src/textures/fixture.json'), 'utf8'));
    manifest.recipes.living.cozy.textures.ground = 'grass-fixture'; // the Living room has no Ground
    manifest.recipes.bedroom.bright.textures.floor = 'ghost-fixture'; // not in the set
    manifest.recipes.bathroom.moody.textures.countertop = 'oak-fixture'; // wood, and the Countertop takes stone only
    manifest.recipes.garden.cozy.time = 19; // not Cozy's time
    delete manifest.recipes.garden.moody;
    writeFileSync(join(dir, 'src/textures/fixture.json'), JSON.stringify(manifest));

    const run = spawnSync('node', [join(root, 'scripts/build-textures.mjs'), 'fixture'], { cwd: dir, encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('living/cozy/ground: the room has no ground surface');
    expect(run.stderr).toContain('bedroom/bright/floor: "ghost-fixture" is not in the fixture set');
    expect(run.stderr).toContain("bathroom/moody/countertop: \"oak-fixture\" is wood, which countertop doesn't accept");
    expect(run.stderr).toContain('garden/cozy: time is 19, not 18.5');
    expect(run.stderr).toContain('garden/moody: no recipe');
    // A recipe that leaves surfaces out is fine.
    expect(run.stderr).not.toContain('living/bright');

    // With a slug the set check is skipped, recipes included.
    const one = spawnSync('node', [join(root, 'scripts/build-textures.mjs'), 'fixture', 'oak-fixture'], { cwd: dir, encoding: 'utf8' });
    expect(one.stderr).not.toContain('recipe');
    expect(one.stderr).not.toContain('living/cozy');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the texture script rejects an unknown set', () => {
  const run = spawnSync('node', ['scripts/build-textures.mjs', 'gold'], { cwd: root, encoding: 'utf8' });
  expect(run.status).toBe(1);
  expect(run.stderr).toContain('Usage');
});

test.describe('set isolation', () => {
  test.describe.configure({ mode: 'serial' });
  const outDir = join(tmpdir(), 'asset-showroom-isolation');
  const build = (env: Record<string, string> = {}) =>
    spawnSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir', '--manifest', '--logLevel', 'error'], {
      cwd: root,
      encoding: 'utf8',
      shell: true,
      env: { ...process.env, VITE_ASSET_SET: 'fixture', ...env },
    });

  test('dist/textures holds exactly the active set', () => {
    const run = build();
    expect(run.status, run.stderr).toBe(0);
    expect(readdirSync(join(outDir, 'textures')).sort()).toEqual(
      ['clay', 'concrete', 'grass', 'linen', 'marble', 'oak', 'plaster', 'snow', 'velvet', 'walnut'].map((name) => `${name}-fixture`),
    );
  });

  test('the build fails when dist/textures has files from outside the set', () => {
    const planted = join(root, 'public/textures/premium-only');
    mkdirSync(planted, { recursive: true });
    writeFileSync(join(planted, 'color.ktx2'), '');
    try {
      const run = build();
      expect(run.status).not.toBe(0);
      expect(run.stderr + run.stdout).toContain("aren't in the fixture set: premium-only");
    } finally {
      rmSync(join(root, 'public/textures'), { recursive: true, force: true });
    }
  });

  test('dist/models holds the room models', () => {
    const run = build();
    expect(run.status, run.stderr).toBe(0);
    expect(readdirSync(join(outDir, 'models')).sort()).toEqual(
      ['ornate_mirror_01', 'outdoor_table_chair_set_01', 'planter_box_01', 'potted_plant_04', 'rock_07', 'rock_09', 'shrub_02', 'shrub_03'].map((id) => `${id}.glb`),
    );
  });

  test('the build fails when a room model has no built file', () => {
    const empty = mkdtempSync(join(tmpdir(), 'models-empty-'));
    try {
      const run = build({ MODELS_DIR: empty });
      expect(run.status).not.toBe(0);
      expect(run.stderr + run.stdout).toContain('potted_plant_04 has no built file in models-built/. Run npm run models -- potted_plant_04.');
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  // The start-up JavaScript before v3 was 877,165 bytes: the entry chunk of `VITE_ASSET_SET=fixture npx vite build`
  // on commit d83e87d, which has the same code as 64c77f1 (ENTRY_BYTES_V2).
  // The start-up JavaScript of v3: the entry script and the chunks index.html preloads, on commit 0806b90.
  const ENTRY_BYTES_V3 = 916121;

  test('upload and furniture editing code is not in the start-up JavaScript', () => {
    const run = build();
    expect(run.status, run.stderr).toBe(0);
    // The entry script and every chunk index.html preloads, which is all the JavaScript loaded at start.
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    const files = [...html.matchAll(/<(?:script type="module"|link rel="modulepreload")[^>]*(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
    expect(files.some((file) => file.startsWith('assets/index-'))).toBe(true);
    const chunks = files.map((file) => ({ file, code: readFileSync(join(outDir, file)) }));
    // FBXLoader, EXRLoader, GLTFExporter and fflate's unzip.
    for (const { file, code } of chunks) {
      for (const text of ['Kaydara', 'EXRLoader', 'GLTFExporter', 'invalid zip data']) expect(code.includes(text), `${text} in ${file}`).toBe(false);
    }
    // The furniture editing code is a chunk of its own that only import() loads. The minifier renames its functions,
    // so Vite's build manifest says which chunk holds it. src/furniture/state.ts is data for the share link, so it is
    // in start-up on purpose. The Furniture tab and its thumbnails load when the tab first opens.
    const built: Record<string, { file: string; isDynamicEntry?: boolean }> = JSON.parse(readFileSync(join(outDir, '.vite/manifest.json'), 'utf8'));
    // The mood values of older uploads are worked out after start (PRD 17.6). Cinematic mode loads on first use (17.9).
    for (const source of ['src/furniture/edit.ts', 'src/furniture/tab.ts', 'src/furniture/thumbs.ts', 'src/uploads/mood.ts', 'src/cinematic.ts']) {
      const chunk = built[source];
      expect(chunk?.isDynamicEntry, `${source} is loaded with import()`).toBe(true);
      expect(files).not.toContain(chunk.file);
    }
    const total = chunks.reduce((sum, { code }) => sum + code.length, 0);
    // PRD 17.9: v4 may add up to 30 KB.
    expect(total, `start-up JavaScript: ${files.join(', ')} = ${total} bytes`).toBeLessThanOrEqual(ENTRY_BYTES_V3 + 30 * 1024);
  });

  test.afterAll(() => rmSync(outDir, { recursive: true, force: true }));
});
