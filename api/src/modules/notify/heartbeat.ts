import { cappedText } from "../../capped.js";

export const heartbeatWords = ["OK", "OK (not found)", "not found", "rate limited", "OK (rate limited)"];

export async function sendHeartbeat(url: string, timeoutMs = 10_000): Promise<void> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "error" }).catch((error: unknown) => {
    if (error instanceof TypeError && error.message !== "fetch failed") throw new Error("HEALTHCHECK_URL isn't an address the hub can ask");
    throw error;
  });
  const body = (await cappedText(response, 256).catch(() => "")).trim();
  if (!response.ok || body !== "OK") {
    throw new Error(`Healthchecks replied ${response.status} ${heartbeatWords.includes(body) ? body : "with something the hub didn't expect"}`);
  }
}
