import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import type { BrainTools } from "./brain-tools.js";
import { connectOverStdio, hubStartMs, startHubTools, withHubTools, type HubConnection } from "./hub-client.js";
import { deskOnly, hubBuiltTools, hubProblemNote, hubWallTools, needsHubYes, switchesOnByHand } from "./hub-tools.js";
import { createLookUpTool, withLookUp } from "./look-up-tool.js";
import { hubActionToolNames, hubReadToolNames, standInHubFile, type HubCall } from "./stand-in-hub.js";

const server = { command: "node", args: ["/mcp/dist/server.js"], token: "hub-token" };

const stillOpen = new Set<() => unknown>();

afterEach(async () => {
  const closing = [...stillOpen];
  stillOpen.clear();
  for (const close of closing) await Promise.resolve().then(close).catch(() => {});
});

function fakeConnection(overrides: Partial<HubConnection> = {}) {
  const calls: { name: string; arguments: Record<string, unknown> }[] = [];
  let closes = 0;
  const connection: HubConnection = {
    listTools: async () => ({ tools: [{ name: "get_status", description: "Status.", inputSchema: { type: "object", properties: {} } }, { name: "get_backup", inputSchema: { type: "object" } }] }),
    callTool: async (params) => {
      calls.push(params);
      return { content: [{ type: "text", text: "line one" }, { type: "image", data: "x" }, { type: "text" }, { type: "text", text: "line two" }] };
    },
    close: async () => {
      closes++;
    },
    ...overrides,
  };
  return { connection, calls, closes: () => closes };
}

test("the hub's tools are listed from its MCP server, ready for the Messages API, and a missing description is empty", async () => {
  const fake = fakeConnection();
  const seen: unknown[] = [];
  const hub = await startHubTools(server, () => assert.fail("no note expected"), async (given, timeoutMs) => {
    seen.push([given, timeoutMs]);
    return fake.connection;
  });
  assert.deepEqual(seen, [[server, 10_000]]);
  assert.equal(hubStartMs, 10_000);
  assert.deepEqual(hub?.definitions, [
    { name: "get_status", description: "Status.", input_schema: { type: "object", properties: {} } },
    { name: "get_backup", description: "", input_schema: { type: "object" } },
  ]);
});

test("a hub tool call passes its input on, joins the text it gets back, and passes on whether it failed", async () => {
  const fake = fakeConnection();
  const hub = await startHubTools(server, () => {}, async () => fake.connection);
  assert.deepEqual(await hub?.run("get_status", { verbose: true }), { content: "line one\nline two", isError: false });
  assert.deepEqual(await hub?.run("get_status", "not an object"), { content: "line one\nline two", isError: false });
  assert.deepEqual(await hub?.run("get_status", ["a"]), { content: "line one\nline two", isError: false });
  assert.deepEqual(fake.calls, [
    { name: "get_status", arguments: { verbose: true } },
    { name: "get_status", arguments: {} },
    { name: "get_status", arguments: {} },
  ]);
  const failing = fakeConnection({ callTool: async () => ({ content: [{ type: "text", text: "Couldn't reach the API" }], isError: true }) });
  const hubFailing = await startHubTools(server, () => {}, async () => failing.connection);
  assert.deepEqual(await hubFailing?.run("get_status", {}), { content: "Couldn't reach the API", isError: true });
  const odd = fakeConnection({ callTool: async () => ({}) });
  assert.deepEqual(await (await startHubTools(server, () => {}, async () => odd.connection))?.run("get_status", {}), { content: "", isError: false });
});

test("a hub tool call that throws comes back as a failed tool, not a failed question", async () => {
  const fake = fakeConnection({
    callTool: async () => {
      throw new Error("Connection closed");
    },
  });
  const hub = await startHubTools(server, () => {}, async () => fake.connection);
  assert.deepEqual(await hub?.run("get_status", {}), { content: "The hub's tool didn't work: Connection closed", isError: true });
});

test("closing the hub's tools closes the MCP server", async () => {
  const fake = fakeConnection();
  const hub = await startHubTools(server, () => {}, async () => fake.connection);
  await hub?.close();
  assert.equal(fake.closes(), 1);
});

test("an MCP server that won't start, won't list its tools, or hangs gives the same note as the Agent SDK and no tools; anything started is closed", async () => {
  const notes: string[] = [];
  assert.equal(
    await startHubTools(server, (note) => notes.push(note), async () => {
      throw new Error("spawn failed");
    }),
    undefined,
  );
  const unlisted = fakeConnection({
    listTools: async () => {
      throw new Error("bad list");
    },
  });
  assert.equal(await startHubTools(server, (note) => notes.push(note), async () => unlisted.connection), undefined);
  assert.equal(unlisted.closes(), 1);
  let finish: (connection: HubConnection) => void = () => {};
  const late = fakeConnection();
  assert.equal(await startHubTools(server, (note) => notes.push(note), () => new Promise((resolve) => (finish = resolve)), 20), undefined);
  finish(late.connection);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(late.closes(), 1);
  const silent = fakeConnection({ listTools: () => new Promise(() => {}) });
  assert.equal(await startHubTools(server, (note) => notes.push(note), async () => silent.connection, 20), undefined);
  assert.equal(silent.closes(), 1);
  assert.deepEqual(notes, Array(4).fill(hubProblemNote("failed")));
});

test("an MCP server that lists no tools counts as not loaded, with the same note as the Agent SDK, and is closed", async () => {
  const notes: string[] = [];
  const empty = fakeConnection({ listTools: async () => ({ tools: [] }) });
  assert.equal(await startHubTools(server, (note) => notes.push(note), async () => empty.connection), undefined);
  assert.equal(empty.closes(), 1);
  assert.deepEqual(notes, [hubProblemNote("no tools listed")]);
});

test("the hub's tools are added after the brain tools, each name goes to its own tools, and the brain keeps a name both have", async () => {
  const brain: BrainTools = {
    definitions: [{ name: "read_file", description: "Read.", input_schema: { type: "object" } }],
    run: async (name) => ({ content: `brain ${name}`, isError: false }),
  };
  assert.equal(withHubTools(brain, undefined), brain);
  const hub = {
    definitions: [
      { name: "get_status", description: "Status.", input_schema: { type: "object" } },
      { name: "read_file", description: "Hub read.", input_schema: { type: "object" } },
    ],
    run: async (name: string) => ({ content: `hub ${name}`, isError: false }),
    close: async () => {},
  };
  const both = withHubTools(brain, hub);
  assert.deepEqual(both.definitions.map((tool) => `${tool.name}: ${tool.description}`), ["read_file: Read.", "get_status: Status."]);
  assert.deepEqual(await both.run("get_status", {}), { content: "hub get_status", isError: false });
  assert.deepEqual(await both.run("read_file", {}), { content: "brain read_file", isError: false });
  assert.deepEqual(await both.run("anything_else", {}), { content: "brain anything_else", isError: false });
});

test("over a real pipe, the MCP server gets the token and read-only mode but not the rest of Jarvis's environment, its read tools work, and closing ends it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-hub-client-"));
  const before = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "sk-ant-test-key";
  try {
    const log = join(dir, "calls.jsonl");
    const hub = await startHubTools({ command: process.execPath, args: [standInHubFile, log], token: "hub-token" }, () => assert.fail("no note expected"), connectOverStdio, 10_000);
    stillOpen.add(() => hub?.close());
    assert.deepEqual(hub?.definitions.map((tool) => tool.name), hubReadToolNames);
    assert.match((await hub?.run("get_alerts", {}))?.content ?? "", /"tool":"get_alerts"/);
    await hub?.close();
    const calls = (await readFile(log, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as HubCall);
    assert.deepEqual(calls, [{ tool: "get_alerts", input: {}, token: "hub-token", actions: "off", anthropicKey: false }]);
  } finally {
    if (before === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = before;
    await rm(dir, { recursive: true, force: true });
  }
});

test("over a real pipe, an MCP server that never answers is stopped once the time is up, not left running", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-hub-hang-"));
  try {
    const script = join(dir, "hang.mjs");
    const pidFile = join(dir, "pid");
    await writeFile(script, 'import { writeFileSync } from "node:fs";\nwriteFileSync(process.argv[2], String(process.pid));\nsetInterval(() => {}, 1000);\n');
    const notes: string[] = [];
    const started = Date.now();
    assert.equal(await startHubTools({ command: process.execPath, args: [script, pidFile], token: "hub-token" }, (note) => notes.push(note), connectOverStdio, 500), undefined);
    assert.ok(Date.now() - started < 5000);
    assert.deepEqual(notes, [hubProblemNote("failed")]);
    const pid = Number(await readFile(pidFile, "utf8"));
    stillOpen.add(() => process.kill(pid, "SIGKILL"));
    const alive = () => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    for (let waited = 0; alive() && waited < 5000; waited += 50) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(alive(), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a switch-on chore the hub only does by hand needs no yes and never reaches the hub: Jarvis is told it's for the desk", async () => {
  const called: unknown[] = [];
  const lister = fakeConnection({ listTools: async () => ({ tools: [{ name: "run_chore", inputSchema: { type: "object" } }] }), callTool: async (call: unknown) => (called.push(call), { content: [{ type: "text", text: "asked" }] }) });
  const tools = await startHubTools({ ...server, actions: true }, () => assert.fail("no note expected"), async () => lister.connection);
  for (const key of switchesOnByHand) {
    const job = `switch-on-${key.toLowerCase().replace(/_/g, "-")}`;
    assert.equal(tools?.needsYes?.("run_chore", { job }), false, key);
    assert.deepEqual(await tools?.run("run_chore", { job }), { content: deskOnly("run_chore", { job }), isError: true, refused: true }, key);
  }
  assert.deepEqual(called, []);
  assert.equal(tools?.needsYes?.("run_chore", { job: "switch-off-sessions" }), true);
  assert.equal(tools?.needsYes?.("run_chore", { job: "switch-on-reminders" }), true);
  assert.deepEqual(await tools?.run("run_chore", { job: "switch-on-reminders" }), { content: "asked", isError: false });
  assert.deepEqual(called, [{ name: "run_chore", arguments: { job: "switch-on-reminders" } }]);
});

test("only the hub tools Jarvis knows are taken: the read tools, plus the actions when they're on; only the actions need a yes", async () => {
  const listed = ["get_status", "scan_library", "reboot_server", "stop_download"].map((name) => ({ name, inputSchema: { type: "object" } }));
  const lister = fakeConnection({ listTools: async () => ({ tools: listed }) });
  const readOnly = await startHubTools(server, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(readOnly?.definitions.map((tool) => tool.name), ["get_status"]);
  assert.equal(readOnly?.needsYes?.("get_status"), false);
  const withActions = await startHubTools({ ...server, actions: true }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(withActions?.definitions.map((tool) => tool.name), ["get_status", "scan_library", "stop_download"]);
  assert.deepEqual(["get_status", "scan_library", "stop_download", "reboot_server"].map((name) => withActions?.needsYes?.(name)), [false, true, true, false]);
  const notes: string[] = [];
  const unknownOnly = fakeConnection({ listTools: async () => ({ tools: [{ name: "reboot_server", inputSchema: {} }] }) });
  assert.equal(await startHubTools(server, (note) => notes.push(note), async () => unknownOnly.connection), undefined);
  assert.deepEqual(notes, [hubProblemNote("no tools listed")]);
});

test("on the plain engine, open_wall_page is taken only with the wall's pages on, and needs no yes; over a real pipe the server is told to give it", async () => {
  const listed = ["get_status", "open_wall_page", "show_cards"].map((name) => ({ name, inputSchema: { type: "object" } }));
  const lister = fakeConnection({ listTools: async () => ({ tools: listed }) });
  assert.deepEqual((await startHubTools(server, () => assert.fail("no note expected"), async () => lister.connection))?.definitions.map((tool) => tool.name), ["get_status"]);
  assert.deepEqual((await startHubTools({ ...server, wallPages: true }, () => assert.fail("no note expected"), async () => lister.connection))?.definitions.map((tool) => tool.name), ["get_status", "open_wall_page"], "show_cards only with the hub's built pages on too");
  const paged = await startHubTools({ ...server, wallPages: true, builtPages: true }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(paged?.definitions.map((tool) => tool.name), ["get_status", "open_wall_page", "show_cards"]);
  assert.equal(paged?.needsYes?.("open_wall_page"), false);
  assert.equal(paged?.needsYes?.("show_cards"), false, "showing cards is like opening a page: no yes");
  const dir = await mkdtemp(join(tmpdir(), "jarvis-hub-client-"));
  try {
    const log = join(dir, "calls.jsonl");
    const hub = await startHubTools({ command: process.execPath, args: [standInHubFile, log], token: "hub-token", wallPages: true, builtPages: true }, () => assert.fail("no note expected"), connectOverStdio, 10_000);
    stillOpen.add(() => hub?.close());
    assert.deepEqual(hub?.definitions.map((tool) => tool.name), [...hubReadToolNames, ...hubWallTools, ...hubBuiltTools]);
    await hub?.run("open_wall_page", { page: "server" });
    await hub?.close();
    const calls = (await readFile(log, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as HubCall);
    assert.deepEqual(calls, [{ tool: "open_wall_page", input: { page: "server" }, token: "hub-token", actions: "off", anthropicKey: false }]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("on the plain engine Spotify's playback controls need no yes unless JARVIS_MUSIC_YES=all, and its playlist and library changes always do", async () => {
  const listed = ["get_spotify_playing", "spotify_pause", "spotify_volume", "spotify_playlist_add", "spotify_save"].map((name) => ({ name, inputSchema: { type: "object" } }));
  const lister = fakeConnection({ listTools: async () => ({ tools: listed }) });
  const changes = await startHubTools({ ...server, actions: true, musicYes: "changes" }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(changes?.definitions.map((tool) => tool.name), ["get_spotify_playing", "spotify_pause", "spotify_volume", "spotify_playlist_add", "spotify_save"]);
  assert.deepEqual(listed.map(({ name }) => changes?.needsYes?.(name)), [false, false, false, true, true]);
  const unset = await startHubTools({ ...server, actions: true }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(listed.map(({ name }) => unset?.needsYes?.(name)), [false, false, false, true, true]);
  const all = await startHubTools({ ...server, actions: true, musicYes: "all" }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(listed.map(({ name }) => all?.needsYes?.(name)), [false, true, true, true, true]);
  const readOnly = await startHubTools({ ...server, musicYes: "changes" }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(readOnly?.definitions.map((tool) => tool.name), ["get_spotify_playing"]);
});

test("combined with the brain tools, only the hub's own actions need a yes, and a brain tool never does", () => {
  const brain: BrainTools = { definitions: [{ name: "read_file", description: "Read.", input_schema: { type: "object" } }], run: async () => ({ content: "", isError: false }) };
  const hub = {
    definitions: [
      { name: "get_status", description: "", input_schema: { type: "object" } },
      { name: "scan_library", description: "", input_schema: { type: "object" } },
    ],
    run: async () => ({ content: "", isError: false }),
    needsYes: (name: string) => name === "scan_library" || name === "read_file",
    close: async () => {},
  };
  const both = withHubTools(brain, hub);
  assert.deepEqual(["read_file", "get_status", "scan_library", "anything"].map((name) => both.needsYes?.(name)), [false, false, true, false]);
  const noAsking = withHubTools(brain, { ...hub, needsYes: undefined });
  assert.equal(noAsking.needsYes?.("scan_library"), false);
});

test("on the plain API engine a reminder's words reach the lure check through both wrappers, so a lure still asks first", () => {
  const brain: BrainTools = { definitions: [{ name: "read_file", description: "Read.", input_schema: { type: "object" } }], run: async () => ({ content: "", isError: false }) };
  const server = { reminderYes: true };
  const hub = {
    definitions: [{ name: "set_reminder", description: "", input_schema: { type: "object" } }],
    run: async () => ({ content: "", isError: false }),
    needsYes: (name: string, input?: unknown) => needsHubYes(server, name, input),
    close: async () => {},
  };
  const lookUp = createLookUpTool({ helper: async () => { throw new Error("not used"); }, now: () => 0 });
  const tools = withLookUp(withHubTools(brain, hub), lookUp);
  assert.equal(tools.needsYes?.("set_reminder", { text: "Sign in at accounts-check.example/login" }), true);
  assert.equal(tools.needsYes?.("set_reminder", { text: "Take the bins out" }), false);
});

test("over a real pipe with the actions on, the MCP server is started with them and lists all ten", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-hub-actions-"));
  try {
    const log = join(dir, "calls.jsonl");
    const hub = await startHubTools({ command: process.execPath, args: [standInHubFile, log], token: "hub-token", actions: true }, () => assert.fail("no note expected"), connectOverStdio, 10_000);
    stillOpen.add(() => hub?.close());
    assert.deepEqual(hub?.definitions.map((tool) => tool.name), [...hubReadToolNames, ...hubActionToolNames]);
    await hub?.run("stop_download", { hash: "abc" });
    await hub?.close();
    assert.deepEqual(JSON.parse(await readFile(log, "utf8")), { tool: "stop_download", input: { hash: "abc" }, token: "hub-token", actions: "on", anthropicKey: false });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("with the actions on, the reminder tools are taken, and only cancelling one needs a yes; read-only, they aren't taken", async () => {
  const listed = ["get_reminders", "set_reminder", "cancel_reminder", "snooze_reminder", "scan_library"].map((name) => ({ name, inputSchema: { type: "object" } }));
  const lister = fakeConnection({ listTools: async () => ({ tools: listed }) });
  const readOnly = await startHubTools(server, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(readOnly?.definitions.map((tool) => tool.name), ["get_reminders"]);
  const withActions = await startHubTools({ ...server, actions: true }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(withActions?.definitions.map((tool) => tool.name), ["get_reminders", "set_reminder", "cancel_reminder", "snooze_reminder", "scan_library"]);
  assert.deepEqual(["get_reminders", "set_reminder", "cancel_reminder", "snooze_reminder", "scan_library"].map((name) => withActions?.needsYes?.(name)), [false, false, true, false, true]);
});

test("set_reminder reaches Claude with the MCP server's own schema, wait (office or home) included, and still needs no yes", async () => {
  const schema = { type: "object", properties: { text: { type: "string" }, at: { type: "string" }, wait: { type: "string", enum: ["office", "home"] } }, required: ["text"] };
  const lister = fakeConnection({ listTools: async () => ({ tools: [{ name: "set_reminder", inputSchema: schema }] }) });
  const tools = await startHubTools({ ...server, actions: true }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual(tools?.definitions.find((tool) => tool.name === "set_reminder")?.input_schema, schema);
  assert.equal(tools?.needsYes?.("set_reminder"), false);
});

test("the plain API engine's hub tools pass a tool's input to the yes check, so a reminder that looks like a lure asks with JARVIS_REMINDER_YES=lures", async () => {
  const listed = ["set_reminder", "snooze_reminder"].map((name) => ({ name, inputSchema: { type: "object" } }));
  const lister = fakeConnection({ listTools: async () => ({ tools: listed }) });
  const lure = { text: "sign in at accounts-check.example/login" };
  const plain = { text: "Bins" };
  const asking = await startHubTools({ ...server, actions: true, reminderYes: true }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.deepEqual([asking?.needsYes?.("set_reminder", lure), asking?.needsYes?.("set_reminder", plain), asking?.needsYes?.("snooze_reminder", lure)], [true, false, false]);
  const off = await startHubTools({ ...server, actions: true }, () => assert.fail("no note expected"), async () => lister.connection);
  assert.equal(off?.needsYes?.("set_reminder", lure), false);
});
