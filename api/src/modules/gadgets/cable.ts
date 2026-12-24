import { gadgetIdPattern, type Gadget, type Gadgets } from "./gadgets.js";

export const cableKind = "controller";
export const passerKind = "pad";
export const cableLastsMs = 20_000;
export const notPassedOn = { error: "Only the pad service on the server passes on another gadget's presses, down its USB cable: any other gadget sends its own and leaves for out" };
export const cableUnknown = { error: "There's no controller with that id, so nothing was passed on" };
export const cableUnproven = { error: "What came down the cable isn't signed by that controller, so nothing was done" };
export const markPattern = /^[0-9a-f]{16}$/;
export const proofPattern = /^[0-9a-f]{64}$/;
export const mostWaitedMs = 1500;

export type Refusal = { code: number; body: { error: string } };
export type Lead = { for: string; mark?: string; proof?: string; waited: number };
export type SignedPress = { boot: string; n: number; ago: number; button: string; action: string; steps?: number };
export type Cable = {
  whose(sender: Gadget, id: unknown): Gadget | Refusal;
  pressed(sender: Gadget, lead: Lead, press: SignedPress): Gadget | Refusal;
  asked(sender: Gadget, query: Readonly<Record<string, unknown>>): Gadget | Refusal;
  names(sender: Gadget): string[];
  forget(id: string): void;
};

export function pressWords(mark: string, id: string, press: SignedPress): string {
  return ["press", mark, id, press.boot, press.n, press.ago, press.button, press.action, press.steps ?? ""].join("\n");
}

export function askWords(mark: string, id: string, have: string): string {
  return ["mine", mark, id, have].join("\n");
}

export function createCable(options: { on: boolean; off: { error: string }; gadgets: Pick<Gadgets, "find" | "proves">; now?: () => number }): Cable {
  const now = options.now ?? (() => Date.now());
  const heard = new Map<string, number>();
  const whose = (sender: Gadget, id: unknown): Gadget | Refusal => {
    if (sender.kind !== passerKind) return { code: 403, body: notPassedOn };
    if (!options.on) return { code: 404, body: options.off };
    const gadget = typeof id === "string" && gadgetIdPattern.test(id) ? options.gadgets.find(id) : null;
    return gadget === null || gadget.kind !== cableKind ? { code: 404, body: cableUnknown } : gadget;
  };
  const signed = (gadget: Gadget | Refusal, mark: unknown, proof: unknown, words: (mark: string, id: string) => string): Gadget | Refusal => {
    if ("code" in gadget) return gadget;
    if (typeof mark !== "string" || !markPattern.test(mark) || typeof proof !== "string" || !options.gadgets.proves(gadget.id, words(mark, gadget.id), proof)) return { code: 403, body: cableUnproven };
    heard.set(gadget.id, now());
    return gadget;
  };
  return {
    whose,
    pressed: (sender, lead, press) => signed(whose(sender, lead.for), lead.mark, lead.proof, (mark, id) => pressWords(mark, id, press)),
    asked: (sender, query) => signed(whose(sender, query.for), query.mark, query.proof, (mark, id) => askWords(mark, id, typeof query.have === "string" ? query.have : "")),
    names(sender) {
      if (sender.kind !== passerKind) return [];
      return [...heard].filter(([, at]) => now() - at < cableLastsMs).flatMap(([id]) => options.gadgets.find(id)?.name ?? []);
    },
    forget: (id) => void heard.delete(id),
  };
}
