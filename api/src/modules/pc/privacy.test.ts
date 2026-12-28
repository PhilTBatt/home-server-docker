import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrivacyStores } from "../privacy/stores.js";
import { emptyBuild } from "./model.js";
import { pcStore } from "./privacy.js";
import { createPcStore } from "./store.js";

test("saved PC builds are a store the privacy page takes as it is, counted in builds", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "pc-privacy-")), "pc.json");
  const store = createPcStore({ file });
  const stores = createPrivacyStores({ forgetOn: true });
  stores.add(pcStore(store, file));
  assert.deepEqual(stores.ids(), ["pc"]);
  await store.add("Example", emptyBuild(), "phone", new Date("2026-12-16T12:00:00.000Z"));
  const [row] = await stores.list(new Date());
  assert.deepEqual([row?.title, row?.items, row?.unit, row?.forget, row?.place, row?.oldest], ["Your saved PC builds", 1, "builds", "yes", "disk", "2026-12-16T12:00:00.000Z"]);
});

test("forgetting also clears a PC builds file that couldn't be read, so saving works again", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "pc-privacy-")), "pc.json");
  await writeFile(file, "not builds");
  const notes: string[] = [];
  const store = createPcStore({ file, note: (facts) => void notes.push(String(facts.event)) });
  await assert.rejects(store.add("Example", emptyBuild(), "phone", new Date()));
  const personal = pcStore(store, file);
  assert.equal((await personal.count(new Date())).items, null, "how many there were isn't known, so it doesn't say none");
  assert.equal(await personal.forget?.(new Date()), "forgot");
  assert.equal(await readFile(file, "utf8"), '{"builds":[],"open":null,"lessons":[]}\n');
  assert.equal((await store.add("Example", emptyBuild(), "phone", new Date())).rev, 1);
  assert.deepEqual(notes, ["bad file", "forgotten"]);
});
