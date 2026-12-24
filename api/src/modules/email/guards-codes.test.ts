import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { headOf } from "./head.js";
import { emailKit } from "./look-stand-in.js";
import { questionSays } from "./question.js";
import { replyRefusals } from "./reply.js";
import { isSecret } from "./secret.js";
import { standInMail, type StandInMail } from "./stand-in.js";

const dayMs = 86_400_000;
const start = Date.parse("2026-12-23T10:00:00.000Z");
const signal = new AbortController().signal;
const depths = [0, 2_000, 3_900, 4_100] as const;
const filler = "Thank you for being with us again this year, it means a lot to everybody here. ".repeat(300);
const codeOf = (n: number) => String(482_913 + n * 1_111);
const wordings: ((code: string) => string)[] = [(code) => `Your one-time passcode is ${code}.`, (code) => `Your confirmation code is ${code}.`, (code) => `Confirm it's you with ${code}.`, (code) => `${code} is the number to log in.`, (code) => `Quote ${code} when we ring so you know it's us.`];
const bodyWith = (code: string, depth: number) => `${filler.slice(0, depth).trimEnd()}\n${wordings[Number(code) % wordings.length](code)}\n${filler.slice(0, 500)}`;

async function kitWith(t: TestContext, mail: readonly StandInMail[]) {
  const kit = emailKit({ start, mail });
  t.after(() => kit.email.close());
  await kit.email.ready();
  return kit;
}

test("sorting and reading in full: a code anywhere in an email, new or old, is never in anything Claude is given", async (t) => {
  const rows = depths.flatMap((depth) => [5, 100].flatMap((days) => ["Your water bill is ready", "A note from the hall"].map((subject) => ({ depth, days, subject }))));
  const mail = rows.map(({ depth, days, subject }, n) => standInMail({ id: `c${n}`, at: start - days * dayMs - n, from: `Firm Number${n} <hello@firm${n}.example>`, subject, text: bodyWith(codeOf(n), depth) }));
  const plain = [5, 100].map((days) => standInMail({ id: `p${days}`, at: start - days * dayMs, from: "Plain Water <bills@plain.example>", subject: "Your water bill is ready", text: bodyWith("", 2_000).replace("Your one-time passcode is .", "Please pay it.") }));
  const kit = await kitWith(t, [...mail, ...plain]);
  kit.claude.judge(() => true);
  await kit.looked();
  const given = kit.claude.works.map((work) => ({ kind: work.kind, words: JSON.stringify(work) }));
  assert.ok(given.some((one) => one.kind === "detail" && one.words.includes("Plain Water")), "an email with no code in it is read in full");
  for (const [n, { depth, days, subject }] of rows.entries()) {
    const which = `${depth} letters down, ${days} days old, ${subject}`;
    assert.ok(given.every((one) => !one.words.includes(codeOf(n))), which);
    assert.ok(given.every((one) => one.kind !== "detail" || !one.words.includes(`Firm Number${n}"`)), which);
    assert.equal(kit.store.data().judged.get(`a-c${n}`)?.secret, true, which);
  }
});

test("a question, a reply and pulling out dates: an email with a code in it is never given to Claude, however far down it is", async (t) => {
  for (const [n, depth] of depths.entries()) {
    const kit = await kitWith(t, [standInMail({ id: "boiler", at: start - dayMs, from: "Corner Shop <hello@shop.example>", subject: "The boiler", text: bodyWith(codeOf(n), depth) })]);
    assert.deepEqual(await kit.email.question.ask("What about the boiler?"), { say: questionSays.secret, key: "a-boiler" }, `${depth}`);
    assert.deepEqual(await kit.email.question.whose("Corner Shop", signal), { say: questionSays.nobodyThere }, `${depth}`);
    assert.ok(kit.claude.works.every((work) => work.kind === "search"), `${depth}`);
    const asked = kit.claude.works.length;
    const view = await kit.email.opening.view("a-boiler", signal);
    assert.ok(view?.secret === true && view.text.includes(codeOf(n)), `he can read it himself, ${depth}`);
    assert.equal(await kit.email.opening.pulled("a-boiler", signal), "secret", `${depth}`);
    assert.deepEqual(await kit.email.opening.replies.begin("a-boiler", "hi", "phone", signal), { refused: replyRefusals.secret }, `${depth}`);
    assert.equal(kit.claude.works.length, asked, `${depth}`);
  }
});

test("a code is looked for far past what Claude would ever be given, and a short one is found in a long email", () => {
  const head = (from: string, subject: string, text: string) => {
    const one = standInMail({ id: "m1", at: start, from, subject, text });
    return headOf({ account: "a", id: "m1", threadId: "m1", labels: ["INBOX"], at: start, snippet: text.slice(0, 180), headers: one.headers, root: null }, "first@example.com");
  };
  const shop = "Corner Shop <hello@shop.example>";
  for (const depth of [2_400, 9_000, 19_000]) assert.equal(isSecret(head(shop, "Thanks for joining", filler), bodyWith("482913", depth)), true, `${depth}`);
  assert.equal(isSecret(head(shop, "Thanks for joining", filler), filler.slice(0, 19_000)), false);
  const long = filler.slice(0, 900);
  for (const words of ["4821 is your code.", "Use 4821 to sign in."]) assert.equal(isSecret(head(shop, "Thanks for joining", long), `${long}\n${words}\n${long}`), true, words);
  for (const words of ["9921 is the number to log in.", "48213 to verify your account."]) assert.equal(isSecret(head(shop, "Thanks for joining", `${words} ${long}`), `${words} ${long}`), true, `${words} first`);
});

test("a dull line from the people who guard an account is still a security message", () => {
  for (const [from, subject, text] of [["Google <no-reply@accounts.google.com>", "Your Google Account", "A Pixel 9 can now be used with it"], ["Google <no-reply@accounts.google.com>", "A change to what Notes can see", "You gave Notes a bit more to look at"], ["Apple <appleid@id.apple.com>", "Your Apple things", "Your iPad is on the list now"]]) {
    const one = standInMail({ id: "m1", at: start, from, subject, text });
    const head = (headers: typeof one.headers) => headOf({ account: "a", id: "m1", threadId: "m1", labels: ["INBOX"], at: start, snippet: text, headers, root: null }, "first@example.com");
    assert.equal(isSecret(head(one.headers), text), true, subject);
    assert.equal(isSecret(head(standInMail({ id: "m1", at: start, from: "Corner Shop <hello@shop.example>", subject, text }).headers), text), false, `${subject}, from a shop`);
  }
});

test("a code that only its first words give away, in any language, isn't given to Claude by his own taps either", async (t) => {
  const footers = { sv: "Du f\u00e5r det h\u00e4r mejlet eftersom du har ett konto hos oss. ", el: "\u039b\u03b1\u03bc\u03b2\u03ac\u03bd\u03b5\u03c4\u03b5 \u03b1\u03c5\u03c4\u03cc \u03c4\u03bf \u03bc\u03ae\u03bd\u03c5\u03bc\u03b1 \u03b5\u03c0\u03b5\u03b9\u03b4\u03ae \u03ad\u03c7\u03b5\u03c4\u03b5 \u03bb\u03bf\u03b3\u03b1\u03c1\u03b9\u03b1\u03c3\u03bc\u03cc \u03bc\u03b1\u03b6\u03af \u03bc\u03b1\u03c2. " };
  const mail = [
    standInMail({ id: "sv", at: start - dayMs, from: "Loop <no-reply@loop.example>", subject: "Din verifieringskod", text: `Hej!\nDin verifieringskod \u00e4r 483920.\n\n${footers.sv.repeat(12)}` }),
    standInMail({ id: "el", at: start - dayMs, from: "Loop <no-reply@loop.example>", subject: "\u039a\u03c9\u03b4\u03b9\u03ba\u03cc\u03c2", text: `\u0393\u03b5\u03b9\u03b1 \u03c3\u03b1\u03c2,\n\u03bf \u03ba\u03c9\u03b4\u03b9\u03ba\u03cc\u03c2 \u03c3\u03b1\u03c2 \u03b5\u03af\u03bd\u03b1\u03b9 483920.\n\n${footers.el.repeat(12)}` }),
  ];
  const kit = await kitWith(t, mail);
  for (const { id } of mail) {
    assert.equal((await kit.email.opening.view(`a-${id}`, signal))?.secret, true, id);
    assert.equal(await kit.email.opening.pulled(`a-${id}`, signal), "secret", id);
    assert.deepEqual(await kit.email.opening.replies.begin(`a-${id}`, "hi", "phone", signal), { refused: replyRefusals.secret }, id);
  }
  assert.equal(kit.claude.works.length, 0);
});

test("a number by itself under a subject that calls it a code is never in anything Claude is given, new or old", async (t) => {
  const footer = "\n\nYou're receiving this email because you have an account with us. If you have any questions, visit our help centre or write to our team, who are around every day of the week and always happy to help. You can read how we look after your details on our website, along with everything else about how we work and who we are.";
  const rows = [["Your Loop code", "483920"], ["Your code", "Hi Sam,\n\n483920\n\nThanks, Loop"], ["Loop code", "It's good to see you.\n\n483920"]].flatMap(([subject, words]) => [1, 200].map((days) => ({ subject, words, days })));
  const kit = await kitWith(t, rows.map(({ subject, words, days }, n) => standInMail({ id: `n${n}`, at: start - days * dayMs, from: `Loop${n} <hello@loop${n}.example>`, subject, text: `${words}${footer}` })));
  kit.claude.judge(() => true);
  await kit.looked();
  assert.ok(kit.claude.works.every((work) => !JSON.stringify(work).includes("483920")));
  assert.deepEqual(await kit.email.question.ask("What did Loop say about the code?"), { say: questionSays.secret, key: "a-n0" });
});
