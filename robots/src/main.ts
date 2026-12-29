import { fork, type ChildProcess } from "node:child_process";
import { createServer, request as ask, type IncomingMessage, type ServerResponse } from "node:http";
import { setPriority } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { limits as runLimits, type Run } from "./robots/evolve.js";
import type { FromWorker, Task, ToWorker } from "./work.js";

export const evolverPort = 8080;
export const limits = { bodyBytes: runLimits.bytes, taskMs: 60_000, idleMs: 30_000, heapMb: 192 };
export const workerFlags = [`--max-old-space-size=${limits.heapMb}`];

type Job = { id: string; until: number; latest: Run | null; done: string | null; paused: boolean; rss: number; ms: number; started: number };
type Waiting = { resolve: (value: unknown) => void; timer: NodeJS.Timeout };
export type Launch = () => ChildProcess;

export function createEvolver(launch: Launch) {
  let child: ChildProcess | null = null;
  let up = false;
  let job: Job | null = null;
  let idle: NodeJS.Timeout | null = null;
  let nextTask = 1;
  const waiting = new Map<number, Waiting>();
  const queued: ToWorker[] = [];

  const stopChild = (): void => {
    if (child === null) return;
    const gone = child;
    child = null;
    up = false;
    queued.length = 0;
    for (const [id, held] of waiting) {
      clearTimeout(held.timer);
      waiting.delete(id);
      held.resolve({ error: "the evolver's worker stopped" });
    }
    try {
      gone.kill("SIGCONT");
      gone.kill("SIGKILL");
    } catch {
      return;
    }
  };

  const restIdle = (): void => {
    if (idle !== null) clearTimeout(idle);
    idle = null;
    if (job !== null && job.done === null) return;
    idle = setTimeout(() => {
      if ((job === null || job.done !== null) && waiting.size === 0) stopChild();
    }, limits.idleMs);
  };

  const start = (): ChildProcess => {
    if (child !== null) return child;
    const made = launch();
    child = made;
    up = false;
    made.on("error", () => {
      if (made !== child) return;
      stopChild();
      if (job !== null && job.done === null) [job.done, job.paused] = ["the evolver's worker couldn't start", false];
    });
    made.on("message", (message: FromWorker) => {
      if (made !== child) return;
      if (message.type === "ready") {
        up = true;
        for (const one of queued.splice(0)) made.send(one);
      } else if (message.type === "gen" && job !== null) {
        job.latest = message.run;
        job.rss = message.rss;
        job.ms = message.ms;
      } else if (message.type === "done" && job !== null) {
        job.done = message.why;
        if (job.paused) made.kill("SIGCONT");
        job.paused = false;
        restIdle();
      } else if (message.type === "task") {
        const held = waiting.get(message.id);
        if (held === undefined) return;
        waiting.delete(message.id);
        clearTimeout(held.timer);
        held.resolve(message.result);
        restIdle();
      }
    });
    made.on("exit", () => {
      if (made !== child) return;
      child = null;
      up = false;
      if (job !== null && job.done === null) [job.done, job.paused] = ["the evolver's worker stopped", false];
      for (const [id, held] of waiting) {
        clearTimeout(held.timer);
        held.resolve({ error: "the evolver's worker stopped" });
        waiting.delete(id);
      }
    });
    return made;
  };

  const send = (message: ToWorker): void => {
    const to = start();
    if (up) to.send(message);
    else queued.push(message);
  };

  return {
    state(after: number) {
      if (job === null) return { job: null };
      return { job: { id: job.id, until: job.until, gen: job.latest?.gen ?? null, done: job.done, paused: job.paused, rss: job.rss, ms: job.ms, run: job.latest !== null && job.latest.gen > after ? job.latest : null } };
    },
    begin(id: string, base: unknown, run: unknown, until: number): boolean {
      if (job !== null && job.done === null) return false;
      stopChild();
      queued.length = 0;
      job = { id, until, latest: null, done: null, paused: false, rss: 0, ms: 0, started: Date.now() };
      if (idle !== null) clearTimeout(idle);
      idle = null;
      send({ type: "job", base, run, until });
      return true;
    },
    stop(): void {
      if (job === null) return;
      if (job.done === null) {
        [job.done, job.paused] = ["stopped", false];
        stopChild();
      }
    },
    forget(): void {
      if (job !== null && job.done === null) stopChild();
      job = null;
    },
    pause(paused: boolean): boolean {
      if (job === null || job.done !== null || child === null) return false;
      job.paused = paused;
      child.kill(paused ? "SIGSTOP" : "SIGCONT");
      return true;
    },
    task(task: Task): Promise<unknown> {
      return new Promise((resolve) => {
        if (job !== null && job.paused) {
          resolve({ error: "the run is paused, so the evolver can't answer just now" });
          return;
        }
        const id = nextTask;
        nextTask += 1;
        const timer = setTimeout(() => {
          waiting.delete(id);
          resolve({ error: "the evolver took too long" });
          if (job === null || job.done !== null) stopChild();
        }, limits.taskMs);
        waiting.set(id, { resolve, timer });
        send({ type: "task", id, task });
      });
    },
    close(): void {
      if (idle !== null) clearTimeout(idle);
      stopChild();
    },
  };
}

export type Evolver = ReturnType<typeof createEvolver>;

function body(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= limits.bodyBytes) chunks.push(chunk);
      else chunks.length = 0;
    });
    request.on("end", () => {
      if (size > limits.bodyBytes) return resolve(undefined);
      try {
        resolve(chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        resolve(undefined);
      }
    });
    request.on("error", () => resolve(undefined));
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function handler(evolver: Evolver) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const reply = (code: number, value: unknown): void => {
      const text = JSON.stringify(value);
      response.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", "content-length": Buffer.byteLength(text) });
      response.end(text);
    };
    const url = new URL(request.url ?? "/", "http://evolver");
    const route = `${request.method} ${url.pathname}`;
    if (route === "GET /health") return reply(200, { ok: true });
    if (route === "GET /job") {
      const after = Number(url.searchParams.get("after") ?? "-1");
      return reply(200, evolver.state(Number.isFinite(after) ? after : -1));
    }
    if (request.method !== "POST") return reply(404, { error: "no such thing" });
    const sent = await body(request);
    if (!isObject(sent)) return reply(400, { error: "send JSON" });
    if (route === "POST /job") {
      if (typeof sent.id !== "string" || !/^[0-9a-f]{8}$/.test(sent.id) || typeof sent.until !== "number" || !Number.isInteger(sent.until) || sent.until < 1) return reply(400, { error: "send { id, base, run, until }" });
      return evolver.begin(sent.id, sent.base, sent.run, sent.until) ? reply(202, { started: true }) : reply(409, { error: "a run is already going" });
    }
    if (route === "POST /job/stop") {
      evolver.stop();
      return reply(200, evolver.state(-1));
    }
    if (route === "POST /job/forget") {
      evolver.forget();
      return reply(200, { job: null });
    }
    if (route === "POST /job/pause" || route === "POST /job/resume") return reply(200, { changed: evolver.pause(route === "POST /job/pause") });
    if (route === "POST /task") {
      const task = sent.task;
      if (!isObject(task) || (task.kind !== "replay" && task.kind !== "attempt" && task.kind !== "gait")) return reply(400, { error: "send { task }" });
      return reply(200, await evolver.task(task as unknown as Task));
    }
    return reply(404, { error: "no such thing" });
  };
}

function health(): void {
  const sent = ask({ host: "127.0.0.1", port: evolverPort, path: "/health", timeout: 3000 }, (response) => {
    response.resume();
    process.exit(response.statusCode === 200 ? 0 : 1);
  });
  sent.on("error", () => process.exit(1));
  sent.on("timeout", () => process.exit(1));
  sent.end();
}

const here = fileURLToPath(import.meta.url);
if (process.argv[1] === here) {
  if (process.argv[2] === "health") health();
  else {
    const evolver = createEvolver(() => {
      const made = fork(join(dirname(here), "worker.js"), [], { execArgv: workerFlags, serialization: "json" });
      try {
        if (made.pid !== undefined) setPriority(made.pid, 19);
      } catch {
        return made;
      }
      return made;
    });
    const serve = handler(evolver);
    createServer((request, response) => void serve(request, response).catch(() => response.destroy())).listen(evolverPort, "0.0.0.0");
    process.on("SIGTERM", () => {
      evolver.close();
      process.exit(0);
    });
  }
}
