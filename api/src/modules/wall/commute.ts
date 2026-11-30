import type { CommuteView } from "../commute/log.js";

export type CommutePage = { kind: "commute" } & CommuteView;

export function commutePage(view: CommuteView): CommutePage {
  return { kind: "commute", ...view };
}
