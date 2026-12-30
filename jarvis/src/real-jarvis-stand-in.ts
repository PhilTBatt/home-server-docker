import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { plainAnswer, standInReply } from "./stand-in-api.js";

const packageDir = fileURLToPath(new URL("../", import.meta.url));
const besideHim = ["package.json", "intro.md", "persona", "whats-new.md", "wall-rules.md", "film-guide.md", "film-example.json"];
const longestWaitMs = 40_000;
const lookAgainMs = 20;

export type Asked = { method: string; path: string; headers: IncomingHttpHeaders; body: string };
export type Answered = { status?: number; type?: string; body?: object | string } | null;
export type Swap = { file: string; from: string | RegExp; to: string };
export type Running = { output(): string; type(line: string): Promise<void>; end(): Promise<number | null> };
export type RealJarvis = {
  asked: Asked[];
  secrets: { claude: string; hub: string };
  dataFile(name: string): string;
  until(done: () => boolean, what: string): Promise<void>;
  start(env?: Record<string, string>): Promise<Running>;
  played(): Buffer[];
  kept(): Promise<string>;
  close(): Promise<void>;
};

export const toClaude = (asked: Asked) => asked.path === "/v1/messages";
export const toKokoro = (asked: Asked) => asked.path === "/v1/audio/speech";

export function kokoroSound(text: string): Buffer {
  const sound = Buffer.alloc(Math.max(1, text.length) * 2_880);
  for (let at = 0; at < sound.length; at += 2) sound.writeInt16LE(((at * 7 + text.length * 31) % 1_201) - 600, at);
  return sound;
}

export function claudeSays(text: string): Answered {
  return { body: { id: "msg_stand_in", type: "message", role: "assistant", model: "stand-in", content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } } };
}

function streamed(): Answered {
  return { type: "text/event-stream", body: standInReply({ insidePath: "/", outsidePath: "/", gitPath: "/", linkedPath: "/" }, "api", 1, "") };
}

function usually(asked: Asked): Answered {
  if (toClaude(asked)) return asked.body.includes('"stream":true') ? streamed() : claudeSays(plainAnswer);
  if (asked.path === "/health") return { body: { status: "healthy" } };
  if (asked.path === "/v1/audio/voices") return { body: { voices: ["bm_george"] } };
  return { status: 404, body: { error: "This is switched off" } };
}

export async function realJarvis(options: { hub?: (asked: Asked) => Answered | undefined; swaps?: Swap[] } = {}): Promise<RealJarvis> {
  const folder = await mkdtemp(join(tmpdir(), "real-jarvis-"));
  const inside = (...names: string[]) => join(folder, ...names);
  const asked: Asked[] = [];
  const running = new Set<ChildProcess>();
  const watching = new Set<() => void>();
  const secrets = { claude: `sk-ant-${randomUUID()}`, hub: randomBytes(24).toString("hex") };
  const look = () => {
    for (const one of [...watching]) one();
  };

  const server = createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => (body += chunk));
    request.on("end", () => {
      const one: Asked = { method: request.method ?? "", path: request.url ?? "", headers: request.headers, body };
      asked.push(one);
      if (toKokoro(one)) {
        response.writeHead(200, { "content-type": "audio/pcm" }).end(kokoroSound(String((JSON.parse(body) as { input: unknown }).input)));
        return look();
      }
      const told = options.hub?.(one);
      const answer = (told === undefined ? usually(one) : told) ?? { status: 204 };
      response.writeHead(answer.status ?? 200, { "content-type": answer.type ?? "application/json" });
      response.end(answer.body === undefined ? undefined : typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body));
      look();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  await cp(join(packageDir, "dist"), inside("dist"), { recursive: true, filter: (from) => !from.endsWith(".test.js") });
  for (const name of besideHim) await cp(join(packageDir, name), inside(name), { recursive: true });
  await symlink(join(packageDir, "node_modules"), inside("node_modules"));
  for (const name of ["brain", "cards", "bin", "data", "played"]) await mkdir(inside(name), { mode: 0o700 });
  await writeFile(inside("brain", "index.md"), "# Notes\n");
  for (const name of ["controlC0", "pcmC0D0p"]) await writeFile(inside("cards", name), "");
  await writeFile(inside("bin", "aplay"), `#!/bin/sh\nto=$(mktemp "${inside("played")}/$(date +%s%N)-XXXXXX") && cat > "$to" && mv "$to" "$to.pcm"\n`, { mode: 0o755 });
  await writeFile(inside("bin", "amixer"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const swaps: Swap[] = [
    { file: "hub-tools", from: 'hubApiUrl = "http://api:3000"', to: `hubApiUrl = "${url}"` },
    { file: "hub-tools", from: 'hubServerFile = "/mcp/dist/server.js"', to: `hubServerFile = "${inside("dist", "stand-in-hub.js")}"` },
    { file: "direct", from: '"https://api.anthropic.com/v1/messages"', to: `"${url}/v1/messages"` },
    { file: "kokoro", from: '"http://kokoro:8880"', to: `"${url}"` },
    { file: "config", from: 'brainDir = "/brain"', to: `brainDir = "${inside("brain")}"` },
    { file: "intro", from: 'introFile = "/app/intro.md"', to: `introFile = "${inside("intro.md")}"` },
    { file: "sound-card", from: 'soundDir = "/dev/snd"', to: `soundDir = "${inside("cards")}"` },
    ...(options.swaps ?? []),
  ];
  for (const { file, from, to } of swaps) {
    const at = inside("dist", `${file}.js`);
    const parts = (await readFile(at, "utf8")).split(from);
    if (parts.length !== 2) throw new Error(`${file}.js has ${parts.length - 1} of ${String(from)}, so it can't be swapped for ${to}`);
    await writeFile(at, parts.join(to));
  }

  const until = (done: () => boolean, what: string, ended = () => false, output = () => "") =>
    new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(late);
        clearInterval(every);
        watching.delete(again);
        if (error === undefined) resolve();
        else reject(error);
      };
      const again = () => {
        if (done()) finish();
        else if (ended()) finish(new Error(`he stopped before ${what}: ${output()}`));
      };
      const every = setInterval(() => again(), lookAgainMs);
      const late = setTimeout(() => finish(new Error(`waited too long for ${what}: ${output()}`)), longestWaitMs);
      watching.add(again);
      again();
    });

  return {
    asked,
    secrets,
    dataFile: (name) => inside("data", name),
    until: (done, what) => until(done, what),
    async start(env = {}) {
      const child = spawn(process.execPath, [inside("dist", "jarvis.js")], {
        cwd: folder,
        env: { PATH: `${inside("bin")}:/usr/local/bin:/usr/bin:/bin`, HOME: folder, ANTHROPIC_API_KEY: secrets.claude, API_TOKEN: secrets.hub, JARVIS_ENGINE: "api", JARVIS_HUB_TOOLS: "on", JARVIS_LOG: "on", ...env },
        stdio: ["pipe", "pipe", "pipe"],
      });
      running.add(child);
      let output = "";
      let over = false;
      for (const stream of [child.stdout, child.stderr]) {
        stream.setEncoding("utf8");
        stream.on("data", (chunk: string) => {
          output += chunk;
          look();
        });
      }
      child.stdin.on("error", () => {});
      const closed = new Promise<number | null>((resolve) =>
        child.once("close", (code) => {
          running.delete(child);
          over = true;
          look();
          resolve(code);
        }),
      );
      const waitFor = (done: () => boolean, what: string) => until(done, what, () => over, () => output);
      const prompts = () => output.split("You: ").length;
      await waitFor(() => output.includes("Jarvis is listening") && prompts() > 1, "his first prompt");
      return {
        output: () => output,
        async type(line) {
          const before = prompts();
          child.stdin.write(`${line}\n`);
          await waitFor(() => prompts() > before, `an answer to ${line}`);
        },
        async end() {
          child.stdin.end();
          await waitFor(() => over, "the end").catch((error: unknown) => {
            if (!over) throw error;
          });
          return closed;
        },
      };
    },
    played: () =>
      readdirSync(inside("played"))
        .filter((name) => name.endsWith(".pcm"))
        .map((name) => ({ name, at: statSync(inside("played", name), { bigint: true }).mtimeNs }))
        .sort((one, other) => (one.at < other.at ? -1 : one.at > other.at ? 1 : one.name < other.name ? -1 : 1))
        .map((one) => readFileSync(inside("played", one.name))),
    async kept() {
      const entries = await readdir(inside("data"), { recursive: true, withFileTypes: true });
      return (await Promise.all(entries.filter((entry) => entry.isFile()).map((entry) => readFile(join(entry.parentPath, entry.name), "latin1")))).join("\n");
    },
    async close() {
      const gone = [...running].map((child) => new Promise((resolve) => child.once("close", resolve)));
      for (const child of running) child.kill("SIGKILL");
      await Promise.all(gone);
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      await rm(folder, { recursive: true, force: true });
    },
  };
}
