import assert from "node:assert/strict";
import { test } from "node:test";
import { fromServer, gadgetsApp, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import { neverSaid, neverWords } from "../gadgets/moves.js";
import { mostAgoMs } from "../gadgets/presses.js";
import { createTwice, mostPadAMinute, noQuestion, padFast, padLate, padNotThat, padShape, readPadHere, twiceMs } from "./pad-here.js";
import { controlsLocked, controlsPhoneOnly } from "./routes.js";

type Made = Awaited<ReturnType<typeof gadgetsApp>>;
const put = (made: Made, body: object, who: Partial<{ cookies: Record<string, string>; headers: Record<string, string> }> = { cookies: phone, headers: page }) => made.app.inject({ method: "POST", url: "/controls/pad", ...who, payload: body });
const page_ = async (made: Made) => ((await made.app.inject({ url: "/wall/jarvis?after=-1&screen=phonewall1", cookies: phone, headers: page })).json() as { page: { id: string } | null }).page?.id ?? "home";

test("only one exact shape is read, and never a key or a word nobody asked for", () => {
  assert.deepEqual(readPadHere({ ago: 4, run: "next-page" }), { ago: 4, kind: "run", run: "next-page" });
  assert.deepEqual(readPadHere({ ago: 0, run: "open-page", with: "server" }), { ago: 0, kind: "run", run: "open-page", with: "server" });
  assert.deepEqual(readPadHere({ ago: 0, answer: "q-1", yes: false }), { ago: 0, kind: "answer", id: "q-1", yes: false });
  assert.deepEqual(readPadHere({ ago: 0, talk: true }), { ago: 0, kind: "talk" });
  for (const bad of [null, [], "home", {}, { run: "home" }, { ago: -1, run: "home" }, { ago: 1.5, run: "home" }, { ago: 0 }, { ago: 0, run: "HOME" }, { ago: 0, run: "home", extra: 1 }, { ago: 0, run: "open-page", with: { a: 1 } }, { ago: 0, run: "open-page", with: "x".repeat(65) }, { ago: 0, answer: "q1" }, { ago: 0, answer: "q1", yes: "yes" }, { ago: 0, answer: "../x", yes: true }, { ago: 0, talk: false }, { ago: 0, talk: true, run: "home" }]) assert.equal(readPadHere(bad), null, JSON.stringify(bad));
});

test("one press heard by both the server's pad service and the phone counts once, whichever hears it first, and two real presses count twice", () => {
  let at = 1_000;
  const twice = createTwice(() => at);
  assert.equal(twice.already("service", "music-next"), false);
  at += 40;
  assert.equal(twice.already("phone", "music-next"), true);
  assert.equal(twice.already("phone", "music-next"), false, "the next one is its own press");
  at += 60;
  assert.equal(twice.already("service", "music-next"), true);
  at += 60;
  assert.deepEqual([twice.already("phone", "home"), twice.already("phone", "home")], [false, false], "the same one pressed twice on the phone is two");
  at += twiceMs + 1;
  assert.equal(twice.already("service", "home"), false, "long after is another press");
  at += twiceMs + 1;
  const heard = [["service", 0], ["service", 180], ["phone", 200], ["phone", 380]] as const;
  const from = at;
  assert.deepEqual(heard.map(([by, ms]) => ((at = from + ms), twice.already(by, "music-next"))), [false, false, true, true], "two quick ones, each heard late by the other, are still two");
  at += twiceMs + 1;
  assert.equal(twice.already("phone", "next-page"), false);
});

test("the phone's own login runs a button's move from the wall it's casting, and nothing else can", async () => {
  const made = await gadgetsApp({ CALENDAR_FEEDS: "" });
  assert.deepEqual([(await put(made, { ago: 4, run: "open-page", with: "server" })).json(), await page_(made)], [{ ok: true }, "server"]);
  assert.deepEqual([(await put(made, { ago: 4, run: "home" })).json(), await page_(made)], [{ ok: true }, "home"]);
  const pad = await made.join();
  for (const headers of [wall, hub, jarvis, fromServer(pad.token)]) {
    const answer = await put(made, { ago: 4, run: "open-page", with: "server" }, { headers });
    assert.ok(answer.statusCode === 403 || answer.statusCode === 401, String(answer.statusCode));
    assert.ok([401, 403].includes((await made.app.inject({ url: "/controls/pad", headers })).statusCode));
  }
  assert.equal((await put(made, { ago: 4, run: "home" }, { headers: wall })).statusCode, 401, "a paired screen has no way in here");
  assert.deepEqual((await put(made, { ago: 4, run: "home" }, { headers: hub })).json(), controlsPhoneOnly);
  assert.equal(await page_(made), "home");
  await made.app.close();
});

test("what a controller may never do is refused here too, and what's drawn on the screen or needs the microphone isn't run by the hub", async () => {
  const made = await gadgetsApp({ CALENDAR_FEEDS: "" });
  for (const word of neverWords) {
    const answer = await put(made, { ago: 0, run: word });
    assert.deepEqual([answer.statusCode, answer.json()], [403, { error: neverSaid }], word);
  }
  for (const run of ["pick", "menu", "menu-up", "tell-me-more", "talk", "nothing-like-that"]) assert.deepEqual((await put(made, { ago: 0, run })).json(), padNotThat, run);
  assert.deepEqual((await put(made, { ago: 0, run: "open-page" })).json(), padNotThat, "a page has to be named");
  assert.deepEqual((await put(made, { ago: 0 })).json(), padShape);
  assert.deepEqual((await put(made, { ago: mostAgoMs + 1, run: "home" })).json(), padLate);
  await made.app.close();
});

test("in a lockdown nothing's read or done, and with guests the lights and music refuse as they do for any controller", async () => {
  const guests = await gadgetsApp({ CALENDAR_FEEDS: "" });
  await guests.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.equal((await put(guests, { ago: 0, run: "timer", with: 5 })).statusCode, 409);
  await guests.app.close();
  const made = await gadgetsApp({ CALENDAR_FEEDS: "" }, { locked: true });
  assert.deepEqual([(await put(made, { ago: 0, run: "home" })).statusCode, (await put(made, { ago: 0, run: "home" })).json()], [423, controlsLocked]);
  assert.equal((await made.app.inject({ url: "/controls/pad", cookies: phone, headers: page })).statusCode, 423);
  await made.app.close();
});

test("a press the server's own pad service has just done isn't done again for the phone, and a talk says whether it was heard already", async () => {
  const made = await gadgetsApp({ CALENDAR_FEEDS: "" });
  const pad = await made.join();
  await put(made, { ago: 0, run: "open-page", with: "server" });
  const service = (button: string, n: number) => made.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "abcdefgh12345678", n, ago: 1, button, action: "down", from: "Example pad" } });
  await service("xbox", 1);
  assert.equal(await page_(made), "home");
  await put(made, { ago: 0, run: "open-page", with: "security" });
  assert.deepEqual((await put(made, { ago: 5, run: "home" })).json(), { ok: true, twice: true });
  assert.equal(await page_(made), "security", "the one press of Home had gone Home already");
  assert.deepEqual((await put(made, { ago: 0, talk: true })).json(), { ok: true, twice: false });
  await made.app.close();
});

test("the phone's given his own buttons and their names to draw from, and too many presses a minute wait", async () => {
  const made = await gadgetsApp({ CALENDAR_FEEDS: "" });
  const got = (await made.app.inject({ url: "/controls/pad?name=Xbox", cookies: phone, headers: page })).json() as { buttons: Record<string, { press?: { move: string }; hold?: { move: string } }>; by: { kind: string; buttons: Record<string, { press?: string }>; names?: Record<string, string> } };
  assert.deepEqual([got.buttons.a.press?.move, got.buttons.b.hold?.move, got.by.kind, got.by.buttons.a.press], ["pick", "home", "pad", "pick"]);
  assert.equal(got.by.names?.menu, "The menu");
  assert.deepEqual((await put(made, { ago: 0, answer: "q1", yes: true })).json(), noQuestion);
  for (let i = 0; i < mostPadAMinute; i++) await put(made, { ago: 0, talk: true });
  assert.deepEqual((await put(made, { ago: 0, run: "home" })).json(), padFast);
  await made.app.close();
});
