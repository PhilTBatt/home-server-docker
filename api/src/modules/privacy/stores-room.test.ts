import assert from "node:assert/strict";
import { test } from "node:test";
import { createPrivacyStores, mostStores, StoreRefused, type PersonalStore } from "./stores.js";

function store(id: string): PersonalStore {
  return { id, title: "A store", holds: "Something of yours", kept: "Until you forget it", place: "disk", count: async () => ({ items: 0, unit: "files", bytes: 0, oldest: null }), noForget: "It's only a test" };
}

test("the list of stores has room for the hub's own and fourteen more, takes exactly its most, and refuses the one after", async () => {
  const stores = createPrivacyStores({ forgetOn: false });
  for (let i = 0; i < mostStores; i += 1) stores.add(store(`store-${i}`));
  assert.equal(stores.ids().length, mostStores);
  assert.throws(() => stores.add(store("one-more")), (error: unknown) => error instanceof StoreRefused && error.message === `at most ${mostStores} stores`);
  assert.equal((await stores.list(new Date("2026-01-01T00:00:00Z"))).length, mostStores);
  assert.ok(mostStores >= 36 + 14, `${mostStores} leaves room for fourteen more`);
});
