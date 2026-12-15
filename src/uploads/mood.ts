import type { Mood, TextureFiles } from './types';

// Mood values for an uploaded texture, the same way scripts/mood-values.mjs works them out for the bundled sets
// (PRD 17.6). An upload has no category, so its softness base is 0.5.
export const UPLOAD_SOFTNESS = 0.5;
export const WARMTH_DIVISOR = 128;
const SAMPLE = 64;

const round = (value: number) => Math.round(value * 100) / 100;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

// Mean R, G and B, 0 to 255, over the image scaled to 64 × 64.
function means(image: CanvasImageSource) {
  const ctx = new OffscreenCanvas(SAMPLE, SAMPLE).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, SAMPLE, SAMPLE);
  const { data } = ctx.getImageData(0, 0, SAMPLE, SAMPLE);
  const sums = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sums[c] += data[i + c];
  return sums.map((sum) => sum / (SAMPLE * SAMPLE));
}

// From the colour map and the ORM map, whose green is roughness.
export function moodOf(color: CanvasImageSource, orm: CanvasImageSource): Mood {
  const [r, g, b] = means(color);
  const roughness = means(orm)[1];
  return {
    l: round((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255),
    w: round(clamp(0.5 + (r - b) / WARMTH_DIVISOR)),
    s: round(0.5 * (roughness / 255) + 0.5 * UPLOAD_SOFTNESS),
  };
}

// From the stored blobs, for uploads saved before v4. The library loads this with import().
export async function moodOfFiles({ color, orm }: TextureFiles): Promise<Mood> {
  const [colorMap, ormMap] = await Promise.all([color, orm].map((blob) => createImageBitmap(blob, { colorSpaceConversion: 'none' })));
  try {
    return moodOf(colorMap, ormMap);
  } finally {
    colorMap.close();
    ormMap.close();
  }
}
