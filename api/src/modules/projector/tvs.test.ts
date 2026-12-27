import assert from "node:assert/strict";
import { test } from "node:test";
import { mostTvs, readTvName, readTvs, tvIdOf, tvPairingFile, wallUrl } from "./tvs.js";

const lan = (host: string) => /^192\.168\.1\.\d+$/.test(host);

test("TVs are name@address pairs, the names lower case, at most 4", () => {
  assert.deepEqual(readTvs("", lan), []);
  assert.deepEqual(readTvs("Bedroom@192.168.1.31, spare room@192.168.1.32", lan), [
    { id: "bedroom", name: "bedroom", host: "192.168.1.31" },
    { id: "spare-room", name: "spare room", host: "192.168.1.32" },
  ]);
  assert.equal(readTvs(Array.from({ length: mostTvs + 1 }, (_, i) => `tv${i}a@192.168.1.${i + 10}`).join(","), lan), null);
  for (const bad of ["bedroom", "@192.168.1.3", "bedroom@8.8.8.8", "bedroom@192.168.1.3,bedroom@192.168.1.4", "a@192.168.1.3,b@192.168.1.3", "projector@192.168.1.3", "bedroom tv@192.168.1.3", "the den@192.168.1.3", "bed-room@192.168.1.3", "a b c d e@192.168.1.3"]) assert.equal(readTvs(bad, lan), null, bad);
});

test("lg: in front of a name makes it an LG TV, in the same list, and every line without it reads as it always did", () => {
  assert.deepEqual(readTvs("lg:Bedroom@192.168.1.31, spare room@192.168.1.32,LG: front room @192.168.1.33", lan), [
    { id: "bedroom", name: "bedroom", host: "192.168.1.31", kind: "lg" },
    { id: "spare-room", name: "spare room", host: "192.168.1.32" },
    { id: "front-room", name: "front room", host: "192.168.1.33", kind: "lg" },
  ]);
  assert.deepEqual(readTvs("lg@192.168.1.31,lg den@192.168.1.32", lan), [{ id: "lg", name: "lg", host: "192.168.1.31" }, { id: "lg-den", name: "lg den", host: "192.168.1.32" }], "a TV may still be called lg");
  for (const bad of ["lg:@192.168.1.3", "lg:bedroom", "lg:lg:bedroom@192.168.1.3", "sony:bedroom@192.168.1.3", "lg:bedroom@8.8.8.8", "lg:projector@192.168.1.3", "lg:den@192.168.1.3,den@192.168.1.4", "lg:den@192.168.1.3,kitchen@192.168.1.3"]) assert.equal(readTvs(bad, lan), null, bad);
});

test("a TV's name can't be the projector's, a bare tv, too long, or anything but plain words", () => {
  assert.equal(readTvName("  Living   Room "), "living room");
  for (const bad of ["", "projector", "tv", "kitchen tv", "the kitchen", "x".repeat(25), "café", "a/b"]) assert.equal(readTvName(bad), null, bad);
  assert.equal(tvIdOf("spare room"), "spare-room");
  assert.equal(tvPairingFile("spare-room"), "tv-spare-room.json");
});

test("the hub opens at the server's own name, or hub.home without one", () => {
  assert.equal(wallUrl("example-server"), "https://example-server/wall.html");
  assert.equal(wallUrl(undefined), "https://hub.home/wall.html");
});
