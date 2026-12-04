import { shareViews, type ShareView } from "./link.js";

export type TrainShareSettings = { view: ShareView };

export function readTrainShare(env: Record<string, string | undefined>, explorerOn: boolean): { settings: TrainShareSettings | null; notAllowed: string[] } {
  const notAllowed: string[] = [];
  const text = env.TRAIN_SHARE ?? "";
  if (text !== "" && text !== "on" && text !== "off") notAllowed.push("TRAIN_SHARE (off or on)");
  const viewText = env.TRAIN_SHARE_VIEW ?? "";
  const view = viewText === "" ? "detailed" : (shareViews as readonly string[]).includes(viewText) ? (viewText as ShareView) : null;
  if (view === null) notAllowed.push("TRAIN_SHARE_VIEW (detailed or simple: which of Realtime Trains' pages the link opens)");
  if (text !== "on") return { settings: null, notAllowed };
  if (!explorerOn) notAllowed.push("TRAIN_SHARE (on needs TRAIN_EXPLORER=on too)");
  if (notAllowed.length > 0 || view === null) return { settings: null, notAllowed };
  return { settings: { view }, notAllowed };
}
