import { isAuthorized } from "./token.js";

export type Caller = "hub" | "jarvis" | "login" | "wall" | "deckbuilder" | "location" | "board" | "gadget" | "none";

declare module "fastify" {
  interface FastifyRequest {
    caller: Caller;
  }
}

export function bearerCaller(bearer: string, tokens: { hub: string; jarvis?: string }): "hub" | "jarvis" | null {
  if (isAuthorized(bearer, tokens.hub)) return "hub";
  if (isAuthorized(bearer, tokens.jarvis ?? "")) return "jarvis";
  return null;
}

export function fromJarvis(caller: Caller): boolean {
  return caller === "hub" || caller === "jarvis";
}
