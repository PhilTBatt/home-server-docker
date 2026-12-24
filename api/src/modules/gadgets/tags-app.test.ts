import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { boardShared } from "../circuits/board-files.js";
import { gadgetParts, manifestOf } from "./pico.js";
import { gadgetsGuest, gadgetsLocked } from "./routes.js";
import { lockedSaid, nothingSet } from "./presses.js";
import { buttonLabels, isTagButton, tagLabel } from "./tags.js";
import { gadgetsApp, hub, jarvis, overHttps, page, phone } from "./test-app.js";

const on = { PICO_GADGETS: "on" };
const tagOne = "tag-0123456789";
const tagTwo = "tag-abcdef01e3";

function sender(app: Awaited<ReturnType<typeof gadgetsApp>>["app"], token: string) {
  let n = 0;
  return async (button: string, action = "down") => {
    const reply = await app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(token), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action } });
    assert.equal(reply.statusCode, 200, reply.body);
    return reply.json();
  };
}

async function roomBox(settings: Record<string, string> = on, more: { locked?: boolean } = {}) {
  const made = await gadgetsApp(settings, more);
  const box = await made.gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
  assert.ok(typeof box === "object");
  return { ...made, id: box.gadget.id, token: box.token, send: sender(made.app, box.token) };
}

test("a tag's name is the word tag and ten characters its reader made, and only its last two are ever a label", () => {
  assert.equal(isTagButton(tagOne), true);
  for (const not of ["tag-012345678", "tag-0123456789a", "tag-012345678G", "tag-", "a", "xtag-0123456789", "tag-0123456789 "]) assert.equal(isTagButton(not), false, not);
  assert.equal(tagLabel(tagOne), "Tag 89");
  assert.equal(tagLabel("dpad-up"), null);
  assert.deepEqual(buttonLabels([tagOne, "a", tagTwo, tagOne]), { [tagOne]: "Tag 89", [tagTwo]: "Tag e3" });
  for (const label of Object.values(buttonLabels([tagOne, tagTwo]))) assert.equal(label.replace("Tag ", "").length, 2);
});

test("the tags part is the reader's driver and the part, fetched only by a gadget that has it fitted, and it sends a name, never a number", async () => {
  const part = gadgetParts.find((one) => one.id === "tags");
  assert.deepEqual(part?.files, ["part_tags.py", "mfrc522.py"]);
  assert.deepEqual(part?.kinds, ["roombox", "shortcuts", "test"]);
  assert.deepEqual(manifestOf(["sensors", "tags"]).files.map((file) => file.name).slice(-2), ["part_tags.py", "mfrc522.py"]);
  assert.equal(manifestOf(["sensors"]).files.some((file) => file.name === "mfrc522.py" || file.name === "part_tags.py"), false, "not fitted, not loaded");
  const text = boardShared["part_tags.py"] ?? "";
  assert.ok(text.includes('return "tag-" + binascii.hexlify(link.keyed(key, number)[:5]).decode()'));
  assert.equal(/link\.(press|ask|readings)\([^)]*number/.test(text), false, "the number is never handed to the link");
  assert.equal(/print\([^)]*(number|button|key)\b/.test(text), false);
});

test("a tag nobody has set does nothing and is learnt: the phone sees its name and a short label, and gives it a move like any button", async () => {
  const { app, id, send, dir } = await roomBox();
  const first = await send(tagOne);
  assert.deepEqual([first.ok, first.why, first.said], [false, "nothing there", nothingSet]);
  assert.deepEqual(await send(tagOne, "up"), { ok: true, did: null, said: "", again: null, hold: null, holding: false });
  const seen = (await app.inject({ url: "/gadgets", cookies: phone })).json().gadgets.find((one: { id: string }) => one.id === id);
  assert.deepEqual(seen.seen, [tagOne]);
  assert.deepEqual(seen.labels, { [tagOne]: "Tag 89" });
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${tagOne}`, cookies: phone, headers: page, payload: { press: { move: "open-page", with: "server" } } })).statusCode, 200);
  const tapped = await send(tagOne);
  assert.deepEqual([tapped.ok, tapped.did], [true, "open-page"]);
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page?.id, "server");
  assert.equal((await send(tagOne, "up")).did, null, "taking the tag away runs nothing more");
  assert.equal((await send(tagTwo)).why, "nothing there", "another tag is another button");
  const kept = await readFile(join(dir, "gadget-buttons.json"), "utf8");
  assert.deepEqual(JSON.parse(kept).gadgets[id], { [tagOne]: { press: { move: "open-page", with: "server" } } });
  const after = (await app.inject({ url: "/gadgets", headers: jarvis })).json().gadgets.find((one: { id: string }) => one.id === id);
  assert.deepEqual(after.labels, { [tagOne]: "Tag 89", [tagTwo]: "Tag e3" });
  assert.equal((await app.inject({ method: "DELETE", url: `/gadgets/${id}/buttons/${tagOne}`, cookies: phone, headers: page })).statusCode, 200);
  assert.equal((await send(tagOne)).why, "nothing there", "back to nothing, like any button put back");
  await app.close();
});

test("a tag is a button, so the never-list holds for it and a move it can't have is refused when it's set", async () => {
  const { app, id } = await roomBox();
  for (const payload of [{ press: { move: "door-open" } }, { press: { move: "unmute" } }, { press: { move: "scene" } }, { press: { move: "open-page", with: "../x" } }]) assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${tagOne}`, cookies: phone, headers: page, payload })).statusCode, 400, JSON.stringify(payload));
  for (const who of [{ headers: hub }, { headers: jarvis }]) assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${tagOne}`, ...who, payload: { press: { move: "home" } } })).statusCode, 403, "only the phone's tap gives a tag something to do");
  await app.close();
});

test("in guest mode no tag is named or labelled anywhere, and in a lockdown a tap does nothing and nothing is read", async () => {
  const { app, id, send, modes } = await roomBox();
  await send(tagOne);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const listed = await app.inject({ url: "/gadgets", ...who });
    assert.deepEqual([listed.json().guest, listed.json().gadgets], [true, []]);
    assert.equal(listed.body.includes("tag-"), false);
  }
  assert.deepEqual((await app.inject({ url: `/gadgets/${id}/live`, cookies: phone })).json(), gadgetsGuest);
  assert.deepEqual([(await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${tagOne}`, cookies: phone, headers: page, payload: { press: { move: "home" } } })).statusCode], [409]);
  await app.close();
  const locked = await roomBox(on, { locked: true });
  assert.deepEqual(await locked.send(tagOne), { ok: false, why: "locked", did: null, said: lockedSaid, again: null, hold: null, holding: false });
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) assert.deepEqual((await locked.app.inject({ url: "/gadgets", ...who })).json(), gadgetsLocked);
  assert.deepEqual((await locked.app.inject({ url: `/gadgets/${locked.id}/live`, cookies: phone })).json(), gadgetsLocked);
  await locked.app.close();
});

test("with Pico gadgets switched off a room box's token is taken nowhere, so no tag does anything", async () => {
  const { app, token } = await roomBox({});
  const reply = await app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: tagOne, action: "down" } });
  assert.equal(reply.statusCode, 401);
  await app.close();
});

test("a tag's name is in no request line the hub logs: the routes that carry a button's name in their address, and the press itself, log only warnings", async () => {
  const { app, id, send } = await roomBox();
  const seen: Record<string, string | undefined> = {};
  app.addHook("onResponse", async (request) => {
    seen[`${request.method} ${request.routeOptions.url ?? ""}`] = request.routeOptions.logLevel;
  });
  await send(tagOne);
  await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${tagOne}`, cookies: phone, headers: page, payload: { press: { move: "home" } } });
  await app.inject({ method: "DELETE", url: `/gadgets/${id}/buttons/${tagOne}`, cookies: phone, headers: page });
  assert.deepEqual(seen, { "POST /gadgets/presses": "warn", "PUT /gadgets/:id/buttons/:button": "warn", "DELETE /gadgets/:id/buttons/:button": "warn" });
  await app.close();
});
