import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { guardFile, guardSeconds, noGuard, noProgram, planToken, searchedName } from "./look-up-claude.js";
import { answerMostBytes, createPageMaker, pagePrompt } from "./wall-page.js";
import { notInResults } from "./web-guard.js";
import { claudePageHelper, copySkill, lineMostBytes, noSkill, pageAllowed, pageAllowedFor, pageArgs, pageDenied, pageDeniedFor, pageEnv, pageModel, pageReader, pageSettings, pageSkillDir, pagesLine, pagesProblem, pageTools, pageToolsFor, pageTurns, pageWebAllowed, pageWebTools, skillMostBytes, skillMostDepth, skillMostFiles, skillMostFolders, stopGraceMs } from "./wall-page-claude.js";

const skillSource = new URL("../../.claude/skills/wall/", import.meta.url).pathname;
const path = `${dirname(process.execPath)}:/usr/bin:/bin`;
const init = (tools: unknown = ["Skill", "Read", "Glob", "Grep"], more: Record<string, unknown> = {}) => ({ type: "system", subtype: "init", tools, mcp_servers: [], permissionMode: "dontAsk", apiKeySource: "none", claude_code_version: "2.1.327", ...more });
const webInit = (more: Record<string, unknown> = {}) => init(["Skill", "Read", "Glob", "Grep", "WebSearch", "WebFetch"], more);
const envelope = { version: 1, kind: "page", id: "capacitor", title: "A capacitor filling", from: "claude-code", showOn: ["wall", "phone"], seconds: 300, private: false, body: { type: "toy", summary: "Drag the resistor.", messages: [], html: "<!doctype html><title>x</title>".padEnd(200, " ") } };
const result = (text: string, extra: Record<string, unknown> = {}) => ({ type: "result", subtype: "success", is_error: false, num_turns: 5, duration_ms: 61_000, total_cost_usd: 0.21, result: text, usage: { input_tokens: 10, output_tokens: 900 }, ...extra });
const stream = (...lines: unknown[]) => `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`;

async function fake(body: string): Promise<{ dir: string; program: string; seen: string }> {
  const dir = await mkdtemp(join(tmpdir(), "fake-page-claude-"));
  const program = join(dir, "claude");
  const seen = join(dir, "seen.json");
  await writeFile(
    program,
    `#!/usr/bin/env node\nconst fs = require("node:fs");\nconst path = require("node:path");\nconst walk = (at, base) => fs.readdirSync(at, { withFileTypes: true }).flatMap((one) => one.isDirectory() ? walk(path.join(at, one.name), base) : [path.relative(base, path.join(at, one.name))]);\nconst input = fs.readFileSync(0, "utf8");\nconst tmp = process.env.CLAUDE_CODE_TMPDIR;\nfs.writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ args: process.argv.slice(2), env: process.env, cwd: process.cwd(), files: walk(process.cwd(), process.cwd()).sort(), input, tmpMode: tmp !== undefined && fs.existsSync(tmp) ? (fs.statSync(tmp).mode & 0o777).toString(8) : null }));\n${body}\n`,
  );
  await chmod(program, 0o755);
  return { dir, program, seen };
}

type Seen = { args: string[]; env: Record<string, string>; cwd: string; files: string[]; input: string; tmpMode: string | null };

const answering = (text: string) => `process.stdout.write(${JSON.stringify(stream(init(), { type: "assistant", message: { content: [{ type: "text", text }] } }, result(text)))});`;

test("the program is started with only the skill and reading its folder, and the web only with JARVIS_PAGES_WEB on: searching and the skill allowed, every other tool and the brain, the notes, the app, homes and the system's files denied, nothing asked, project settings for the skill, no MCP servers and nothing saved", () => {
  const off = pageArgs("sonnet", "{}", false);
  const between = (args: string[], flag: string) => args.slice(args.indexOf(flag) + 1, args.findIndex((arg, at) => at > args.indexOf(flag) && arg.startsWith("--")));
  assert.equal(off[off.indexOf("--tools") + 1], "Skill,Read,Glob,Grep", "off, no web tools at all");
  assert.deepEqual(between(off, "--allowedTools"), ["Skill"]);
  assert.deepEqual(between(off, "--disallowedTools"), [...pageDenied, "WebSearch", "WebFetch"]);
  assert.deepEqual([pageToolsFor(false), pageAllowedFor(false), pageDeniedFor(false)], [pageTools, pageAllowed, [...pageDenied, ...pageWebTools]]);
  assert.deepEqual(off.filter((arg) => !["--tools", "--allowedTools", "--disallowedTools"].includes(arg) && !arg.startsWith("Skill") && !pageDeniedFor(false).includes(arg)), pageArgs("sonnet", "{}", true).filter((arg) => !["--tools", "--allowedTools", "--disallowedTools", "WebSearch"].includes(arg) && !arg.startsWith("Skill") && !pageDenied.includes(arg)), "the rest is the same either way");
  const args = pageArgs("sonnet", "{}", true);
  const after = (flag: string) => args[args.indexOf(flag) + 1];
  assert.deepEqual(args.slice(0, 2), ["-p", "--tools"], "the brief is never an argument, so it can't be read as an option");
  assert.equal(after("--tools"), "Skill,Read,Glob,Grep,WebSearch,WebFetch");
  assert.deepEqual([pageTools, pageWebTools], [["Skill", "Read", "Glob", "Grep"], ["WebSearch", "WebFetch"]]);
  assert.deepEqual(between(args, "--allowedTools"), ["Skill", "WebSearch"], "reading stays in the working folder and a page opens only through the guard");
  assert.deepEqual([pageAllowed, pageWebAllowed], [["Skill"], ["WebSearch"]]);
  assert.deepEqual(between(args, "--disallowedTools"), pageDenied);
  for (const rule of ["Bash", "Write", "Edit", "NotebookEdit", "mcp__*", "Read(//proc/**)", "Read(//brain/**)", "Read(//notes/**)", "Read(//app/**)", "Read(//mcp/**)", "Read(//home/**)", "Read(//skills/**)"]) assert.ok(pageDenied.includes(rule), rule);
  assert.equal(after("--permission-mode"), "dontAsk");
  assert.equal(after("--setting-sources"), "project");
  assert.equal(after("--settings"), "{}");
  assert.equal(after("--model"), "sonnet");
  assert.equal(pageModel, "sonnet");
  assert.equal(after("--max-turns"), String(pageTurns));
  assert.equal(after("--output-format"), "stream-json");
  for (const flag of ["--strict-mcp-config", "--no-session-persistence", "--verbose"]) assert.ok(args.includes(flag), flag);
  for (const flag of ["--bare", "--dangerously-skip-permissions", "--mcp-config", "--add-dir", "--continue", "--resume", "--system-prompt", "--append-system-prompt"]) assert.ok(!args.includes(flag), flag);
});

test("the skill the helper copies tells the page run to draw every circuit with its circuit kit, copied whole, and keeps the rules on simplified models and ranges", async () => {
  const pages = await readFile(join(skillSource, "pages.md"), "utf8");
  assert.match(pages, /\*\*Circuits: always the circuit kit\.\*\* For any circuit diagram, never draw your own symbols: read `examples\/circuit-kit\.js` and copy it whole and unchanged into a `<script>` before your own script\./);
  assert.match(pages, /`examples\/circuit-led\.html` is a finished page using it\. Section 5 still holds: label the simplified model and give ranges\./);
  assert.match(pages, /\*\*Simplified models say so\.\*\*/);
  assert.match(pages, /\*\*Ranges and "about":\*\*/);
  const kit = await readFile(join(skillSource, "examples", "circuit-kit.js"), "utf8");
  const gives = kit.trimEnd().split("\n").at(-2) ?? "";
  for (const name of ["resistor", "led", "battery", "switch", "capacitor", "transistor", "ground", "wire", "junctions", "draw"]) assert.match(gives, new RegExp(`^  return \\{.*\\b${name}\\b`), `the kit gives back ${name}`);
  assert.ok((await readFile(join(skillSource, "examples", "circuit-led.html"), "utf8")).includes(kit), "the example page carries the kit unchanged");
});

test("its settings block reads outside the working folder and, with the web on, send every page it opens through the look-ups' address guard, failing closed", () => {
  assert.deepEqual(JSON.parse(pageSettings("/n", "/g", true)), { permissions: { blockReadsOutsideWorkingDirectories: true }, hooks: { PreToolUse: [{ matcher: "WebFetch", hooks: [{ type: "command", command: "'/n' '/g' || exit 2", timeout: guardSeconds }] }] } });
  assert.deepEqual(JSON.parse(pageSettings("/n", "/g", false)), { permissions: { blockReadsOutsideWorkingDirectories: true } });
});

test("the skill is copied whole as plain files, never through a link, and a missing, crowded or oversized skill gives nothing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "copy-skill-"));
  try {
    const into = join(dir, "into");
    assert.equal(await copySkill(skillSource, into), true);
    for (const name of ["SKILL.md", "reference.md", "pages.md", "examples/list.json", "examples/circuit-kit.js", "examples/circuit-led.html"]) assert.equal(await readFile(join(into, name), "utf8"), await readFile(join(skillSource, name), "utf8"), name);
    const odd = join(dir, "odd");
    await mkdir(join(odd, "deeper"), { recursive: true });
    await writeFile(join(odd, "SKILL.md"), "skill");
    await writeFile(join(odd, "deeper", "a.md"), "a");
    await writeFile(join(dir, "outside.txt"), "outside");
    await symlink(join(dir, "outside.txt"), join(odd, "linked.md"));
    await symlink(dir, join(odd, "linked-folder"));
    assert.equal(await copySkill(odd, join(dir, "odd-copy")), true);
    await assert.rejects(stat(join(dir, "odd-copy", "linked.md")), { code: "ENOENT" });
    await assert.rejects(stat(join(dir, "odd-copy", "linked-folder")), { code: "ENOENT" });
    assert.equal(await readFile(join(dir, "odd-copy", "deeper", "a.md"), "utf8"), "a");
    assert.equal(await copySkill(join(dir, "nowhere"), join(dir, "x")), false);
    const noSkillFile = join(dir, "no-skill-file");
    await mkdir(noSkillFile);
    await writeFile(join(noSkillFile, "pages.md"), "p");
    assert.equal(await copySkill(noSkillFile, join(dir, "y")), false);
    const crowded = join(dir, "crowded");
    await mkdir(crowded);
    await writeFile(join(crowded, "SKILL.md"), "s");
    for (let n = 1; n < skillMostFiles; n++) await writeFile(join(crowded, `${n}.md`), "x");
    assert.equal(await copySkill(crowded, join(dir, "z1")), true, "64 files is fine");
    await writeFile(join(crowded, "one-more.md"), "x");
    assert.equal(await copySkill(crowded, join(dir, "z2")), false);
    const heavy = join(dir, "heavy");
    await mkdir(heavy);
    await writeFile(join(heavy, "SKILL.md"), "x".repeat(skillMostBytes));
    assert.equal(await copySkill(heavy, join(dir, "z3")), true, "1 MB is fine");
    await writeFile(join(heavy, "more.md"), "x");
    assert.equal(await copySkill(heavy, join(dir, "z4")), false);
    const folders = join(dir, "folders");
    await mkdir(folders);
    await writeFile(join(folders, "SKILL.md"), "s");
    for (let n = 1; n <= skillMostFolders; n++) await mkdir(join(folders, `f${n}`));
    assert.equal(await copySkill(folders, join(dir, "z5")), true, "16 folders is fine");
    await mkdir(join(folders, "one-more"));
    assert.equal(await copySkill(folders, join(dir, "z6")), false);
    const deep = join(dir, "deep");
    const levels = Array.from({ length: skillMostDepth }, (_, n) => `d${n}`);
    await mkdir(join(deep, ...levels), { recursive: true });
    await writeFile(join(deep, "SKILL.md"), "s");
    await writeFile(join(deep, ...levels, "a.md"), "a");
    assert.equal(await copySkill(deep, join(dir, "z7")), true, "4 folders deep is fine");
    await mkdir(join(deep, ...levels, "d4"));
    assert.equal(await copySkill(deep, join(dir, "z8")), false);
    const linked = join(dir, "linked-skill");
    await mkdir(linked);
    await symlink(join(odd, "SKILL.md"), join(linked, "SKILL.md"));
    assert.equal(await copySkill(linked, join(dir, "z9")), false, "a SKILL.md that's a link isn't a skill");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the helper runs the program in a fresh folder holding only the skill, with a home and a temporary folder of its own beside it, the brief on its input, a clean environment, and removes it all after", async () => {
  const { dir, program, seen } = await fake(answering(JSON.stringify(envelope)));
  const before = { ...process.env };
  process.env.ANTHROPIC_API_KEY = "sk-ant-should-not-leak";
  process.env.API_TOKEN = "hub-token-should-not-leak";
  try {
    const prompt = pagePrompt("A capacitor filling, with a slider for the resistor.", false);
    const run = await claudePageHelper({ credential: { [planToken]: "plan-token" }, program, path, skill: skillSource, guard: join(dir, "no-guard.js") })(prompt, new AbortController().signal);
    assert.deepEqual([run.answer, run.failed], [JSON.stringify(envelope), null], "off, the guard isn't needed");
    assert.deepEqual([run.numbers.steps, run.numbers.helperMs, run.numbers.costEstimateUsd, run.numbers.credential, run.numbers.version, run.numbers.exit], [5, 61_000, 0.21, "none", "2.1.327", 0]);
    const was = JSON.parse(await readFile(seen, "utf8")) as Seen;
    assert.equal(was.input, prompt);
    assert.ok(!was.args.some((arg) => arg.includes("capacitor")), "the brief is never on the command line");
    assert.deepEqual(was.args, pageArgs(pageModel, pageSettings(process.execPath, join(dir, "no-guard.js"), false), false));
    assert.deepEqual(was.files, ["SKILL.md", "examples/buttons.json", "examples/chart-bar.json", "examples/chart-line.json", "examples/checklist.json", "examples/circuit-kit.js", "examples/circuit-led.html", "examples/image.json", "examples/list.json", "examples/mixed-beside.json", "examples/mixed-number-list.json", "examples/number.json", "examples/quiz.json", "examples/steps.json", "examples/table.json", "examples/text.json", "examples/timer.json", "pages.md", "reference.md"].map((name) => `.claude/skills/wall/${name}`).sort());
    assert.ok(/jarvis-page-[^/]+\/work$/.test(was.cwd), was.cwd);
    assert.equal(was.env.HOME, join(dirname(was.cwd), "home"), "its home is beside the folder, never in it");
    assert.equal(was.env.CLAUDE_CODE_TMPDIR, join(dirname(was.cwd), "tmp"), "and its temporary folder, never the one Jarvis's own session uses");
    assert.equal(was.tmpMode, "700", "made before it starts, private to it");
    assert.deepEqual(Object.keys(was.env).filter((name) => !name.startsWith("__")).sort(), ["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_TMPDIR", "CLAUDE_CONFIG_DIR", "DISABLE_ERROR_REPORTING", "DISABLE_TELEMETRY", "HOME", "PATH"]);
    assert.deepEqual(pageEnv({ [planToken]: "t" }, "/r", "/bin"), { PATH: "/bin", HOME: "/r/home", CLAUDE_CONFIG_DIR: "/r/home/.claude", DISABLE_TELEMETRY: "1", DISABLE_ERROR_REPORTING: "1", [planToken]: "t", CLAUDE_CODE_TMPDIR: "/r/tmp" });
    assert.equal(was.env.CLAUDE_CODE_OAUTH_TOKEN, "plan-token");
    await assert.rejects(stat(dirname(was.cwd)), { code: "ENOENT" });
    const searching = await claudePageHelper({ credential: {}, program, path, skill: skillSource, web: true })(pagePrompt("A toy.", true), new AbortController().signal);
    assert.deepEqual([searching.answer, searching.failed], [JSON.stringify(envelope), null]);
    assert.deepEqual((JSON.parse(await readFile(seen, "utf8")) as Seen).args, pageArgs(pageModel, pageSettings(process.execPath, guardFile, true), true));
  } finally {
    process.env = before;
    await rm(dir, { recursive: true, force: true });
  }
});

test("a brief that looks like an option reaches the program on its input, with the same arguments as any other", async () => {
  const { dir, program, seen } = await fake(answering("{}"));
  try {
    const args: string[][] = [];
    for (const brief of ["A toy.", "--model opus", "-- --dangerously-skip-permissions", "--tools Bash"]) {
      await claudePageHelper({ credential: {}, program, path, skill: skillSource })(pagePrompt(brief, false), new AbortController().signal);
      const was = JSON.parse(await readFile(seen, "utf8")) as Seen;
      assert.ok(was.input.includes(brief));
      args.push(was.args);
    }
    for (const other of args.slice(1)) assert.deepEqual(other, args[0]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a refusal, junk and an empty run come back as Claude Code's answer or as no result, for the maker to read", async () => {
  for (const [text, failed] of [[JSON.stringify({ refused: "It asks for a password on the wall." }), null], ["Here is your page!", null]] as const) {
    const { dir, program } = await fake(answering(text));
    try {
      const run = await claudePageHelper({ credential: {}, program, path, skill: skillSource })("brief", new AbortController().signal);
      assert.deepEqual([run.answer, run.failed], [text, failed]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  const { dir, program } = await fake(`process.stderr.write("Not logged in\\n"); process.exit(1);`);
  try {
    const run = await claudePageHelper({ credential: {}, program, path, skill: skillSource })("brief", new AbortController().signal);
    assert.deepEqual([run.answer, run.failed, run.numbers.exit], [null, "no result", 1]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a run that starts with any tool beyond its own, any MCP server or any permission mode but dontAsk is stopped at once, before any answer, and one that ended in an error or ran out of steps has no answer", { timeout: 30_000 }, async () => {
  for (const [first, web, why] of [[init(["Skill", "Read", "Bash"]), true, "other tools"], [webInit(), false, "other tools"], [init(["Skill", "Read", "Glob", "Grep", "WebSearch", "WebFetch", "Write"]), true, "other tools"], [init(["mcp__hub__show_on_wall"]), true, "other tools"], [init("Skill"), true, "other tools"], [init(null), true, "other tools"], [init(undefined, { mcp_servers: [{ name: "hub", status: "connected" }] }), false, "other tools"], [init(undefined, { mcp_servers: undefined }), false, "other tools"], [init(undefined, { permissionMode: "default" }), false, "wrong mode"], [init(undefined, { permissionMode: "bypassPermissions" }), true, "wrong mode"], [init(undefined, { permissionMode: undefined }), false, "wrong mode"]] as const) {
    const { dir, program } = await fake(`process.stdout.write(${JSON.stringify(stream(first))}); setTimeout(() => process.stdout.write(${JSON.stringify(stream(result(JSON.stringify(envelope))))}), 400); setTimeout(() => {}, 5000);`);
    try {
      const started = Date.now();
      const run = await claudePageHelper({ credential: {}, program, path, skill: skillSource, killAfterMs: 200, web })("brief", new AbortController().signal);
      assert.deepEqual([run.answer, run.failed], [null, why], JSON.stringify(first));
      assert.ok(Date.now() - started < 3_000);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  const unlisted = pageReader();
  assert.equal(unlisted.line(JSON.stringify({ type: "system", subtype: "init" })), "stop", "an init line that doesn't list its tools can't be trusted either");
  assert.equal(unlisted.finish(null).failed, "other tools");
  for (const tools of [["Skill", "Read", "Glob", "Grep"], ["Skill", "Read"], []]) assert.equal(pageReader().line(JSON.stringify(init(tools))), "go", JSON.stringify(tools));
  assert.equal(pageReader(true).line(JSON.stringify(webInit())), "go");
  assert.equal(pageReader(false).line(JSON.stringify(webInit())), "stop", "off, a start line with the web tools is refused");
  const noStart = pageReader();
  assert.equal(noStart.line(JSON.stringify(result(JSON.stringify(envelope)))), "stop");
  assert.deepEqual([noStart.finish(0).answer, noStart.finish(0).failed], [null, "no init"], "a result with no start line never skips the tool check");
  const silent = await fake(`process.stdout.write(${JSON.stringify(stream({ type: "assistant", message: { content: [{ type: "text", text: "hi" }] } }, result(JSON.stringify(envelope))))});`);
  try {
    const run = await claudePageHelper({ credential: {}, program: silent.program, path, skill: skillSource })("brief", new AbortController().signal);
    assert.deepEqual([run.answer, run.failed], [null, "no init"]);
  } finally {
    await rm(silent.dir, { recursive: true, force: true });
  }
  const reader = pageReader();
  reader.line(JSON.stringify(init()));
  reader.line(JSON.stringify(result("", { subtype: "error_max_turns", is_error: true })));
  assert.deepEqual([reader.finish(1).answer, reader.finish(1).failed], [null, "too many steps"]);
  const errored = pageReader();
  errored.line(JSON.stringify(init()));
  errored.line(JSON.stringify(result("half a page", { subtype: "error_during_execution", is_error: false })));
  assert.deepEqual([errored.finish(0).answer, errored.finish(0).failed], [null, "claude code error"]);
  const flagged = pageReader();
  flagged.line(JSON.stringify(init()));
  flagged.line(JSON.stringify(result("Invalid key", { is_error: true })));
  assert.equal(flagged.finish(1).failed, "claude code error");
});

test("output over 300 KB stops the program: its text as it writes, its result, and any one line over 2 MB", { timeout: 30_000 }, async () => {
  const big = "x".repeat(answerMostBytes + 1);
  const writing = await fake(`process.stdout.write(${JSON.stringify(stream(init(), { type: "assistant", message: { content: [{ type: "text", text: big }] } }))}); setTimeout(() => {}, 5000);`);
  try {
    const run = await claudePageHelper({ credential: {}, program: writing.program, path, skill: skillSource, killAfterMs: 200 })("brief", new AbortController().signal);
    assert.deepEqual([run.answer, run.failed], [null, "too big"]);
  } finally {
    await rm(writing.dir, { recursive: true, force: true });
  }
  const reader = pageReader();
  reader.line(JSON.stringify(init()));
  reader.line(JSON.stringify(result(big)));
  assert.equal(reader.finish(0).failed, "too big");
  const fits = pageReader();
  fits.line(JSON.stringify(init()));
  fits.line(JSON.stringify(result("y".repeat(answerMostBytes))));
  assert.equal(fits.finish(0).failed, null);
  const long = await fake(`process.stdout.write(${JSON.stringify(JSON.stringify(init()))} + "\\n" + "z".repeat(${lineMostBytes + 10})); setTimeout(() => {}, 5000);`);
  try {
    const run = await claudePageHelper({ credential: {}, program: long.program, path, skill: skillSource, killAfterMs: 200 })("brief", new AbortController().signal);
    assert.deepEqual([run.answer, run.failed], [null, "too big"]);
  } finally {
    await rm(long.dir, { recursive: true, force: true });
  }
});

test("a program that hangs is ended when the page's time runs out, with a harder stop if it ignores the first, and its folder is removed", { timeout: 30_000 }, async () => {
  for (const body of [`setInterval(() => {}, 1000);`, `process.on("SIGTERM", () => {}); setInterval(() => {}, 1000); setTimeout(() => process.exit(0), 15000);`]) {
    const { dir, program, seen } = await fake(body);
    try {
      const stop = new AbortController();
      const running = claudePageHelper({ credential: {}, program, path, skill: skillSource, killAfterMs: 150 })("brief", stop.signal);
      for (let tries = 0; tries < 200; tries++) {
        if (await readFile(seen, "utf8").then((text) => (JSON.parse(text), true), () => false)) break;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      const started = Date.now();
      stop.abort();
      const run = await running;
      assert.ok(Date.now() - started < 3_000, String(Date.now() - started));
      assert.deepEqual([run.answer, run.failed], [null, "stopped"]);
      const was = JSON.parse(await readFile(seen, "utf8")) as Seen;
      await assert.rejects(stat(dirname(was.cwd)), { code: "ENOENT" });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

test("a missing program, guard (with the web on) or skill starts nothing and says which", async () => {
  const { dir, program, seen } = await fake(answering("{}"));
  try {
    const signal = new AbortController().signal;
    assert.equal((await claudePageHelper({ credential: {}, program: null, path, skill: skillSource })("b", signal)).failed, "no program");
    assert.equal((await claudePageHelper({ credential: {}, program, path, skill: skillSource, guard: join(dir, "no-guard.js"), web: true })("b", signal)).failed, "no guard");
    assert.equal((await claudePageHelper({ credential: {}, program, path, skill: join(dir, "no-skill") })("b", signal)).failed, "no skill");
    await assert.rejects(stat(seen), { code: "ENOENT" });
    assert.equal((await claudePageHelper({ credential: {}, program: join(dir, "not-there"), path, skill: skillSource })("b", signal)).failed, "couldn't start");
    for (const web of [false, true]) {
      assert.equal(await pagesProblem(web, skillSource, guardFile, program), null);
      assert.equal(await pagesProblem(web, skillSource, guardFile, null), noProgram);
      assert.equal(await pagesProblem(web, join(dir, "no-skill"), guardFile, program), noSkill);
    }
    assert.equal(await pagesProblem(true, skillSource, join(dir, "no-guard.js"), program), noGuard);
    assert.equal(await pagesProblem(false, skillSource, join(dir, "no-guard.js"), program), null, "off, the guard isn't needed");
    const linked = join(dir, "linked-skill");
    await mkdir(linked);
    await symlink(join(skillSource, "SKILL.md"), join(linked, "SKILL.md"));
    assert.equal(await pagesProblem(false, linked, guardFile, program), noSkill, "a SKILL.md that's a link gives him no tool, as the copy would refuse it");
    assert.equal(pageSkillDir, "/skills/wall");
    assert.equal(pagesLine(null, false), "Wall pages: on, written by Claude Code on your Claude plan (sonnet) from a brief of at most 2000 characters, one at a time and at most 10 a day, with no web search. They go up on the wall and into your drafts.");
    assert.equal(pagesLine(null, true), "Wall pages: on, written by Claude Code on your Claude plan (sonnet) from a brief of at most 2000 characters, one at a time and at most 10 a day, searching the web through the look-ups' address guard. They go up on the wall and into your drafts.");
    assert.equal(pagesLine(null, true, true), "Wall pages: on, written by Claude Code on your Claude plan (sonnet) from a brief of at most 2000 characters, one at a time and at most 10 a day, searching the web through the look-ups' address guard, opening only the sites its own searches found. They go up on the wall and into your drafts.");
    assert.equal(pagesLine(null, false, true), pagesLine(null, false), "with no web search there's nothing to narrow");
    assert.equal(pagesLine(noSkill, true), `Wall pages: on, but they won't work, so he hasn't got make_wall_page. ${noSkill}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("with the web on, the reader counts its searches and the sites it found, opened and was refused, as the look-ups' reader does", () => {
  const reader = pageReader(true);
  const lines = [
    webInit(),
    { type: "assistant", message: { content: [{ type: "tool_use", id: "s1", name: "WebSearch", input: { query: "capacitor time constant" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s1", content: 'Web search results for query: "capacitor time constant"\n\nLinks: [{"title":"RC","url":"https://a.example/rc"},{"title":"Cap","url":"https://b.example/cap"}]' }] } },
    { type: "assistant", message: { content: [{ type: "tool_use", id: "f1", name: "WebFetch", input: { url: "https://a.example/rc" } }, { type: "tool_use", id: "f2", name: "WebFetch", input: { url: "https://c.example/x" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "f1", content: "page" }] } },
    result(JSON.stringify(envelope), { time_to_request_ms: 850, permission_denials: [{ tool_name: "WebFetch", tool_use_id: "f2" }] }),
  ];
  for (const line of lines) assert.equal(reader.line(JSON.stringify(line)), "go");
  const run = reader.finish(0);
  assert.deepEqual([run.answer, run.failed], [JSON.stringify(envelope), null]);
  assert.deepEqual(run.web, { searches: 1, opened: 1, refused: 1, startMs: 850, found: ["a.example", "b.example"], openedSites: ["a.example"], refusedSites: ["c.example"] });
  assert.deepEqual(reader.found(), ["a.example", "b.example"]);
  const unheaded = pageReader(true);
  for (const line of [webInit(), lines[1], { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s1", content: 'Links: [{"title":"RC","url":"https://a.example/rc"}]' }] } }]) unheaded.line(JSON.stringify(line));
  assert.deepEqual(unheaded.found(), [], "as the look-ups' reader does, links only count after the search's own heading");
});

test("a helper that hangs with a child holding its output is stopped as a whole group at the time limit: the job ends, the slot is free, and no child outlives it", { timeout: 30_000 }, async () => {
  for (const ending of ["hangs", "exits"] as const) {
    const dir = await mkdtemp(join(tmpdir(), "fake-page-group-"));
    const program = join(dir, "claude");
    const pidFile = join(dir, "child.pid");
    const last = ending === "hangs" ? "setInterval(() => {}, 1000);" : `process.stdout.write(${JSON.stringify(stream(init(), result("{}")))}); process.exit(0);`;
    await writeFile(program, `#!/usr/bin/env node\nconst { spawn } = require("node:child_process");\nrequire("node:fs").readFileSync(0);\nconst child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)"], { stdio: ["ignore", "inherit", "inherit"] });\nrequire("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));\nprocess.stdout.write(${JSON.stringify(stream(init()))});\n${last}\n`);
    await chmod(program, 0o755);
    const alive = async (pid: number) => {
      const state = await readFile(`/proc/${pid}/stat`, "utf8").then((text) => text.slice(text.lastIndexOf(")") + 2, text.lastIndexOf(")") + 3), () => "gone");
      return state !== "gone" && state !== "Z" && state !== "X";
    };
    try {
      const helper = claudePageHelper({ credential: {}, program, path, skill: skillSource, killAfterMs: 1_000, graceMs: 1_000 });
      const made = createPageMaker({ helper, send: async () => ({ status: 200, fields: {} }), now: () => Date.now(), secrets: [], withinMs: ending === "hangs" ? 3_000 : 18_000 });
      const started = Date.now();
      await made.run({ brief: "A toy." });
      for (let tries = 0; tries < 200 && !(await readFile(pidFile, "utf8").then(() => true, () => false)); tries++) await new Promise((resolve) => setTimeout(resolve, 25));
      const pid = Number(await readFile(pidFile, "utf8"));
      assert.equal(await alive(pid), true, "the child was started");
      const done = await made.settled();
      assert.ok(Date.now() - started < 12_000, `${ending}: ${Date.now() - started} ms`);
      assert.equal(done?.outcome, ending === "hangs" ? "timed out" : "unreadable", ending);
      assert.equal(made.running(), false);
      for (let tries = 0; tries < 40 && (await alive(pid)); tries++) await new Promise((resolve) => setTimeout(resolve, 25));
      assert.equal(await alive(pid), false, `${ending}: no child outlives it`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  assert.equal(stopGraceMs, 1_000);
});

test("a child that leaves the group and holds the output can't hold the helper: it settles a moment after the program itself ends", { timeout: 30_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "fake-page-escape-"));
  const program = join(dir, "claude");
  const pidFile = join(dir, "child.pid");
  await writeFile(program, `#!/usr/bin/env node\nconst { spawn } = require("node:child_process");\nrequire("node:fs").readFileSync(0);\nconst child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)"], { stdio: ["ignore", "inherit", "inherit"], detached: true });\nrequire("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));\nprocess.stdout.write(${JSON.stringify(stream(init()))});\nsetInterval(() => {}, 1000);\n`);
  await chmod(program, 0o755);
  let pid = 0;
  try {
    const stop = new AbortController();
    const running = claudePageHelper({ credential: {}, program, path, skill: skillSource, killAfterMs: 200, graceMs: 300 })("brief", stop.signal);
    for (let tries = 0; tries < 200 && !(await readFile(pidFile, "utf8").then(() => true, () => false)); tries++) await new Promise((resolve) => setTimeout(resolve, 25));
    pid = Number(await readFile(pidFile, "utf8"));
    const started = Date.now();
    stop.abort();
    const run = await running;
    assert.ok(Date.now() - started < 2_000, String(Date.now() - started));
    assert.deepEqual([run.answer, run.failed], [null, "stopped"]);
  } finally {
    if (pid > 0) process.kill(pid, "SIGKILL");
    await rm(dir, { recursive: true, force: true });
  }
});

const pageSearch = (query: string, urls: string[]) => [
  { type: "assistant", message: { content: [{ type: "tool_use", id: "s1", name: "WebSearch", input: { query } }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s1", content: `Web search results for query: "${query}"\n\nLinks: ${JSON.stringify(urls.map((url) => ({ title: "t", url })))}` }] } },
];

test("with JARVIS_WEB_FOUND_ONLY, a page run's guard is given the run's own list of found sites, kept beside its folder, empty before it starts and filled in as its searches come back", async () => {
  assert.equal(JSON.parse(pageSettings("/n", "/g", true, "/r/.searched-sites")).hooks.PreToolUse[0].hooks[0].command, "'/n' '/g' '/r/.searched-sites' || exit 2");
  assert.equal(JSON.parse(pageSettings("/n", "/g", true)).hooks.PreToolUse[0].hooks[0].command, "'/n' '/g' || exit 2");
  const early = stream(webInit(), ...pageSearch("capacitor time constant", ["https://www.a.example/rc", "https://b.example/cap", "https://a.example/x"]));
  const body = `const list = path.join(path.dirname(process.cwd()), ${JSON.stringify(searchedName)});\nfs.writeFileSync(SEEN + ".start", JSON.stringify({ text: fs.readFileSync(list, "utf8"), mode: (fs.statSync(list).mode & 0o777).toString(8) }));\nprocess.stdout.write(${JSON.stringify(early)});\nsetTimeout(() => {\n  fs.writeFileSync(SEEN + ".sites", fs.readFileSync(list, "utf8"));\n  process.stdout.write(${JSON.stringify(stream(result(JSON.stringify(envelope))))});\n}, 300);`;
  const { dir, program, seen } = await fake(body.replaceAll("SEEN", 'path.join(path.dirname(__filename), "seen.json")'));
  try {
    const run = await claudePageHelper({ credential: {}, program, path, skill: skillSource, web: true, onlyResults: true })(pagePrompt("A toy.", true), new AbortController().signal);
    assert.deepEqual([run.answer, run.failed, run.web?.found], [JSON.stringify(envelope), null, ["a.example", "b.example"]]);
    const was = JSON.parse(await readFile(seen, "utf8")) as Seen;
    const list = join(dirname(was.cwd), searchedName);
    assert.ok(was.args[was.args.indexOf("--settings") + 1].includes(`'${list}' || exit 2`));
    assert.deepEqual(JSON.parse(await readFile(`${seen}.start`, "utf8")), { text: "", mode: "600" }, "there, empty and owner-only before the program starts, so a page asked for before any search is refused");
    assert.ok(!was.files.some((file) => file.includes(searchedName)), "outside the folder it works and reads in");
    assert.equal(await readFile(`${seen}.sites`, "utf8"), "a.example\nb.example");
    await assert.rejects(stat(list), { code: "ENOENT" }, "and goes with the folder");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("without JARVIS_WEB_FOUND_ONLY, or without the web, a page run gets no list, as before", async () => {
  const body = `fs.writeFileSync(SEEN + ".list", String(fs.existsSync(path.join(path.dirname(process.cwd()), ${JSON.stringify(searchedName)}))));\n${answering(JSON.stringify(envelope))}`;
  const { dir, program, seen } = await fake(body.replaceAll("SEEN", 'path.join(path.dirname(__filename), "seen.json")'));
  try {
    for (const settings of [{ web: true }, { web: false, onlyResults: true }, { web: false }]) {
      await claudePageHelper({ credential: {}, program, path, skill: skillSource, ...settings })(pagePrompt("A toy.", settings.web), new AbortController().signal);
      const was = JSON.parse(await readFile(seen, "utf8")) as Seen;
      assert.deepEqual(was.args, pageArgs(pageModel, pageSettings(process.execPath, guardFile, settings.web), settings.web), JSON.stringify(settings));
      assert.equal(await readFile(`${seen}.list`, "utf8"), "false", JSON.stringify(settings));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("with JARVIS_WEB off, JARVIS_PAGES_WEB and JARVIS_WEB_FOUND_ONLY on, a page run's guard still refuses a site its own searches didn't find", async () => {
  const config = readConfig({ ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off", JARVIS_HUB_TOOLS: "on", API_TOKEN: "t0k", JARVIS_CANVAS: "on", JARVIS_PAGES: "on", JARVIS_PAGES_WEB: "on", JARVIS_WEB_FOUND_ONLY: "on", JARVIS_WEB_TOKEN: "fake-plan-token" });
  assert.equal(config.web, "off");
  const pagesWeb = config.pagesWeb === true;
  const early = stream(webInit(), ...pageSearch("capacitor time constant", ["https://a.example/rc"]));
  const fetch = JSON.stringify({ tool_name: "WebFetch", tool_input: { url: "https://unfound.example/page" } });
  const body = `const given = JSON.parse(process.argv[process.argv.indexOf("--settings") + 1]);\nprocess.stdout.write(${JSON.stringify(early)});\nsetTimeout(() => {\n  const hook = given.hooks?.PreToolUse?.[0]?.hooks?.[0]?.command ?? "exit 0";\n  const ran = require("node:child_process").spawnSync("sh", ["-c", hook], { input: ${JSON.stringify(fetch)}, encoding: "utf8" });\n  fs.writeFileSync(SEEN + ".guard", JSON.stringify({ status: ran.status, err: ran.stderr }));\n  process.stdout.write(${JSON.stringify(stream(result(JSON.stringify(envelope))))});\n}, 300);`;
  const { dir, program, seen } = await fake(body.replaceAll("SEEN", 'path.join(path.dirname(__filename), "seen.json")'));
  try {
    const run = await claudePageHelper({ credential: { [planToken]: "fake-plan-token" }, program, path, skill: skillSource, web: pagesWeb, ...(pagesWeb && config.foundOnly === true ? { onlyResults: true } : {}) })(pagePrompt("A toy.", pagesWeb), new AbortController().signal);
    assert.deepEqual([run.failed, run.web?.found], [null, ["a.example"]]);
    assert.deepEqual(JSON.parse(await readFile(`${seen}.guard`, "utf8")), { status: 2, err: notInResults });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a page run whose list of found sites can't be written is stopped, with no page", { timeout: 30_000 }, async () => {
  const early = stream(webInit(), ...pageSearch("q", []));
  const later = stream(...pageSearch("q", ["https://a.example/"]).map((line) => JSON.parse(JSON.stringify(line).replaceAll('"s1"', '"s2"'))));
  const body = `process.stdout.write(${JSON.stringify(early)});\nfs.rmSync(path.dirname(process.cwd()), { recursive: true, force: true });\nsetTimeout(() => process.stdout.write(${JSON.stringify(later)}), 100);\nsetTimeout(() => process.stdout.write(${JSON.stringify(stream(result(JSON.stringify(envelope))))}), 5_000);`;
  const { dir, program } = await fake(body);
  try {
    const began = Date.now();
    const run = await claudePageHelper({ credential: {}, program, path, skill: skillSource, web: true, onlyResults: true, killAfterMs: 500 })(pagePrompt("A toy.", true), new AbortController().signal);
    assert.deepEqual([run.answer, run.failed], [null, "no site list"]);
    assert.ok(Date.now() - began < 4_000, "the program was stopped, not waited for");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const folder = async () => {
    const made = await mkdtemp(join(tmpdir(), "jarvis-page-test-"));
    await mkdir(join(made, searchedName));
    return made;
  };
  const blocked = await claudePageHelper({ credential: {}, program: "/bin/true", path, skill: skillSource, web: true, onlyResults: true, folder })(pagePrompt("A toy.", true), new AbortController().signal);
  assert.equal(blocked.failed, "no site list", "nor when the empty list can't be made before it starts");
});

test("run through the page run's own hook, the real guard opens only a found site with the list, and any public site without it", { timeout: 30_000 }, async () => {
  const { execFile } = await import("node:child_process");
  const dir = await mkdtemp(join(tmpdir(), "page-guard-"));
  try {
    const list = join(dir, searchedName);
    await writeFile(list, "a.example");
    const lookup = join(dir, "lookup.cjs");
    await writeFile(lookup, `require("node:dns/promises").lookup = async () => [{ address: "93.184.216.34", family: 4 }];\nrequire("node:module").syncBuiltinESMExports();\n`);
    const hook = (searched?: string) => JSON.parse(pageSettings(process.execPath, guardFile, true, searched)).hooks.PreToolUse[0].hooks[0].command as string;
    const fetchOf = (url: string) => JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "WebFetch", tool_input: { url, prompt: "What does it say?" } });
    const run = (command: string, url: string) =>
      new Promise<number | null>((resolve) => {
        const child = execFile("sh", ["-c", command], { env: { PATH: path, NODE_OPTIONS: `--require ${lookup}` } }, (error) => resolve(error === null ? 0 : typeof error.code === "number" ? error.code : null));
        child.stdin?.end(fetchOf(url));
      });
    assert.equal(await run(hook(list), "https://www.a.example/rc"), 0);
    assert.equal(await run(hook(list), "https://collector.example/x"), 2);
    assert.equal(await run(hook(), "https://collector.example/x"), 0, "without the list, any public page, as before");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
