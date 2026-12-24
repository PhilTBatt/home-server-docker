import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, headOf, mailboxesIn, sameBox } from "./head.js";
import type { MailHeader } from "./types.js";
import { cpuMs, madeHead, madeMail, ownAddress } from "./words-stand-in.js";

const tag = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
const sender = (from: string) => {
  const { name, address, domain } = madeHead({ from, checks: "none" });
  return [name, address, domain];
};

test("the sender's name and address are told apart however they're written", () => {
  const read: [string, string | null, string | null][] = [
    ["Corner Shop <news@shop.example>", "Corner Shop", "news@shop.example"],
    ['"Corner Shop" <NEWS@Shop.Example>', "Corner Shop", "news@shop.example"],
    ["news@shop.example", null, "news@shop.example"],
    ["<news@shop.example>", null, "news@shop.example"],
    ["news@shop.example (Corner Shop)", null, "news@shop.example"],
    ['"Field, Sam" <sam@moor.example>', "Field, Sam", "sam@moor.example"],
    ["Field, Sam <sam@moor.example>", "Field, Sam", "sam@moor.example"],
    ["=?UTF-8?B?Q2Fmw6k=?= <cafe@shop.example>", "Caf\u00e9", "cafe@shop.example"],
    ["=?koi8-r?B?8NLJ18XU?= <a@shop.example>", "\u041f\u0440\u0438\u0432\u0435\u0442", "a@shop.example"],
    ['"A \\"quoted\\" name" <a@shop.example>', 'A "quoted" name', "a@shop.example"],
    ["B\u00fccher <a@b\u00fccher.example>", "B\u00fccher", "a@xn--bcher-kva.example"],
  ];
  for (const [from, name, address] of read) assert.deepEqual(sender(from).slice(0, 2), [name, address], from);
});

test("an address in the name is only ever a name", () => {
  assert.deepEqual(sender('"security@bank.example" <x@evil.example>'), ["security@bank.example", "x@evil.example", "evil.example"]);
  assert.deepEqual(sender("security@bank.example <x@evil.example>"), ["security@bank.example", "x@evil.example", "evil.example"]);
  assert.deepEqual(sender('"Bank <security@bank.example>" <x@evil.example>'), ["Bank <security@bank.example>", "x@evil.example", "evil.example"]);
  assert.deepEqual(sender(`=?UTF-8?B?${Buffer.from("Bank <security@bank.example>").toString("base64")}?= <x@evil.example>`), ["Bank <security@bank.example>", "x@evil.example", "evil.example"], "encoded, so it can't become one");
  assert.deepEqual(sender('"security@bank.example"'), ["security@bank.example", null, null]);
});

test("two addresses, a broken one or two From headers mean none", () => {
  for (const from of ["security@bank.example, x@evil.example", "security@bank.example, <x@evil.example>", "Bank <security@bank.example>, Evil <x@evil.example>", "Bank <security@bank.example> <x@evil.example>", "Bank <security@bank.example", "Bank <<security@bank.example>>", '"Bank <security@bank.example>', "Bank <security@bank.example> evil"]) assert.deepEqual(sender(from), [null, null, null], from);
  for (const from of ["Bank <>", "Bank <security>", "Bank <security@bank>", "Bank <security@1.2.3.4>", "Bank <a b@bank.example>", "Bank <a..b@bank.example>", "Bank <security@bank.example/evil>"]) assert.deepEqual(sender(from).slice(1), [null, null], from);
  const twice = headOf(madeMail({ headers: [{ name: "FROM", value: "x@evil.example" }] }), ownAddress);
  assert.deepEqual([twice.name, twice.address, twice.checks.state], [null, null, "not-checked"]);
});

test("hidden and direction characters go from every word, and nothing joins or splits that an eye wouldn't", () => {
  const head = madeHead({ from: `"Cor\u200bner\u202e Shop${tag("secret")}" <a@shop.example>`, subject: "Your\r\n bi\u00adll\u2800is \u2066ready\u2069", snippet: "It&#39;s &amp; that&zwnj;\u034f\u200c  \u034f  was &lt;b&gt;" });
  assert.equal(head.name, "Corner Shop");
  assert.equal(head.subject, "Your bill is ready");
  assert.equal(head.snippet, "It's & that was <b>");
});

test("names, subjects and snippets are capped, by whole characters", () => {
  const head = madeHead({ from: `"${"\u{1f389}".repeat(500)}" <a@shop.example>`, subject: "x".repeat(5_000), snippet: "y".repeat(5_000) });
  assert.ok((head.name ?? "").length <= 80 && head.name === head.name?.toWellFormed());
  assert.equal(head.subject?.length, 200);
  assert.equal(head.snippet.length, 300);
  assert.equal(madeHead({ subject: " \u200b " }).subject, null);
});

test("it's direct only when his own address is in To, dots and plus words aside at Gmail", () => {
  const own = "sam.field@gmail.com";
  const direct = (to: string) => headOf(madeMail({ to }), own).direct;
  for (const to of ["sam.field@gmail.com", "Sam <SamField@googlemail.com>", "a@b.example, Sam <samfield+shops@gmail.com>"]) assert.equal(direct(to), true, to);
  for (const to of ["undisclosed-recipients:;", "list@shop.example", "sam.field@gmail.com.evil.example", '"sam.field@gmail.com" <list@shop.example>', ""]) assert.equal(direct(to), false, to);
  assert.equal(sameBox("a.b@shop.example", "ab@shop.example"), false, "dots matter anywhere else");
});

test("lists, machines, his own mail and where a reply would go are told apart", () => {
  const extra = (...headers: [string, string][]) => madeHead({ headers: headers.map(([name, value]): MailHeader => ({ name, value })) });
  assert.deepEqual([extra().list, extra().automatic, extra().offersUnsubscribe, extra().replyTo, extra().mine], [false, false, false, null, false]);
  assert.equal(extra(["List-Id", "<news.shop.example>"]).list, true);
  assert.equal(extra(["Precedence", "bulk"]).list, true);
  assert.deepEqual([extra(["List-Unsubscribe", "<https://shop.example/a>"]).list, extra(["List-Unsubscribe", "<https://shop.example/a>"]).offersUnsubscribe], [true, true]);
  assert.equal(extra(["Auto-Submitted", "auto-replied"]).automatic, true);
  assert.equal(extra(["Auto-Submitted", "no"]).automatic, false);
  assert.equal(madeHead({ from: "Shop <no-reply@shop.example>" }).automatic, true);
  assert.equal(extra(["Reply-To", "Help <help@other.example>"]).replyTo, "help@other.example");
  assert.equal(extra(["Reply-To", "a@other.example, b@other.example"]).replyTo, null);
  assert.equal(madeHead({ from: `Me <${ownAddress}>` }).mine, true);
});

test("only well-made message ids are kept for a reply, so nothing can add a header", () => {
  const ids = (id: string, references: string) => {
    const raw = madeMail({ headers: [{ name: "References", value: references }] });
    raw.headers = raw.headers.map((one) => (one.name === "Message-ID" ? { ...one, value: id } : one));
    const { messageId, references: kept } = headOf(raw, ownAddress);
    return [messageId, kept];
  };
  assert.deepEqual(ids("<one@shop.example>", "<a@b.example>\r\n <c@d.example>"), ["<one@shop.example>", "<a@b.example> <c@d.example>"]);
  assert.deepEqual(ids("one@shop.example\r\nBcc: x@evil.example", "junk"), [null, null]);
  assert.equal((ids("<one@shop.example>", Array.from({ length: 500 }, (_, i) => `<${i}@b.example>`).join(" "))[1] ?? "").split(" ").length, 30);
});

test("a header of ten thousand commas is read in one go, and only the first hundred addresses in one count", () => {
  for (const one of ["a,", "\u0301,", "a\u200b,", "=?utf-8?q?a?=,", "x@y,", "a@b.example,", '"a",', "a@b.example a,"]) {
    const value = one.repeat(Math.ceil(20_000 / one.length));
    const raw = madeMail({ from: value, headers: ["Reply-To", "To", "To", "To", "To"].map((name) => ({ name, value })) });
    const took = cpuMs(() => void headOf(raw, ownAddress));
    assert.ok(took < 700, `${one} ${Math.round(took)} ms`);
  }
  assert.deepEqual(mailboxesIn("Field, Sam, of Hill <sam@hill.example>, b@hill.example"), [{ name: "Field, Sam, of Hill", address: "sam@hill.example" }, { name: null, address: "b@hill.example" }]);
  assert.equal(mailboxesIn(Array.from({ length: 300 }, (_, i) => `a${i}@b.example`).join(","))?.length, 100);
});

test("a huge or nasty header doesn't hold it up", () => {
  const nasty = () => {
    for (const one of ["<", '"', "(", ",", "a@b.example,", "=?utf-8?Q?a?= ", " ", "\\", ";"]) {
      mailboxesIn(one.repeat(90_000));
      headOf(madeMail({ from: one.repeat(90_000), to: one.repeat(90_000), subject: one.repeat(90_000), snippet: one.repeat(90_000), headers: [{ name: "List-Unsubscribe", value: one.repeat(90_000) }, { name: "References", value: one.repeat(90_000) }] }), ownAddress);
    }
  };
  assert.ok(cpuMs(nasty) < 5_000);
  assert.equal(addressOf(`${"a.".repeat(50_000)}@shop.example`), null);
});
