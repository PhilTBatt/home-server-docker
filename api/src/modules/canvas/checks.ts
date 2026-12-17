import { answeringParts, limits, type PartType } from "./format.js";

export type Part = { type: PartType } & Record<string, unknown>;
export type CardBody = { parts: Part[]; beside?: Part[] };
export type PageBody = { type: string; summary: string; messages: string[]; steps?: number; sources?: { title: string; url: string }[]; html: string; report?: unknown };
export type Envelope = { version: 1; kind: "card" | "page"; id: string; title: string; from: "jarvis" | "claude-code"; showOn: ("wall" | "phone")[]; seconds: number; private: boolean; body: CardBody | PageBody };

const answering = new Set<string>(answeringParts);

function repeats(ids: string[]): boolean {
  return new Set(ids).size !== ids.length;
}

const doubleWide = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{1F000}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u;

export function widthOf(text: string): number {
  return [...text].reduce((sum, char) => sum + (doubleWide.test(char) ? 2 : char === "W" || char === "M" ? 1.5 : 1), 0);
}

function textLines(text: string, chars: number): number {
  return text.split("\n").reduce((sum, piece) => sum + Math.max(1, Math.ceil(widthOf(piece) / chars)), 0);
}

function wordsOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function someLines(value: unknown, chars: number): number {
  return typeof value === "string" ? textLines(value, chars) : 0;
}

function bigLines(value: unknown, chars: number): number {
  return 1 + textLines(wordsOf(value), Math.floor((chars * 4) / 5));
}

function numberChars(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const plain = String(Math.abs(value));
  if (plain.includes("e")) return String(value).length;
  const [whole = "", fraction] = plain.split(".");
  return (value < 0 ? 1 : 0) + whole.length + Math.floor((whole.length - 1) / 3) + (fraction === undefined ? 0 : fraction.length + 1);
}

function numberLines(part: Record<string, unknown>, chars: number): number {
  const besides = (typeof part.unit === "string" ? [...part.unit].length : 0) + (typeof part.change === "number" ? numberChars(Math.abs(part.change)) + 1 : 0) + (part.trend === undefined && typeof part.change !== "number" ? 0 : 2);
  const ownRow = besides > 0 && 2 * numberChars(part.value) + besides > chars ? 1 : 0;
  return 2 + ownRow + textLines(wordsOf(part.label), chars) + someLines(part.changeLabel, chars) + someLines(part.note, chars);
}

function chartLines(part: Record<string, unknown>, chars: number): number {
  const series = Array.isArray(part.series) ? part.series.length : 0;
  const legend = series < 2 ? 0 : chars >= limits.lineChars ? Math.ceil(series / 2) : series;
  return 7 + Math.max(0, legend - 1) + someLines(part.note, chars);
}

function imageLines(part: Record<string, unknown>, chars: number): number {
  return Math.max(7, 3 + textLines(wordsOf(part.caption), chars) + someLines(part.credit, chars));
}

function quizLines(question: Record<string, unknown>, chars: number): number {
  const options = (Array.isArray(question.options) ? question.options : []) as Record<string, unknown>[];
  const width = Math.floor(chars / 2) - 3;
  const pairs = options.reduce<number>((sum, option, at) => (at % 2 === 1 ? sum : sum + 1 + Math.max(textLines(wordsOf(option.text), width), textLines(wordsOf(options[at + 1]?.text ?? ""), width))), 0);
  const correct = typeof question.correct === "number" ? question.correct : 0;
  const right = wordsOf(options[correct]?.text);
  const verdict = Math.max(0, ...options.map((option, at) => textLines(at === correct ? `${right} is right` : `${wordsOf(option.text)} isn't it: the answer is ${right}`, chars)));
  const feedback = Math.max(0, ...options.map((option) => someLines(option.feedback, chars)));
  return 2 + textLines(wordsOf(question.question), chars) + Math.max(pairs, verdict + feedback + textLines(wordsOf(question.explain), chars));
}

function stepLines(step: Record<string, unknown>, chars: number): number {
  const extra = Array.isArray(step.list) ? step.list.reduce<number>((sum, item) => sum + textLines(wordsOf(item), chars - 2), 0) : typeof step.number === "object" && step.number !== null ? numberLines(step.number as Record<string, unknown>, chars) : typeof step.chart === "object" && step.chart !== null ? chartLines(step.chart as Record<string, unknown>, chars) : typeof step.image === "object" && step.image !== null ? imageLines(step.image as Record<string, unknown>, chars) : 0;
  return 1 + bigLines(step.heading, chars) + textLines(wordsOf(step.text), chars) + extra + 2;
}

export function linesOf(part: Part, chars: number): number {
  const field = (name: string): unknown => part[name];
  const items = (name: string): unknown[] => (Array.isArray(field(name)) ? (field(name) as unknown[]) : []);
  const more = field("more") === undefined ? 0 : 1;
  switch (part.type) {
    case "heading":
      return bigLines(field("text"), chars);
    case "text":
    case "note":
      return textLines(wordsOf(field("text")), chars);
    case "number":
      return numberLines(part, chars);
    case "list":
      return items("items").reduce<number>((sum, item) => sum + textLines(wordsOf(item), chars - 2), 0) + more;
    case "table": {
      const columns = items("columns");
      const width = Math.max(4, Math.floor(chars / Math.max(1, columns.length)) - 2);
      const tall = (cells: unknown[]): number => Math.max(1, ...cells.map((cell) => textLines(wordsOf(cell), width)));
      return tall(columns) + items("rows").reduce<number>((sum, row) => sum + tall(Array.isArray(row) ? row : []), 0) + more;
    }
    case "chart":
      return chartLines(part, chars);
    case "timer":
      return textLines(wordsOf(field("label")), chars) + Math.max(2, bigLines(typeof field("doneText") === "string" ? field("doneText") : "Time's up", chars));
    case "checklist":
      return items("items").reduce<number>((sum, item) => sum + textLines(wordsOf((item as Record<string, unknown>)?.text), chars - 4), 0) + more;
    case "quiz":
      return Math.max(0, ...items("questions").map((question) => quizLines(question as Record<string, unknown>, chars)));
    case "buttons": {
      const count = items("buttons").length;
      return textLines(wordsOf(field("prompt")), chars) + 2 * (chars >= limits.lineChars ? Math.ceil(count / 2) : count);
    }
    case "steps":
      return Math.max(0, ...items("steps").map((step) => stepLines(step as Record<string, unknown>, chars)));
    case "image":
      return imageLines(part, chars);
  }
}

export function columnLines(parts: Part[], beside: boolean): number {
  const chars = beside ? limits.besideLineChars : limits.lineChars;
  return parts.reduce((sum, part) => sum + linesOf(part, chars), 0);
}

function chartProblem(chart: Record<string, unknown>, where: string): string | null {
  const labels = chart.labels as unknown[];
  const series = chart.series as { name: string; values: unknown[] }[];
  if (chart.chart === "line" && labels.length < 2) return `${where}: a line chart needs at least 2 labels`;
  if (chart.chart === "bar" && labels.length > 12) return `${where}: a bar chart has at most 12 labels`;
  for (const [index, one] of series.entries()) if (one.values.length !== labels.length) return `${where}: series ${index + 1} has ${one.values.length} values for ${labels.length} labels; give one value (or null) per label`;
  if (!series.some((one) => one.values.some((value) => typeof value === "number"))) return `${where}: every value is null, so there's nothing to draw`;
  return null;
}

function realTime(value: string, now: number): string | null {
  const at = Date.parse(value);
  const [year, month, day, hour, minute] = (/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(value) ?? []).slice(1).map(Number);
  const calendar = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 0));
  if (!Number.isFinite(at) || calendar.getUTCDate() !== day || calendar.getUTCMonth() + 1 !== month || (hour ?? 99) > 23 || (minute ?? 99) > 59) return "isn't a real date and time";
  if (at < now - 60_000) return "is in the past";
  if (at > now + 366 * 24 * 3_600_000) return "is more than a year away";
  return null;
}

export function partProblems(part: Part, where: string, seconds: number, now: number): string[] {
  const out: string[] = [];
  const value = (name: string): unknown => part[name];
  if (part.type === "table") {
    const columns = (value("columns") as unknown[]).length;
    for (const [index, row] of (value("rows") as unknown[][]).entries()) if (row.length !== columns) out.push(`${where}: row ${index + 1} has ${row.length} cells for ${columns} columns`);
  }
  if (part.type === "chart") {
    const problem = chartProblem(part, where);
    if (problem !== null) out.push(problem);
  }
  if (part.type === "timer") {
    const until = value("until");
    if (typeof until === "string") {
      const problem = realTime(until, now);
      if (problem !== null) out.push(`${where}: until ${problem}`);
    }
    const duration = value("durationSeconds");
    if (typeof duration === "number" && duration > seconds) out.push(`${where}: durationSeconds (${duration}) is longer than the card stays up (seconds, ${seconds})`);
  }
  if (part.type === "checklist" && repeats((value("items") as { id: string }[]).map((item) => item.id))) out.push(`${where}: two checklist items share an id`);
  if (part.type === "buttons" && repeats((value("buttons") as { id: string }[]).map((button) => button.id))) out.push(`${where}: two buttons share an id`);
  if (part.type === "quiz") {
    const questions = value("questions") as { id: string; options: unknown[]; correct: number }[];
    if (repeats(questions.map((question) => question.id))) out.push(`${where}: two questions share an id`);
    for (const question of questions) if (question.correct >= question.options.length) out.push(`${where}: question ${question.id}'s correct answer (${question.correct}) isn't one of its ${question.options.length} options, counting from 0`);
  }
  if (part.type === "steps") {
    for (const [index, step] of (value("steps") as Record<string, unknown>[]).entries()) {
      const extras = ["list", "number", "chart", "image"].filter((name) => step[name] !== undefined);
      if (extras.length > 1) out.push(`${where}: step ${index + 1} has ${extras.join(" and ")}; a step can have only one of list, number, chart or image`);
      if (step.chart !== undefined) {
        const problem = chartProblem(step.chart as Record<string, unknown>, `${where}, step ${index + 1}`);
        if (problem !== null) out.push(problem);
      }
    }
  }
  return out;
}

export function cardProblems(body: CardBody, seconds: number, now: number): string[] {
  const out: string[] = [];
  const all = [...body.parts, ...(body.beside ?? [])];
  if (all.length > limits.mostParts) out.push(`a card has at most ${limits.mostParts} parts, beside included; this one has ${all.length}`);
  const answeringCount = all.filter((part) => answering.has(part.type)).length;
  if (answeringCount > 1) out.push("a card can have only one part that answers back (checklist, quiz, buttons or steps)");
  if (all.some((part) => part.type === "steps") && all.length > 1) out.push("steps take the whole card: send them as the only part, with nothing beside");
  if (all.filter((part) => part.type === "timer").length > 1) out.push("a card can have only one timer");
  const images = all.filter((part) => part.type === "image").length + all.filter((part) => part.type === "steps").flatMap((part) => part.steps as Record<string, unknown>[]).filter((step) => step.image !== undefined).length;
  if (images > limits.mostImages) out.push(`a card can have at most ${limits.mostImages} pictures`);
  for (const [index, part] of body.parts.entries()) out.push(...partProblems(part, `parts[${index}] (${part.type})`, seconds, now));
  for (const [index, part] of (body.beside ?? []).entries()) out.push(...partProblems(part, `beside[${index}] (${part.type})`, seconds, now));
  const beside = body.beside !== undefined;
  const left = columnLines(body.parts, beside);
  const right = beside ? columnLines(body.beside ?? [], true) : 0;
  if (left > limits.mostLines) out.push(`too much for one card: the parts come to about ${left} lines${beside ? " in the left column" : ""}, and a card holds ${limits.mostLines}; trim it, set more, or split it across cards`);
  if (right > limits.mostLines) out.push(`too much for one card: beside comes to about ${right} lines, and a column holds ${limits.mostLines}; trim it or split it across cards`);
  return out;
}

export function pageProblems(body: PageBody): string[] {
  const out: string[] = [];
  const bytes = Buffer.byteLength(body.html, "utf8");
  if (bytes > limits.pageBytes) out.push(`html is ${bytes} bytes; a page is at most ${limits.pageBytes}`);
  return out;
}

export function envelopeProblems(envelope: Envelope, now: number): string[] {
  if (envelope.kind !== "card") return pageProblems(envelope.body as PageBody);
  const body = envelope.body as CardBody;
  const out = cardProblems(body, envelope.seconds, now);
  for (const one of imagesOf(body)) out.push(...imageProblems(one.image, one.where));
  return out;
}

export type ImageFacts = { mime: "image/png" | "image/jpeg"; width: number; height: number; bytes: number };

export function pngFacts(bytes: Buffer): ImageFacts | null {
  if (bytes.length < 33 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(4) !== 0x0d0a1a0a || bytes.toString("latin1", 12, 16) !== "IHDR") return null;
  return { mime: "image/png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes: bytes.length };
}

export function jpegFacts(bytes: Buffer): ImageFacts | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] as number;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = bytes.readUInt16BE(at + 2);
    if (length < 2) return null;
    const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (sof) {
      if (at + 9 > bytes.length) return null;
      return { mime: "image/jpeg", height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7), bytes: bytes.length };
    }
    at += 2 + length;
  }
  return null;
}

export function imageProblems(image: { mime: string; data: string }, where: string): string[] {
  const bytes = Buffer.from(image.data, "base64");
  if (bytes.toString("base64").replace(/=+$/, "") !== image.data.replace(/=+$/, "")) return [`${where}: data isn't clean base64`];
  if (bytes.length > limits.imageBytes) return [`${where}: the picture is ${bytes.length} bytes; at most ${limits.imageBytes}`];
  const facts = image.mime === "image/png" ? pngFacts(bytes) : jpegFacts(bytes);
  if (facts === null) return [`${where}: the bytes aren't a ${image.mime === "image/png" ? "PNG" : "JPEG"}, so it isn't the picture it says it is`];
  if (facts.width < 1 || facts.height < 1 || facts.width > limits.imageSide || facts.height > limits.imageSide) return [`${where}: the picture is ${facts.width} by ${facts.height}; each side is at most ${limits.imageSide}`];
  return [];
}

export function imagesOf(body: CardBody): { image: { mime: string; data: string }; where: string }[] {
  const out: { image: { mime: string; data: string }; where: string }[] = [];
  const look = (parts: Part[], name: string): void => {
    for (const [index, part] of parts.entries()) {
      if (part.type === "image") out.push({ image: part as unknown as { mime: string; data: string }, where: `${name}[${index}] (image)` });
      if (part.type === "steps") for (const [step, one] of (part.steps as Record<string, unknown>[]).entries()) if (one.image !== undefined) out.push({ image: one.image as { mime: string; data: string }, where: `${name}[${index}], step ${step + 1}` });
    }
  };
  look(body.parts, "parts");
  look(body.beside ?? [], "beside");
  return out;
}
