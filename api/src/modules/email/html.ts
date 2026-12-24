import { cutUnits, unseenCharacters } from "../../unseen.js";
import { colourOf, declaredIn, hidesIn, over, partFits, readable, rulesAbout, sheetOf, sizeOf, tinyText, type Colour, type Declared, type Rule, type Sheet, type Thing } from "./css.js";
import { withoutEntities } from "./entities.js";

export type FoundLink = { href: string; words: string };
export type FoundPicture = { source: string; alt: string };
export type HtmlWords = { text: string; links: FoundLink[]; pictures: FoundPicture[]; hiddenWords: number; cut: boolean };

type Backdrop = Colour | "picture";
type Look = { hidden: boolean; colour: Colour; back: Backdrop; size: number; pre: boolean; quote: boolean; foreign: boolean; shown: boolean };
type Styled = Thing & { inline: Declared | null; capitals: boolean };
type Entry = Styled & { look: Look; own: boolean };
type Outer = { name: string; attributes: ReadonlyMap<string, string> };
type Events = { text(words: string): void; open(name: string, attributes: ReadonlyMap<string, string>, closed: boolean): void; close(name: string): void; raw(name: string, words: string): void; foreign(): boolean; over(): boolean };

export const mostHidden = 100_000;
const mostWork = 25_000_000;
const mostShown = 80_000;
const mostFound = 400;
const mostDeep = 2_000;
const ruleCost = 12;
const nothingSaid: Declared = new Map();
const noAttributes: ReadonlyMap<string, string> = new Map();
const mostLinkWords = 300;
const white: Colour = { r: 255, g: 255, b: 255, a: 1 };
const black: Colour = { r: 0, g: 0, b: 0, a: 1 };
const linkBlue: Colour = { r: 17, g: 85, b: 204, a: 1 };

const words = (list: string) => new Set(list.split(" "));
const rawNames = words("script style title textarea xmp iframe noembed noframes noscript plaintext");
const voidNames = words("area base basefont bgsound br col embed frame hr image img input keygen link meta param source track wbr");
const formatting = words("a b big code em font i nobr s small strike strong tt u");
const boundaries = words("applet caption html table td th marquee object template select foreignobject desc title mi mo mn ms mtext annotation-xml");
const markers = words("applet caption td th marquee object template");
const integration = words("foreignobject desc title mi mo mn ms mtext annotation-xml");
const special = words("address applet area article aside base blockquote body br button caption center col colgroup dd details dir div dl dt embed fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html iframe img input li link listing main marquee menu meta nav noembed noframes noscript object ol p param plaintext pre script search section select source style summary table tbody td template textarea tfoot th thead title tr track ul wbr xmp foreignobject desc mi mo mn ms mtext annotation-xml");
const blocks = words("address article aside blockquote button center details dialog dir div dl dd dt fieldset figcaption figure footer header hgroup listing main menu nav ol pre search section summary ul h1 h2 h3 h4 h5 h6 applet marquee object select");
const closesParagraph = words("address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer header hgroup main menu nav ol p search section summary ul h1 h2 h3 h4 h5 h6 pre listing form hr li dd dt xmp plaintext");
const tableParts = words("td th tr tbody thead tfoot caption colgroup col");
const breaksOut = words("b big blockquote body br center code dd div dl dt em embed h1 h2 h3 h4 h5 h6 head hr i img li listing menu meta nobr ol p pre ruby s small span strong strike sub sup table tt u ul var");
const unseenThings = words("template svg math object video audio canvas datalist applet select optgroup noframes");
const doubleBreak = words("p h1 h2 h3 h4 h5 h6 ul ol dl blockquote pre table hr");
const looksOwn = words("a font body blockquote pre listing svg math details dialog");
const singleBreak = words("address article aside center details dialog dir div dd dt fieldset figcaption figure footer form header hgroup li listing main menu nav search section summary tr caption thead tbody tfoot");

function isLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isSpace(code: number): boolean {
  return code === 32 || code === 10 || code === 9 || code === 13 || code === 12;
}

function readTag(html: string, from: number): { name: string; attributes: ReadonlyMap<string, string>; closed: boolean; end: number } | null {
  let attributes: Map<string, string> | null = null;
  const most = html.length;
  let i = from;
  while (i < most && !isSpace(html.charCodeAt(i)) && html[i] !== ">" && html[i] !== "/") i += 1;
  const name = html.slice(from, Math.min(i, from + 60)).toLowerCase();
  let closed = false;
  while (i < most) {
    const char = html[i];
    if (char === ">") return { name, attributes: attributes ?? noAttributes, closed, end: i + 1 };
    if (char === "/" || isSpace(html.charCodeAt(i))) {
      closed = char === "/" && html[i + 1] === ">";
      i += 1;
      continue;
    }
    const start = i;
    i += 1;
    while (i < most && !isSpace(html.charCodeAt(i)) && html[i] !== ">" && html[i] !== "/" && html[i] !== "=") i += 1;
    const key = html.slice(start, Math.min(i, start + 60)).toLowerCase();
    let after = i;
    while (after < most && isSpace(html.charCodeAt(after))) after += 1;
    let value = "";
    if (html[after] === "=") {
      i = after + 1;
      while (i < most && isSpace(html.charCodeAt(i))) i += 1;
      const mark = html[i];
      if (mark === '"' || mark === "'") {
        const end = html.indexOf(mark, i + 1);
        if (end < 0) return null;
        value = html.slice(i + 1, end);
        i = end + 1;
      } else {
        const begin = i;
        while (i < most && !isSpace(html.charCodeAt(i)) && html[i] !== ">") i += 1;
        value = html.slice(begin, i);
      }
    }
    attributes ??= new Map();
    if (!attributes.has(key) && attributes.size < 100) attributes.set(key, withoutEntities(value.slice(0, 20_000), true));
  }
  return null;
}

function scan(html: string, events: Events): void {
  const commentEnd = /--!?>/g;
  let at = 0;
  const after = (mark: string, from: number) => {
    const found = html.indexOf(mark, from);
    return found < 0 ? html.length : found + mark.length;
  };
  while (at < html.length && !events.over()) {
    const next = html.indexOf("<", at);
    if (next < 0) {
      events.text(html.slice(at));
      return;
    }
    if (next > at) events.text(html.slice(at, next));
    const code = html.charCodeAt(next + 1);
    if (code === 33) {
      if (html.startsWith("<!--", next)) {
        commentEnd.lastIndex = next + 2;
        const found = commentEnd.exec(html);
        at = found === null ? html.length : found.index + found[0].length;
      } else at = html.startsWith("<![CDATA[", next) && events.foreign() ? after("]]>", next + 9) : after(">", next + 2);
    } else if (code === 63) at = after(">", next + 2);
    else if (code === 47) {
      if (isLetter(html.charCodeAt(next + 2))) {
        const tag = readTag(html, next + 2);
        if (tag === null) return;
        at = tag.end;
        events.close(tag.name);
      } else at = after(">", next + 2);
    } else if (isLetter(code)) {
      const tag = readTag(html, next + 1);
      if (tag === null) return;
      at = tag.end;
      const wasForeign = events.foreign();
      events.open(tag.name, tag.attributes, tag.closed);
      if (rawNames.has(tag.name) && !wasForeign) {
        if (tag.name === "plaintext") {
          events.raw("plaintext", html.slice(at));
          return;
        }
        const closing = new RegExp(`</${tag.name}(?=[\\s/>])`, "gi");
        closing.lastIndex = at;
        const end = closing.exec(html)?.index ?? -1;
        const inside = html.slice(at, end < 0 ? html.length : end);
        events.raw(tag.name, inside);
        if (end < 0 || (tag.name === "script" && inside.includes("<!--") && /<script/i.test(inside))) return;
        const close = readTag(html, end + 2);
        if (close === null) return;
        at = close.end;
      }
    } else {
      events.text("<");
      at = next + 1;
    }
  }
}

const fillers = /[\u2800\u3164\uffa0\u115f\u1160]/g;

export function plainLine(text: string): string {
  return text.replace(fillers, " ").replace(unseenCharacters, (found) => (/[\t\n\v\f\r\u0085\u2028\u2029]/.test(found) ? " " : "")).replace(/(\p{M}{3})\p{M}+/gu, "$1").replace(/\s+/g, " ").trim();
}

export function countWords(text: string): number {
  return Math.min(mostHidden, text.replace(unseenCharacters, "").match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'\u2019.,:/@-]*/gu)?.length ?? 0);
}

export function tidyLines(text: string): string {
  const out: string[] = [];
  for (const one of text.split("\n")) {
    const line = plainLine(one);
    if (line === "" || line === "-" || /^(?:> ?)+-?$/.test(line)) {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
    } else out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

function paintIn(value: string): { colour: Colour | null; picture: boolean } {
  const picture = /url\(|gradient\(|image-set\(/.test(value);
  const bare = value.replace(/(?:url|[a-z-]*gradient|image-set)\((?:[^()]|\([^()]*\)){0,300}\)/g, " ");
  const found = bare.match(/(?:rgba?|hsla?)\([^()]*\)|#[0-9a-f]{3,8}|[a-z]+/g) ?? [];
  for (const one of found) {
    const colour = colourOf(one);
    if (colour !== null) return { colour, picture };
  }
  return { colour: null, picture };
}

function oldColour(value: string | undefined): Colour | null {
  if (value === undefined) return null;
  return colourOf(value) ?? colourOf(`#${value.trim()}`);
}

const oldSizes = [10, 10, 13, 16, 18, 24, 32, 48];

class Page {
  hiddenWords = 0;
  text = "";
  tired = false;
  full = false;
  styles: string[] = [];
  outer: Outer[] = [];
  links: { href: string; words: string; pictures: string[]; seen: boolean }[] = [];
  pictures: FoundPicture[] = [];
  base: string | null = null;
  private stack: Entry[] = [];
  private link: { href: string; words: string; pictures: string[]; seen: boolean } | null = null;
  private work = 0;
  private breaks = 0;
  private bullet = false;
  private space = false;
  private sheet: Sheet;
  private root: Look;

  constructor(sheet: Sheet, outer: readonly Outer[]) {
    this.sheet = sheet;
    this.root = { hidden: false, colour: black, back: white, size: 16, pre: false, quote: false, foreign: false, shown: true };
    for (const one of outer) this.root = this.lookFor(styled(one.name, one.attributes), this.root);
  }

  private top(): Look {
    return this.stack.length === 0 ? this.root : this.stack[this.stack.length - 1].look;
  }

  private spend(steps: number): void {
    this.work += steps;
    if (this.work > mostWork) this.tired = true;
  }

  foreign(): boolean {
    return this.top().foreign;
  }

  private aboveFits(rule: Rule): boolean {
    let need = rule.above.length - 1;
    for (let i = this.stack.length - 1; i >= 0 && need >= 0; i -= 1) {
      this.spend(ruleCost);
      if (partFits(rule.above[need], this.stack[i])) need -= 1;
    }
    return need < 0;
  }

  private lookFor(thing: Styled, above: Look): Look {
    const { name, attributes, inline } = thing;
    const about = rulesAbout(this.sheet, thing);
    this.spend(1 + about.length * ruleCost + (inline?.size ?? 0) * 4);
    const rules = this.tired ? [] : about.filter((rule) => partFits(rule.subject, thing) && this.aboveFits(rule));
    if (rules.length === 0 && inline === null && !looksOwn.has(name) && !unseenThings.has(name) && !above.foreign && !attributes.has("hidden") && !attributes.has("bgcolor") && !attributes.has("background")) return above;
    const sure = rules.filter((rule) => rule.sure && !thing.capitals);
    const look = this.lookWith(thing, above, this.merged(sure, inline));
    if (sure.length === rules.length) return look;
    if (rules.some((rule) => !sure.includes(rule) && hidesIn(rule.says, name))) return { ...look, hidden: true, shown: false };
    const other = this.lookWith(thing, above, this.merged(rules, inline));
    return other.shown ? look : other;
  }

  private merged(rules: readonly Rule[], inline: Declared | null): Declared {
    if (rules.length === 0) return inline ?? nothingSaid;
    const best = new Map<string, { value: string; weight: number }>();
    const add = (says: Declared, weight: number) => {
      for (const [key, said] of says) {
        const heavy = weight + (said.important ? 1e12 : 0);
        if ((best.get(key)?.weight ?? -1) <= heavy) best.set(key, { value: said.value, weight: heavy });
      }
    };
    for (const rule of rules) add(rule.says, rule.weight);
    if (inline !== null) add(inline, 1e11);
    return new Map([...best].map(([key, one]) => [key, { value: one.value, important: false }]));
  }

  private lookWith(thing: Styled, above: Look, merged: Declared): Look {
    const { name, attributes } = thing;
    const hidden = above.hidden || unseenThings.has(name) || (attributes.has("hidden") && attributes.get("hidden")?.toLowerCase() !== "false") || (name === "details" || name === "dialog" ? !attributes.has("open") : false) || hidesIn(merged, name);
    const of = (key: string) => merged.get(key)?.value;
    let { colour, back, size, pre } = above;
    if (name === "a" && attributes.has("href")) colour = linkBlue;
    if (name === "font" || name === "body") colour = oldColour(attributes.get(name === "font" ? "color" : "text")) ?? colour;
    const under = back === "picture" ? null : back;
    const onto = (paint: Colour | null, picture: boolean) => {
      if (picture && (paint === null || paint.a < 1)) back = "picture";
      else if (paint !== null && paint.a > 0) back = paint.a >= 1 ? paint : under === null ? "picture" : over(paint, under);
    };
    if (attributes.has("bgcolor")) onto(oldColour(attributes.get("bgcolor")), false);
    if (attributes.has("background") && (attributes.get("background") ?? "") !== "" && !attributes.has("bgcolor")) onto(null, true);
    for (const key of ["background", "background-color", "background-image"]) {
      const value = of(key);
      if (value === undefined) continue;
      const paint = paintIn(value);
      if (key === "background-image") {
        if (paint.picture && of("background-color") === undefined && !attributes.has("bgcolor") && paintIn(of("background") ?? "").colour === null) onto(null, true);
      } else onto(paint.colour, paint.picture);
    }
    const said = of("color");
    if (said !== undefined) colour = said === "inherit" ? above.colour : (colourOf(said) ?? colour);
    const filled = of("-webkit-text-fill-color");
    if (filled !== undefined) colour = colourOf(filled) ?? colour;
    const throughText = /text/.test(`${of("background-clip") ?? ""} ${of("-webkit-background-clip") ?? ""}`);
    if (name === "font" && /^[+-]?\d$/.test(attributes.get("size") ?? "")) {
      const asked = attributes.get("size") ?? "3";
      size = oldSizes[Math.min(7, Math.max(1, /^[+-]/.test(asked) ? 3 + Number(asked) : Number(asked)))];
    }
    const short = /(?:^|\s)([+-]?[\d.]+(?:px|pt|em|rem|%|vw|ex|ch|cm|mm|in|pc)?|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)(?:\s*\/|\s+["'a-z])/.exec((of("font") ?? "").replace(/\b[1-9]00\b/g, " "));
    if (short !== null) size = sizeOf(short[1], above.size) ?? size;
    if (of("font-size") !== undefined) size = sizeOf(of("font-size") ?? "", above.size) ?? size;
    const kept = of("white-space");
    pre = kept === undefined ? pre || name === "pre" || name === "listing" : /^(?:pre|break-spaces)/.test(kept);
    const quote = above.quote || (name === "blockquote" && (attributes.get("type")?.toLowerCase() === "cite" || thing.classes.some((one) => one === "gmail_quote" || one.startsWith("yahoo_quote") || one.startsWith("moz-cite"))));
    const foreign = name === "svg" || name === "math" ? true : above.foreign && !integration.has(name);
    const shown = !hidden && size > tinyText && (throughText || (colour.a > 0.1 && (back === "picture" || readable(colour, back))));
    return { hidden, colour, back, size, pre, quote, foreign, shown };
  }

  private find(names: (name: string) => boolean, stops: (name: string) => boolean): number {
    for (let i = this.stack.length - 1; i >= 0; i -= 1) {
      this.spend(1);
      const { name } = this.stack[i];
      if (names(name)) return i;
      if (stops(name)) return -1;
    }
    return -1;
  }

  private relook(from: number): void {
    for (let i = from; i < this.stack.length && !this.tired; i += 1) {
      const above = i === 0 ? this.root : this.stack[i - 1].look;
      this.stack[i].look = this.stack[i].own ? this.lookFor(this.stack[i], above) : above;
    }
  }

  private popTo(index: number): void {
    const gone = this.stack.splice(index);
    this.spend(gone.length);
    const marker = gone.findIndex((one) => markers.has(one.name));
    if (marker !== 0) this.reopen(gone.slice(1, marker < 0 ? undefined : marker));
  }

  private reopen(entries: Entry[]): void {
    const again = entries.filter((one) => formatting.has(one.name));
    if (again.length === 0) return;
    const start = this.stack.length;
    this.stack.push(...again.slice(-60));
    this.spend(again.length * 4);
    this.relook(start);
  }

  private removeOnly(index: number): void {
    const gone = this.stack.splice(index, 1)[0];
    this.spend(this.stack.length - index);
    if (gone.own) this.relook(index);
  }

  private closeFormatting(name: string): void {
    const index = this.find((one) => one === name, (one) => markers.has(one));
    if (index < 0) return;
    if (this.find((one) => one === name, (one) => boundaries.has(one)) < 0) return;
    let blocked = false;
    for (let i = index + 1; i < this.stack.length; i += 1) if (special.has(this.stack[i].name)) blocked = true;
    this.spend(this.stack.length - index);
    if (blocked) this.removeOnly(index);
    else this.popTo(index);
  }

  private inTable(): boolean {
    return this.find((one) => one === "table", (one) => one === "template") >= 0;
  }

  private closeCell(names: (name: string) => boolean): void {
    const index = this.find(names, (one) => one === "table" || one === "template");
    if (index >= 0) this.popTo(index);
  }

  private closeParagraph(): boolean {
    const index = this.find((one) => one === "p", (one) => boundaries.has(one) || one === "button");
    if (index >= 0) this.popTo(index);
    return index >= 0;
  }

  private leaveForeign(): void {
    const index = this.find((one) => one === "svg" || one === "math", (one) => integration.has(one));
    if (index >= 0) this.popTo(index);
  }

  private lineBreak(count: number): void {
    if (this.top().shown && !this.bullet) this.breaks = Math.max(this.breaks, count);
    this.space = true;
  }

  open(name: string, attributes: ReadonlyMap<string, string>, closed: boolean): void {
    if (this.tired) return;
    if (this.top().foreign && (breaksOut.has(name) || (name === "font" && ["color", "face", "size"].some((one) => attributes.has(one))))) this.leaveForeign();
    if (name === "html" || name === "body") {
      if (this.outer.length < 20) this.outer.push({ name, attributes });
      return;
    }
    if (name === "head" || name === "frameset" || name === "frame") return;
    if (!this.top().foreign) {
      if (name === "base" && this.base === null && attributes.has("href")) this.base = attributes.get("href") ?? null;
      if (tableParts.has(name)) {
        if (!this.inTable()) return;
        if (name === "td" || name === "th") this.closeCell((one) => one === "td" || one === "th" || one === "caption");
        else if (name === "tr") this.closeCell((one) => one === "tr" || one === "caption");
        else this.closeCell((one) => one === "tbody" || one === "thead" || one === "tfoot" || one === "caption" || one === "colgroup");
      } else if (name === "form" && this.find((one) => one === "form", (one) => one === "template") >= 0) return;
      else if (name === "a" || name === "nobr") this.closeFormatting(name);
      else if (name === "li" || name === "dd" || name === "dt") {
        const same = name === "li" ? (one: string) => one === "li" : (one: string) => one === "dd" || one === "dt";
        const index = this.find(same, (one) => special.has(one) && one !== "address" && one !== "div" && one !== "p" && !same(one));
        if (index >= 0) this.popTo(index);
      }
      if (closesParagraph.has(name)) this.closeParagraph();
    }
    if (doubleBreak.has(name)) this.lineBreak(name === "table" ? 1 : 2);
    else if (singleBreak.has(name)) this.lineBreak(1);
    else if (name === "br") this.newLine();
    else if (name === "td" || name === "th") this.space = true;
    if (name === "a") this.finishLink();
    if (name === "img" || name === "image") this.picture(attributes);
    else if (name === "area" && attributes.has("href") && !this.top().hidden && this.links.length < mostFound) this.links.push({ href: attributes.get("href") ?? "", words: "", pictures: [attributes.get("alt") ?? ""], seen: true });
    if (voidNames.has(name) || (closed && this.top().foreign) || (closed && (name === "svg" || name === "math"))) return;
    const thing = styled(name, attributes);
    const above = this.top();
    const look = this.lookFor(thing, above);
    this.stack.push({ ...thing, look, own: look !== above });
    if (this.stack.length > mostDeep) this.tired = true;
    if (name === "a" && attributes.has("href")) this.link = { href: attributes.get("href") ?? "", words: "", pictures: [], seen: false };
    if (name === "li" && look.shown) {
      this.put("- ", look);
      this.bullet = true;
    }
  }

  close(name: string): void {
    if (this.tired) return;
    if (name === "br") {
      this.newLine();
      return;
    }
    if (name === "html" || name === "body" || name === "head") return;
    if (this.top().foreign && name === "p") this.leaveForeign();
    if (name === "a") this.finishLink();
    const normal = (one: string) => boundaries.has(one);
    const shown = this.top().shown;
    if (name === "template") {
      const index = this.find((one) => one === "template", () => false);
      if (index >= 0) this.popTo(index);
    } else if (name === "p") {
      if (!this.closeParagraph()) this.lineBreak(2);
    } else if (name === "form") {
      const index = this.find((one) => one === "form", normal);
      if (index >= 0) this.removeOnly(index);
    } else if (name === "table" || tableParts.has(name)) {
      const index = this.find((one) => one === name, (one) => (one === "table" && name !== "table") || one === "template");
      if (index >= 0) this.popTo(index);
    } else if (formatting.has(name)) this.closeFormatting(name);
    else if (name === "li") {
      const index = this.find((one) => one === "li", (one) => normal(one) || one === "ul" || one === "ol");
      if (index >= 0) this.popTo(index);
    } else if (/^h[1-6]$/.test(name)) {
      const index = this.find((one) => /^h[1-6]$/.test(one), normal);
      if (index >= 0) this.popTo(index);
    } else if (blocks.has(name)) {
      const index = this.find((one) => one === name, (one) => normal(one) && one !== name);
      if (index >= 0) this.popTo(index);
    } else {
      const foreign = this.top().foreign;
      const index = this.find((one) => one === name, (one) => (foreign ? normal(one) : special.has(one)));
      if (index >= 0) this.popTo(index);
    }
    if ((shown || this.top().shown) && (!this.bullet || name === "li")) {
      if (doubleBreak.has(name)) this.breaks = Math.max(this.breaks, name === "table" ? 1 : 2);
      else if (singleBreak.has(name)) this.breaks = Math.max(this.breaks, 1);
    }
    if (name === "td" || name === "th") this.space = true;
  }

  raw(name: string, text: string): void {
    if (this.tired) return;
    if (name === "style" && this.styles.length < 200) this.styles.push(text);
    if (name === "textarea" || name === "noscript" || name === "xmp" || name === "plaintext" || name === "iframe") this.hide(name === "textarea" || name === "xmp" ? withoutEntities(text.slice(0, mostHidden)) : text.replace(/<[^<>]*>/g, " "));
    const index = this.find((one) => one === name, () => true);
    if (index >= 0) this.popTo(index);
  }

  words(raw: string): void {
    if (this.tired) return;
    const look = this.top();
    if (!look.shown) {
      this.hide(withoutEntities(raw.length > mostHidden ? raw.slice(0, mostHidden) : raw));
      return;
    }
    if (this.full && this.link === null) return;
    this.put(withoutEntities(raw.length > mostShown ? raw.slice(0, mostShown) : raw), look);
    if (raw.length > mostShown) this.full = true;
  }

  private hide(words: string): void {
    if (this.hiddenWords < mostHidden) this.hiddenWords = Math.min(mostHidden, this.hiddenWords + countWords(words));
  }

  private newLine(): void {
    if (!this.top().shown || this.bullet) return;
    this.breaks = this.breaks === 0 ? 1 : Math.min(2, this.breaks + 1);
  }

  private put(words: string, look: Look): void {
    if (look.pre && words.includes("\n")) {
      const lines = words.split("\n");
      for (let i = 0; i < lines.length; i += 1) {
        if (i > 0) this.newLine();
        if (lines[i] !== "") this.put(lines[i].replace(/\r/g, ""), look);
      }
      return;
    }
    const flat = words.replace(/\s+/g, " ");
    if (flat === "" || flat === " ") {
      if (flat === " ") this.space = true;
      return;
    }
    if (this.link !== null) {
      this.link.seen = true;
      if (this.link.words.length < mostLinkWords) this.link.words += `${this.space || flat.startsWith(" ") ? " " : ""}${flat.trim()}${flat.endsWith(" ") ? " " : ""}`;
    }
    if (!this.full) {
      let before = "";
      if (this.text === "") before = look.quote ? "> " : "";
      else if (this.breaks > 0) before = `${"\n".repeat(this.breaks)}${look.quote ? "> " : ""}`;
      else if (this.space && !/^[.,;:!?)]/.test(flat)) before = " ";
      this.text += before + (before === "" || before === " " ? flat : flat.trimStart());
      if (this.text.length > mostShown) this.full = true;
    }
    this.breaks = 0;
    this.space = false;
    this.bullet = false;
  }

  private picture(attributes: ReadonlyMap<string, string>): void {
    const thing = styled("img", attributes);
    if (this.lookFor(thing, this.top()).hidden) return;
    const says: Declared = thing.inline ?? new Map();
    const tiny = ["width", "height"].some((key) => /^\s*[0-2](?:\.\d+)?(?:px)?\s*$/.test(attributes.get(key) ?? "") || /^[0-2](?:\.\d+)?(?:px)?$/.test(says.get(key)?.value ?? "") || /^[0-2](?:\.\d+)?(?:px)?$/.test(says.get(`max-${key}`)?.value ?? ""));
    if (tiny) return;
    const alt = attributes.get("alt") ?? "";
    if (this.link !== null) {
      this.link.seen = true;
      this.link.pictures.push(alt);
    }
    if (this.pictures.length < mostFound) this.pictures.push({ source: attributes.get("src") ?? "", alt });
  }

  finishLink(): void {
    if (this.link !== null && this.link.seen && this.links.length < mostFound) this.links.push(this.link);
    this.link = null;
  }

  over(): boolean {
    return this.tired;
  }
}

function classesOf(attributes: ReadonlyMap<string, string>): string[] {
  const text = attributes.get("class");
  return text === undefined ? [] : text.slice(0, 1000).toLowerCase().split(/\s+/).filter((one) => one !== "").slice(0, 30);
}

function styled(name: string, attributes: ReadonlyMap<string, string>): Styled {
  return { name, id: (attributes.get("id") ?? "").trim().toLowerCase(), classes: classesOf(attributes), attributes, capitals: /[A-Z]/.test(`${attributes.get("class") ?? ""}${attributes.get("id") ?? ""}`), inline: attributes.has("style") ? declaredIn(attributes.get("style") ?? "") : null };
}

function walk(html: string, sheet: Sheet, outer: readonly Outer[]): Page {
  const page = new Page(sheet, outer);
  scan(html, { text: (words) => page.words(words), open: (name, attributes, closed) => page.open(name, attributes, closed), close: (name) => page.close(name), raw: (name, words) => page.raw(name, words), foreign: () => page.foreign(), over: () => page.over() });
  page.finishLink();
  return page;
}

export function wordsInHtml(html: string): HtmlWords {
  const none: Sheet = { rules: new Map(), full: false };
  const first = walk(html, none, []);
  const sheet = first.styles.length === 0 ? none : sheetOf(first.styles.join("\n"));
  if (sheet.full || first.tired) return { text: "", links: [], pictures: [], hiddenWords: first.hiddenWords, cut: true };
  const outer = first.outer.some((one) => one.name === "body") ? first.outer : [...first.outer, { name: "body", attributes: new Map<string, string>() }];
  const page = first.styles.length === 0 && first.outer.length === 0 ? first : walk(html, sheet, outer);
  const base = page.base !== null && /^https?:\/\//i.test(page.base.trim()) && URL.canParse(page.base) ? page.base : undefined;
  const whole = (href: string) => (base !== undefined && URL.canParse(href, base) ? new URL(href, base).href : href);
  return {
    text: tidyLines(page.text),
    links: page.links.map((one) => ({ href: whole(one.href), words: plainLine(one.words) || plainLine(one.pictures.join(" ")) })),
    pictures: page.pictures.map((one) => ({ source: whole(one.source), alt: cutUnits(plainLine(one.alt), 200) })),
    hiddenWords: page.hiddenWords,
    cut: page.full || page.tired,
  };
}
