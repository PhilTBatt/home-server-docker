import { fetchOutside, type OutsideLookup, type OutsideRequest } from "./outside.js";
import type { OneClick } from "./types.js";

export const unsubscribeWords = "List-Unsubscribe=One-Click";
export const unsubscribeMs = 15_000;

export type Unsubscribed = "asked" | "refused" | "unsafe" | "failed";
export type UnsubscribeOptions = { locked: () => boolean; lookup?: OutsideLookup; request?: OutsideRequest; ms?: number };

export async function unsubscribeOnce(oneClick: OneClick, options: UnsubscribeOptions): Promise<Unsubscribed> {
  const reply = await fetchOutside(oneClick.address, {
    most: 0,
    ms: options.ms ?? unsubscribeMs,
    accept: "*/*",
    locked: options.locked,
    lookup: options.lookup,
    request: options.request,
    post: { type: "application/x-www-form-urlencoded", body: unsubscribeWords },
    statusOnly: true,
  });
  if (reply.ok) return reply.status >= 200 && reply.status < 300 ? "asked" : "refused";
  if (reply.why === "redirect") return "refused";
  return reply.why === "unsafe" ? "unsafe" : "failed";
}
