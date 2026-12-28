import assert from "node:assert/strict";
import { test } from "node:test";
import { askWords, yesKinds } from "../controls/asks.js";
import { toldKinds } from "../controls/setup.js";
import { clipButtons, kindButtons, kindDefaults, padButtons } from "./defaults.js";
import { barredFor, moveOf } from "./moves.js";
import { gadgetParts, kindParts, manifestOf, readParts } from "./pico.js";
import { fromServer, gadgetsApp, jarvis, overHttps, page, phone, wall } from "./test-app.js";

const tv = "screen0001";

async function clipped(more: Parameters<typeof gadgetsApp>[1] = {}) {
  const made = await gadgetsApp({ PICO_GADGETS: "on", TALK: "on" }, more);
  const added = await made.app.inject({ method: "POST", url: "/gadgets/pico", cookies: phone, headers: page, payload: { kind: "clipon", name: "Clip-on", parts: ["wire", "follow"] } });
  assert.equal(added.statusCode, 201, added.body);
  const id = added.json().gadget.id as string;
  const token = await made.gadgets.reissue(id, new Date());
  let n = 0;
  const press = async (button: string, action = "down", ago = 5) => (await made.app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(token), payload: { boot: "clipclipclip", n: ++n, ago, button, action } })).json() as { ok: boolean; did: string | null; said: string; hold: number | null; again: number | null; follow?: { title: string; under: string; used: number | null } };
  type Seen = { seq: number; controls: { n: number; by?: { kind: string; buttons: Record<string, { press?: string }> } | null; steps?: { do: string }[] } };
  const poll = async (query = "", after = -1): Promise<Seen> => (await made.app.inject({ url: `/wall/jarvis?after=${after}&screen=${tv}${query}`, headers: wall })).json();
  return { ...made, id, token, press, poll };
}

test("the clip-on comes with the wire and the small screen, has a controller's buttons but no sticks, and A, B, X and Y do what he asked", async () => {
  const it = await clipped();
  const listed = (await it.app.inject({ url: "/gadgets", cookies: phone })).json().gadgets[0];
  assert.deepEqual([listed.kind, listed.parts, Object.keys(listed.options)], ["clipon", ["wire", "follow"], ["shifted", "playing", "jarvis"]]);
  assert.deepEqual([...listed.names].sort(), padButtons.filter((name) => !name.includes("stick")).sort());
  assert.deepEqual(["a", "b", "x", "y"].map((button) => listed.buttons[button]), [{ press: { move: "pick" } }, { press: { move: "close" } }, { press: { move: "menu" } }, { press: { move: "home" } }]);
  assert.deepEqual(kindButtons.clipon, clipButtons);
  assert.deepEqual(kindParts.clipon, ["wire", "follow"]);
  assert.deepEqual(manifestOf(["wire", "follow"]).files.map((file) => file.as), ["gadget_link.py", "gadget_main.py", "gadget_update.py", "part_wire.py", "part_oled.py", "part_follow.py"]);
  assert.deepEqual([readParts(["wire"], "clipon"), readParts(["wire"], "test"), readParts(["wire"], "littlescreen")], [["wire"], null, null]);
  assert.deepEqual(gadgetParts.filter((part) => part.kinds.includes("clipon")).map((part) => part.id), ["wire", "follow"], "the buttons are read before the screen is drawn");
  await it.app.close();
});

test("nothing it does out of the box listens to the room, though a button can be given that by hand", () => {
  const { buttons, inMenu } = kindDefaults.clipon;
  const used = [...Object.values(buttons), ...Object.values(inMenu)].flatMap((set) => [set.press, set.hold].flatMap((ref) => (ref === undefined ? [] : [ref.move])));
  assert.ok(used.length > 15 && used.every((move) => moveOf(move) !== null && moveOf(move)?.group !== "jarvis"), used.join());
  assert.equal(Object.values(buttons).some((set) => set.hold !== undefined), false, "and nothing is on a hold");
  assert.equal(barredFor("clipon", "talk", "rb"), false);
});

test("its presses move the highlight like a game pad's, the wall is told whose buttons they are, and its own screen has the answer in the same reply", async () => {
  const it = await clipped();
  await it.poll("&step=0&lit=Tomorrow");
  const did = [];
  for (const button of ["dpad-right", "a", "b", "x"]) {
    const reply = await it.press(button);
    await it.press(button, "up");
    did.push([reply.ok, reply.did]);
    assert.equal(reply.follow?.used, 0, button);
  }
  assert.deepEqual(did, [[true, "menu-right"], [true, "pick"], [true, "close"], [true, "menu"]]);
  const seen = await it.poll("&step=0&lit=Tomorrow");
  assert.deepEqual([seen.controls.by?.kind, seen.controls.by?.buttons.a, seen.controls.steps?.map((step) => step.do)], ["clipon", { press: "pick" }, ["right", "choose", "back", "menu"]]);
  assert.ok(toldKinds.includes("clipon"));
  await it.app.inject({ method: "POST", url: "/wall/page", headers: jarvis, payload: { page: "settings", by: "words" } });
  assert.deepEqual([(await it.press("y")).did, (await it.press("lt")).ok], ["home", false]);
  await it.app.close();
});

test("a button is changed on the Gadgets page like any other's", async () => {
  const it = await clipped();
  await it.poll("&step=0");
  const saved = await it.app.inject({ method: "PUT", url: `/gadgets/${it.id}/buttons/lt`, cookies: phone, headers: page, payload: { press: { move: "home" } } });
  assert.ok(saved.statusCode < 300, saved.body);
  assert.equal((await it.press("lt")).did, "home");
  await it.app.close();
});

test("its A can be the yes to Jarvis, held to a game pad's rules: not before the TV has shown the question, and the press that finds one waiting isn't it", async () => {
  const it = await clipped();
  await it.poll("&step=0");
  await it.app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity: "needs", muted: false, heard: null, said: null, yes: { counts: "voice", from: "room", ms: null, id: "0123456789abcdef", button: true } } });
  assert.deepEqual([(await it.press("a")).said, (await it.press("a")).said], [askWords.again, askWords.again]);
  assert.deepEqual(yesKinds, ["pad", "controller", "clipon"]);
  assert.equal((await it.press("b")).said, "Back", "and before the TV has drawn it B is the page's own Back, not a no he couldn't see");
  const pad = await it.join();
  const other = (await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: "a", action: "down" } })).json();
  assert.equal(other.said, askWords.again);
  await it.app.close();
});

test("joined by Bluetooth as well, one press is one step on the wall, by the clip-on's own buttons once the hub has heard both twice, until its reader says there's no controller", async () => {
  const it = await clipped();
  const pad = await it.join();
  let n = 0;
  const padPress = async (button: string) => (await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "padpadpadpad", n: ++n, ago: 5, button, action: "down", from: "Xbox Wireless Controller" } })).json() as { ok: boolean; did: string | null };
  const reads = (say: string) => it.app.inject({ url: `/gadgets/mine?follow=1&reads=${say}`, headers: overHttps(it.token) });
  await it.poll("&step=0");
  await reads("yes");
  const did = async (button: string) => [(await padPress(button)).did, (await it.press(button)).did];
  assert.deepEqual([await did("a"), await did("a"), await did("x")], [["pick", null], ["pick", null], [null, "menu"]]);
  const steps = (await it.poll("&step=0")).controls.steps?.map((step) => step.do);
  assert.deepEqual(steps, ["choose", "choose", "menu"]);
  await reads("no");
  assert.equal((await padPress("b")).did === null, false);
  await it.app.close();
});

test("with a question up it's the pad's A that's the yes, and the clip-on hearing the same press first is one press, whether or not they're known for one controller yet", async () => {
  const it = await clipped();
  const pad = await it.join();
  await it.poll("&step=0");
  let n = 1;
  const padPress = async (button: string) => (await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "padpadpadpad", n: ++n, ago: 5, button, action: "down" } })).json() as { said: string };
  await it.app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity: "needs", muted: false, heard: null, said: null, yes: { counts: "voice", from: "room", ms: null, id: "0123456789abcdef", button: true } } });
  assert.equal((await it.press("a")).said, askWords.again);
  const reply = (await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "padpadpadpad", n: 1, ago: 5, button: "a", action: "down" } })).json();
  assert.equal(reply.said, askWords.again, "it got as far as the question, which the TV hasn't drawn here");
  await it.app.inject({ url: "/gadgets/mine?follow=1&reads=yes", headers: overHttps(it.token) });
  await it.press("lb");
  await padPress("lb");
  assert.deepEqual([(await it.press("a")).said, (await padPress("a")).said], ["", askWords.again]);
  await it.app.close();
});
