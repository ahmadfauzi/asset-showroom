// Recipes (PRD 17.5): a Cozy, a Bright and a Moody look per room, each a set of textures and a time. They are
// written per set, per room, in the manifest. Pure, with no three.js, so it can sit in the start-up chunk.
import type { MoodName } from './mood';
import type { Slot } from './room';

export type RecipeName = MoodName;
export type Recipe = { time: number; textures: Partial<Record<Slot, string>> };

// The order the cards show in.
export const RECIPE_KEYS: RecipeName[] = ['cozy', 'bright', 'moody'];
// Each recipe's time in every room (PRD 17.5). The manifests repeat them, and the set check in
// scripts/build-textures.mjs keeps its own copy, which a test checks against this one.
export const RECIPE_TIMES: Record<RecipeName, number> = { cozy: 18.5, bright: 12, moody: 21 };
export const RECIPE_NAMES: Record<RecipeName, string> = { cozy: 'Cozy', bright: 'Bright', moody: 'Moody' };
export const RECIPE_SUBTITLES: Record<RecipeName, string> = { cozy: 'golden hour', bright: 'midday', moody: 'after dark' };
// A room's time counts as the recipe's within this many hours.
const TIME_MATCH = 0.01;

// Whether the room matches the recipe: every surface the recipe lists has its texture, and the time is the
// recipe's. Surfaces the recipe leaves out don't count, so a recipe with no textures matches on time alone.
export function matches(recipe: Recipe, textures: Partial<Record<Slot, string>>, time: number): boolean {
  if (!(Math.abs(time - recipe.time) <= TIME_MATCH)) return false;
  return (Object.entries(recipe.textures) as [Slot, string][]).every(([slot, slug]) => textures[slot] === slug);
}

// The surfaces whose texture the recipe would change, with the texture it would put there.
export function changes(recipe: Recipe, textures: Partial<Record<Slot, string>>): Partial<Record<Slot, string>> {
  return Object.fromEntries((Object.entries(recipe.textures) as [Slot, string][]).filter(([slot, slug]) => textures[slot] !== slug));
}
