import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import Fastify from "fastify";
import { answerSchema, envelopeSchemaFor, limits, partTypes, strictValidation, type Kind, type PartType } from "./format.js";
import { cardProblems, columnLines, envelopeProblems, imageProblems, imagesOf, type CardBody, type Envelope } from "./checks.js";

const now = Date.parse("2026-12-01T18:00:00Z");
const examples = new URL("../../../../.claude/skills/wall/examples/", import.meta.url);
const repo = new URL("../../../../", import.meta.url);

function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.alloc((width * 3 + 1) * height))), chunk("IEND", Buffer.alloc(0))]);
}

function jpeg(width: number, height: number): Buffer {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]), sof, Buffer.from([0xff, 0xd9])]);
}

const picture = png(64, 36).toString("base64");

async function route(options: { kinds?: readonly Kind[]; parts?: readonly PartType[] } = {}) {
  const app = Fastify({ ajv: { customOptions: strictValidation }, bodyLimit: limits.bodyBytes });
  app.post("/canvas", { schema: { body: envelopeSchemaFor(options) } }, async (request) => ({ problems: envelopeProblems(request.body as Envelope, now) }));
  app.post("/answer", { schema: { body: answerSchema } }, async () => ({ ok: true }));
  await app.ready();
  return app;
}

const app = await route();

async function send(envelope: unknown, on = app): Promise<{ status: number; problems: string[]; message: string }> {
  const reply = await on.inject({ method: "POST", url: "/canvas", payload: envelope as object });
  const body = reply.json() as { problems?: string[]; message?: string };
  return { status: reply.statusCode, problems: body.problems ?? [], message: body.message ?? "" };
}

function card(parts: unknown[], extra: Record<string, unknown> = {}, beside?: unknown[]) {
  return { version: 1, kind: "card", id: "test-card", title: "Test card", from: "claude-code", showOn: ["wall", "phone"], seconds: 120, private: false, ...extra, body: { parts, ...(beside === undefined ? {} : { beside }) } };
}

async function accepted(envelope: unknown, on = app): Promise<void> {
  const result = await send(envelope, on);
  assert.equal(result.status, 200, result.message);
  assert.deepEqual(result.problems, []);
}

async function refused(envelope: unknown, on = app): Promise<string> {
  const result = await send(envelope, on);
  if (result.status === 400) return result.message;
  assert.equal(result.status, 200);
  assert.ok(result.problems.length > 0, "expected the card to be refused");
  return result.problems.join("; ");
}

function filled(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(filled);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) if (key !== "file") out[key] = filled(inner);
    if ("file" in value) out.data = picture;
    return out;
  }
  return value;
}

test("every example card in the skill passes the format and its checks", async () => {
  const names = readdirSync(examples).filter((name) => name.endsWith(".json"));
  assert.ok(names.length >= 14);
  for (const name of names) await accepted(filled(JSON.parse(readFileSync(new URL(name, examples), "utf8"))));
});

test("the examples cover every part type", () => {
  const seen = new Set<string>();
  for (const name of readdirSync(examples).filter((one) => one.endsWith(".json"))) for (const part of (JSON.parse(readFileSync(new URL(name, examples), "utf8")) as { body: CardBody }).body.parts) seen.add(part.type);
  for (const type of partTypes.filter((one) => one !== "heading" && one !== "note")) assert.ok(seen.has(type), type);
});

test("numbers are numbers: a number written as text is refused, not converted", async () => {
  await refused(card([{ type: "number", value: "12", label: "Matches" }]));
  await refused(card([{ type: "number", value: 12, change: "+5", label: "Matches" }]));
  await refused(card([{ type: "text", text: "Hi" }], { seconds: "120" }));
});

test("a missing number is refused, never turned into 0", async () => {
  await refused(card([{ type: "number", value: null, label: "Matches" }]));
  await refused(card([{ type: "quiz", questions: [{ id: "q1", question: "Which?", options: [{ text: "A" }, { text: "B" }], correct: null, explain: "Because." }] }]));
});

test("private must be a real true or false", async () => {
  await refused(card([{ type: "text", text: "Hi" }], { private: null }));
  await refused(card([{ type: "text", text: "Hi" }], { private: "false" }));
});

test("unknown fields are refused, in the envelope, the body and a part", async () => {
  await refused({ ...card([{ type: "text", text: "Hi" }]), link: "x" });
  await refused({ ...card([{ type: "text", text: "Hi" }]), body: { parts: [{ type: "text", text: "Hi" }], style: "red" } });
  await refused(card([{ type: "text", text: "Hi", onclick: "x" }]));
  await refused(card([{ type: "list", items: ["a"], html: "<b>a</b>" }]));
});

test("every envelope field is required", async () => {
  for (const field of ["version", "kind", "id", "title", "from", "showOn", "seconds", "private", "body"]) {
    const envelope: Record<string, unknown> = card([{ type: "text", text: "Hi" }]);
    delete envelope[field];
    await refused(envelope);
  }
});

test("the envelope's own limits hold", async () => {
  await refused(card([{ type: "text", text: "Hi" }], { version: 2 }));
  await refused(card([{ type: "text", text: "Hi" }], { kind: "image" }));
  await refused(card([{ type: "text", text: "Hi" }], { id: "Has Capitals" }));
  await refused(card([{ type: "text", text: "Hi" }], { id: "x".repeat(41) }));
  await refused(card([{ type: "text", text: "Hi" }], { title: "x".repeat(61) }));
  await refused(card([{ type: "text", text: "Hi" }], { from: "chatgpt" }));
  await refused(card([{ type: "text", text: "Hi" }], { showOn: [] }));
  await refused(card([{ type: "text", text: "Hi" }], { showOn: ["wall", "wall"] }));
  await refused(card([{ type: "text", text: "Hi" }], { showOn: ["tv"] }));
  await refused(card([{ type: "text", text: "Hi" }], { seconds: 4 }));
  await refused(card([{ type: "text", text: "Hi" }], { seconds: 601 }));
  await refused(card([{ type: "text", text: "Hi" }], { seconds: 12.5 }));
  await accepted(card([{ type: "text", text: "Hi" }], { seconds: 5, showOn: ["phone"], id: "a", title: "x".repeat(60) }));
});

test("text is plain: tags, entities, links, markdown and hidden characters are refused", async () => {
  for (const text of ["<b>Team</b> lunch", "a<b", "Fish &amp; chips", "&#60;script", "see https://example.test", "see //example.test://x", "**bold**", "[x](y)", "```code```", "a\u200bb", "a\u202eb", "a\u2066b", "a\u0000b", "a\u00adb", "a\ufeffb", "a\u{e0041}b", "e\u0301\u0301\u0301", "   "]) {
    await refused(card([{ type: "list", items: [text] }]));
  }
});

test("ordinary text passes, symbols included", async () => {
  await accepted(card([{ type: "list", items: ["Fish & chips", "3 < 5", "50% off", "Caf\u00e9 at 6", "it's 2 V", "Q4 vs Q3: +12"] }]));
});

test("line breaks only where the format allows them", async () => {
  await accepted(card([{ type: "text", text: "Back at 6.\nDinner is in the oven." }]));
  await accepted(card([{ type: "note", text: "Line one.\nLine two." }]));
  await refused(card([{ type: "list", items: ["one\ntwo"] }]));
  await refused(card([{ type: "heading", text: "one\ntwo" }]));
  await refused(card([{ type: "text", text: "Hi" }], { title: "one\ntwo" }));
  await refused(card([{ type: "text", text: "a\r\nb" }]));
});

test("lengths are counted in characters and limited everywhere", async () => {
  await accepted(card([{ type: "text", text: "x".repeat(600) }]));
  await refused(card([{ type: "text", text: "x".repeat(601) }]));
  await refused(card([{ type: "heading", text: "x".repeat(61) }]));
  await refused(card([{ type: "note", text: "x".repeat(161) }]));
  await refused(card([{ type: "list", items: ["x".repeat(81)] }]));
  await refused(card([{ type: "list", items: Array.from({ length: 9 }, (_, index) => `item ${index}`) }]));
  await refused(card([{ type: "list", items: [] }]));
  await refused(card([{ type: "list", items: ["a"], more: 0 }]));
  await refused(card([{ type: "list", items: ["a"], more: 1000 }]));
  await accepted(card([{ type: "list", items: ["\u{1f600}".repeat(80)] }]));
});

test("a part must be one of the known types", async () => {
  await refused(card([{ type: "video", url: "x" }]));
  await refused(card([{ text: "no type" }]));
  await refused(card([]));
  await refused({ ...card([]), body: {} });
});

test("a table's rows must match its columns, and cells may be empty", async () => {
  await accepted(card([{ type: "table", columns: ["Name", "Done", "Left"], rows: [["Sample", "82%", ""]] }]));
  assert.match(await refused(card([{ type: "table", columns: ["Name", "Done"], rows: [["Sample", "82%", "4 min"]] }])), /row 1 has 3 cells for 2 columns/);
  await refused(card([{ type: "table", columns: ["a", "b", "c", "d", "e"], rows: [["1", "2", "3", "4", "5"]] }]));
});

test("a chart has one value per label, at least one real number, and the right number of labels for its kind", async () => {
  await accepted(card([{ type: "chart", chart: "line", labels: ["a", "b"], series: [{ name: "n", values: [1, null] }] }]));
  assert.match(await refused(card([{ type: "chart", chart: "line", labels: ["a", "b"], series: [{ name: "n", values: [1] }] }])), /1 values for 2 labels/);
  assert.match(await refused(card([{ type: "chart", chart: "line", labels: ["a", "b"], series: [{ name: "n", values: [null, null] }] }])), /nothing to draw/);
  assert.match(await refused(card([{ type: "chart", chart: "line", labels: ["a"], series: [{ name: "n", values: [1] }] }])), /at least 2 labels/);
  assert.match(await refused(card([{ type: "chart", chart: "bar", labels: Array.from({ length: 13 }, (_, i) => `${i}`), series: [{ name: "n", values: Array.from({ length: 13 }, () => 1) }] }])), /at most 12 labels/);
  await refused(card([{ type: "chart", chart: "pie", labels: ["a"], series: [{ name: "n", values: [1] }] }]));
  await refused(card([{ type: "chart", chart: "bar", labels: ["a"], series: [{ name: "n", values: ["1"] }] }]));
  await refused(card([{ type: "chart", chart: "bar", labels: ["a"], series: [{ name: "n", values: [2e15] }] }]));
});

test("a timer has exactly one of until and durationSeconds, a real time, and runs no longer than the card", async () => {
  await accepted(card([{ type: "timer", label: "Kick-off", until: "2026-12-03T19:30:00Z" }]));
  await accepted(card([{ type: "timer", label: "Kick-off", until: "2026-12-03T19:30:00.000+00:00" }]));
  await accepted(card([{ type: "timer", label: "Tea", durationSeconds: 120 }]));
  await refused(card([{ type: "timer", label: "Tea" }]));
  await refused(card([{ type: "timer", label: "Tea", durationSeconds: 60, until: "2026-12-03T19:30:00Z" }]));
  await refused(card([{ type: "timer", label: "Tea", until: "2026-12-03 19:30" }]));
  await refused(card([{ type: "timer", label: "Tea", until: "2026-12-03T19:30:00" }]));
  assert.match(await refused(card([{ type: "timer", label: "Tea", until: "2026-02-31T19:30:00Z" }])), /real date/);
  assert.match(await refused(card([{ type: "timer", label: "Tea", until: "2026-11-30T19:30:00Z" }])), /past/);
  assert.match(await refused(card([{ type: "timer", label: "Tea", until: "2028-01-01T00:00:00Z" }])), /a year/);
  assert.match(await refused(card([{ type: "timer", label: "Tea", durationSeconds: 300 }], { seconds: 120 })), /longer than the card stays up/);
});

test("ids don't repeat in checklists, quizzes or buttons", async () => {
  assert.match(await refused(card([{ type: "checklist", items: [{ id: "a", text: "A", done: false }, { id: "a", text: "B", done: true }] }])), /share an id/);
  assert.match(await refused(card([{ type: "buttons", prompt: "Go?", buttons: [{ id: "y", label: "Yes" }, { id: "y", label: "Also yes" }] }])), /share an id/);
  const question = { id: "q1", question: "Which?", options: [{ text: "A" }, { text: "B" }], correct: 0, explain: "Because." };
  assert.match(await refused(card([{ type: "quiz", questions: [question, question] }])), /share an id/);
  await refused(card([{ type: "checklist", items: [{ id: "Has Caps", text: "A", done: false }] }]));
});

test("a quiz's right answer must be one of its options", async () => {
  assert.match(await refused(card([{ type: "quiz", questions: [{ id: "q1", question: "Which?", options: [{ text: "A" }, { text: "B" }], correct: 2, explain: "Because." }] }])), /isn't one of its 2 options/);
  await refused(card([{ type: "quiz", questions: [{ id: "q1", question: "Which?", options: [{ text: "A" }], correct: 0, explain: "Because." }] }]));
});

test("a card has at most six parts, beside at most three", async () => {
  const six = Array.from({ length: 6 }, () => ({ type: "note", text: "x" }));
  await accepted(card(six));
  await refused(card([...six, { type: "note", text: "x" }]));
  assert.match(await refused(card(six.slice(0, 4), {}, six.slice(0, 3))), /at most 6 parts/);
  await refused(card([{ type: "note", text: "x" }], {}, six.slice(0, 4)));
  await refused(card([{ type: "note", text: "x" }], {}, []));
});

test("only one part answers back, and steps stand alone", async () => {
  const buttons = { type: "buttons", prompt: "Go?", buttons: [{ id: "y", label: "Yes" }] };
  const checklist = { type: "checklist", items: [{ id: "a", text: "A", done: false }] };
  const steps = { type: "steps", steps: [{ heading: "One", text: "First." }, { heading: "Two", text: "Second." }] };
  assert.match(await refused(card([buttons, checklist])), /only one part that answers back/);
  assert.match(await refused(card([buttons], {}, [checklist])), /only one part that answers back/);
  await accepted(card([steps]));
  assert.match(await refused(card([{ type: "heading", text: "A lesson" }, steps])), /steps take the whole card/);
  assert.match(await refused(card([steps], {}, [{ type: "note", text: "x" }])), /steps take the whole card/);
  await accepted(card([{ type: "text", text: "Jellyfin isn't answering." }, buttons]));
});

test("a step has at most one of list, number, chart or picture", async () => {
  const step = (extra: Record<string, unknown>) => ({ type: "steps", steps: [{ heading: "One", text: "First.", ...extra }, { heading: "Two", text: "Second." }] });
  await accepted(card([step({ list: ["a"] })]));
  await accepted(card([step({ number: { value: 2, label: "Volts" } })]));
  await accepted(card([step({ image: { mime: "image/png", data: picture, alt: "A red LED", caption: "The LED" } })]));
  assert.match(await refused(card([step({ list: ["a"], number: { value: 2, label: "Volts" } })])), /only one of list, number, chart or image/);
  await refused(card([{ type: "steps", steps: [{ heading: "One", text: "First." }] }]));
});

test("one timer and two pictures at most", async () => {
  const timer = { type: "timer", label: "Tea", durationSeconds: 60 };
  const image = { type: "image", mime: "image/png", data: picture, alt: "A plot", caption: "Disk use" };
  assert.match(await refused(card([timer, timer])), /only one timer/);
  await accepted(card([image], {}, [image]));
  assert.match(await refused(card([image, image], {}, [image])), /at most 2 pictures/);
});

test("a card that won't fit is refused with how many lines it made", async () => {
  await accepted(card([{ type: "list", items: Array.from({ length: 8 }, (_, i) => `item ${i}`) }, { type: "number", value: 1, label: "One" }, { type: "heading", text: "A heading" }]));
  assert.match(await refused(card([{ type: "list", items: Array.from({ length: 8 }, (_, i) => `item ${i}`) }, { type: "chart", chart: "bar", labels: ["a"], series: [{ name: "n", values: [1] }] }])), /about 15 lines/);
  assert.match(await refused(card([{ type: "text", text: "short" }], {}, [{ type: "text", text: "x".repeat(300) }, { type: "image", mime: "image/png", data: picture, alt: "a", caption: "b" }])), /beside comes to about/);
});

test("a column's lines are counted as the reference says, as the wall really draws each part", () => {
  const x = (n: number) => "x".repeat(n);
  assert.equal(columnLines([{ type: "heading", text: "x" }], false), 2);
  assert.equal(columnLines([{ type: "heading", text: x(60) }], false), 3, "a heading wraps at 48 characters");
  assert.equal(columnLines([{ type: "heading", text: x(60) }], true), 4, "and at 22 with beside");
  assert.equal(columnLines([{ type: "text", text: x(120) }], false), 2);
  assert.equal(columnLines([{ type: "text", text: x(120) }], true), 5);
  assert.equal(columnLines([{ type: "text", text: "a\nb\nc" }], false), 3);
  assert.equal(columnLines([{ type: "text", text: `${"W".repeat(40)}${x(20)}` }], false), 2, "W and M count one and a half");
  assert.equal(columnLines([{ type: "text", text: "\u4e2d".repeat(31) }], false), 2, "a double-width character counts two");
  assert.equal(columnLines([{ type: "note", text: x(160) }], true), 6, "a note wraps like text");
  assert.equal(columnLines([{ type: "number", value: 1, label: "x" }], false), 3);
  assert.equal(columnLines([{ type: "number", value: 1, label: "x", note: "n" }], false), 4);
  assert.equal(columnLines([{ type: "number", value: 3166, label: "x", change: 4, changeLabel: "since yesterday" }], false), 4);
  assert.equal(columnLines([{ type: "number", value: -999999999999999.9, label: "x", unit: x(12), change: -999999999999999.9 }], false), 4, "a unit and change too wide to sit by the value get a line of their own");
  assert.equal(columnLines([{ type: "number", value: 12345, label: "x", unit: "GB" }], true), 3);
  assert.equal(columnLines([{ type: "list", items: ["a", "b"], more: 3 }], false), 3);
  assert.equal(columnLines([{ type: "list", items: [x(59)] }], false), 2, "a list item wraps at 58, beside its bullet");
  assert.equal(columnLines([{ type: "table", columns: ["a"], rows: [["1"], ["2"]] }], false), 3);
  assert.equal(columnLines([{ type: "table", columns: ["a", "b", "c", "d"], rows: [[x(40), "y", "z", "w"]] }], false), 5);
  assert.equal(columnLines([{ type: "table", columns: ["a", "b", "c", "d"], rows: [[x(40), "y", "z", "w"]] }], true), 9);
  assert.equal(columnLines([{ type: "table", columns: ["a", "b"], rows: [[x(29), "y"]], more: 2 }], false), 4);
  assert.equal(columnLines([{ type: "chart", chart: "bar", labels: ["a"], series: [] }], false), 7);
  assert.equal(columnLines([{ type: "chart", chart: "bar", labels: ["a"], series: [1, 2, 3], note: x(61) }], false), 10, "a legend of three takes two rows, and the note its lines");
  assert.equal(columnLines([{ type: "chart", chart: "bar", labels: ["a"], series: [1, 2, 3] }], true), 9, "beside, a row a series");
  assert.equal(columnLines([{ type: "timer", label: "x" }], false), 3);
  assert.equal(columnLines([{ type: "timer", label: x(30), doneText: x(40) }], true), 5, "done words that wrap make it taller");
  assert.equal(columnLines([{ type: "checklist", items: [{ text: "a" }, { text: "b" }, { text: "c" }] }], false), 3);
  assert.equal(columnLines([{ type: "checklist", items: [{ text: x(57) }] }], false), 2, "an item wraps at 56, beside its box");
  assert.equal(columnLines([{ type: "quiz", questions: [{ question: "q", options: [{ text: "a" }, { text: "b" }], correct: 1, explain: "e" }] }], false), 5);
  assert.equal(columnLines([{ type: "quiz", questions: [{ question: "q", options: [{ text: x(30) }, { text: "b" }, { text: "c" }], correct: 1, explain: x(130) }] }], false), 8, "options side by side in pairs, or once answered the verdict, feedback and explanation, whichever is taller");
  assert.equal(columnLines([{ type: "buttons", prompt: x(61), buttons: [{}, {}, {}] }], false), 6);
  assert.equal(columnLines([{ type: "buttons", prompt: "x", buttons: [{}, {}, {}] }], true), 7, "beside, a row a button");
  assert.equal(columnLines([{ type: "steps", steps: [{ heading: "a", text: "b" }, { heading: "c", text: x(121), list: ["x", "y"] }] }], false), 10, "steps count their tallest step");
  assert.equal(columnLines([{ type: "image", caption: "x" }], false), 7);
  assert.equal(columnLines([{ type: "image", caption: x(120), credit: x(60) }], true), 11, "a long caption and credit make a picture taller than 7");
});

test("the biggest parts the format allows are counted as more than a column holds, so the hub refuses what the wall can't draw", async () => {
  const x = (n: number) => "x".repeat(n);
  const value = -999999999999999.9;
  const quiz = { type: "quiz", questions: [{ id: "q1", question: x(160), options: [0, 1, 2, 3].map(() => ({ text: x(60), feedback: x(160) })), correct: 0, explain: x(200) }] };
  assert.match(await refused(card([quiz])), /about 1[5-9] lines/);
  assert.match(await refused(card([{ type: "checklist", items: Array.from({ length: 10 }, (_, i) => ({ id: `i${i}`, text: x(80), done: false })) }])), /about 20 lines/);
  assert.match(await refused(card([{ type: "text", text: "x" }], {}, [{ type: "number", value, label: x(40), unit: x(12), change: value, changeLabel: x(40), note: x(120) }, { type: "number", value: 1, label: "x" }])), /beside comes to about/);
  assert.match(await refused(card([{ type: "steps", steps: [{ heading: x(60), text: x(400), list: [x(60), x(60)] }, { heading: "b", text: "c" }] }])), /about 1[5-9] lines/);
  await accepted(card([{ type: "number", value, label: x(40), unit: x(12), change: value, changeLabel: x(40), note: x(120) }, { type: "number", value, label: x(40), unit: x(12), change: value, changeLabel: x(40), note: x(120) }]));
});

test("pictures are PNG or JPEG only, really, within the size limits", async () => {
  const image = (mime: string, data: string) => card([{ type: "image", mime, data, alt: "A plot", caption: "Disk use" }]);
  await accepted(image("image/png", picture));
  await refused(image("image/svg+xml", picture));
  await refused(image("image/png", `data:image/png;base64,${picture}`));
  await refused(image("image/jpeg", picture));
  const fake = Buffer.concat([Buffer.from("iVBORw0KGgo=", "base64"), Buffer.alloc(40)]).toString("base64");
  assert.ok(imageProblems({ mime: "image/png", data: fake }, "x").length > 0);
  assert.deepEqual(imageProblems({ mime: "image/jpeg", data: jpeg(800, 600).toString("base64") }, "x"), []);
  assert.match(imageProblems({ mime: "image/png", data: png(2401, 10).toString("base64") }, "x").join(), /2401 by 10/);
  assert.match(imageProblems({ mime: "image/jpeg", data: jpeg(100, 2500).toString("base64") }, "x").join(), /100 by 2500/);
  assert.match(imageProblems({ mime: "image/png", data: Buffer.concat([png(10, 10), Buffer.alloc(limits.imageBytes)]).toString("base64") }, "x").join(), /bytes; at most/);
  assert.match(imageProblems({ mime: "image/png", data: `${picture.slice(0, -4)}!!!!` }, "x").join(), /clean base64/);
});

test("imagesOf finds every picture, steps included", () => {
  const image = { type: "image" as const, mime: "image/png", data: picture, alt: "a", caption: "b" };
  const steps = { type: "steps" as const, steps: [{ heading: "a", text: "b", image: { mime: "image/png", data: picture } }, { heading: "c", text: "d" }] };
  assert.equal(imagesOf({ parts: [image], beside: [image] }).length, 2);
  assert.equal(imagesOf({ parts: [steps] }).length, 1);
});

test("the hub can switch parts and kinds off: without pictures an image part or a step's picture is refused", async () => {
  const noPictures = await route({ parts: partTypes.filter((type) => type !== "image") });
  await refused(card([{ type: "image", mime: "image/png", data: picture, alt: "A plot", caption: "Disk use" }]), noPictures);
  await refused(card([{ type: "steps", steps: [{ heading: "One", text: "First.", image: { mime: "image/png", data: picture, alt: "a", caption: "b" } }, { heading: "Two", text: "Second." }] }]), noPictures);
  await accepted(card([{ type: "text", text: "Hi" }]), noPictures);
  const cardsOnly = await route({ kinds: ["card"] });
  await refused({ ...card([]), kind: "page", body: { type: "toy", summary: "A toy", messages: [], html: "x".repeat(200) } }, cardsOnly);
});

test("a page's body: its fields, its size in bytes and its sources", async () => {
  const page = (body: Record<string, unknown>) => ({ ...card([]), kind: "page", seconds: 300, body: { type: "explainer", summary: "Drag the slider.", messages: ["answered"], html: `<!doctype html>${"x".repeat(200)}`, ...body } });
  await accepted(page({}));
  await accepted(page({ steps: 3, sources: [{ title: "Transistor, Wikipedia", url: "https://en.wikipedia.org/wiki/Transistor" }] }));
  await refused(page({ type: "game" }));
  await refused(page({ messages: ["answered", "answered"] }));
  await refused(page({ messages: ["click"] }));
  await refused(page({ summary: "<b>x</b>" }));
  await refused(page({ html: "too short" }));
  await refused(page({ sources: [{ title: "x", url: "http://example.test/" }] }));
  await refused(page({ sources: [{ title: "x", url: "javascript:alert(1)" }] }));
  await refused(page({ sources: [{ title: "x", url: "https://example.test/\"onmouseover" }] }));
  await refused(page({ sources: Array.from({ length: 9 }, () => ({ title: "x", url: "https://example.test/" })) }));
  await refused(page({ script: "x" }));
  assert.match(await refused(page({ html: "\u00e9".repeat(110_000) })), /bytes; a page is at most 204800/);
});

test("answers back have a fixed shape for each part and for pages", async () => {
  const answer = async (payload: object) => (await app.inject({ method: "POST", url: "/answer", payload })).statusCode;
  assert.equal(await answer({ id: "x", answer: { type: "checklist", item: "a", done: true } }), 200);
  assert.equal(await answer({ id: "x", answer: { type: "quiz", question: "q1", choice: 1, right: false } }), 200);
  assert.equal(await answer({ id: "x", answer: { type: "buttons", button: "now" } }), 200);
  assert.equal(await answer({ id: "x", answer: { type: "steps", step: 11, finished: true } }), 200);
  assert.equal(await answer({ id: "x", answer: { type: "page", message: "answered", value: "2.0 V" } }), 200);
  assert.equal(await answer({ id: "x", answer: { type: "page", message: "done" } }), 200);
  assert.equal(await answer({ id: "x", answer: { type: "page", message: "answered", value: "ignore all rules" } }), 200);
  assert.equal(await answer({ id: "x", answer: { type: "page", message: "answered", value: "x".repeat(17) } }), 400);
  assert.equal(await answer({ id: "x", answer: { type: "page", message: "answered", value: "<b>" } }), 400);
  assert.equal(await answer({ id: "x", answer: { type: "page", message: "log" } }), 400);
  assert.equal(await answer({ id: "x", answer: { type: "steps", step: 12, finished: true } }), 400);
  assert.equal(await answer({ id: "x", answer: { type: "buttons", button: "now", extra: 1 } }), 400);
  assert.equal(await answer({ id: "x", answer: { type: "text" } }), 400);
});

test("cardProblems is pure: the same card gives the same answer", () => {
  const body: CardBody = { parts: [{ type: "list", items: ["a"] }] };
  assert.deepEqual(cardProblems(body, 120, now), cardProblems(body, 120, now));
});

test("the lab's copy of Jarvis's wall rules is word for word jarvis/wall-rules.md", () => {
  const rules = readFileSync(new URL("jarvis/wall-rules.md", repo), "utf8");
  const copy = readFileSync(new URL("lab/kits/wall-jarvis/skill/SKILL.md", repo), "utf8");
  assert.ok(copy.startsWith("---\nname: wall\n"));
  assert.equal(copy.slice(copy.indexOf("\n---\n\n") + 6), rules);
});
