import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { watchedImage, watchedImages } from "./images.js";
import { createRegistry, manifestTypes, registryHosts, registryWhys, RegistryFailed, type RegistryHosts } from "./registry.js";

const digest = `sha256:${"a".repeat(64)}`;
type Asked = { method: string; path: string; query: URLSearchParams; headers: IncomingHttpHeaders };
type Fake = { tokenStatus: number; tokenBody: string; manifestStatus: number; digest: string | null; redirect: boolean };

function json(response: ServerResponse, status: number, body: string) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(body);
}

async function standIn(t: TestContext, over: Partial<Fake> = {}): Promise<{ hosts: RegistryHosts; asked: Asked[] }> {
  const fake: Fake = { tokenStatus: 200, tokenBody: JSON.stringify({ token: "stand-in-token" }), manifestStatus: 200, digest, redirect: false, ...over };
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    asked.push({ method: request.method ?? "", path: url.pathname, query: url.searchParams, headers: request.headers });
    if (fake.redirect) return (response.writeHead(302, { location: "/elsewhere" }), response.end());
    if (url.pathname === "/token") return json(response, fake.tokenStatus, fake.tokenBody);
    const headers: Record<string, string> = { "content-type": "application/vnd.oci.image.index.v1+json" };
    if (fake.digest !== null) headers["docker-content-digest"] = fake.digest;
    response.writeHead(fake.manifestStatus, headers);
    response.end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => new Promise<void>((done) => server.close(() => done())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { hosts: { docker: { token: base, registry: base, service: "registry.docker.io" }, ghcr: { token: base, registry: base, service: "ghcr.io" } }, asked };
}

test("the registries asked are only Docker Hub's token service and registry and GitHub's, over https", () => {
  assert.deepEqual(registryHosts, {
    docker: { token: "https://auth.docker.io", registry: "https://registry-1.docker.io", service: "registry.docker.io" },
    ghcr: { token: "https://ghcr.io", registry: "https://ghcr.io", service: "ghcr.io" },
  });
  assert.deepEqual([...new Set(watchedImages.map((image) => image.registry))].sort(), ["docker", "ghcr"]);
});

test("a digest is an anonymous pull token for that one repository, then a HEAD of the latest tag's manifest with the token and the index types", async (t) => {
  const { hosts, asked } = await standIn(t);
  const jellyfin = watchedImage("jellyfin");
  assert.ok(jellyfin !== null);
  assert.equal(await createRegistry({ hosts }).latest(jellyfin), digest);
  assert.deepEqual(asked.map((one) => `${one.method} ${one.path}`), ["GET /token", "HEAD /v2/jellyfin/jellyfin/manifests/latest"]);
  assert.equal(asked[0].query.get("scope"), "repository:jellyfin/jellyfin:pull");
  assert.equal(asked[0].query.get("service"), "registry.docker.io");
  assert.equal(asked[0].headers.authorization, undefined);
  assert.equal(asked[1].headers.authorization, "Bearer stand-in-token");
  assert.equal(asked[1].headers.accept, manifestTypes);
  assert.match(manifestTypes, /application\/vnd\.oci\.image\.index\.v1\+json/);
  assert.match(manifestTypes, /application\/vnd\.docker\.distribution\.manifest\.list\.v2\+json/);
});

test("linuxserver's lscr.io images are asked of ghcr.io, which lscr.io redirects to", async (t) => {
  const { hosts, asked } = await standIn(t, { tokenBody: JSON.stringify({ access_token: "other-token" }) });
  const sonarr = watchedImage("sonarr");
  assert.ok(sonarr !== null);
  assert.deepEqual([sonarr.registry, sonarr.repository], ["ghcr", "linuxserver/sonarr"]);
  await createRegistry({ hosts }).latest(sonarr);
  assert.equal(asked[0].query.get("service"), "ghcr.io");
  assert.equal(asked[1].path, "/v2/linuxserver/sonarr/manifests/latest");
  assert.equal(asked[1].headers.authorization, "Bearer other-token");
});

test("failures are fixed words, never the registry's reply or the token", async (t) => {
  const image = watchedImage("adguard");
  assert.ok(image !== null);
  const cases: [Partial<Fake>, string][] = [
    [{ tokenStatus: 401 }, registryWhys.tokenRefused(401)],
    [{ tokenStatus: 429 }, registryWhys.limited],
    [{ tokenBody: "not json" }, registryWhys.oddToken],
    [{ tokenBody: JSON.stringify({ token: "" }) }, registryWhys.oddToken],
    [{ manifestStatus: 404 }, registryWhys.refused(404)],
    [{ manifestStatus: 429 }, registryWhys.limited],
    [{ digest: null }, registryWhys.noDigest],
    [{ digest: "sha256:short" }, registryWhys.noDigest],
    [{ redirect: true }, registryWhys.redirect],
  ];
  for (const [over, why] of cases) {
    const { hosts } = await standIn(t, over);
    await assert.rejects(createRegistry({ hosts }).latest(image), (error: unknown) => error instanceof RegistryFailed && error.message === why && !error.message.includes("stand-in-token"));
  }
});

test("a registry that can't be reached says so", async () => {
  const image = watchedImage("homepage");
  assert.ok(image !== null);
  const closed = "http://127.0.0.1:9";
  const hosts: RegistryHosts = { docker: { token: closed, registry: closed, service: "x" }, ghcr: { token: closed, registry: closed, service: "x" } };
  await assert.rejects(createRegistry({ hosts }).latest(image), (error: unknown) => error instanceof RegistryFailed && error.message === registryWhys.unreachable);
});
