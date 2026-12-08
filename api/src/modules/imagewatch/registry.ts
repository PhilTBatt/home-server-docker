import { cappedText, ReplyTooBig } from "../../capped.js";
import { digestPattern, type RegistryName, type WatchedImage } from "./images.js";

export type RegistryHosts = Record<RegistryName, { token: string; registry: string; service: string }>;
export type Registry = { latest(image: WatchedImage): Promise<string> };

export const registryHosts: RegistryHosts = {
  docker: { token: "https://auth.docker.io", registry: "https://registry-1.docker.io", service: "registry.docker.io" },
  ghcr: { token: "https://ghcr.io", registry: "https://ghcr.io", service: "ghcr.io" },
};

export const askMs = 10_000;
export const mostTokenBytes = 16_384;
export const manifestTypes = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json",
].join(", ");

export const registryWhys = {
  slow: "the registry didn't answer within 10 seconds",
  unreachable: "couldn't reach the registry",
  redirect: "the registry answered with a redirect, which isn't followed",
  tokenRefused: (status: number) => `the registry's token service replied ${status}`,
  oddToken: "the registry's token wasn't what the hub expected",
  refused: (status: number) => `the registry replied ${status}`,
  limited: "the registry says too many requests (429): the next daily check tries again",
  noDigest: "the registry didn't give a digest",
} as const;

export class RegistryFailed extends Error {}

const repositoryPattern = /^[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)+$/;

async function ask(fetcher: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(askMs) });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (name === "TimeoutError" || name === "AbortError") throw new RegistryFailed(registryWhys.slow);
    if (cause.includes("redirect")) throw new RegistryFailed(registryWhys.redirect);
    throw new RegistryFailed(registryWhys.unreachable);
  }
}

function tokenOf(text: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new RegistryFailed(registryWhys.oddToken);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new RegistryFailed(registryWhys.oddToken);
  const fields = parsed as Record<string, unknown>;
  const token = typeof fields.token === "string" ? fields.token : fields.access_token;
  if (typeof token !== "string" || !/^[\x21-\x7E]{1,8192}$/.test(token)) throw new RegistryFailed(registryWhys.oddToken);
  return token;
}

export function createRegistry(options: { fetcher?: typeof fetch; hosts?: RegistryHosts } = {}): Registry {
  const fetcher = options.fetcher ?? fetch;
  const hosts = options.hosts ?? registryHosts;
  return {
    async latest(image) {
      if (!repositoryPattern.test(image.repository)) throw new RegistryFailed(registryWhys.oddToken);
      const host = hosts[image.registry];
      const scope = `repository:${image.repository}:pull`;
      const tokenUrl = `${host.token}/token?service=${encodeURIComponent(host.service)}&scope=${encodeURIComponent(scope)}`;
      const tokenReply = await ask(fetcher, tokenUrl, { method: "GET", headers: { Accept: "application/json" } });
      if (tokenReply.status >= 300 && tokenReply.status < 400) throw new RegistryFailed(registryWhys.redirect);
      if (tokenReply.status === 429) throw new RegistryFailed(registryWhys.limited);
      if (!tokenReply.ok) throw new RegistryFailed(registryWhys.tokenRefused(tokenReply.status));
      const tokenText = await cappedText(tokenReply, mostTokenBytes).catch((error: unknown) => {
        if (error instanceof ReplyTooBig) throw new RegistryFailed(registryWhys.oddToken);
        return "";
      });
      const token = tokenOf(tokenText);
      const reply = await ask(fetcher, `${host.registry}/v2/${image.repository}/manifests/latest`, { method: "HEAD", headers: { Accept: manifestTypes, Authorization: `Bearer ${token}` } });
      if (reply.status >= 300 && reply.status < 400) throw new RegistryFailed(registryWhys.redirect);
      if (reply.status === 429) throw new RegistryFailed(registryWhys.limited);
      if (!reply.ok) throw new RegistryFailed(registryWhys.refused(reply.status));
      const digest = reply.headers.get("docker-content-digest") ?? "";
      if (!digestPattern.test(digest)) throw new RegistryFailed(registryWhys.noDigest);
      return digest;
    },
  };
}
