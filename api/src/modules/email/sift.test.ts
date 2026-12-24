import assert from "node:assert/strict";
import { test } from "node:test";
import { emailKit, mailboxOf200 } from "./look-stand-in.js";
import { secretLine } from "./secret.js";
import { createHeads, createSift, headKeptMs, toOf } from "./sift.js";
import { standInMail } from "./stand-in.js";
import type { RawMail } from "./types.js";

const soon = () => AbortSignal.timeout(20_000);

async function sifted() {
  const kit = emailKit();
  await kit.store.load();
  const listed = createHeads({ box: kit.box, now: () => kit.clock.at });
  return { kit, listed, sift: createSift({ box: kit.box, ask: kit.claude.ask, store: kit.store, listed, now: () => kit.clock.at }) };
}

test("a security message is marked as one from its first lines, before anything's asked of Claude, and never waits for him", async () => {
  const { kit, sift, listed } = await sifted();
  await sift.first("a", ["signin1", "code1"], "day", soon());
  await sift.first("b", ["code2"], "day", soon());
  assert.equal(listed.held(), 1, "only the one for the list is held ready for it");
  const { judged, waiting } = kit.store.data();
  assert.deepEqual(["a-signin1", "a-code1", "b-code2"].map((key) => [judged.get(key)?.secret, judged.get(key)?.verdict, judged.get(key)?.line, judged.get(key)?.tell]), [[true, "matters", secretLine, null], [true, "rest", secretLine, null], [true, "rest", secretLine, null]]);
  assert.equal(waiting.size, 0);
});

test("what he sent himself, drafts, spam and the bin are never judged or counted", async () => {
  const { kit, sift } = await sifted();
  await sift.first("a", ["sent1", "sent2", "spam1", "bin1"], "look", soon());
  assert.deepEqual([kit.store.data().judged.size, kit.store.data().waiting.size, kit.store.data().senders.size], [0, 0, 0]);
});

test("one that isn't from who it says is warned about and never waits for Claude, on its own words or its checks", async () => {
  const { kit, sift } = await sifted();
  await sift.first("a", ["fake1"], "look", soon());
  await sift.first("b", ["fake2"], "look", soon());
  const { judged, waiting } = kit.store.data();
  for (const key of ["a-fake1", "b-fake2"]) assert.ok((judged.get(key)?.warn ?? "").length > 0 && judged.get(key)?.verdict === "rest", key);
  assert.equal(waiting.size, 0);
});

test("who he's written to is learnt from To and Cc as fingerprints, and a thread he answered is marked with when", async () => {
  const { kit, sift } = await sifted();
  await sift.wrote("a", ["sent1", "sent2", "mot1"], soon());
  const data = kit.store.data();
  assert.deepEqual([...data.wrote.keys()].sort(), [kit.store.senderOf("robin@hills.example"), kit.store.senderOf("service@hillgarage.example")].sort());
  assert.equal(data.answered.get("a-talk1"), mailboxOf200(kit.clock.at).find((one) => one.id === "sent1")?.at);
  assert.equal(data.answered.has("a-mot1"), false, "an email he got isn't one he sent");
  const raw = { headers: [{ name: "TO", value: '"Hill, Robin" <Robin@Hills.example>, other@example.org' }, { name: "Cc", value: "third@example.org" }, { name: "Reply-To", value: "no@example.org" }] } as unknown as RawMail;
  assert.deepEqual(toOf(raw), ["robin@hills.example", "other@example.org", "third@example.org"]);
});

test("one he's answered never waits for Claude", async () => {
  const { kit, sift } = await sifted();
  await sift.wrote("a", ["sent1"], soon());
  await sift.first("a", ["friend1", "friend2"], "look", soon());
  const { judged, waiting } = kit.store.data();
  assert.deepEqual([judged.get("a-friend1")?.verdict, waiting.has("a-friend1"), waiting.has("a-friend2")], ["rest", false, true]);
});

test("a head is read from Gmail once in ten minutes, and not kept past a clear, even one that was on its way", async () => {
  const { kit, listed } = await sifted();
  await listed.get("a-mot1", soon());
  const asked = kit.gmail.seen.length;
  await listed.get("a-mot1", soon());
  assert.equal(kit.gmail.seen.length, asked);
  kit.clock.at += headKeptMs + 1;
  await listed.get("a-mot1", soon());
  assert.equal(kit.gmail.seen.length, asked + 1);
  const coming = listed.get("a-agent1", soon());
  listed.clear();
  assert.equal((await coming)?.subject, "The boiler at your flat");
  assert.equal(listed.held(), 0);
});

test("what a faker sends teaches the hub nothing about the real sender: a proved email still matters after its fakes were put down and stopped", async () => {
  const from = "Hillside Lettings <office@hillside.example>";
  for (const checks of ["none", "failed"] as const) {
    const kit = emailKit({ mail: [] });
    kit.claude.judge(() => true);
    await kit.email.ready();
    await kit.email.daily.tick();
    kit.clock.at += 60_000;
    for (const id of ["f1", "f2", "f3"]) kit.gmail.deliver(standInMail({ id, at: kit.clock.at, from, subject: "Your tenancy: boiler offer", text: "Your tenancy boiler offer. Reply by 5 January 2027.", checks }));
    await kit.email.daily.tick();
    for (const id of ["a-f1", "a-f2"]) await kit.email.important.notImportant(id);
    const { senders } = kit.email.opening;
    const rows = (await senders.view(AbortSignal.timeout(5_000))).senders;
    assert.deepEqual(rows.map((one) => [one.address, one.proved, one.total]), [["office@hillside.example", false, 3]], checks);
    assert.equal(rows[0].id, kit.store.senderOf("office@hillside.example", false));
    await senders.stop(rows[0].id, false, AbortSignal.timeout(5_000));
    const buzzed = kit.notes.length;
    kit.clock.at += 3 * 3_600_000;
    kit.gmail.deliver(standInMail({ id: "real", at: kit.clock.at, from, subject: "Your tenancy ends on 8 January 2027", text: "Your tenancy ends on 8 January 2027 unless you sign the renewal by 2 January." }), standInMail({ id: "f4", at: kit.clock.at, from, subject: "Your tenancy: boiler offer", text: "Your tenancy boiler offer.", checks }));
    await kit.email.daily.tick();
    assert.deepEqual([kit.email.important.ranked().map((one) => one.key), kit.notes.length - buzzed], [["a-real"], 1], checks);
    const inbox = async (id: string) => (await kit.box.head("a", id, AbortSignal.timeout(5_000)))?.labels.includes("INBOX");
    assert.deepEqual([await inbox("real"), await inbox("f4")], [true, false], checks);
    await kit.email.close();
  }
});
