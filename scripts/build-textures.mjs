// Builds KTX2 maps and a thumbnail for each texture in a set. See docs/PRD.md section 7.3.
// Usage: npm run textures -- <free|premium|fixture> [slug]
// With a slug, only that texture is built and the slot and recipe checks are skipped.
// Each built texture's mood values (PRD 17.6) are written into the set's manifest.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { moodValues, writeMoods } from './mood-values.mjs';
import { recipeErrors } from './recipes.mjs';

const MAPS = {
  color: /BaseColor|_COL_/,
  normal: /Normal|_NRM_/,
  roughness: /Roughness|_ROUGHNESS_/,
  ao: /AmbientOcclusion|_AO_/,
  metalness: /Metallic|_METALNESS_/,
};
const REQUIRED = ['color', 'normal', 'roughness'];

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const [set, only] = process.argv.slice(2);
if (!['free', 'premium', 'fixture'].includes(set)) fail('Usage: npm run textures -- <free|premium|fixture> [slug]');

const slots = JSON.parse(readFileSync('src/textures/slots.json', 'utf8'));
const rooms = JSON.parse(readFileSync('src/rooms.json', 'utf8'));
const manifest = JSON.parse(readFileSync(`src/textures/${set}.json`, 'utf8'));
const textures = only ? manifest.textures.filter((t) => t.slug === only) : manifest.textures;
const errors = [];

if (only && !textures.length) errors.push(`${only}: not in src/textures/${set}.json`);

if (!only) {
  // Every surface in every room needs a texture it accepts and a valid default (PRD section 15.5).
  for (const [room, { slots: roomSlots }] of Object.entries(rooms)) {
    for (const slot of roomSlots) {
      const accepts = slots[slot];
      const where = `${room}/${slot}`;
      if (!manifest.textures.some((t) => accepts.includes(t.category))) {
        errors.push(`${where}: no texture in ${accepts.join(' or ')}`);
      }
      const slug = manifest.defaults[room]?.[slot];
      const fallback = manifest.textures.find((t) => t.slug === slug);
      if (!fallback || !accepts.includes(fallback.category)) {
        errors.push(`${where}: default "${slug ?? ''}" is missing or not accepted by this slot`);
      }
    }
  }

  // Each room's Cozy, Bright and Moody recipes (PRD 17.5). The premium set has no textures yet, so no recipes.
  if (manifest.textures.length) errors.push(...recipeErrors(manifest, rooms, slots));
}

const jobs = [];
for (const texture of textures) {
  const dir = join('assets-src', set, texture.slug);
  if (!existsSync(dir)) {
    errors.push(`${texture.slug}: no folder at ${dir}`);
    continue;
  }
  const files = readdirSync(dir, { recursive: true }).filter((f) => /\.(jpe?g|png)$/i.test(f));
  const maps = {};
  for (const [name, pattern] of Object.entries(MAPS)) {
    const file = files.find((f) => pattern.test(f));
    if (file) maps[name] = join(dir, file);
  }
  for (const name of REQUIRED) if (!maps[name]) errors.push(`${texture.slug}: no ${name} map in ${dir}`);
  jobs.push({ slug: texture.slug, category: texture.category, maps });
}

if (errors.length) fail(`Texture build failed:\n${errors.map((e) => `- ${e}`).join('\n')}`);

const toktx = process.env.TOKTX || 'toktx';
try {
  execFileSync(toktx, ['--version'], { stdio: 'ignore' });
} catch {
  fail('toktx not found. Install KTX-Software, or set TOKTX to the full path of toktx.');
}

// Decodes to 8-bit raw pixels. 1 channel for greyscale maps, 3 for colour and normal.
const raw = (file, channels, size) => {
  let image = sharp(file);
  if (size) image = image.resize(size.width, size.height);
  image = channels === 1 ? image.toColourspace('b-w') : image.removeAlpha().toColourspace('srgb');
  return image.raw().toBuffer({ resolveWithObject: true });
};

const writePng = ({ data, info }, file) =>
  sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).png().toFile(file);

const encode = (input, output, args) =>
  execFileSync(toktx, ['--t2', '--genmipmap', ...args, output, input], { stdio: 'inherit' });

for (const { slug, category, maps } of jobs) {
  console.log(`Building ${set}/${slug}`);
  const out = join('textures-built', set, slug);
  const tmp = mkdtempSync(join(tmpdir(), 'textures-'));
  mkdirSync(out, { recursive: true });
  try {
    const color = await raw(maps.color, 3);
    await writePng(color, join(tmp, 'color.png'));
    encode(join(tmp, 'color.png'), join(out, 'color.ktx2'), ['--encode', 'etc1s', '--assign_oetf', 'srgb']);

    // Half the colour size keeps a full room inside the 15 MB budget. See PRD section 10.
    const normal = await raw(maps.normal, 3, { width: color.info.width / 2, height: color.info.height / 2 });
    // three.js expects OpenGL-style normals (green up). Poliigon marks DirectX ones with "DX".
    if (/DX/.test(maps.normal)) for (let i = 1; i < normal.data.length; i += 3) normal.data[i] = 255 - normal.data[i];
    await writePng(normal, join(tmp, 'normal.png'));
    encode(join(tmp, 'normal.png'), join(out, 'normal.ktx2'), [
      '--encode', 'uastc', '--uastc_quality', '2', '--uastc_rdo_l', '1.0', '--zcmp', '19', '--assign_oetf', 'linear', '--normalize',
    ]);

    // AO in red, roughness in green, metalness in blue, which is how three.js reads them.
    const size = color.info;
    const roughness = await raw(maps.roughness, 1, size);
    const ao = maps.ao && (await raw(maps.ao, 1, size));
    const metalness = maps.metalness && (await raw(maps.metalness, 1, size));
    const pixels = size.width * size.height;
    const orm = Buffer.alloc(pixels * 3);
    for (let i = 0; i < pixels; i++) {
      orm[i * 3] = ao ? ao.data[i] : 255;
      orm[i * 3 + 1] = roughness.data[i];
      orm[i * 3 + 2] = metalness ? metalness.data[i] : 0;
    }
    await writePng({ data: orm, info: { ...size, channels: 3 } }, join(tmp, 'orm.png'));
    encode(join(tmp, 'orm.png'), join(out, 'orm.ktx2'), ['--encode', 'etc1s', '--assign_oetf', 'linear']);

    await sharp(maps.color).resize(256, 256).webp({ quality: 80 }).toFile(join(out, 'thumb.webp'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  // Written after each texture, so a later failure keeps the ones already built.
  writeMoods(`src/textures/${set}.json`, { [slug]: await moodValues(maps.color, maps.roughness, category) });
}
