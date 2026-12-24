import type { ButtonSet, KindDefaults } from "./defaults.js";

export const keypadLegend = ["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"] as const;
const spelt: Readonly<Record<string, string>> = { "*": "star", "#": "hash" };
export const keyOf = (legend: string): string => `key-${spelt[legend] ?? legend.toLowerCase()}`;
export const keypadButtons: readonly string[] = keypadLegend.map(keyOf);
export const dialButtons = ["dial-1", "dial-2"] as const;
export const shortcutButtons: readonly string[] = [...keypadButtons, ...dialButtons];
export const shortcutLegends: Readonly<Record<string, string>> = { ...Object.fromEntries(keypadLegend.map((legend) => [keyOf(legend), legend])), "dial-1": "Dial 1", "dial-2": "Dial 2" };
export const timerMinutes = 10;

const keys: Readonly<Record<(typeof keypadLegend)[number], ButtonSet>> = {
  "1": { press: { move: "open-page", with: "daymap" } },
  "2": { press: { move: "open-page", with: "calendar" } },
  "3": { press: { move: "open-page", with: "weather" } },
  A: { press: { move: "scene", with: "gaming" } },
  "4": { press: { move: "open-page", with: "train" } },
  "5": { press: { move: "open-page", with: "music" } },
  "6": { press: { move: "open-page", with: "printer" } },
  B: { press: { move: "scene", with: "film" } },
  "7": { press: { move: "music-previous" } },
  "8": { press: { move: "music-play-pause" } },
  "9": { press: { move: "music-next" } },
  C: { press: { move: "scene", with: "bed" } },
  "*": { press: { move: "close" } },
  "0": { press: { move: "home" } },
  "#": { press: { move: "tell-me-more" } },
  D: { press: { move: "timer", with: timerMinutes } },
};

export const shortcuts: KindDefaults = {
  buttons: {
    ...Object.fromEntries(keypadLegend.map((legend) => [keyOf(legend), keys[legend]])),
    "dial-1": { turn: { move: "lights-dim" }, press: { move: "lights-switch" } },
    "dial-2": { turn: { move: "music-volume" }, press: { move: "music-play-pause" } },
  },
  inMenu: {},
};
