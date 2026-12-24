import { plainHost, sameOrg } from "./domains.js";
import type { MailHeader, OneClick, SenderChecks } from "./types.js";

export const checkedBy = "mx.google.com";
export const oneClickWords = "List-Unsubscribe=One-Click";
export const mostOneClick = 4000;
const headerMost = 20_000;
const signatureStart = 8;

type Result = { method: string; result: string; of: Map<string, string> };

export function headersNamed(headers: readonly MailHeader[], name: string): string[] {
  return headers.filter((one) => one.name.trim().toLowerCase() === name).map((one) => one.value);
}

export function tokensOf(value: string): string[][] | null {
  if (value.length > headerMost) return null;
  const pieces: string[][] = [[]];
  let token = "";
  let depth = 0;
  let quoted = false;
  const end = () => {
    if (token !== "") pieces[pieces.length - 1].push(token);
    token = "";
  };
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === "\\" && (quoted || depth > 0)) {
      i += 1;
      if (quoted && i < value.length) token += value[i];
    } else if (quoted) {
      if (char === '"') quoted = false;
      else token += char;
    } else if (char === "(") {
      if (depth === 0) end();
      depth += 1;
    } else if (depth > 0) {
      if (char === ")") depth -= 1;
    } else if (char === ")") return null;
    else if (char === '"') quoted = true;
    else if (char === ";") {
      end();
      pieces.push([]);
    } else if (/\s/.test(char)) end();
    else token += char;
  }
  if (quoted || depth > 0) return null;
  end();
  return pieces;
}

function resultsOf(headers: readonly MailHeader[]): Result[] | null {
  const first = headersNamed(headers, "authentication-results")[0];
  const pieces = first === undefined ? null : tokensOf(first);
  if (pieces === null || pieces[0].length !== 1 || pieces[0][0].toLowerCase() !== checkedBy) return null;
  const results: Result[] = [];
  for (const [head, ...rest] of pieces.slice(1).filter((piece) => piece.length > 0)) {
    const said = /^([a-z][a-z0-9-]{0,30})=([a-z]{1,20})$/i.exec(head);
    if (said === null) continue;
    const of = new Map<string, string>();
    for (const one of rest) {
      const found = /^([a-z]{1,20}\.[a-z0-9-]{1,30})=(.*)$/is.exec(one);
      if (found === null) continue;
      const key = found[1].toLowerCase();
      of.set(key, of.has(key) && of.get(key) !== found[2] ? "" : found[2]);
    }
    results.push({ method: said[1].toLowerCase(), result: said[2].toLowerCase(), of });
  }
  return results;
}

function domainOf(text: string | undefined | null): string | null {
  return typeof text === "string" && text !== "" ? plainHost(text.slice(text.lastIndexOf("@") + 1)) : null;
}

function signerOf(one: Result): string | null {
  return domainOf(one.of.get("header.i")) ?? domainOf(one.of.get("header.d"));
}

export function checksOf(headers: readonly MailHeader[], from: string | null): SenderChecks {
  const results = resultsOf(headers);
  const domain = domainOf(from);
  const unsure: SenderChecks = { state: "not-checked", domain: null };
  if (results === null || domain === null) return unsure;
  const dmarc = results.filter((one) => one.method === "dmarc");
  if (dmarc.length > 0) {
    if (dmarc.every((one) => one.result === "fail")) return { state: "failed", domain };
    return dmarc.length === 1 && dmarc[0].result === "pass" && domainOf(dmarc[0].of.get("header.from")) === domain ? { state: "passed", domain } : unsure;
  }
  const dkim = results.filter((one) => one.method === "dkim");
  const signed = dkim.filter((one) => one.result === "pass").map(signerOf).some((signer) => signer !== null && sameOrg(signer, domain));
  if (signed) return { state: "passed", domain };
  return results.some((one) => (one.method === "dkim" || one.method === "spf") && one.result === "fail") ? { state: "failed", domain } : unsure;
}

export function tagsOf(value: string): Map<string, string> | null {
  if (value.length > headerMost) return null;
  const tags = new Map<string, string>();
  for (const piece of value.split(";")) {
    if (piece.trim() === "") continue;
    const at = piece.indexOf("=");
    const name = piece.slice(0, at).trim();
    if (at < 1 || !/^[a-z][a-z0-9_]{0,20}$/i.test(name) || tags.has(name)) return null;
    tags.set(name, piece.slice(at + 1).replace(/\s+/g, ""));
  }
  return tags;
}

function signedFor(headers: readonly MailHeader[], needed: readonly string[]): boolean {
  const signatures = headersNamed(headers, "dkim-signature").map(tagsOf);
  return (resultsOf(headers) ?? []).some((one) => {
    const selector = one.of.get("header.s") ?? "";
    const start = one.of.get("header.b") ?? "";
    const signer = signerOf(one);
    if (one.method !== "dkim" || one.result !== "pass" || selector === "" || start.length < signatureStart || signer === null) return false;
    const matching = signatures.filter((tags) => tags !== null && (tags.get("s") ?? "").toLowerCase() === selector.toLowerCase() && (tags.get("b") ?? "").startsWith(start));
    if (matching.length !== 1) return false;
    const by = domainOf(matching[0]?.get("d"));
    if (by === null || (signer !== by && !signer.endsWith(`.${by}`))) return false;
    const covered = new Set((matching[0]?.get("h") ?? "").toLowerCase().split(":"));
    return needed.every((name) => covered.has(name));
  });
}

export function oneClickOf(headers: readonly MailHeader[]): OneClick | null {
  const lists = headersNamed(headers, "list-unsubscribe");
  const posts = headersNamed(headers, "list-unsubscribe-post");
  if (lists.length !== 1 || posts.length !== 1 || posts[0].trim() !== oneClickWords || lists[0].length > headerMost) return null;
  const ways = [...lists[0].matchAll(/<([^<>]*)>/g)].map((one) => one[1].replace(/\s+/g, "")).filter((one) => !/^mailto:/i.test(one));
  if (ways.length !== 1 || ways[0].length > mostOneClick || !/^https:\/\/[^/]/i.test(ways[0]) || !URL.canParse(ways[0])) return null;
  const url = new URL(ways[0]);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "" || /[@\\]/.test(ways[0].slice(8).split(/[/?#]/)[0]) || plainHost(url.hostname) !== url.hostname) return null;
  if (/\.(?:local|localhost|internal|home|lan|arpa|onion)$/.test(url.hostname)) return null;
  if (!signedFor(headers, ["list-unsubscribe", "list-unsubscribe-post"])) return null;
  url.hash = "";
  return { address: url.href, host: url.hostname };
}
