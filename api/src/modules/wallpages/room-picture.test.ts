import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { myroomLook } from "./myroom.js";
import { createRoomPicture, noRoomPicture, pictureMost, roomLayers, roomPictureCallers, roomPictureGuest, roomPictureLocked, roomPictureRead, roomPictureRoutes, roomPictureStore } from "./room-picture.js";
import { createPrivacyStores } from "../privacy/stores.js";
import { wallReads } from "../wall/routes.js";

const webp = (more = "one") => Buffer.concat([Buffer.from("RIFF0000WEBP"), Buffer.from(more)]);

async function made(places?: string) {
  const folder = await mkdtemp(join(tmpdir(), "room-picture-"));
  for (const layer of roomLayers) await writeFile(join(folder, `${layer}.webp`), webp(layer));
  if (places !== undefined) await writeFile(join(folder, "places.json"), places);
  return { folder, picture: createRoomPicture({ folder }) };
}

test("a picture counts only once all three layers are there and small enough, and a new one has a new version", async () => {
  const { folder, picture } = await made('{"lamp":[0.25,0.4],"big":[0.5,0.3]}');
  const first = await picture.now();
  assert.match(first?.v ?? "", /^[0-9a-f]{16}$/);
  assert.deepEqual([first?.lamp, first?.big, await picture.now()], [[0.25, 0.4], [0.5, 0.3], first]);
  await utimes(join(folder, "lamp.webp"), 1, 1);
  assert.notEqual((await picture.now())?.v, first?.v);
  await writeFile(join(folder, "big.webp"), Buffer.alloc(pictureMost + 1));
  assert.deepEqual([await picture.now(), await picture.layer("big")], [null, null]);
  await rm(join(folder, "big.webp"));
  assert.equal(await picture.now(), null);
  assert.equal(await createRoomPicture({ folder: join(folder, "none") }).now(), null);
});

test("places that are missing, broken or off the picture leave the lamps without a ring, never the page without its picture", async () => {
  for (const places of [undefined, "{", "null", "[]", '{"lamp":[2,0],"big":["0.1",0]}', '{"lamp":[0.1],"big":5}', `{"lamp":[0.1,0.1],"x":"${"x".repeat(2000)}"}`]) {
    const { picture } = await made(places);
    const now = await picture.now();
    assert.deepEqual([now?.lamp, now?.big], [null, null], String(places).slice(0, 40));
  }
});

test("only the phone and the wall are given it, never a guest, in lockdown, or a file that isn't one of the three or isn't a picture", async () => {
  const { folder, picture } = await made();
  const now = { caller: "wall" as Caller, guest: false, locked: false };
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = now.caller));
  await app.register(roomPictureRoutes, { prefix: "/wall/room", picture, guest: () => now.guest, locked: () => now.locked });
  const ask = async (layer = "none") => {
    const answer = await app.inject({ url: `/wall/room/${layer}` });
    assert.equal(answer.headers["cache-control"], "no-store");
    return answer;
  };
  for (const caller of ["wall", "login"] as const) {
    now.caller = caller;
    const answer = await ask();
    assert.deepEqual([answer.statusCode, answer.headers["content-type"], answer.rawPayload.equals(webp("none"))], [200, "image/webp", true], caller);
  }
  for (const caller of ["jarvis", "hub"] as const) {
    now.caller = caller;
    const answer = await ask();
    assert.deepEqual([answer.statusCode, answer.json()], [403, roomPictureCallers], caller);
  }
  now.caller = "wall";
  for (const layer of ["places.json", "..%2Fnone", "x", "constructor"]) assert.deepEqual([(await ask(layer)).statusCode, (await ask(layer)).json()], [404, noRoomPicture], layer);
  await writeFile(join(folder, "lamp.webp"), "<svg>");
  assert.equal((await ask("lamp")).statusCode, 404);
  now.guest = true;
  assert.deepEqual([(await ask()).statusCode, (await ask()).json()], [409, roomPictureGuest]);
  now.locked = true;
  assert.deepEqual([(await ask()).statusCode, (await ask()).json()], [423, roomPictureLocked]);
  assert.ok(wallReads.has(roomPictureRead));
});

test("the room's page names his picture when there is one, and leaves it out when there isn't or it can't be read", async () => {
  const ask = { tab: null, guest: false, now: new Date("2026-12-22T18:25:00Z"), picked: null };
  const own = { v: "0123456789abcdef", lamp: null, big: null };
  const draw = async (picture?: () => Promise<typeof own | null>, guest = false) => (await myroomLook({ lights: async () => [], boards: () => [], picture })?.({ ...ask, guest }))?.tabs[0]?.body?.draw;
  assert.deepEqual((await draw(async () => own))?.picture, own);
  for (const none of [undefined, async () => null, async () => { throw new Error("no"); }]) assert.equal("picture" in ((await draw(none)) ?? {}), false);
  let asked = 0;
  await draw(async () => (asked++, own), true);
  assert.equal(asked, 0);
});

test("the picture is on what the hub knows about him while it's there, and forgetting it takes only its own files", async () => {
  const { folder, picture } = await made("{}");
  await writeFile(join(folder, "mine.txt"), "kept");
  const stores = createPrivacyStores({ forgetOn: true });
  stores.add(roomPictureStore(folder));
  const [row] = await stores.list(new Date());
  assert.deepEqual([row.id, row.items, row.unit, (row.bytes ?? 0) > 0, row.forget], ["room-picture", 4, "files", true, "yes"]);
  assert.equal("done" in (await stores.forget("room-picture", new Date())), true);
  assert.deepEqual([await picture.now(), stores.ids(), await readdir(folder)], [null, [], ["mine.txt"]]);
});
