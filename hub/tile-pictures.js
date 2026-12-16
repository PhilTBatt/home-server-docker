// @ts-check

/**
 * @typedef {"accent" | "blue" | "mint" | "warm" | "yellow" | "purple"} Ink
 * @typedef {{ draw: "ring", share: number, words: string, under: string }} RingPicture
 * @typedef {{ draw: "day", spans: { from: number, to: number, ink: Ink }[], now: number }} DayPicture
 * @typedef {{ draw: "dots", dots: { at: number, ink: Ink }[], now: number }} DotsPicture
 * @typedef {{ draw: "rain", chances: (number | null)[] }} RainPicture
 * @typedef {{ draw: "bins", colours: string[] }} BinsPicture
 * @typedef {{ draw: "steps", step: number }} StepsPicture
 * @typedef {{ draw: "bar", share: number }} BarPicture
 * @typedef {RingPicture | DayPicture | DotsPicture | RainPicture | BinsPicture | StepsPicture | BarPicture} Picture
 */

const svgSpace = "http://www.w3.org/2000/svg";
const ringAround = 2 * Math.PI * 26;
export const likelyRain = 40;

/**
 * @param {string} tag
 * @param {Record<string, string | number>} more
 * @returns {SVGElement}
 */
function part(tag, more) {
  const one = document.createElementNS(svgSpace, tag);
  for (const [name, value] of Object.entries(more)) one.setAttribute(name, String(value));
  return /** @type {SVGElement} */ (one);
}

/**
 * @param {number} value
 * @returns {number}
 */
function share(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/**
 * @param {number} value
 * @returns {number}
 */
function tidy(value) {
  return Math.round(value * 10) / 10;
}

/**
 * @param {number} wide
 * @param {number} high
 * @param {string} name
 * @param {SVGElement[]} parts
 * @returns {SVGSVGElement}
 */
function drawing(wide, high, name, parts) {
  const svg = /** @type {SVGSVGElement} */ (part("svg", { viewBox: `0 0 ${wide} ${high}`, class: `picture picture-${name}`, "aria-hidden": "true" }));
  svg.append(...parts);
  return svg;
}

/** @type {{ [Name in Picture["draw"]]: (picture: Extract<Picture, { draw: Name }>) => SVGSVGElement }} */
const drawings = {
  ring: (picture) => {
    const text = (/** @type {number} */ y, /** @type {string} */ name, /** @type {string} */ words) => {
      const one = part("text", { x: 32, y, "text-anchor": "middle", class: name });
      one.textContent = words;
      return one;
    };
    const full = tidy(ringAround * share(picture.share));
    return drawing(64, 64, "ring", [
      part("circle", { cx: 32, cy: 32, r: 26, fill: "none", "stroke-width": 6, class: "line-quiet" }),
      part("circle", { cx: 32, cy: 32, r: 26, fill: "none", "stroke-width": 6, "stroke-linecap": "round", "stroke-dasharray": `${full} ${tidy(ringAround - full + 1)}`, transform: "rotate(-90 32 32)", class: "line-blue" }),
      text(32, "picture-words", picture.words),
      text(46, "picture-under", picture.under),
    ]);
  },
  day: (picture) => drawing(150, 22, "day", [
    part("rect", { x: 0, y: 10, width: 150, height: 2, rx: 1, class: "ink-line" }),
    ...picture.spans.map(({ from, to, ink }) => {
      const wide = Math.max(4, tidy((share(to) - share(from)) * 150));
      return part("rect", { x: Math.min(150 - wide, tidy(share(from) * 150)), y: 6, width: wide, height: 10, rx: 2, class: `ink-${ink}` });
    }),
    part("rect", { x: Math.min(148, tidy(share(picture.now) * 150)), y: 2, width: 2, height: 18, rx: 1, class: "ink-warm" }),
  ]),
  dots: (picture) => drawing(320, 22, "dots", [
    part("rect", { x: 0, y: 10, width: 320, height: 2, rx: 1, class: "ink-line" }),
    ...picture.dots.map(({ at, ink }) => part("circle", { cx: Math.min(316, Math.max(4, tidy(share(at) * 320))), cy: 11, r: 4, class: `ink-${ink}` })),
    part("rect", { x: Math.min(318, tidy(share(picture.now) * 320)), y: 3, width: 2, height: 16, rx: 1, class: "ink-text" }),
  ]),
  rain: (picture) => drawing(150, 28, "rain", picture.chances.slice(0, 8).map((chance, index) => {
    const high = Math.max(3, tidy((share((chance ?? 0) / 100)) * 28));
    return part("rect", { x: index * 19, y: 28 - high, width: 13, height: high, rx: 3, class: (chance ?? 0) >= likelyRain ? "ink-blue" : "ink-quiet" });
  })),
  bins: (picture) => drawing(Math.max(1, picture.colours.length) * 32, 34, "bins", picture.colours.flatMap((colour, index) => [
    part("rect", { x: index * 32 + 2, y: 6, width: 22, height: 26, rx: 3, class: `bin-${colour}` }),
    part("rect", { x: index * 32, y: 2, width: 26, height: 5, rx: 2, class: `bin-${colour} bin-lid` }),
  ])),
  steps: (picture) => drawing(150, 14, "steps", [
    part("rect", { x: 7, y: 6, width: 136, height: 2, rx: 1, class: "ink-line" }),
    ...(picture.step > 1 ? [part("rect", { x: 7, y: 6, width: (picture.step - 1) * 68, height: 2, rx: 1, class: "ink-mint" })] : []),
    ...[1, 2, 3].map((step) => part("circle", { cx: 7 + (step - 1) * 68, cy: 7, r: step === picture.step ? 6 : 5, class: step <= picture.step ? "ink-mint" : "ink-quiet" })),
  ]),
  bar: (picture) => drawing(150, 4, "bar", [
    part("rect", { x: 0, y: 0, width: 150, height: 4, rx: 2, class: "ink-line" }),
    part("rect", { x: 0, y: 0, width: Math.max(4, tidy(share(picture.share) * 150)), height: 4, rx: 2, class: "ink-yellow" }),
  ]),
};

/**
 * @param {Picture} picture
 * @returns {SVGSVGElement}
 */
export function pictureOf(picture) {
  return /** @type {(picture: Picture) => SVGSVGElement} */ (drawings[picture.draw])(picture);
}
