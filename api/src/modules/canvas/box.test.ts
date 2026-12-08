import assert from "node:assert/strict";
import { test } from "node:test";
import { frameCsp, refusals, sandboxHeaders, wrapPage } from "./box.js";
import { sandboxPolicy } from "./box-policy.js";
import { pageGuard } from "./guard.js";

test("the hub refuses markup that loads, links or leaves", () => {
  for (const bad of [
    '<a href="https://x.example">x</a>',
    "<A HREF=x>",
    "<a>",
    '<link rel="preconnect" href="//x.example">',
    '<LINK rel="dns-prefetch" href="//x.example">',
    '<meta http-equiv="refresh" content="0;url=https://x.example">',
    '<img src="https://x.example/p.gif">',
    "<img src=//x.example/p.gif>",
    '<div style="background:url(//x.example/a.png)">',
    "<style>@import 'x.css';</style>",
    '<script type="speculationrules">{}</script>',
    "<svg><a href='#x'>x</a></svg>",
    "<iframe></iframe>",
    "<form></form>",
    "<object></object>",
    "<embed>",
    "<base href=x>",
    "<area>",
    "<frameset></frameset>",
  ])
    assert.notDeepEqual(refusals(bad), [], bad);
});

test("a link tag hidden from the scan by commented-out script tags is still refused", () => {
  assert.notDeepEqual(refusals('<!-- <script> --><link rel="preconnect" href="http://x.example/"><!-- </script> -->'), []);
  assert.notDeepEqual(refusals('<div title="<script>"></div><link rel="dns-prefetch" href="//x.example"><div title="</script>"></div>'), []);
  assert.notDeepEqual(refusals('<!-- <script> --><script type="speculationrules">{"prefetch":[]}</script><!-- </script> -->'), []);
  assert.notDeepEqual(refusals("<script>const tag = '<link rel=preconnect href=//x.example>';</script>"), []);
});

test("normal pages pass", () => {
  for (const good of [
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width">',
    '<img src="data:image/png;base64,AAAA">',
    "<script>let base = 1; if (collector < base) {} const data = // note\n 1; const u = 'https://example.org';</script>",
    "<p>Source: https://example.org/page</p>",
    '<svg><use href="#dot"/></svg>',
    "<script>for (let i = 0; i<a.length; i++) {}</script>",
    "<canvas id=c></canvas><input type=range><button>Go</button>",
  ])
    assert.deepEqual(refusals(good), [], good);
});

test("each refusal names the rule and a short piece of what it found", () => {
  const [found] = refusals('<link rel="preconnect" href="//x.example">');
  assert.match(found ?? "", /^a tag that loads, links or leaves: "<link /);
});

test("the guard goes first, after any doctype", () => {
  const wrapped = wrapPage("<!DOCTYPE html><html><head><script>x()</script></head></html>", pageGuard);
  assert.ok(wrapped.startsWith("<!DOCTYPE html><script>"));
  assert.ok(wrapped.indexOf(pageGuard) < wrapped.indexOf("x()"));
  const bare = wrapPage("<script>x()</script>", pageGuard);
  assert.ok(bare.startsWith("<!doctype html><script>"));
  assert.ok(bare.indexOf(pageGuard) < bare.indexOf("x()"));
  const bom = wrapPage("\ufeff  <!doctype html><p>x</p>", pageGuard);
  assert.ok(bom.indexOf(pageGuard) < bom.indexOf("<p>"));
  assert.throws(() => wrapPage("<p>x</p>", "</script>"));
});

test("the guard can't be closed early and removes the peer-to-peer constructors and the element makers it must", () => {
  assert.doesNotMatch(pageGuard, /<\/script/i);
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebTransport", "setHTMLUnsafe", "createElement", "createElementNS", "window.stop"]) assert.ok(pageGuard.includes(name), name);
  for (const tag of ['"a"', '"link"', '"iframe"', '"script"', '"form"', '"meta"', '"base"']) assert.ok(pageGuard.includes(tag), tag);
});

test("the sandbox's headers: no network, sandboxed, framed only by the hub", () => {
  const headers = sandboxHeaders("https://hub.home");
  const csp = headers["Content-Security-Policy"] ?? "";
  for (const piece of ["default-src 'none'", "script-src 'unsafe-inline'", "base-uri 'none'", "form-action 'none'", "require-trusted-types-for 'script'", "trusted-types 'none'", "frame-ancestors https://hub.home", "sandbox allow-scripts"]) assert.ok(csp.includes(piece), piece);
  assert.doesNotMatch(csp, /\{hub\}|allow-same-origin|https?:\/\/(?!hub\.home)/);
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["Referrer-Policy"], "no-referrer");
  assert.equal(headers["X-DNS-Prefetch-Control"], "off");
  assert.equal(headers["Cache-Control"], "no-store");
  assert.match(headers["Permissions-Policy"] ?? "", /camera=\(\), clipboard-read=\(\)/);
});

test("the frame's own attributes match the box", () => {
  assert.equal(sandboxPolicy.iframe.sandbox, "allow-scripts");
  assert.equal(sandboxPolicy.iframe.allow, "");
  assert.equal(sandboxPolicy.iframe.referrerpolicy, "no-referrer");
  assert.match(frameCsp(), /^default-src 'none'/);
  assert.deepEqual([sandboxPolicy.box.width, sandboxPolicy.box.height], [1200, 540]);
  assert.equal(sandboxPolicy.messages.mostValueLength, 16);
  assert.deepEqual([...sandboxPolicy.messages.types], ["answered", "done", "next"]);
});

test("the scan stays quick on pages built to stall it: long runs of spaces after an attribute or url(, and thousands of unclosed meta or script tags, at the page size limit", () => {
  const big = 200_000;
  const pages = [
    `<img alt=x src=${" ".repeat(big)}>`,
    `<p style="background:url(${" ".repeat(big)})">`,
    "<meta ".repeat(Math.floor(big / 6)),
    "<script ".repeat(Math.floor(big / 8)),
    `<img src ${" ".repeat(big)}>`,
  ];
  for (const page of pages) {
    const began = performance.now();
    refusals(page);
    const took = performance.now() - began;
    assert.ok(took < 1500, `${page.slice(0, 20)}… took ${Math.round(took)} ms`);
  }
  assert.deepEqual(refusals(`<img src = " https://example.com/x.png">`).length, 1);
  assert.deepEqual(refusals(`<p style="background:url( 'https://example.com/x.png')">`).length, 1);
  assert.equal(refusals(`<meta ${"x".repeat(1200)}>`).some((why) => why.startsWith("a meta tag too long to check")), true);
  assert.deepEqual(refusals(`<meta ${"a ".repeat(100)}http-equiv="refresh">`).length, 1);
});
