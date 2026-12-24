import type { GadgetKind } from "./gadgets.js";
import type { MoveRef } from "./moves.js";
import { shortcutButtons, shortcuts } from "./shortcut-defaults.js";

export type ButtonSet = { press?: MoveRef; hold?: MoveRef; turn?: MoveRef };
export type Buttons = Readonly<Record<string, ButtonSet>>;
export type KindDefaults = { buttons: Buttons; inMenu: Buttons };

export const padButtons = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "xbox", "ls", "rs", "share", "dpad-up", "dpad-down", "dpad-left", "dpad-right", "stick-up", "stick-down", "stick-left", "stick-right", "rstick-up", "rstick-down", "rstick-left", "rstick-right"] as const;

const pad: KindDefaults = {
  buttons: {
    "dpad-left": { press: { move: "previous-page" } },
    "stick-left": { press: { move: "previous-page" } },
    "dpad-right": { press: { move: "next-page" } },
    "stick-right": { press: { move: "next-page" } },
    "dpad-up": { press: { move: "menu-up" } },
    "stick-up": { press: { move: "menu-up" } },
    "dpad-down": { press: { move: "menu-down" } },
    "stick-down": { press: { move: "menu-down" } },
    a: { press: { move: "pick" } },
    b: { press: { move: "close" } },
    x: { press: { move: "tell-me-more" } },
    y: { press: { move: "home" } },
    menu: { press: { move: "menu" } },
    lb: { press: { move: "previous-tab" } },
    rb: { press: { move: "next-tab" } },
    rt: { press: { move: "talk" }, hold: { move: "talk" } },
  },
  inMenu: {
    "dpad-left": { press: { move: "menu-left" } },
    "stick-left": { press: { move: "menu-left" } },
    "dpad-right": { press: { move: "menu-right" } },
    "stick-right": { press: { move: "menu-right" } },
    b: { press: { move: "menu-close" } },
  },
};

export const controllerButtons = ["up", "down", "left", "right", "press", "a", "b", "x", "y"] as const;

const controller: KindDefaults = {
  buttons: {
    left: { press: { move: "previous-page" } },
    right: { press: { move: "next-page" } },
    up: { press: { move: "menu-up" } },
    down: { press: { move: "menu-down" } },
    press: { press: { move: "pick" } },
    a: { press: { move: "menu" } },
    b: { press: { move: "close" } },
    x: { press: { move: "tell-me-more" } },
    y: { press: { move: "home" }, hold: { move: "talk" } },
  },
  inMenu: {
    left: { press: { move: "menu-left" } },
    right: { press: { move: "menu-right" } },
    b: { press: { move: "menu-close" } },
  },
};

const bare: KindDefaults = { buttons: {}, inMenu: {} };

export const kindDefaults: Readonly<Record<GadgetKind, KindDefaults>> = { pad, controller, shortcuts, roombox: bare, filamentbox: bare, doorboard: bare, windowboard: bare, test: bare };
export const kindButtons: Readonly<Record<GadgetKind, readonly string[]>> = { pad: padButtons, controller: controllerButtons, shortcuts: shortcutButtons, roombox: [], filamentbox: [], doorboard: [], windowboard: [], test: [] };
