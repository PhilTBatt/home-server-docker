import assert from "node:assert/strict";
import { test } from "node:test";
import { createSavedButtons } from "./buttons.js";
import { kindDefaults, padButtons } from "./defaults.js";
import type { Gadget } from "./gadgets.js";
import { createRunners, holdAfterMs, isNever, menuAgainMs, moveOf, moves, neverSaid, pageAgainMs, readRef, talkAfterMs, withFits, type RunAsk, type RunDone } from "./moves.js";
import { cleanFrom, createPresses, heldKey, lockedSaid, lostAfterMs, mostAgoMs, mostFromChars, mostFroms, mostWaiting, nothingSet, pressedEarly, readPress, type Press } from "./presses.js";
import { readButtonSet } from "./press-routes.js";

const pad: Gadget = { id: "pad-1", name: "Sofa pad", kind: "pad", addedAt: "2026-12-24T10:00:00.000Z", tokenAt: "2026-12-24T10:00:00.000Z" };

function rig(more: { locked?: () => boolean; saved?: string; answer?: (ask: RunAsk) => RunDone } = {}) {
  const ran: string[] = [];
  const timers: { at: number; work: () => void; off: boolean }[] = [];
  const clock = { now: 1_000_000 };
  const saved = createSavedButtons({ read: async () => more.saved ?? JSON.stringify({ v: 1, gadgets: {} }), save: async () => {} });
  const runners = createRunners();
  for (const group of ["wall", "tv", "house", "jarvis"] as const) {
    runners.register(group, async (ask) => {
      ran.push(`${ask.move.id}:${ask.how}${ask.with === undefined ? "" : `:${ask.with}`}`);
      return more.answer?.(ask) ?? { ok: true, said: ask.move.name };
    });
  }
  const presses = createPresses({ saved, runners, locked: more.locked ?? (() => false), now: () => clock.now, later: (ms, work) => {
    const timer = { at: clock.now + ms, work, off: false };
    timers.push(timer);
    return () => void (timer.off = true);
  } });
  let n = 0;
  const send = (button: string, action: Press["action"], extra: Partial<Press> = {}) => presses.press(pad, { boot: "bootbootboot", n: ++n, ago: 20, button, action, ...extra });
  const pass = async (ms: number) => {
    clock.now += ms;
    for (const timer of timers.splice(0)) {
      if (timer.off) continue;
      if (timer.at <= clock.now) timer.work();
      else timers.push(timer);
    }
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { presses, saved, ran, send, pass, clock, runners };
}

test("the list of moves has every move the brief names, each once, with a plain name, and nothing on the never-list", () => {
  assert.deepEqual(moves.map((move) => move.id), ["next-page", "previous-page", "next-tab", "previous-tab", "up", "close", "home", "open-page", "menu", "pick", "tell-me-more", "all-of-it", "what-buttons-do", "menu-up", "menu-down", "menu-left", "menu-right", "menu-close", "scene", "lights-on", "lights-off", "lights-switch", "lights-dim", "music-play-pause", "music-next", "music-previous", "music-volume", "music-playlist", "timer", "nunchuk-set", "talk", "stop-talking", "mute", "louder", "quieter"]);
  for (const move of moves) {
    assert.match(move.id, /^[a-z-]{1,32}$/);
    assert.match(move.name, /^[\x20-\x7E]{2,60}$/);
    assert.ok(move.suits.length > 0);
    assert.equal(isNever(move.id), false, move.id);
    assert.equal(moveOf(move.id), move);
  }
  for (const id of ["unmute", "door-open", "door-close", "open-door", "print-start", "start-print", "lockdown-undo", "undo-lockdown", "unlock", "buy", "buy-it", "order-filament", "delete-brain", "forget", "restart-server"]) assert.equal(isNever(id), true, id);
  assert.equal(moveOf("unmute"), null);
  assert.deepEqual([moveOf("next-page")?.again, moveOf("menu-left")?.again, moveOf("close")?.again, moveOf("talk")?.holdAfter], [pageAgainMs, menuAgainMs, undefined, talkAfterMs]);
  assert.deepEqual(["menu-up", "menu-down", "menu-left", "menu-right"].map((id) => [moveOf(id)?.name, moveOf(id)?.again]), [["Move the highlight up", 150], ["Move the highlight down", 150], ["Move the highlight left", 150], ["Move the highlight right", 150]], "a button he set to one of these keeps it: only the words changed");
  assert.deepEqual(["pick", "all-of-it", "what-buttons-do"].map((id) => [moveOf(id)?.name, moveOf(id)?.group, moveOf(id)?.suits]), [["Choose what's highlighted", "tv", ["press"]], ["Everything you can do with it", "tv", ["press", "hold"]], ["What every button does here", "tv", ["press", "hold"]]]);
});

test("the pad's default buttons are the settled ones, each naming a real move that suits a press or a hold, and the menu's own buttons are kept beside them", () => {
  const flat = Object.fromEntries(Object.entries(kindDefaults.pad.buttons).map(([button, set]) => [button, `${set.press?.move ?? ""}/${set.hold?.move ?? ""}`]));
  assert.deepEqual(flat, { "dpad-left": "menu-left/", "stick-left": "menu-left/", "dpad-right": "menu-right/", "stick-right": "menu-right/", "dpad-up": "menu-up/", "stick-up": "menu-up/", "dpad-down": "menu-down/", "stick-down": "menu-down/", a: "pick/", b: "close/home", x: "tell-me-more/", y: "all-of-it/", menu: "menu/", view: "what-buttons-do/", xbox: "home/", lb: "previous-tab/", rb: "next-tab/", lt: "stop-talking/", rt: "talk/talk", "rstick-left": "previous-page/", "rstick-right": "next-page/" });
  assert.deepEqual(padButtons.filter((button) => !(button in kindDefaults.pad.buttons)), ["ls", "rs", "share", "rstick-up", "rstick-down"], "and these stay free for him");
  const inMenu = Object.fromEntries(Object.entries(kindDefaults.pad.inMenu).map(([button, set]) => [button, `${set.press?.move ?? ""}/${set.hold?.move ?? ""}`]));
  assert.deepEqual(inMenu, { "dpad-up": "menu-up/", "stick-up": "menu-up/", "dpad-down": "menu-down/", "stick-down": "menu-down/", "dpad-left": "menu-left/", "stick-left": "menu-left/", "dpad-right": "menu-right/", "stick-right": "menu-right/", a: "pick/", b: "menu-close/home" }, "whatever he has set these to, they work the menu while it's up, so he's never stuck in it");
  for (const table of [kindDefaults.pad.buttons, kindDefaults.pad.inMenu]) {
    for (const [button, set] of Object.entries(table)) {
      assert.ok((padButtons as readonly string[]).includes(button), button);
      if (set.press !== undefined) assert.deepEqual(readRef(set.press, "press"), set.press, button);
      if (set.hold !== undefined) assert.deepEqual(readRef(set.hold, "hold"), set.hold, button);
    }
  }
});

test("a button can only be set to a move on the list that suits it, with what it takes and nothing else", () => {
  assert.deepEqual(readButtonSet({ press: { move: "open-page", with: "weather" }, hold: { move: "timer", with: 10 } }), { press: { move: "open-page", with: "weather" }, hold: { move: "timer", with: 10 } });
  assert.deepEqual(readButtonSet({}), {});
  for (const bad of [null, [], { press: { move: "unmute" } }, { press: { move: "door-open" } }, { press: { move: "nonsense" } }, { hold: { move: "next-page" } }, { press: { move: "open-page" } }, { press: { move: "open-page", with: "Not A Page" } }, { press: { move: "next-page", with: "weather" } }, { press: { move: "timer", with: 0 } }, { press: { move: "timer", with: 181 } }, { press: { move: "timer", with: "10" } }, { press: { move: "music-volume", with: 101 } }, { press: { move: "scene", with: "a b" } }, { press: { move: "close", extra: 1 } }, { tap: { move: "close" } }]) assert.equal(readButtonSet(bad), null, JSON.stringify(bad));
  const playlist = "spotify:playlist:0123456789abcdefghijAB";
  assert.deepEqual(readButtonSet({ press: { move: "music-playlist", with: playlist }, hold: { move: "music-playlist", with: playlist } }), { press: { move: "music-playlist", with: playlist }, hold: { move: "music-playlist", with: playlist } });
  assert.equal(readButtonSet({ turn: { move: "music-playlist" } }), null, "a dial can't play one");
  for (const odd of [undefined, "", 7, "0123456789abcdefghijAB", "spotify:playlist:0123456789abcdefghijA", "spotify:playlist:0123456789abcdefghijABC", "spotify:playlist:0123456789abcdefghij-B", `${playlist}\n`, ` ${playlist}`, "spotify:album:0123456789abcdefghijAB", "spotify:track:0123456789abcdefghijAB", "spotify:artist:0123456789abcdefghijAB", "https://open.spotify.com/playlist/0123456789abcdefghijAB", "My morning mix"]) assert.equal(readButtonSet({ press: { move: "music-playlist", with: odd } }), null, String(odd));
  assert.deepEqual([withFits("percent", 0), withFits("percent", 100), withFits("minutes", 180), withFits("playlist", "spotify:playlist:0123456789abcdefghijAB"), withFits("playlist", "https://example.com")], [true, true, true, true, false]);
});

test("a press has an exact shape: anything else, a turn without steps or steps without a turn, is refused; the device's own name is cleaned and capped", () => {
  const good = { boot: "abcd1234", n: 1, ago: 0, button: "dpad-left", action: "down" };
  assert.deepEqual(readPress(good), good);
  assert.deepEqual(readPress({ ...good, action: "turn", steps: -3, from: "Pad" }), { ...good, action: "turn", steps: -3, from: "Pad" });
  for (const bad of [null, [], { ...good, extra: 1 }, { ...good, boot: "short" }, { ...good, boot: "UPPERCASE1" }, { ...good, n: -1 }, { ...good, n: 1.5 }, { ...good, n: "1" }, { ...good, ago: -1 }, { ...good, button: "Dpad" }, { ...good, button: "x".repeat(25) }, { ...good, action: "press" }, { ...good, steps: 2 }, { ...good, action: "turn" }, { ...good, action: "turn", steps: 21 }, { ...good, action: "turn", steps: 0 }, { ...good, from: 7 }, { ...good, from: "x".repeat(481) }]) assert.equal(readPress(bad), null, JSON.stringify(bad));
  assert.equal(cleanFrom("  Xbox\u200b Wireless\u0007 Controller\n"), "Xbox Wireless Controller");
  assert.equal([...(cleanFrom("x".repeat(200)) ?? "")].length <= mostFromChars, true);
  assert.deepEqual([cleanFrom(""), cleanFrom(7), cleanFrom("\u200b")], [null, null, null]);
});

test("a press runs its move once and says what happened; a move that repeats says how often and runs on each again, and one that doesn't never repeats", async () => {
  const { send, ran } = rig();
  assert.deepEqual(await send("rstick-right", "down", { from: "Pad" }), { ok: true, did: "next-page", said: "Next page", again: pageAgainMs, hold: null, holding: false });
  assert.deepEqual(await send("rstick-right", "again"), { ok: true, did: "next-page", said: "Next page", again: pageAgainMs, hold: null, holding: false });
  assert.deepEqual(await send("rstick-right", "up"), { ok: true, did: null, said: "", again: null, hold: null, holding: false });
  assert.deepEqual((await send("a", "down")).again, null);
  assert.deepEqual(await send("a", "again"), { ok: true, did: null, said: "", again: null, hold: null, holding: false });
  assert.deepEqual(await send("a", "held"), { ok: true, did: null, said: "", again: null, hold: null, holding: false });
  assert.deepEqual(ran, ["next-page:press", "next-page:again", "pick:press"]);
  assert.deepEqual(await send("share", "down"), { ok: false, why: "nothing there", did: null, said: nothingSet, again: null, hold: null, holding: false });
  assert.equal((await send("lb", "turn", { steps: 2 })).why, "nothing there");
  assert.equal(ran.length, 3);
});

test("a press is never run twice or late: the same or a lower count, a boot that's been replaced, or one made over a second and a half ago does nothing", async () => {
  const { presses, ran } = rig();
  const press = (boot: string, n: number, ago = 10, action: Press["action"] = "down") => presses.press(pad, { boot, n, ago, button: "rstick-right", action });
  assert.equal((await press("firstboot", 5)).ok, true);
  for (const n of [5, 4, 0]) assert.deepEqual(await press("firstboot", n), { ok: false, why: "repeat", did: null, said: "", again: null, hold: null, holding: false });
  assert.equal((await press("firstboot", 6)).ok, true);
  assert.equal((await press("secondboot", 1)).ok, true, "a fresh start counts from the beginning");
  assert.equal((await press("firstboot", 99)).why, "repeat", "the boot before can't come back");
  assert.equal((await press("secondboot", 2, mostAgoMs)).ok, true);
  assert.deepEqual(await press("secondboot", 3, mostAgoMs + 1), { ok: false, why: "late", did: null, said: "", again: null, hold: null, holding: false });
  assert.equal((await press("secondboot", 3)).why, "repeat", "a late press still used its count");
  assert.equal((await press("secondboot", 4, mostAgoMs + 1, "again")).why, "late");
  assert.deepEqual(ran, ["next-page:press", "next-page:press", "next-page:press", "next-page:press"]);
});

test("a button with something set for a hold runs nothing on the way down: held runs the hold, letting go first runs the press, a late let-go runs neither", async () => {
  const { send, ran } = rig({ saved: JSON.stringify({ v: 1, gadgets: { "pad-1": { y: { press: { move: "home" }, hold: { move: "lights-off" } }, x: { hold: { move: "timer", with: 10 } } } } }) });
  const quietly = { ok: true, did: null, said: "", again: null, holding: false };
  const loaded = rig({ saved: JSON.stringify({ v: 1, gadgets: { "pad-1": { y: { press: { move: "home" }, hold: { move: "lights-off" } }, x: { hold: { move: "timer", with: 10 } } } } }) });
  await loaded.saved.load();
  assert.deepEqual(await loaded.send("y", "down"), { ...quietly, hold: holdAfterMs });
  assert.deepEqual(loaded.ran, []);
  assert.equal((await loaded.send("y", "held")).did, "lights-off");
  assert.deepEqual(await loaded.send("y", "up"), { ...quietly, hold: null });
  await loaded.send("y", "down");
  assert.equal((await loaded.send("y", "up")).did, "home");
  assert.equal((await loaded.send("y", "held")).did, null, "a held with no down before it runs nothing");
  await loaded.send("y", "down");
  assert.equal((await loaded.send("y", "up", { ago: mostAgoMs + 1 })).why, "late");
  await loaded.send("x", "down");
  assert.equal((await loaded.send("x", "up")).did, null, "no press set, so a tap does nothing");
  await loaded.send("x", "down");
  assert.equal((await loaded.send("x", "held")).said, "Start a timer");
  assert.deepEqual(loaded.ran, ["lights-off:hold", "home:press", "timer:hold:10"]);
  assert.deepEqual([(await send("rt", "down")).hold, ran], [talkAfterMs, []]);
});

test("Back acts on the way down even with a hold of Home on the same button, and letting go never does it a second time", async () => {
  const { send, ran, saved, presses } = rig();
  await saved.load();
  const quietly = { ok: true, did: null, said: "", again: null, hold: null, holding: false };
  assert.deepEqual(await send("b", "down"), { ok: true, did: "close", said: "Back", again: null, hold: holdAfterMs, holding: false }, "at once, and it says a hold is worth waiting for");
  assert.deepEqual(await send("b", "up"), quietly);
  await send("b", "down");
  assert.deepEqual(await send("b", "held"), { ok: true, did: "home", said: "Home", again: null, hold: null, holding: false });
  assert.deepEqual([await send("b", "up"), await send("b", "held")], [quietly, quietly]);
  assert.deepEqual(ran, ["close:press", "close:press", "home:hold"]);
  await send("b", "down");
  assert.deepEqual(await send("b", "up", { ago: mostAgoMs + 1 }), quietly, "its let-go told late is no refusal: there was nothing left to do");
  ran.length = 0;
  let menu = true;
  presses.menuUp(() => menu);
  assert.equal(await saved.set("pad-1", "b", { press: { move: "lights-off" }, hold: { move: "timer", with: 5 } }), "saved");
  assert.deepEqual([(await send("b", "down")).did, (await send("b", "up")).did], ["menu-close", null]);
  await send("b", "down");
  menu = false;
  assert.equal((await send("b", "up")).did, null, "the menu it closed was up when he pressed it, so letting go isn't a press of what he set it to");
  assert.deepEqual(ran, ["menu-close:press", "menu-close:press"]);
  assert.deepEqual([(await send("b", "down")).did, (await send("b", "up")).did], [null, "lights-off"], "with no menu up it's his own button again, and that one waits to see whether it's held");
});

test("only Back with a hold of Home is done early: anything else with a hold waits, since doing the press first couldn't be taken back", () => {
  const home = { move: "home" };
  assert.deepEqual([pressedEarly({ press: { move: "close" }, hold: home }), pressedEarly({ press: { move: "menu-close" }, hold: home })], [true, true]);
  for (const set of [{}, { press: { move: "close" } }, { hold: home }, { press: { move: "close" }, hold: { move: "talk" } }, { press: { move: "pick" }, hold: home }, { press: home, hold: { move: "close" } }, { press: { move: "talk" }, hold: { move: "talk" } }]) assert.equal(pressedEarly(set), false, JSON.stringify(set));
});

test("a hold that stays live is kept going by alive, ended by letting go, and ended by the hub itself when alive stops for three seconds", async () => {
  const { send, ran, pass } = rig({ answer: (ask) => (ask.move.id === "talk" && ask.how === "hold" ? { ok: true, said: "Listening", holding: true } : { ok: true, said: ask.move.name }) });
  await send("rt", "down");
  assert.deepEqual(await send("rt", "held"), { ok: true, did: "talk", said: "Listening", again: null, hold: null, holding: true });
  for (let n = 0; n < 5; n++) {
    await pass(1000);
    assert.equal((await send("rt", "alive")).holding, true);
  }
  assert.deepEqual(ran, ["talk:hold"]);
  assert.equal((await send("rt", "up", { ago: 5000 })).did, "talk", "letting go ends it even when the news is late");
  assert.deepEqual(ran, ["talk:hold", "talk:let-go"]);
  assert.equal((await send("rt", "alive")).holding, false);
  await send("rt", "down");
  await send("rt", "held");
  await pass(lostAfterMs - 1);
  assert.deepEqual(ran.slice(2), ["talk:hold"]);
  await pass(1);
  assert.deepEqual(ran.slice(2), ["talk:hold", "talk:lost"]);
  assert.equal((await send("rt", "up")).did, null, "it has already ended");
});

test("every let-go may arrive: one with no hold waiting is quiet, never a press and never an error, and a hold told late is neither a hold nor a tap", async () => {
  const { send, ran } = rig();
  const quietly = { ok: true, did: null, said: "", again: null, hold: null, holding: false };
  assert.equal((await send("xbox", "down")).did, "home");
  assert.deepEqual(await send("xbox", "up"), quietly);
  assert.deepEqual(await send("xbox", "up", { ago: mostAgoMs + 500 }), quietly, "a late let-go of a plain button is still just quiet");
  assert.deepEqual(await send("key-99", "up"), quietly, "so is one for a button with nothing set");
  assert.deepEqual(ran, ["home:press"]);
  await send("rt", "down");
  assert.equal((await send("rt", "held", { ago: mostAgoMs + 1 })).why, "late");
  assert.deepEqual(await send("rt", "up"), quietly, "the hold was dropped as late, so letting go isn't a tap");
  assert.deepEqual(ran, ["home:press"]);
});

test("a hold that was never finished doesn't make a later press run twice: every way down starts afresh, and so does a gadget that has started again", async () => {
  const { send, ran, saved, presses } = rig();
  await saved.load();
  assert.equal((await send("rt", "down")).hold, talkAfterMs);
  await saved.set("pad-1", "rt", { press: { move: "next-page" } });
  assert.equal((await send("rt", "down")).did, "next-page");
  assert.equal((await send("rt", "up")).did, null, "the let-go of a press that already ran runs nothing");
  assert.deepEqual(ran, ["next-page:press"]);
  await saved.set("pad-1", "rt", { press: { move: "talk" }, hold: { move: "talk" } });
  await send("rt", "down");
  assert.equal((await send("rt", "down", { ago: mostAgoMs + 1 })).why, "late");
  assert.equal((await send("rt", "up")).did, null, "a late way down leaves nothing waiting either");
  await send("rt", "down");
  assert.equal((await presses.press(pad, { boot: "anotherboot1", n: 1, ago: 20, button: "rt", action: "up" })).did, null, "a hold waiting before the gadget started again is forgotten");
  assert.deepEqual(ran, ["next-page:press"]);
});

test("what's kept for each device name is capped: only the newest waiting holds count, and past the most names a gadget may send, the oldest name's holds are dropped and ended", async () => {
  const { send, ran, pass } = rig({ answer: (ask) => (ask.move.id === "talk" && ask.how === "hold" ? { ok: true, said: "Listening", holding: true } : { ok: true, said: ask.move.name }) });
  await send("rt", "down", { from: "First" });
  for (let n = 0; n < mostWaiting; n++) await send("rt", "down", { from: `Pad ${n % (mostFroms - 1)}` });
  assert.equal((await send("rt", "up", { from: "First" })).did, "talk", "re-pressing the same few keeps the first");
  await send("rt", "down", { from: "Held" });
  assert.equal((await send("rt", "held", { from: "Held" })).holding, true);
  await send("rt", "down", { from: "Waits" });
  for (let n = 0; n < mostFroms; n++) await send("a", "alive", { from: `Crowd ${n}` });
  assert.deepEqual(ran, ["talk:press", "talk:hold", "talk:lost"], "the oldest name's live hold is ended as lost");
  assert.equal((await send("rt", "up", { from: "Waits" })).did, null, "and its waiting hold is no longer a tap");
  assert.equal((await send("rt", "alive", { from: "Held" })).holding, false);
  await pass(lostAfterMs + 1);
  assert.deepEqual(ran, ["talk:press", "talk:hold", "talk:lost"]);
  const many = rig();
  await many.saved.load();
  for (let n = 0; n <= mostWaiting; n++) assert.equal(await many.saved.set("pad-1", `key-${n}`, { press: { move: "home" }, hold: { move: "close" } }), "saved");
  for (let n = 0; n <= mostWaiting; n++) await many.send(`key-${n}`, "down");
  assert.deepEqual(many.ran, []);
  assert.equal((await many.send("key-0", "up")).did, null, "the oldest waiting hold was dropped");
  assert.equal((await many.send("key-1", "up")).did, "home");
});

test("two pads on one gadget keep their own holds: the same button on another pad neither taps, ends nor keeps alive the first one's", async () => {
  const { send, ran, pass } = rig({ answer: (ask) => (ask.move.id === "talk" && ask.how === "hold" ? { ok: true, said: "Listening", holding: true } : { ok: true, said: ask.move.name }) });
  const one = { from: "Pad" };
  const two = { from: "Pad 2" };
  assert.equal(heldKey("Pad", "rt") === heldKey("Pad 2", "rt") || heldKey(null, "rt-pad") === heldKey("pad", "rt"), false);
  assert.equal((await send("rt", "down", one)).hold, talkAfterMs);
  assert.equal((await send("rt", "up", two)).did, null, "the other pad's let-go isn't this pad's tap");
  assert.equal((await send("rt", "held", two)).did, null, "nor is its hold");
  assert.deepEqual(ran, []);
  assert.equal((await send("rt", "held", one)).holding, true);
  assert.equal((await send("rt", "down", two)).hold, talkAfterMs);
  assert.equal((await send("rt", "up", two)).did, "talk", "the second pad's own tap is a tap");
  assert.deepEqual(ran, ["talk:hold", "talk:press"]);
  assert.equal((await send("rt", "alive", two)).holding, false, "and it has no hold of its own to keep alive");
  await pass(lostAfterMs - 1000);
  assert.equal((await send("rt", "alive", one)).holding, true);
  assert.equal((await send("rt", "up", { ...two, ago: 5 })).did, null);
  assert.equal((await send("rt", "up", { ...one, ago: mostAgoMs + 2000 })).did, "talk", "the first pad's late let-go still ends its hold");
  assert.deepEqual(ran, ["talk:hold", "talk:press", "talk:let-go"]);
  await send("rt", "down", one);
  await send("rt", "held", one);
  await send("rt", "down");
  await send("rt", "held");
  await pass(lostAfterMs - 1);
  await send("rt", "alive");
  await pass(1);
  assert.deepEqual(ran.slice(3), ["talk:hold", "talk:hold", "talk:lost"], "only the pad that went quiet is ended by the hub");
});

test("a saved button that names something on the never-list is refused and nothing runs, even with a runner that would do it; a move that has gone says so", async () => {
  const saved = JSON.stringify({ v: 1, gadgets: { "pad-1": { a: { press: { move: "unmute" } }, b: { hold: { move: "door-open" } }, x: { press: { move: "long-gone" } }, y: { press: { move: "open-page" } } } } });
  const { presses, saved: store, ran, send } = rig({ saved });
  await store.load();
  assert.deepEqual(await send("a", "down"), { ok: false, why: "never", did: null, said: neverSaid, again: null, hold: null, holding: false });
  assert.equal((await send("b", "down")).why, "never");
  assert.equal((await send("x", "down")).why, "nothing there");
  assert.equal((await send("y", "down")).why, "nothing there", "a move that takes something does nothing without it");
  presses.takeOver(({ button }) => (button === "lb" ? { press: { move: "print-start" } } : null));
  assert.equal((await send("lb", "down")).why, "never");
  assert.deepEqual(ran, []);
});

test("locked down nothing runs and the press says why; while the menu is up the D-pad, A and B are the menu's whatever he set them to, and something that takes over a button comes first", async () => {
  let locked = true;
  let menu = false;
  const { presses, ran, send, saved } = rig({ locked: () => locked });
  await saved.load();
  for (const [button, move] of [["dpad-left", "previous-page"], ["a", "lights-on"], ["b", "lights-off"]]) assert.equal(await saved.set("pad-1", button, { press: { move } }), "saved");
  assert.deepEqual(await send("dpad-right", "down"), { ok: false, why: "locked", did: null, said: lockedSaid, again: null, hold: null, holding: false });
  assert.equal((await send("rt", "down")).why, "locked");
  assert.deepEqual(ran, []);
  locked = false;
  presses.menuUp(() => menu);
  assert.deepEqual([(await send("dpad-left", "down")).did, (await send("a", "down")).did, (await send("b", "down")).did], ["previous-page", "lights-on", "lights-off"]);
  menu = true;
  assert.deepEqual([(await send("dpad-left", "down")).did, (await send("stick-right", "down")).again, (await send("a", "down")).did, (await send("b", "down")).did, (await send("xbox", "down")).did], ["menu-left", menuAgainMs, "pick", "menu-close", "home"]);
  presses.takeOver(({ button }) => (button === "y" ? { press: { move: "pick" } } : null));
  assert.equal((await send("y", "down")).did, "pick");
});

test("a group nobody has registered says plainly it isn't here yet, and a runner that throws is a refusal, not an error", async () => {
  const runners = createRunners();
  assert.deepEqual([runners.there("tv"), runners.there("jarvis")], [false, false]);
  const saved = createSavedButtons({ read: async () => JSON.stringify({ v: 1, gadgets: {} }), save: async () => {} });
  const presses = createPresses({ saved, runners, locked: () => false });
  assert.deepEqual(await presses.press(pad, { boot: "bootboot", n: 1, ago: 0, button: "a", action: "down" }), { ok: false, why: "nothing there", did: "pick", said: "Choose what's highlighted isn't here yet", again: null, hold: null, holding: false });
  runners.register("tv", async () => {
    throw new Error("broken");
  });
  assert.deepEqual([runners.there("tv"), (await presses.press(pad, { boot: "bootboot", n: 2, ago: 0, button: "a", action: "down" })).why], [true, "failed"]);
});

test("the last presses are kept as button names only, a waiting reader is woken by the next one, and removing a gadget forgets them", async () => {
  const { presses, send } = rig();
  assert.deepEqual(presses.heard("pad-1"), { heardAt: null, from: null, seen: [] });
  await send("a", "down", { from: "Pad\u0000 one" });
  await send("a", "up");
  await send("rt", "alive");
  const live = presses.live("pad-1", 0);
  assert.deepEqual(live.presses.map((one) => [one.seq, one.button, one.action]), [[1, "a", "down"], [2, "a", "up"]]);
  assert.deepEqual(Object.keys(live.presses[0]).sort(), ["action", "at", "button", "seq"]);
  assert.deepEqual([presses.heard("pad-1").from, presses.heard("pad-1").seen], ["Pad one", ["a"]]);
  const waiting = presses.wait("pad-1", 2, 60_000);
  await send("b", "down");
  assert.deepEqual((await waiting).presses.map((one) => one.button), ["b"]);
  assert.deepEqual((await presses.wait("pad-1", 0, 0)).seq, 3);
  presses.forget("pad-1");
  assert.deepEqual(presses.live("pad-1", 0), { seq: 0, presses: [] });
});
