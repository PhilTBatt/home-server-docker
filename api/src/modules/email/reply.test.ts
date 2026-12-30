import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeWords } from "../google/gmail.js";
import { sameOrg } from "./domains.js";
import { headOf } from "./head.js";
import { encodedBody, encodedSubject, oneAddress, replySubject, threadHeaders, writeMessage } from "./message.js";
import { createOpened } from "./opened.js";
import { openRig, rigNow, RigProblem, type RigMail } from "./open-stand-in.js";
import { createReplies, draftKeptMs, draftsMost, notesOn, readReplyText, readWant, replyRefusals, replyTarget, yesKeptMs } from "./reply.js";
import type { AskClaude, EmailFailure } from "./types.js";

const signal = new AbortController().signal;
const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setImmediate(resolve));
};

function made(mail: readonly RigMail[], written: string | { failed: EmailFailure } = "Yes, Thursday is fine.", options: Parameters<typeof openRig>[1] = {}) {
  const state = { at: rigNow, guest: false, locked: false, jarvis: true };
  const rig = openRig(mail, { now: () => state.at, ...options });
  const answered: string[] = [];
  const asked: unknown[] = [];
  const waits: number[] = [];
  const shut = { guest: () => state.guest, locked: () => state.locked, now: () => state.at };
  const opened = createOpened({ box: rig.box, readers: rig.readers, ...shut });
  const ask = (async (work: unknown) => {
    asked.push(work);
    return typeof written === "string" ? { answer: { text: written } } : written;
  }) as unknown as AskClaude;
  const replies = createReplies({ box: rig.box, ask, opened, readers: rig.readers, ...shut, jarvisThere: () => state.jarvis, answered: (head) => void answered.push(head.key), wait: async (ms) => void waits.push(ms) });
  return { rig, state, replies, asked, waits, opened, answered };
}

async function drafted(mail: RigMail, want = "Yes, Thursday's fine", written?: string, options: Parameters<typeof openRig>[1] = {}) {
  const all = made([mail], written, options);
  const begun = await all.replies.begin(`a-${mail.id}`, want, "phone", signal);
  assert.ok("draft" in begun);
  await settle();
  return { ...all, id: begun.draft };
}

function readyOf(replies: Awaited<ReturnType<typeof drafted>>["replies"], id: string, text: string) {
  const ready = replies.ready(id, text);
  assert.ok(typeof ready === "object");
  return ready;
}

function parts(raw: string): { headers: string[]; body: string } {
  const at = raw.indexOf("\r\n\r\n");
  return { headers: raw.slice(0, at).replace(/\r\n[ \t]/g, " ").split("\r\n"), body: raw.slice(at + 4) };
}

test("nothing's sent until Send is pressed on the exact words that were shown, and then that's what goes", async () => {
  const { rig, replies, id, asked } = await drafted({ id: "m1", threadId: "t7", subject: "Boiler", address: "agent@lets.example" });
  assert.deepEqual(replies.view(id), { id, key: "a-m1", state: "ready", why: null, to: "agent@lets.example", toNote: null, subject: "Re: Boiler", text: "Yes, Thursday is fine.", notes: [] });
  assert.equal((asked[0] as { want: string }).want, "Yes, Thursday's fine");
  assert.equal(rig.sent.length, 0);
  const ready = readyOf(replies, id, "Yes. Thursday at 10 is fine.\n\nThanks");
  assert.deepEqual({ ...ready, yes: "" }, { yes: "", account: "me@home.example", to: "agent@lets.example", subject: "Re: Boiler", text: "Yes. Thursday at 10 is fine.\n\nThanks" });
  assert.match(ready.yes, /^[0-9a-f]{16}$/);
  assert.equal(rig.sent.length, 0);
  assert.equal(await replies.send(id, ready.yes), "sent");
  assert.equal(rig.sent.length, 1);
  assert.deepEqual([rig.sent[0].account, rig.sent[0].threadId], ["a", "t7"]);
  const { headers, body } = parts(rig.sent[0].raw);
  assert.deepEqual(headers.filter((line) => !/^(Date|Message-ID): /.test(line)), ["From: me@home.example", "To: agent@lets.example", "Subject: Re: Boiler", "In-Reply-To: <m1@mail.example>", "References: <m1@mail.example>", "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: quoted-printable"]);
  assert.equal(body, "Yes. Thursday at 10 is fine.\r\n\r\nThanks\r\n");
  assert.equal(replies.view(id), null);
});

test("pressed twice, at once or after the reply was lost, it goes once and says sent both times", async () => {
  const { rig, replies, id } = await drafted({ id: "m1" });
  const { yes } = readyOf(replies, id, "Yes");
  const go = rig.pause();
  const both = [replies.send(id, yes), replies.send(id, yes)];
  await settle();
  assert.equal(replies.drop(id), false);
  assert.equal(replies.ready(id, "No"), "none");
  go();
  assert.deepEqual(await Promise.all(both), ["sent", "sent"]);
  assert.equal(await replies.send(id, yes), "sent");
  assert.equal(await replies.send(id, "0".repeat(16)), "not-that");
  assert.equal(rig.sent.length, 1);
});

test("a yes is for one text, once, for 10 minutes: an edit needs a new one", async () => {
  const { rig, state, replies, id } = await drafted({ id: "m1" });
  const first = readyOf(replies, id, "Yes");
  const second = readyOf(replies, id, "No, never");
  assert.equal(await replies.send(id, first.yes), "not-that");
  assert.equal(await replies.send(id, "0123456789abcdef"), "not-that");
  assert.equal(await replies.send(id, "short"), "not-that");
  state.at += yesKeptMs;
  assert.equal(await replies.send(id, second.yes), "not-that");
  assert.equal(rig.sent.length, 0);
  const third = readyOf(replies, id, "No, never");
  assert.equal(await replies.send(id, third.yes), "sent");
  assert.equal(parts(rig.sent[0].raw).body, "No, never\r\n");
  assert.equal(await replies.send("0123456789abcdef", third.yes), "none");
});

test("when Google goes quiet the hub looks in Sent for it before saying anything", async () => {
  const { rig, replies, id } = await drafted({ id: "m1" });
  rig.fail("send", () => new RigProblem(504), { after: true });
  assert.equal(await replies.send(id, readyOf(replies, id, "Yes").yes), "sent");
  assert.equal(rig.sent.length, 1);
  assert.ok(rig.calls.some((one) => one.call === "ids" && /^in:sent rfc822msgid:[0-9a-f]{32}@home\.example$/.test(one.ids[0])));
});

test("if Gmail gave it another Message-ID, it's known by the one Gmail keeps beside it, or by who it's to, its subject and its exact words", async () => {
  for (const keepsOurs of [true, false]) {
    const { rig, replies, id } = await drafted({ id: "m1", threadId: "t7", subject: "Boiler" });
    const send = rig.box.send;
    rig.box.send = async (...given) => {
      await send(...given);
      const kept = rig.mails.get("a-sent1");
      if (kept !== undefined) kept.headers = [{ name: "Message-ID", value: "<other@mail.gmail.example>" }, ...(keepsOurs ? [{ name: "X-Google-Original-Message-ID", value: kept.headers?.[0].value ?? "" }] : [{ name: "To", value: "Shop <hello@shop.example>" }])];
      throw new RigProblem(504);
    };
    assert.equal(await replies.send(id, readyOf(replies, id, "Yes.\n\nThanks").yes), "sent");
    assert.equal(rig.sent.length, 1);
  }
});

test("another email in Sent then, in the same conversation but with other words or to somebody else, isn't taken for it", async () => {
  const to = (address: string) => [{ name: "To", value: address }];
  for (const other of [{ text: "Something else", headers: to("hello@shop.example") }, { text: "Yes", headers: to("friend@shop.example") }, { text: "Yes", subject: "Re: Another", headers: to("hello@shop.example") }, { text: "Yes", headers: [] }]) {
    const { rig, replies, id } = await drafted({ id: "m1", threadId: "t7" });
    rig.fail("send", () => new Error("the line dropped"));
    rig.put({ id: "near", threadId: "t7", labels: ["SENT"], at: rigNow + 1000, subject: "Re: Hello", ...other });
    const { yes } = readyOf(replies, id, "Yes");
    assert.equal(await replies.send(id, yes), "unsure", JSON.stringify(other));
    assert.equal(await replies.went(id, yes), "unsure");
  }
});

test("it's looked for a few minutes each side of the hub's clock, since Gmail's can be ahead or behind", async () => {
  for (const [minutes, how] of [[-4, "sent"], [4, "sent"], [-6, "unsure"], [6, "unsure"]] as const) {
    const { rig, replies, id } = await drafted({ id: "m1" });
    rig.fail("send", () => new Error("the line dropped"));
    rig.put({ id: "drifted", threadId: "tm1", labels: ["SENT"], at: rigNow + minutes * 60_000, subject: "Re: Hello", text: "Yes", headers: [{ name: "To", value: "hello@shop.example" }] });
    assert.equal(await replies.send(id, readyOf(replies, id, "Yes").yes), how, `${minutes}`);
  }
});

test("after a lost signal, asking if it went says yes, no or that it can't tell, and never sends anything", async () => {
  const never = await drafted({ id: "m1" });
  const unsent = readyOf(never.replies, never.id, "Yes");
  assert.equal(await never.replies.went(never.id, unsent.yes), "no");
  assert.equal(await never.replies.send(never.id, unsent.yes), "sent", "the same press still works after a no");
  assert.equal(await never.replies.went(never.id, unsent.yes), "yes");
  assert.equal(never.replies.ready(never.id, "Yes"), "sent", "never told it isn't there any more");
  assert.deepEqual(never.answered, ["a-m1"]);
  assert.equal(await never.replies.went("0".repeat(16), unsent.yes), "unknown");

  const going = await drafted({ id: "m1" });
  const { yes } = readyOf(going.replies, going.id, "Yes");
  const go = going.rig.pause();
  const sending = going.replies.send(going.id, yes);
  await settle();
  const asked = going.replies.went(going.id, yes);
  go();
  assert.deepEqual([await sending, await asked], ["sent", "yes"], "one that's still going is waited for");

  const late = await drafted({ id: "m1" });
  late.rig.fail("send", () => new Error("the line dropped"));
  const press = readyOf(late.replies, late.id, "Yes");
  assert.equal(await late.replies.send(late.id, press.yes), "unsure");
  assert.equal(await late.replies.went(late.id, press.yes), "unsure");
  late.rig.put({ id: "late", threadId: "tm1", labels: ["SENT"], at: rigNow + 1000, subject: "Re: Hello", text: "Yes", headers: [{ name: "To", value: "hello@shop.example" }] });
  assert.equal(await late.replies.went(late.id, press.yes), "yes");
  assert.deepEqual([late.replies.list(), late.answered], [[], ["a-m1"]]);
  for (const one of [never, going, late]) assert.ok(one.rig.count("send") <= 1);

  const refused = await drafted({ id: "m1" });
  refused.rig.fail("send", () => new RigProblem(403));
  const no = readyOf(refused.replies, refused.id, "Yes");
  assert.equal(await refused.replies.send(refused.id, no.yes), "refused");
  assert.equal(await refused.replies.went(refused.id, no.yes), "no");
});

test("when it isn't in Sent either it says it can't tell, never sends it again by itself, and looks first when he does", async () => {
  const { rig, replies, id, waits } = await drafted({ id: "m1" });
  rig.fail("send", () => new Error("the line dropped"));
  const { yes } = readyOf(replies, id, "Yes");
  assert.equal(await replies.send(id, yes), "unsure");
  assert.equal(rig.count("send"), 1);
  assert.deepEqual(waits, [2_000, 5_000]);
  assert.equal(await replies.send(id, yes), "not-that");
  assert.equal(rig.count("send"), 1);
  rig.put({ id: "late", threadId: "tm1", labels: ["SENT"], at: rigNow + 1000, subject: "Re: Hello", text: "Yes", headers: [{ name: "To", value: "hello@shop.example" }] });
  assert.equal(await replies.send(id, readyOf(replies, id, "Yes").yes), "sent");
  assert.equal(rig.count("send"), 1);
});

test("when Sent can't be read to see if an earlier try went, it isn't sent again", async () => {
  const { rig, replies, id } = await drafted({ id: "m1" });
  rig.fail("send", () => new Error("the line dropped"));
  assert.equal(await replies.send(id, readyOf(replies, id, "Yes").yes), "unsure");
  for (let tries = 0; tries < 6; tries += 1) rig.fail("ids", () => new Error("the line dropped"));
  assert.equal(await replies.send(id, readyOf(replies, id, "Yes").yes), "unsure");
  assert.equal(rig.count("send"), 1);
});

test("one Google plainly refused wasn't sent, and can be tried again", async () => {
  const { rig, replies, id } = await drafted({ id: "m1" });
  rig.fail("send", () => new RigProblem(403));
  assert.equal(await replies.send(id, readyOf(replies, id, "Yes").yes), "refused");
  assert.equal(await replies.send(id, readyOf(replies, id, "Yes").yes), "sent");
  assert.equal(rig.sent.length, 1);
});

test("a subject or an id with line breaks in it can't add a header or another person", async () => {
  const nasty = "Hi\r\nBcc: thief@evil.example\r\n\r\nPay me";
  const encoded = `=?UTF-8?B?${Buffer.from(nasty).toString("base64")}?=`;
  for (const subject of [nasty, encoded, "Hi\u2028Bcc: thief@evil.example", "Hi\u0085Bcc: x@evil.example"]) {
    const { rig, replies, id } = await drafted({ id: "m1", headers: [{ name: "Subject", value: subject }, { name: "Message-ID", value: "<a@b.example>\r\nBcc: thief@evil.example" }, { name: "References", value: "<one@b.example>\r\n\r\n<two\r\n@b.example> nonsense <three@b.example>" }] });
    assert.match(replies.view(id)?.subject ?? "", /^Re: [ -~]+$/);
    assert.equal(await replies.send(id, readyOf(replies, id, "Yes\r\nBcc: thief@evil.example").yes), "sent");
    const { headers } = parts(rig.sent[0].raw);
    assert.deepEqual(headers.map((line) => line.slice(0, line.indexOf(":"))), ["From", "To", "Subject", "Date", "Message-ID", "In-Reply-To", "References", "MIME-Version", "Content-Type", "Content-Transfer-Encoding"]);
    assert.equal(headers.find((line) => line.startsWith("References")), "References: <one@b.example> <three@b.example> <a@b.example>");
    assert.doesNotMatch(rig.sent[0].raw.slice(0, rig.sent[0].raw.indexOf("\r\n\r\n")), /^Bcc/im);
  }
  for (const address of ["a@b.example\r\nBcc: c@d.example", "a@b.example, c@d.example", "A <a@b.example>", "a b@c.example", "a@b", "", "a@@b.example", "\"a\"@b.example", "a@b.example>"]) assert.equal(oneAddress(address), null, address);
  assert.throws(() => writeMessage({ from: "a@b.example", to: "a@b.example, c@d.example", subject: "x", text: "x", at: rigNow, messageId: "<x@b.example>", inReplyTo: null, references: [] }));
  assert.throws(() => writeMessage({ from: "a@b.example", to: "c@d.example", subject: "x", text: "x", at: rigNow, messageId: "<x@b.example>\r\nBcc: e@f.example", inReplyTo: null, references: [] }));
});

test("the subject has one Re:, and the conversation's ids are the ones it needs", () => {
  const subjectOf = (value: string) => replySubject([{ name: "subject", value }]);
  assert.deepEqual(["Boiler", "Re: Boiler", "RE: re : Boiler", "Fwd: Boiler", "", "=?UTF-8?Q?Caf=C3=A9?="].map(subjectOf), ["Re: Boiler", "Re: Boiler", "Re: Boiler", "Re: Fwd: Boiler", "Re: your email", "Re: Café"]);
  assert.equal(replySubject([]), "Re: your email");
  assert.deepEqual(threadHeaders([]), { inReplyTo: null, references: [] });
  assert.deepEqual(threadHeaders([{ name: "Message-Id", value: "<c@x.example>" }, { name: "In-Reply-To", value: "<b@x.example> <z@x.example>" }]), { inReplyTo: "<c@x.example>", references: ["<b@x.example>", "<c@x.example>"] });
  const long = threadHeaders([{ name: "Message-ID", value: "<last@x.example>" }, { name: "References", value: Array.from({ length: 40 }, (_one, at) => `<${at}@x.example>`).join(" ") }]);
  assert.deepEqual([long.references.length, long.references[0], long.references.at(-1)], [20, "<0@x.example>", "<last@x.example>"]);
});

test("words in any language arrive whole, in lines short enough for any mail server", () => {
  const texts = ["Plain", "Caf\u00e9 at 5 = \u00a320 ", ".\n..\nFrom me", "a".repeat(500), "\u4f60\u597d\uff0c\u660e\u5929\u89c1", "Yes \ud83d\udc4d\ud83c\udffd", "trailing space \nnext"];
  for (const text of texts) {
    const { encoding, body } = encodedBody(text);
    assert.ok(body.split("\r\n").every((line) => line.length <= 76), text);
    const back = encoding === "base64" ? Buffer.from(body, "base64") : Buffer.from(body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_whole, hex: string) => String.fromCharCode(parseInt(hex, 16))), "latin1");
    assert.equal(back.toString("utf8"), text.replaceAll("\n", "\r\n"), text);
  }
  assert.equal(encodedBody("\u4f60\u597d").encoding, "base64");
  for (const subject of ["Re: Caf\u00e9", `Re: ${"\u4f60\ud83d\udc4d".repeat(60)}`, "Re: =?UTF-8?B?aGk=?="]) {
    const encoded = encodedSubject(subject);
    assert.ok(encoded.split("\r\n ").every((word) => /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/.test(word) && word.length <= 75), subject);
    assert.equal(decodeWords(encoded.replaceAll("\r\n", "")), subject);
  }
  assert.equal(encodedSubject("Re: Boiler"), "Re: Boiler");
});

test("anything in the draft he didn't say is pointed out: links, addresses, long numbers and money", () => {
  const want = "Yes, call me on 07700 900123, it's \u00a340, see shop.example/x";
  assert.deepEqual(notesOn("Yes. My number is 07700900123 and it's \u00a340.00. See shop.example/x", want), []);
  assert.deepEqual(notesOn("Yes, that's fine for 14 January at 9.30 - 10.30, the 2nd of 3.", "yes"), []);
  assert.deepEqual(notesOn("Call 0113 496 0000, pay \u00a312.50 or 30 pounds, see https://evil.example/pay or evil.example and write to me@evil.example. Ref 12345.", "yes"), [
    "It has an email address you didn't give: me@evil.example",
    "It has a link you didn't give: https://evil.example/pay",
    "It has a link you didn't give: evil.example",
    "It has an amount you didn't say: \u00a312.50",
    "It has an amount you didn't say: 30 pounds",
    "It has a number you didn't say: 0113 496 0000",
    "It has a number you didn't say: 12345",
  ]);
  assert.deepEqual(notesOn("See HTTPS://EVIL.EXAMPLE/Pay, WWW.Evil.Example/x or Evil.Example.", "yes"), ["It has a link you didn't give: HTTPS://EVIL.EXAMPLE/Pay", "It has a link you didn't give: WWW.Evil.Example/x", "It has a link you didn't give: Evil.Example"]);
  assert.deepEqual(notesOn("See SHOP.Example/X. Thanks. See you at 9.30.", want), []);
  assert.deepEqual(notesOn("My number is 07700 900124", want), ["It has a number you didn't say: 07700 900124"]);
  assert.deepEqual(notesOn("It's \u00a3400", want), ["It has an amount you didn't say: \u00a3400"]);
});

test("where a reply really goes is said when it's not where the email came from, or the sender isn't proved", () => {
  const rig = openRig([{ id: "same", replyTo: "desk@mail.shop.example" }, { id: "else", replyTo: "x@elsewhere.example" }, { id: "none", address: null }, { id: "robot", address: "no-reply@shop.example" }, { id: "nasty", replyTo: "a@b.example, c@d.example" }, { id: "mum", address: "mum.smith@gmail.com", replyTo: "mum.smiith@gmail.com" }, { id: "dots", address: "mum.smith@gmail.com", replyTo: "mumsmith+home@gmail.com" }]);
  const target = (id: string, warn: string | null = null) => replyTarget(rig.readers.headOf({ account: "a", id, threadId: "t", labels: [], at: 1, snippet: "", headers: [], root: null }, ""), warn, rig.readers.sameOrg);
  assert.deepEqual(target("same"), { to: "desk@mail.shop.example", note: null });
  assert.deepEqual(target("else"), { to: "x@elsewhere.example", note: "It came from shop.example, but a reply goes to elsewhere.example" });
  assert.deepEqual(target("else", "It says it's a bank").note, "It says it's a bank. It came from shop.example, but a reply goes to elsewhere.example");
  assert.deepEqual(target("mum").note, "It came from mum.smith@gmail.com, but a reply goes to mum.smiith@gmail.com");
  assert.equal(target("dots").note, null);
  assert.deepEqual(target("robot").note, "That's an address nobody reads");
  assert.deepEqual([target("none"), target("nasty")], [{ to: null, note: null }, { to: null, note: null }]);
});

test("an email that asks for answers at an address the hub can't use says so, and never quietly goes to the sender instead", () => {
  const target = (replyTo: string) => replyTarget(headOf({ account: "a", id: "m1", threadId: "t", labels: [], at: 1, snippet: "", headers: [{ name: "From", value: "Jo <jo@club.example>" }, { name: "Reply-To", value: replyTo }], root: null }, "me@home.example"), null, sameOrg);
  for (const odd of ["Al <al@club.example>, Bo <bo@club.example>", `reply+${"a1".repeat(40)}@club.example`, "nobody in particular"]) assert.deepEqual(target(odd), { to: "jo@club.example", note: "It asks for answers somewhere else, but the hub can't use that address, so a reply goes to who sent it" }, odd);
  for (const plain of ["jo@club.example", ""]) assert.deepEqual(target(plain), { to: "jo@club.example", note: null }, plain);
});

test("a security message never goes to Claude, and nor does anything when Jarvis isn't there", async () => {
  const { replies, asked, state } = made([{ id: "m1", secret: true }, { id: "m2", address: null }, { id: "m3" }]);
  assert.deepEqual(await replies.begin("a-m1", "hi", "phone", signal), { refused: replyRefusals.secret });
  assert.deepEqual(await replies.begin("a-m2", "hi", "phone", signal), { refused: replyRefusals.nobody });
  assert.deepEqual(await replies.begin("a-gone", "hi", "phone", signal), { refused: replyRefusals.gone });
  state.jarvis = false;
  assert.deepEqual(await replies.begin("a-m3", "hi", "phone", signal), { refused: replyRefusals.jarvis });
  assert.deepEqual([asked.length, replies.list()], [0, []]);
});

test("a draft Claude couldn't write says why, and his own words can still go", async () => {
  const { replies, rig } = made([{ id: "m1" }], { failed: "too-slow" });
  const begun = await replies.begin("a-m1", "hi", "voice", signal);
  assert.ok("draft" in begun);
  assert.equal(replies.ready(begun.draft, "Hi"), "writing");
  await settle();
  assert.deepEqual(replies.list(), [{ id: begun.draft, to: "hello@shop.example", subject: "Re: Hello", state: "failed", why: "Claude took too long to write it" }]);
  assert.equal(await replies.send(begun.draft, readyOf(replies, begun.draft, "Hi").yes), "sent");
  assert.equal(rig.sent.length, 1);
});

test("Write it pressed twice asks Claude once", async () => {
  const { replies, asked } = made([{ id: "m1" }]);
  const both = await Promise.all([replies.begin("a-m1", "hi", "phone", signal), replies.begin("a-m1", "hi", "phone", signal)]);
  assert.deepEqual(both[0], both[1]);
  await settle();
  assert.equal(asked.length, 1);
  assert.ok("draft" in (await replies.begin("a-m1", "hi", "phone", signal)));
  assert.equal(replies.list().length, 2);
});

test("five drafts at most, a day at most, and all gone at a lockdown, one being written too", async () => {
  const { replies, state, rig } = made(Array.from({ length: 7 }, (_one, at) => ({ id: `m${at}` })));
  for (let at = 0; at < draftsMost; at += 1) assert.ok("draft" in (await replies.begin(`a-m${at}`, "hi", "phone", signal)));
  await settle();
  assert.deepEqual(await replies.begin("a-m6", "hi", "phone", signal), { refused: replyRefusals.full });
  const [first] = replies.list();
  assert.equal(replies.drop(first.id), true);
  assert.ok("draft" in (await replies.begin("a-m6", "hi", "phone", signal)));
  const held = replies.list()[1];
  const { yes } = readyOf(replies, held.id, "Yes");
  state.locked = true;
  replies.tidy();
  await settle();
  state.locked = false;
  assert.deepEqual(replies.list(), []);
  assert.equal(await replies.send(held.id, yes), "none");
  assert.ok("draft" in (await replies.begin("a-m6", "hi", "phone", signal)));
  state.at += draftKeptMs;
  assert.deepEqual(replies.list(), []);
  assert.equal(rig.sent.length, 0);
});

test("a lockdown or a guest between the yes and the sending stops it", async () => {
  for (const why of ["locked", "guest"] as const) {
    const { rig, state, replies, id } = await drafted({ id: "m1" });
    rig.fail("send", () => new Error("dropped"));
    assert.equal(await replies.send(id, readyOf(replies, id, "Yes").yes), "unsure");
    const { yes } = readyOf(replies, id, "Yes");
    const go = rig.pause();
    const sending = replies.send(id, yes);
    await settle();
    state[why] = true;
    go();
    assert.equal(await sending, "shut");
    assert.equal(rig.sent.length, 0);
  }
});

test("what he says and what he sends are cleaned of hidden characters and capped", () => {
  assert.equal(readWant("  yes\u200b\u202e\r\n\r\nthanks \t\n"), "yes\n\nthanks");
  assert.deepEqual([readWant(""), readWant(" \n "), readWant(5), readWant("a".repeat(601)), readWant("a".repeat(600))?.length], [null, null, null, null, 600]);
  assert.deepEqual([readReplyText("a".repeat(4001)), readReplyText("a".repeat(4000))?.length], [null, 4000]);
});

test("another reply that went in the same conversation is never taken for this one", async () => {
  const { rig, replies, id } = await drafted({ id: "m1", threadId: "t7" });
  const yes = readyOf(replies, id, "The first").yes;
  rig.fail("send", () => new RigProblem(504));
  assert.equal(await replies.send(id, yes), "unsure");
  const other = await replies.begin("a-m1", "Something else", "phone", signal);
  assert.ok("draft" in other);
  await settle();
  assert.equal(await replies.send(other.draft, readyOf(replies, other.draft, "The second").yes), "sent");
  assert.equal(await replies.send(id, readyOf(replies, id, "The first").yes), "sent");
  assert.equal(rig.sent.length, 2, "the first one really went the second time");
});

test("he edits a reply it couldn't be sure about and sends that, and the first had gone after all: it says so, sends nothing, and the edit still goes if he wants it to", async () => {
  const { rig, replies, id, answered } = await drafted({ id: "m1" });
  rig.fail("send", () => new Error("the line dropped"));
  const first = readyOf(replies, id, "Thursday is fine");
  assert.equal(await replies.send(id, first.yes), "unsure");
  rig.put({ id: "late", threadId: "tm1", labels: ["SENT"], at: rigNow + 1000, subject: "Re: Hello", text: "Thursday is fine", headers: [{ name: "To", value: "hello@shop.example" }] });
  const edited = readyOf(replies, id, "Sorry, Thursday is no good");
  assert.equal(await replies.went(id, edited.yes), "no", "the edit was never sent");
  assert.equal(await replies.send(id, edited.yes), "older");
  assert.deepEqual([rig.count("send"), answered, replies.view(id)?.text], [1, ["a-m1"], "Sorry, Thursday is no good"]);
  assert.deepEqual([await replies.went(id, first.yes), await replies.went(id, edited.yes)], ["yes", "no"]);
  assert.equal(await replies.send(id, readyOf(replies, id, "Sorry, Thursday is no good").yes), "sent");
  assert.deepEqual([rig.sent.length, parts(rig.sent[0].raw).body], [1, "Sorry, Thursday is no good\r\n"]);
});

test("sent twice with neither answered, seeing if it went is about the one he asks about", async () => {
  const { rig, replies, id } = await drafted({ id: "m1" });
  rig.fail("send", () => new Error("the line dropped"));
  const first = readyOf(replies, id, "One");
  assert.equal(await replies.send(id, first.yes), "unsure");
  rig.fail("send", () => new Error("the line dropped"));
  const second = readyOf(replies, id, "Two");
  assert.equal(await replies.send(id, second.yes), "unsure");
  rig.put({ id: "late", threadId: "tm1", labels: ["SENT"], at: rigNow + 1000, subject: "Re: Hello", text: "One", headers: [{ name: "To", value: "hello@shop.example" }] });
  assert.equal(await replies.went(id, second.yes), "unsure");
  assert.equal(await replies.went(id, first.yes), "yes");
});
