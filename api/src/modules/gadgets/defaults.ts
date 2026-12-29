import type { GadgetKind } from "./gadgets.js";
import type { MoveRef } from "./moves.js";
import { shortcutButtons, shortcuts } from "./shortcut-defaults.js";

export type ButtonSet = { press?: MoveRef; hold?: MoveRef; turn?: MoveRef };
export type Buttons = Readonly<Record<string, ButtonSet>>;
export type KindDefaults = { buttons: Buttons; inMenu: Buttons };

export const padButtons = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "xbox", "ls", "rs", "share", "dpad-up", "dpad-down", "dpad-left", "dpad-right", "stick-up", "stick-down", "stick-left", "stick-right", "rstick-up", "rstick-down", "rstick-left", "rstick-right"] as const;

const steer: Buttons = {
  "dpad-up": { press: { move: "menu-up" } },
  "stick-up": { press: { move: "menu-up" } },
  "dpad-down": { press: { move: "menu-down" } },
  "stick-down": { press: { move: "menu-down" } },
  "dpad-left": { press: { move: "menu-left" } },
  "stick-left": { press: { move: "menu-left" } },
  "dpad-right": { press: { move: "menu-right" } },
  "stick-right": { press: { move: "menu-right" } },
  a: { press: { move: "pick" } },
  b: { press: { move: "close" }, hold: { move: "home" } },
};

const pad: KindDefaults = {
  buttons: {
    ...steer,
    x: { press: { move: "tell-me-more" } },
    y: { press: { move: "all-of-it" } },
    menu: { press: { move: "menu" } },
    view: { press: { move: "what-buttons-do" } },
    xbox: { press: { move: "home" } },
    lb: { press: { move: "previous-tab" } },
    rb: { press: { move: "next-tab" } },
    lt: { press: { move: "stop-talking" } },
    rt: { press: { move: "talk" }, hold: { move: "talk" } },
    "rstick-left": { press: { move: "previous-page" } },
    "rstick-right": { press: { move: "next-page" } },
  },
  inMenu: { ...steer, b: { press: { move: "menu-close" }, hold: { move: "home" } } },
};

export const controllerButtons = ["up", "down", "left", "right", "press", "a", "b", "x", "y"] as const;

const steerSmall: Buttons = {
  left: { press: { move: "menu-left" } },
  right: { press: { move: "menu-right" } },
  up: { press: { move: "menu-up" } },
  down: { press: { move: "menu-down" } },
  press: { press: { move: "pick" } },
  b: { press: { move: "close" }, hold: { move: "home" } },
};

const controller: KindDefaults = {
  buttons: {
    ...steerSmall,
    a: { press: { move: "menu" } },
    x: { press: { move: "tell-me-more" } },
    y: { press: { move: "all-of-it" }, hold: { move: "talk" } },
  },
  inMenu: { ...steerSmall, b: { press: { move: "menu-close" }, hold: { move: "home" } } },
};

export const clipButtons = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "xbox", "ls", "rs", "share", "dpad-up", "dpad-down", "dpad-left", "dpad-right"] as const;

const steerClip: Buttons = {
  "dpad-up": { press: { move: "menu-up" } },
  "dpad-down": { press: { move: "menu-down" } },
  "dpad-left": { press: { move: "menu-left" } },
  "dpad-right": { press: { move: "menu-right" } },
  a: { press: { move: "pick" } },
  b: { press: { move: "close" } },
};

const clipon: KindDefaults = {
  buttons: {
    ...steerClip,
    x: { press: { move: "menu" } },
    y: { press: { move: "home" } },
    menu: { press: { move: "menu" } },
    view: { press: { move: "what-buttons-do" } },
    lb: { press: { move: "previous-tab" } },
    rb: { press: { move: "next-tab" } },
  },
  inMenu: { ...steerClip, b: { press: { move: "menu-close" } } },
};

export const phoneButtons = ["b1", "b2", "b3", "b4", "b5", "b6"] as const;

const oldphone: KindDefaults = {
  buttons: {
    b1: { press: { move: "lights-switch" } },
    b2: { press: { move: "music-play-pause" } },
    b3: { press: { move: "music-next" } },
    b4: { press: { move: "timer", with: 10 } },
    b5: { press: { move: "home" } },
    b6: { press: { move: "mute" } },
  },
  inMenu: {},
};

const bare: KindDefaults = { buttons: {}, inMenu: {} };

export const kindDefaults: Readonly<Record<GadgetKind, KindDefaults>> = { pad, controller, shortcuts, roombox: bare, filamentbox: bare, doorboard: bare, windowboard: bare, test: bare, robot: bare, nunchuk: bare, camera: bare, handheld: bare, face: bare, littlescreen: bare, clipon, oldphone };
export const kindButtons: Readonly<Record<GadgetKind, readonly string[]>> = { pad: padButtons, controller: controllerButtons, shortcuts: shortcutButtons, roombox: [], filamentbox: [], doorboard: [], windowboard: [], test: [], robot: [], nunchuk: [], camera: [], handheld: [], face: [], littlescreen: [], clipon: clipButtons, oldphone: phoneButtons };
