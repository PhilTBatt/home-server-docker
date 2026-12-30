import { beszelNeeds, binsNeeds, featureNeeds, forecastNeeds, kumaNeeds, leaveNudgeNeeds } from "../../built-in.js";
import type { Config } from "../../config.js";
import type { GeneralGroup, GeneralPage } from "./general.js";

type BuiltInPart = { id: string; name: string; there: (config: Config) => boolean; needs: readonly string[]; others?: readonly string[] };

export const waitingWhere = "Set it in the hub's settings file on the server, then restart the hub.";
export const waitingWhereMany = "Set each of them in the hub's settings file on the server, then restart the hub.";
export const waitingRight = "Put it right in the hub's settings file on the server, then restart the hub.";
export const waitingRightMany = "Put each of them right in the hub's settings file on the server, then restart the hub.";
export const waitingAlerts = "Switch on train alerts (TRAIN_ALERTS): the Switches page has it.";
export const waitingAlertsMore = "Switch on train alerts (TRAIN_ALERTS), and set the rest in the hub's settings file on the server, then restart the hub.";

const parts: readonly BuiltInPart[] = [
  { id: "waiting-phone", name: "reminders, watchers, phone alerts and Find my phone", there: (config) => config.features.reminders, needs: featureNeeds.reminders },
  { id: "waiting-wall", name: "the wall", there: (config) => config.features.wall, needs: featureNeeds.wall },
  { id: "waiting-trains", name: "train times", there: (config) => config.features.trains, needs: featureNeeds.trains },
  { id: "waiting-leave", name: "a buzz when it's time to leave", there: (config) => config.leave?.nudge === true, needs: ["TRAIN_ALERTS", ...leaveNudgeNeeds] },
  { id: "waiting-forecast", name: "the forecast and the night sky", there: (config) => config.forecast.on, needs: forecastNeeds },
  { id: "waiting-bins", name: "bin day", there: (config) => config.bins !== undefined, needs: binsNeeds },
  { id: "waiting-spotify", name: "Spotify", there: (config) => config.features.spotify, needs: featureNeeds.spotify },
  { id: "waiting-beszel", name: "the server's apps, heat and memory, from Beszel", there: (config) => config.beszel.on, needs: beszelNeeds, others: ["BESZEL_URL", "BESZEL_SYSTEM"] },
  { id: "waiting-kuma", name: "the monitors in Uptime Kuma", there: (config) => config.kuma.on, needs: kumaNeeds, others: ["KUMA_URL"] },
  { id: "waiting-heartbeat", name: "the heartbeat to Healthchecks.io", there: (config) => config.features.heartbeat, needs: featureNeeds.heartbeat },
];

function listed(names: readonly string[]): string {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function waitingGroup(config: Config): GeneralGroup | null {
  const rows = parts.filter((part) => !part.there(config)).map((part) => {
    const left = part.needs.filter((name) => (name === "TRAIN_ALERTS" ? !config.features.trainAlerts : config.settings?.missing?.includes(name) !== false));
    const wrong = [...part.needs, ...(part.others ?? [])].filter((name) => config.leftOff?.includes(name) === true);
    if (wrong.some((name) => !left.includes(name))) {
      const right = [...new Set([...left, ...wrong])];
      return { id: part.id, name: part.name, value: `Waiting for a usable ${listed(right)}`, set: false, where: right.length === 1 ? waitingRight : waitingRightMany, link: null };
    }
    const names = left.length === 0 ? part.needs : left;
    const where = names.includes("TRAIN_ALERTS") ? [waitingAlerts, waitingAlertsMore] : [waitingWhere, waitingWhereMany];
    return { id: part.id, name: part.name, value: `Waiting for ${listed(names)}`, set: false, where: where[names.length === 1 ? 0 : 1], link: null };
  });
  return rows.length === 0 ? null : { id: "waiting", name: "Waiting for a setting", about: "Built in, and off until the hub has what each one needs", rows };
}

export function withWaiting(page: GeneralPage, waiting: GeneralGroup | null): GeneralPage {
  return waiting === null ? page : { groups: [...page.groups, waiting] };
}
