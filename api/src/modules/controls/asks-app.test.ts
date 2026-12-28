import assert from "node:assert/strict";
import { test } from "node:test";
import type { JarvisAsk } from "../gadgets/jarvis-desk.js";
import { fromServer, gadgetsApp, hub, jarvis, overHttps, page, phone, wall } from "../gadgets/test-app.js";
import { askGraceMs, askWords } from "./asks.js";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const idOf = (n: number) => n.toString(16).padStart(16, "0");

async function asked() {
  const { app, join, modes, gadgets } = await gadgetsApp({ TALK: "on", PICO_GADGETS: "on" });
  const { token } = await join();
  const handed: JarvisAsk[] = [];
  let going = true;
  const he = (async () => {
    while (going) {
      const { ask } = (await app.inject({ url: "/gadgets/jarvis/next?mic=no", headers: jarvis })).json() as { ask: JarvisAsk | null };
      if (ask === null) continue;
      handed.push(ask);
      await app.inject({ method: "POST", url: `/gadgets/jarvis/${ask.id}/done`, headers: jarvis, payload: { outcome: "done" } });
    }
  })();
  let made = 0;
  let n = 0;
  const polls: Promise<unknown>[] = [];
  const look = async (query = "") => (await app.inject({ url: `/wall/jarvis?screen=screen0001${query}`, headers: wall })).json() as { seq: number; controls: { ask?: { id: string; can: boolean } } };
  return {
    app,
    modes,
    handed,
    look,
    async shortcuts() {
      const added = await gadgets.add({ name: "Desk pad", kind: "shortcuts" }, new Date());
      return typeof added === "object" ? added.token : "";
    },
    async question(button: boolean) {
      const id = idOf(++made);
      await app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity: "needs", muted: false, heard: null, said: null, yes: { counts: "voice", from: "room", ms: null, id, button } } });
      return id;
    },
    async show(id: string) {
      const { seq } = await look();
      polls.push(app.inject({ url: `/wall/jarvis?after=${seq}&screen=screen0001&ask=${id}`, headers: wall }));
      await pause(20);
    },
    async press(button: string) {
      const send = async (action: string) => (await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { boot: "bootbootboot", n: ++n, ago: 0, button, action } })).json() as { ok: boolean; said: string };
      const down = await send("down");
      const up = await send("up");
      return down.said === "" ? up : down;
    },
    pad: (payload: object, who: object = { cookies: phone, headers: page }) => app.inject({ method: "POST", url: "/controls/pad", ...who, payload }),
    async end() {
      going = false;
      await he;
      await app.close();
      await Promise.all(polls);
    },
  };
}

test("A on a pad says yes to the question the TV is showing and B says no, but not in its first half second and never to one that isn't on his list", { timeout: 60_000 }, async () => {
  const one = await asked();
  const first = await one.question(true);
  assert.deepEqual((await one.look()).controls.ask, { id: first, can: true });
  const woken = await one.look("&step=0&after=-1");
  assert.equal((await one.press("a")).said, askWords.again, "the first press of a controller nobody has touched yet brings the question up");
  const next = (await one.look("&step=0&after=-1")) as unknown as { controls: { n: number; by: { kind: string } | null; steps: { do: string }[] } };
  assert.deepEqual([(woken.controls as { by?: unknown }).by ?? null, next.controls.by?.kind, next.controls.steps.map((step) => step.do)], [null, "pad", ["used"]], "the screen hears a pad's in use, so it draws the question");
  assert.equal((await one.press("b")).said, "Back", "and before it's drawn, B is the page's own Back, not a no he couldn't see");
  assert.equal(one.handed.length, 0);
  await one.show(first);
  assert.equal((await one.press("a")).said, askWords.tooSoon);
  await pause(askGraceMs);
  assert.deepEqual([(await one.press("a")).said, one.handed.map((ask) => [ask.what, ask.question])], [askWords.yes, [["yes", first]]]);
  assert.equal((await one.look()).controls.ask, undefined);
  const door = await one.question(false);
  await one.show(door);
  await pause(askGraceMs);
  assert.equal((await one.press("a")).said, askWords.needsHim);
  assert.deepEqual([(await one.press("b")).said, one.handed.at(-1)?.what], [askWords.no, "no"]);
  assert.equal(one.handed.length, 2);
  await one.end();
});

test("a shortcut pad's Back is Back while a question the TV hasn't drawn is up, and never a no", { timeout: 60_000 }, async () => {
  const one = await asked();
  const token = await one.shortcuts();
  await one.look("&step=0");
  await one.question(true);
  const reply = (await one.app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(token), payload: { boot: "deskdeskdesk", n: 1, ago: 0, button: "key-star", action: "down" } })).json() as { did: string | null; said: string };
  assert.deepEqual([reply.did, reply.said, one.handed.length], ["close", "Back", 0]);
  await one.end();
});

test("a controller joined to the phone answers too, by the same list and the same half second; its trackpad's taps stay for the page, and no other credential does", { timeout: 60_000 }, async () => {
  const one = await asked();
  const first = await one.question(true);
  await one.show(first);
  await pause(askGraceMs);
  for (const [who, as] of [["the hub's token", { headers: hub }], ["Jarvis's", { headers: jarvis }], ["the wall's", { headers: wall }], ["nobody", {}]] as const) {
    for (const [url, payload] of [["/controls/pad", { ago: 0, answer: first, yes: true }], ["/controls/press", { do: "choose" }], ["/controls/do", { screen: "screen0001", press: null, run: "pick" }]] as const) {
      const reply = await one.app.inject({ method: "POST", url, ...as, payload });
      assert.ok(reply.statusCode >= 400, `${who} at ${url}: ${reply.statusCode}`);
    }
  }
  assert.equal(one.handed.length, 0);
  assert.equal((await one.pad({ ago: 0, answer: idOf(99), yes: true })).statusCode, 409, "another question's answer isn't this one's");
  assert.equal((await one.pad({ ago: 1_000, answer: first, yes: true })).json().error, askWords.tooSoon);
  assert.deepEqual((await one.pad({ ago: 0, answer: first, yes: true })).json(), { ok: true, said: askWords.yes });
  const door = await one.question(false);
  await one.show(door);
  await pause(askGraceMs);
  assert.equal((await one.pad({ ago: 0, answer: door, yes: true })).json().error, askWords.needsHim);
  assert.equal((await one.pad({ ago: 0, answer: door, yes: false })).statusCode, 200);
  const last = await one.question(true);
  await one.show(last);
  await pause(askGraceMs);
  assert.equal((await one.app.inject({ method: "POST", url: "/controls/press", cookies: phone, headers: page, payload: { do: "choose" } })).statusCode, 200);
  assert.deepEqual(one.handed.map((ask) => [ask.what, ask.question]), [["yes", first], ["no", door]], "a tap on the trackpad is for what's highlighted");
  const guests = await one.question(true);
  await one.show(guests);
  await one.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  await pause(askGraceMs);
  assert.equal((await one.look()).controls.ask, undefined);
  assert.equal((await one.pad({ ago: 0, answer: guests, yes: true })).statusCode, 409);
  assert.equal(one.handed.length, 2);
  await one.end();
});
