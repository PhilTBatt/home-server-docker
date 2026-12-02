import assert from "node:assert/strict";
import { test } from "node:test";
import { numberedLog, tvsFor } from "./setup.js";

test("a TV's log lines carry its number in the list, never its name or address", () => {
  const lines: Array<[Record<string, unknown>, string]> = [];
  const log = numberedLog({ info: (fields, message) => lines.push([fields, message]), warn: (fields, message) => lines.push([fields, message]) }, 2);
  log.info?.({ projector: { open: "sent" } }, "projector: asked it to open the hub");
  log.warn?.({}, "projector: couldn't reach it, so nothing was sent");
  assert.deepEqual(lines, [[{ projector: { open: "sent" }, tv: 2 }, "projector: asked it to open the hub"], [{ tv: 2 }, "projector: couldn't reach it, so nothing was sent"]]);
});

test("each TV gets its own remote, named for it, and none connects until asked", async () => {
  const tvs = tvsFor({ list: [{ id: "spare-room", name: "spare room", host: "192.168.1.32" }], open: null }, {});
  assert.deepEqual(tvs.map((tv) => [tv.id, tv.name]), [["spare-room", "spare room"]]);
  assert.deepEqual(await tvs[0].remote.power(true), { refused: "The spare room TV isn't paired with the hub yet: press Pair, then type the code it shows" });
  tvs[0].remote.close();
});
