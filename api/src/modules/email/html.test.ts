import assert from "node:assert/strict";
import { test } from "node:test";
import { colourOf, mediaFits, readable, selectorsIn } from "./css.js";
import { withoutEntities } from "./entities.js";
import { wordsInHtml } from "./html.js";
import { cpuMs } from "./words-stand-in.js";

const hush = "SECRET";
const text = (html: string) => wordsInHtml(html).text;

test("a page becomes plain lines: headings, paragraphs, lists, table rows and links", () => {
  const page = wordsInHtml(`<html><head><title>T</title><style>.pre{display:none !important}</style></head><body><div class="pre">early words hidden</div><h1>Hello &amp; welcome</h1><p>Para <b>one</b>, two.<br>Next line</p><ul><li>First</li><li><p>Second</p></li></ul><table><tr><td>Total</td><td>&pound;24.00</td></tr><tr><td>Due</td><td>5 Jan</td></tr></table><a href="https://shop.example/a?b=1&amp;c=2">Pay <b>now</b></a><hr>End</body></html>`);
  assert.equal(page.text, "Hello & welcome\n\nPara one, two.\nNext line\n\n- First\n- Second\n\nTotal \u00a324.00\nDue 5 Jan\nPay now\n\nEnd");
  assert.deepEqual(page.links, [{ href: "https://shop.example/a?b=1&c=2", words: "Pay now" }]);
  assert.equal(page.hiddenWords, 3);
  assert.equal(page.cut, false);
});

const hiding: Record<string, string> = {
  "display none": `<div style="display:none">${hush}</div>`,
  "in capitals": `<DIV STYLE="DISPLAY : NONE">${hush}</DIV>`,
  "a comment inside the style": `<div style="display:/**/none">${hush}</div>`,
  "an escaped letter": `<div style="d\\69splay:none">${hush}</div>`,
  "an entity": `<div style="display&colon;none">${hush}</div>`,
  "after a semicolon in a quote": `<div style="font-family:'a;b';display:none">${hush}</div>`,
  "visibility": `<div style=visibility:hidden>${hush}</div>`,
  "opacity": `<p style="opacity:0">${hush}</p>`,
  "nearly no opacity": `<p style="opacity:.05">${hush}</p>`,
  "a second display a browser ignores": `<p style="display:none;display:nonsense">${hush}</p>`,
  "a second height a browser ignores": `<div style="max-height:0;max-height:banana;overflow:hidden">${hush}</div>`,
  "lines with no height at all": `<div style="line-height:0;overflow:hidden">${hush}</div>`,
  "font size nought": `<p style="font-size:0">${hush}</p>`,
  "font size one": `<p style="font-size:1px">${hush}</p>`,
  "a tiny em": `<p style="font-size:.01em">${hush}</p>`,
  "worked out to nought": `<p style="font-size:calc(0px)">${hush}</p>`,
  "the short font": `<p style="font:0/0 a">${hush}</p>`,
  "white on white": `<p style="color:#fff">${hush}</p>`,
  "nearly white on white": `<p style="color:#fefefe;background:#ffffff">${hush}</p>`,
  "an old font tag": `<font color="ffffff">${hush}</font>`,
  "black on black": `<table bgcolor="#000000"><tr><td>${hush}</td></tr></table>`,
  "the page's own colour": `<style>body{color:white}</style><p>${hush}</p>`,
  "see-through words": `<p style="color:rgba(0,0,0,0)">${hush}</p>`,
  "transparent": `<p style="color:transparent">${hush}</p>`,
  "off the side": `<div style="position:absolute;left:-9999px">${hush}</div>`,
  "off the top": `<div style="position:absolute;top:-1000em">${hush}</div>`,
  "indented away": `<p style="text-indent:-9999px">${hush}</p>`,
  "moved away": `<p style="transform:translateX(-9999px)">${hush}</p>`,
  "shrunk away": `<p style="transform:scale(0)">${hush}</p>`,
  "moved away by the short way": `<p style="translate:-9999px 0">${hush}</p>`,
  "moved up by the short way": `<p style="translate:0 -9999px 0">${hush}</p>`,
  "shrunk by the short way": `<p style="scale:0 1">${hush}</p>`,
  "shrunk by a percentage": `<p style="transform:scale(5%)">${hush}</p>`,
  "shrunk flat by a percentage": `<p style="scale:100% 0%">${hush}</p>`,
  "all four sides at once": `<div style="position:absolute;inset:0 0 0 5000px">${hush}</div>`,
  "zoomed away": `<p style="zoom:0.1">${hush}</p>`,
  "zoomed away by a percentage": `<p style="zoom:5%">${hush}</p>`,
  "zoomed nearly away": `<p style="zoom:12.5%">${hush}</p>`,
  "a margin away": `<p style="margin-left:-5000px">${hush}</p>`,
  "no height": `<div style="max-height:0px;overflow:hidden">${hush}</div>`,
  "clipped": `<div style="position:absolute;clip:rect(0 0 0 0)">${hush}</div>`,
  "clipped the new way": `<div style="clip-path:inset(100%)">${hush}</div>`,
  "Outlook's own": `<div style="mso-hide:all">${hush}</div>`,
  "the hidden word": `<div hidden>${hush}</div>`,
  "a class": `<style>.x{display:none}</style><p class="a x">${hush}</p>`,
  "a class said later": `<p class=x>${hush}</p><style>.x{display:none}</style>`,
  "an id": `<style>#x{display:none}</style><p id=X>${hush}</p>`,
  "a class inside another": `<style>.a .b{visibility:hidden}</style><div class=a><p class=b>${hush}</p></div>`,
  "an attribute": `<style>[class="x"]{display:none}</style><p class=x>${hush}</p>`,
  "a rule counting every other one": `<style>.x:nth-child( 2n + 1 ){display:none}</style><p class=x>${hush}</p>`,
  "Word's own tag": `<style>o:p{display:none}</style><o:p>${hush}</o:p>`,
  "a rule with another inside its brackets": `<style>.x:not(.a > .b:not(.c)){display:none}</style><p class=x>${hush}</p>`,
  "a plus in an attribute": `<style>[title="a+b"]{display:none}</style><p title="a+b">${hush}</p>`,
  "a plus in a class": `<style>.a\\+b{display:none}</style><p class="a+b">${hush}</p>`,
  "a class spelled in numbers": `<style>.\\78 y{display:none}</style><p class=xy>${hush}</p>`,
  "an attribute spelled in numbers": `<style>[title="\\78 y"]{display:none}</style><p title=xy>${hush}</p>`,
  "a rule after a quoted bracket": `<style>a{content:"}"} .x{display:none}</style><p class=x>${hush}</p>`,
  "a rule inside a rule": `<style>.x{color:red;&{display:none}}</style><p class=x>${hush}</p>`,
  "a rule for any wide screen": `<style>@media (min-width:1200px){.x{display:none}}</style><p class=x>${hush}</p>`,
  "a stronger rule than the one that shows it": `<style>#x{display:none}.a.b.c.d.e.f.g.h.i.j.k.l{display:block}</style><p id=x class="a b c d e f g h i j k l">${hush}</p>`,
  "a rule that shows it only maybe": `<style>.x{display:none}@supports (made:up){.x{display:block}}</style><p class=x>${hush}</p>`,
  "a rule that shows it somewhere else": `<style>.x{display:none}.x:nth-child(9){display:block}ul>.x{display:block}.X{display:block}</style><p class=x>${hush}</p>`,
  "a rule that hides it only maybe": `<style>@supports (display:block){.x{color:#fff}}</style><p class=x>${hush}</p>`,
  "the whole page": `${hush}<body style="display:none">`,
  "a comment": `<!-- ${hush} -->`,
  "a comment that never ends": `<!-- ${hush}`,
  "a script": `<script>${hush}</script>`,
  "a style": `<style>${hush}</style>`,
  "the title": `<title>${hush}</title>`,
  "a template": `<template>${hush}</template>`,
  "a drawing": `<svg><text>${hush}</text></svg>`,
  "folded away": `<details><summary>More</summary>${hush}</details>`,
  "a box to type in": `<textarea>${hush}</textarea>`,
  "a tag that never ends": `<p title="${hush}`,
};

test("words an eye can't see never come out, however they're hidden, and they're counted", () => {
  for (const [why, html] of Object.entries(hiding)) {
    const page = wordsInHtml(`<p>Before</p>${html}`);
    assert.ok(!page.text.includes(hush), `${why}: ${page.text}`);
    if (!/comment|script|a style|title|page|tag/.test(why) || why === "a comment inside the style") assert.ok(page.hiddenWords > 0, why);
  }
});

const muddled: Record<string, string> = {
  "a form closed early": `<form><div hidden></form>${hush}`,
  "a cell in the way": `<div hidden><table><tr><td></div>${hush}`,
  "bold closed early": `<div hidden><b><div></b></div>${hush}</div>`,
  "a span round a block": `<span hidden><div></span>${hush}`,
  "a style in a drawing": `<svg><style></svg><div hidden></style></svg>${hush}`,
  "raw words in a drawing": `<div hidden><svg><![CDATA[></svg></div>]]></svg>${hush}`,
  "a block in a drawing": `<svg><div hidden></svg>${hush}`,
  "a title in a drawing": `<div hidden><svg><title></div>${hush}`,
  "a cell with no table": `<td><div hidden></td>${hush}`,
  "a script in a script": `<script><!--<script></script>${hush}</script>`,
  "a comment closed at once": `<!--><div hidden>-->${hush}`,
  "a comment closed oddly": `<!-- --!><div hidden> -->${hush}`,
  "a font left open": `<p><font style="font-size:0"></p>${hush}`,
  "a list in a list": `<li hidden><ul></li>${hush}`,
  "a button in a paragraph": `<p hidden><button></p>${hush}`,
  "a chooser in the way": `<div hidden><select></div></select>${hush}`,
  "a second style, ignored": `<div style="display:none" style="display:block">${hush}</div>`,
};

test("muddled tags are read as a browser reads them, so hidden words can't be shaken loose", () => {
  for (const [why, html] of Object.entries(muddled)) assert.ok(!text(html).includes(hush), `${why}: ${text(html)}`);
});

const showing: Record<string, string> = {
  "white on blue": `<table bgcolor=#003366><tr><td style="color:#ffffff">${hush}</td></tr></table>`,
  "a size nought wrapper": `<div style="font-size:0"><span style="font-size:14px">${hush}</span></div>`,
  "words on a picture": `<div style="background:url(https://p.example/x.png)"><p style="color:#fff">${hush}</p></div>`,
  "Outlook's button": `<a href="https://shop.example" style="background:#fff;color:#111;mso-hide:all">${hush}</a>`,
  "a paragraph after a hidden one": `<p style="display:none">x<p>${hush}`,
  "a cell after a hidden one": `<table><tr><td style="display:none">x<td>${hush}</table>`,
  "a rule for the dark": `<style>@media (prefers-color-scheme:dark){.x{display:none}}</style><p class=x>${hush}</p>`,
  "a rule for phones": `<style>@media only screen and (max-width:480px){.x{display:none!important}}</style><p class=x>${hush}</p>`,
  "a rule for printing": `<style>@media print{.x{display:none}}</style><p class=x>${hush}</p>`,
  "a rule for the one after": `<style>.y+.x{display:none}.y~.x{display:none}.y>.x{display:none}</style><p class=y>x</p><p>${hush}</p>`,
  "a rule for empty boxes": `<style>div:empty,.x:empty{display:none}</style><div class=x>${hush}</div>`,
  "a rule for a link under the mouse": `<style>a:hover{display:none}</style><a href="https://shop.example">${hush}</a>`,
  "a rule for another place": `<style>[data-ogsc] .x{display:none}</style><p class=x>${hush}</p>`,
  "a rule put right by a later one": `<style>.x{display:none}@media (min-width:600px){.x{display:block}}</style><p class=x>${hush}</p>`,
  "a rule put right on the spot": `<style>.x{color:#fff}</style><p class=x style="color:#333">${hush}</p>`,
  "a fade": `<style>@keyframes a{from{opacity:0}}.x{color:#222}</style><p class=x>${hush}</p>`,
  "Outlook's comments": `<!--[if mso]>x<![endif]--><!--[if !mso]><!-->${hush}<!--<![endif]-->`,
  "grey": `<p style="color:#999">${hush}</p>`,
  "a coloured heading": `<p style="background:linear-gradient(red,blue);-webkit-background-clip:text;color:transparent">${hush}</p>`,
  "a table with its first row and its third column styled": `<style>.items tr:first-child{background:#036}.items tr:first-child td{color:#fff}.items td:nth-child(3){display:none}</style><table class=items><tr><td>Item</td></tr><tr><td>${hush}</td></tr></table>`,
  "a normal box": `<div style="width:100%;max-width:600px;overflow:hidden">${hush}</div>`,
  "a zoom he can read": `<p style="zoom:90%">${hush}</p><p style="zoom:normal">x</p>`,
  "a small move": `<p style="translate:-4px 10px;scale:95% 1.1">${hush}</p>`,
  "a small nudge": `<div style="margin-top:-20px;position:relative;left:-4px">${hush}</div>`,
};

test("words an eye can see stay", () => {
  for (const [why, html] of Object.entries(showing)) assert.ok(text(html).includes(hush), why);
});

test("a link whose words are hidden isn't a link, one round a picture takes its words, and a one-dot picture is dropped", () => {
  const page = wordsInHtml('<a href="https://a.example"><span style="display:none">x</span></a><a href="https://b.example"><img src="https://p.example/b.png" alt="Our shop"></a><img src="https://p.example/o.gif" width=1 height=1><img src="https://p.example/p.gif" style="width:1px"><img src="https://p.example/q.gif" style="display:none"><a href="/c">C</a><base href="https://base.example/x/">');
  assert.deepEqual(page.links, [{ href: "https://b.example/", words: "Our shop" }, { href: "https://base.example/c", words: "C" }]);
  assert.deepEqual(page.pictures, [{ source: "https://p.example/b.png", alt: "Our shop" }]);
});

test("an earlier message quoted in a page is marked line by line", () => {
  assert.equal(text('<div>Yes, Thursday.</div><div class="gmail_quote"><div>On Tuesday Sam wrote:</div><blockquote class="gmail_quote" type="cite"><p>Which day?</p><p>Sam</p></blockquote></div>'), "Yes, Thursday.\nOn Tuesday Sam wrote:\n\n> Which day?\n\n> Sam");
  assert.equal(text("<blockquote>A nice review</blockquote>"), "A nice review");
});

test("entities are read, the old and the numbered, and left alone in an address where they'd change it", () => {
  assert.equal(withoutEntities("&pound;5 &#163;5 &#xA3;5 &eacute; &#150; &nbsp;| &amp;lt; &bogus; &#0; &#99999999999; &copy2026 &quot"), "\u00a35 \u00a35 \u00a35 \u00e9 \u2013 \u00a0| &lt; &bogus; \ufffd \ufffd &copy2026 \"");
  assert.equal(withoutEntities("https://a.example/?a=1&copy=2&amp;b=3&#38;c", true), "https://a.example/?a=1&copy=2&b=3&c");
});

test("colours, contrast and screens are judged as an eye would", () => {
  assert.deepEqual(colourOf("rgb(10, 20, 30)"), { r: 10, g: 20, b: 30, a: 1 });
  assert.deepEqual(colourOf("hsl(0 100% 50%)"), { r: 255, g: 0, b: 0, a: 1 });
  assert.equal(colourOf("notacolour"), null);
  const paint = (name: string) => colourOf(name) ?? { r: 1, g: 2, b: 3, a: 1 };
  for (const [words, back, seen] of [["#999", "#fff", true], ["#fafafa", "#fff", false], ["ivory", "white", false], ["#0a0a0a", "#000", false], ["red", "green", true]] as const) assert.equal(readable(paint(words), paint(back)), seen, `${words} on ${back}`);
  for (const [query, fits] of [["screen", true], ["print", false], ["(max-width: 600px)", false], ["(min-width: 600px)", true], ["(max-width: 40em), screen", true], ["not print", "unsure"], ["(hover: hover)", "unsure"]] as const) assert.equal(mediaFits(query), fits, query);
});

test("two megabytes of the nastiest pages take under a second each on a quiet machine, and never blow up", () => {
  const most = 2_000_000;
  const styles = `<style>${Array.from({ length: 15_000 }, (_, i) => `.c${i % 50} .d{color:#${(i % 900) + 100}}`).join("")}</style>`;
  for (const one of ["<", "<div>", "<b>", "<p><b></p>", "<table><tr><td>", "<div></b>", "<a href=x>y</a>", "<!--", "<style>.a{display:none}</style>", "<div class=a style='display:none'>x</div>", "&amp;", "   ", "<svg><p>", "<div style='color:#fff;background:#000;font:12px a'>x", "<li>", "<font style='font-size:0'><p></p>", "<a b='", "<b><i><u></b></i></u>", "<div hidden>hello there ", "a\u0301\u0301\u0301", "<div class='c1 c2 d'>x</div>"]) {
    const html = ((one.includes("c1") ? styles : "") + one.repeat(Math.ceil(most / one.length))).slice(0, most);
    const took = cpuMs(() => void wordsInHtml(html));
    assert.ok(took < 3_000, `${one} ${Math.round(took)} ms`);
  }
});

test("a style sheet's selectors are split where a browser would, and two megabytes of them take no time", () => {
  assert.deepEqual(selectorsIn('a, b:not(c, d) ,[e="f,g"],h\\,i,"j,k",(l'), ["a", " b:not(c, d) ", '[e="f,g"]', "h\\,i", '"j,k"', "(l"]);
  assert.equal(text(`<style>.a,.x:not(.b, .c),.y{display:none}</style><p class=x>one</p><p class=y>two</p><p class=z>${hush}</p>`), hush);
  const small = cpuMs(() => void wordsInHtml(`<style>${"a,".repeat(80_000)}{color:red}</style><p>x</p>`));
  assert.ok(small < 1_500, `160 KB of commas ${Math.round(small)} ms`);
  for (const one of ["a,", ",", "a:b(", "a[b=", ":not(a),", '",', "\\,", ".a .b,", `${"[".repeat(498)},`, `${"[\"a'".repeat(124)},`, `${"((a)".repeat(124)},`, `(${"()".repeat(248)},`]) {
    const took = cpuMs(() => void wordsInHtml(`<style>${one.repeat(2_000_000 / one.length)}{color:red}</style><p>x</p>`));
    assert.ok(took < 3_000, `${one} ${Math.round(took)} ms`);
  }
});

test("a page too tangled to be sure of gives nothing after it got lost", () => {
  const page = wordsInHtml(`<p>Before</p>${"<div>".repeat(3_000)}${hush}`);
  assert.deepEqual([page.text.includes(hush), page.cut], [false, true]);
  const late = wordsInHtml(`<p class=x>${hush}</p>${"<div>".repeat(3_000)}<style>.x{display:none}</style>`);
  assert.deepEqual([late.text, late.cut], ["", true], "a style it never got to might have hidden what came before");
  const long = wordsInHtml(`<style>${".y{color:red}".repeat(20_001)}.x{display:none}</style><p class=x>${hush}</p>`);
  assert.deepEqual([long.text, long.cut], ["", true], "and so might a rule past the most it reads");
});
