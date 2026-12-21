// The set check for recipes (PRD 17.5), used by build-textures.mjs. Pure, so a test can run it on its own.

// Each recipe's time in every room. src/recipes.ts keeps the same numbers, and a test checks they agree.
export const RECIPE_TIMES = { cozy: 18.5, bright: 12, moody: 21 };

// The problems with a set's recipes, one line each, naming the room, the recipe and the surface. Every room needs
// all three recipes at their times. A recipe may leave a surface out, but every surface it lists must be the
// room's, with a texture in the set that the surface accepts.
export function recipeErrors(manifest, rooms, slots) {
  const errors = [];
  for (const [room, { slots: roomSlots }] of Object.entries(rooms)) {
    for (const [name, time] of Object.entries(RECIPE_TIMES)) {
      const where = `${room}/${name}`;
      const recipe = manifest.recipes?.[room]?.[name];
      if (!recipe) {
        errors.push(`${where}: no recipe`);
        continue;
      }
      if (recipe.time !== time) errors.push(`${where}: time is ${recipe.time}, not ${time}`);
      for (const [slot, slug] of Object.entries(recipe.textures ?? {})) {
        const texture = manifest.textures.find((t) => t.slug === slug);
        if (!roomSlots.includes(slot)) errors.push(`${where}/${slot}: the room has no ${slot} surface`);
        else if (!texture) errors.push(`${where}/${slot}: "${slug}" is not in the ${manifest.set} set`);
        else if (!slots[slot].includes(texture.category)) errors.push(`${where}/${slot}: "${slug}" is ${texture.category}, which ${slot} doesn't accept`);
      }
    }
  }
  return errors;
}
