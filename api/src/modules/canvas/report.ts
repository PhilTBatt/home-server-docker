import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from "fastify";
import type { Notification } from "../notify/notifier.js";
import { appLinks } from "../notify/app-links.js";
import { refusals } from "./box.js";
import type { ClaudePages, Page } from "./claude-pages.js";
import { idPattern, limits, linePattern, sourceUrlPattern, type Sender } from "./format.js";
import type { Canvas } from "./store.js";
import { errorLines, type FormatError } from "./words.js";

export const reportVersion = 1;
export const sureLevels = ["high", "medium", "low", "none"] as const;
export const pointKinds = ["found", "considered", "against", "tried", "unchecked", "orders"] as const;
export const reportLimits = { title: limits.titleLength, answer: 400, why: 300, assumed: 4, assumedChars: 200, points: 24, pointChars: 400, sources: limits.mostSources, sourceTitle: 200, dated: 40, bytes: 12_000 } as const;
export const reportSeconds = 600;
export const reportBodyBytes = 32 * 1024;
export const datePattern = "^\\d{4}-\\d\\d-\\d\\d$";

export type Sure = (typeof sureLevels)[number];
export type PointKind = (typeof pointKinds)[number];
export type ReportSource = { title: string; url: string; dated?: string; read: string };
export type Report = { version: 1; title: string; answer: string; sure: Sure; why: string; assumed: string[]; points: { kind: PointKind; text: string }[]; sources: ReportSource[]; finished: boolean };

export const sureWords: Record<Sure, string> = { high: "Sure", medium: "Fairly sure", low: "Not sure", none: "Don't know" };
export const pointHeadings: Record<PointKind, string> = { found: "What I found", considered: "What else I considered", against: "The case against", tried: "What I tried", unchecked: "What I couldn't check", orders: "Pages that gave orders" };
export const unfinishedWords = "Unfinished: this stopped before the research was done, so it's what it had so far.";

type Schema = Record<string, unknown>;
const line = (most: number): Schema => ({ type: "string", minLength: 1, maxLength: most, pattern: linePattern });
const list = (least: number, most: number, items: Schema): Schema => ({ type: "array", minItems: least, maxItems: most, items });
const shape = (required: string[], properties: Record<string, Schema>): Schema => ({ type: "object", additionalProperties: false, required, properties });

export const reportSchema: Schema = shape(["version", "title", "answer", "sure", "why", "assumed", "points", "sources", "finished"], {
  version: { const: reportVersion },
  title: line(reportLimits.title),
  answer: line(reportLimits.answer),
  sure: { enum: [...sureLevels] },
  why: line(reportLimits.why),
  assumed: list(0, reportLimits.assumed, line(reportLimits.assumedChars)),
  points: list(0, reportLimits.points, shape(["kind", "text"], { kind: { enum: [...pointKinds] }, text: line(reportLimits.pointChars) })),
  sources: list(0, reportLimits.sources, shape(["title", "url", "read"], { title: line(reportLimits.sourceTitle), url: { type: "string", minLength: 9, maxLength: 300, pattern: sourceUrlPattern }, dated: line(reportLimits.dated), read: { type: "string", pattern: datePattern } })),
  finished: { type: "boolean" },
});

export const reportPostSchema: Schema = shape(["id", "report"], { id: { type: "string", pattern: idPattern }, report: reportSchema });

const lineRule = new RegExp(linePattern, "u");
const urlRule = new RegExp(sourceUrlPattern, "u");
const dateRule = new RegExp(datePattern);
const londonDays = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const houseEndings = [".home", ".local", ".lan", ".internal", ".arpa", ".localhost", ".ts.net"];
export const reportPingGapMs = 600_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, required: string[], optional: string[] = []): boolean {
  const keys = Object.keys(value);
  return required.every((key) => key in value) && keys.every((key) => required.includes(key) || optional.includes(key));
}

function plainLine(value: unknown, most: number): value is string {
  return typeof value === "string" && value.length >= 1 && [...value].length <= most && lineRule.test(value);
}

export function insideHouse(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === "" || host === "localhost" || !host.includes(".") || /^[0-9.]+$/.test(host) || host.includes(":") || host.startsWith("[") || houseEndings.some((ending) => host.endsWith(ending));
}

function siteOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.username === "" && parsed.password === "" && parsed.port === "" && parsed.hostname !== "" && !insideHouse(parsed.hostname) ? parsed.hostname : null;
  } catch {
    return null;
  }
}

export function reportShapeProblem(value: unknown): string | null {
  if (!isObject(value) || !onlyKeys(value, ["version", "title", "answer", "sure", "why", "assumed", "points", "sources", "finished"])) return "fields";
  if (value.version !== reportVersion) return "version";
  if (!plainLine(value.title, reportLimits.title)) return "title";
  if (!plainLine(value.answer, reportLimits.answer)) return "answer";
  if (typeof value.sure !== "string" || !(sureLevels as readonly string[]).includes(value.sure)) return "sure";
  if (!plainLine(value.why, reportLimits.why)) return "why";
  if (!Array.isArray(value.assumed) || value.assumed.length > reportLimits.assumed || !value.assumed.every((one) => plainLine(one, reportLimits.assumedChars))) return "assumed";
  if (!Array.isArray(value.points) || value.points.length > reportLimits.points || !value.points.every((one) => isObject(one) && onlyKeys(one, ["kind", "text"]) && typeof one.kind === "string" && (pointKinds as readonly string[]).includes(one.kind) && plainLine(one.text, reportLimits.pointChars))) return "points";
  if (!Array.isArray(value.sources) || value.sources.length > reportLimits.sources || !value.sources.every((one) => isObject(one) && onlyKeys(one, ["title", "url", "read"], ["dated"]) && plainLine(one.title, reportLimits.sourceTitle) && typeof one.url === "string" && one.url.length >= 9 && one.url.length <= 300 && urlRule.test(one.url) && siteOf(one.url) !== null && (one.dated === undefined || plainLine(one.dated, reportLimits.dated)) && typeof one.read === "string" && dateRule.test(one.read))) return "sources";
  if (typeof value.finished !== "boolean") return "finished";
  return null;
}

function citedIn(text: string): number[] {
  return [...text.matchAll(/\[(\d{1,3})\]/g)].map((match) => Number(match[1]));
}

export function reportProblems(report: Report, now: number): string[] {
  const out: string[] = [];
  const count = report.sources.length;
  const texts: [string, string][] = [["answer", report.answer], ["why", report.why], ...report.assumed.map((text, at): [string, string] => [`assumed[${at}]`, text]), ...report.points.map((point, at): [string, string] => [`points[${at}]`, point.text])];
  for (const [where, text] of texts)
    for (const cited of citedIn(text)) if (cited < 1 || cited > count) out.push(`${where} cites [${cited}], but there ${count === 1 ? "is 1 source" : `are ${count} sources`}: cite a source by its number in sources, counting from 1`);
  const seen = new Set<string>();
  for (const [at, source] of report.sources.entries()) {
    if (seen.has(source.url)) out.push(`sources[${at}] is the same address as an earlier source: give each page once`);
    seen.add(source.url);
    const read = Date.parse(`${source.read}T00:00:00Z`);
    if (!Number.isFinite(read) || new Date(read).toISOString().slice(0, 10) !== source.read) out.push(`sources[${at}].read must be a real day, like 2026-12-16`);
    else if (source.read > londonDays.format(now)) out.push(`sources[${at}].read is after today: it's the day the page was opened`);
    else if (source.read < "2000-01-01") out.push(`sources[${at}].read is before 2000: it's the day the page was opened`);
  }
  const bytes = Buffer.byteLength(JSON.stringify(report), "utf8");
  if (bytes > reportLimits.bytes) out.push(`the report is ${bytes} bytes, and a report is at most ${reportLimits.bytes}: shorten the points`);
  return out;
}

export function escaped(text: string): string {
  return text.replace(/[&<>"']/g, (one) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[one] as string);
}

export function summaryOf(report: Report): string {
  const lead = report.finished ? "" : "Unfinished: ";
  const text = `${lead}${report.answer}`;
  const chars = [...text];
  if (chars.length <= 140) return text;
  const cut = chars.slice(0, 139).join("");
  const word = cut.lastIndexOf(" ");
  return `${(word > 60 ? cut.slice(0, word) : cut).trimEnd()}…`;
}

const reportStyle = "body{margin:0;font:18px/1.5 system-ui,sans-serif;background:#111;color:#eee}main{max-width:40em;margin:0 auto;padding:16px}h1{font-size:22px;margin:0 0 12px}.answer{font-size:20px}.assumed,.note{color:#bbb}.sure{font-weight:600}details{margin:10px 0;border-top:1px solid #333;padding-top:8px}summary{cursor:pointer;font-weight:600}li{margin:6px 0}";

export function reportHtml(report: Report): string {
  const items = (texts: string[]) => texts.map((text) => `<li>${escaped(text)}</li>`).join("");
  const sections = pointKinds
    .map((kind) => [kind, report.points.filter((point) => point.kind === kind).map((point) => point.text)] as const)
    .filter(([, texts]) => texts.length > 0)
    .map(([kind, texts]) => `<details><summary>${escaped(pointHeadings[kind])} (${texts.length})</summary><ul>${items(texts)}</ul></details>`)
    .join("");
  const sources = report.sources.map((source) => `${source.title}, ${siteOf(source.url) ?? "unknown site"} (${source.dated === undefined ? "no date" : `dated ${source.dated}`}, read ${source.read})`);
  return [
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escaped(report.title)}</title><style>${reportStyle}</style></head><body><main>`,
    `<h1>${escaped(report.title)}</h1>`,
    report.finished ? "" : `<p class="note">${escaped(unfinishedWords)}</p>`,
    ...report.assumed.map((text) => `<p class="assumed">Assuming: ${escaped(text)}</p>`),
    `<p class="answer">${escaped(report.answer)}</p>`,
    `<p><span class="sure">${escaped(sureWords[report.sure])}.</span> ${escaped(report.why)}</p>`,
    sections,
    sources.length === 0 ? "" : `<details><summary>Sources (${sources.length})</summary><ol>${items(sources)}</ol></details>`,
    "</main></body></html>",
  ].join("");
}

export function reportPage(id: string, report: Report, from: Sender): Page {
  const html = reportHtml(report);
  return { version: 1, kind: "page", id, title: report.title, from, showOn: ["phone"], seconds: reportSeconds, private: true, body: { type: "report", summary: summaryOf(report), messages: [], ...(report.sources.length === 0 ? {} : { sources: report.sources.map((source) => ({ title: source.title, url: source.url })) }), html, report } } as Page;
}

export function pingDue(pinged: Map<string, number>, id: string, at: number): boolean {
  for (const [one, when] of pinged) if (at - when >= reportPingGapMs) pinged.delete(one);
  if (pinged.has(id)) return false;
  pinged.set(id, at);
  return true;
}

export const reportReadyPing: Notification = { title: "Your research is ready", message: "Jarvis has finished the research you asked for. It's in Pages, under From Claude.", tags: "mag", click: appLinks.claudePages };

export const reportStoppedPing: Notification = { title: "Your research stopped early", message: "Jarvis's research didn't finish, so what it had so far is in Pages, under From Claude, marked unfinished.", tags: "mag", click: appLinks.claudePages };

export const reportsOff = { error: "Research reports go in Pages from Claude, which are switched off: set CANVAS_PAGES to on in api/.env, with CANVAS on and WALL_TOKEN set" };
export const reportsFromSenders = { error: "Research reports come from Claude Code with the hub's token, or from Jarvis with his own" };
export const reportLocked = { error: "The hub is locked down, so it takes no report from Jarvis until Phil undoes it from his phone" };
export const reportPrivateInGuest = { error: "Research reports are private, so none is taken while the hub is in guest mode" };
export const tooManyReports = { error: "At most 10 cards, pages and reports a minute from each sender: wait a minute and send it again" };
export const reportNotSaved = { error: "The report couldn't be saved in api/data/canvas/pages: check the folder is there and the API may write to it" };
export const reportsUnreadable = { error: "The pages in api/data/canvas/pages couldn't be read, so the report wasn't saved: check the folder's owner and mode" };
export const reportIdIsAPage = { error: "That id is already a page's from the same sender, and a report never replaces a page: send it with another id" };

export type ReportWiring = { store: ClaudePages; pinged: Map<string, number>; locked?: () => boolean; ping?: (notification: Notification) => Promise<void> };
type ReportContext = { request: FastifyRequest; reply: FastifyReply; sender: Sender; log: FastifyBaseLogger; canvas: Canvas; wiring: ReportWiring; guest: () => boolean; now: () => number };

function formatErrors(request: FastifyRequest): FormatError[] | undefined {
  const failed = request.validationError as (Error & { validation?: FormatError[] }) | undefined;
  return failed?.validation;
}

export async function takeReport(context: ReportContext) {
  const { request, reply, sender, log, canvas, wiring } = context;
  const refuse = (code: number, error: { error: string } & Record<string, unknown>, why: string) => {
    log.info({ canvas: { refused: why, from: sender, report: true } }, "a research report wasn't taken");
    return reply.code(code).send(error);
  };
  if (sender === "jarvis" && wiring.locked?.() === true) return refuse(423, reportLocked, "report from jarvis in lockdown");
  if (request.validationError !== undefined) return refuse(400, { error: "That report doesn't fit the form", problems: errorLines(formatErrors(request)) }, "format");
  const { id, report } = request.body as { id: string; report: Report };
  const at = context.now();
  const shapeWrong = reportShapeProblem(report);
  if (shapeWrong !== null) return refuse(400, { error: "That report doesn't fit the form", problems: [`${shapeWrong} doesn't fit the form`] }, "shape");
  const problems = reportProblems(report, at);
  if (problems.length > 0) return refuse(400, { error: "That report doesn't fit the form", problems }, "checks");
  const page = reportPage(id, report, sender);
  if (refusals(page.body.html).length > 0) return refuse(400, { error: "That report couldn't be laid out safely" }, "markup");
  if (context.guest()) return refuse(403, reportPrivateInGuest, "guest mode");
  if (!canvas.turn(sender, at)) return refuse(429, tooManyReports, "too many");
  const put = await wiring.store.put(page, at);
  if ("refused" in put) return put.refused === "unreadable" ? refuse(503, reportsUnreadable, "unreadable") : put.refused === "other kind" ? refuse(409, reportIdIsAPage, "id is a page") : refuse(500, reportNotSaved, "not saved");
  log.info({ canvas: { from: sender, report: { points: report.points.length, sources: report.sources.length, sure: report.sure, finished: report.finished }, bytes: Buffer.byteLength(page.body.html, "utf8"), replaced: put.replaced, dropped: put.dropped } }, "a research report went into the drafts");
  if (sender === "jarvis" && wiring.ping !== undefined && pingDue(wiring.pinged, id, at)) {
    const ping = wiring.ping;
    void (async () => ping(report.finished ? reportReadyPing : reportStoppedPing))().catch(() => log.info({ canvas: { ping: "failed" } }, "the phone wasn't told a research report is ready"));
  }
  return { saved: { phone: true }, id, draft: { days: 7 } };
}
