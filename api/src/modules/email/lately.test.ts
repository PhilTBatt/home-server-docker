import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { emailKit } from "./look-stand-in.js";
import { toldKeptMs } from "./setup.js";
import { standInMail } from "./stand-in.js";
import { mostOpened } from "./store.js";

const dayMs = 86_400_000;
const at = Date.parse("2026-12-23T10:00:00.000Z");
const soon = () => AbortSignal.timeout(5_000);

test("the last 20 he opened can be opened again, newest first, with only an id and when on disk", async () => {
  const kit = emailKit({ mail: Array.from({ length: 24 }, (_, i) => standInMail({ id: `m${i}`, at: at - (i + 1) * dayMs, from: `Robin ${i} <robin@hill${i}.example>`, subject: `Bikes ${i}`, text: "Are you about?" })) });
  await kit.email.ready();
  for (let i = 0; i < 24; i += 1) {
    kit.clock.at += 1_000;
    assert.notEqual(await kit.email.opening.view(`a-m${i}`, soon()), null);
  }
  await kit.email.opening.view("a-m10", soon());
  assert.equal(await kit.email.opening.view("a-nothere", soon()), null);
  const lately = await kit.email.important.lately();
  assert.equal(lately.length, mostOpened);
  assert.equal((await kit.email.view()).lately, mostOpened);
  assert.deepEqual(lately.slice(0, 3).map((one) => [one.key, one.from, one.subject]), [["a-m10", "Robin 10", "Bikes 10"], ["a-m23", "Robin 23", "Bikes 23"], ["a-m22", "Robin 22", "Bikes 22"]]);
  await kit.store.save();
  const text = readFileSync(join(kit.dir, "judged.json"), "utf8");
  assert.ok(text.includes('"opened":[["a-m10",'));
  assert.doesNotMatch(text, /Robin|Bikes|hill\d/);
  kit.gmail.vanish("a", "m23");
  kit.clock.at += 11 * 60_000;
  assert.ok(!(await kit.email.important.lately()).some((one) => one.key === "a-m23"));
  await kit.email.forget();
  assert.deepEqual(await kit.email.important.lately(), []);
});

test("one with a code in it is in what he read lately by who it's from, without its subject", async () => {
  const kit = emailKit();
  await kit.email.ready();
  await kit.email.opening.view("a-code1", soon());
  assert.deepEqual((await kit.email.important.lately()).map((one) => [one.from, one.subject, one.secret, one.proved]), [["North Bank", null, true, true]]);
});

test("an answer that came from one email can be opened from the phone for ten minutes, and is gone at a lockdown", async () => {
  const kit = emailKit();
  await kit.looked();
  const got = await kit.email.question.ask("find my order number for the printer");
  assert.equal(got.key, "a-printer1");
  assert.deepEqual(kit.email.told().map(({ say, key }) => ({ say, key })), [got]);
  await kit.email.question.ask("what colour is the moon");
  assert.equal(kit.email.told().length, 1, "an answer from nowhere has nothing to open");
  kit.clock.at += toldKeptMs;
  assert.deepEqual(kit.email.told(), []);
  await kit.email.question.ask("find my order number for the printer");
  kit.email.clear();
  assert.deepEqual(kit.email.told(), []);
});

test("a security message on the list says who it's from only when Gmail proved it", async () => {
  const warning = (id: string, checks: "passed" | "none") => standInMail({ id, at: at - 3_600_000, from: `North Bank <alerts@${id}bank.example>`, subject: "New sign-in to your account", text: "There was a new sign-in to your account from a new device.", checks });
  const kit = emailKit({ mail: [warning("proved", "passed"), warning("doubted", "none")] });
  await kit.looked();
  const items = (await kit.email.view()).important;
  assert.deepEqual(items.map((one) => [one.key, one.proved, one.secret]).sort(), [["a-doubted", false, true], ["a-proved", true, true]]);
});

test("a reply that's gone takes the email off what's waiting for him at once", async () => {
  const kit = emailKit();
  await kit.looked();
  const listed = async () => (await kit.email.view()).important.map((one) => one.key);
  assert.ok((await listed()).includes("a-agent1"));
  const { replies } = kit.email.opening;
  const begun = await replies.begin("a-agent1", "Thursday's fine", "phone", soon());
  assert.ok("draft" in begun);
  await kit.until(() => replies.view(begun.draft)?.state === "ready");
  const ready = replies.ready(begun.draft, "Thursday's fine.");
  assert.ok(typeof ready === "object");
  assert.equal(await replies.send(begun.draft, ready.yes), "sent");
  assert.ok(!(await listed()).includes("a-agent1"));
});
