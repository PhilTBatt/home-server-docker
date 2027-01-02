export const openPages: Readonly<Record<string, readonly string[]>> = {
  home: [],
  media: ["watch", "listen", "downloads"],
  wall: ["wand", "trackpad", "screens"],
  more: [],
  travel: ["now", "boards", "plan", "stats"],
  lists: ["reminders", "countdowns", "lists", "watching"],
  calendar: ["calendar", "email"],
  weather: [],
  bins: [],
  deliveries: [],
  jarvis: ["say", "inbox", "routines", "claude"],
  day: ["map", "timeline", "play", "year"],
  deals: ["hunt", "best", "type", "searches", "worth"],
  projects: ["making", "list", "cards", "catch-up"],
  parts: [],
  workshop: ["make", "print", "models", "filament", "log"],
  studios: [],
  circuits: [],
  pc: [],
  forge: [],
  robots: [],
  explainer: [],
  gadgetstudio: [],
  benchcam: [],
  flights: [],
  benchlight: [],
  drive: [],
  room: ["lights", "door", "sensors", "build"],
  gadgets: [],
  health: [],
  house: ["devices", "explorer", "map", "room"],
  security: [],
  privacy: [],
  updates: [],
  settings: [],
  uses: [],
};

export const openPageNames: Readonly<Record<string, string>> = { home: "Home", media: "Watch and play", wall: "Wall", more: "Server", travel: "Travel", lists: "Lists", calendar: "Calendar & mail", weather: "Weather", bins: "Bins", deliveries: "Deliveries", jarvis: "Jarvis", day: "Your day", deals: "Deals", projects: "Projects", parts: "Parts drawer", workshop: "Workshop", studios: "Studios", circuits: "Circuit studio", pc: "PC studio", forge: "Design studio", robots: "Robotics studio", explainer: "Explainers", gadgetstudio: "Gadget studio", benchcam: "Build with Jarvis", flights: "Flight tracker", benchlight: "Bench light", drive: "Drive mode", room: "House", gadgets: "Gadgets", health: "Health", house: "Around the house", security: "Security", privacy: "What the hub knows about me", updates: "Updates", settings: "Settings", uses: "What I use" };

export const openTiles = ["status", "health", "train", "reminders", "calendar", "weather", "bins", "inbox", "deliveries", "countdowns", "email", "say", "today", "travel", "lists", "jarvis", "day"] as const;

export const openSheets = ["menu-sheet", "board-sheet", "countdowns-sheet", "phrase-sheet", "deal-sheet", "explain-sheet", "deckbuilder-edit", "notebook-sheet", "parts-sheet", "pick-sheet", "read-sheet", "routines-sheet", "mode-sheet", "note-dialog", "find-sheet", "speed-sheet", "recent-sheet", "scene-sheet", "printer-sheet", "model-sheet", "modellib-sheet", "sensors-sheet", "gadgets-sheet", "printer-timing-sheet", "upkeep-sheet", "filament-sheet", "worklog-sheet", "printer-past-sheet", "design-sheet", "pieces-sheet", "making-sheet", "addto-sheet", "email-sheet", "trainmap-sheet", "spotify-sheet", "nunchuk-sheet"] as const;

export const openCards = [
  "ring", "morning-card", "mode", "train-card", "reminders-card", "lists-section", "here-card", "board-card", "calendar-card", "mail-card", "deliveries-card", "daymap-card", "today-card", "playtime-card", "commute-card", "wrapped-card", "projector-card", "tvs-card", "cast-card", "phrases-card", "routines-card", "changes-card", "bins-card", "countdowns-card", "needs-card", "inbox-card", "shared-card", "trackpad-card", "nunchuk-card", "deckbuilder-card", "txc-card", "jny-card", "tsh-card", "lpl-card", "canvas-card", "parts-card", "spotify-card", "downloads-card", "lib-card", "library-card", "wand-card", "health-card",
  "lockdown-card", "doctor-card", "explain-card", "alerts-card", "status-card", "backup-card", "wifi-card", "speed-card", "home-devices", "home-explorer", "house-map", "room-twin-card", "expiry", "catch-up", "pair-screen", "devices", "image-updates", "privacy", "switches-card", "deals-hunt", "deals-ideas", "deals", "deals-types", "deals-watching", "deals-worth", "watchers", "projects-card", "uses-card",
  "cantdo-card", "patches-card", "faults-card",
  "printlist-card",
  "lights-card", "sensors-card",
  "wake-card",
  "scenes-card",
  "door-card",
  "printer-card",
  "models-card",
  "modellib-card",
  "guide-card",
  "upkeep-card",
  "filament-card",
  "worklog-card",
  "make-card",
  "studios-card",
  "making-card",
  "gadgets-card",
] as const;

export const movedOpens: Readonly<Record<string, string>> = { notebook: "workshop/log" };

export const goneOpens: readonly string[] = ["again:nfc-card"];

export const openPlaces: readonly string[] = [...Object.entries(openPages).flatMap(([page, views]) => [page, ...views.map((view) => `${page}/${view}`)]), ...openTiles.map((tile) => `tile:${tile}`)];
export const openIds: ReadonlySet<string> = new Set([...openPlaces, ...openSheets.map((sheet) => `sheet:${sheet}`), ...openCards.map((card) => `again:${card}`), ...goneOpens]);
