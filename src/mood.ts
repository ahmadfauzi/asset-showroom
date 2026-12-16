// The mood meter's maths (PRD 17.6): a room's surfaces and light give Cozy, Bright and Moody percentages that add
// up to exactly 100, and a sentence that says why. Pure, with no three.js, so it can sit in the start-up chunk.
// The weights are named here so Task 9 can tune them against the recipe tests.

// How soft each texture category feels. scripts/mood-values.mjs keeps the same numbers, and a test checks they agree.
export const CATEGORY_SOFTNESS = { fabric: 0.9, wall: 0.6, ground: 0.6, wood: 0.5, stone: 0.25 };
// Warmth is 0.5 + (mean R − mean B) / this, clamped to 0 to 1 (used by the build scripts and uploads).
export const WARMTH_DIVISOR = 128;
// Added to each score before they are scaled to 100, so a dark, empty or flat room never divides by 0.
export const EPS = 0.02;
// Cozy's glow G = GLOW_BASE + GLOW_SPAN × max(lamps, 1 − daylight), and Moody's lamp term uses the same pair.
export const GLOW_BASE = 0.3;
export const GLOW_SPAN = 0.7;
// The runner-up is named when it is this many points or fewer behind the winner.
export const CLOSE_POINTS = 15;
// A surface under this share of the room's area is never named in the sentence.
export const NAMED_MIN_SHARE = 0.05;
// Light words by the hour (PRD 17.6). SUNSET matches daylight.ts.
const MORNING_ENDS = 10;
const MIDDAY_ENDS = 16;
const SUNSET = 20;
// The values a room with no surface area reads as, the same as an upload with no mood values yet.
const NEUTRAL = 0.5;

export type MoodName = 'cozy' | 'bright' | 'moody';
// One surface of the room now: its slot and display name, the name of the texture on it, its area in square
// metres, and the texture's mood values (lightness, warmth, softness, 0 to 1).
export type Surface = { slot: string; slotName: string; textureName: string; area: number; l: number; w: number; s: number };
// d: daylight 0 to 1. lamps: the lamp factor 0 to 1. hdri: an uploaded HDRI is the sky. hours: the time of day.
export type Light = { d: number; lamps: number; hdri: boolean; hours: number };
// runnerUp is the second mood when it is within CLOSE_POINTS of the winner, otherwise null.
export type Reading = { cozy: number; bright: number; moody: number; winner: MoodName; runnerUp: MoodName | null; sentence: string };

const MOODS: MoodName[] = ['cozy', 'bright', 'moody'];
const clamp01 = (value: number) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

// Daylight from the drawn sky's sun elevation in radians: 0 at or below the horizon, 1 straight up.
export const sunStrength = (elevationRadians: number) => clamp01(Math.sin(elevationRadians));

// Daylight under an HDRI, from its stored sun direction (a unit vector, y up). null means the brightest spot is
// below the horizon, which reads as 0.5.
export const hdriStrength = (sun: { direction: [number, number, number] } | null) => (sun ? clamp01(sun.direction[1]) : NEUTRAL);

// Each mood's term for one surface: how much that surface pushes the mood, per unit of area share.
const terms: Record<MoodName, (s: Surface) => number> = {
  bright: (s) => s.l,
  cozy: (s) => s.w * s.s,
  moody: (s) => 1 - s.l,
};

// Scales the values to whole percentages that add up to exactly 100: each gets its floor, and the points left go
// to the largest remainders (the first mood wins a tie).
function percentages(values: number[]) {
  const total = values.reduce((sum, value) => sum + value, 0);
  const exact = values.map((value) => (100 * value) / total);
  const whole = exact.map(Math.floor);
  const order = exact.map((value, i) => ({ i, rest: value - whole[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let left = 100 - whole.reduce((sum, value) => sum + value, 0), k = 0; left > 0; left--, k++) whole[order[k % order.length].i]++;
  return whole;
}

function lightWords({ hdri, hours }: Light) {
  if (hdri) return "the sky's light";
  if (hours < MORNING_ENDS) return 'morning light';
  if (hours < MIDDAY_ENDS) return 'midday sun';
  if (hours < SUNSET) return 'golden-hour light';
  return 'lamplight';
}

// Reads a room's mood from its surfaces and light (PRD 17.6). Surfaces with no area, or a bad value, don't
// break it: the room reads as neutral and every number stays finite.
export function read(surfaces: Surface[], light: Light): Reading {
  const used = surfaces.filter((s) => Number.isFinite(s.area) && s.area > 0);
  const area = used.reduce((sum, s) => sum + s.area, 0);
  const mean = (key: 'l' | 'w' | 's') => (area > 0 ? used.reduce((sum, s) => sum + s.area * clamp01(s[key]), 0) / area : NEUTRAL);
  const L = mean('l');
  const W = mean('w');
  const S = mean('s');
  const D = clamp01(light.d);
  const lamps = clamp01(light.lamps);

  const raw: Record<MoodName, number> = {
    bright: L * D,
    cozy: W * S * (GLOW_BASE + GLOW_SPAN * Math.max(lamps, 1 - D)),
    moody: (1 - L) * (1 - D) * (GLOW_BASE + GLOW_SPAN * lamps),
  };
  const [cozy, bright, moody] = percentages(MOODS.map((mood) => raw[mood] + EPS));
  const points: Record<MoodName, number> = { cozy, bright, moody };
  // Ranked by score, so rounding never decides the winner. A tie goes to the earlier mood in MOODS.
  const [winner, second] = [...MOODS].sort((a, b) => raw[b] - raw[a] || MOODS.indexOf(a) - MOODS.indexOf(b));
  const runnerUp = points[winner] - points[second] <= CLOSE_POINTS ? second : null;

  // The two surfaces that push the winning mood most, leaving out those under NAMED_MIN_SHARE of the area.
  const named = used
    .map((s, i) => ({ s, i, share: s.area / area }))
    .filter(({ share }) => share >= NAMED_MIN_SHARE)
    .map((entry) => ({ ...entry, push: entry.share * terms[winner]({ ...entry.s, l: clamp01(entry.s.l), w: clamp01(entry.s.w), s: clamp01(entry.s.s) }) }))
    .sort((a, b) => b.push - a.push || a.i - b.i)
    .slice(0, 2)
    .map(({ s }) => `${s.textureName} on the ${s.slotName}`);
  const reads = `It reads ${winner}${runnerUp ? `, with some ${runnerUp}` : ''}.`;
  const sentence = named.length ? `${named.join(' and ')}, in ${lightWords(light)}. ${reads}` : reads;

  return { cozy, bright, moody, winner, runnerUp, sentence };
}

export type Mood = { l: number; w: number; s: number };
// An upload's base softness, and a surface with no texture: there is no category (PRD 17.6).
const NO_CATEGORY_SOFTNESS = 0.5;

// The values of a plain colour, such as a surface's placeholder before its texture is in (PRD 17.6): the same
// lightness and warmth sums as the build scripts use on a colour map, and half its roughness plus half the base
// softness for no category. `hex` is a #rrggbb colour.
export function moodOfColour(hex: string, roughness: number): Mood {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = Number.isFinite(value) ? [(value >> 16) & 255, (value >> 8) & 255, value & 255] : [128, 128, 128];
  const round = (x: number) => Math.round(clamp01(x) * 100) / 100;
  return {
    l: round((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255),
    w: round(0.5 + (r - b) / WARMTH_DIVISOR),
    s: round(0.5 * clamp01(roughness) + 0.5 * NO_CATEGORY_SOFTNESS),
  };
}

// What a surface shows now, for the meter: the texture on it, or the one still loading for it, or nothing.
// `ready` is false while the texture's maps are still loading, so the surface counts with its placeholder's values.
export type Shown = { name: string; mood: Mood | undefined; ready: boolean } | undefined;

// The name the sentence gives a surface that has no texture, such as a surface the set has no default for.
export const PLAIN_NAME = 'Plain colour';

// The meter's list of surfaces for a room (PRD 17.6): each surface's texture name and mood values, and its area
// weight in square metres. A surface with no texture, or one still loading, counts with its placeholder's values.
// A texture with no mood values yet (an older upload) reads as neutral.
export function roomSurfaces(
  slots: { slot: string; slotName: string; area: number | undefined; shown: Shown; placeholder: Mood }[],
): Surface[] {
  return slots.map(({ slot, slotName, area, shown, placeholder }) => {
    const mood = !shown || !shown.ready ? placeholder : (shown.mood ?? { l: NEUTRAL, w: NEUTRAL, s: NEUTRAL });
    return { slot, slotName, textureName: shown?.name ?? PLAIN_NAME, area: area ?? 0, l: mood.l, w: mood.w, s: mood.s };
  });
}
