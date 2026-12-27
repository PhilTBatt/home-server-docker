import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";
import { askWords, cableKind, cableLastsMs, cableUnknown, cableUnproven, createCable, mostWaitedMs, notPassedOn, passerKind, pressWords } from "./cable.js";
import { createSavedButtons } from "./buttons.js";
import { gadgetKinds, type Gadget, type GadgetKind } from "./gadgets.js";
import { talkOff } from "./jarvis-moves.js";
import { createRunners } from "./moves.js";
import { picoOff } from "./pico-routes.js";
import { createPresses, lockedSaid, lostAfterMs, pressShape, readPress } from "./presses.js";
import { doorElsewhere, gadgetRoutes, serverOnlyKinds } from "./reach.js";
import { fromServer, gadgetsApp, hub, jarvis, overHttps, page, phone } from "./test-app.js";

const on = { PICO_GADGETS: "on" };
type Headers = Record<string, string>;

function heldByCable(now: () => number) {
  const runs: string[] = [];
  const timers: { ms: number; on: boolean; work: () => void }[] = [];
  const runners = createRunners();
  runners.register("jarvis", async (ask) => {
    runs.push(ask.how);
    return { ok: true, said: "Listening", ...(ask.how === "hold" ? { holding: true } : {}) };
  });
  const later = (ms: number, work: () => void) => {
    const timer = { ms, on: true, work };
    timers.push(timer);
    return () => void (timer.on = false);
  };
  return { runs, timers, presses: createPresses({ saved: createSavedButtons({ save: async () => {} }), runners, locked: () => false, now, later }) };
}
const mark = "0123456789abcdef";

function sealed(token: string, words: string): string {
  return createHmac("sha256", createHash("sha256").update(token).digest()).update(words).digest("hex");
}

async function house(settings: Record<string, string> = {}, more: { locked?: boolean; now?: () => Date } = {}) {
  const made = await gadgetsApp({ ...on, ...settings }, more);
  const pad = await made.join();
  const add = async (kind: GadgetKind, name: string) => {
    const added = await made.gadgets.add({ name, kind }, new Date());
    assert.ok(typeof added === "object");
    return { id: added.gadget.id, token: added.token };
  };
  const controller = await add("controller", "Sofa controller");
  const counts = new Map<string, number>();
  const press = async (headers: Headers, body: Record<string, unknown>) => {
    const boot = typeof body.boot === "string" ? body.boot : "bootbootboot";
    const n = typeof body.n === "number" ? body.n : (counts.get(boot) ?? 0) + 1;
    counts.set(boot, Math.max(n, counts.get(boot) ?? 0));
    return made.app.inject({ method: "POST", url: "/gadgets/presses", headers, payload: { ago: 5, action: "down", ...body, boot, n } });
  };
  const signed = (body: Record<string, unknown>, rest: { token?: string; mark?: string; id?: string } = {}) => {
    const boot = typeof body.boot === "string" ? body.boot : "bootbootboot";
    const one = { boot, n: (counts.get(boot) ?? 0) + 1, ago: 5, action: "down", ...body } as { boot: string; n: number; ago: number; button: string; action: string };
    return { ...one, for: controller.id, mark, proof: sealed(rest.token ?? controller.token, pressWords(rest.mark ?? mark, rest.id ?? controller.id, one)) };
  };
  const cabled = async (button: string, action = "down", rest: Record<string, unknown> = {}, waited = 0) => (await press(fromServer(pad.token), { ...signed({ button, action, ...rest }), waited })).json();
  const asked = (have?: string, token = controller.token) => `/gadgets/mine?for=${controller.id}&mark=${mark}&proof=${sealed(token, askWords(mark, controller.id, have ?? ""))}${have === undefined ? "" : `&have=${have}`}`;
  const onWall = async (): Promise<string | null> => (await made.app.inject({ url: "/wall/jarvis", headers: hub })).json().page?.id ?? null;
  return { ...made, pad, controller, add, press, signed, cabled, asked, onWall };
}

test("a press from the cable runs the controller's own button, with its own mapping, reply and screen, and lights that button and no other gadget's", async () => {
  const { app, pad, controller, cabled, onWall } = await house();
  const next = await cabled("right");
  assert.deepEqual([next.ok, next.did, next.said], [true, "menu-right", `Next page: ${next.screen.title}`]);
  assert.notEqual(await onWall(), null, "the wall moved");
  assert.deepEqual(Object.keys(next).sort(), ["again", "did", "hold", "holding", "ok", "said", "screen"], "the very reply it would have over Wi-Fi");
  await cabled("right", "up");
  const live = async (id: string) => (await app.inject({ url: `/gadgets/${id}/live?after=0`, cookies: phone, headers: page })).json().presses.map((one: { button: string; action: string }) => `${one.button} ${one.action}`);
  assert.deepEqual(await live(controller.id), ["right down", "right up"]);
  assert.deepEqual(await live(pad.id), [], "the pad service's own gadget heard nothing");
  const listed = (await app.inject({ url: "/gadgets", cookies: phone, headers: page })).json().gadgets as { id: string; heardAt: string | null; seen: string[] }[];
  assert.deepEqual(listed.map((one) => [one.id, one.heardAt !== null, one.seen]), [["pad-1", false, []], ["controller-1", true, ["right"]]]);
  const changed = await app.inject({ method: "PUT", url: `/gadgets/${controller.id}/buttons/x`, cookies: phone, headers: page, payload: { press: { move: "home" } } });
  assert.equal(changed.statusCode, 200, changed.body);
  assert.equal((await cabled("x")).did, "home", "a button changed on the phone is changed on the cable too");
  assert.equal((await cabled("dpad-right")).ok, false, "the pad's own buttons aren't the controller's");
  await app.close();
});

test("one press sent both ways runs once, whichever way comes first, and the count carries on across the two", async () => {
  const { app, controller, cabled, press, onWall } = await house();
  const wifi = async (n: number, action = "down") => (await press(overHttps(controller.token), { button: "right", action, n })).json();
  assert.equal((await wifi(1)).ok, true);
  const there = await onWall();
  const again = await cabled("right", "down", { n: 1 });
  assert.deepEqual([again.ok, again.why], [false, "repeat"]);
  assert.equal(await onWall(), there);
  assert.equal((await cabled("right", "up", { n: 2 })).ok, true);
  assert.equal((await cabled("right", "down", { n: 3 })).ok, true);
  const moved = await onWall();
  assert.notEqual(moved, there);
  assert.deepEqual([(await wifi(3)).why, (await wifi(2)).why], ["repeat", "repeat"]);
  assert.equal(await onWall(), moved);
  assert.equal((await wifi(4, "up")).ok, true);
  const late = await cabled("right", "down", { n: 5, ago: 1501 });
  assert.deepEqual([late.ok, late.why], [false, "late"]);
  const waited = await cabled("right", "down", { n: 6, ago: 1200 }, 301);
  assert.deepEqual([waited.ok, waited.why], [false, "late"], "what it waited in the port counts too, though it isn't what the controller signed");
  assert.equal((await cabled("right", "up", { n: 7 }, 300)).ok, true);
  assert.equal(await onWall(), moved);
  await app.close();
});

test("what the wall refuses over Wi-Fi it refuses by cable, in the same words: guest mode, lockdown, hold to talk switched off", async () => {
  const { app, modes, cabled } = await house();
  assert.equal((await cabled("y")).hold, 250);
  const talk = await cabled("y", "held");
  assert.deepEqual([talk.ok, talk.said, talk.holding], [false, talkOff, false]);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guest = await cabled("a");
  assert.deepEqual([guest.ok, guest.why, guest.screen.state, "menu" in guest.screen], [false, "guest", "guest", false]);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  await app.close();
  const shut = await house({}, { locked: false });
  await shut.lockdown?.lock("phone", new Date());
  const locked = await shut.cabled("right");
  assert.deepEqual([locked.ok, locked.why, locked.said, locked.screen], [false, "locked", lockedSaid, { state: "locked", title: "", up: false, at: -1, list: "0" }]);
  const mine = (await shut.app.inject({ url: shut.asked("0"), headers: fromServer(shut.pad.token) })).json();
  assert.deepEqual(mine.screen, { state: "locked", title: "", up: false, at: -1, list: "0" });
  await shut.app.close();
});

test("only the pad service may pass a press on: a controller, a room box or any other gadget naming another is refused, and so is every other token", async () => {
  const { app, pad, controller, add, press, signed, asked } = await house();
  const box = await add("roombox", "Room box");
  for (const token of [controller.token, box.token, (await add("shortcuts", "Keys")).token, (await add("test", "Test")).token]) {
    const answer = await press(overHttps(token), signed({ button: "right" }));
    assert.deepEqual([answer.statusCode, answer.json()], [403, notPassedOn], "even signed as it should be");
    for (const url of [`/gadgets/mine?for=${controller.id}`, asked("0")]) {
      const mine = await app.inject({ url, headers: overHttps(token) });
      assert.deepEqual([mine.statusCode, mine.json()], [403, notPassedOn]);
    }
  }
  for (const headers of [hub, jarvis]) assert.equal((await press(headers, signed({ button: "right" }))).statusCode, 403);
  const away = await press(overHttps(pad.token), signed({ button: "right" }));
  assert.deepEqual([away.statusCode, away.json()], [401, doorElsewhere], "and the pad's own token only from the server itself");
  assert.deepEqual([passerKind, serverOnlyKinds.includes(passerKind)], ["pad", true], "the one kind that passes presses on is one held to the server's own door");
  assert.deepEqual(gadgetRoutes.filter((route) => /cable|for/.test(route)), [], "no route was added for it");
  await app.close();
});

test("only for a controller that's on this hub: any other kind, a name nobody has and a removed one are refused", async () => {
  const { app, pad, controller, add, press, signed } = await house();
  const others = [await add("test", "Test"), await add("shortcuts", "Keys"), await add("roombox", "Box")].map((one) => one.id);
  for (const id of [...others, pad.id, "controller-9"]) {
    const answer = await press(fromServer(pad.token), { ...signed({ button: "right" }), for: id });
    assert.deepEqual([answer.statusCode, answer.json()], [404, cableUnknown], id);
    assert.deepEqual((await app.inject({ url: `/gadgets/mine?for=${id}`, headers: fromServer(pad.token) })).json(), cableUnknown, id);
  }
  for (const odd of ["", "..%2Fpads", "Controller-1", "controller-1&for=test-1"]) assert.equal((await app.inject({ url: `/gadgets/mine?for=${odd}`, headers: fromServer(pad.token) })).statusCode, 404, odd);
  assert.equal((await app.inject({ method: "DELETE", url: `/gadgets/${controller.id}`, cookies: phone, headers: page })).statusCode, 200);
  assert.equal((await press(fromServer(pad.token), signed({ button: "right" }))).statusCode, 404);
  await app.close();
});

test("with Pico gadgets switched off nothing is passed on, and the pad itself carries on", async () => {
  const { app, pad, controller, press, signed } = await house({ PICO_GADGETS: "off" });
  const answer = await press(fromServer(pad.token), signed({ button: "right" }));
  assert.deepEqual([answer.statusCode, answer.json()], [404, picoOff]);
  assert.deepEqual((await app.inject({ url: `/gadgets/mine?for=${controller.id}`, headers: fromServer(pad.token) })).json(), picoOff);
  assert.equal((await press(fromServer(pad.token), { button: "rstick-right" })).json().did, "next-page");
  await app.close();
});

test("a press may name one gadget, as an id, and never with the name of a device beside it", () => {
  const good = { boot: "bootbootboot", n: 1, ago: 0, button: "right", action: "down" };
  assert.deepEqual(readPress({ ...good, for: "controller-1" }), { ...good, lead: { for: "controller-1", waited: 0 } });
  const proof = "a".repeat(64);
  assert.deepEqual(readPress({ ...good, for: "controller-1", mark, proof, waited: 7 }), { ...good, lead: { for: "controller-1", mark, proof, waited: 7 } });
  for (const bad of [{ mark: "0123" }, { mark: 5 }, { mark: `${mark}\n` }, { proof: "a".repeat(63) }, { proof: "A".repeat(64) }, { proof: null }, { waited: -1 }, { waited: 1.5 }, { waited: "7" }, { waited: mostWaitedMs + 1 }]) assert.equal(readPress({ ...good, for: "controller-1", mark, proof, ...bad }), null, JSON.stringify(bad));
  for (const alone of [{ mark }, { proof }, { waited: 0 }]) assert.equal(readPress({ ...good, ...alone }), null, "a gadget's own press carries none of them");
  for (const bad of ["", "Controller", "a".repeat(25), "../x", 1, null, ["controller-1"]]) assert.equal(readPress({ ...good, for: bad }), null, String(bad));
  assert.equal(readPress({ ...good, for: "controller-1", from: "Some pad" }), null);
  assert.match(pressShape.error, /passes on a press from its cable with for/);
});

test("nothing from the cable is believed without the controller's own signature on exactly that press", async () => {
  const { app, pad, controller, press, signed, asked, onWall } = await house();
  const from = fromServer(pad.token);
  const there = await onWall();
  const refused = async (body: Record<string, unknown>, why: string) => {
    const answer = await press(from, body);
    assert.deepEqual([answer.statusCode, answer.json()], [403, cableUnproven], why);
  };
  const good = signed({ button: "right" });
  await refused({ ...good, proof: undefined }, "the right id and no proof");
  await refused({ ...good, mark: undefined }, "no mark");
  await refused({ ...good, proof: "f".repeat(64) }, "a made-up proof");
  await refused(signed({ button: "right" }, { token: pad.token }), "signed with the pad service's own token");
  await refused(signed({ button: "right" }, { token: createHash("sha256").update(controller.token).digest("hex") }), "signed with the hash as it's written in the file, not the key it stands for");
  await refused(signed({ button: "right" }, { mark: "f".repeat(16) }), "signed for another greeting");
  await refused(signed({ button: "right" }, { id: "controller-2" }), "signed for another controller");
  for (const [key, value] of Object.entries({ button: "y", action: "held", n: 2, ago: 6, boot: "anotherboot0" })) await refused({ ...good, [key]: value }, `a proof from another press: ${key}`);
  await refused({ ...good, action: "turn", steps: 1 }, "steps are signed as well");
  await refused({ ...good, proof: sealed(controller.token, askWords(mark, controller.id, "")) }, "a proof made for the screen's question is no use for a press");
  assert.equal(await onWall(), there, "and nothing ran");
  const heard = (await app.inject({ url: "/gadgets", cookies: phone, headers: page })).json().gadgets.find((one: { id: string }) => one.id === controller.id).heardAt;
  assert.equal(heard, null, "nor did it count as hearing from the controller, so its own count is untouched");
  assert.equal((await press(from, good)).json().did, "menu-right", "the very same press with its own proof runs");
  assert.equal((await press(from, good)).json().why, "repeat", "once");
  for (const url of [`/gadgets/mine?for=${controller.id}&have=0`, asked("0").replace(/proof=[0-9a-f]{8}/, "proof=00000000"), asked("0", pad.token), asked().concat("&have=0"), `/gadgets/mine?for=${controller.id}&mark=${mark}`, asked("0").replace(mark, "f".repeat(16)), `${asked("0")}&proof=${"0".repeat(64)}`]) {
    const mine = await app.inject({ url, headers: from });
    assert.deepEqual([mine.statusCode, mine.json()], [403, cableUnproven], url.slice(0, 60));
  }
  const bare = await app.inject({ url: `/gadgets/mine?for=${controller.id}`, headers: from });
  assert.deepEqual(bare.json(), { id: controller.id, kind: "controller" }, "asked with no proof the hub says only that there is such a controller");
  await app.close();
});

test("hold to talk by cable is the controller's own: started, kept alive and let go with signed presses, and never by one that isn't", async () => {
  const { app, pad, press, signed, cabled } = await house({ GADGETS_TALK_BUTTON: "on" });
  let next = app.inject({ url: "/gadgets/jarvis/next", headers: jarvis });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal((await cabled("y")).hold, 250);
  const forged = await press(fromServer(pad.token), { ...signed({ button: "y", action: "held" }), proof: "0".repeat(64) });
  assert.equal(forged.statusCode, 403);
  const holding = cabled("y", "held");
  const { ask, talkOn } = (await next).json();
  assert.deepEqual([ask.what, talkOn], ["talk", true]);
  assert.equal((await app.inject({ method: "POST", url: `/gadgets/jarvis/${ask.id}/done`, headers: jarvis, payload: { outcome: "listening" } })).statusCode, 200);
  assert.deepEqual([(await holding).ok, (await holding).holding], [true, true]);
  assert.equal((await cabled("y", "alive")).holding, true);
  next = app.inject({ url: "/gadgets/jarvis/next", headers: jarvis });
  assert.equal((await next).json().live, ask.id, "Jarvis hears it's still held");
  const letGo = cabled("y", "up");
  await app.inject({ method: "POST", url: `/gadgets/jarvis/${ask.id}/done`, headers: jarvis, payload: { outcome: "sent" } });
  assert.equal((await letGo).holding, false);
  const after = (await app.inject({ url: "/gadgets/jarvis/next", headers: jarvis, query: { mic: "no" } })).json();
  assert.equal(after.live, null, "and that it's let go");
  await app.close();
});

test("a hold by cable whose lead is pulled goes quiet, and the hub lets go of it by itself", async () => {
  let at = Date.parse("2026-12-24T12:00:00.000Z");
  const { presses, runs, timers } = heldByCable(() => at);
  const controller: Gadget = { id: "controller-1", name: "Sofa controller", kind: "controller", addedAt: "2026-12-24T12:00:00.000Z", tokenAt: "2026-12-24T12:00:00.000Z" };
  const send = (n: number, action: "down" | "held" | "alive") => presses.press(controller, { boot: "bootbootboot", n, ago: 0, button: "y", action });
  await send(1, "down");
  assert.equal((await send(2, "held")).holding, true);
  at += 1000;
  assert.equal((await send(3, "alive")).holding, true);
  assert.deepEqual(timers.filter((one) => one.on).map((one) => one.ms), [lostAfterMs]);
  await timers.filter((one) => one.on)[0].work();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(runs, ["hold", "lost"]);
});

test("the controller's screen by cable is what it reads for itself over Wi-Fi, and the pad is told which controllers are on the cable for twenty seconds", async () => {
  let at = Date.parse("2026-12-24T12:00:00.000Z");
  const { app, pad, controller, cabled, asked } = await house({}, { now: () => new Date(at) });
  const get = async (url: string, headers: Headers) => (await app.inject({ url, headers })).json();
  assert.deepEqual(await get("/gadgets/mine", fromServer(pad.token)), { id: pad.id, name: "Sofa pad", kind: "pad" }, "with nothing on the cable a pad reads what it always did");
  await get(`/gadgets/mine?for=${controller.id}`, fromServer(pad.token));
  assert.equal("cable" in (await get("/gadgets/mine", fromServer(pad.token))), false, "an id nobody has proved isn't a controller on the cable");
  for (const have of [undefined, "0"]) assert.deepEqual(await get(asked(have), fromServer(pad.token)), await get(`/gadgets/mine${have === undefined ? "" : `?have=${have}`}`, overHttps(controller.token)), String(have));
  assert.equal("screen" in (await get(asked(), fromServer(pad.token))), false, "asked plainly it is what a gadget keeps");
  assert.deepEqual((await get("/gadgets/mine", fromServer(pad.token))).cable, ["Sofa controller"]);
  assert.equal("cable" in (await get("/gadgets/mine", overHttps(controller.token))), false);
  at += cableLastsMs;
  assert.equal("cable" in (await get("/gadgets/mine", fromServer(pad.token))), false);
  await cabled("right");
  assert.deepEqual((await get("/gadgets/mine", fromServer(pad.token))).cable, ["Sofa controller"], "a press counts as hearing it");
  await app.close();
});

test("the guard by itself: the sender's kind, the switch, then the gadget, for every kind there is", () => {
  const gadget = (kind: GadgetKind): Gadget => ({ id: `${kind}-1`, name: kind, kind, addedAt: "2026-12-24T12:00:00.000Z", tokenAt: "2026-12-24T12:00:00.000Z" });
  const all = gadgetKinds.map(gadget);
  const find = (id: string) => all.find((one) => one.id === id) ?? null;
  const proves = () => true;
  const cable = createCable({ on: true, off: picoOff, gadgets: { find, proves } });
  for (const from of all) for (const to of all) {
    const answer = cable.whose(from, to.id);
    if (from.kind === passerKind && to.kind === cableKind) assert.deepEqual(answer, to);
    else assert.deepEqual(answer, from.kind === passerKind ? { code: 404, body: cableUnknown } : { code: 403, body: notPassedOn }, `${from.kind} for ${to.kind}`);
  }
  for (const id of [undefined, null, 7, ["controller-1"], {}, "CONTROLLER-1"]) assert.deepEqual(cable.whose(gadget("pad"), id), { code: 404, body: cableUnknown });
  assert.deepEqual(createCable({ on: false, off: picoOff, gadgets: { find, proves } }).whose(gadget("pad"), "controller-1"), { code: 404, body: picoOff });
  cable.whose(gadget("pad"), "controller-1");
  assert.deepEqual(cable.names(gadget("pad")), [], "being named isn't being heard");
  cable.asked(gadget("pad"), { for: "controller-1", mark, proof: "0".repeat(64) });
  assert.deepEqual(cable.names(gadget("pad")), ["controller"]);
  assert.deepEqual(cable.names(gadget("roombox")), []);
  cable.forget("controller-1");
  assert.deepEqual(cable.names(gadget("pad")), []);
});
