// @ts-check

/**
 * @typedef {{ filter: string, low: number, high: number, gamma: number }} Recipe
 */

/** @type {Recipe} */
export const prepareOff = { filter: "none", low: 0, high: 255, gamma: 1 };
/** @type {Recipe} */
export const prepareRecipe = prepareOff;

/**
 * @param {Recipe} recipe
 * @returns {boolean}
 */
export function needsPixels(recipe) {
  return recipe.low > 0 || recipe.high < 255 || recipe.gamma !== 1;
}

/**
 * @param {Recipe} recipe
 * @returns {Uint8Array}
 */
export function levelTable(recipe) {
  const table = new Uint8Array(256);
  const low = Math.min(254, Math.max(0, recipe.low));
  const high = Math.min(255, Math.max(low + 1, recipe.high));
  const gamma = recipe.gamma > 0 ? recipe.gamma : 1;
  for (let value = 0; value < 256; value += 1) {
    const share = Math.min(1, Math.max(0, (value - low) / (high - low)));
    table[value] = Math.round(255 * share ** (1 / gamma));
  }
  return table;
}

/**
 * @param {Uint8ClampedArray} pixels
 * @param {Uint8Array} table
 */
export function applyLevels(pixels, table) {
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = table[pixels[index]];
    pixels[index + 1] = table[pixels[index + 1]];
    pixels[index + 2] = table[pixels[index + 2]];
  }
}
