import assert from "node:assert/strict";
import { test } from "node:test";
import { checksOf, oneClickOf } from "./checks.js";
import { orgOf, plainHost, sameOrg } from "./domains.js";
import type { MailHeader } from "./types.js";
import { results } from "./words-stand-in.js";

const header = (name: string, value: string): MailHeader => ({ name, value });
const checked = (value: string) => header("Authentication-Results", value);
const from = "news@shop.example";
const state = (...headers: MailHeader[]) => checksOf(headers, from).state;

test("a sender Gmail vouches for has passed, one it doesn't has failed", () => {
  assert.deepEqual(checksOf([results("shop.example")], from), { state: "passed", domain: "shop.example" });
  assert.deepEqual(checksOf([results("shop.example", "fail")], from), { state: "failed", domain: "shop.example" });
  assert.equal(state(checked("mx.google.com; dkim=pass header.i=@shop.example header.s=s1 header.b=AbCd1234")), "passed", "no dmarc line, signed by its own domain");
  assert.equal(checksOf([checked("mx.google.com; dkim=pass header.i=@mail.shop.co.uk")], "a@shop.co.uk").state, "passed", "or by the same firm's");
  assert.equal(state(checked("mx.google.com; dkim=fail header.i=@shop.example; spf=pass smtp.mailfrom=x@shop.example")), "failed");
  assert.equal(state(checked("mx.google.com; spf=fail smtp.mailfrom=x@shop.example")), "failed");
});

test("anything unsure is not checked", () => {
  assert.deepEqual(checksOf([], from), { state: "not-checked", domain: null });
  assert.equal(checksOf([results("shop.example")], null).state, "not-checked");
  const unsure = {
    "somebody else's signature only": "mx.google.com; dkim=pass header.i=@mailer.example",
    "only the envelope": "mx.google.com; spf=pass smtp.mailfrom=x@shop.example",
    "a soft fail": "mx.google.com; spf=softfail smtp.mailfrom=x@shop.example",
    "dmarc about another domain": "mx.google.com; dkim=pass header.i=@shop.example; dmarc=pass header.from=other.example",
    "dmarc that couldn't say": "mx.google.com; dmarc=temperror header.from=shop.example",
    "two dmarc lines that disagree": "mx.google.com; dmarc=pass header.from=shop.example; dmarc=fail header.from=shop.example",
    "a domain said twice": "mx.google.com; dmarc=pass header.from=shop.example header.from=evil.example",
    "a comment that never ends": "mx.google.com; dmarc=pass header.from=shop.example (",
    "a quote that never ends": 'mx.google.com; dmarc=pass header.from="shop.example',
    "nothing said": "mx.google.com; none",
  };
  for (const [why, value] of Object.entries(unsure)) assert.equal(state(checked(value)), "not-checked", why);
});

test("only Gmail's own, and only the first: forged ones never count", () => {
  const forged = "dkim=pass header.i=@shop.example; dmarc=pass header.from=shop.example";
  for (const server of ["mx.google.com.evil.example", "evil.example", "mx.google.co", "mx.google.com evil", "x mx.google.com", '"mx.google.com" x', ""]) assert.equal(state(checked(`${server}; ${forged}`)), "not-checked", server);
  assert.equal(state(checked(`evil.example; none`), checked(`mx.google.com; ${forged}`)), "not-checked", "a second one is the sender's");
  assert.equal(state(results("shop.example", "fail"), checked(`mx.google.com; ${forged}`)), "failed");
  assert.equal(state(header("ARC-Authentication-Results", `i=1; mx.google.com; ${forged}`)), "not-checked");
  assert.equal(state(header("X-Authentication-Results", `mx.google.com; ${forged}`)), "not-checked");
});

test("words smuggled into a comment or a quote aren't results", () => {
  assert.equal(state(checked("mx.google.com; spf=pass (google.com: domain of x; dmarc=pass header.from=shop.example designates 1.2.3.4) smtp.mailfrom=x@evil.example")), "not-checked");
  assert.equal(state(checked("mx.google.com; spf=pass (a (nested) ; dkim=pass header.i=@shop.example ) smtp.mailfrom=x@evil.example")), "not-checked");
  assert.equal(state(checked("mx.google.com; spf=pass (a \\) ; dmarc=pass header.from=shop.example ) smtp.mailfrom=x@evil.example")), "not-checked");
  assert.equal(state(checked('mx.google.com; spf=pass smtp.mailfrom="x; dmarc=pass header.from=shop.example"@evil.example')), "not-checked");
  assert.equal(state(checked("mx.google.com;\r\n\t dkim=pass (ok)\r\n header.i=@shop.example;\r\n dmarc=pass (p=REJECT) header.from=SHOP.example")), "passed", "folded and in capitals is fine");
});

const signature = (tags = "h=from:to:subject:list-unsubscribe:list-unsubscribe-post", start = "AbCd1234", domain = "shop.example") => header("DKIM-Signature", `v=1; a=rsa-sha256; d=${domain}; s=s1; ${tags};\r\n b=${start}xx\r\n yyzz==`);
const list = (value = "<mailto:stop@shop.example>, <https://shop.example/stop?u=1>") => header("List-Unsubscribe", value);
const post = (value = "List-Unsubscribe=One-Click") => header("List-Unsubscribe-Post", value);

test("one press works only with one https address, the exact words, and a signature over both that Gmail passed", () => {
  assert.deepEqual(oneClickOf([results("shop.example"), signature(), list(), post()]), { address: "https://shop.example/stop?u=1", host: "shop.example" });
  assert.deepEqual(oneClickOf([results("shop.example"), signature("h=List-Unsubscribe : List-Unsubscribe-Post : from"), list("<https://shop.example/stop#x>"), post()]), { address: "https://shop.example/stop", host: "shop.example" });
  const refused: Record<string, MailHeader[]> = {
    "nothing vouching": [signature(), list(), post()],
    "a failed signature": [results("shop.example", "fail"), signature(), list(), post()],
    "no signature": [results("shop.example"), list(), post()],
    "a signature that leaves one out": [results("shop.example"), signature("h=from:list-unsubscribe"), list(), post()],
    "another signature": [results("shop.example"), signature(undefined, "ZZZZ9999"), list(), post()],
    "another firm's signature": [results("shop.example"), signature(undefined, undefined, "evil.example"), list(), post()],
    "a copied signature beside the real one": [results("shop.example"), signature("h=from"), signature(), list(), post()],
    "a copied signature before the real one": [results("shop.example"), signature(), signature("h=from"), list(), post()],
    "no post header": [results("shop.example"), signature(), list()],
    "other words": [results("shop.example"), signature(), list(), post("List-Unsubscribe=Yes")],
    "two post headers": [results("shop.example"), signature(), list(), post(), post()],
    "two lists": [results("shop.example"), signature(), list(), list(), post()],
    "two addresses": [results("shop.example"), signature(), list("<https://shop.example/a>, <https://shop.example/b>"), post()],
    "http": [results("shop.example"), signature(), list("<http://shop.example/a>"), post()],
    "http beside https": [results("shop.example"), signature(), list("<http://shop.example/a>, <https://shop.example/a>"), post()],
    "mail only": [results("shop.example"), signature(), list("<mailto:stop@shop.example>"), post()],
  };
  for (const [why, headers] of Object.entries(refused)) assert.equal(oneClickOf(headers), null, why);
});

test("an address that isn't a plain public one is refused", () => {
  for (const address of ["https://me:pass@shop.example/a", "https://me@shop.example/a", "https://shop.example:8443/a", "https://127.0.0.1/a", "https://2130706433/a", "https://0x7f.1/a", "https://[::1]/a", "https://localhost/a", "https://router.local/a", "https://hub.home/a", "https://shop.example./a", "https://shop/a", "https:///a", "javascript:alert(1)", "https://shop.example\\@evil.example/a", `https://shop.example/${"a".repeat(5_000)}`]) {
    assert.equal(oneClickOf([results("shop.example"), signature(), list(`<${address}>`), post()]), null, address);
  }
  assert.equal(oneClickOf([results("shop.example"), signature(), list("<https://shop.example:443/a>"), post()])?.address, "https://shop.example/a");
});

test("the firm behind a host is worked out with the endings people share", () => {
  const read: [string, string][] = [["mail.shop.co.uk", "shop.co.uk"], ["a.b.shop.example", "shop.example"], ["shop.co.uk", "shop.co.uk"], ["noreply.northtown.gov.uk", "northtown.gov.uk"], ["x.notifications.service.gov.uk", "notifications.service.gov.uk"], ["one.github.io", "one.github.io"], ["a.one.github.io", "one.github.io"], ["www.school.county.sch.uk", "school.county.sch.uk"], ["a.shop.com.au", "shop.com.au"], ["t.co", "t.co"], ["example.com", "example.com"]];
  for (const [host, org] of read) assert.equal(orgOf(host), org, host);
  assert.equal(sameOrg("one.co.uk", "two.co.uk"), false);
  assert.equal(sameOrg("one.github.io", "two.github.io"), false);
  assert.equal(plainHost("B\u00dcCHER.example"), "xn--bcher-kva.example");
  for (const host of ["", "localhost", "1.2.3.4", "a..b", "-a.example", "a b.example", "[::1]"]) assert.equal(plainHost(host), null, host);
});
