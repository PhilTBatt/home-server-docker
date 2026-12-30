import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import type { ButtonYes } from "./button-yes.js";
import type { EarsAnswer, EarsCall } from "./ears-client.js";
import { buttonFreshMs, buttonLiveMs, buttonNextMs, buttonOutcomes, buttonWhats, lookingAsk, buttonsBackNote, buttonsOldEarsNote, buttonsOldHubNote, buttonsRefusedNote, buttonsUnreachableNote, buttonsUnreadNote, mostHoldMs, mostSayChars, onGadgetButton, outcomeOfPress, readButtonReply, watchGadgetButtons, type ButtonChat, type ButtonOutcome, type ButtonReply, type GadgetButtons, type GadgetEvent } from "./gadget-buttons.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));
async function settled() {
  for (let round = 0; round < 20; round++) await tick();
}

const a = "00000000000000aa";
const b = "00000000000000bb";
const answer = (status: number, more: Partial<EarsAnswer> = {}): EarsAnswer => ({ status, state: null, reason: null, error: null, seconds: null, last: null, ...more });
const refused = (error: string) => answer(409, { error });

function rig(more: { ears?: (path: string) => EarsAnswer | Error; noEars?: true; yes?: Pick<ButtonYes, "press">; tell?: (id: string, outcome: ButtonOutcome) => number | Error } = {}) {
  const closing = new AbortController();
  const clock = { now: 1_000_000 };
  const replies: (ButtonReply | Error)[] = [];
  const asked: number[] = [];
  let wake = () => {};
  const told: string[] = [];
  const earsCalls: string[] = [];
  const ears: EarsCall = async (method, path) => {
    earsCalls.push(`${method} ${path}`);
    const got = more.ears?.(path) ?? answer(200);
    if (got instanceof Error) throw got;
    return got;
  };
  const buttons = watchGadgetButtons({
    ask: async (signal, ms) => {
      asked.push(ms);
      while (replies.length === 0 && !signal.aborted) await new Promise<void>((resolve) => ((wake = resolve), signal.addEventListener("abort", () => resolve(), { once: true })));
      if (signal.aborted) throw new Error("closing");
      const next = replies.shift() as ButtonReply | Error;
      if (next instanceof Error) throw next;
      return next;
    },
    tell: async (id, outcome, level) => {
      const got = more.tell?.(id, outcome) ?? 200;
      if (got instanceof Error) throw got;
      told.push(`${id} ${outcome}${level === null ? "" : ` ${level}`}`);
      return got;
    },
    ears: more.noEars === true ? null : ears,
    yes: more.yes,
    signal: closing.signal,
    now: () => clock.now,
    wait: async () => {},
  });
  const events: GadgetEvent[] = [];
  void (async () => {
    for await (const event of buttons.events) events.push(event);
  })();
  const hub = async (ask: { id: string; what: string; talk?: string | null; question?: string; words?: string } | null, live: string | null = null, talkOn: unknown = true) => {
    replies.push({ status: 200, fields: { ask: ask === null ? null : { talk: null, ...ask }, live, ...(talkOn === "left out" ? {} : { talkOn }) } });
    wake();
    await settled();
  };
  const raw = async (reply: ButtonReply | Error) => {
    replies.push(reply);
    wake();
    await settled();
  };
  const end = async () => {
    closing.abort();
    wake();
    await buttons.closed;
    await settled();
  };
  return { buttons, hub, raw, told, earsCalls, events, asked, clock, end };
}

test("the lists match the hub's, and nothing Jarvis can be handed or can answer is an unmute", { timeout: 10_000 }, async () => {
  assert.deepEqual([...buttonWhats], ["talk", "tap", "stop-talking", "mute", "louder", "quieter", "looking", "yes", "no", "say"]);
  assert.deepEqual([...buttonOutcomes], ["listening", "sent", "nothing", "already", "muted", "wake off", "no chat", "speaking", "busy", "not ready", "guest", "most", "least", "done", "failed", "late", "refused"]);
  const hubDesk = await readFile(new URL("../../api/src/modules/gadgets/jarvis-desk.ts", import.meta.url), "utf8");
  assert.ok(hubDesk.includes(`export const jarvisWhats = [${buttonWhats.map((what) => `"${what}"`).join(", ")}] as const;`));
  assert.ok(hubDesk.includes(`export const jarvisOutcomes = [${buttonOutcomes.map((outcome) => `"${outcome}"`).join(", ")}] as const;`));
  const own = await readFile(new URL("../src/gadget-buttons.ts", import.meta.url), "utf8");
  assert.deepEqual([...new Set(own.match(/"\/[a-z/?=&-]+/g) ?? [])].sort(), ['"/mute?by=button', '"/state', '"/wake/talk'], "the only ears routes named outright are mute, the talk button, and reading whether it's muted");
  assert.deepEqual([...new Set(own.match(/`\/[a-z/]+/g) ?? [])].sort(), ["`/recording/cancel", "`/wake/talk"]);
  assert.doesNotMatch(own, /unmute(?! it| him)/i);
  assert.doesNotMatch(own, /recording\/start|wake\/follow|wake\/claim/);
});

test("the hub's answer is read strictly: an id, one of the fixed things to do, and nothing else is acted on", { timeout: 10_000 }, () => {
  assert.deepEqual(readButtonReply({ ask: null, live: null }), { ask: null, live: null, talkOn: false });
  assert.deepEqual(readButtonReply({ ask: { id: a, what: "talk", talk: a }, live: a, talkOn: true }), { ask: { id: a, what: "talk", talk: a }, live: a, talkOn: true });
  assert.deepEqual(readButtonReply({ ask: { id: a, what: "tap", talk: null, text: "say this" }, live: null, talkOn: true }), { ask: { id: a, what: "tap", talk: null }, live: null, talkOn: true }, "anything more is left behind");
  for (const word of [undefined, false, "true", "on", 1, null, {}]) assert.equal(readButtonReply({ ask: null, live: null, talkOn: word })?.talkOn, false, `only the hub's plain yes switches hold to talk on, not ${JSON.stringify(word)}`);
  for (const bad of [{}, { ask: null }, { ask: null, live: "x" }, { ask: { id: "A", what: "talk", talk: null }, live: null }, { ask: { id: a, what: "unmute", talk: null }, live: null }, { ask: { id: a, what: "talk", talk: null }, live: null }, { ask: { id: a, what: "talk", talk: b }, live: null }, { ask: { id: a, what: "mute", talk: a }, live: null }, { ask: [a], live: null }, { ask: "talk", live: null }]) assert.equal(readButtonReply(bad as Record<string, unknown>), null, JSON.stringify(bad));
});

test("a yes or a no names the question it's for, and is handed on only with one: anything else in its place is unreadable", { timeout: 10_000 }, async () => {
  const live = { live: null, talkOn: false };
  for (const what of ["yes", "no"]) {
    assert.deepEqual(readButtonReply({ ask: { id: a, what, talk: null, question: b, text: "say this" }, ...live }), { ask: { id: a, what, talk: null, question: b }, ...live });
    for (const question of [undefined, null, "", "B", `${b}0`, [b], 1]) assert.equal(readButtonReply({ ask: { id: a, what, talk: null, question }, ...live }), null, `${what} ${JSON.stringify(question)}`);
    assert.equal(readButtonReply({ ask: { id: a, what, talk: a, question: b }, ...live }), null);
  }
  assert.deepEqual(readButtonReply({ ask: { id: a, what: "mute", talk: null, question: b }, ...live })?.ask, { id: a, what: "mute", talk: null });
  const pressed: string[] = [];
  const { hub, told, earsCalls, events, end } = rig({ yes: { press: async (what, question, tell) => void pressed.push(`${what} ${question} ${await tell("done")}`) } });
  await hub({ id: a, what: "yes", question: b });
  await hub({ id: b, what: "no", question: a });
  assert.deepEqual([pressed, told, earsCalls, events], [[`yes ${b} true`, `no ${a} true`], [`${a} done`, `${b} done`], [], []], "straight to the question that's waiting: no microphone, and nothing left in the chat's queue");
  await end();
  const without = rig();
  await without.hub({ id: a, what: "yes", question: b });
  assert.deepEqual(without.told, [`${a} late`], "a chat that asks no questions this way says there's none");
  await without.end();
});

test("an example comes with the words to do, short and plain, and goes to the chat unless he's muted", { timeout: 10_000 }, async () => {
  const live = { live: null, talkOn: false };
  const words = "What's the time?";
  assert.deepEqual(readButtonReply({ ask: { id: a, what: "say", talk: null, words }, ...live }), { ask: { id: a, what: "say", talk: null, words }, ...live });
  for (const bad of [undefined, null, "", "  ", 3, [words], "x".repeat(mostSayChars + 1), "the time\nand more", "the\u2028time"]) assert.equal(readButtonReply({ ask: { id: a, what: "say", talk: null, words: bad }, ...live }), null, JSON.stringify(bad));
  assert.deepEqual(readButtonReply({ ask: { id: a, what: "mute", talk: null, words }, ...live })?.ask, { id: a, what: "mute", talk: null });
  const open = rig({ ears: () => answer(200, { state: "listening" }) });
  await open.hub({ id: a, what: "say", words });
  assert.deepEqual([open.events, open.earsCalls, open.told], [[{ kind: "gadget button", id: a, what: "say", words, at: 1_000_000 }], ["GET /state"], []]);
  await open.end();
  const muted = rig({ ears: () => answer(200, { state: "muted" }) });
  await muted.hub({ id: a, what: "say", words });
  assert.deepEqual([muted.events, muted.told], [[], [`${a} muted`]]);
  await muted.end();
});

test("what ears says to a press becomes one of the fixed words, and its own words go no further", { timeout: 10_000 }, () => {
  assert.equal(outcomeOfPress(answer(200, { id: 4 })), "listening");
  assert.equal(outcomeOfPress(answer(200, { seconds: 2 })), "sent");
  const words: [string, ButtonOutcome][] = [
    ["ears is muted", "muted"],
    ["ears has the wake word off, so set EARS_WAKE=on in ears/.env and start it again with bash host/ears.sh start", "wake off"],
    ["no Jarvis chat is waiting with JARVIS_EARS=wake, so nothing would take what you say", "no chat"],
    ["no Jarvis chat took the recording, so it was dropped. A chat needs JARVIS_EARS=wake, and one started before the talk button was added needs starting again", "no chat"],
    ["Jarvis is still speaking, so ears can't listen yet. Press again when he's finished", "speaking"],
    ["ears is already listening, so just speak: it sends what you say when you stop talking", "already"],
    ["ears is still sending the last recording, so press again in a moment", "busy"],
    ["ears is already recording", "busy"],
    ["ears hasn't heard the room yet, so it couldn't tell speech from it", "not ready"],
    ["something nobody expected", "failed"],
  ];
  for (const [error, outcome] of words) assert.equal(outcomeOfPress(refused(error)), outcome, error);
  assert.equal(outcomeOfPress(answer(404, { error: "No such route" })), "wake off");
});

test("a hold starts the room's talk button at ears, and ends that same recording when the hub stops saying it's live", { timeout: 10_000 }, async () => {
  const { buttons, hub, told, earsCalls, asked, end } = rig({ ears: (path) => (path === "/wake/talk" ? answer(200, { id: 7 }) : answer(200, { seconds: 3 })) });
  await hub({ id: a, what: "talk", talk: a }, a);
  assert.deepEqual([earsCalls, told, buttons.holding()], [["POST /wake/talk"], [`${a} listening`], a]);
  await hub(null, a);
  await hub(null, a);
  assert.deepEqual(earsCalls.length, 1, "while it's live nothing more is asked of ears");
  assert.deepEqual([asked[0], asked.at(-1)], [buttonNextMs, buttonLiveMs], "while holding he gives the hub three seconds to answer");
  await hub(null, null);
  assert.deepEqual([earsCalls, told, buttons.holding()], [["POST /wake/talk", "POST /wake/talk?end=7"], [`${a} listening`, `${a} sent`], null]);
  await hub(null, null);
  assert.equal(earsCalls.length, 2, "letting go once ends it once");
  await end();
});

test("a hold is ended when the hub can't be reached, when its answer can't be read, after thirty-five seconds, and when Jarvis closes", { timeout: 10_000 }, async () => {
  for (const lost of ["unreachable", "unread", "old hub", "too long", "closing", "another talk"]) {
    const { buttons, hub, raw, earsCalls, told, events, clock, end } = rig({ ears: (path) => (path === "/wake/talk" ? answer(200, { id: 9 }) : answer(200)) });
    await hub({ id: a, what: "talk", talk: a }, a);
    assert.equal(buttons.holding(), a, lost);
    if (lost === "unreachable") await raw(new Error("connect ECONNREFUSED"));
    if (lost === "unread") await raw({ status: 200, fields: { ask: "talk" } });
    if (lost === "old hub") await raw({ status: 404, fields: {} });
    if (lost === "too long") {
      clock.now += mostHoldMs + 1;
      await hub(null, a);
    }
    if (lost === "another talk") await hub(null, b);
    if (lost === "closing") await end();
    assert.deepEqual([earsCalls, buttons.holding()], [["POST /wake/talk", "POST /wake/talk?end=9"], null], lost);
    assert.deepEqual(told, lost === "another talk" || lost === "too long" ? [`${a} listening`, ...(lost === "another talk" ? [`${a} nothing`] : [])] : [`${a} listening`], lost);
    if (lost === "unreachable") assert.deepEqual(events, [{ kind: "gadget note", line: buttonsUnreachableNote("connect ECONNREFUSED") }]);
    if (lost === "unread") assert.deepEqual(events, [{ kind: "gadget note", line: buttonsUnreadNote }]);
    if (lost === "old hub") assert.deepEqual(events, [{ kind: "gadget note", line: buttonsOldHubNote }]);
    if (lost !== "closing") await end();
  }
});

test("a talk the hub has already dropped is never started, one the hub won't take the answer for is ended at once, and a second talk doesn't start over the first", { timeout: 10_000 }, async () => {
  const dropped = rig();
  await dropped.hub({ id: a, what: "talk", talk: a }, null);
  assert.deepEqual([dropped.earsCalls, dropped.told], [[], []]);
  await dropped.end();
  for (const tell of [() => 404, () => new Error("hub gone")]) {
    const late = rig({ ears: (path) => (path === "/wake/talk" ? answer(200, { id: 3 }) : answer(200)), tell });
    await late.hub({ id: a, what: "talk", talk: a }, a);
    assert.deepEqual([late.earsCalls, late.buttons.holding()], [["POST /wake/talk", "POST /wake/talk?end=3"], null]);
    await late.end();
  }
  const two = rig({ ears: (path) => (path === "/wake/talk" ? answer(200, { id: 3 }) : answer(200)) });
  await two.hub({ id: a, what: "talk", talk: a }, a);
  await two.hub({ id: b, what: "talk", talk: b }, b);
  assert.deepEqual(two.earsCalls, ["POST /wake/talk", "POST /wake/talk?end=3"], "the first is ended, and the second isn't started over it");
  await two.end();
});

test("muted, the wake word off, no chat and the rest are passed back as they are, nothing is held, and nothing tries again or unmutes", { timeout: 10_000 }, async () => {
  for (const [error, outcome] of [["ears is muted", "muted"], ["ears has the wake word off, so set EARS_WAKE=on", "wake off"], ["no Jarvis chat is waiting with JARVIS_EARS=wake", "no chat"], ["Jarvis is still speaking, so ears can't listen yet", "speaking"]] as const) {
    for (const what of ["talk", "tap"] as const) {
      const { buttons, hub, told, earsCalls, end } = rig({ ears: () => refused(error) });
      await hub({ id: a, what, talk: what === "talk" ? a : null }, what === "talk" ? a : null);
      assert.deepEqual([earsCalls, told, buttons.holding()], [["POST /wake/talk"], [`${a} ${outcome}`], null], `${what} ${outcome}`);
      await hub(null, null);
      assert.equal(earsCalls.length, 1);
      await end();
    }
  }
  const down = rig({ ears: () => new Error("Couldn't reach ears") });
  await down.hub({ id: a, what: "talk", talk: a }, a);
  assert.deepEqual([down.told, down.buttons.holding()], [[`${a} failed`], null]);
  await down.end();
  const none = rig({ noEars: true });
  await none.hub({ id: a, what: "tap" });
  await none.hub({ id: b, what: "mute" });
  assert.deepEqual(none.told, [`${a} no chat`, `${b} no chat`], "a chat with no wake word says no chat is listening, should an old hub hand it one");
  await none.end();
});

test("with hold to talk switched off at the hub, or a hub that doesn't say it's on, a talk or a tap he is handed opens no microphone", { timeout: 10_000 }, async () => {
  for (const word of [false, "left out", "true"]) {
    const { buttons, hub, told, earsCalls, end } = rig({ ears: () => answer(200, { id: 7 }) });
    await hub({ id: a, what: "talk", talk: a }, a, word);
    await hub({ id: b, what: "tap" }, null, word);
    assert.deepEqual([earsCalls, told, buttons.holding()], [[], [`${a} failed`, `${b} failed`], null], String(word));
    await hub({ id: a, what: "mute" }, null, word);
    assert.deepEqual(earsCalls, ["POST /mute?by=button"], "muting needs no switch: it only ever closes the microphone");
    await end();
  }
});

test("a press whose start ears never answered, or that the hub had dropped by the time it began, leaves no recording running: he looks, and cancels a talk-button one", { timeout: 10_000 }, async () => {
  for (const what of ["talk", "tap"] as const) {
    const silent = rig({ ears: (path) => (path === "/wake/talk" ? new Error("Ears didn't answer") : path === "/state" ? answer(200, { state: "recording", current: { id: 12, by: "button", claimed: true } }) : answer(200)) });
    await silent.hub({ id: a, what, talk: what === "talk" ? a : null }, what === "talk" ? a : null);
    assert.deepEqual([silent.earsCalls, silent.told, silent.buttons.holding()], [["POST /wake/talk", "GET /state", "POST /recording/cancel?id=12"], [`${a} failed`], null], what);
    await silent.end();
  }
  for (const current of [null, { id: 12, by: "wake" as const, claimed: true }, { id: 12, by: "follow" as const, claimed: true }]) {
    const others = rig({ ears: (path) => (path === "/wake/talk" ? new Error("Ears didn't answer") : answer(200, { state: "recording", current })) });
    await others.hub({ id: a, what: "tap" });
    assert.deepEqual(others.earsCalls, ["POST /wake/talk", "GET /state"], "a recording the wake word started is never his to cancel");
    await others.end();
  }
  const late = rig({ ears: (path) => (path === "/wake/talk" ? answer(200, { id: 4 }) : path === "/state" ? answer(200, { current: { id: 4, by: "button", claimed: true } }) : answer(200)), tell: () => 404 });
  await late.hub({ id: a, what: "tap" });
  assert.deepEqual(late.earsCalls, ["POST /wake/talk", "GET /state", "POST /recording/cancel?id=4"], "a tap the hub had dropped is cancelled, so the gadget wasn't told dropped while the room was recorded");
  await late.end();
});

test("mute acts before it tells the hub, the one press that does: a mute the hub turns down as late still muted him, and a mute ears refused is never told as done", { timeout: 10_000 }, async () => {
  const order: string[] = [];
  const late = rig({ ears: () => (order.push("ears"), answer(200, { state: "muted" })), tell: () => (order.push("hub"), 404) });
  await late.hub({ id: a, what: "mute" });
  assert.deepEqual([late.earsCalls, order, late.told], [["POST /mute?by=button"], ["ears", "hub"], [`${a} done`]], "ears was muted before the hub was told, and a 404 from the hub undoes nothing");
  await late.end();
  const turned = rig({ ears: () => answer(500, { error: "no" }) });
  await turned.hub({ id: b, what: "mute" });
  assert.deepEqual([turned.earsCalls, turned.told], [["POST /mute?by=button"], [`${b} failed`]]);
  await turned.end();
  const down = rig({ ears: () => new Error("ears is down") });
  await down.hub({ id: a, what: "mute" });
  assert.deepEqual(down.told, [`${a} failed`]);
  await down.end();
});

test("a tap presses the room's talk button once and holds nothing; mute asks ears to mute saying a button did it", { timeout: 10_000 }, async () => {
  const { buttons, hub, told, earsCalls, end } = rig({ ears: (path) => (path === "/wake/talk" ? answer(200, { id: 2 }) : answer(200, { state: "muted" })) });
  await hub({ id: a, what: "tap" });
  assert.deepEqual([earsCalls, told, buttons.holding()], [["POST /wake/talk"], [`${a} listening`], null]);
  await hub(null, null);
  assert.equal(earsCalls.length, 1, "a tap is never ended by Jarvis: ears sends it when he stops talking");
  await hub({ id: b, what: "mute" });
  assert.deepEqual([earsCalls.at(-1), told.at(-1)], ["POST /mute?by=button", `${b} done`]);
  await end();
});

test("an ears too old to end a recording, which starts one instead, has that one dropped at once and says to start ears again", { timeout: 10_000 }, async () => {
  const { hub, earsCalls, events, end } = rig({ ears: (path) => (path === "/wake/talk" ? answer(200, { id: 5 }) : path === "/wake/talk?end=5" ? answer(200, { id: 6 }) : answer(200)) });
  await hub({ id: a, what: "talk", talk: a }, a);
  await hub(null, null);
  assert.deepEqual(earsCalls, ["POST /wake/talk", "POST /wake/talk?end=5", "POST /recording/cancel?id=6"]);
  assert.deepEqual(events, [{ kind: "gadget note", line: buttonsOldEarsNote }]);
  await end();
  const broken = rig({ ears: (path) => (path === "/wake/talk" ? answer(200, { id: 5 }) : path.startsWith("/wake/talk?end") ? new Error("Ears didn't answer") : answer(200)) });
  await broken.hub({ id: a, what: "talk", talk: a }, a);
  await broken.hub(null, null);
  assert.deepEqual(broken.earsCalls, ["POST /wake/talk", "POST /wake/talk?end=5", "POST /recording/cancel?id=5"], "if ending fails, that one recording is cancelled");
  await broken.end();
});

test("stop him talking, louder and quieter go to the chat with the time they came, and the hub's trouble is noted once and once more when it's back", { timeout: 10_000 }, async () => {
  const { hub, raw, events, earsCalls, clock, end } = rig();
  await hub({ id: a, what: "louder" });
  await hub({ id: b, what: "stop-talking" });
  assert.deepEqual(events, [{ kind: "gadget button", id: a, what: "louder", at: clock.now }, { kind: "gadget button", id: b, what: "stop-talking", at: clock.now }]);
  assert.deepEqual(earsCalls, []);
  await raw({ status: 403, fields: {} });
  await raw({ status: 403, fields: {} });
  await hub(null, null);
  assert.deepEqual(events.slice(2), [{ kind: "gadget note", line: buttonsRefusedNote }, { kind: "gadget note", line: buttonsBackNote }]);
  await end();
});

function chat(more: Partial<ButtonChat> = {}, from = 60, taken = true) {
  const did: string[] = [];
  let level = from;
  const done: string[] = [];
  const buttons: GadgetButtons = { events: (async function* () {})(), done: async (id, outcome, at = null) => (done.push(`${id} ${outcome}${at === null ? "" : ` ${at}`}`), taken), holding: () => null, closed: Promise.resolve() };
  const with_: ButtonChat = {
    note: (line) => void did.push(`note ${line}`),
    guest: () => false,
    speaking: () => true,
    hush: async () => void did.push("hush"),
    levelAfter: (word) => Math.min(100, Math.max(10, level + word.by)),
    volume: async (word) => {
      if (word.kind !== "step") throw new Error("only steps");
      const next = Math.min(100, Math.max(10, level + word.by));
      did.push(`volume ${word.by}`);
      const say = next === level ? "As far as I go." : `${word.by < 0 ? "Quieter" : "Louder"}: ${next}.`;
      level = next;
      return say;
    },
    level: () => level,
    say: async (say) => void did.push(`say ${say}`),
    now: () => 50_000,
    ...more,
  };
  return { did, done, buttons, with: with_ };
}

test("in the chat, louder and quieter take the same step saying them aloud takes and say the same line; the ends, guest mode and no volumes say so; stop hushes him", { timeout: 10_000 }, async () => {
  const louder = chat();
  await onGadgetButton({ kind: "gadget button", id: a, what: "louder", at: 50_000 }, louder.buttons, louder.with);
  assert.deepEqual([louder.did, louder.done], [["hush", "volume 10", "say Louder: 70."], [`${a} done 70`]]);
  const quieter = chat({}, 10);
  await onGadgetButton({ kind: "gadget button", id: a, what: "quieter", at: 50_000 }, quieter.buttons, quieter.with);
  assert.deepEqual([quieter.did, quieter.done], [["hush", "volume -10", "say As far as I go."], [`${a} least 10`]]);
  const top = chat({}, 100);
  await onGadgetButton({ kind: "gadget button", id: a, what: "louder", at: 50_000 }, top.buttons, top.with);
  assert.deepEqual(top.done, [`${a} most 100`]);
  const guest = chat({ guest: () => true });
  await onGadgetButton({ kind: "gadget button", id: a, what: "louder", at: 50_000 }, guest.buttons, guest.with);
  assert.deepEqual([guest.did, guest.done], [[], [`${a} guest`]]);
  const none = chat({ volume: undefined });
  await onGadgetButton({ kind: "gadget button", id: a, what: "quieter", at: 50_000 }, none.buttons, none.with);
  assert.deepEqual([none.did, none.done], [[], [`${a} failed`]]);
  const order: string[] = [];
  const told = chat({ hush: async () => void order.push("hush") });
  told.buttons.done = async (id, outcome, at = null) => (order.push(`told ${outcome} ${at}`), true);
  await onGadgetButton({ kind: "gadget button", id: a, what: "louder", at: 50_000 }, told.buttons, told.with);
  await onGadgetButton({ kind: "gadget button", id: b, what: "stop-talking", at: 50_000 }, told.buttons, told.with);
  assert.deepEqual(order, ["told done 70", "hush", "told done null", "hush"], "the hub hears what is about to happen and takes it before anything is done");
  const stop = chat();
  await onGadgetButton({ kind: "gadget button", id: b, what: "stop-talking", at: 50_000 }, stop.buttons, stop.with);
  assert.deepEqual([stop.did, stop.done], [["hush"], [`${b} done`]]);
  const silent = chat({ speaking: () => false, guest: () => true });
  await onGadgetButton({ kind: "gadget button", id: b, what: "stop-talking", at: 50_000 }, silent.buttons, silent.with);
  assert.deepEqual(silent.done, [`${b} nothing`], "a guest can stop him too");
});

test("a press the hub has already dropped is never done behind the gadget's back: his volume stays where it was, nothing is said and he isn't hushed", { timeout: 10_000 }, async () => {
  for (const what of ["louder", "quieter", "stop-talking"] as const) {
    const dropped = chat({}, 60, false);
    await onGadgetButton({ kind: "gadget button", id: a, what, at: 50_000 }, dropped.buttons, dropped.with);
    assert.deepEqual([dropped.did, dropped.done.length, dropped.with.level()], [[], 1, 60], what);
  }
});

test("a press the chat gets to more than three seconds late is dropped, not done late, and a note is only written", { timeout: 10_000 }, async () => {
  const late = chat();
  await onGadgetButton({ kind: "gadget button", id: a, what: "louder", at: 50_000 - buttonFreshMs - 1 }, late.buttons, late.with);
  await onGadgetButton({ kind: "gadget button", id: b, what: "stop-talking", at: 50_000 - buttonFreshMs - 1 }, late.buttons, late.with);
  assert.deepEqual([late.did, late.done], [[], []]);
  await onGadgetButton({ kind: "gadget button", id: a, what: "louder", at: 50_000 - buttonFreshMs }, late.buttons, late.with);
  assert.equal(late.done.length, 1);
  await onGadgetButton({ kind: "gadget note", line: buttonsOldHubNote }, undefined, late.with);
  assert.equal(late.did.at(-1), `note ${buttonsOldHubNote}`);
  await onGadgetButton({ kind: "gadget button", id: a, what: "louder", at: 50_000 }, undefined, late.with);
  assert.equal(late.done.length, 1);
});

test("Tell me more from a gadget goes to the chat with no microphone touched: ears is only asked whether it's muted, and muted is told to the hub as it is", { timeout: 10_000 }, async () => {
  const open = rig({ ears: () => answer(200, { state: "idle" }) });
  await open.hub({ id: a, what: "looking" });
  assert.deepEqual([open.events, open.earsCalls, open.told], [[{ kind: "gadget button", id: a, what: "looking", at: 1_000_000 }], ["GET /state"], []]);
  await open.end();
  const muted = rig({ ears: () => answer(200, { state: "muted" }) });
  await muted.hub({ id: a, what: "looking" });
  assert.deepEqual([muted.events, muted.earsCalls, muted.told], [[], ["GET /state"], [`${a} muted`]]);
  await muted.end();
  const down = rig({ ears: () => new Error("ears isn't answering") });
  await down.hub({ id: a, what: "looking" });
  assert.deepEqual([down.events.length, down.told], [1, []], "it needs no microphone, so ears being away doesn't stop it");
  await down.end();
  const none = rig({ noEars: true });
  await none.hub({ id: b, what: "looking" });
  assert.deepEqual([none.events.length, none.earsCalls, none.told], [1, [], []]);
  await none.end();
  assert.equal(readButtonReply({ ask: { id: a, what: "looking", talk: a }, live: a }), null, "a looking is never a talk");
  assert.deepEqual(readButtonReply({ ask: { id: a, what: "looking", talk: null, say: "read this out" }, live: null }), { ask: { id: a, what: "looking", talk: null }, live: null, talkOn: false }, "no words come with it");
});

test("in the chat, Tell me more is asked in his own fixed words once the hub has taken the answer; busy, no way to ask, a press the hub dropped and a late one each ask nothing", { timeout: 10_000 }, async () => {
  const asked: string[] = [];
  const look = async (words: string) => void asked.push(words);
  const free = chat({ free: () => true, look });
  await onGadgetButton({ kind: "gadget button", id: a, what: "looking", at: 50_000 }, free.buttons, free.with);
  assert.deepEqual([free.done, asked, free.did], [[`${a} done`], [lookingAsk], []]);
  assert.equal(lookingAsk, "What am I looking at?");
  const busy = chat({ free: () => false, look });
  await onGadgetButton({ kind: "gadget button", id: a, what: "looking", at: 50_000 }, busy.buttons, busy.with);
  const unknown = chat({ look });
  await onGadgetButton({ kind: "gadget button", id: a, what: "looking", at: 50_000 }, unknown.buttons, unknown.with);
  assert.deepEqual([busy.done, unknown.done], [[`${a} busy`], [`${a} busy`]], "a chat in the middle of a question, or that can't say it's free, isn't interrupted");
  const none = chat({ free: () => true });
  await onGadgetButton({ kind: "gadget button", id: a, what: "looking", at: 50_000 }, none.buttons, none.with);
  assert.deepEqual(none.done, [`${a} failed`]);
  const dropped = chat({ free: () => true, look }, 60, false);
  await onGadgetButton({ kind: "gadget button", id: a, what: "looking", at: 50_000 }, dropped.buttons, dropped.with);
  assert.deepEqual(dropped.done, [`${a} done`]);
  const late = chat({ free: () => true, look });
  await onGadgetButton({ kind: "gadget button", id: a, what: "looking", at: 50_000 - buttonFreshMs - 1 }, late.buttons, late.with);
  assert.deepEqual([late.done, asked], [[], [lookingAsk]], "only the first of these was ever asked");
  const guest = chat({ guest: () => true, free: () => true, look });
  await onGadgetButton({ kind: "gadget button", id: b, what: "looking", at: 50_000 }, guest.buttons, guest.with);
  assert.deepEqual([guest.done, asked.length], [[`${b} done`], 2], "guests are answered as they are out loud: the chat's own code keeps a private page private");
});
