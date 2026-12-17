// @ts-check

/**
 * @typedef {{ filter: string, low: number, high: number, gamma: number, tint?: boolean }} Recipe
 */

/** @type {Recipe} */
export const prepareOff = { filter: "none", low: 0, high: 255, gamma: 1 };
/** @type {Recipe} */
export const prepareRecipe = prepareOff;
/** @type {Recipe} */
export const prepareGrey = { ...prepareOff, tint: true };
export const greyStore = "hands-grey";
export const greyLabel = "Help with a grey (night-vision) camera";
export const tintRed = { most: 255, power: 0.75 };
export const tintGreen = { most: 255 * 0.8, power: 1 };
export const tintBlue = { most: 255 * 0.66, power: 1.25 };
export const lightRed = 0.299;
export const lightGreen = 0.587;
export const lightBlue = 0.114;

/**
 * @param {boolean} grey
 * @returns {Recipe}
 */
export function recipeFor(grey) {
  return grey ? prepareGrey : prepareRecipe;
}

/**
 * @param {Recipe} recipe
 * @returns {boolean}
 */
export function needsPixels(recipe) {
  return recipe.low > 0 || recipe.high < 255 || recipe.gamma !== 1 || recipe.tint === true;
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

/**
 * @returns {Uint8Array}
 */
export function tintTable() {
  const table = new Uint8Array(768);
  for (let value = 0; value < 256; value += 1) {
    const share = value / 255;
    table[value * 3] = Math.round(tintRed.most * share ** tintRed.power);
    table[value * 3 + 1] = Math.round(tintGreen.most * share ** tintGreen.power);
    table[value * 3 + 2] = Math.round(tintBlue.most * share ** tintBlue.power);
  }
  return table;
}

/**
 * @param {Uint8ClampedArray} pixels
 * @param {Uint8Array} table
 */
export function applyTint(pixels, table) {
  for (let index = 0; index < pixels.length; index += 4) {
    const light = Math.min(255, Math.round(lightRed * pixels[index] + lightGreen * pixels[index + 1] + lightBlue * pixels[index + 2])) * 3;
    pixels[index] = table[light];
    pixels[index + 1] = table[light + 1];
    pixels[index + 2] = table[light + 2];
  }
}
