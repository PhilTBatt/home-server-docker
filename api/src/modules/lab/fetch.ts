import type { LabSettings } from "./settings.js";

export const labTargetHeader = "x-lab-target";

export function labFetch(real: typeof fetch, standin: string): typeof fetch {
  const base = new URL(standin);
  return async (input, init) => {
    const asked = new Request(input, init);
    const target = new URL(asked.url);
    if (target.origin === base.origin) return await real(asked);
    const url = new URL(base.href);
    url.pathname = target.pathname;
    url.search = target.search;
    const headers = new Headers(asked.headers);
    headers.set(labTargetHeader, target.hostname);
    const body = asked.method === "GET" || asked.method === "HEAD" ? undefined : await asked.arrayBuffer();
    return await real(url, { method: asked.method, headers, body, redirect: asked.redirect, signal: asked.signal });
  };
}

export function startLab(settings: LabSettings | undefined, target: { fetch: typeof fetch } = globalThis): boolean {
  if (settings === undefined) return false;
  target.fetch = labFetch(target.fetch, settings.standin);
  return true;
}
