import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { after, test } from "node:test";
import { sameOrg } from "./domains.js";
import { createEmailBox } from "./gmail-box.js";
import { headOf } from "./head.js";
import { createOpening } from "./open-routes.js";
import { rigFolder } from "./open-stand-in.js";
import { standInSite } from "./outside-stand-in.js";
import { pretendingOf } from "./pretend.js";
import { forFull } from "./rules.js";
import { isSecret } from "./secret.js";
import { standInGmail, standInMail, type StandInWords } from "./stand-in.js";
import type { AskClaude, FullMail, Pulled } from "./types.js";
import { createUndo } from "./undo.js";
import { wordsOf } from "./words.js";

const at = Date.parse("2026-12-20T10:00:00Z");
const signal = AbortSignal.timeout(60_000);
const senderOf = (address: string) => createHash("sha256").update(address.toLowerCase()).digest("hex").slice(0, 16);
const news = "news@shop.example";
const signed = (address: string, covers = "from:subject:list-unsubscribe:list-unsubscribe-post") => [
  { name: "DKIM-Signature", value: `v=1; a=rsa-sha256; d=shop.example; s=s1; h=${covers}; bh=AAAA; b=AbCd1234EfGh5678` },
  { name: "List-Unsubscribe", value: `<mailto:stop@shop.example>, <${address}>` },
  { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" },
];

const sites = new Set<{ close(): Promise<void> }>();
after(async () => {
  for (const site of sites) await site.close().catch(() => undefined);
});

async function made(mail: StandInWords[], pull: Pulled[] = []) {
  let clock = at;
  const now = () => clock;
  const gmail = standInGmail({ mail: mail.map(standInMail), now });
  const box = createEmailBox({ auth: gmail.auth, fetcher: gmail.fetcher, now, wait: async (ms) => void (clock += ms) });
  const dir = await rigFolder();
  const site = await standInSite("shop.example", (_asked, reply) => void reply.end());
  sites.add(site);
  const asked: { mail: FullMail }[] = [];
  const ask = (async (work: { kind: string; mail: FullMail }) => {
    asked.push(work);
    return { answer: work.kind === "reply" ? { text: "Yes, Thursday's fine." } : { items: pull } };
  }) as unknown as AskClaude;
  const undo = createUndo({ box, file: join(dir, "undo.json"), now });
  const opening = createOpening({ box, ask, readers: { headOf, wordsOf, isSecret, pretendingOf, forFull, sameOrg }, undo, source: { why: () => null, tallies: () => [{ sender: senderOf(news), total: 12, unopened: 11, aMonth: 4, sample: "a-n1" }], senderOf, wroteTo: () => false }, guest: () => false, locked: () => false, jarvisThere: () => true, stoppedFile: join(dir, "stopped.json"), lookup: async () => ["93.184.215.14"], request: site.request, now, wait: async (ms) => void (clock += ms) });
  return { gmail, opening, undo, site, asked };
}

test("with the hub's real reader: one opened, read, archived and put back", async () => {
  const { gmail, opening, undo, site } = await made([{ id: "m1", threadId: "t1", at: at - 1000, from: "The Letting Agent <agent@lets.example>", subject: "Boiler", html: '<p>Is <a href="https://pay.elsewhere.example/x">www.example.com</a> alright on 14 January at 9.30am?</p><img src="https://lets.example/logo.png" width="200" height="60">' }]);
  const view = await opening.view("a-m1", signal);
  assert.ok(view !== null);
  assert.deepEqual([view.from, view.address, view.checked, view.subject, view.inbox, view.pictures, view.links.map((one) => [one.host, one.hides !== null]), view.replyTo, view.secret], ["The Letting Agent", "agent@lets.example", "passed", "Boiler", true, 1, [["pay.elsewhere.example", true]], "agent@lets.example", false]);
  assert.match(view.text, /alright on 14 January at 9\.30am\?/);
  assert.deepEqual(gmail.labels("a", "m1"), ["INBOX"]);
  const done = await opening.archive("a-m1", signal);
  assert.deepEqual(gmail.labels("a", "m1"), []);
  assert.deepEqual(await undo.run(done?.undo ?? "", signal), { count: 1 });
  assert.deepEqual(gmail.labels("a", "m1"), ["INBOX"]);
  assert.deepEqual(gmail.refused, []);
  await site.close();
});

test("with the hub's real reader: a sender is stopped only through a signed way, and every one of theirs archived with one undo", async () => {
  const mail: StandInWords[] = [
    ...Array.from({ length: 130 }, (_one, n) => ({ id: `n${n + 1}`, at: at - n * 1000, from: `Shop News <${news}>`, headers: signed("https://shop.example/stop?id=1") })),
    { id: "work", account: "b", at, from: `Shop News <${news}>`, headers: signed("https://shop.example/stop?id=1", "from:subject") },
    { id: "thief", at, from: `"${news}" <thief@evil.example>` },
    { id: "longer", at, from: `Shop <${news}.evil.example>` },
  ];
  const { gmail, opening, undo, site } = await made(mail);
  const view = await opening.senders.view(signal);
  assert.deepEqual(view.senders.map((one) => [one.address, one.stop, one.suspicious]), [[news, "one-press", false]]);
  const stopped = await opening.senders.stop(senderOf(news), false, signal);
  assert.ok(stopped !== "unknown" && "how" in stopped && stopped.how === "asked");
  assert.deepEqual(site.asked.map((one) => [one.method, one.url, one.body]), [["POST", "/stop?id=1", "List-Unsubscribe=One-Click"]]);
  const archived = await opening.senders.archive(senderOf(news), signal);
  assert.ok(archived !== "unknown" && archived.undo !== null);
  assert.equal(archived.count, 131);
  assert.ok(["thief", "longer"].every((id) => gmail.labels("a", id).includes("INBOX")));
  assert.ok(!gmail.labels("b", "work").includes("INBOX"));
  assert.deepEqual(await undo.run(archived.undo, signal), { count: 131 });
  assert.ok(gmail.labels("a", "n130").includes("INBOX") && gmail.labels("b", "work").includes("INBOX"));
  await site.close();
});

test("with the hub's real reader: a reply lands in the same conversation, once, even when Google's answer is lost", async () => {
  for (const lost of [false, true]) {
    const { gmail, opening, site, asked } = await made([{ id: "m1", threadId: "t1", at: at - 1000, from: "The Letting Agent <agent@lets.example>", subject: "=?UTF-8?Q?Caf=C3=A9_boiler?=", text: "Is Thursday alright?" }]);
    const begun = await opening.replies.begin("a-m1", "yes, Thursday's fine", "phone", signal);
    assert.ok("draft" in begun);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.match(asked[0].mail.text, /Is Thursday alright\?/);
    const ready = opening.replies.ready(begun.draft, "Yes, Thursday\u2019s fine.\n\nSee you then");
    assert.ok(typeof ready === "object");
    if (lost) gmail.fault("lost-after", { on: "send" });
    assert.equal(await opening.replies.send(begun.draft, ready.yes), "sent");
    assert.equal(await opening.replies.send(begun.draft, ready.yes), "sent");
    assert.equal(gmail.outbox.length, 1);
    const [mail] = gmail.outbox;
    const header = (name: string) => mail.headers.find((one) => one.name === name)?.value;
    assert.deepEqual([mail.threadId, mail.text, header("From"), header("To"), header("In-Reply-To"), header("References")], ["t1", "Yes, Thursday\u2019s fine.\r\n\r\nSee you then\r\n", "first@example.com", "agent@lets.example", "<m1@lets.example>", "<m1@lets.example>"]);
    assert.equal(ready.subject, "Re: Caf\u00e9 boiler");
    await site.close();
  }
});

test("with the hub's real reader: a send Google never took is said to be unsure, and nothing's sent behind his back", async () => {
  const { gmail, opening, site } = await made([{ id: "m1", at: at - 1000 }]);
  const begun = await opening.replies.begin("a-m1", "yes", "phone", signal);
  assert.ok("draft" in begun);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const ready = opening.replies.ready(begun.draft, "Yes");
  assert.ok(typeof ready === "object");
  gmail.fault("lost", { on: "send" });
  assert.equal(await opening.replies.send(begun.draft, ready.yes), "unsure");
  assert.equal(gmail.outbox.length, 0);
  await site.close();
});

test("with the hub's real reader: a reply signed off under a dash is known in Sent when Google's answer is lost, so it can't go twice", async () => {
  const { gmail, opening, site } = await made([{ id: "m1", at: at - 1000 }]);
  const begun = await opening.replies.begin("a-m1", "yes", "phone", signal);
  assert.ok("draft" in begun);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const ready = opening.replies.ready(begun.draft, "Yes, that's fine.\n-\nSam\n\n> Is Thursday alright?\n>\n> Jo");
  assert.ok(typeof ready === "object");
  gmail.fault("lost-after", { on: "send" });
  assert.equal(await opening.replies.send(begun.draft, ready.yes), "sent");
  assert.equal(gmail.outbox.length, 1);
  await site.close();
});

test("with the hub's real reader: a reply Google says no to is told as not sent, and goes when Send's pressed again", async () => {
  const { gmail, opening, site } = await made([{ id: "m1", at: at - 1000 }]);
  const begun = await opening.replies.begin("a-m1", "yes", "phone", signal);
  assert.ok("draft" in begun);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const send = async () => {
    const ready = opening.replies.ready(begun.draft, "Yes");
    assert.ok(typeof ready === "object");
    return opening.replies.send(begun.draft, ready.yes);
  };
  gmail.fault("bad-ask", { on: "send" });
  assert.equal(await send(), "refused");
  assert.equal(await send(), "sent");
  assert.equal(gmail.outbox.length, 1);
  await site.close();
});

test("with the hub's real reader: a sign-in code is shown on the phone and never goes to Claude", async () => {
  const { opening, asked, site } = await made([{ id: "m1", at: at - 1000, from: "Account Team <no-reply@accounts.example>", subject: "Your sign-in code", text: "Your verification code is 482913. Never share this code with anyone." }]);
  const view = await opening.view("a-m1", signal);
  assert.ok(view?.secret === true && view.text.includes("482913"));
  assert.equal(await opening.pulled("a-m1", signal), "secret");
  assert.ok("refused" in (await opening.replies.begin("a-m1", "hi", "phone", signal)));
  assert.equal(asked.length, 0);
  await site.close();
});
