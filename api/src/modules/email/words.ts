import { cutWhole } from "../../unseen.js";
import { orgOf, plainHost } from "./domains.js";
import { countWords, plainLine, tidyLines, wordsInHtml, type FoundLink, type FoundPicture } from "./html.js";
import type { MailLink, MailPart, MailPicture, MailWords, RawMail } from "./types.js";

export const mostPhoneWords = 20_000;
export const mostLinks = 60;
export const mostPictures = 30;
export const mostLinkWords = 120;
export const mostAddress = 4_000;
const mostBytes = 2_000_000;
const mostParts = 200;
const mostDepth = 20;
const mostBodies = 12;

export type MailParts = { root: MailPart | null; got: [attachmentId: string, bytes: Uint8Array | null][] };
type Body = { plain: string | null; html: string | null };
type Found = { bodies: Body[]; attachments: number; missing: boolean };
type GetPart = (attachmentId: string) => Promise<Uint8Array | null>;

export function headerOf(part: MailPart, name: string): string {
  return part.headers.find((one) => one.name.toLowerCase() === name)?.value ?? "";
}

export function parameterOf(value: string, name: string): string | null {
  const found = new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]{0,100})"|([^\\s;"]{1,100}))`, "i").exec(value.slice(0, 2000));
  return found === null ? null : (found[1] ?? found[2] ?? "").trim();
}

function mostlyUtf8(bytes: Uint8Array): string | null {
  const text = new TextDecoder("utf-8").decode(bytes);
  const broken = text.match(/\ufffd/g)?.length ?? 0;
  const whole = text.match(/[\u0080-\ufffc\u{10000}-\u{10ffff}]/gu)?.length ?? 0;
  return whole > 0 && whole >= broken ? text : null;
}

export function textIn(bytes: Uint8Array, charset: string | null): string {
  const seen = bytes.subarray(0, mostBytes);
  const whole = seen.length < bytes.length ? { stream: true } : {};
  const label = (charset ?? "utf-8").toLowerCase();
  if (seen.some((byte) => byte > 127) || /^(?:utf-?8|us-ascii|ascii)$/.test(label)) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(seen, whole);
    } catch {
      if (/^utf-?8$/.test(label)) return mostlyUtf8(seen) ?? new TextDecoder("windows-1252").decode(seen);
    }
  }
  try {
    return new TextDecoder(label).decode(seen, whole);
  } catch {
    return new TextDecoder(seen.some((byte) => byte > 127) ? "windows-1252" : "utf-8").decode(seen);
  }
}

function isAttachment(part: MailPart): boolean {
  return part.filename.trim() !== "" || /^\s*attachment\b/i.test(headerOf(part, "content-disposition"));
}

function flowed(text: string): string {
  const out: string[] = [];
  let open = false;
  for (const one of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = one.startsWith(" ") ? one.slice(1) : one;
    const joins = open && line !== "" && !line.startsWith(">") && line !== "-- ";
    if (joins) out.push(" ", line);
    else out.push(...(out.length === 0 ? [] : ["\n"]), line);
    open = line.endsWith(" ") && line !== "-- " && !line.startsWith(">");
  }
  return out.join("");
}

function ownText(one: MailPart): boolean {
  return ["text/plain", "text/html", ""].includes(one.mimeType.toLowerCase()) && !isAttachment(one);
}

export async function fetchParts(root: MailPart | null, part: GetPart): Promise<MailParts> {
  const wanted: MailPart[] = [];
  let seen = 0;
  const walk = (one: MailPart, depth: number) => {
    seen += 1;
    if (seen > mostParts || depth > mostDepth || wanted.length === mostBodies) return;
    if (one.mimeType.toLowerCase().startsWith("multipart/")) for (const child of one.parts) walk(child, depth + 1);
    else if (ownText(one)) wanted.push(one);
  };
  if (root !== null) walk(root, 0);
  const got: MailParts["got"] = [];
  for (const { data, attachmentId } of wanted) if (data === null && attachmentId !== null) got.push([attachmentId, await part(attachmentId)]);
  return { root, got };
}

export function bytesIn({ root, got }: MailParts): number {
  const inside = (one: MailPart): number => (one.data?.length ?? 0) * 0.75 + one.parts.reduce((sum, child) => sum + inside(child), 0);
  return Math.floor((root === null ? 0 : inside(root)) + got.reduce((sum, [, bytes]) => sum + (bytes?.length ?? 0), 0));
}

async function partsOf(root: MailPart | null, part: GetPart): Promise<Found> {
  const found: Found = { bodies: [], attachments: 0, missing: false };
  let seen = 0;
  let read = 0;
  const wordsIn = async (one: MailPart): Promise<string | null> => {
    read += 1;
    if (read > mostBodies) {
      found.missing = true;
      return null;
    }
    const bytes = one.data !== null ? Buffer.from(one.data, "base64url") : one.attachmentId !== null ? await part(one.attachmentId) : null;
    if (bytes === null) {
      if (one.size > 0) found.missing = true;
      return null;
    }
    if (bytes.length > mostBytes) found.missing = true;
    const type = headerOf(one, "content-type");
    const text = textIn(bytes, parameterOf(type, "charset"));
    return one.mimeType.toLowerCase() === "text/plain" && parameterOf(type, "format")?.toLowerCase() === "flowed" ? flowed(text) : text;
  };
  const bodiesIn = async (one: MailPart, depth: number): Promise<Body[]> => {
    seen += 1;
    if (seen > mostParts || depth > mostDepth) {
      found.missing = true;
      return [];
    }
    const type = one.mimeType.toLowerCase();
    if (type.startsWith("multipart/")) {
      const inside: Body[] = [];
      for (const child of one.parts) inside.push(...(await bodiesIn(child, depth + 1)));
      if (type !== "multipart/alternative") return inside;
      const join = (pick: (body: Body) => string | null) => {
        const texts = inside.map(pick).filter((text): text is string => text !== null);
        return texts.length === 0 ? null : texts.join("\n\n");
      };
      return [{ plain: join((body) => body.plain), html: join((body) => body.html) }];
    }
    if (ownText(one)) {
      const text = await wordsIn(one);
      if (text === null) return [];
      return [type === "text/html" || looksLikeHtml(text) ? { plain: null, html: text } : { plain: text, html: null }];
    }
    if (isAttachment(one) && !(type.startsWith("image/") && headerOf(one, "content-id") !== "" && !/^\s*attachment\b/i.test(headerOf(one, "content-disposition")))) found.attachments += 1;
    return [];
  };
  if (root !== null) found.bodies = await bodiesIn(root, 0);
  return found;
}

function looksLikeHtml(text: string): boolean {
  return /^\s*(?:<!doctype html|<html[\s>]|<body[\s>])/i.test(text.slice(0, 500));
}

function wordSet(text: string): Set<string> {
  return new Set(text.replace(/https?:\/\/\S+/gi, " ").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []);
}

export function sameWords(plain: string, html: string): boolean {
  const one = wordSet(plain);
  const two = wordSet(html);
  if (one.size === 0 || two.size === 0) return false;
  let shared = 0;
  for (const word of one) if (two.has(word)) shared += 1;
  return shared / one.size >= 0.9 && shared / two.size >= 0.6;
}

export function linesShown(plain: string, html: string): { text: string; lost: number } {
  const shown = wordSet(html);
  let lost = 0;
  const kept = plain.split("\n").filter((line) => {
    const words = [...wordSet(line)];
    if (words.length < 3 || words.filter((word) => shown.has(word)).length / words.length >= 0.5) return true;
    lost += countWords(line);
    return false;
  });
  return { text: tidyLines(kept.join("\n")), lost };
}

const siteEndings = "com|co\\.uk|org\\.uk|gov\\.uk|nhs\\.uk|ac\\.uk|me\\.uk|uk|org|net|gov|edu|info|biz|io|co|eu|ie|de|fr|es|it|nl|us|ca|app|dev|shop|store|online|site|xyz|me|tv|bank|energy|travel";
const sitePattern = new RegExp(`(?:^|[\\s(<\\["'])((?:https?://)?(?:www\\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.){1,6}(?:${siteEndings}))(?=$|[\\s/?#:)>\\]"',!]|\\.(?:$|\\s))`, "i");

export function siteIn(words: string): string | null {
  const found = sitePattern.exec(words.slice(0, 300).normalize("NFKC").replace(/[\u3002\uff0e\uff61]/g, "."));
  return found === null ? null : plainHost(found[1].replace(/^https?:\/\//i, "").replace(/^www\./i, ""));
}

export function readLink(href: string, words: string): MailLink | null {
  const asked = href.trim();
  if (asked.length > mostAddress || !URL.canParse(asked)) return null;
  const url = new URL(asked);
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.hostname === "" || url.href.length > mostAddress) return null;
  const host = url.hostname.replace(/\.$/, "");
  const named = siteIn(words) ?? (url.username === "" ? null : siteIn(decodeURIComponentSafe(url.username)));
  const shown = cutWhole(plainLine(words), mostLinkWords);
  return { words: shown === "" ? cutWhole(host, mostLinkWords) : shown, address: url.href, host, hides: named !== null && orgOf(named) !== orgOf(host) ? named : null };
}

function decodeURIComponentSafe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function linksOf(found: readonly FoundLink[]): MailLink[] {
  const links: MailLink[] = [];
  const seen = new Set<string>();
  for (const one of found) {
    const link = readLink(one.href, one.words);
    if (link === null || seen.has(`${link.address} ${link.words}`)) continue;
    seen.add(`${link.address} ${link.words}`);
    links.push(link);
    if (links.length === mostLinks) break;
  }
  return links;
}

function picturesOf(found: readonly FoundPicture[]): MailPicture[] {
  const pictures = new Map<string, MailPicture>();
  for (const one of found) {
    const source = one.source.trim();
    if (pictures.size === mostPictures || source.length > mostAddress || !/^https:\/\//i.test(source) || !URL.canParse(source)) continue;
    const url = new URL(source);
    if (plainHost(url.hostname) === null || url.username !== "" || url.password !== "" || pictures.has(url.href)) continue;
    pictures.set(url.href, { address: url.href, alt: cutWhole(plainLine(one.alt), 100) });
  }
  return [...pictures.values()];
}

function plainLinks(text: string): FoundLink[] {
  return [...text.matchAll(/https?:\/\/[^\s<>"'\u201c\u201d]{3,4000}/gi)].slice(0, mostLinks * 3).map((one) => {
    const href = one[0].replace(/[.,;:!?)\]}]{1,20}$/, "");
    return { href, words: "" };
  });
}

type Read = { text: string; links: FoundLink[]; pictures: FoundPicture[]; hiddenWords: number; cut: boolean };

function readBody(body: Body): Read {
  const plain = body.plain === null ? null : tidyLines(body.plain.slice(0, mostPhoneWords * 5));
  const plainCut = (body.plain?.length ?? 0) > mostPhoneWords * 5;
  if (body.html !== null) {
    const html = wordsInHtml(body.html);
    if (plain === null || !sameWords(plain, html.text)) {
      if (html.text !== "" || html.cut || plain === null || html.links.length > 0 || html.pictures.length > 0 || html.hiddenWords > 0) return html;
      return { text: plain, links: plainLinks(plain), pictures: [], hiddenWords: 0, cut: plainCut };
    }
    const { text, lost } = linesShown(plain, html.text);
    return { ...html, text, hiddenWords: html.hiddenWords + lost, cut: html.cut || plainCut };
  }
  return { text: plain ?? "", links: plainLinks(plain ?? ""), pictures: [], hiddenWords: 0, cut: plainCut };
}

function taggedWords(text: string): number {
  const letters = [...text.slice(0, mostPhoneWords * 5).matchAll(/[\u{e0020}-\u{e007e}]{8,}/gu)].map((one) => [...one[0]].map((char) => String.fromCharCode((char.codePointAt(0) ?? 0) - 0xe0000)).join(""));
  return countWords(letters.join(" "));
}

export function wordsGiven({ root, got }: MailParts): Promise<MailWords> {
  const held = new Map(got);
  return wordsOf({ root }, async (attachmentId) => held.get(attachmentId) ?? null);
}

export async function wordsOf(raw: Pick<RawMail, "root">, part: GetPart): Promise<MailWords> {
  const found = await partsOf(raw.root, part);
  const reads = found.bodies.map(readBody);
  const whole = reads.map((one) => one.text).filter((text) => text !== "").join("\n\n");
  const text = cutWhole(whole, mostPhoneWords);
  const tagged = found.bodies.reduce((sum, one) => sum + taggedWords(`${one.plain ?? ""} ${one.html ?? ""}`), 0);
  return {
    text,
    links: linksOf(reads.flatMap((one) => one.links)),
    pictures: picturesOf(reads.flatMap((one) => one.pictures)),
    hiddenWords: reads.reduce((sum, one) => sum + one.hiddenWords, tagged),
    cut: found.missing || text.length < whole.length || reads.some((one) => one.cut),
    attachments: found.attachments,
  };
}
