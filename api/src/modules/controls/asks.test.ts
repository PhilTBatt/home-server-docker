import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gadgetKinds, type GadgetKind } from "../gadgets/gadgets.js";
import type { JarvisAsk } from "../gadgets/jarvis-desk.js";
import { moves } from "../gadgets/moves.js";
import { ownSentences } from "../gadgets/refused-words.js";
import { gadgetsApp, hub, jarvis, wall } from "../gadgets/test-app.js";
import type { YesAsked } from "../wall/using.js";
import { askGraceMs, askSentences, askShownMs, askWords, createPadAsks, yesKinds, type PadAsks, type TellAnswer } from "./asks.js";

const a = "00000000000000aa";
const b = "00000000000000bb";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function rig(options: { asked?: YesAsked | null; tell?: TellAnswer; guest?: boolean; locked?: boolean } = {}) {
  const state = { now: 1_000_000, asked: options.asked === undefined ? ({ counts: "voice", from: "room", ms: null, id: a, button: true } as YesAsked | null) : options.asked, guest: options.guest === true, locked: options.locked === true };
  const told: string[] = [];
  const asks = createPadAsks({
    asking: () => state.asked,
    tell: async (answer, question) => (told.push(`${answer} ${question.slice(-1)}`), options.tell?.(answer, question) ?? "done"),
    guest: () => state.guest,
    locked: () => state.locked,
    now: () => state.now,
  });
  const press = (yes: boolean, madeAt = state.now, kind: GadgetKind = "pad") => asks.answer(yes, { gadget: { id: `${kind}-1`, kind }, madeAt });
  const show = (id = a) => {
    asks.shown(id, state.now);
    state.now += askGraceMs;
  };
  return { state, told, asks, press, show };
}

test("the question that's up is shown with whether a button may say yes, and there's none with guests, in a lockdown, from the phone, or from an older Jarvis", () => {
  const { state, asks } = rig();
  assert.deepEqual(asks.view(), { id: a, can: true });
  state.asked = { counts: "voice", from: "room", ms: 10_000, id: a, button: false };
  assert.deepEqual(asks.view(), { id: a, can: false });
  for (const change of [{ guest: true }, { locked: true }] as const) assert.equal(rig(change).asks.view(), null);
  for (const asked of [null, { counts: "voice", from: "room", ms: null }, { counts: "phone", from: "phone", ms: 60_000 }, { counts: "phone", from: "phone", ms: 60_000, id: a, button: true }] as const) assert.equal(rig({ asked }).asks.view(), null, JSON.stringify(asked));
});

test("a yes counts only for the question a screen has said it's showing, from a press made half a second or more after it showed", async () => {
  const { state, told, asks, press } = rig();
  assert.deepEqual(await press(true), { ok: false, why: "nothing there", said: askWords.notShown });
  asks.shown(b, state.now);
  assert.equal((await press(true)).said, askWords.notShown, "another question's showing isn't this one's");
  const shownAt = state.now;
  asks.shown(a, shownAt);
  state.now += 2_000;
  for (const madeAt of [shownAt - 400, shownAt, shownAt + askGraceMs - 1, Number.NaN]) assert.deepEqual(await press(true, madeAt), { ok: false, why: "late", said: askWords.tooSoon }, String(madeAt - shownAt));
  asks.shown(a, state.now);
  assert.deepEqual(told, []);
  assert.deepEqual(await press(true, shownAt + askGraceMs), { ok: true, said: askWords.yes }, "a screen that says again it's showing it doesn't start the half second again");
  assert.deepEqual(told, ["yes a"]);
  const quiet = rig();
  quiet.show();
  quiet.state.now += askShownMs;
  assert.equal((await quiet.press(true)).said, askWords.notShown, "nor does a screen that has stopped saying it's there count");
  const next = rig();
  next.show();
  next.state.asked = { counts: "voice", from: "room", ms: null, id: b, button: true };
  assert.equal((await next.press(true)).said, askWords.notShown, "the next question needs showing for itself");
  const early = rig();
  early.show(b);
  early.state.asked = { counts: "voice", from: "room", ms: null, id: b, button: true };
  assert.equal((await early.press(true)).said, askWords.notShown, "nor does a screen that named it before he asked");
});

test("each question takes one answer, the first: after it there's nothing to answer, a second press on its way is turned away, and one Jarvis was too slow for can be made again", async () => {
  const { told, asks, press, show, state } = rig();
  show();
  assert.equal((await press(true)).ok, true);
  assert.equal(asks.view(), null);
  assert.deepEqual([await press(true), await press(false)], [{ ok: false, why: "nothing there", said: askWords.nothingAsked }, { ok: false, why: "nothing there", said: askWords.nothingAsked }]);
  state.asked = { counts: "voice", from: "room", ms: null, id: b, button: true };
  assert.deepEqual([asks.view(), told], [{ id: b, can: true }, ["yes a"]], "the next question is a new one");
  let settle: (outcome: "done") => void = () => undefined;
  const slow = rig({ tell: () => new Promise((resolve) => (settle = resolve)) });
  slow.show();
  const first = slow.press(true);
  assert.deepEqual(await slow.press(false), { ok: false, why: "repeat", said: askWords.onItsWay });
  settle("done");
  assert.deepEqual([(await first).ok, slow.told], [true, ["yes a"]]);
  const outcomes = ["not picked up", "done"] as const;
  let at = 0;
  const again = rig({ tell: async () => outcomes[at++] });
  again.show();
  assert.deepEqual(await again.press(true), { ok: false, why: "failed", said: askWords.dropped });
  assert.deepEqual(await again.press(true), { ok: true, said: askWords.yes });
});

test("a yes to what's not on the list is refused in words, a no to it is always taken, and only a pad or the controller can say yes at all", async () => {
  const door = rig({ asked: { counts: "voice", from: "room", ms: null, id: a, button: false } });
  door.show();
  assert.deepEqual(await door.press(true), { ok: false, why: "never", said: askWords.needsHim });
  assert.deepEqual([door.told, door.asks.view()], [[], { id: a, can: false }], "he's still being asked");
  assert.deepEqual(await door.press(false, 0), { ok: true, said: askWords.no });
  const typed = rig({ asked: { counts: "typed", from: "room", ms: null, id: a, button: false } });
  assert.equal((await typed.press(true)).said, askWords.needsTyping);
  assert.deepEqual([...yesKinds], ["pad", "controller", "clipon"]);
  for (const kind of gadgetKinds) {
    const { press, show, told } = rig();
    show();
    const may = yesKinds.includes(kind);
    assert.deepEqual(await press(true, undefined, kind), may ? { ok: true, said: askWords.yes } : { ok: false, why: "never", said: askWords.notThisGadget }, kind);
    assert.deepEqual(told, may ? ["yes a"] : [], kind);
  }
  assert.equal((await rig().press(false, undefined, "test")).said, askWords.notThisGadget, "a program on a test board can't say no for him either");
});

test("with guests here or in a lockdown neither a yes nor a no goes anywhere, even for a question that was already showing", async () => {
  for (const [change, why, said] of [["guest", "guest", askWords.guests], ["locked", "locked", askWords.locked]] as const) {
    const { state, told, press, show } = rig();
    show();
    state[change] = true;
    assert.deepEqual([await press(true), await press(false), told], [{ ok: false, why, said }, { ok: false, why, said }, []], change);
  }
});

test("what Jarvis says back is told in the hub's own fixed words, every one of them on the list the TV may show", async () => {
  const said: Record<string, unknown> = {};
  for (const outcome of ["late", "refused", "not there", "not picked up", "no answer", "full", "shut", "failed", "busy"] as const) {
    const { press, show } = rig({ tell: async () => outcome });
    show();
    const done = await press(true);
    assert.equal(done.ok, false, outcome);
    said[outcome] = done.said;
  }
  assert.deepEqual(said, { late: askWords.late, refused: askWords.needsHim, "not there": askWords.notThere, "not picked up": askWords.dropped, "no answer": askWords.dropped, full: askWords.failed, shut: askWords.locked, failed: askWords.failed, busy: askWords.failed });
  const broken = rig({ tell: () => Promise.reject(new Error("no desk")) });
  broken.show();
  assert.equal((await broken.press(true)).said, askWords.failed);
  assert.deepEqual(askSentences, Object.values(askWords));
  assert.equal(askWords.needsHim, "That one needs your voice or your phone");
  for (const words of askSentences) {
    assert.ok(ownSentences.has(words), words);
    assert.ok(words.length <= 110, words);
  }
});

test("in the app: a question Jarvis reports can be answered by a press, he's handed a fixed word, the press's own id and the question's, and it's gone once answered", { timeout: 30_000 }, async () => {
  let asks: PadAsks | undefined;
  const { app, modes } = await gadgetsApp({}, { asks: (made) => (asks = made) });
  assert.ok(asks !== undefined);
  const report = (yes: unknown) => app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity: "needs", muted: false, heard: null, said: null, yes } });
  const pad = { gadget: { id: "pad-1", kind: "pad" as const } };
  assert.equal(asks.view(), null);
  assert.deepEqual((await report({ counts: "voice", from: "room", ms: null, id: a, button: true })).json().takes, ["using", "yes", "button"]);
  assert.deepEqual(asks.view(), { id: a, can: true });
  const seen = (await app.inject({ url: "/wall/jarvis", headers: wall })).json();
  assert.deepEqual(Object.keys(seen.yes).sort(), ["ageMs", "counts", "from", "ms", "say"], "the screen's own reading of it is as it was");
  asks.shown(a, Date.now() - askGraceMs);
  assert.equal((await asks.answer(true, { ...pad, madeAt: Date.now() })).said, askWords.notThere, "with nobody collecting, it says so");
  const handed: JarvisAsk[] = [];
  const collect = async (outcome: string) => {
    for (;;) {
      const { ask } = (await app.inject({ url: "/gadgets/jarvis/next?mic=no", headers: jarvis })).json() as { ask: JarvisAsk | null };
      if (ask === null) continue;
      handed.push(ask);
      return (await app.inject({ method: "POST", url: `/gadgets/jarvis/${ask.id}/done`, headers: jarvis, payload: { outcome } })).statusCode;
    }
  };
  const first = collect("done");
  await pause(20);
  assert.deepEqual(await asks.answer(true, { ...pad, madeAt: Date.now() }), { ok: true, said: askWords.yes });
  assert.equal(await first, 200);
  assert.deepEqual(handed.map(({ id, ...rest }) => [/^[0-9a-f]{16}$/.test(id) && id !== a, rest]), [[true, { what: "yes", talk: null, question: a }]]);
  assert.equal(asks.view(), null);
  await report({ counts: "typed", from: "room", ms: null, id: b, button: false });
  const second = collect("late");
  await pause(20);
  assert.equal((await asks.answer(false, { ...pad, madeAt: Date.now() })).said, askWords.late);
  assert.equal(asks.view()?.id, b, "one that came too late, or to a chat that wasn't asking, doesn't shut the button while he's still asking");
  await second;
  await report({ counts: "voice", from: "room", ms: null, id: a.replace("aa", "cc"), button: true });
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.equal(asks.view(), null, "guest mode takes it down");
  assert.equal((await asks.answer(true, { ...pad, madeAt: Date.now() })).said, askWords.guests);
  await report(null);
  assert.equal((await report({ counts: "voice", from: "room", ms: null, id: a })).statusCode, 400, "an id without whether a button may isn't taken");
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis", headers: hub, payload: { activity: "needs", yes: { counts: "phone", from: "phone", ms: 1, id: a, button: true } } })).statusCode, 400, "nor one on a question from the phone");
  await app.close();
});

test("a controller joined to the phone counts as a pad, held to the same list, the same half second and the same guests", async () => {
  const phone = { gadget: { id: "phone", kind: "pad" as const } };
  const { state, told, asks, show } = rig();
  assert.equal((await asks.answer(true, { ...phone, madeAt: state.now })).said, askWords.notShown);
  show();
  assert.equal((await asks.answer(true, { ...phone, madeAt: state.now - askGraceMs })).said, askWords.tooSoon);
  assert.deepEqual([await asks.answer(true, { ...phone, madeAt: state.now }), told], [{ ok: true, said: askWords.yes }, ["yes a"]]);
  const door = rig({ asked: { counts: "voice", from: "room", ms: null, id: a, button: false } });
  door.show();
  assert.equal((await door.asks.answer(true, { ...phone, madeAt: door.state.now })).said, askWords.needsHim);
  const guests = rig({ guest: true });
  assert.equal((await guests.asks.answer(true, { ...phone, madeAt: guests.state.now })).said, askWords.guests);
});

test("a question's answer is kept in memory only, and given nowhere but in the controls' own files", async () => {
  const root = fileURLToPath(new URL("../../../src/", import.meta.url));
  const files = (await readdir(root, { recursive: true })).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
  const texts = Object.fromEntries(await Promise.all(files.map(async (name) => [name, await readFile(`${root}${name}`, "utf8")] as const)));
  const using = (pattern: RegExp) => files.filter((name) => pattern.test(texts[name])).sort();
  assert.deepEqual(using(/createPadAsks\(/), ["app.ts", "modules/controls/asks.ts"]);
  for (const name of using(/[aA]sks\)?\??\.answer\(/)) assert.ok(name.startsWith("modules/controls/"), `${name} answers for him: only a press, through the controls, may`);
  assert.deepEqual(using(/\.tell\b[^\n]*question|jarvisMoves\.tell/), ["app.ts", "modules/controls/asks.ts"]);
  assert.doesNotMatch(texts["modules/controls/asks.ts"], /node:fs|writeFile|saveAtomically|appendFile/);
  assert.deepEqual(moves.filter((move) => /yes|answer|(^|-)no(-|$)/.test(move.id)), [], "and no button can be set to say yes: it's only ever the choose button, while a question shows");
});
