// @ts-check

/**
 * @typedef {import("./wall-geo.js").MapStyle} MapStyle
 * @typedef {import("./wall-geo.js").StyleLayer} StyleLayer
 */

export const phonePixels = 2;
export const phoneMinZoom = 4;
export const phoneText = 0.86;
const leastText = 12;

/**
 * @param {unknown} size
 * @returns {unknown}
 */
export function smallerText(size) {
  const less = (/** @type {unknown} */ one) => (typeof one === "number" ? Math.max(leastText, Math.round(one * phoneText)) : one);
  if (!Array.isArray(size)) return less(size);
  const outputs = size[0] === "interpolate" ? 4 : 2;
  return size.map((one, i) => (i >= outputs && (i - outputs) % 2 === 0 ? less(one) : one));
}

/**
 * @param {readonly StyleLayer[]} layers
 * @returns {StyleLayer[]}
 */
export function phoneLayers(layers) {
  return layers.map((layer) => {
    const layout = /** @type {Record<string, unknown> | undefined} */ (layer.layout);
    return layout?.["text-size"] === undefined ? layer : { ...layer, layout: { ...layout, "text-size": smallerText(layout["text-size"]) } };
  });
}

/**
 * @param {MapStyle} style
 * @returns {MapStyle}
 */
export function phoneStyle(style) {
  return { ...style, layers: phoneLayers(style.layers) };
}
