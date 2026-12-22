import { spawn } from "node:child_process";
import { slicedFileName } from "./commands.js";
import { mqttUser } from "./link.js";
import type { PrinterSettings } from "./settings.js";
import { keyPattern } from "./tls.js";

export type Ran = { code: number | null; timedOut: boolean; tooMuch: boolean };
export type RunLimits = { ms: number; mostOutput: number };
export type Runner = (args: readonly string[], input: string, limits: RunLimits) => Promise<Ran>;
export type FtpsResult = "sent" | "login refused" | "wrong key" | "no key" | "unreachable" | "timed out" | "failed";
export type Ftps = { send(path: string, name: string): Promise<FtpsResult>; remove(name: string): Promise<boolean> };
export type FtpsOptions = { settings: PrinterSettings; key: () => Promise<string | null>; run?: Runner; program?: string; sendSeconds?: number };

export const ftpsPort = 990;
export const curlProgram = "curl";
export const curlArgs: readonly string[] = ["-q", "--config", "-"];
export const connectSeconds = 15;
export const sendSeconds = 300;
export const removeSeconds = 30;
export const mostOutput = 64 * 1024;
export const pathPattern = /^\/[A-Za-z0-9._/-]{1,300}$/;
export const curlCodes: Readonly<Record<number, FtpsResult>> = { 0: "sent", 67: "login refused", 9: "login refused", 90: "wrong key", 6: "unreachable", 7: "unreachable", 35: "unreachable", 28: "timed out" };

function quoted(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function resultOf(ran: Ran): FtpsResult {
  if (ran.timedOut) return "timed out";
  if (ran.tooMuch || ran.code === null) return "failed";
  return Object.hasOwn(curlCodes, ran.code) ? curlCodes[ran.code] : "failed";
}

function shared(settings: PrinterSettings, key: string, seconds: number): string[] {
  return [`user = ${quoted(`${mqttUser}:${settings.accessCode()}`)}`, 'proto = "=ftps"', "ssl-reqd", "ftp-pasv", "insecure", `pinnedpubkey = ${quoted(`sha256//${key}`)}`, `connect-timeout = ${connectSeconds}`, `max-time = ${seconds}`, "silent"];
}

export function sendConfig(settings: PrinterSettings, key: string, path: string, name: string, seconds: number): string {
  return `${[`url = ${quoted(`ftps://${settings.host()}:${ftpsPort}/${name}`)}`, `upload-file = ${quoted(path)}`, ...shared(settings, key, seconds)].join("\n")}\n`;
}

export function removeConfig(settings: PrinterSettings, key: string, name: string, seconds: number): string {
  return `${[`url = ${quoted(`ftps://${settings.host()}:${ftpsPort}/`)}`, `quote = ${quoted(`DELE ${name}`)}`, "list-only", `output = ${quoted("/dev/null")}`, ...shared(settings, key, seconds)].join("\n")}\n`;
}

export function nodeRunner(program: string = curlProgram): Runner {
  return (args, input, limits) =>
    new Promise((resolve) => {
      let done = false;
      let seen = 0;
      let timedOut = false;
      let tooMuch = false;
      const finish = (code: number | null) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ code, timedOut, tooMuch });
      };
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(program, [...args], { shell: false, stdio: ["pipe", "pipe", "pipe"], env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/nonexistent" }, windowsHide: true });
      } catch {
        resolve({ code: null, timedOut: false, tooMuch: false });
        return;
      }
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, limits.ms);
      const count = (chunk: Buffer) => {
        seen += chunk.length;
        if (seen > limits.mostOutput && !tooMuch) {
          tooMuch = true;
          child.kill("SIGKILL");
        }
      };
      child.stdout?.on("data", count);
      child.stderr?.on("data", count);
      child.on("error", () => finish(null));
      child.on("close", (code) => finish(code));
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(input);
    });
}

export function createFtps(options: FtpsOptions): Ftps {
  const run = options.run ?? nodeRunner(options.program);
  const seconds = options.sendSeconds ?? sendSeconds;

  async function keyNow(): Promise<string | null> {
    const key = await options.key().catch(() => null);
    return key !== null && keyPattern.test(key) ? key : null;
  }

  return {
    async send(path, name) {
      if (slicedFileName(name) === null || !pathPattern.test(path) || path.includes("..")) return "failed";
      const key = await keyNow();
      if (key === null) return "no key";
      return resultOf(await run(curlArgs, sendConfig(options.settings, key, path, name, seconds), { ms: (seconds + 5) * 1000, mostOutput }));
    },
    async remove(name) {
      if (slicedFileName(name) === null) return false;
      const key = await keyNow();
      if (key === null) return false;
      const ran = await run(curlArgs, removeConfig(options.settings, key, name, removeSeconds), { ms: (removeSeconds + 5) * 1000, mostOutput });
      return resultOf(ran) === "sent";
    },
  };
}
