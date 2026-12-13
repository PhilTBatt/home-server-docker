import { join } from "node:path";
import type { Config } from "../../config.js";
import { sendToNtfy } from "../notify/notifier.js";
import { createExpiryChecker, createSentStore, type ExpiryChecker } from "./checker.js";
import { loadList } from "./list.js";

const expiryDir = "/expiry";

export type ExpiryHooks = { listProblem?: (message: string | null, problems?: number) => void; warn?: (message: string) => void };

export type ExpiryLog = { info: (line: string) => void; warn: (line: string) => void; error: (facts: { expiry: { problems: number } }, line: string) => void };

export const listProblemLine = "the expiry list has a problem: GET /expiry and the server doctor say what";

export function expiryLogOf(log: ExpiryLog): Required<ExpiryHooks> {
  return {
    listProblem: (message, problems = 1) => (message === null ? log.info("the expiry list can be read again") : log.error({ expiry: { problems } }, listProblemLine)),
    warn: (message) => log.warn(message),
  };
}

export function expiryCheckerFor(config: Pick<Config, "ntfyTopic">, log: ExpiryHooks = {}, dir = expiryDir): ExpiryChecker {
  return createExpiryChecker({
    load: () => loadList(join(dir, "items.json")),
    store: createSentStore(join(dir, "sent.json")),
    send: (notification) => sendToNtfy(config.ntfyTopic, notification),
    ...log,
  });
}
