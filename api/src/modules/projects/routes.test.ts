import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { createNextStore, keptSteps, mostNextSteps, readNextText } from "./next.js";
import { badNext, notListed, nextUnreadable, nextGuest, projectGuest, projects, projectsOff } from "./routes.js";
import type { ProjectRead, Projects, ProjectsRead } from "./types.js";

const project: ProjectRead = { owner: "example-user", name: "alpha", source: { state: "ok", why: null }, at: "2026-11-29T12:00:00.000Z", private: false, pushedAt: null, defaultBranch: "main", lastCommit: null, commits: [], month: null, todos: null, actions: null, tests: null };
const shown: ProjectsRead = { source: { state: "ok", why: null }, at: "2026-11-29T12:00:00.000Z", projects: [project, { ...project, name: "beta", private: true }] };
const reader: Projects = { read: () => shown, refresh: async () => shown, start: () => undefined, stop: () => undefined };

async function app(file?: string, guestNow?: () => boolean) {
  const folder = await mkdtemp(join(tmpdir(), "projects106-next-"));
  const next = createNextStore({ file: file ?? join(folder, "projects", "next.json"), now: () => Date.parse("2026-11-29T13:00:00.000Z") });
  const lines: Record<string, number | string>[] = [];
  const server = Fastify();
  server.register(projects, { prefix: "/projects", projects: reader, next, guestNow, log: (facts) => lines.push(facts) });
  return { server, folder, lines, file: file ?? join(folder, "projects", "next.json") };
}

test("GET /projects gives the last read with each next step, kept from the browser's cache, without asking GitHub", async () => {
  const { server } = await app();
  const reply = await server.inject({ method: "GET", url: "/projects" });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"]], [200, "no-store"]);
  assert.deepEqual(reply.json(), { source: shown.source, at: shown.at, nextState: "ok", projects: shown.projects.map((one) => ({ ...one, next: null })) });
});

test("in guest mode GET /projects leaves out private projects and every next step, and a private project's own read is refused", async () => {
  let guest = false;
  const { server } = await app(undefined, () => guest);
  for (const name of ["alpha", "beta"]) await server.inject({ method: "PUT", url: `/projects/example-user/${name}/next`, payload: { text: `Next for ${name}` } });
  assert.deepEqual((await server.inject({ method: "GET", url: "/projects" })).json().projects.map((one: { name: string }) => one.name), ["alpha", "beta"]);
  guest = true;
  const list = await server.inject({ method: "GET", url: "/projects" });
  assert.deepEqual([list.statusCode, list.json()], [200, { source: shown.source, at: shown.at, nextState: "ok", projects: [{ ...project, next: null }] }]);
  const open = await server.inject({ method: "GET", url: "/projects/example-user/alpha" });
  assert.deepEqual([open.statusCode, open.json().next], [200, null]);
  const shut = await server.inject({ method: "GET", url: "/projects/example-user/beta" });
  assert.deepEqual([shut.statusCode, shut.json()], [403, projectGuest]);
  assert.ok(!JSON.stringify(list.json()).includes("Next for") && !shut.body.includes("beta"));
  const over = await server.inject({ method: "PUT", url: "/projects/example-user/alpha/next", payload: { text: "Typed over what was hidden" } });
  assert.deepEqual([over.statusCode, over.json()], [409, nextGuest]);
  guest = false;
  assert.equal((await server.inject({ method: "GET", url: "/projects/example-user/alpha" })).json().next.text, "Next for alpha", "one that's hidden is never written over");
  assert.equal((await server.inject({ method: "GET", url: "/projects/example-user/beta" })).json().next.text, "Next for beta");
});

test("the next step is typed for a listed project, kept on the server, cleared with null, and logged as a length only", async () => {
  const { server, lines, file } = await app();
  const set = await server.inject({ method: "PUT", url: "/projects/Example-User/Alpha/next", payload: { text: "  Draw the  cards page\n" } });
  assert.deepEqual([set.statusCode, set.json()], [200, { next: { text: "Draw the cards page", at: "2026-11-29T13:00:00.000Z" } }]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { "example-user/alpha": { text: "Draw the cards page", at: "2026-11-29T13:00:00.000Z" } });
  const one = await server.inject({ method: "GET", url: "/projects/example-user/alpha" });
  assert.deepEqual(one.json().next, { text: "Draw the cards page", at: "2026-11-29T13:00:00.000Z" });
  assert.equal((await server.inject({ method: "GET", url: "/projects" })).json().projects[1].next, null);
  const cleared = await server.inject({ method: "PUT", url: "/projects/example-user/alpha/next", payload: { text: null } });
  assert.deepEqual(cleared.json(), { next: null });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {});
  assert.deepEqual(lines, [{ event: "set", length: 19 }, { event: "cleared", length: 0 }]);
});

test("a repo that isn't listed, bad text and extra fields are refused, and nothing is written", async () => {
  const { server, file } = await app();
  assert.deepEqual((await server.inject({ method: "GET", url: "/projects/example-user/gamma" })).json(), notListed);
  const refused = [
    ["/projects/example-user/gamma/next", { text: "x" }, 404, notListed],
    ["/projects/example-user/alpha/next", { text: "x".repeat(201) }, 400, badNext],
    ["/projects/example-user/alpha/next", { text: 5 }, 400, badNext],
    ["/projects/example-user/alpha/next", { text: "x", by: "jarvis" }, 400, badNext],
    ["/projects/example-user/alpha/next", {}, 400, badNext],
  ] as const;
  for (const [url, payload, status, body] of refused) {
    const reply = await server.inject({ method: "PUT", url, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [status, body], JSON.stringify(payload));
  }
  await assert.rejects(stat(file));
});

test("a next steps file that can't be read is never written over", async () => {
  const folder = await mkdtemp(join(tmpdir(), "projects106-bad-"));
  const file = join(folder, "next.json");
  await writeFile(file, "{not json");
  const { server } = await app(file);
  assert.equal((await server.inject({ method: "GET", url: "/projects" })).json().nextState, "failed");
  const reply = await server.inject({ method: "PUT", url: "/projects/example-user/alpha/next", payload: { text: "x" } });
  assert.deepEqual([reply.statusCode, reply.json()], [409, nextUnreadable]);
  assert.equal(await readFile(file, "utf8"), "{not json");
});

test("steps for projects no longer listed are still there after the next write", async () => {
  const folder = await mkdtemp(join(tmpdir(), "projects106-old-"));
  const file = join(folder, "next.json");
  await writeFile(file, JSON.stringify({ "example-user/old": { text: "Old", at: "2026-11-01T00:00:00.000Z" } }));
  const { server } = await app(file);
  await server.inject({ method: "PUT", url: "/projects/example-user/beta/next", payload: { text: "New" } });
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, "utf8"))), ["example-user/old", "example-user/beta"]);
});

test("the next step's text and the kept file are checked strictly", () => {
  assert.equal(readNextText(null), null);
  assert.equal(readNextText("   "), null);
  assert.equal(readNextText("a\u202eb"), "a b");
  assert.equal(readNextText("x".repeat(201)), undefined);
  assert.equal(readNextText(["x"]), undefined);
  assert.equal(readNextText("\u{1F3B2}".repeat(200)), "\u{1F3B2}".repeat(200), "200 characters counted as code points, not UTF-16 units");
  assert.equal(readNextText("\u{1F3B2}".repeat(201)), undefined);
  assert.equal(readNextText(`   ${"x".repeat(100)}\n\n   ${"y".repeat(99)}   `), `${"x".repeat(100)} ${"y".repeat(99)}`, "the length is the tidied text's");
  assert.equal(readNextText("x".repeat(5000)), undefined);
  assert.deepEqual(keptSteps({ "a/b": { text: "One", at: "2026-11-29T13:00:00.000Z" } }), { "a/b": { text: "One", at: "2026-11-29T13:00:00.000Z" } });
  for (const bad of [[], { "A/b": { text: "x", at: "2026-11-29T13:00:00.000Z" } }, { "a/b": { text: "x\u0007", at: "2026-11-29T13:00:00.000Z" } }, { "a/b": { text: "x", at: "soon" } }, { nope: { text: "x", at: "2026-11-29T13:00:00.000Z" } }]) assert.equal(keptSteps(bad), null, JSON.stringify(bad));
});

test("every route is a 404 saying how to switch it on while PROJECTS is empty", async () => {
  const server = Fastify();
  server.register(projects, { prefix: "/projects" });
  for (const [method, url] of [["GET", "/projects"], ["GET", "/projects/a/b"], ["PUT", "/projects/a/b/next"]] as const) {
    const reply = await server.inject({ method, url, payload: method === "PUT" ? { text: "x" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, projectsOff]);
  }
});

test("saving a next step keeps the ones for projects that have dropped off the list, letting the oldest go only when the file is full", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "projects-kept-")), "next.json");
  const kept = Object.fromEntries(Array.from({ length: mostNextSteps }, (_, n) => [`example-user/quiet-${n}`, { text: `Next ${n}`, at: new Date(Date.parse("2026-10-01T00:00:00Z") + n * 60_000).toISOString() }]));
  const few = Object.fromEntries(Object.entries(kept).slice(0, 2));
  await writeFile(file, JSON.stringify(few));
  const next = createNextStore({ file });
  await next.set("example-user/alpha", "Do it", ["example-user/alpha"]);
  assert.deepEqual(Object.keys((await next.read()).steps).sort(), ["example-user/alpha", "example-user/quiet-0", "example-user/quiet-1"]);
  await writeFile(file, JSON.stringify(kept));
  await next.set("example-user/alpha", "Do it", ["example-user/alpha"]);
  const steps = (await next.read()).steps;
  assert.deepEqual([Object.keys(steps).length, "example-user/quiet-0" in steps, "example-user/quiet-1" in steps, "example-user/alpha" in steps], [mostNextSteps, false, true, true]);
});
