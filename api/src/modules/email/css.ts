export type Colour = { r: number; g: number; b: number; a: number };
export type Said = { value: string; important: boolean };
export type Declared = Map<string, Said>;
export type Part = { tag: string | null; id: string | null; classes: string[]; has: { name: string; how: string; value: string }[] };
export type Rule = { weight: number; sure: boolean; subject: Part; above: Part[]; says: Declared };
export type Sheet = { rules: Map<string, Rule[]>; full: boolean };
export type Thing = { name: string; id: string; classes: readonly string[]; attributes: ReadonlyMap<string, string> };

export const wideScreen = 1000;
export const widestScreen = 2600;
export const tinyText = 2;
export const farAway = 100;
export const farRight = 2000;
export const leastContrast = 1.2;
const mostRules = 20_000;
const mostSelector = 500;
const mostValue = 300;

const colourNames = "aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32".split(" ");
const named = new Map(Array.from({ length: colourNames.length / 2 }, (_, i) => [colourNames[i * 2], colourNames[i * 2 + 1]]));

function fromHex(hex: string): Colour | null {
  if (!/^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(hex)) return null;
  const pairs = hex.length <= 4 ? [...hex].map((one) => one + one) : (hex.match(/../g) ?? []);
  const [r, g, b, a] = pairs.map((one) => parseInt(one, 16));
  return { r, g, b, a: a === undefined ? 1 : a / 255 };
}

function fromHue(h: number, s: number, l: number, a: number): Colour {
  const at = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return { r: at(0), g: at(8), b: at(4), a };
}

export function colourOf(value: string): Colour | null {
  const text = value.trim().toLowerCase();
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  if (text.startsWith("#")) return fromHex(text.slice(1));
  const known = named.get(text);
  if (known !== undefined) return fromHex(known);
  const called = /^(rgb|hsl)a?\(([^()]{1,80})\)$/.exec(text);
  if (called === null) return null;
  const numbers = called[2].split(/[\s,/]+/).filter((one) => one !== "").map((one) => ({ value: Number.parseFloat(one), percent: one.endsWith("%") }));
  if (numbers.length < 3 || numbers.some((one) => !Number.isFinite(one.value))) return null;
  const alpha = numbers[3] === undefined ? 1 : Math.min(1, Math.max(0, numbers[3].percent ? numbers[3].value / 100 : numbers[3].value));
  if (called[1] === "hsl") return fromHue(((numbers[0].value % 360) + 360) % 360, Math.min(1, Math.max(0, numbers[1].value / 100)), Math.min(1, Math.max(0, numbers[2].value / 100)), alpha);
  const [r, g, b] = numbers.map((one) => Math.min(255, Math.max(0, one.percent ? one.value * 2.55 : one.value)));
  return { r, g, b, a: alpha };
}

export function over(top: Colour, under: Colour): Colour {
  const mix = (one: number, two: number) => one * top.a + two * (1 - top.a);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

function light(colour: Colour): number {
  const [r, g, b] = [colour.r, colour.g, colour.b].map((one) => (one / 255 <= 0.03928 ? one / 255 / 12.92 : ((one / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readable(words: Colour, back: Colour): boolean {
  const shown = over(words, back);
  const [one, two] = [light(shown), light(back)];
  if ((Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05) >= leastContrast) return true;
  return Math.abs(shown.r - back.r) + Math.abs(shown.g - back.g) + Math.abs(shown.b - back.b) > 90;
}

const units: Record<string, number> = { px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 37.8, mm: 3.78, q: 0.945, rem: 16, vw: 10, vh: 8, vmin: 8, vmax: 10, ex: 8, ch: 8 };

export function lengthOf(value: string, em = 16, whole = em): number | null {
  const found = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d{1,3})?)(%|[a-z]{0,4})$/.exec(value.trim());
  if (found === null) return null;
  const number = Number(found[1]);
  if (found[2] === "") return number;
  if (found[2] === "%") return (number / 100) * whole;
  if (found[2] === "em") return number * em;
  return units[found[2]] === undefined ? null : number * units[found[2]];
}

const sizeWords: Record<string, number> = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32, "xxx-large": 48 };

export function sizeOf(value: string, above: number): number | null {
  if (sizeWords[value] !== undefined) return sizeWords[value];
  if (value === "smaller") return above / 1.2;
  if (value === "larger") return above * 1.2;
  if (value === "inherit" || value === "unset" || value === "revert") return above;
  if (value === "initial") return 16;
  if (/^(?:calc|min|max|clamp|var)\(/.test(value)) return worked(value) ? above : 0;
  return lengthOf(value, above, above);
}

function worked(value: string): boolean {
  return [...value.matchAll(/(\d+(?:\.\d+)?)(px|pt|em|rem|vw|%)?/g)].some((one) => Number(one[1]) * (one[2] === "em" || one[2] === "rem" ? 16 : 1) >= 6);
}

function unescaped(text: string): string {
  return text.includes("\\") ? text.replace(/\\(?:([0-9a-f]{1,6})\s?|([^\n]))/gi, (_, hex: string | undefined, char: string | undefined) => (hex === undefined ? (char ?? "") : parseInt(hex, 16) > 0 && parseInt(hex, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(hex, 16)) : "")) : text;
}

function withoutComments(text: string): string {
  if (!text.includes("/*")) return text;
  let out = "";
  let at = 0;
  for (;;) {
    const start = text.indexOf("/*", at);
    if (start < 0) return out + text.slice(at);
    out += `${text.slice(at, start)} `;
    const end = text.indexOf("*/", start + 2);
    if (end < 0) return out;
    at = end + 2;
  }
}

function pastQuote(text: string, at: number): number {
  const mark = text[at];
  let i = at + 1;
  while (i < text.length && text[i] !== mark) i += text[i] === "\\" ? 2 : 1;
  return Math.min(i, text.length);
}

export function declaredIn(text: string): Declared {
  const says: Declared = new Map();
  const clean = withoutComments(text);
  let start = 0;
  let depth = 0;
  const take = (end: number) => {
    const piece = clean.slice(start, end);
    start = end + 1;
    const colon = piece.indexOf(":");
    if (colon < 1 || piece.length > 4000) return;
    const name = unescaped(piece.slice(0, colon)).trim().toLowerCase();
    const whole = unescaped(piece.slice(colon + 1)).trim().toLowerCase();
    const important = /!\s*important$/.test(whole);
    const value = (important ? whole.slice(0, whole.lastIndexOf("!")).trim() : whole).slice(0, mostValue);
    if (value === "" || (says.get(name)?.important === true && !important)) return;
    if (!understood(name, value)) return;
    says.set(name, { value, important });
  };
  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (char === '"' || char === "'") i = pastQuote(clean, i);
    else if (char === "\\") i += 1;
    else if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (char === ";" && depth === 0) take(i);
  }
  take(clean.length);
  return says;
}

function zero(value: string | undefined, most = 1): boolean {
  if (value === undefined) return false;
  if (/^(?:calc|min|max|clamp|var)\(/.test(value)) return !worked(value);
  const length = lengthOf(value);
  return length !== null && length <= most;
}

const everyWhere = /^(?:inherit|initial|unset|revert|revert-layer)$/;
const worksItOut = /\b(?:calc|min|max|clamp|var|env)\(/;
const knownWords: Readonly<Record<string, RegExp>> = {
  display: /^(?:none|block|inline|inline-block|flex|inline-flex|grid|inline-grid|flow-root|contents|list-item|run-in|ruby|math|table|inline-table|table-(?:row|cell|column|caption|row-group|header-group|footer-group|column-group)|(?:block|inline)? ?(?:flow|flow-root|flex|grid|table|ruby)(?: list-item)?)$/,
  visibility: /^(?:visible|hidden|collapse)$/,
  "content-visibility": /^(?:visible|hidden|auto)$/,
  position: /^(?:static|relative|absolute|fixed|sticky|-webkit-sticky)$/,
  overflow: /^(?:(?:visible|hidden|clip|scroll|auto|overlay) ?){1,2}$/,
  "overflow-x": /^(?:visible|hidden|clip|scroll|auto|overlay)$/,
  "overflow-y": /^(?:visible|hidden|clip|scroll|auto|overlay)$/,
  opacity: /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?$/,
  zoom: /^(?:normal|reset|(?:\d+\.?\d*|\.\d+)%?)$/,
};
const lengthWords = /^(?:auto|none|normal|min-content|max-content|fit-content(?:\(.*\))?|-webkit-fill-available|stretch)$/;
const lengths = new Set(["height", "max-height", "width", "max-width", "line-height", "text-indent", "letter-spacing", "margin-left", "margin-top", "margin-right", "margin-bottom", "left", "top", "right", "bottom"]);

function understood(name: string, value: string): boolean {
  if (everyWhere.test(value) || worksItOut.test(value)) return true;
  if (name === "font-size") return sizeOf(value, 16) !== null;
  if (lengths.has(name)) return lengthWords.test(value) || lengthOf(value) !== null;
  return knownWords[name]?.test(value) ?? true;
}

function gone(value: string | undefined): boolean {
  if (value === undefined) return false;
  return value.split(/\s+/).some((one) => (lengthOf(one, 16, 100) ?? 0) <= -farAway);
}

export function hidesIn(says: Declared, name: string): boolean {
  if (says.size === 0) return false;
  const of = (key: string) => says.get(key)?.value;
  if (/^none\b/.test(of("display") ?? "") || /^(?:hidden|collapse)$/.test(of("visibility") ?? "") || of("content-visibility") === "hidden") return true;
  if (name !== "a" && of("mso-hide") === "all") return true;
  const opacity = of("opacity") ?? /opacity\(\s*=?\s*([\d.]+%?)/.exec(of("filter") ?? "")?.[1];
  if (opacity !== undefined && (/^(?:calc|min|max|clamp|var)\(/.test(opacity) || Number.parseFloat(opacity) / (opacity.endsWith("%") ? 100 : 1) <= 0.1)) return true;
  if (/opacity\s*=\s*[0-9](?!\d)/.test(of("filter") ?? "")) return true;
  const zoom = of("zoom") ?? "1";
  if (Number.parseFloat(zoom) / (zoom.endsWith("%") ? 100 : 1) < 0.2) return true;
  const tall = of("line-height");
  if (zero(tall !== undefined && /^\d*\.?\d+$/.test(tall) ? `${tall}em` : tall, 1) && /hidden|clip/.test(of("overflow") ?? "")) return true;
  if (/hidden|clip/.test(`${of("overflow") ?? ""} ${of("overflow-x") ?? ""} ${of("overflow-y") ?? ""}`) && ["height", "max-height", "width", "max-width"].some((key) => zero(of(key)))) return true;
  if (/^rect\(\s*[01](?:px)?[\s,]+[01](?:px)?[\s,]+[01](?:px)?[\s,]+[01](?:px)?\s*\)$/.test(of("clip") ?? "")) return true;
  const clip = of("clip-path") ?? of("-webkit-clip-path") ?? "";
  if (/^inset\(\s*(?:[5-9]\d|\d{3})(?:\.\d+)?%/.test(clip) || /^(?:circle|ellipse)\(\s*0/.test(clip) || /^polygon\(\s*0(?:px|%)? 0(?:px|%)?\s*,\s*0(?:px|%)? 0(?:px|%)?\s*,\s*0(?:px|%)? 0/.test(clip)) return true;
  const turned = `${of("transform") ?? ""} ${of("-webkit-transform") ?? ""} scale(${(of("scale") ?? "1").replace(/[\s,]+/g, ",")}) translate(${(of("translate") ?? "0").replace(/[\s,]+/g, ",")})`;
  if (/scale(?:3d|x|y)?\(\s*(?:0(?:\.0\d*)?|\.0\d*|\d?(?:\.\d+)?%)\s*[,)]/.test(turned) || /scale\(\s*[\d.]+%?\s*[, ]\s*(?:0(?:\.0\d*)?|\d?(?:\.\d+)?%)\s*\)/.test(turned)) return true;
  if ([...turned.matchAll(/translate(?:3d|x|y)?\(([^()]{0,80})\)/g)].some((one) => one[1].split(",").some((part) => Math.abs(lengthOf(part, 16, 100) ?? 0) >= farRight || (lengthOf(part, 16, 100) ?? 0) <= -farAway))) return true;
  if (["text-indent", "margin", "margin-left", "margin-top", "margin-right", "margin-bottom", "letter-spacing"].some((key) => gone(of(key))) || (lengthOf(of("letter-spacing") ?? "0") ?? 0) <= -5) return true;
  if ((lengthOf(of("text-indent") ?? "0") ?? 0) >= farRight) return true;
  if (/^(?:absolute|fixed|relative|sticky)$/.test(of("position") ?? "") && ["left", "top", "right", "bottom", "inset"].some((key) => gone(of(key)) || (of(key) ?? "0").split(/\s+/).some((one) => (lengthOf(one, 16, 100) ?? 0) >= farRight))) return true;
  return false;
}

export function mediaFits(query: string): boolean | "unsure" {
  const found = query.toLowerCase().split(",").map((one): boolean | "unsure" => {
    const text = one.trim();
    if (/^not\b/.test(text)) return "unsure";
    if (/^(?:only\s+)?(?:print|speech|aural|braille|embossed|handheld|projection|tty|tv)\b/.test(text)) return false;
    for (const found of text.matchAll(/\(\s*(min|max)-(?:device-)?width\s*:\s*([^()]{1,20})\)/g)) {
      const width = lengthOf(found[2]);
      if (width !== null && (found[1] === "max" ? width < wideScreen : width > widestScreen)) return false;
    }
    if (/prefers-color-scheme\s*:\s*dark|orientation\s*:\s*portrait/.test(text)) return false;
    return /^(?:only\s+)?(?:screen|all)?(?:\s*(?:and\s*)?\(\s*(?:min|max)-(?:device-)?width\s*:[^()]{1,20}\))*$/.test(text) ? true : "unsure";
  });
  return found.includes(true) ? true : found.includes("unsure") ? "unsure" : false;
}

function partIn(text: string): Part | null {
  const part: Part = { tag: null, id: null, classes: [], has: [] };
  let rest = text;
  while (rest !== "") {
    const found = /^(?:([a-z][a-z0-9:_-]*|\*)|#((?:[a-z0-9_-]|[^\x00-\x7f]|\\.)+)|\.((?:[a-z0-9_-]|[^\x00-\x7f]|\\.)+)|\[\s*([a-z0-9_:-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*))\s*(?:[is]\s*)?)?\]|(::?[a-z-]+(?:\([^()]*(?:\([^()]*\)[^()]*)*\))?)|&)/i.exec(rest);
    if (found === null) return null;
    if (found[1] !== undefined) part.tag = found[1] === "*" ? null : found[1].toLowerCase();
    else if (found[2] !== undefined) part.id = unescaped(found[2]).toLowerCase();
    else if (found[3] !== undefined) part.classes.push(unescaped(found[3]).toLowerCase());
    else if (found[4] !== undefined) part.has.push({ name: found[4].toLowerCase(), how: found[5] ?? "", value: unescaped(found[6] ?? found[7] ?? found[8] ?? "").toLowerCase() });
    else if (found[9] !== undefined && /^:(?::|root|hover|focus|active|visited|target|checked|disabled|before|after|first-letter|first-line|placeholder|empty)/i.test(found[9])) return null;
    rest = rest.slice(found[0].length);
  }
  return part;
}

function selectorIn(text: string): Omit<Rule, "says"> | null {
  if (text.length > mostSelector) return null;
  const pieces = text
    .trim()
    .replace(/\\([0-9a-f]{1,6})\s?|\\[^]|\[(?:"[^"]*"|'[^']*'|[^[\]"'])*\]|\((?:[^()]|\([^()]*\))*\)|\s*>\s*|\s*[+~](?!=)\s*/gi, (found, hex?: string) => (hex !== undefined ? `\\${hex.padStart(6, "0")}` : /^[\\[]/.test(found) ? found : found.startsWith("(") ? found.replace(/\s+/g, "") : found.includes(">") ? " " : " + "))
    .split(/\s+(?![^[]*\])/);
  const parts: Part[] = [];
  for (let i = 0; i < pieces.length; i += 1) {
    if (pieces[i] === "+" || pieces[i + 1] === "+" || pieces[i] === "") continue;
    const part = partIn(pieces[i]);
    if (part === null) return null;
    parts.push(part);
  }
  const subject = parts.pop();
  if (subject === undefined) return null;
  const weight = [subject, ...parts].reduce((sum, one) => sum + (one.id === null ? 0 : 1_000_000) + (one.classes.length + one.has.length) * 1_000 + (one.tag === null ? 0 : 1), 0);
  return { weight, sure: !/[A-Z>+~:[]/.test(text), subject, above: parts.filter((one) => one.tag !== "html" && one.tag !== "body" || one.classes.length + one.has.length > 0 || one.id !== null) };
}

export function selectorsIn(text: string): string[] {
  const found: string[] = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "\\") i += 1;
    else if (char === '"' || char === "'") i = pastQuote(text, i);
    else if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    else if (char === "," && depth === 0) {
      found.push(text.slice(start, i));
      start = i + 1;
    }
  }
  found.push(text.slice(start));
  return found;
}

function keyOfPart(part: Part): string {
  return part.id !== null ? `#${part.id}` : part.classes.length > 0 ? `.${part.classes[0]}` : (part.tag ?? "*");
}

export function sheetOf(text: string): Sheet {
  const rules = new Map<string, Rule[]>();
  const css = withoutComments(text.replace(/<!--|-->/g, " "));
  let count = 0;
  const blockEnd = (from: number): number => {
    let depth = 1;
    for (let i = from; i < css.length; i += 1) {
      const char = css[i];
      if (char === '"' || char === "'") i = pastQuote(css, i);
      else if (char === "\\") i += 1;
      else if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return css.length;
  };
  const read = (from: number, to: number, level: number, sure: boolean): void => {
    let start = from;
    for (let i = from; i < to && count < mostRules; i += 1) {
      const char = css[i];
      if (char === '"' || char === "'") i = pastQuote(css, i);
      else if (char === "\\") i += 1;
      else if (char === ";" || char === "}") start = i + 1;
      else if (char === "{") {
        const prelude = css.slice(start, i).trim();
        const end = Math.min(to, blockEnd(i + 1));
        if (prelude.startsWith("@")) {
          const [, name, query] = /^@([a-z-]+)([^]*)$/i.exec(prelude.slice(0, 2000)) ?? ["", "", ""];
          const kind = name.toLowerCase();
          const fits = kind === "media" ? mediaFits(query) : "unsure";
          if (level < 5 && !/keyframes$|^font-face$|^page$|^property$|^counter-style$/.test(kind) && fits !== false) read(i + 1, end, level + 1, sure && fits === true);
        } else {
          const block = css.slice(i + 1, end);
          const says = declaredIn(block.replace(/[{}]/g, ";"));
          if (says.size > 0) {
            for (const one of selectorsIn(prelude)) {
              const selector = selectorIn(one);
              if (selector === null) continue;
              const key = keyOfPart(selector.subject);
              const list = rules.get(key) ?? [];
              list.push({ ...selector, sure: sure && selector.sure && !block.includes("{"), says });
              rules.set(key, list);
              count += 1;
              if (count >= mostRules) break;
            }
          }
        }
        i = end;
        start = end + 1;
      }
    }
  };
  read(0, css.length, 0, true);
  return { rules, full: count >= mostRules };
}

export function partFits(part: Part, thing: Thing): boolean {
  if (part.tag !== null && part.tag !== thing.name) return false;
  if (part.id !== null && part.id !== thing.id) return false;
  if (!part.classes.every((one) => thing.classes.includes(one))) return false;
  return part.has.every((one) => {
    const value = thing.attributes.get(one.name)?.toLowerCase();
    if (value === undefined) return false;
    if (one.how === "") return true;
    if (one.how === "=") return value === one.value;
    if (one.how === "~=") return value.split(/\s+/).includes(one.value);
    if (one.how === "|=") return value === one.value || value.startsWith(`${one.value}-`);
    if (one.value === "") return false;
    return one.how === "^=" ? value.startsWith(one.value) : one.how === "$=" ? value.endsWith(one.value) : value.includes(one.value);
  });
}

export function rulesAbout(sheet: Sheet, thing: Thing): Rule[] {
  if (sheet.rules.size === 0) return [];
  const keys = [...(thing.id === "" ? [] : [`#${thing.id}`]), ...thing.classes.map((one) => `.${one}`), thing.name, "*"];
  return [...new Set(keys)].flatMap((key) => sheet.rules.get(key) ?? []);
}
