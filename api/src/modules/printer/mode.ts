import { capabilities, type Capability } from "./commands.js";

export type Standing = "works" | "refused" | "unknown";
export type CapabilityView = { state: Standing; why: string | null };
export type ModeView = Record<Capability, CapabilityView>;
export type Outcome = "ok" | "refused" | "unsure" | "unanswered";

export const needsDeveloper = "The printer only takes this in LAN Only with Developer Mode";
export const mayNeedDeveloper = "The printer said no without saying why: it may only take this in LAN Only with Developer Mode";
export const unsureMs = 60_000;
export const badAccessCode = "The printer refused the hub's access code";
export const harmlessProbes: Partial<Record<Capability, string>> = {
  light: "the light's own state sent again",
  speed: "the speed it's already at, sent again while it prints, and only when asked",
};
export const neverProbedWith = ["pause", "resume", "stop", "project_file"] as const;

export type Mode = {
  view(): ModeView;
  of(capability: Capability): CapabilityView;
  reset(): void;
  watching(): void;
  loginRefused(): void;
  commandResult(capability: Capability, outcome: Outcome, at?: number): void;
  uploadResult(accepted: boolean): void;
  lapse(at: number): void;
  retry(): boolean;
};

export function createMode(): Mode {
  const standing = new Map<Capability, CapabilityView>();
  const until = new Map<Capability, number>();

  function reset(): void {
    until.clear();
    for (const capability of capabilities) standing.set(capability, { state: "unknown", why: null });
  }

  function set(capability: Capability, state: Standing, why: string | null): void {
    until.delete(capability);
    standing.set(capability, { state, why });
  }

  reset();
  return {
    view: () => Object.fromEntries(capabilities.map((capability) => [capability, { ...standing.get(capability)! }])) as ModeView,
    of: (capability) => ({ ...standing.get(capability)! }),
    reset,
    watching: () => set("watch", "works", null),
    loginRefused: () => set("watch", "refused", badAccessCode),
    commandResult(capability, outcome, at) {
      if (capability === "watch" || outcome === "unanswered") return;
      if (outcome === "unsure") {
        if (standing.get(capability)?.state === "refused" && !until.has(capability)) return;
        set(capability, "refused", mayNeedDeveloper);
        if (at !== undefined) until.set(capability, at + unsureMs);
        return;
      }
      set(capability, outcome === "ok" ? "works" : "refused", outcome === "ok" ? null : needsDeveloper);
    },
    uploadResult(accepted) {
      if (!accepted) set("start", "refused", needsDeveloper);
    },
    lapse(at) {
      for (const [capability, end] of [...until]) if (at >= end) set(capability, "unknown", null);
    },
    retry() {
      let any = false;
      for (const capability of capabilities) {
        if (capability === "watch" || standing.get(capability)?.state !== "refused") continue;
        set(capability, "unknown", null);
        any = true;
      }
      return any;
    },
  };
}
