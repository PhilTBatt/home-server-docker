import { pretendWiz } from "../lights/stand-in.js";
import type { WizAsk } from "../lights/wiz.js";
import type { LabSettings } from "./settings.js";

export function labWiz(settings: LabSettings | undefined): WizAsk | undefined {
  return settings === undefined ? undefined : pretendWiz().ask;
}
