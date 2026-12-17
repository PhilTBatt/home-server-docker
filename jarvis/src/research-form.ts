import { speakable } from "./speakable.js";
export const sureLevels = ["high", "medium", "low", "none"] as const;
export const pointKinds = ["found", "considered", "against", "tried", "unchecked", "orders"] as const;
export const formLimits = { title: 60, answer: 400, why: 300, assumed: 4, assumedChars: 200, points: 24, pointChars: 400, sources: 8, sourceTitle: 200, dated: 40, bytes: 12_000 } as const;
export const answerMostBytes = 64 * 1024;

export type Sure = (typeof sureLevels)[number];
export type PointKind = (typeof pointKinds)[number];
export type Source = { title: string; url: string; dated?: string; read: string };
export type Report = { version: 1; title: string; answer: string; sure: Sure; why: string; assumed: string[]; points: { kind: PointKind; text: string }[]; sources: Source[]; finished: boolean };

export const sureWords: Record<Sure, string> = { high: "Sure", medium: "Fairly sure", low: "Not sure", none: "Don't know" };

const hidden = "\\u0000-\\u0009\\u000B-\\u001F\\u007F-\\u009F\\u00AD\\u034F\\u0600-\\u0605\\u061C\\u06DD\\u070F\\u0890-\\u0891\\u08E2\\u115F\\u1160\\u17B4-\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u206F\\u2800\\u3164\\uD800-\\uDFFF\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\uFFF0-\\uFFFB\\u{110BD}\\u{110CD}\\u{13430}-\\u{1343F}\\u{1BCA0}-\\u{1BCA3}\\u{1D173}-\\u{1D17A}\\u{E0000}-\\u{E0FFF}";
const banned = "(?:<[A-Za-z/!?]|&[A-Za-z#][A-Za-z0-9]*;|://|\\]\\(|\\*\\*|```|\\p{M}{3,})";
export const linePattern = `^(?=[\\s\\S]*\\S)(?![\\s\\S]*${banned})[^\\u000A${hidden}]*$`;
export const sourceUrlPattern = "^https://[^\\s<>\"'\\\\`]+$";
const lineRule = new RegExp(linePattern, "u");
const urlRule = new RegExp(sourceUrlPattern, "u");
const dateRule = /^\d{4}-\d\d-\d\d$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, required: string[], optional: string[] = []): boolean {
  const keys = Object.keys(value);
  return required.every((key) => key in value) && keys.every((key) => required.includes(key) || optional.includes(key));
}

export function plainLine(value: unknown, most: number): value is string {
  return typeof value === "string" && value.length >= 1 && [...value].length <= most && lineRule.test(value);
}

export function siteOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.username === "" && parsed.password === "" && parsed.port === "" && parsed.hostname !== "" ? parsed.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function formProblem(value: unknown): string | null {
  if (!isObject(value) || !onlyKeys(value, ["version", "title", "answer", "sure", "why", "assumed", "points", "sources", "finished"])) return "fields";
  if (value.version !== 1) return "version";
  if (!plainLine(value.title, formLimits.title)) return "title";
  if (!plainLine(value.answer, formLimits.answer)) return "answer";
  if (typeof value.sure !== "string" || !(sureLevels as readonly string[]).includes(value.sure)) return "sure";
  if (!plainLine(value.why, formLimits.why)) return "why";
  if (!Array.isArray(value.assumed) || value.assumed.length > formLimits.assumed || !value.assumed.every((one) => plainLine(one, formLimits.assumedChars))) return "assumed";
  if (!Array.isArray(value.points) || value.points.length > formLimits.points || !value.points.every((one) => isObject(one) && onlyKeys(one, ["kind", "text"]) && typeof one.kind === "string" && (pointKinds as readonly string[]).includes(one.kind) && plainLine(one.text, formLimits.pointChars))) return "points";
  if (!Array.isArray(value.sources) || value.sources.length > formLimits.sources || !value.sources.every((one) => isObject(one) && onlyKeys(one, ["title", "url", "read"], ["dated"]) && plainLine(one.title, formLimits.sourceTitle) && typeof one.url === "string" && one.url.length >= 9 && one.url.length <= 300 && urlRule.test(one.url) && siteOf(one.url) !== null && (one.dated === undefined || plainLine(one.dated, formLimits.dated)) && typeof one.read === "string" && dateRule.test(one.read))) return "sources";
  if (typeof value.finished !== "boolean") return "finished";
  const cited = [value.answer, value.why, ...value.assumed, ...value.points.map((one) => (one as { text: string }).text)].flatMap((text) => [...String(text).matchAll(/\[(\d{1,3})\]/g)].map((match) => Number(match[1])));
  if (cited.some((one) => one < 1 || one > (value.sources as Source[]).length)) return "a number with no source";
  if (new Set((value.sources as Source[]).map((one) => one.url)).size !== (value.sources as Source[]).length) return "a source twice";
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > formLimits.bytes) return "too long";
  return null;
}

export type Read = { report: Report } | { problem: string };

export function readAnswer(text: string): Read {
  if (Buffer.byteLength(text, "utf8") > answerMostBytes) return { problem: "too big" };
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\n([\s\S]*)\n```$/.exec(trimmed);
  let parsed: unknown;
  try {
    parsed = JSON.parse(fenced === null ? trimmed : fenced[1]);
  } catch {
    return { problem: "not JSON" };
  }
  const problem = formProblem(parsed);
  return problem === null ? { report: parsed as Report } : { problem };
}

export function sameAddress(one: string, other: string): boolean {
  const plain = (url: string) => {
    try {
      const parsed = new URL(url);
      parsed.hash = "";
      return `${parsed.protocol}//${parsed.hostname.toLowerCase().replace(/^www\./, "")}${parsed.pathname.replace(/\/+$/, "")}${parsed.search}`;
    } catch {
      return url;
    }
  };
  return plain(one) === plain(other);
}

function renumbered(text: string, keep: Map<number, number>, most = Infinity): string {
  const marked = (marker: string) =>
    text.replace(/\[(\d{1,3})\]/g, (all, number: string) => {
      const now = keep.get(Number(number));
      return now === undefined ? marker : `[${now}]`;
    });
  const long = marked("[not opened]");
  return [...long].length <= most ? long : cut(marked("[?]"), most);
}

export const droppedPoint = (count: number) => `${count === 1 ? "One page it named wasn't" : `${count} pages it named weren't`} among the pages it opened, so ${count === 1 ? "it was" : "they were"} left out, and what rested on ${count === 1 ? "it" : "them"} is marked not opened (or [?] where space was short).`;

export function onlyOpened(report: Report, opened: readonly string[]): { report: Report; dropped: number } {
  const keep = new Map<number, number>();
  const sources: Source[] = [];
  report.sources.forEach((source, at) => {
    if (!opened.some((one) => sameAddress(one, source.url))) return;
    sources.push(source);
    keep.set(at + 1, sources.length);
  });
  const dropped = report.sources.length - sources.length;
  if (dropped === 0) return { report, dropped };
  const lower: Record<Sure, Sure> = { high: "medium", medium: "low", low: "low", none: "none" };
  const points = [...report.points.slice(0, formLimits.points - 1).map((point) => ({ ...point, text: renumbered(point.text, keep, formLimits.pointChars) })), { kind: "unchecked" as const, text: droppedPoint(dropped) }];
  const checked: Report = { ...report, answer: renumbered(report.answer, keep, formLimits.answer), why: renumbered(report.why, keep, formLimits.why), assumed: report.assumed.map((text) => renumbered(text, keep, formLimits.assumedChars)), points, sources, sure: lower[report.sure] };
  while (checked.points.length > 1 && Buffer.byteLength(JSON.stringify(checked), "utf8") > formLimits.bytes) checked.points = [...checked.points.slice(0, -2), ...checked.points.slice(-1)];
  return { report: checked, dropped };
}

export function readDays(report: Report, opened: readonly { url: string; read: string }[]): Report {
  return { ...report, sources: report.sources.map((source) => ({ ...source, read: opened.find((one) => sameAddress(one.url, source.url))?.read ?? source.read })) };
}

function cut(text: string, most: number): string {
  const chars = [...text];
  if (chars.length <= most) return text;
  const short = chars.slice(0, most - 1).join("");
  const word = short.lastIndexOf(" ");
  return `${(word > most / 2 ? short.slice(0, word) : short).trimEnd()}…`;
}

export function titleOf(question: string): string {
  const plain = question.replace(/\s+/g, " ").trim().replace(/[.?!]+$/, "");
  const title = plain.charAt(0).toUpperCase() + plain.slice(1);
  return plainLine(cut(title, formLimits.title), formLimits.title) ? cut(title, formLimits.title) : "Research";
}

export function unfinished(question: string, why: string, note: string | null, opened: readonly { url: string; read: string }[]): Report {
  const had = note !== null && plainLine(note, formLimits.answer) && !/\[\d{1,3}\]/.test(note) ? note : null;
  const sources = opened.filter((one) => siteOf(one.url) !== null && one.url.length <= 300 && new RegExp(sourceUrlPattern, "u").test(one.url)).slice(0, formLimits.sources).map((one) => ({ title: siteOf(one.url) as string, url: one.url, read: one.read }));
  return {
    version: 1,
    title: titleOf(question),
    answer: had ?? "I don't know: it stopped before it had an answer.",
    sure: had === null ? "none" : "low",
    why: `It stopped before it finished (${why}), so ${had === null ? "there's no answer yet" : "this is where it had got to, not checked against the rest"}.`,
    assumed: [],
    points: [{ kind: "unchecked", text: had === null ? "Everything: it stopped before it got far enough to say." : "Everything after the point it stopped, the case against its answer included." }, ...(sources.length === 0 ? [] : [{ kind: "found" as const, text: "The sources are the pages it had opened when it stopped. What it read on each isn't kept." }])],
    sources: sources.filter((one, at) => sources.findIndex((other) => sameAddress(other.url, one.url)) === at),
    finished: false,
  };
}

export const notSpokenAnswer = "The research is done, but its answer has something in it I won't read out, like an address, a number or a name. It's in the report on your phone.";

const unspeakable = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b|\b[a-z0-9-]+ dot [a-z]{2,}\b|\bj\.?\s?a\.?\s?r\.?\s?v\.?\s?i\.?\s?s\b/i;

const spacedAddress = /\b[a-z0-9-]+\s+\.\s*[a-z]{2,}\b|\b[a-z0-9-]+\s*(?:[[({<]\s*dot\s*[\])}>]|-dot-|\u00b7)\s*[a-z]{2,}\b/i;

const plainCharacters = /^[\x20-\x7e\u00a3\u20ac\u00b0\u00d7\u2013\u2014\u2018\u2019\u201c\u201d\u2026]*$/u;

const phoneLike = (text: string): boolean => (text.match(/\+?\d[\d\s()./\\\-\u2010-\u2015,:|_]*\d/g) ?? []).some((run) => run.replace(/\D/g, "").length >= 10 && !/^\d{4}-\d{2}-\d{2}$/.test(run));

export const spokenDigits: Record<string, string> = { zero: "0", oh: "0", o: "0", nought: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };
export const spokenRepeats: Record<string, number> = { double: 2, triple: 3, treble: 3 };
export const spokenAfterZero = 5;
const digitWord = Object.keys(spokenDigits).join("|");
const zeroWord = Object.keys(spokenDigits).filter((word) => spokenDigits[word] === "0").join("|");
const repeatWord = Object.keys(spokenRepeats).join("|");
const spokenZeroRun = new RegExp(`\\b(?:${zeroWord})(?:[\\s,.\\-\\u2010-\\u2015]+(?:(?:${repeatWord})[\\s-]+)?(?:${digitWord})\\b){${spokenAfterZero},}`, "i");

const inDigits = (text: string): string =>
  text
    .replace(new RegExp(`\\b(${repeatWord})[\\s-]+(${digitWord})\\b`, "gi"), (_all, times: string, word: string) => spokenDigits[word.toLowerCase()].repeat(spokenRepeats[times.toLowerCase()]))
    .replace(new RegExp(`\\b(${digitWord})\\b`, "gi"), (word: string) => spokenDigits[word.toLowerCase()]);

function unsayable(answer: string): boolean {
  return [answer, speakable(answer)].some((form) => {
    const folded = form.normalize("NFKC");
    return !plainCharacters.test(folded) || unspeakable.test(folded) || spacedAddress.test(folded) || phoneLike(folded) || phoneLike(inDigits(folded)) || spokenZeroRun.test(folded) || /j+[ae]+r+v+[iy]+[sz]/i.test(folded.replace(/[^a-z]/gi, ""));
  });
}

export function spokenAnswer(report: Report): string {
  const answer = report.answer.replace(/\s*\[(?:\d{1,3}|not opened|\?)\]/g, "").replace(/\s+([.,;:!?])/g, "$1").trim();
  if (unsayable(report.answer) || unsayable(answer)) return notSpokenAnswer;
  if (!report.finished) return `It didn't finish, so this is unchecked. From what it read on the web: ${answer} The rest is on your phone.`;
  return `From what it read on the web, ${sureWords[report.sure].toLowerCase()}: ${answer} The full report's on your phone.`;
}
