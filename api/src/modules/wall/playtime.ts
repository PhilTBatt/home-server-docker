import type { PlayTimeView } from "../playtime/log.js";

export type PlayTimePage = { kind: "playtime" } & PlayTimeView;

export function playTimePage(view: PlayTimeView): PlayTimePage {
  return { kind: "playtime", ...view };
}
