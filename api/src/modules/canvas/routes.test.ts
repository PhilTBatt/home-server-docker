import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { buildApp } from "../../app.js";
import { readConfig, type Config } from "../../config.js";
import type { Modes } from "../modes/modes.js";
import { createJarvisDesk, type JarvisDesk } from "../wall/jarvis.js";
import { pageByCardOnly } from "../wall/routes.js";
import { answerSchema } from "./format.js";
import { answerBodySchema, answerReaders, answersFromScreens, canvasOff, canvasPrivate, cardParts, jarvisIsJarvis, jarvisNeedsToken, jarvisReadsOwn, noSuchCard, notOnWall, pagesOff, phoneOnly, picturesOff, privateInGuest, sendersOnly, tooMany, wallCardsOff } from "./routes.js";
import { answerProblem, createCanvas, mostAnswers, mostCards, mostPerMinute, phoneKeptMs, type Card } from "./store.js";
import { errorLine, errorLines, pathOf } from "./words.js";
import { guestDesk, privateShowing } from "./guest.js";

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"];
const wallToken = "test-wall-token-0123456789abcdef0123";
const jarvisToken = "test-jarvis-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", JARVIS_API_TOKEN: jarvisToken };
const on = { CANVAS: "on", WALL_PREACT: "on" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const jarvis = { authorization: `Bearer ${jarvisToken}` };
const wall = { authorization: `Bearer ${wallToken}` };
const login = { hub_token: "test-token-0123456789abcdef0123456789" };
const examples = new URL("../../../../.claude/skills/wall/examples/", import.meta.url);

type Mode = "normal" | "guest";

function modesAt(mode: { now: Mode }): Modes {
  return { view: () => ({ mode: mode.now, since: "2026-12-01T09:00:00.000Z", until: null, by: "phone", held: 0 }) } as unknown as Modes;
}

async function built(settings: Record<string, string> = on, more: { mode?: { now: Mode }; desk?: JarvisDesk; logger?: { write: (line: string) => void } } = {}) {
  const config: Config = readConfig({ ...env, ...(more.mode === undefined ? {} : { MODES: "on" }), ...settings });
  return buildApp({ logger: more.logger === undefined ? false : ({ stream: more.logger } as never), config, modes: more.mode === undefined ? undefined : modesAt(more.mode), jarvisDesk: more.desk });
}

function card(fields: Record<string, unknown> = {}, parts: unknown[] = [{ type: "list", items: ["Milk", "Bread"] }], beside?: unknown[]): Record<string, unknown> {
  return { version: 1, kind: "card", id: "shopping-list", title: "Shopping list", from: "claude-code", showOn: ["wall", "phone"], seconds: 120, private: false, ...fields, body: { parts, ...(beside === undefined ? {} : { beside }) } };
}

const checklist = [{ type: "checklist", items: [{ id: "keys", text: "House keys", done: false }, { id: "water", text: "Water bottle", done: true }] }];
const quiz = [{ type: "quiz", questions: [{ id: "q1", question: "How many bits are in a byte?", options: [{ text: "4" }, { text: "8" }, { text: "16" }], correct: 1, explain: "A byte is 8 bits." }] }];
const steps = [{ type: "steps", steps: [{ heading: "One", text: "First" }, { heading: "Two", text: "Second" }, { heading: "Three", text: "Third" }] }];
const buttons = [{ type: "buttons", prompt: "Now or later?", buttons: [{ id: "now", label: "Now" }, { id: "later", label: "Later" }] }];

test("CANVAS and MCP_CANVAS are off unless on, aren't switch chores, MCP_CANVAS needs CANVAS, and anything else is refused", () => {
  assert.ok(!("canvas" in readConfig(env)), "left out, the config is as it was");
  assert.ok(!("canvas" in readConfig({ ...env, CANVAS: "off", MCP_CANVAS: "off" })));
  assert.deepEqual(readConfig({ ...env, CANVAS: "on" }).canvas, { on: true });
  assert.deepEqual(readConfig({ ...env, CANVAS: "on", MCP_CANVAS: "on" }).canvas, { on: true });
  assert.equal(Object.keys(readConfig({ ...env, CANVAS: "on" }).features).length, 23);
  for (const extra of [{ MCP_CANVAS: "on" }, { CANVAS: "off", MCP_CANVAS: "on" }]) assert.throws(() => readConfig({ ...env, ...extra }), { message: "Settings in api/.env with a value that isn't allowed: MCP_CANVAS (on needs CANVAS=on too)" }, JSON.stringify(extra));
  for (const value of ["yes", "On", "1"]) {
    assert.throws(() => readConfig({ ...env, CANVAS: value }), { message: "Settings in api/.env with a value that isn't allowed: CANVAS (off or on)" }, value);
    assert.throws(() => readConfig({ ...env, CANVAS: "on", MCP_CANVAS: value }), { message: "Settings in api/.env with a value that isn't allowed: MCP_CANVAS (off or on)" }, value);
  }
});

test("with CANVAS off every /canvas route and GET /wall/canvas is a 404 saying how to switch it on, the wall's token reaches neither, and the lists are as they were", async () => {
  const desk = createJarvisDesk();
  const app = await built({ WALL_PREACT: "on" }, { desk });
  for (const [method, url, payload] of [["POST", "/canvas", card()], ["GET", "/canvas", undefined], ["POST", "/canvas/answer", { from: "claude-code", id: "shopping-list", answer: { type: "buttons", button: "now" } }], ["GET", "/canvas/answers", undefined], ["GET", "/wall/canvas", undefined]] as const) {
    const reply = await app.inject({ method, url, headers: hub, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, canvasOff], `${method} ${url}`);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).statusCode, 401, "not a wall read while it's off");
  assert.equal((await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: { from: "claude-code", id: "x", answer: { type: "buttons", button: "now" } } })).statusCode, 401);
  const features = (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json();
  assert.ok(!("canvas" in features));
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "canvas"));
  const { cardOnlyPages, wallPages } = await import("../wall/pages.js");
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", headers: wall })).json().details as { pages: { id: string }[] };
  assert.deepEqual(map.pages.map((page) => page.id), wallPages.map((page) => page.id).filter((id) => id !== "built" && !cardOnlyPages.includes(id)), "the map of maps lists the pages it listed before, with no tile for a page only a card opens");
  assert.equal(desk.view(Date.now()).page, null, "nothing opened");
  const onApp = await built();
  assert.equal((await onApp.inject({ method: "GET", url: "/system/features", headers: hub })).json().canvas, true, "on, the app learns it from the features list");
});

test("the card page is never listed, opened by name, swiped to or put in a slideshow: only a card opens it, and it has no words", async () => {
  const app = await built({ ...on, WALL_PAGE_SETS: "on" });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages as { id: string }[];
  assert.ok(!listed.some((page) => page.id === "canvas"));
  for (const by of ["words", "jarvis", "wand"]) {
    const reply = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "canvas", by } });
    assert.deepEqual([reply.statusCode, reply.json()], [409, pageByCardOnly], by);
  }
  assert.equal((await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { pages: ["canvas"], by: "claude" } })).statusCode, 409);
  const { wallPages, openOnlyPages, wordsNow } = await import("../wall/pages.js");
  const page = wallPages.find((one) => one.id === "canvas");
  assert.deepEqual(page, { id: "canvas", title: "From Claude", say: [] });
  assert.ok(openOnlyPages.includes("canvas"));
  assert.deepEqual(wordsNow([page as never], () => false), [page]);
  const { pageMap } = await import("../wall/page-map.js");
  assert.equal(pageMap([page as never], ["canvas"], [], false).pages[0]?.say, null, "the map of maps copes with a page with no words");
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", headers: wall })).json().details as { pages: { id: string }[] };
  assert.ok(map.pages.length > 0 && !map.pages.some((page) => page.id === "canvas"), "on, the map of maps still has no tile for it: no words open it, so it isn't a card on the main page either");
});

test("POST /canvas takes the hub's token as Claude Code and Jarvis's as Jarvis, never a login or the wall's token, and from must be the caller", async () => {
  const app = await built();
  const sent = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card() });
  assert.deepEqual([sent.statusCode, sent.json()], [200, { shown: { wall: true, phone: true }, id: "shopping-list", seconds: 120 }]);
  const his = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "jarvis", showOn: ["phone"] }) });
  assert.deepEqual([his.statusCode, his.json()], [200, { shown: { wall: false, phone: true }, id: "shopping-list", seconds: 120 }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas", cookies: login, payload: card() })).json(), sendersOnly);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", cookies: login, payload: card() })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: wall, payload: card() })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", payload: card() })).statusCode, 401);
  const posing = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ from: "jarvis" }) });
  assert.deepEqual([posing.statusCode, posing.json()], [403, jarvisNeedsToken]);
  const other = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "claude-code" }) });
  assert.deepEqual([other.statusCode, other.json()], [403, jarvisIsJarvis]);
  const without = await built({ ...on, JARVIS_API_TOKEN: "" });
  assert.deepEqual((await without.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ from: "jarvis" }) })).json(), jarvisNeedsToken, "Jarvis on the hub's token is told he needs his own");
});

test("a card that doesn't fit is refused in plain words, one short line each naming the field and the rule, never with the value", async () => {
  const app = await built();
  const refused = async (payload: unknown) => {
    const reply = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: payload as object });
    assert.equal(reply.statusCode, 400, JSON.stringify(payload).slice(0, 200));
    return reply.json() as { error: string; problems?: string[] };
  };
  const tagged = await refused(card({}, [{ type: "list", items: ["Milk", "Bread", "<b>Eggs</b>"] }]));
  assert.deepEqual(tagged, { error: "That card doesn't fit the format", problems: ["parts[0].items[2] must be plain text on one line: no tags, entities, markdown, links or hidden characters, and no line breaks"] });
  const extra = await refused(card({}, [{ type: "text", text: "Hello" }, { type: "note", text: "From the hub", url: "nope" }]));
  assert.deepEqual(extra.problems, ["parts[1] has a field the format doesn't have: url"]);
  const odd = await refused(card({}, [{ type: "text", text: "Hello", "<img src=x>": 1 }]));
  assert.deepEqual(odd.problems, ["parts[0] has a field the format doesn't have"]);
  assert.deepEqual((await refused(card({ seconds: "120" }))).problems, ["seconds must be a whole number"]);
  assert.deepEqual((await refused(card({ seconds: 4 }))).problems, ["seconds must be at least 5"]);
  assert.deepEqual((await refused(card({ id: "Shopping List" }))).problems, ["id must be 1 to 40 lowercase letters, digits and dashes"]);
  assert.deepEqual((await refused(card({ showOn: ["tv"] }))).problems, ["showOn[0] must be one of: wall, phone"]);
  assert.deepEqual((await refused({ ...card(), title: undefined })).problems, ["the card is missing title"]);
  assert.deepEqual((await refused(card({}, [{ type: "timer", label: "Tea", until: "2027-01-15T20:00:00Z", durationSeconds: 60 }]))).problems, ["parts[0] needs exactly one of until or durationSeconds"]);
  assert.deepEqual((await refused(card({}, [{ type: "table", columns: ["A", "B"], rows: [["1"]] }]))).problems, ["parts[0] (table): row 1 has 1 cells for 2 columns"]);
  const secret = "Secret words that must never come back";
  for (const payload of [card({ title: `${secret}\u202e` }), card({}, [{ type: "text", text: `${secret} [x](y)` }]), card({}, [{ type: "list", items: [`${secret}://`] }])]) {
    const body = await refused(payload);
    assert.ok(!JSON.stringify(body).includes("Secret words"), JSON.stringify(body));
  }
  assert.deepEqual(await refused(card({ kind: "page" })), pagesOff);
  assert.deepEqual(await refused(card({}, [{ type: "image", mime: "image/png", data: "iVBORw0KGgoAAAANSUhEUg==", alt: "A picture", caption: "A picture" }])), picturesOff);
  assert.deepEqual(await refused(card({}, [{ type: "steps", steps: [{ heading: "One", text: "First", image: { mime: "image/png", data: "iVBORw0KGgoAAAANSUhEUg==", alt: "A", caption: "B" } }, { heading: "Two", text: "Second" }] }])), picturesOff);
  assert.deepEqual(await refused(card({}, [{ type: "text", text: "Hi" }], [{ type: "image", mime: "image/png", file: "a.png", alt: "A", caption: "B" }])), picturesOff);
});

test("the words for the format's rules name the path without the envelope's body, and skip the schema's plumbing", () => {
  assert.equal(pathOf("/body/parts/0/items/2"), "parts[0].items[2]");
  assert.equal(pathOf("/title"), "title");
  assert.equal(pathOf("/body"), "body");
  assert.equal(pathOf(""), "");
  assert.equal(errorLine({ keyword: "if", instancePath: "/body/parts/0", schemaPath: "#/allOf/0/if", params: {} }), null);
  assert.equal(errorLine({ keyword: "required", instancePath: "/body/parts/0", schemaPath: "#/oneOf/0/required", params: { missingProperty: "until" } }), null);
  assert.equal(errorLine({ keyword: "type", instancePath: "/private", schemaPath: "#/properties/private/type", params: { type: "boolean" } }), "private must be true or false, not in quotes");
  assert.equal(errorLine({ keyword: "type", instancePath: "/body/parts/0/series/0/values/1", schemaPath: "#", params: { type: ["number", "null"] } }), "parts[0].series[0].values[1] must be a number or null");
  assert.equal(errorLine({ keyword: "maxLength", instancePath: "/title", schemaPath: "#", params: { limit: 60 } }), "title must be at most 60 characters");
  assert.equal(errorLine({ keyword: "minLength", instancePath: "/title", schemaPath: "#", params: { limit: 1 } }), "title must not be empty");
  assert.equal(errorLine({ keyword: "maxItems", instancePath: "/body/parts", schemaPath: "#", params: { limit: 6 } }), "parts must have at most 6");
  assert.equal(errorLine({ keyword: "uniqueItems", instancePath: "/showOn", schemaPath: "#", params: {} }), "showOn must not repeat a value");
  assert.deepEqual(errorLines([]), ["the card doesn't fit the format"]);
  assert.equal(errorLines(Array.from({ length: 9 }, (_, i) => ({ keyword: "maximum", instancePath: `/body/parts/${i}/value`, schemaPath: "#", params: { limit: 1 } }))).length, 6);
});

test("every example in the skill without a picture is taken as it is, and the route's schema leaves out pages and pictures", async () => {
  assert.deepEqual(cardParts, ["heading", "text", "note", "number", "list", "table", "chart", "timer", "checklist", "quiz", "buttons", "steps"]);
  const app = await built();
  const soon = new Date(Date.now() + 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  let taken = 0;
  for (const name of readdirSync(examples).filter((file) => file.endsWith(".json")).sort()) {
    const text = readFileSync(new URL(name, examples), "utf8").replace(/"until": "[^"]+"/, `"until": "${soon}"`);
    const example = JSON.parse(text) as Record<string, unknown>;
    const asJarvis = taken % 2 === 1;
    const reply = await app.inject({ method: "POST", url: "/canvas", headers: asJarvis ? jarvis : hub, payload: { ...example, id: name.replace(/\.json$/, ""), ...(asJarvis ? { from: "jarvis" } : {}) } });
    if (text.includes("\"image\"")) assert.deepEqual([reply.statusCode, reply.json()], [400, picturesOff], name);
    else {
      assert.equal(reply.statusCode, 200, `${name}: ${reply.body}`);
      taken++;
    }
  }
  assert.equal(taken, 12);
});

test("Claude Code and Jarvis each keep their own six newest cards, by their own ids, and the same id replaces only the sender's own card", () => {
  const canvas = createCanvas();
  const at = Date.parse("2026-12-01T20:00:00Z");
  const one = (from: "claude-code" | "jarvis", id: string, title = "A card") => card({ from, id, title, showOn: ["phone"] }) as unknown as Card;
  assert.deepEqual(canvas.put(one("claude-code", "shopping-list"), at), { replaced: false, dropped: 0 });
  assert.deepEqual(canvas.put(one("jarvis", "shopping-list"), at + 1), { replaced: false, dropped: 0 });
  assert.deepEqual(canvas.put(one("claude-code", "shopping-list", "Again"), at + 2), { replaced: true, dropped: 0 });
  assert.deepEqual(canvas.phoneCards(at + 3, false).map((kept) => [kept.from, kept.id, kept.title]), [["claude-code", "shopping-list", "Again"], ["jarvis", "shopping-list", "A card"]]);
  for (let i = 0; i < mostCards; i++) canvas.put(one("claude-code", `card-${i}`), at + 10 + i);
  assert.deepEqual(canvas.phoneCards(at + 20, false).filter((kept) => kept.from === "claude-code").map((kept) => kept.id), ["card-5", "card-4", "card-3", "card-2", "card-1", "card-0"], "the newest six, newest first");
  assert.equal(canvas.phoneCards(at + 20, false).filter((kept) => kept.from === "jarvis").length, 1, "Jarvis's card is untouched");
  assert.deepEqual(canvas.put(one("claude-code", "card-6"), at + 30), { replaced: false, dropped: 1 });
  assert.equal(canvas.phoneCards(at + phoneKeptMs, false).length, 7, "less than an hour old");
  assert.equal(canvas.phoneCards(at + 30 + phoneKeptMs, false).length, 0, "an hour on, the phone has none");
  assert.deepEqual(canvas.counts(), { cards: 0, answers: 0 });
});

test("at most ten cards a minute from each sender; Jarvis's turns are his own", () => {
  const canvas = createCanvas();
  const at = 1_000_000;
  for (let i = 0; i < mostPerMinute; i++) assert.equal(canvas.turn("claude-code", at + i), true, String(i));
  assert.equal(canvas.turn("claude-code", at + 59_000), false);
  assert.equal(canvas.turn("jarvis", at + 59_000), true);
  assert.equal(canvas.turn("claude-code", at + 60_000), true, "a minute after the first");
});

test("the eleventh card in a minute is a 429 in plain words, and a refused card doesn't use a turn", async () => {
  const app = await built();
  for (let i = 0; i < 3; i++) assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: `bad-${i}`, seconds: 1 }) })).statusCode, 400);
  for (let i = 0; i < mostPerMinute; i++) assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: `card-${i}`, showOn: ["phone"] }) })).statusCode, 200, String(i));
  const eleventh = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "one-more", showOn: ["phone"] }) });
  assert.deepEqual([eleventh.statusCode, eleventh.json()], [429, tooMany]);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "jarvis", showOn: ["phone"] }) })).statusCode, 200);
});

test("a wall card opens the card page for its seconds, the wall reads it only while it's open, and a newer card replaces it", async () => {
  const desk = createJarvisDesk();
  const app = await built(on, { desk });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ seconds: 30 }) });
  const open = desk.view(Date.now()).page;
  assert.deepEqual([open?.id, open?.by, open?.shownMs], ["canvas", "jarvis", 30_000]);
  const read = await app.inject({ method: "GET", url: "/wall/canvas", headers: wall });
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers["cache-control"], "no-store");
  const details = read.json().details;
  assert.deepEqual([details.from, details.id, details.title, details.seconds, details.body], ["claude-code", "shopping-list", "Shopping list", 30, card().body]);
  assert.ok(details.ageMs >= 0 && details.ageMs < 5_000);
  await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "jarvis", id: "note", title: "A note", seconds: 60 }, [{ type: "text", text: "Back at 6" }]) });
  assert.deepEqual([(await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).json().details.id, desk.view(Date.now()).page?.shownMs], ["note", 60_000]);
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "phone-one", showOn: ["phone"] }) });
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).json().details.id, "note", "a phone card leaves the wall alone");
  await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "jarvis", id: "note", title: "A note", showOn: ["phone"] }, [{ type: "text", text: "Back at 7" }]) });
  assert.equal(desk.view(Date.now()).page, null, "the showing card sent again for the phone only takes it off the wall");
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).statusCode, 404);
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card() });
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).statusCode, 404, "closed, the wall reads nothing");
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", cookies: login })).statusCode, 404);
});

test("cards for the wall need WALL and WALL_PREACT, phone cards need neither, and the refusal says which switch", async () => {
  const settingsList: Record<string, string>[] = [{ CANVAS: "on" }, { CANVAS: "on", WALL_PREACT: "on", WALL: "off", WALL_TOKEN: "" }];
  for (const settings of settingsList) {
    const app = await built(settings);
    const reply = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card() });
    assert.deepEqual([reply.statusCode, reply.json()], [400, wallCardsOff], JSON.stringify(settings));
    assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ showOn: ["phone"] }) })).statusCode, 200);
    assert.equal((await app.inject({ method: "GET", url: "/canvas", headers: hub })).json().cards.length, 1);
    assert.deepEqual((await app.inject({ method: "GET", url: "/wall/canvas", headers: hub })).json(), wallCardsOff);
  }
});

test("in guest mode a private card is refused and one that isn't is shown; the phone and wall leave out private ones; a private card page keeps the wall shut", async () => {
  const mode: { now: Mode } = { now: "guest" };
  const desk = createJarvisDesk();
  const app = await built(on, { mode, desk });
  const refused = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ private: true }) });
  assert.deepEqual([refused.statusCode, refused.json()], [403, privateInGuest]);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "open-one" }) })).statusCode, 200);
  mode.now = "normal";
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "mine", private: true }) })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas", cookies: login })).json().cards.map((one: { id: string }) => one.id), ["mine", "open-one"]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).json().details.id, "mine");
  mode.now = "guest";
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas", cookies: login })).json().cards.map((one: { id: string }) => one.id), ["open-one"]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).json().details, null, "the private card turns guest: the wall gets nothing");
  const answered = await app.inject({ method: "POST", url: "/canvas/answer", cookies: login, payload: { from: "claude-code", id: "mine", answer: { type: "buttons", button: "now" } } });
  assert.equal(answered.statusCode, 403);
  const shut = await built({ ...on, WALL_PRIVATE_PAGES: "canvas" }, { mode: { now: "guest" } });
  const wallOne = await shut.inject({ method: "POST", url: "/canvas", headers: hub, payload: card() });
  assert.deepEqual([wallOne.statusCode, wallOne.json()], [403, canvasPrivate]);
  assert.equal((await shut.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ showOn: ["phone"] }) })).statusCode, 200);
  assert.equal((await shut.inject({ method: "GET", url: "/wall/canvas", headers: wall })).statusCode, 403);
});

test("GET /canvas is the phone's: the hub's token or a login, never Jarvis's or the wall's, newest first from both senders", async () => {
  const app = await built();
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ showOn: ["phone"] }) });
  await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "jarvis", showOn: ["phone"] }) });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "wall-only", showOn: ["wall"] }) });
  const read = await app.inject({ method: "GET", url: "/canvas", cookies: login });
  assert.equal(read.headers["cache-control"], "no-store");
  assert.deepEqual(read.json().cards.map((one: { from: string; id: string }) => [one.from, one.id]), [["jarvis", "shopping-list"], ["claude-code", "shopping-list"]]);
  assert.equal((await app.inject({ method: "GET", url: "/canvas", headers: hub })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas", headers: jarvis })).json(), phoneOnly);
  assert.equal((await app.inject({ method: "GET", url: "/canvas", headers: wall })).statusCode, 401);
});

test("answers are checked against the card, the hub works out right itself, and only a tap on the wall's showing card or a phone card counts", async () => {
  const app = await built();
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "quiz", seconds: 300 }, quiz) });
  const answer = (headers: Record<string, string>, cookies: Record<string, string> | undefined, body: unknown) => app.inject({ method: "POST", url: "/canvas/answer", headers, ...(cookies === undefined ? {} : { cookies }), payload: body as object });
  const wrong = await answer(wall, undefined, { from: "claude-code", id: "quiz", answer: { type: "quiz", question: "q1", choice: 0, right: true } });
  assert.deepEqual([wrong.statusCode, wrong.json()], [200, { seq: 1, answer: { type: "quiz", question: "q1", choice: 0, right: false } }]);
  assert.deepEqual((await answer({}, login, { from: "claude-code", id: "quiz", answer: { type: "quiz", question: "q1", choice: 1, right: false } })).json().answer.right, true);
  for (const [body, words] of [
    [{ from: "claude-code", id: "quiz", answer: { type: "quiz", question: "q9", choice: 0, right: false } }, "That card's quiz has no question with that id"],
    [{ from: "claude-code", id: "quiz", answer: { type: "quiz", question: "q1", choice: 3, right: false } }, "That question has 3 options, counting from 0"],
    [{ from: "claude-code", id: "quiz", answer: { type: "buttons", button: "now" } }, "That card has no buttons part to answer"],
    [{ from: "claude-code", id: "quiz", answer: { type: "page", message: "done" } }, "That card is a card, not a page, so it takes no page message"],
  ] as const) {
    const reply = await answer(wall, undefined, body);
    assert.deepEqual([reply.statusCode, reply.json().error], [400, words], words);
  }
  assert.equal((await answer(wall, undefined, { from: "claude-code", id: "quiz", answer: { type: "quiz", question: "q1", choice: 1 } })).statusCode, 400, "the answer's own shape is strict");
  assert.equal((await answer(wall, undefined, { id: "quiz", answer: { type: "quiz", question: "q1", choice: 1, right: true } })).statusCode, 400, "from is needed to find the card");
  assert.deepEqual((await answer(hub, undefined, { from: "claude-code", id: "quiz", answer: { type: "quiz", question: "q1", choice: 1, right: true } })).json(), answersFromScreens);
  assert.deepEqual((await answer(jarvis, undefined, { from: "claude-code", id: "quiz", answer: { type: "quiz", question: "q1", choice: 1, right: true } })).json(), answersFromScreens);
  assert.deepEqual((await answer(wall, undefined, { from: "jarvis", id: "quiz", answer: { type: "quiz", question: "q1", choice: 1, right: true } })).json(), notOnWall, "Jarvis has no card with that id");
  assert.deepEqual((await answer({}, login, { from: "jarvis", id: "quiz", answer: { type: "quiz", question: "q1", choice: 1, right: true } })).json(), noSuchCard);
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "phone-list", showOn: ["phone"] }, checklist) });
  assert.deepEqual((await answer(wall, undefined, { from: "claude-code", id: "phone-list", answer: { type: "checklist", item: "keys", done: true } })).json(), notOnWall, "the wall answers only the card it's showing");
  assert.equal((await answer({}, login, { from: "claude-code", id: "phone-list", answer: { type: "checklist", item: "keys", done: true } })).statusCode, 200);
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "wall-only", showOn: ["wall"] }, buttons) });
  assert.deepEqual((await answer({}, login, { from: "claude-code", id: "wall-only", answer: { type: "buttons", button: "now" } })).json(), noSuchCard, "the phone answers only its own cards");
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  assert.deepEqual((await answer(wall, undefined, { from: "claude-code", id: "wall-only", answer: { type: "buttons", button: "now" } })).json(), notOnWall, "closed, the wall's taps count for nothing");
});

test("each part's answer is checked: a checklist's item, a button, and a step in range that's finished only on the last", () => {
  const made = (parts: unknown[]) => card({}, parts) as unknown as Card;
  assert.deepEqual(answerProblem(made(checklist), { type: "checklist", item: "keys", done: true }), { answer: { type: "checklist", item: "keys", done: true } });
  assert.deepEqual(answerProblem(made(checklist), { type: "checklist", item: "gloves", done: true }), { refused: "That card's checklist has no item with that id" });
  assert.deepEqual(answerProblem(made(buttons), { type: "buttons", button: "later" }), { answer: { type: "buttons", button: "later" } });
  assert.deepEqual(answerProblem(made(buttons), { type: "buttons", button: "never" }), { refused: "That card has no button with that id" });
  assert.deepEqual(answerProblem(made(steps), { type: "steps", step: 1, finished: false }), { answer: { type: "steps", step: 1, finished: false } });
  assert.deepEqual(answerProblem(made(steps), { type: "steps", step: 2, finished: true }), { answer: { type: "steps", step: 2, finished: true } });
  assert.deepEqual(answerProblem(made(steps), { type: "steps", step: 3, finished: false }), { refused: "That card has 3 steps, counting from 0" });
  assert.deepEqual(answerProblem(made(steps), { type: "steps", step: 1, finished: true }), { refused: "finished is only true on the last step" });
  assert.deepEqual(answerProblem(made([{ type: "text", text: "Hi" }]), { type: "checklist", item: "keys", done: true }), { refused: "That card has no checklist part to answer" });
  assert.deepEqual(answerProblem(card({}, [{ type: "text", text: "Hi" }], checklist) as unknown as Card, { type: "checklist", item: "water", done: false }), { answer: { type: "checklist", item: "water", done: false } }, "beside counts too");
  assert.deepEqual(answerBodySchema.required, ["from", "id", "answer"]);
  assert.deepEqual(Object.keys(answerBodySchema.properties as object), ["from", ...Object.keys(answerSchema.properties as object)]);
});

test("answers are read only by their sender, after a sequence number, newest fifty kept", async () => {
  const app = await built();
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "mine", showOn: ["phone"] }, buttons) });
  await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "jarvis", id: "his", showOn: ["phone"] }, buttons) });
  for (const [from, id] of [["claude-code", "mine"], ["jarvis", "his"], ["claude-code", "mine"]]) await app.inject({ method: "POST", url: "/canvas/answer", cookies: login, payload: { from, id, answer: { type: "buttons", button: "now" } } });
  const mine = (await app.inject({ method: "GET", url: "/canvas/answers", headers: hub })).json();
  assert.deepEqual(mine.answers.map((one: { seq: number; id: string; on: string }) => [one.seq, one.id, one.on]), [[1, "mine", "phone"], [2, "mine", "phone"]]);
  assert.equal(mine.last, 2);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/answers?after=1", headers: hub })).json().answers.map((one: { seq: number }) => one.seq), [2]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/answers?after=2", headers: hub })).json(), { answers: [], last: 2 });
  assert.equal((await app.inject({ method: "GET", url: "/canvas/answers?after=99", headers: hub })).json().answers.length, 2, "a sequence ahead of the hub's, after a restart, gets everything kept");
  const his = (await app.inject({ method: "GET", url: "/canvas/answers", headers: jarvis })).json();
  assert.deepEqual(his.answers.map((one: { seq: number; id: string }) => [one.seq, one.id]), [[1, "his"]]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/answers", cookies: login })).json(), answerReaders);
  assert.equal((await app.inject({ method: "GET", url: "/canvas/answers", headers: wall })).statusCode, 401);
  for (const after of ["-1", "x", "1.5", "1234567890123456"]) assert.equal((await app.inject({ method: "GET", url: `/canvas/answers?after=${after}`, headers: hub })).statusCode, 400, after);
  const canvas = createCanvas();
  for (let i = 0; i < mostAnswers + 5; i++) canvas.answer("jarvis", "his", "wall", { type: "buttons", button: "now" }, i);
  const kept = canvas.answers("jarvis", 0);
  assert.deepEqual([kept.answers.length, kept.answers[0]?.seq, kept.last], [mostAnswers, 6, mostAnswers + 5]);
});

test("with the hub locked down, the wall's token can't read the card or answer it, whether or not a lockdown asks first", async () => {
  const { createLockdown, lockdownPath } = await import("../lockdown/lockdown.js");
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  for (const asks of [{}, { LOCKDOWN_CONFIRM: "on" }]) {
    const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "canvas-lockdown-"))) });
    await lockdown.load();
    const app = await buildApp({ logger: false, config: readConfig({ ...env, ...on, LOCKDOWN: "on", ...asks }), lockdown });
    await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({}, buttons) });
    assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).statusCode, 200, JSON.stringify(asks));
    assert.equal((await app.inject({ method: "POST", url: "/lockdown", headers: hub, payload: { by: "voice" } })).statusCode, 200);
    assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).statusCode, 423, JSON.stringify(asks));
    assert.equal((await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: { from: "claude-code", id: "shopping-list", answer: { type: "buttons", button: "now" } } })).statusCode, 423, JSON.stringify(asks));
  }
});

test("the logs hold ids, counts, part types, senders and fixed words, never a card's title or text or an answer's choice", async () => {
  const lines: string[] = [];
  const app = await built(on, { logger: { write: (line: string) => void lines.push(line) } });
  const secret = "Hidden words about the dentist";
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "plan", title: secret }, [{ type: "text", text: secret }, ...buttons]) });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "bad", title: secret }, [{ type: "text", text: `<b>${secret}</b>` }]) });
  await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: { from: "claude-code", id: "plan", answer: { type: "buttons", button: "later" } } });
  const canvasLines = lines.map((line) => JSON.parse(line) as { canvas?: unknown }).filter((line) => line.canvas !== undefined).map((line) => line.canvas);
  assert.deepEqual(canvasLines, [
    { from: "claude-code", id: "plan", parts: ["text", "buttons"], wall: true, phone: true, replaced: false, dropped: 0 },
    { refused: "format", from: "claude-code", lines: 1 },
    { answer: "buttons", from: "claude-code", id: "plan", on: "wall", seq: 1 },
  ]);
  const all = lines.join("\n");
  for (const hidden of [secret, "Hidden", "later", "Now or later", "test-token", wallToken]) assert.ok(!all.includes(hidden), hidden);
});

test("a private card on the wall goes from every wall the moment guest mode starts, the way a private page does, and comes back if guests leave while its time runs", async () => {
  const mode: { now: Mode } = { now: "normal" };
  const desk = createJarvisDesk();
  const app = await built(on, { mode, desk });
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "mine", private: true }) })).statusCode, 200);
  const before = (await app.inject({ method: "GET", url: "/wall/jarvis?after=-1", headers: wall })).json();
  assert.deepEqual([before.page?.id, before.privateNow], ["canvas", []]);
  mode.now = "guest";
  const started = Date.now();
  const after = (await app.inject({ method: "GET", url: `/wall/jarvis?after=${before.seq}&private=`, headers: wall })).json();
  assert.ok(Date.now() - started < 3_000, "a wall waiting for news hears it within a second, not at the end of its wait");
  assert.deepEqual([after.page, after.privateNow], [null, ["roadmap", "canvas"]], "the page view drops the card page, as it does any private page");
  assert.equal(desk.view(Date.now()).page?.id, "canvas", "hidden, not closed");
  assert.equal((await app.inject({ method: "GET", url: "/wall/canvas", headers: wall })).json().details, null);
  mode.now = "normal";
  const back = (await app.inject({ method: "GET", url: `/wall/jarvis?after=${after.seq}&private=canvas`, headers: wall })).json();
  assert.deepEqual([back.page?.id, back.privateNow], ["canvas", []], "guests gone with time left, it's back");
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "open-one" }) })).statusCode, 200);
  mode.now = "guest";
  const open = (await app.inject({ method: "GET", url: "/wall/jarvis?after=-1", headers: wall })).json();
  assert.deepEqual([open.page?.id, open.privateNow], ["canvas", ["roadmap"]], "a card that isn't private stays in guest mode");
  const canvas = createCanvas();
  assert.equal(guestDesk(desk, undefined, () => true), desk, "with CANVAS off the desk is the one it was given, so nothing changes");
  assert.equal(privateShowing(canvas, 0), false);
  canvas.put({ ...(card({ id: "p", private: true }) as unknown as Card) }, 0);
  canvas.show("claude-code", "p", 0);
  assert.equal(privateShowing(canvas, 1_000), true);
  assert.equal(guestDesk(desk, canvas, () => false).hides?.("canvas", 1_000), false, "only in guest mode");
  assert.equal(guestDesk(desk, canvas, () => true).hides?.("server", 1_000), false, "only the card page");
  assert.equal(guestDesk(desk, canvas, () => true).hides?.("canvas", 121_000), false, "only while the card is still showing");
});

test("each copy of the tools says whose answers it wants, and a read whose from isn't the caller is refused, so Jarvis holding the hub's token never reads Claude Code's", async () => {
  const app = await built();
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: card({ id: "mine", showOn: ["phone"] }, buttons) });
  await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: card({ from: "jarvis", id: "his", showOn: ["phone"] }, buttons) });
  for (const [from, id] of [["claude-code", "mine"], ["jarvis", "his"]]) await app.inject({ method: "POST", url: "/canvas/answer", cookies: login, payload: { from, id, answer: { type: "buttons", button: "now" } } });
  const wrongToken = await app.inject({ method: "GET", url: "/canvas/answers?from=jarvis", headers: hub });
  assert.deepEqual([wrongToken.statusCode, wrongToken.json()], [403, jarvisReadsOwn]);
  const backwards = await app.inject({ method: "GET", url: "/canvas/answers?from=claude-code&after=0", headers: jarvis });
  assert.deepEqual([backwards.statusCode, backwards.json()], [403, answerReaders]);
  assert.equal((await app.inject({ method: "GET", url: "/canvas/answers?from=someone", headers: hub })).statusCode, 403);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/answers?from=jarvis", headers: jarvis })).json().answers.map((one: { id: string }) => one.id), ["his"]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/answers?from=claude-code&after=0", headers: hub })).json().answers.map((one: { id: string }) => one.id), ["mine"]);
});
