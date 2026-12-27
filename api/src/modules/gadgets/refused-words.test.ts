import assert from "node:assert/strict";
import { test } from "node:test";
import { wallPages } from "../wall/pages.js";
import { noSuchPage, pageGone, privateInGuest } from "../wall/routes.js";
import type { Gadget } from "./gadgets.js";
import { talkOff } from "./jarvis-moves.js";
import { benchSaid } from "./moves.js";
import { lostAfterMs, nothingSet, type Press, type PressReply } from "./presses.js";
import { createRefusedWords, elseSaid, mostDown, offSaid, ownSentences, refusedShownMs, spotifySaid, wallWords } from "./refused-words.js";
import { fromServer, gadgetsApp, hub, overHttps, page, phone, wall } from "./test-app.js";

const pad = { id: "pad-1", name: "Pad", kind: "pad" } as Gadget;
const other = { id: "pad-10", name: "Pad", kind: "pad" } as Gadget;
const screened = { id: "controller-1", name: "C", kind: "controller" } as Gadget;
const worked: PressReply = { ok: true, did: "next-page", said: "Next page: Trains", again: 600, hold: null, holding: false };
const quiet: PressReply = { ok: true, did: null, said: "", again: null, hold: 250, holding: false };
const refused = (said: string = talkOff, more: Partial<PressReply> = {}): PressReply => ({ ok: false, why: "switched off", did: "talk", said, again: null, hold: null, holding: false, ...more });

function rig() {
  const clock = { at: 10_000 };
  let stirs = 0;
  let n = 0;
  const words = createRefusedWords({ hasScreen: (gadget) => gadget.kind === "controller", now: () => clock.at });
  words.tell(() => void stirs++);
  const send = (button: string, action: Press["action"], reply: PressReply, gadget = pad, from?: string) => words.during(gadget, { boot: "bootbootboot", n: ++n, ago: 0, button, action, ...(from === undefined ? {} : { from }) }, async () => reply);
  return { clock, words, send, stirs: () => stirs, said: () => words.view().refused?.said ?? null };
}

test("a refusal from a gadget with no screen is told to every screen for three seconds, and nothing that worked, or that has no words, ever is", async () => {
  const { clock, words, send, stirs, said } = rig();
  assert.deepEqual(words.view(), {});
  assert.deepEqual(await send("rt", "down", quiet), quiet);
  assert.deepEqual(await send("rt", "held", refused()), refused(), "the gadget's own answer is as it was");
  assert.deepEqual([words.view(), stirs()], [{ refused: { said: talkOff, leftMs: refusedShownMs } }, 1]);
  assert.equal(refusedShownMs, 3_000);
  clock.at += 2_999;
  assert.deepEqual(words.view(), { refused: { said: talkOff, leftMs: 1 } });
  clock.at += 1;
  assert.deepEqual(words.view(), {});
  await send("rt", "up", quiet);
  await send("dpad-right", "down", worked);
  await send("dpad-right", "up", quiet);
  for (const why of ["late", "repeat"] as const) await send("a", "down", refused("", { why }));
  await send("a", "down", refused("The hub is locked down, so buttons wait until that's undone", { why: "locked" }));
  assert.deepEqual([said(), stirs()], [null, 1]);
  await send("y", "down", refused(), screened);
  assert.deepEqual([said(), stirs()], [null, 1], "a gadget with its own screen says it there");
});

test("a test board's presses never reach the wall, however many its program sends, because none of them can do anything", async () => {
  const { words, send, stirs } = rig();
  for (const kind of ["test", "pad"] as const) {
    for (let i = 0; i < 3; i++) assert.deepEqual(await send("a", "down", refused(benchSaid), { id: `${kind}-1`, name: "One", kind } as Gadget), refused(benchSaid));
    assert.deepEqual([stirs(), "refused" in words.view()], kind === "test" ? [0, false] : [3, true], kind);
  }
  const { app, gadgets } = await gadgetsApp({ PICO_GADGETS: "on" });
  const bench = await gadgets.add({ name: "Bench", kind: "test" }, new Date());
  assert.ok(typeof bench === "object");
  assert.equal((await sender(app, overHttps(bench.token))("a")).said, benchSaid, "the board itself is still told why");
  assert.equal("refused" in (await seen(app)).pad, false);
  await app.close();
});

test("no refusal comes up while he's in the middle of a press that did work, and one that's up goes the moment something works", async () => {
  const { clock, send, said } = rig();
  await send("dpad-right", "down", worked);
  await send("dpad-right", "again", refused("There's nothing beside this to move to", { why: "nothing there" }));
  await send("x", "down", refused());
  assert.equal(said(), null, "held down and turning pages");
  await send("y", "down", refused(), other);
  assert.equal(said(), talkOff, "another pad's press is its own");
  clock.at += refusedShownMs;
  await send("dpad-right", "up", quiet);
  await send("x", "down", refused());
  assert.equal(said(), talkOff, "let go, so the next refusal shows");
  await send("rt", "down", quiet);
  assert.equal(said(), talkOff);
  await send("rt", "held", { ...worked, did: "talk", holding: true });
  assert.equal(said(), null, "hold to talk started, so the old words go");
  clock.at += lostAfterMs - 1;
  await send("rt", "alive", { ...quiet, holding: true });
  clock.at += lostAfterMs - 1;
  await send("x", "down", refused());
  assert.equal(said(), null, "still talking");
  clock.at += 1;
  await send("x", "down", refused());
  assert.equal(said(), talkOff, "a let-go that never came doesn't silence the pad for good");
  clock.at += refusedShownMs;
  await send("b", "down", worked, pad, "One");
  await send("b", "up", quiet, pad, "Two");
  await send("x", "down", refused());
  assert.equal(said(), null, "two controllers on one gadget are told apart by their own names");
});

test("a press answered after he let go isn't counted as still down, and however many buttons a gadget names only so many are kept", async () => {
  const { words, send, said } = rig();
  let answer: (reply: PressReply) => void = () => undefined;
  const slow = words.during(pad, { boot: "bootbootboot", n: 90, ago: 0, button: "y", action: "down" }, () => new Promise((resolve) => (answer = resolve)));
  await send("y", "up", quiet);
  answer(worked);
  await slow;
  await send("x", "down", refused());
  assert.equal(said(), talkOff);
  await send("first", "down", worked);
  for (let i = 0; i < mostDown; i++) await send(`k-${i}`, "down", quiet);
  await send("x", "down", refused());
  assert.equal(said(), talkOff);
});

test("the wall is only ever told the hub's own fixed sentences: another service's words, a scene's own name and the list of every page are never passed on", () => {
  assert.equal(wallWords({ did: "talk", why: "switched off", said: talkOff }), talkOff);
  assert.equal(wallWords({ did: "music-next", why: "guest", said: "Spotify refused it: Player command failed <b>x</b>" }), spotifySaid);
  assert.equal(wallWords({ did: "scene", why: "nothing there", said: "Film: the lights aren't answering." }), elseSaid);
  assert.equal(wallWords({ did: "timer", why: "switched off", said: "Reminders are switched off: they need NTFY_TOPIC in api/.env" }), offSaid);
  assert.equal(wallWords({ did: "open-page", why: "failed", said: noSuchPage.error }), pageGone.error);
  for (const said of ownSentences) {
    assert.ok(said.length > 0 && said.length <= 200, said);
    for (const one of wallPages) assert.equal(said.includes(`"${one.title}"`) || said.startsWith(`${one.title} `) && !/^(Spotify|Jarvis)/.test(said), false, `${one.title}: ${said}`);
  }
});

type App = Awaited<ReturnType<typeof gadgetsApp>>["app"];
const sender = (app: App, headers: Record<string, string>) => {
  let n = 0;
  return async (button: string, action = "down", more: object = {}) => (await app.inject({ method: "POST", url: "/gadgets/presses", headers, payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action, ...more } })).json();
};
const seen = async (app: App, after = -1) => (await app.inject({ url: `/wall/jarvis?after=${after}`, headers: wall })).json();

test("hold to talk switched off says so on every wall screen at once, in either look, for three seconds, with nothing the pad sent in it", async () => {
  for (const look of ["new", "old"]) {
    const clock = { at: Date.parse("2026-12-24T12:00:00.000Z") };
    const { app, join } = await gadgetsApp({ WALL_LOOK: look }, { now: () => new Date(clock.at) });
    const send = sender(app, fromServer((await join("Sofa pad words")).token));
    const before = await seen(app);
    assert.deepEqual(before.pad, { at: null, pick: 0, more: 0 }, look);
    const waiting = [seen(app, before.seq), seen(app, before.seq)];
    await send("rt", "down", { from: "say this instead" });
    assert.equal((await send("rt", "held", { from: "say this instead" })).said, talkOff);
    for (const told of await Promise.all(waiting)) assert.deepEqual(told.pad, { at: null, pick: 0, more: 0, refused: { said: talkOff, leftMs: refusedShownMs } }, look);
    assert.doesNotMatch(JSON.stringify(await seen(app)), /say this|Sofa pad words/);
    clock.at += refusedShownMs;
    assert.equal("refused" in (await seen(app)).pad, false, look);
    await send("rt", "up", { from: "say this instead" });
    await send("ls");
    assert.equal((await seen(app)).pad.refused.said, nothingSet);
    assert.equal((await send("xbox")).ok, true);
    assert.equal("refused" in (await seen(app)).pad, false, "something worked, so the words go");
    await app.close();
  }
});

test("guest mode's refusal never names the private page, and in a lockdown the wall is told nothing at all, then or once it's undone", async () => {
  const { app, modes, join } = await gadgetsApp({ WALL_PRIVATE_PAGES: "calendar" });
  const { token, id } = await join();
  const send = sender(app, fromServer(token));
  for (const [button, set] of [["view", { press: { move: "open-page", with: "calendar" } }], ["share", { press: { move: "open-page", with: "nosuchpage" } }]] as const) assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${button}`, cookies: phone, headers: page, payload: set })).statusCode, 200);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  await send("view");
  assert.equal((await seen(app)).pad.refused.said, privateInGuest.error);
  assert.doesNotMatch(privateInGuest.error, /calendar/i);
  assert.match((await send("share")).said, /calendar/, "the gadget's own answer lists every page");
  const told = (await seen(app)).pad.refused.said;
  assert.deepEqual([told, /calendar/i.test(told)], [pageGone.error, false]);
  await app.close();
  const shut = await gadgetsApp({}, { locked: false });
  const locked = sender(shut.app, fromServer((await shut.join()).token));
  await locked("ls");
  assert.equal((await seen(shut.app)).pad.refused.said, nothingSet);
  await shut.lockdown?.lock("phone", new Date());
  assert.equal("pad" in (await seen(shut.app)), false);
  assert.equal((await locked("ls")).why, "locked");
  assert.equal("pad" in (await seen(shut.app)), false);
  await shut.app.close();
});

test("a controller's and a shortcut pad's refusals stay on their own screens, and a shortcut pad with no small screen fitted has its words on the wall", async () => {
  const { app, gadgets } = await gadgetsApp({ PICO_GADGETS: "on" });
  for (const kind of ["controller", "shortcuts"] as const) {
    const added = await gadgets.add({ name: "One", kind }, new Date());
    assert.ok(typeof added === "object");
    const send = sender(app, overHttps(added.token));
    assert.equal((await send("nothing-here")).said, nothingSet, kind);
    assert.equal("refused" in (await seen(app)).pad, false, kind);
    if (kind === "controller") continue;
    const parts = await app.inject({ method: "PUT", url: `/gadgets/${added.gadget.id}/parts`, cookies: phone, headers: page, payload: { parts: ["keypad"] } });
    assert.equal(parts.statusCode, 200, parts.body);
    await send("nothing-here");
    assert.equal((await seen(app)).pad.refused.said, nothingSet);
  }
  await app.close();
});

test("only a gadget's press puts words on the wall: the hub's token, the phone and the wall have no way to", async () => {
  const { app } = await gadgetsApp();
  for (const who of [{ headers: hub }, { headers: wall }, { cookies: phone, headers: page }]) assert.notEqual((await app.inject({ method: "POST", url: "/gadgets/presses", ...who, payload: { boot: "bootbootboot", n: 1, ago: 5, button: "ls", action: "down" } })).statusCode, 200);
  assert.deepEqual((await seen(app)).pad, { at: null, pick: 0, more: 0 });
  await app.close();
});
