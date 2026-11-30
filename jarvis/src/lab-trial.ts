import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { answerLogFile } from "./answer-log.js";
import { chatModel } from "./chat.js";
import { compareRuns, endMs, answerMs, onLabNetwork, outputLimit, planLines, readSummaries, readTasks, runLimit, runTrial, sideFrom, type TrialChild } from "./lab-trials.js";
import { pricesPerMTok } from "./prices.js";

const jarvisFile = fileURLToPath(new URL("./jarvis.js", import.meta.url));
const usage = "Usage: npm run lab-trial -- plan <tasks file> <runs> <sides> | run <side> <run> <tasks file> | compare <title>";

async function logText(): Promise<string> {
  try {
    return await readFile(answerLogFile, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return "";
    throw error;
  }
}

function whole(text: string | undefined, most: number): number {
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < 1 || value > most) throw new Error(`${text ?? "nothing"} isn't a whole number from 1 to ${most}`);
  return value;
}

async function readStdin(): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of process.stdin) parts.push(part as Buffer);
  return Buffer.concat(parts).toString("utf8");
}

function startJarvis(): TrialChild {
  const child = spawn(process.execPath, [jarvisFile], { env: { ...process.env, JARVIS_LOG: "on" }, stdio: ["pipe", "pipe", "pipe"] });
  let said = "";
  const hear = (part: Buffer) => {
    if (said.length < outputLimit) said += part.toString("utf8");
  };
  child.stdout.on("data", hear);
  child.stderr.on("data", hear);
  child.stdin.on("error", () => {});
  const exited = new Promise((resolve) => child.once("close", resolve));
  return {
    write: (text) => {
      if (child.stdin.writable) child.stdin.write(text);
    },
    end: () => child.stdin.end(),
    output: () => said,
    exited,
    kill: () => child.kill("SIGKILL"),
  };
}

try {
  const [what, ...rest] = process.argv.slice(2);
  if (what === "plan" && rest.length === 3) {
    const tasks = readTasks(await readFile(rest[0], "utf8"));
    for (const line of planLines(tasks.length, whole(rest[1], runLimit), whole(rest[2], 2), pricesPerMTok[chatModel])) console.log(line);
  } else if (what === "run" && rest.length === 3) {
    if (!(await onLabNetwork((name) => lookup(name)))) throw new Error("This isn't the lab's network (lab-standin.invalid doesn't resolve), so Jarvis won't be tried here");
    const side = sideFrom(rest[0], process.env);
    const run = whole(rest[1], runLimit);
    const tasks = readTasks(await readFile(rest[2], "utf8"));
    const summary = await runTrial(tasks, side, run, { start: startJarvis, log: logText, now: () => Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), answerMs, endMs, pollMs: 500 });
    console.log(JSON.stringify(summary));
  } else if (what === "compare" && rest.length === 1) {
    const { runs, skipped } = readSummaries(await readStdin());
    process.stdout.write(compareRuns(rest[0], runs, skipped));
  } else {
    console.error(usage);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`Lab trial failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
