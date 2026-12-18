import { binsNeeds, featureNeeds, forecastNeeds, leaveNudgeNeeds } from "../../built-in.js";
import type { Config } from "../../config.js";
import type { GeneralGroup, GeneralPage } from "./general.js";

type BuiltInPart = { id: string; name: string; there: (config: Config) => boolean; needs: readonly string[]; where?: string };

export const waitingWhere = "Off until it has its line in api/.env on the server.";
export const waitingWhereMany = "Off until each of them has its line in api/.env on the server.";

const parts: readonly BuiltInPart[] = [
  { id: "waiting-phone", name: "reminders, watchers, phone alerts and Find my phone", there: (config) => config.features.reminders, needs: featureNeeds.reminders },
  { id: "waiting-wall", name: "the wall", there: (config) => config.features.wall, needs: featureNeeds.wall },
  { id: "waiting-trains", name: "train times", there: (config) => config.features.trains, needs: featureNeeds.trains },
  { id: "waiting-leave", name: "a buzz when it's time to leave", there: (config) => config.leave?.nudge === true, needs: ["TRAIN_ALERTS", ...leaveNudgeNeeds], where: "Off until TRAIN_ALERTS is on and the other two have their lines, in api/.env on the server." },
  { id: "waiting-forecast", name: "the forecast and the night sky", there: (config) => config.forecast.on, needs: forecastNeeds },
  { id: "waiting-bins", name: "bin day", there: (config) => config.bins !== undefined, needs: binsNeeds },
  { id: "waiting-heartbeat", name: "the heartbeat to Healthchecks.io", there: (config) => config.features.heartbeat, needs: featureNeeds.heartbeat },
];

function listed(names: readonly string[]): string {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function waitingGroup(config: Config): GeneralGroup | null {
  const rows = parts.filter((part) => !part.there(config)).map((part) => ({ id: part.id, name: part.name, value: `Waiting for ${listed(part.needs)}`, set: false, where: part.where ?? (part.needs.length === 1 ? waitingWhere : waitingWhereMany), link: null }));
  return rows.length === 0 ? null : { id: "waiting", name: "Waiting for a setting", about: "Built in, and off until the hub has what each one needs", rows };
}

export function withWaiting(page: GeneralPage, waiting: GeneralGroup | null): GeneralPage {
  return waiting === null ? page : { groups: [...page.groups, waiting] };
}
