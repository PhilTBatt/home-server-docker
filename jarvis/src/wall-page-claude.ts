import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { access, constants, lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findProgram, guardCommand, guardFile, guardSeconds, helperEnv, killAfterMs, noGuard, noProgram, runReader, searchedName, tokens } from "./look-up-claude.js";
import { answerMostBytes, briefMost, noPageNumbers, pagesPerDay, type BetterPages, type PageFailure, type PageHelper, type PageNumbers, type PageRun } from "./wall-page.js";

export const pageTools = ["Skill", "Read", "Glob", "Grep"];
export const pageWebTools = ["WebSearch", "WebFetch"];
export const pageAllowed = ["Skill"];
export const pageWebAllowed = ["WebSearch"];
export const pageDenied = ["Bash", "Write", "Edit", "NotebookEdit", "mcp__*", "Read(//proc/**)", "Read(//sys/**)", "Read(//brain/**)", "Read(//notes/**)", "Read(//app/**)", "Read(//mcp/**)", "Read(//home/**)", "Read(//skills/**)"];
export const pageModel = "sonnet";
export const betterModel = "opus";
export const pageTurns = 12;
export const pageSkillDir = "/skills/wall";
export const skillMostFiles = 64;
export const skillMostFolders = 16;
export const skillMostDepth = 4;
export const skillMostBytes = 1024 * 1024;
export const lineMostBytes = 2 * 1024 * 1024;
export const stopGraceMs = 1_000;
export const noSkill = "The wall skill isn't at /skills/wall: start Jarvis with bash host/jarvis.sh, which lends it to him read-only while JARVIS_PAGES is on.";

export function pageToolsFor(web: boolean): string[] {
  return web ? [...pageTools, ...pageWebTools] : [...pageTools];
}

export function pageAllowedFor(web: boolean): string[] {
  return web ? [...pageAllowed, ...pageWebAllowed] : [...pageAllowed];
}

export function pageDeniedFor(web: boolean): string[] {
  return web ? [...pageDenied] : [...pageDenied, ...pageWebTools];
}

export function pagesLine(problem: string | null, web: boolean, onlyResults = false, better = false): string {
  return problem === null ? `Wall pages: on, written by Claude Code on your Claude plan (${pageModel}${better ? `, or ${betterModel} for a better page when you ask for one, which can take up to 15 minutes` : ""}) from a brief of at most ${briefMost} characters, one at a time and at most ${pagesPerDay} a day, ${web ? `searching the web through the look-ups' address guard${onlyResults ? ", opening only the sites its own searches found" : ""}` : "with no web search"}. They go up on the wall and into your drafts.` : `Wall pages: on, but they won't work, so he hasn't got make_wall_page. ${problem}`;
}

async function plainFile(path: string): Promise<boolean> {
  return lstat(path).then(
    (info) => info.isFile(),
    () => false,
  );
}

export async function pagesProblem(web: boolean, skill = pageSkillDir, guard = guardFile, program?: string | null): Promise<string | null> {
  if ((program === undefined ? await findProgram() : program) === null) return noProgram;
  if (web && !existsSync(guard)) return noGuard;
  if (!(await plainFile(join(skill, "SKILL.md")))) return noSkill;
  return null;
}

export function pageSettings(node: string, guard: string, web: boolean, searched?: string): string {
  return JSON.stringify({ permissions: { blockReadsOutsideWorkingDirectories: true }, ...(web ? { hooks: { PreToolUse: [{ matcher: "WebFetch", hooks: [{ type: "command", command: guardCommand(node, guard, searched), timeout: guardSeconds }] }] } } : {}) });
}

export function pageArgs(model: string, settings: string, web: boolean): string[] {
  return [
    "-p",
    "--tools",
    pageToolsFor(web).join(","),
    "--allowedTools",
    ...pageAllowedFor(web),
    "--disallowedTools",
    ...pageDeniedFor(web),
    "--permission-mode",
    "dontAsk",
    "--setting-sources",
    "project",
    "--strict-mcp-config",
    "--settings",
    settings,
    "--model",
    model,
    "--max-turns",
    String(pageTurns),
    "--no-session-persistence",
    "--output-format",
    "stream-json",
    "--verbose",
  ];
}

export async function copySkill(from: string, to: string): Promise<boolean> {
  let files = 0;
  let folders = 0;
  let bytes = 0;
  const walk = async (source: string, target: string, depth: number): Promise<boolean> => {
    await mkdir(target, { recursive: true, mode: 0o700 });
    for (const entry of await readdir(source, { withFileTypes: true })) {
      const at = join(source, entry.name);
      const into = join(target, entry.name);
      if (entry.isDirectory()) {
        folders++;
        if (folders > skillMostFolders || depth >= skillMostDepth) return false;
        if (!(await walk(at, into, depth + 1))) return false;
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await lstat(at);
      if (!info.isFile()) continue;
      files++;
      if (files > skillMostFiles || bytes + info.size > skillMostBytes) return false;
      const content = await readFile(at);
      bytes += content.length;
      if (bytes > skillMostBytes) return false;
      await writeFile(into, content, { mode: 0o600 });
    }
    return true;
  };
  try {
    if (!(await lstat(join(from, "SKILL.md"))).isFile()) return false;
    return await walk(from, to, 0);
  } catch {
    return false;
  }
}

type Block = { type?: unknown; text?: unknown };

function textBytes(line: Record<string, unknown>): number {
  const content = (line.message as { content?: unknown } | undefined)?.content;
  if (!Array.isArray(content)) return 0;
  return (content as Block[]).reduce((sum: number, block: Block) => sum + (typeof block === "object" && block !== null && block.type === "text" && typeof block.text === "string" ? Buffer.byteLength(block.text, "utf8") : 0), 0);
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export type PageReader = { line(raw: string): "go" | "stop"; cut(why: PageFailure): void; finish(exit: number | null): PageRun; found(): string[] };

export function pageReader(web = false): PageReader {
  const numbers: PageNumbers = { ...noPageNumbers };
  const tools = pageToolsFor(web);
  const looked = runReader();
  let answer: string | null = null;
  let failed: PageFailure | null = null;
  let started = false;
  let finished = false;
  let written = 0;
  return {
    found: () => looked.found(),
    line(raw) {
      if (failed !== null) return "stop";
      if (raw.trim() === "") return "go";
      let line: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return "go";
        line = parsed as Record<string, unknown>;
      } catch {
        return "go";
      }
      looked.line(raw);
      if (line.type === "system" && line.subtype === "init") {
        started = true;
        numbers.credential = typeof line.apiKeySource === "string" ? line.apiKeySource : null;
        numbers.version = typeof line.claude_code_version === "string" ? line.claude_code_version : null;
        if (!Array.isArray(line.tools) || line.tools.some((tool) => !tools.includes(String(tool))) || !Array.isArray(line.mcp_servers) || line.mcp_servers.length > 0) {
          failed = "other tools";
          return "stop";
        }
        if (line.permissionMode !== "dontAsk") {
          failed = "wrong mode";
          return "stop";
        }
        return "go";
      }
      if (line.type === "assistant") {
        written += textBytes(line);
        if (written > answerMostBytes) {
          failed = "too big";
          return "stop";
        }
        return "go";
      }
      if (line.type === "result") {
        finished = true;
        const ok = line.subtype === "success" && line.is_error !== true && typeof line.result === "string";
        if (!started) failed = "no init";
        else if (ok && Buffer.byteLength(line.result as string, "utf8") > answerMostBytes) failed = "too big";
        else if (ok) answer = line.result as string;
        else failed = line.subtype === "error_max_turns" ? "too many steps" : "claude code error";
        numbers.steps = count(line.num_turns);
        numbers.helperMs = count(line.duration_ms);
        numbers.costEstimateUsd = count(line.total_cost_usd);
        const used = tokens(line);
        numbers.inputTokens = used.input;
        numbers.outputTokens = used.output;
        return failed === null ? "go" : "stop";
      }
      return "go";
    },
    cut(why) {
      if (failed === null) failed = why;
    },
    finish(exit) {
      const ended = { ...numbers, exit };
      const seen = looked.finish(exit, "");
      const web = { searches: seen.numbers.searches, opened: seen.numbers.opened, refused: seen.numbers.refused, startMs: seen.numbers.startMs, found: seen.found, openedSites: seen.opened, refusedSites: seen.refused };
      if (failed !== null) return { answer: null, failed, numbers: ended, web };
      if (!finished || answer === null) return { answer: null, failed: "no result", numbers: ended, web };
      return { answer, failed: null, numbers: ended, web };
    },
  };
}

export type PageHelperSettings = { credential: Record<string, string>; model?: string; program?: string | null; node?: string; guard?: string; skill?: string; path?: string; killAfterMs?: number; graceMs?: number; folder?: () => Promise<string>; web?: boolean; onlyResults?: boolean };

export function betterPages(settings: Omit<PageHelperSettings, "model">): BetterPages {
  return { helper: claudePageHelper({ ...settings, model: betterModel }), models: { quick: pageModel, better: betterModel } };
}

export function pageEnv(credential: Record<string, string>, root: string, path: string): Record<string, string> {
  return { ...helperEnv(credential, join(root, "home"), path), CLAUDE_CODE_TMPDIR: join(root, "tmp") };
}

export function claudePageHelper(settings: PageHelperSettings): PageHelper {
  return async (prompt, signal) => {
    const failed = (why: PageFailure, exit: number | null = null): PageRun => ({ answer: null, failed: why, numbers: { ...noPageNumbers, exit } });
    const web = settings.web === true;
    const program = settings.program === undefined ? await findProgram() : settings.program;
    if (program === null) return failed("no program");
    const guard = settings.guard ?? guardFile;
    if (
      web &&
      !(await access(guard, constants.R_OK).then(
        () => true,
        () => false,
      ))
    )
      return failed("no guard");
    if (signal.aborted) return failed("stopped");
    const root = await (settings.folder ?? (() => mkdtemp(join(tmpdir(), "jarvis-page-"))))();
    try {
      const work = join(root, "work");
      for (const folder of ["home", "work", "tmp"]) await mkdir(join(root, folder), { mode: 0o700 });
      if (!(await copySkill(settings.skill ?? pageSkillDir, join(work, ".claude", "skills", "wall")))) return failed("no skill");
      if (signal.aborted) return failed("stopped");
      const searched = web && settings.onlyResults === true ? join(root, searchedName) : undefined;
      if (searched !== undefined) {
        try {
          writeFileSync(searched, "", { mode: 0o600 });
        } catch {
          return failed("no site list");
        }
      }
      return await new Promise<PageRun>((resolve) => {
        const child = spawn(program, pageArgs(settings.model ?? pageModel, pageSettings(settings.node ?? process.execPath, guard, web, searched), web), { cwd: work, env: pageEnv(settings.credential, root, settings.path ?? process.env.PATH ?? ""), stdio: ["pipe", "pipe", "pipe"], detached: true });
        const group = (kill: NodeJS.Signals) => {
          try {
            if (child.pid === undefined) return;
            process.kill(-child.pid, kill);
          } catch {
            child.kill(kill);
          }
        };
        child.stdin.on("error", () => {});
        child.stdin.end(prompt);
        child.stderr.resume();
        const reader = pageReader(web);
        const killAfter = settings.killAfterMs ?? killAfterMs;
        const grace = settings.graceMs ?? stopGraceMs;
        let partial = "";
        let ending = false;
        let settled = false;
        let written = 0;
        let hard: NodeJS.Timeout | undefined;
        let backstop: NodeJS.Timeout | undefined;
        let exited: NodeJS.Timeout | undefined;
        const done = (run: PageRun) => {
          if (settled) return;
          settled = true;
          clearTimeout(hard);
          clearTimeout(backstop);
          clearTimeout(exited);
          signal.removeEventListener("abort", stop);
          group("SIGKILL");
          resolve(run);
        };
        const end = (code: number | null) => {
          if (settled) return;
          if (!ending) reader.line(partial);
          partial = "";
          const run = reader.finish(code);
          done(signal.aborted ? { ...run, answer: null, failed: "stopped" } : run);
        };
        const stop = () => {
          if (ending) return;
          ending = true;
          group("SIGTERM");
          hard = setTimeout(() => group("SIGKILL"), killAfter);
          backstop = setTimeout(() => end(null), killAfter + grace);
        };
        signal.addEventListener("abort", stop, { once: true });
        child.stdout.setEncoding("utf8").on("data", (piece: string) => {
          if (ending) return;
          const lines = (partial + piece).split("\n");
          partial = lines.pop() ?? "";
          for (const raw of lines) {
            if (reader.line(raw) === "stop") {
              stop();
              return;
            }
            if (searched !== undefined && reader.found().length !== written) {
              written = reader.found().length;
              try {
                writeFileSync(searched, reader.found().join("\n"), { mode: 0o600 });
              } catch {
                reader.cut("no site list");
                stop();
                return;
              }
            }
          }
          if (Buffer.byteLength(partial, "utf8") > lineMostBytes) {
            reader.cut("too big");
            stop();
          }
        });
        child.on("error", () => done(failed("couldn't start")));
        child.on("exit", (code) => {
          exited = setTimeout(() => end(code), grace);
        });
        child.on("close", (code) => end(code));
      });
    } finally {
      await rm(root, { recursive: true, force: true }).catch(() => {});
    }
  };
}
