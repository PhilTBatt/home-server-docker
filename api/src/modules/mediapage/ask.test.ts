import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { askJson, askPicture, fitWhy, mediaCallMs, mostWhyLength, posterMostBytes, replyMostBytes, SourceFailed, tidyName, tidyText, tidyWho, whyOf } from "./ask.js";

async function stand(handle: (request: IncomingMessage, response: ServerResponse) => void) {
  const seen: string[] = [];
  const server = createServer((request, response) => {
    seen.push(request.url ?? "");
    handle(request, response);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, seen, close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
}

const refused = (status: number) => `Sonarr refused the key (${status})`;

test("a JSON reply is read, and every call has no redirects and the five-second limit", async () => {
  const seen: RequestInit[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => (seen.push(init), Response.json({ a: 1 }))) as typeof fetch;
  assert.deepEqual(await askJson("http://sonarr.example/api/v3/calendar", { headers: { "X-Api-Key": "k" } }, "Sonarr", refused, { fetcher }), { a: 1 });
  assert.deepEqual(await askPicture("http://sonarr.example/p", {}, "Sonarr", { fetcher: (async (_url: string, init: RequestInit) => (seen.push(init), new Response(new Uint8Array([1, 2]), { headers: { "content-type": "image/jpeg" } }))) as typeof fetch }), { type: "image/jpeg", body: new Uint8Array([1, 2]) });
  for (const init of seen) {
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
  }
  assert.equal(mediaCallMs, 5_000);
  assert.equal(replyMostBytes, 8 * 1024 * 1024);
  assert.equal(posterMostBytes, 2 * 1024 * 1024);
});

test("a redirect from a real server is never followed, for a reply or a picture", async () => {
  const server = await stand((request, response) => {
    if (request.url === "/elsewhere") return response.end("{}");
    response.writeHead(302, { location: "/elsewhere" }).end();
  });
  try {
    await assert.rejects(askJson(`${server.base}/api`, { headers: {} }, "Sonarr", refused, {}), { message: "Sonarr answered with a redirect, which isn't followed" });
    await assert.rejects(askPicture(`${server.base}/poster`, {}, "Radarr", {}), { message: "Radarr answered with a redirect, which isn't followed" });
    assert.deepEqual(server.seen, ["/api", "/poster"]);
  } finally {
    await server.close();
  }
});

test("a refusal, a reply that isn't JSON, no answer in time and no connection are each said plainly", async () => {
  const server = await stand((request, response) => {
    if (request.url === "/refuse") return response.writeHead(401).end("secret body text");
    if (request.url === "/html") return response.end("<html>secret body text</html>");
    if (request.url === "/slow") return;
    response.end("{}");
  });
  try {
    await assert.rejects(askJson(`${server.base}/refuse`, { headers: {} }, "Sonarr", refused, {}), (error: SourceFailed) => error.message === "Sonarr refused the key (401)" && error.status === 401);
    await assert.rejects(askJson(`${server.base}/html`, { headers: {} }, "Sonarr", refused, {}), { message: "Sonarr's reply wasn't JSON" });
    await assert.rejects(askJson(`${server.base}/slow`, { headers: {} }, "Sonarr", refused, { ms: 50 }), { message: "Sonarr didn't answer within 0.05 seconds" });
  } finally {
    await server.close();
  }
  await assert.rejects(askJson(`${server.base}/gone`, { headers: {} }, "Sonarr", refused, {}), { message: "couldn't reach Sonarr" });
});

test("a reply or a picture bigger than its limit is refused, whether it says so or not", async () => {
  const server = await stand((request, response) => {
    const most = request.url?.startsWith("/picture") ? posterMostBytes : replyMostBytes;
    const say = request.url?.endsWith("say") === true;
    response.writeHead(200, { "content-type": "image/png", ...(say ? { "content-length": String(most + 1) } : {}) });
    if (say) return response.end();
    const chunk = Buffer.alloc(256 * 1024);
    let sent = 0;
    const more = () => {
      while (sent <= most) {
        sent += chunk.length;
        if (!response.write(chunk)) return void response.once("drain", more);
      }
      response.end();
    };
    more();
  });
  try {
    for (const end of ["say", "quiet"]) {
      await assert.rejects(askJson(`${server.base}/reply-${end}`, { headers: {} }, "Jellyfin", refused, {}), { message: "Jellyfin's reply was too big" });
      await assert.rejects(askPicture(`${server.base}/picture-${end}`, {}, "Jellyfin", {}), { message: "Jellyfin's reply was too big" });
    }
  } finally {
    await server.close();
  }
});

test("a picture must be an image type, not empty, and its type is given without its parameters", async () => {
  const server = await stand((request, response) => {
    const types: Record<string, string> = { "/html": "text/html", "/none": "", "/svgish": "image/", "/png": "image/PNG; charset=binary", "/empty": "image/jpeg", "/json": "application/json" };
    response.writeHead(200, types[request.url ?? ""] === "" ? {} : { "content-type": types[request.url ?? ""] });
    response.end(request.url === "/empty" ? "" : "pixels");
  });
  try {
    assert.deepEqual(await askPicture(`${server.base}/png`, {}, "Sonarr", {}), { type: "image/png", body: new Uint8Array(Buffer.from("pixels")) });
    for (const path of ["/html", "/none", "/svgish", "/json"]) await assert.rejects(askPicture(`${server.base}${path}`, {}, "Sonarr", {}), { message: "Sonarr's picture wasn't an image" }, path);
    await assert.rejects(askPicture(`${server.base}/empty`, {}, "Sonarr", {}), { message: "Sonarr's picture was empty" });
  } finally {
    await server.close();
  }
});

test("every why ask.ts can give is at most 80 plain characters, and anything else becomes couldn't check", () => {
  const whys = ["Jellyfin", "Sonarr", "Radarr", "qBittorrent", "Seerr"].flatMap((who) => [
    `${who} didn't answer within 5 seconds`,
    `couldn't reach ${who}`,
    `${who}'s reply was too big`,
    `${who}'s reply wasn't JSON`,
    `${who} answered with a redirect, which isn't followed`,
    `${who} had no picture (404)`,
    `${who}'s picture wasn't an image`,
    `${who}'s picture was empty`,
    `couldn't read ${who}`,
  ]);
  for (const why of whys) {
    assert.ok(why.length <= mostWhyLength, why);
    assert.equal(fitWhy(why), why);
  }
  assert.equal(mostWhyLength, 80);
  for (const odd of ["x".repeat(81), "tab\there", "caf\u00e9", "\u202eflip"]) assert.equal(fitWhy(odd), "couldn't check");
  assert.equal(whyOf(new Error("secret"), "Sonarr"), "couldn't read Sonarr");
  assert.equal(whyOf(new SourceFailed("Sonarr refused the key (403)"), "Sonarr"), "Sonarr refused the key (403)");
});

test("text is tidied of hidden characters and cut in UTF-16 units, never splitting a surrogate pair", () => {
  assert.equal(tidyText("a\u200b\u200c\u200d\u2060b\u202a\u202bc\u2066d\u0000e\u0085f\u2028g\u00adh\u034fi\u115fj", 80), "a b c d e f g h i j");
  assert.equal(tidyText("x".repeat(78) + "\u{1F3AC}\u{1F3AC}", 80), "x".repeat(78) + "\u{1F3AC}");
  assert.equal(tidyText("x".repeat(79) + "\u{1F3AC}", 80), "x".repeat(79));
  assert.equal(tidyText("lone \ud83c high", 80), "lone high");
  assert.equal(tidyText(5, 80), "");
  assert.equal(tidyName("n".repeat(100)).length, 80);
  assert.equal(tidyWho("w".repeat(100))?.length, 40);
  assert.equal(tidyWho("\u200b"), null);
});
