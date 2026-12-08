import assert from "node:assert/strict";
import { test } from "node:test";
import { cappedJson, cappedText, ReplyTooBig } from "./capped.js";

test("a reply is read up to its cap and refused past it, by its stated length or as it arrives, without reading the rest", async () => {
  assert.equal(await cappedText(new Response("hello"), 5), "hello");
  await assert.rejects(cappedText(new Response("hello!"), 5), ReplyTooBig);
  await assert.rejects(cappedText(new Response("x", { headers: { "content-length": "999999" } }), 100), /over 1 KB/);
  let pulled = 0;
  const endless = new ReadableStream<Uint8Array>({ pull: (controller) => void (pulled++, controller.enqueue(new Uint8Array(64 * 1024))) });
  await assert.rejects(cappedText(new Response(endless), 256 * 1024), /over 256 KB/);
  assert.ok(pulled < 20, `it stopped reading (${pulled} pieces)`);
  assert.deepEqual(await cappedJson(new Response('{"a":[1]}'), 100), { a: [1] });
  await assert.rejects(cappedJson(new Response("<html>"), 100), SyntaxError);
  assert.equal(await cappedText(new Response(null), 10), "");
});

test("a byte-order mark at the front of a reply is left off, as fetch's own readers leave it off, so JSON saved by a Windows tool still parses", async () => {
  const mark = new Uint8Array([0xef, 0xbb, 0xbf]);
  const marked = (text: string) => new Response(Buffer.concat([mark, Buffer.from(text)]));
  assert.equal(await cappedText(marked("hello"), 100), "hello");
  assert.deepEqual(await cappedJson(marked('{"a":1}'), 100), { a: 1 });
  assert.equal(await marked("hello").text(), "hello", "what the uncapped reader did before");
  assert.equal(await cappedText(new Response(Buffer.from([0x68, 0xff, 0x69])), 100), "h\ufffdi", "bytes that aren't text still come out as the stand-in character, not an error");
});
