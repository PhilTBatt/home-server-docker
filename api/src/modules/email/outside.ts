import { Resolver } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { BlockList, isIP, isIPv4, isIPv6 } from "node:net";
import { localHost } from "../lockdown/gate.js";

export const outsideAgent = "Mozilla/5.0 (compatible)";
export const outsideAddressMost = 8 * 1024;
export const outsideLookupMs = 4_000;

export type OutsideWhy = "unsafe" | "locked" | "blocked" | "not-found" | "redirect" | "too-big" | "too-slow" | "failed";
export type OutsideReply = { ok: true; status: number; body: Buffer } | { ok: false; why: OutsideWhy };
export type OutsideLookup = (host: string) => Promise<string[]>;
export type OutsideRequest = (options: RequestOptions, answered: (reply: IncomingMessage) => void) => ReturnType<typeof httpsRequest>;
export type OutsideOptions = { most: number; ms: number; accept: string; locked: () => boolean; lookup?: OutsideLookup; request?: OutsideRequest; post?: { type: string; body: string }; statusOnly?: boolean; signal?: AbortSignal };

const houseSuffixes = [".localhost", ".localdomain", ".ts.net", ".arpa", ".corp", ".private", ".intranet", ".onion"];
const labelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const topPattern = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

const closed4: readonly (readonly [string, number])[] = [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]];
const closed6: readonly (readonly [string, number])[] = [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]];
const shut4 = new BlockList();
for (const [net, bits] of closed4) shut4.addSubnet(net, bits, "ipv4");
const open6 = new BlockList();
open6.addSubnet("2000::", 3, "ipv6");
const shut6 = new BlockList();
for (const [net, bits] of closed6) shut6.addSubnet(net, bits, "ipv6");

export function publicAddress(address: string): boolean {
  if (isIPv4(address)) return !shut4.check(address, "ipv4");
  if (!isIPv6(address) || address.includes("%") || address.includes(".")) return false;
  return open6.check(address, "ipv6") && !shut6.check(address, "ipv6");
}

export function outsideHost(hostname: string): boolean {
  if (hostname.length > 253) return false;
  const labels = hostname.split(".");
  if (labels.length < 2 || !labels.every((label) => labelPattern.test(label)) || !topPattern.test(labels[labels.length - 1])) return false;
  return !localHost(hostname) && !houseSuffixes.some((suffix) => hostname.endsWith(suffix));
}

export function outsideAddress(address: string): URL | null {
  if (address.length > outsideAddressMost || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "") return null;
  return outsideHost(url.hostname) ? url : null;
}

const nobodyThere = new Set(["ENOTFOUND", "ENODATA"]);

export async function systemLookup(host: string): Promise<string[]> {
  const resolver = new Resolver({ timeout: outsideLookupMs, tries: 1 });
  const [four, six] = await Promise.allSettled([resolver.resolve4(host), resolver.resolve6(host)]);
  const found = [...(four.status === "fulfilled" ? four.value : []), ...(six.status === "fulfilled" ? six.value : [])];
  if (found.length === 0 && [four, six].some((one) => one.status === "rejected" && !nobodyThere.has(String((one.reason as NodeJS.ErrnoException).code)))) throw new Error("the look-up failed");
  return found;
}

const blockedAnswers = new Set(["0.0.0.0", "::"]);

export function chosenAddress(found: readonly string[]): string | OutsideWhy {
  if (found.length === 0) return "not-found";
  if (found.every((one) => blockedAnswers.has(one))) return "blocked";
  if (!found.every(publicAddress)) return "unsafe";
  return found.find((one) => isIPv4(one)) ?? found[0];
}

export async function fetchOutside(address: string, options: OutsideOptions): Promise<OutsideReply> {
  const url = outsideAddress(address);
  if (url === null) return { ok: false, why: "unsafe" };
  if (options.locked()) return { ok: false, why: "locked" };
  const late = AbortSignal.timeout(options.ms);
  const stop = options.signal === undefined ? late : AbortSignal.any([late, options.signal]);
  let found: string[] | null;
  try {
    found = await untilStopped((options.lookup ?? systemLookup)(url.hostname), stop);
  } catch {
    return { ok: false, why: late.aborted ? "too-slow" : "failed" };
  }
  const to = chosenAddress(found);
  if (isIP(to) === 0) return { ok: false, why: to as OutsideWhy };
  if (options.locked()) return { ok: false, why: "locked" };
  return ask(url, to, options, stop, late);
}

function untilStopped<T>(work: Promise<T>, stop: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stopped = () => reject(new Error("stopped"));
    if (stop.aborted) return stopped();
    stop.addEventListener("abort", stopped, { once: true });
    work.then(resolve, reject).finally(() => stop.removeEventListener("abort", stopped));
  });
}

function ask(url: URL, to: string, options: OutsideOptions, stop: AbortSignal, late: AbortSignal): Promise<OutsideReply> {
  const post = options.post;
  const family = isIP(to);
  return new Promise((resolve) => {
    let settled = false;
    const end = (reply: OutsideReply) => {
      if (settled) return;
      settled = true;
      stop.removeEventListener("abort", stopped);
      resolve(reply);
      asked.destroy();
    };
    const stopped = () => end({ ok: false, why: late.aborted ? "too-slow" : "failed" });
    const asked = (options.request ?? httpsRequest)(
      {
        protocol: "https:",
        hostname: url.hostname,
        servername: url.hostname,
        port: 443,
        path: `${url.pathname}${url.search}`,
        method: post === undefined ? "GET" : "POST",
        agent: false,
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
        family,
        lookup: (_host, asking, found) => (asking.all === true ? found(null, [{ address: to, family }]) : found(null, to, family)),
        headers: { "user-agent": outsideAgent, accept: options.accept, "accept-encoding": "identity", ...(post === undefined ? {} : { "content-type": post.type, "content-length": Buffer.byteLength(post.body) }) },
      },
      (reply) => {
        const status = reply.statusCode ?? 0;
        if (options.locked()) return end({ ok: false, why: "locked" });
        if (status >= 300 && status < 400) return end({ ok: false, why: "redirect" });
        if (options.statusOnly === true) return end({ ok: true, status, body: Buffer.alloc(0) });
        const chunks: Buffer[] = [];
        let bytes = 0;
        reply.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > options.most) return end({ ok: false, why: "too-big" });
          chunks.push(chunk);
        });
        reply.on("end", () => end(options.locked() ? { ok: false, why: "locked" } : { ok: true, status, body: Buffer.concat(chunks) }));
        reply.on("error", () => end({ ok: false, why: "failed" }));
        reply.on("aborted", () => end({ ok: false, why: "failed" }));
      },
    );
    asked.on("error", () => end({ ok: false, why: "failed" }));
    if (stop.aborted) return stopped();
    stop.addEventListener("abort", stopped, { once: true });
    asked.end(post?.body);
  });
}
