// Mood values for a texture: lightness, warmth and softness, each 0 to 1 with two decimals. See docs/PRD.md section 17.6.
// Used by build-textures.mjs and make-fixtures.mjs. src/uploads/mood.ts does the same for uploads in the browser.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

// How soft each category feels. src/mood.ts keeps the same numbers, and a test checks they agree.
export const CATEGORY_SOFTNESS = { fabric: 0.9, wall: 0.6, ground: 0.6, wood: 0.5, stone: 0.25 };
export const WARMTH_DIVISOR = 128;
const SAMPLE = 64;

const round = (value) => Math.round(value * 100) / 100;
const clamp = (value) => Math.min(1, Math.max(0, value));

// Mean of each channel over the map scaled to 64 × 64, 0 to 255.
async function means(file, channels) {
  let image = sharp(file).resize(SAMPLE, SAMPLE, { fit: 'fill' });
  image = channels === 1 ? image.toColourspace('b-w') : image.removeAlpha().toColourspace('srgb');
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const sums = new Array(info.channels).fill(0);
  for (let i = 0; i < data.length; i++) sums[i % info.channels] += data[i];
  return sums.map((sum) => sum / (data.length / info.channels));
}

// The formulas on mean values: r, g, b and roughness 0 to 255, base 0 to 1.
export function moodFromMeans([r, g, b], roughness, base) {
  return {
    l: round((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255),
    w: round(clamp(0.5 + (r - b) / WARMTH_DIVISOR)),
    s: round(0.5 * (roughness / 255) + 0.5 * base),
  };
}

// With no roughness map, roughness counts as mid-grey, as uploads do.
export async function moodValues(colorPath, roughnessPath, category) {
  const base = CATEGORY_SOFTNESS[category];
  if (base === undefined) throw new Error(`Unknown category "${category}"`);
  const rgb = await means(colorPath, 3);
  const roughness = roughnessPath ? (await means(roughnessPath, 1))[0] : 128;
  return moodFromMeans(rgb, roughness, base);
}

// Puts each texture's mood (by slug) into a manifest file, keeping its other fields and their order.
// Arrays and objects of numbers stay on one line, as in the hand-written manifests, and so does each texture
// when the file already has them one to a line (fixture.json).
export function writeMoods(manifestPath, moods) {
  const text = readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(text);
  for (const texture of manifest.textures) if (moods[texture.slug]) texture.mood = moods[texture.slug];
  // Windows checkouts may have CRLF line ends. Keep whichever the file has.
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  writeFileSync(manifestPath, `${format(manifest, '', /\{ "slug":/.test(text)).replaceAll('\n', eol)}${eol}`);
}

const oneLine = (value) => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(oneLine).join(', ')}]`;
  const inner = Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${oneLine(v)}`).join(', ');
  return inner ? `{ ${inner} }` : '{}';
};

function format(value, indent, textureLines, parentKey) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (textureLines && parentKey === 'textures[]') return oneLine(value);
  const entries = Array.isArray(value) ? value.map((v) => [null, v]) : Object.entries(value);
  if (!entries.length) return Array.isArray(value) ? '[]' : '{}';
  if (entries.every(([, v]) => typeof v === 'number')) {
    const inner = entries.map(([k, v]) => (k === null ? '' : `${JSON.stringify(k)}: `) + JSON.stringify(v)).join(', ');
    return Array.isArray(value) ? `[${inner}]` : `{ ${inner} }`;
  }
  const next = `${indent}  `;
  const lines = entries.map(([k, v]) => `${next}${k === null ? '' : `${JSON.stringify(k)}: `}${format(v, next, textureLines, k ?? `${parentKey}[]`)}`);
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  return `${open}\n${lines.join(',\n')}\n${indent}${close}`;
}
