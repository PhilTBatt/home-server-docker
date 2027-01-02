import assert from "node:assert/strict";
import { test } from "node:test";
import { gadgetsApp, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import { createPictureAsk, pictureAllowedMs, mostPictureBytes, pictureHubOnly, pictureNotAsked, pictureShape, pictureWallOnly } from "./picture-ask.js";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

test("the server's script asks, the wall hears of it in the read it already makes, and what it sends goes straight back and nowhere else", async () => {
  const { app } = await gadgetsApp();
  const heard = async () => (await app.inject({ url: "/wall/jarvis?after=-1", headers: wall })).json();
  const send = (query: string, payload: Buffer | object, who: object = { headers: { ...wall, "content-type": "image/jpeg" } }) => app.inject({ method: "POST", url: `/wall/picture/shot${query}`, payload, ...who });
  assert.equal("picture" in (await heard()), false);
  assert.deepEqual((await send("?id=0a1b2c3d&page=home", jpeg)).json(), pictureNotAsked);
  for (const who of [{ headers: jarvis }, { cookies: phone, headers: page }]) assert.deepEqual((await app.inject({ method: "POST", url: "/wall/picture", ...who })).json(), pictureHubOnly);
  assert.equal((await app.inject({ method: "POST", url: "/wall/picture", headers: wall })).statusCode, 401, "the wall's own token can't ask for one");
  const asked = app.inject({ method: "POST", url: "/wall/picture", headers: hub });
  let id = "";
  while (id === "") id = (await heard()).picture?.id ?? "";
  for (const who of [{ headers: { ...hub, "content-type": "image/jpeg" } }, { headers: { ...jarvis, "content-type": "image/jpeg" } }]) assert.deepEqual((await send(`?id=${id}&page=home`, jpeg, who)).json(), pictureWallOnly);
  for (const [query, body] of [[`?id=${id}&page=home`, Buffer.from("not a picture")], [`?id=${id}&page=../x`, jpeg], [`?id=${id}`, jpeg]] as const) assert.deepEqual((await send(query, body)).json(), pictureShape);
  assert.equal((await send(`?id=${id}&page=home`, Buffer.alloc(mostPictureBytes + 1))).statusCode, 413);
  assert.deepEqual((await send("?id=ffffffff&page=home", jpeg)).json(), pictureNotAsked);
  assert.equal((await send(`?id=${id}&page=home`, jpeg)).statusCode, 204);
  const got = await asked;
  assert.deepEqual([got.statusCode, got.headers["content-type"], got.headers["x-wall-page"], got.rawPayload], [200, "image/jpeg", "home", jpeg]);
  assert.equal("picture" in (await heard()), false);
  await app.close();
});

function asker(refused: () => "guest" | "locked" | null = () => null) {
  const waiting: { run: () => void; ms: number }[] = [];
  const stirs = { times: 0 };
  const ask = createPictureAsk({ stir: () => void stirs.times++, refused, later: (run, ms) => void waiting.push({ run, ms }), newId: () => "0a1b2c3d" });
  return { ask, waiting, stirs };
}

test("with guests here or in a lockdown the wall isn't even asked, and one that comes in as they do is dropped", async () => {
  for (const why of ["guest", "locked"] as const) {
    const shut = asker(() => why);
    assert.deepEqual([await shut.ask.ask(), shut.ask.relay(), shut.stirs.times], [{ why }, null, 0]);
  }
  let now: "guest" | null = null;
  const { ask } = asker(() => now);
  const asked = ask.ask();
  now = "guest";
  assert.equal(ask.sent("0a1b2c3d", { page: "home", jpeg }), true);
  assert.deepEqual(await asked, { why: "guest" });
});

test("one screen saying no waits a moment for another's picture, and with no screen it says nobody answered", async () => {
  const two = asker();
  const asked = two.ask.ask();
  two.ask.sent("0a1b2c3d", { why: "asleep" });
  two.ask.sent("0a1b2c3d", { page: "home", jpeg });
  assert.deepEqual(await asked, { page: "home", jpeg });
  const one = asker();
  const no = one.ask.ask();
  assert.equal(one.ask.ask(), no, "two asks share one picture");
  one.ask.sent("0a1b2c3d", { why: "camera" });
  one.waiting[1]?.run();
  assert.deepEqual(await no, { why: "camera" });
  const none = asker();
  const silent = none.ask.ask();
  none.waiting[0]?.run();
  assert.deepEqual([await silent, none.ask.relay()], [{ why: "nobody" }, null]);
});

test("a fault report gets one only for 11 minutes after the server's script last asked, and one on its way when it says stop is dropped", async () => {
  let now = 0;
  const ask = createPictureAsk({ stir: () => {}, refused: () => null, later: () => {}, newId: () => "0a1b2c3d", now: () => now });
  assert.equal(ask.forReport(), null);
  ask.wanted();
  now = pictureAllowedMs - 1;
  const first = ask.forReport();
  ask.sent("0a1b2c3d", { page: "home", jpeg });
  assert.deepEqual(await first, { page: "home", jpeg });
  const second = ask.forReport();
  ask.unwanted();
  ask.sent("0a1b2c3d", { page: "home", jpeg });
  assert.deepEqual(await second, { why: "off" });
  ask.wanted();
  now += pictureAllowedMs;
  assert.equal(ask.forReport(), null);
});

test("the real hub gives none in guest mode, and none in a lockdown", async () => {
  const guests = await gadgetsApp({ MODES: "on" });
  await guests.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const locked = await gadgetsApp({}, { locked: true });
  for (const [app, why] of [[guests.app, "guest"], [locked.app, "locked"]] as const) {
    const reply = await app.inject({ method: "POST", url: "/wall/picture", headers: hub });
    assert.deepEqual([reply.statusCode, reply.json().why], [409, why]);
    await app.close();
  }
});
