// @ts-check

const svgSpace = "http://www.w3.org/2000/svg";

/** @type {Record<string, [string, Record<string, string | number>][]>} */
const drawings = {
  pulse: [["path", { d: "M3 12h4l2-5 4 10 2-5h6" }]],
  network: [["circle", { cx: 12, cy: 5, r: 2 }], ["circle", { cx: 5, cy: 19, r: 2 }], ["circle", { cx: 19, cy: 19, r: 2 }], ["path", { d: "M12 7v5M12 12l-6 5M12 12l6 5" }]],
  shield: [["path", { d: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" }]],
  refresh: [["path", { d: "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" }]],
  toggle: [["rect", { x: 2, y: 7, width: 20, height: 10, rx: 5 }], ["circle", { cx: 16, cy: 12, r: 3 }]],
  eye: [["path", { d: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" }], ["circle", { cx: 12, cy: 12, r: 3 }]],
  tag: [["path", { d: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" }]],
  folder: [["path", { d: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" }]],
  flask: [["path", { d: "M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3" }]],
  bolt: [["path", { d: "M13 2 4 14h7l-1 8 9-12h-7z" }]],
  chip: [["rect", { x: 6, y: 6, width: 12, height: 12, rx: 2 }], ["path", { d: "M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" }]],
  bell: [["path", { d: "M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" }]],
  calendar: [["rect", { x: 3, y: 5, width: 18, height: 16, rx: 2 }], ["path", { d: "M3 10h18M8 3v4M16 3v4" }]],
  cloud: [["path", { d: "M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z" }]],
  bin: [["path", { d: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14" }]],
  parcel: [["path", { d: "M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8" }]],
  mic: [["rect", { x: 9, y: 3, width: 6, height: 11, rx: 3 }], ["path", { d: "M5 11a7 7 0 0 0 14 0M12 18v3" }]],
  clock: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M12 7v5l3 2" }]],
  warning: [["path", { d: "M12 4 2.5 20h19zM12 10v4M12 17v.5" }]],
  bars: [["path", { d: "M5 20V11M12 20V4M19 20v-6" }]],
  train: [["rect", { x: 5, y: 3, width: 14, height: 14, rx: 3 }], ["path", { d: "M5 11h14M8 21l2-4M16 21l-2-4" }]],
};

/**
 * @param {string} name
 * @param {number} [size]
 * @returns {SVGSVGElement}
 */
export function icon(name, size = 18) {
  const svg = document.createElementNS(svgSpace, "svg");
  for (const [key, value] of Object.entries({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(key, String(value));
  for (const [tag, more] of drawings[name] ?? []) {
    const one = document.createElementNS(svgSpace, tag);
    for (const [key, value] of Object.entries(more)) one.setAttribute(key, String(value));
    svg.append(one);
  }
  return svg;
}

/** @type {string[]} */
export const iconNames = Object.keys(drawings);
