import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createServer, request as ask, type IncomingHttpHeaders } from "node:http";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hubFile, hubPolicy, rehearsalRefusal, rehearseCountsPath, serveRehearsal, type HubPolicy } from "./rehearse.js";

const hubSite = [
  "http://hub.home {",
  "\tredir https://hub.home{uri}",
  "}",
  "",
  "https://hub.home {",
  "\ttls internal",
  "\theader {",
  "\t\tContent-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'\"",
  "\t\tX-Content-Type-Options \"nosniff\"",
  "\t\tX-Frame-Options \"DENY\"",
  "\t\tReferrer-Policy \"no-referrer\"",
  "\t}",
  "\thandle_path /api/* {",
  "\t\treverse_proxy api:3000",
  "\t}",
  "",
  "\thandle /caddy-root.crt {",
  "\t\trespond 404",
  "\t}",
  "",
  "\thandle {",
  "\t\troot * /srv/hub",
  "\t\tfile_server {",
  "\t\t\thide caddy-root.crt",
  "\t\t}",
  "\t}",
  "}",
  "",
].join("\n");
const tokens = { hub: "h".repeat(64), wall: "lab-wall-token-not-real-0000000000" };
const policy: HubPolicy = { headers: { "Content-Security-Policy": "default-src 'self'; script-src 'self'", "X-Frame-Options": "DENY" }, hidden: ["caddy-root.crt"] };

async function withHubDir(run: (root: string, outside: string) => Promise<void>) {
  const top = await mkdtemp(join(tmpdir(), "rehearse-"));
  const root = join(top, "hub");
  const outside = join(top, "outside");
  await mkdir(join(root, "icons"), { recursive: true });
  await mkdir(outside);
  await writeFile(join(root, "index.html"), "<p>phone</p>");
  await writeFile(join(root, "wall.html"), "<p>wall</p>");
  await writeFile(join(root, "wall.js"), "export {};");
  await writeFile(join(root, "caddy-root.crt"), "not served");
  await writeFile(join(root, "icons", "index.html"), "<p>icons</p>");
  await writeFile(join(outside, "secret.txt"), "outside");
  await symlink(join(outside, "secret.txt"), join(root, "escape.txt"));
  try {
    await run(root, outside);
  } finally {
    await rm(top, { recursive: true, force: true });
  }
}

async function listen(server: ReturnType<typeof createServer>): Promise<number> {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return (server.address() as AddressInfo).port;
}

async function close(server: ReturnType<typeof createServer>) {
  await new Promise((done) => server.close(done));
}

async function statusOf(port: number, path: string): Promise<number | undefined> {
  return new Promise((done, fail) => {
    ask({ host: "127.0.0.1", port, path, signal: AbortSignal.timeout(5_000) }, (answer) => {
      answer.resume();
      done(answer.statusCode);
    }).on("error", fail).end();
  });
}

test("the hub's policy is read from a Caddyfile shaped like the repo's own", () => {
  const read = hubPolicy(hubSite);
  assert.ok(read !== null);
  assert.match(read.headers["Content-Security-Policy"], /^default-src 'self'; script-src 'self'; style-src 'self';/);
  assert.equal(read.headers["X-Frame-Options"], "DENY");
  assert.equal(read.headers["Referrer-Policy"], "no-referrer");
  assert.deepEqual(read.hidden, ["caddy-root.crt"]);
  assert.equal(Object.keys(read.headers).length, 4);
});

test("a Caddyfile without the hub's site, its policy or its script rule gives no policy", () => {
  assert.equal(hubPolicy("http://home.home {\n\treverse_proxy homepage:3000\n}\n"), null);
  assert.equal(hubPolicy("https://hub.home {\n\theader {\n\t\tX-Frame-Options \"DENY\"\n\t}\n\thandle {\n\t\troot * /srv/hub\n\t\tfile_server\n\t}\n}\n"), null);
  assert.equal(hubPolicy("https://hub.home {\n\theader {\n\t\tContent-Security-Policy \"default-src 'self'\"\n\t}\n\thandle {\n\t\troot * /srv/hub\n\t\tfile_server\n\t}\n}\n"), null);
  assert.equal(hubPolicy("https://other.home {\n\theader {\n\t\tContent-Security-Policy \"default-src 'self'; script-src 'self'\"\n\t}\n}\nhttps://hub.home {\n\thandle {\n\t\troot * /srv/hub\n\t}\n}\n"), null);
});

test("the rehearsal refuses unless the API is in lab mode with the stand-in and both tokens", () => {
  const good = { LAB: "on", LAB_STANDIN: "http://lab-standin.invalid:8080", API_TOKEN: tokens.hub, WALL_TOKEN: tokens.wall };
  assert.equal(rehearsalRefusal(good), null);
  assert.equal(rehearsalRefusal({ ...good, LAB: "off" }), "LAB is not on");
  assert.equal(rehearsalRefusal({ ...good, LAB: undefined }), "LAB is not on");
  assert.equal(rehearsalRefusal({ ...good, LAB_STANDIN: "http://192.168.1.10:8080" }), "LAB_STANDIN is not the stand-in's own address");
  assert.equal(rehearsalRefusal({ ...good, LAB_STANDIN: undefined }), "LAB_STANDIN is not the stand-in's own address");
  assert.equal(rehearsalRefusal({ ...good, API_TOKEN: "short" }), "API_TOKEN is missing or short");
  assert.equal(rehearsalRefusal({ ...good, WALL_TOKEN: "" }), "WALL_TOKEN is missing");
});

test("only files inside the pages' folder are found, never hidden ones or ones a link leads out to", async () => {
  await withHubDir(async (root) => {
    assert.equal(await hubFile(root, "/", policy.hidden), join(root, "index.html"));
    assert.equal(await hubFile(root, "/wall.js", policy.hidden), join(root, "wall.js"));
    assert.equal(await hubFile(root, "/icons", policy.hidden), join(root, "icons", "index.html"));
    assert.equal(await hubFile(root, "/caddy-root.crt", policy.hidden), null);
    assert.equal(await hubFile(root, "/../outside/secret.txt", policy.hidden), null);
    assert.equal(await hubFile(root, "/%2e%2e/outside/secret.txt", policy.hidden), null);
    assert.equal(await hubFile(root, "/escape.txt", policy.hidden), null);
    assert.equal(await hubFile(root, "/wall.js%00", policy.hidden), null);
    assert.equal(await hubFile(root, "/%E0%A4%A", policy.hidden), null);
    assert.equal(await hubFile(root, "/nothing.js", policy.hidden), null);
  });
});

test("pages are served with the Caddyfile's headers and the API is reached through /api with the right token", async () => {
  await withHubDir(async (root) => {
    const seen: { path: string; headers: IncomingHttpHeaders }[] = [];
    const api = createServer((request, response) => {
      seen.push({ path: request.url ?? "", headers: request.headers });
      const status = request.url === "/refused" ? 401 : 200;
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify({ ok: status === 200 }));
    });
    const apiPort = await listen(api);
    const { server, counts } = serveRehearsal({ root, policy, tokens, apiPort });
    const port = await listen(server);
    const base = `http://127.0.0.1:${port}`;
    try {
      const page = await fetch(`${base}/wall.html`);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get("content-security-policy"), "default-src 'self'; script-src 'self'");
      assert.equal(page.headers.get("x-frame-options"), "DENY");
      assert.equal(page.headers.get("content-type"), "text/html; charset=utf-8");
      assert.equal(await page.text(), "<p>wall</p>");
      assert.equal((await fetch(`${base}/wall.js`)).headers.get("content-type"), "text/javascript; charset=utf-8");
      const hidden = await fetch(`${base}/caddy-root.crt`);
      assert.equal(hidden.status, 404);
      assert.equal(hidden.headers.get("content-security-policy"), "default-src 'self'; script-src 'self'");
      assert.equal((await fetch(`${base}/escape.txt`)).status, 404);
      assert.equal((await fetch(`${base}/wall.html`, { method: "POST", body: "{}" })).status, 405);
      const health = await fetch(`${base}/api/health?x=1`);
      assert.equal(health.status, 200);
      assert.equal(health.headers.get("content-security-policy"), "default-src 'self'; script-src 'self'");
      await (await fetch(`${base}/api/wall/jarvis?after=0`)).text();
      await (await fetch(`${base}/api/trains`, { headers: { authorization: "Bearer from-the-page" } })).text();
      await (await fetch(`${base}/api/trains`, { headers: { cookie: "hub_token=from-a-login" } })).text();
      await (await fetch(`${base}/api/wallet`)).text();
      const refused = await fetch(`${base}/api/refused`, { method: "POST", body: "{}" });
      assert.equal(refused.status, 401);
      assert.deepEqual(seen.map((one) => one.path), ["/health?x=1", "/wall/jarvis?after=0", "/trains", "/trains", "/wallet", "/refused"]);
      assert.equal(seen[0].headers.authorization, `Bearer ${tokens.hub}`);
      assert.equal(seen[1].headers.authorization, `Bearer ${tokens.wall}`);
      assert.equal(seen[2].headers.authorization, "Bearer from-the-page");
      assert.equal(seen[3].headers.authorization, undefined);
      assert.equal(seen[4].headers.authorization, `Bearer ${tokens.hub}`);
      const counted = await (await fetch(`${base}${rehearseCountsPath}`)).json();
      assert.deepEqual(counted, { pages: 2, missing: 2, api: 6, apiErrors: 1, apiFailed: 0 });
      assert.deepEqual(counts, counted);
    } finally {
      await close(server);
      await close(api);
    }
  });
});

test("an API that isn't answering is counted as failed, not as an error the API gave", async () => {
  await withHubDir(async (root) => {
    const gone = createServer();
    const apiPort = await listen(gone);
    await close(gone);
    const { server, counts } = serveRehearsal({ root, policy, tokens, apiPort });
    const port = await listen(server);
    try {
      const answer = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(answer.status, 502);
      assert.equal(answer.headers.get("content-security-policy"), "default-src 'self'; script-src 'self'");
      assert.equal(counts.apiFailed, 1);
      assert.equal(counts.apiErrors, 0);
    } finally {
      await close(server);
    }
  });
});

test("a path that can't be read is refused, and the rehearsal carries on", async () => {
  await withHubDir(async (root) => {
    const { server } = serveRehearsal({ root, policy, tokens, apiPort: 1 });
    const port = await listen(server);
    try {
      assert.equal(await statusOf(port, "//"), 400);
      assert.equal(await statusOf(port, "/wall.html"), 200);
    } finally {
      server.closeAllConnections();
      await close(server);
    }
  });
});

test("when a page leaves part-way through a reply, or before one starts, the API's side is closed too and it isn't counted as the API failing", async () => {
  await withHubDir(async (root) => {
    const left: string[] = [];
    const api = createServer((request, response) => {
      response.on("close", () => left.push(request.url ?? ""));
      if (request.url !== "/stream") return;
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write("data: one\n\n");
    });
    const apiPort = await listen(api);
    const { server, counts } = serveRehearsal({ root, policy, tokens, apiPort });
    const port = await listen(server);
    try {
      for (const path of ["/stream", "/slow"]) {
        const reached = path === "/slow" ? new Promise((done) => api.once("request", done)) : null;
        const page = ask({ host: "127.0.0.1", port, path: `/api${path}` });
        const started = new Promise((done) => page.on("response", (answer) => answer.once("data", done)));
        page.on("error", () => undefined);
        page.end();
        await (reached ?? started);
        page.destroy();
        for (let looks = 0; looks < 100 && !left.includes(path); looks++) await new Promise((done) => setTimeout(done, 20));
      }
      assert.deepEqual(left, ["/stream", "/slow"]);
      assert.equal(counts.apiFailed, 0);
    } finally {
      server.closeAllConnections();
      api.closeAllConnections();
      await close(server);
      await close(api);
    }
  });
});
