import assert from "node:assert/strict";
import { test } from "node:test";
import { waitForClaudeMs } from "./daily.js";
import { graveIn, namesHim } from "./grave.js";
import { lessonSays, learnedFor, teach } from "./learn.js";
import { emailKit } from "./look-stand-in.js";
import { standInMail } from "./stand-in.js";
import { newData } from "./store.js";

const dayMs = 86_400_000;
const at = Date.parse("2026-12-23T10:00:00.000Z");
const day = (days: number) => new Date(at + days * dayMs).toISOString().slice(0, 10);
const listed = [{ name: "List-Unsubscribe", value: "<https://spark.example/u>" }];
const from = "Spark Energy <hello@spark.example>";

test("overdue, failed, final, debt, closing and legal words are grave, and ordinary ones aren't", () => {
  for (const text of ["Your bill is overdue", "You're in arrears", "Your payment failed twice", "We couldn't take your \u00a331.99", "Final notice", "It goes to a debt collector", "Your account will be closed on 4 January", "Your policy has been cancelled", "We will start legal action", "A county court claim", "Your rent hasn't been paid", "Your Direct Debit was returned unpaid"]) assert.equal(graveIn(text), true, text);
  for (const text of ["Your bill is ready", "Your statement for December", "We've closed our Hill Road branch", "Save \u00a350 when you switch", "Your payment of \u00a320 went through", "Meet the team"]) assert.equal(graveIn(text), false, text);
});

test("an email that greets him by name is told from one to everybody", () => {
  for (const text of ["Hi Sam,\n\nYour bill", "Dear Mr Field,", "Hello Sam\nYour", "Good morning Sam, your"]) assert.equal(namesHim(text), true, text);
  for (const text of ["Dear customer,", "Hi there,", "Hello!", "Dear resident,", "Hi all,", "Your bill is ready", "Dear Sir or Madam"]) assert.equal(namesHim(text), false, text);
});

test("pressing Not important says what will and won't come up again", () => {
  const data = newData();
  const mail = { key: "a-one", sender: "f".repeat(16), kind: "bill" as const, list: false, secret: false };
  teach(data, mail, at);
  assert.equal(lessonSays(data.lessons, mail), "Off the list. More like it from them go lower down, and pressing it on another stops them coming up.");
  teach(data, { ...mail, key: "a-two" }, at);
  assert.equal(lessonSays(data.lessons, mail), "Everyday bill emails from them won't come up again. One that's overdue, has failed or has a day you must act by still will.");
  const person = { ...mail, kind: "person" as const };
  teach(data, person, at);
  assert.equal(lessonSays(data.lessons, person), "Off the list. The next one from them still comes up.");
  assert.equal(learnedFor(data.lessons, { ...mail, grave: true }), null);
  assert.equal(learnedFor(data.lessons, { ...mail, grave: false }), "never");
});

test("after Not important on a firm's bill, a final notice, a failed payment buried in a dull one, and one that names him with a day all still come up; an everyday one doesn't", async () => {
  const kit = emailKit({ mail: [standInMail({ id: "bill1", at: at - 3 * dayMs, from, headers: listed, subject: "Your bill is ready", text: "Your energy bill is ready." })] });
  await kit.looked();
  const said = await kit.email.important.notImportant("a-bill1");
  assert.ok(typeof said === "object" && "ok" in said && /won't come up again/.test(said.says ?? ""));
  await kit.email.daily.tick();
  const long = "Thank you for being with us this year. ".repeat(12);
  const send = (id: string, subject: string, text: string) => kit.gmail.deliver(standInMail({ id, at: kit.clock.at, from, headers: listed, subject, text }));
  send("final", "Final notice: money owed on your bill", "You owe \u00a3212. Pay it now or we pass it to a debt collector.");
  send("buried", "Your bill for December", `${long}\n\nWe couldn't take your payment, so \u00a340 is still owed.`);
  send("named", "Your new year bill and what it covers", `Hi Sam,\n\n${long}\n\nPlease pay your bill by ${day(12)}, or your cover ends.`);
  send("plain", "Your bill explained", "A look at what's in an energy bill.");
  kit.clock.at += 300_000;
  await kit.email.daily.tick();
  const shown = (await kit.email.view()).important.map((one) => one.key).sort();
  assert.deepEqual(shown, ["a-buried", "a-final", "a-named"]);
  assert.equal(kit.store.data().judged.get("a-plain")?.verdict, "rest");
});

test("an old failed payment at a firm he's pressed Not important on is still found by a look from its subject alone", async () => {
  const kit = emailKit({ mail: [standInMail({ id: "bill1", at: at - 3 * dayMs, from, headers: listed, subject: "Your bill is ready", text: "Your energy bill is ready." })] });
  await kit.looked();
  await kit.email.important.notImportant("a-bill1");
  kit.gmail.deliver(standInMail({ id: "old", at: at - 100 * dayMs, from, headers: listed, subject: "Your Direct Debit failed", text: "You owe \u00a3212." }));
  await kit.looked();
  assert.deepEqual((await kit.email.view()).important.map((one) => one.key), ["a-old"]);
});

test("if Claude can't be asked for days, a failed payment from a firm he's pressed Not important on is listed anyway, and an everyday one still isn't", async () => {
  const kit = emailKit({ mail: [standInMail({ id: "bill1", at: at - 3 * dayMs, from, headers: listed, subject: "Your bill is ready", text: "Your energy bill is ready." })] });
  await kit.looked();
  await kit.email.important.notImportant("a-bill1");
  await kit.email.daily.tick();
  kit.flags.jarvis = false;
  const long = "Thank you for being with us this year. ".repeat(12);
  kit.gmail.deliver(standInMail({ id: "buried", at: kit.clock.at, from, headers: listed, subject: "Your bill for December", text: `${long}\n\nWe couldn't take your payment, so \u00a340 is still owed.` }));
  kit.gmail.deliver(standInMail({ id: "plain", at: kit.clock.at, from, headers: listed, subject: "Your bill explained", text: "A look at what's in an energy bill." }));
  await kit.email.daily.tick();
  assert.deepEqual((await kit.email.view()).important, []);
  kit.clock.at += waitForClaudeMs + 60_000;
  await kit.email.daily.tick();
  assert.deepEqual((await kit.email.view()).important.map((one) => one.key), ["a-buried"]);
});

test("after a firm's emails are stopped, one saying a payment failed is archived as he asked, and still listed and told", async () => {
  const kit = emailKit({ mail: Array.from({ length: 4 }, (_, i) => standInMail({ id: `g${i}`, at: at - (i + 2) * dayMs, from: "Hill Gym <news@hillgym.example>", headers: listed, subject: "Classes this week", text: "Come and spin.", labels: ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"] })) });
  await kit.looked();
  await kit.email.daily.tick();
  await kit.email.opening.senders.stop(kit.store.senderOf("news@hillgym.example"), true, AbortSignal.timeout(5_000));
  const send = (id: string, subject: string, text: string) => kit.gmail.deliver(standInMail({ id, at: kit.clock.at, from: "Hill Gym <news@hillgym.example>", headers: listed, subject, text }));
  const told = kit.notes.length;
  send("failed", "Your invoice payment failed", `We couldn't take your payment. Pay by ${day(4)}.`);
  send("news", "Classes this week", "Come and spin.");
  kit.clock.at += 300_000;
  await kit.email.daily.tick();
  assert.deepEqual([kit.gmail.labels("a", "failed"), kit.gmail.labels("a", "news")], [["UNREAD"], ["UNREAD"]]);
  const view = await kit.email.view();
  assert.deepEqual(view.important.map((one) => [one.key, one.stopped]), [["a-failed", true]]);
  assert.equal(kit.notes.length, told + 1);
});
