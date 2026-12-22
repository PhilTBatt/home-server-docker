export type XmlRefusal = "doctype" | "cut" | "tag" | "encoding" | "number";

export class XmlRefused extends Error {
  constructor(
    readonly why: XmlRefusal,
    words: string,
  ) {
    super(words);
    this.name = "XmlRefused";
  }
}

export const mostTagBytes = 16 * 1024;

const lt = 0x3c;
const gt = 0x3e;
const bang = 0x21;
const query = 0x3f;
const commentStart = Buffer.from("<!--");
const commentEnd = Buffer.from("-->");
const cdataStart = Buffer.from("<![CDATA[");
const cdataEnd = Buffer.from("]]>");
const piEnd = Buffer.from("?>");

export function* xmlTags(bytes: Buffer): Generator<string> {
  if (bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))) throw new XmlRefused("encoding", "the file isn't UTF-8 text");
  let at = 0;
  for (;;) {
    const open = bytes.indexOf(lt, at);
    if (open < 0) return;
    const next = bytes[open + 1];
    if (next === bang) {
      if (bytes.subarray(open, open + 4).equals(commentStart)) {
        const end = bytes.indexOf(commentEnd, open + 4);
        if (end < 0) throw new XmlRefused("cut", "a comment in the file never ends");
        at = end + 3;
        continue;
      }
      if (bytes.subarray(open, open + 9).equals(cdataStart)) {
        const end = bytes.indexOf(cdataEnd, open + 9);
        if (end < 0) throw new XmlRefused("cut", "a text block in the file never ends");
        at = end + 3;
        continue;
      }
      throw new XmlRefused("doctype", "the file declares a document type or entities, which a model never needs");
    }
    if (next === query) {
      const end = bytes.indexOf(piEnd, open + 2);
      if (end < 0) throw new XmlRefused("cut", "the file's first line never ends");
      at = end + 2;
      continue;
    }
    const close = bytes.indexOf(gt, open + 1);
    if (close < 0) throw new XmlRefused("cut", "the file stops in the middle of a tag");
    if (close - open > mostTagBytes) throw new XmlRefused("tag", "a tag in the file is far longer than a model's ever is");
    yield bytes.toString("utf8", open + 1, close);
    at = close + 1;
  }
}

export function tagName(tag: string): string {
  let start = tag.charCodeAt(0) === 0x2f ? 1 : 0;
  let end = start;
  while (end < tag.length) {
    const code = tag.charCodeAt(end);
    if (code === 0x20 || code === 0x2f || code === 0x09 || code === 0x0a || code === 0x0d) break;
    end += 1;
  }
  const colon = tag.lastIndexOf(":", end - 1);
  if (colon >= start) start = colon + 1;
  return tag.slice(start, end);
}

export function tagCloses(tag: string): boolean {
  return tag.charCodeAt(0) === 0x2f;
}

export function tagEnds(tag: string): boolean {
  return tag.charCodeAt(tag.length - 1) === 0x2f;
}

const named: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function xmlText(raw: string): string {
  if (!raw.includes("&")) return raw;
  return raw.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/g, (whole, name: string) => {
    if (name[0] !== "#") return named[name] ?? whole;
    const code = name[1] === "x" ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });
}

export function tagAttr(tag: string, name: string): string | null {
  const key = ` ${name}="`;
  const at = tag.indexOf(key);
  if (at >= 0) {
    const end = tag.indexOf('"', at + key.length);
    return end < 0 ? null : xmlText(tag.slice(at + key.length, end));
  }
  if (!tag.includes(name)) return null;
  const found = new RegExp(`\\s${name.replace(/[^\w:.-]/g, "")}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return found === null ? null : xmlText(found[1] ?? found[2] ?? "");
}

export function tagNumber(tag: string, name: string): number {
  const text = tagAttr(tag, name);
  const value = text === null || text === "" || text.length > 40 ? Number.NaN : Number(text);
  if (!Number.isFinite(value)) throw new XmlRefused("number", "a number in the model isn't a number");
  return value;
}
