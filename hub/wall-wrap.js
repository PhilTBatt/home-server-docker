// @ts-check

const widths = new Map([
  ...[..."Iijl \u00a0"].map((one) => /** @type {[string, number]} */ ([one, 28])),
  ...[..."!',.:;|`\u2018\u2019\u00b7"].map((one) => /** @type {[string, number]} */ ([one, 36])),
  ...[..."1frt()[]{}/\\-_^"].map((one) => /** @type {[string, number]} */ ([one, 47])),
  ...[..."abcdeghknopqsuvxyz"].map((one) => /** @type {[string, number]} */ ([one, 62])),
  ...[..."023456789\"#$&*+<=>?~\u201c\u201d"].map((one) => /** @type {[string, number]} */ ([one, 67])),
  ...[..."ABCDEFGHJKLNOPQRSTUVXYZ"].map((one) => /** @type {[string, number]} */ ([one, 77])),
]);
const widest = 126;
const plainWide = 103;

const mostKept = 500;

/** @param {string} letter @returns {number} */
function letterWide(letter) {
  const known = widths.get(letter);
  if (known !== undefined) return known;
  const wide = widths.get(letter.normalize("NFD")[0] ?? letter) ?? (/^[\u0000-\u2fff]$/.test(letter) ? plainWide : widest);
  if (widths.size < mostKept) widths.set(letter, wide);
  return wide;
}

/** @param {string} text @param {number} px @returns {number} */
export function wideOf(text, px) {
  return ([...text].reduce((sum, letter) => sum + letterWide(letter), 0) * px) / 100;
}

/** @param {string} text @returns {string[]} */
function pieces(text) {
  return text.match(/[^\s\-_./]*[\s\-_./]*/g)?.flatMap((one) => one.split(/(?<=[a-z0-9])(?=[A-Z][a-z])/)).filter((one) => one !== "") ?? [];
}

/** @param {string[]} parts @param {number} px @param {number} room @returns {string[]} */
function filled(parts, px, room) {
  /** @type {string[]} */
  const lines = [];
  let line = "";
  for (const part of parts) {
    if (wideOf((line + part).trimEnd(), px) <= room) {
      line += part;
      continue;
    }
    if (line !== "") lines.push(line);
    line = part;
    while (wideOf(line.trimEnd(), px) > room && [...line].length > 1) {
      const letters = [...line];
      let most = letters.length - 1;
      while (most > 1 && wideOf(letters.slice(0, most).join(""), px) > room) most -= 1;
      lines.push(letters.slice(0, most).join(""));
      line = letters.slice(most).join("");
    }
  }
  if (line !== "") lines.push(line);
  return lines.map((one) => one.trim()).filter((one) => one !== "");
}

/**
 * @param {string} text
 * @param {{ px: number, room: number, most: number }} fit
 * @returns {string[]}
 */
export function wrapped(text, { px, room, most }) {
  const kind = filled(pieces(text), px, room);
  return kind.length <= most ? kind : filled([...text], px, room);
}

/** @param {number} most @param {(long: number) => string} made @param {(text: string) => boolean} fits @returns {string} */
function longest(most, made, fits) {
  let low = 1;
  let high = Math.max(1, most);
  while (low < high) {
    const half = Math.ceil((low + high) / 2);
    if (fits(made(half))) low = half;
    else high = half - 1;
  }
  return made(low);
}

/** @param {string[]} name @param {number} from @param {(text: string) => boolean} fits @returns {string} */
function around(name, from, fits) {
  return longest(name.length - from, (long) => `${from > 0 ? "\u2026" : ""}${name.slice(from, from + long).join("")}${from + long < name.length ? "\u2026" : ""}`, fits);
}

/** @param {string[]} name @param {(text: string) => boolean} fits @returns {string} */
function middleOut(name, fits) {
  return longest(name.length - 1, (keep) => `${name.slice(0, keep - Math.floor(keep / 3)).join("")}\u2026${name.slice(name.length - Math.floor(keep / 3)).join("")}`, fits);
}

/** @param {string[]} one @param {string[]} other @returns {number} */
function sameStart(one, other) {
  let at = 0;
  while (at < one.length && one[at] === other[at]) at += 1;
  return at;
}

const lead = 6;

/**
 * @param {string[]} names
 * @param {(text: string) => boolean} whole
 * @param {(text: string) => boolean} [fits]
 * @returns {string[]}
 */
export function toldApart(names, whole, fits = whole) {
  const letters = names.map((name) => [...name]);
  const cut = names.map((name, i) => (whole(name) ? name : middleOut(letters[i], fits)));
  return cut.map((one, i) => {
    if (one === names[i]) return one;
    const twins = letters.filter((_, j) => cut[j] === one && names[j] !== names[i]);
    if (twins.length === 0) return one;
    return around(letters[i], Math.max(0, Math.max(...twins.map((twin) => sameStart(letters[i], twin))) - lead), fits);
  });
}

/**
 * @param {string[]} names
 * @param {{ px: number, room: number, most: number }} fit
 * @returns {string[][]}
 */
export function wrappedNames(names, fit) {
  return toldApart(names, (text) => wrapped(text, fit).length <= fit.most, (text) => filled(pieces(text), fit.px, fit.room).length <= fit.most).map((name) => wrapped(name, fit));
}
