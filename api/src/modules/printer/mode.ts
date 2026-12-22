import { capabilities, type Capability } from "./commands.js";

export type Standing = "works" | "refused" | "unknown";
export type CapabilityView = { state: Standing; why: string | null };
export type ModeView = Record<Capability, CapabilityView>;
export type Outcome = "ok" | "refused" | "unanswered";

export const needsDeveloper = "The printer only takes this in LAN Only with Developer Mode";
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
  commandResult(capability: Capability, outcome: Outcome): void;
  uploadResult(accepted: boolean): void;
};

export function createMode(): Mode {
  const standing = new Map<Capability, CapabilityView>();

  function reset(): void {
    for (const capability of capabilities) standing.set(capability, { state: "unknown", why: null });
  }

  function set(capability: Capability, state: Standing, why: string | null): void {
    standing.set(capability, { state, why });
  }

  reset();
  return {
    view: () => Object.fromEntries(capabilities.map((capability) => [capability, { ...standing.get(capability)! }])) as ModeView,
    of: (capability) => ({ ...standing.get(capability)! }),
    reset,
    watching: () => set("watch", "works", null),
    loginRefused: () => set("watch", "refused", badAccessCode),
    commandResult(capability, outcome) {
      if (capability === "watch" || outcome === "unanswered") return;
      set(capability, outcome === "ok" ? "works" : "refused", outcome === "ok" ? null : needsDeveloper);
    },
    uploadResult(accepted) {
      if (!accepted) set("start", "refused", needsDeveloper);
    },
  };
}
