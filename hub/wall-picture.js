// @ts-check

/** @typedef {{ page: string, talking: boolean, guest: boolean, draw: Record<string, any> | null }} OnShow */
/** @typedef {"asleep" | "camera" | "code" | "talk" | "old" | "busy" | "failed" | "room"} Why */
/** @typedef {{ asleep: () => boolean, up: () => OnShow | null, settled: () => boolean, take: () => Promise<Blob | null>, send: (query: string, body: Blob | object) => void, later: (run: () => void, ms: number) => void, now: () => number }} PictureParts */

export const wallPicturePath = "/api/wall/picture/shot";
export const settleMs = 6_000;
export const lookAgainMs = 250;
export const pictureWide = 1280;
export const pictureTall = 720;
const neverDrawn = "lk-caption, lk-heard, drv-wall".split(", ");
const talking = ["talk", "ask"];

/** @param {unknown} view @returns {string | null} */
export function pictureAsked(view) {
  const id = /** @type {{ picture?: { id?: unknown } } | null} */ (view)?.picture?.id;
  return typeof id === "string" && /^[0-9a-f]{8}$/.test(id) ? id : null;
}

/** @param {OnShow | null} up @returns {Why | null} */
export function keptBack(up) {
  if (up === null) return "old";
  if (up.talking || talking.includes(up.page)) return "talk";
  if (up.page === "drive") return "camera";
  const draw = up.draw ?? {};
  if (up.page === "myroom" && (draw.picture ?? null) !== null) return "room";
  if (up.page === "settings" && draw.kind === "code") return "code";
  if ((draw.camera ?? null) !== null && draw.camera.kind !== "none") return "camera";
  return (draw.lapse ?? null) !== null || (draw.build?.live ?? null) !== null ? "camera" : null;
}

/** @param {PictureParts} parts */
export function createWallPicture(parts) {
  let last = "";
  /** @param {string} id @param {Why} why */
  const no = (id, why) => parts.send("", { id, why });
  /** @param {string} id @param {number} until */
  const look = (id, until) => {
    if (last !== id) return;
    if (parts.asleep()) return no(id, "asleep");
    const up = parts.up();
    const why = keptBack(up);
    if (why !== null) return no(id, why);
    if (!parts.settled()) return parts.now() < until ? parts.later(() => look(id, until), lookAgainMs) : no(id, "busy");
    Promise.resolve().then(parts.take).then(
      (blob) => (blob === null ? no(id, "failed") : parts.send(`?id=${id}&page=${encodeURIComponent(/** @type {OnShow} */ (up).page)}`, blob)),
      () => no(id, "failed"),
    );
  };
  return {
    /** @param {unknown} view */
    heard(view) {
      const id = pictureAsked(view);
      if (id === null || id === last) return;
      last = id;
      look(id, parts.now() + settleMs);
    },
  };
}

/** @typedef {{ context: CanvasRenderingContext2D, left: number, top: number, by: number, styleOf: (element: Element) => CSSStyleDeclaration }} Drawing */

/** @param {string} colour @returns {boolean} */
function seen(colour) {
  return colour !== "" && colour !== "none" && colour !== "transparent" && !/(?:,|\/)\s*0\)$/.test(colour);
}

/** @param {Drawing} d @param {DOMRect} box @param {string} radius @param {number} scale */
function outline(d, box, radius, scale) {
  const { context, by } = d;
  const w = box.width * by, h = box.height * by;
  const round = radius.endsWith("%") ? (parseFloat(radius) / 100) * w : (parseFloat(radius) || 0) * scale * by;
  context.beginPath();
  context.roundRect((box.left - d.left) * by, (box.top - d.top) * by, w, h, Math.min(round, w / 2, h / 2));
}

/** @param {Drawing} d @param {HTMLElement} element @param {CSSStyleDeclaration} style */
function paintBox(d, element, style) {
  const box = element.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return;
  const { context } = d;
  const scale = element.offsetWidth === 0 ? 1 : box.width / element.offsetWidth;
  if (seen(style.backgroundColor)) {
    outline(d, box, style.borderTopRightRadius, scale);
    context.fillStyle = style.backgroundColor;
    context.fill();
  }
  const wide = (/** @type {string} */ side) => parseFloat(side) * scale * d.by || 0;
  const [top, left] = [wide(style.borderTopWidth), wide(style.borderLeftWidth)];
  if (top > 0 && left > 0 && seen(style.borderTopColor)) {
    outline(d, box, style.borderTopRightRadius, scale);
    context.strokeStyle = style.borderTopColor;
    context.lineWidth = top;
    context.stroke();
  } else if (left > 0 && seen(style.borderLeftColor)) {
    context.fillStyle = style.borderLeftColor;
    context.fillRect((box.left - d.left) * d.by, (box.top - d.top) * d.by, left, box.height * d.by);
  } else if (top > 0 && seen(style.borderTopColor)) {
    context.fillStyle = style.borderTopColor;
    context.fillRect((box.left - d.left) * d.by, (box.top - d.top) * d.by, box.width * d.by, top);
  }
  if (element instanceof HTMLCanvasElement && element.width > 0) context.drawImage(element, (box.left - d.left) * d.by, (box.top - d.top) * d.by, box.width * d.by, box.height * d.by);
}

/** @param {Drawing} d @param {Text} text @param {CSSStyleDeclaration} style */
function paintWords(d, text, style) {
  const parent = text.parentElement;
  if (parent === null || !seen(style.color)) return;
  const { context } = d;
  const scale = parent.offsetWidth === 0 ? 1 : parent.getBoundingClientRect().width / parent.offsetWidth;
  context.font = `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * scale * d.by}px ${style.fontFamily}`;
  context.fillStyle = style.color;
  context.textBaseline = "alphabetic";
  const range = document.createRange();
  for (const found of text.data.matchAll(/\S+/g)) {
    range.setStart(text, found.index);
    range.setEnd(text, found.index + found[0].length);
    const box = range.getClientRects()[0];
    if (box === undefined) continue;
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = context.measureText(found[0]);
    context.fillText(found[0], (box.left - d.left) * d.by, (box.top - d.top + box.height / 2) * d.by + (up - down) / 2, box.width * d.by + 2);
  }
}

/** @param {Drawing} d @param {SVGElement} svg */
function paintShapes(d, svg) {
  for (const shape of svg.querySelectorAll("circle, path")) {
    if (!(shape instanceof SVGGraphicsElement)) continue;
    const at = shape.getScreenCTM();
    if (at === null) continue;
    const style = d.styleOf(shape);
    const path = new Path2D(shape.getAttribute("d") ?? undefined);
    const of = (/** @type {string} */ name) => Number(shape.getAttribute(name) ?? 0);
    if (shape.tagName === "circle") path.arc(of("cx"), of("cy"), of("r"), 0, 2 * Math.PI);
    d.context.save();
    d.context.setTransform(at.a * d.by, at.b * d.by, at.c * d.by, at.d * d.by, (at.e - d.left) * d.by, (at.f - d.top) * d.by);
    if (seen(style.fill)) {
      d.context.fillStyle = style.fill;
      d.context.fill(path);
    }
    if (seen(style.stroke)) {
      d.context.strokeStyle = style.stroke;
      d.context.lineWidth = parseFloat(style.strokeWidth) || 1;
      d.context.lineCap = style.strokeLinecap === "round" ? "round" : "butt";
      d.context.stroke(path);
    }
    d.context.restore();
  }
}

/** @param {Drawing} d @param {Element} element */
function paint(d, element) {
  if (neverDrawn.some((name) => element.classList.contains(name)) || element.tagName === "IFRAME") return;
  const style = d.styleOf(element);
  if (style.display === "none" || style.visibility === "hidden") return;
  const { context } = d;
  context.save();
  context.globalAlpha *= Number(style.opacity);
  if (element instanceof SVGElement) paintShapes(d, element);
  else if (element instanceof HTMLElement) {
    paintBox(d, element, style);
    if (style.overflowX !== "visible") {
      const box = element.getBoundingClientRect();
      context.beginPath();
      context.rect((box.left - d.left) * d.by, (box.top - d.top) * d.by, box.width * d.by, box.height * d.by);
      context.clip();
    }
    for (const child of element.childNodes) {
      if (child instanceof Text) paintWords(d, child, style);
      else if (child instanceof Element) paint(d, child);
    }
  }
  context.restore();
}

/** @param {HTMLElement} box @returns {Promise<Blob | null>} */
export async function pictureOf(box) {
  const canvas = Object.assign(document.createElement("canvas"), { width: pictureWide, height: pictureTall });
  const context = canvas.getContext("2d", { alpha: false });
  const at = box.getBoundingClientRect();
  if (context === null || at.width === 0) return null;
  paint({ context, left: at.left, top: at.top, by: pictureWide / at.width, styleOf: (element) => getComputedStyle(element) }, box);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}
