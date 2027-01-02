// @ts-check

/**
 * @typedef {Record<string, unknown>} Flags
 * @typedef {"home" | "day" | "travel" | "room" | "media" | "workshop" | "more" | "jarvis" | "settings"} TabId
 * @typedef {{ id: string, name: string, cards: string[] }} View
 * @typedef {"tab" | "day" | "room" | "workshop" | "studios" | "more" | "settings" | "security"} Place
 * @typedef {{ id: string, tab: TabId, place: Place, name: string, about: string, icon: string, tone: string, views: View[], file?: string, needs?: string, holds?: true }} Page
 * @typedef {{ page: string, view: string | null }} Route
 * @typedef {"" | "tall" | "wide"} Shape
 * @typedef {{ id: string, name: string, cards: string[], page: string, view: string | null, tone: string, shape: Shape }} Tile
 */

const always = () => true;

/** @type {Record<string, (on: Flags) => boolean>} */
export const cardRules = {
  "ring": always,
  "morning-card": (on) => on.morning === true,
  "mode": (on) => on.modes === true,
  "train-card": (on) => on.trains === true,
  "reminders-card": (on) => on.reminders === true,
  "lists-section": (on) => on.lists === true,
  "here-card": (on) => on.forecastHere === true,
  "board-card": (on) => on.stationBoards === true,
  "calendar-card": (on) => on.calendar === true,
  "mail-card": (on) => on.mail === true,
  "deliveries-card": (on) => on.deliveries === true,
  "daymap-card": (on) => on.dayMap === true,
  "today-card": (on) => on.events === true,
  "playtime-card": (on) => on.playTime === true,
  "commute-card": (on) => on.commute === true,
  "wrapped-card": (on) => on.wrapped === true,
  "projector-card": (on) => on.projector === true && on.tvsOnly !== true,
  "tvs-card": (on) => on.tvs === true,
  "cast-card": (on) => on.cast === true,
  "phrases-card": (on) => on.phrases === true,
  "routines-card": (on) => on.routines === true,
  "changes-card": (on) => on.talk === true,
  "bins-card": (on) => on.bins === true,
  "countdowns-card": (on) => on.countdowns === true,
  "needs-card": (on) => on.wall === true,
  "inbox-card": (on) => on.phoneInbox === true,
  "cantdo-card": (on) => on.phoneInbox === true,
  "patches-card": always,
  "shared-card": (on) => on.shared === true,
  "trackpad-card": (on) => on.trackpad === true,
  "nunchuk-card": (on) => on.driveMode === true,
  "deckbuilder-card": (on) => on.deckbuilder === true,
  "txc-card": (on) => on.trainExplorer === true,
  "jny-card": (on) => on.trainJourneys === true,
  "tsh-card": (on) => on.trainShare === true,
  "lpl-card": (on) => on.leavePlan === true,
  "canvas-card": (on) => on.canvas === true,
  "parts-card": (on) => on.parts === true,
  "spotify-card": (on) => on.spotify === true,
  "downloads-card": always,
  "lib-card": (on) => on.library === true,
  "library-card": always,
  "wand-card": (on) => on.wand === true || ![on.trackpad, on.tvs, on.projector, on.cast, on.wall].includes(true),
  "health-card": always,
  "lockdown-card": always,
  "doctor-card": always,
  "faults-card": (on) => on.faultReports === true,
  "speed-card": always,
  "explain-card": (on) => on.explain === true,
  "alerts-card": always,
  "status-card": always,
  "backup-card": always,
  "wifi-card": always,
  "home-devices": (on) => on.devices === true,
  "home-explorer": (on) => on.explorer === true,
  "house-map": (on) => on.houseMap === true,
  "room-twin-card": (on) => on.roomTwin === true,
  "expiry": (on) => on.expiryAlerts === true,
  "catch-up": (on) => on.catchUp === true,
  "pair-screen": (on) => on.wall === true,
  "devices": (on) => on.loginSessions === true,
  "image-updates": (on) => on.imageUpdates === true,
  "privacy": (on) => on.privacy === true,
  "switches-card": always,
  "deals-hunt": (on) => on.deals === true,
  "deals-ideas": (on) => on.deals === true,
  "deals": (on) => on.deals === true,
  "deals-types": (on) => on.deals === true,
  "deals-watching": (on) => on.deals === true,
  "deals-worth": (on) => on.dealsPage === true,
  "watchers": (on) => on.watchers === true,
  "projects-card": (on) => on.projects === true,
  "making-card": always,
  "uses-card": always,
  "printlist-card": always,
  "lights-card": (on) => on.lights === true,
  "wake-card": (on) => on.lights === true,
  "scenes-card": (on) => on.scenes === true,
  "door-card": (on) => on.door === true,
  "printer-card": (on) => on.printer === true,
  "models-card": (on) => on.models === true,
  "modellib-card": always,
  "sensors-card": (on) => on.sensors === true,
  "guide-card": always,
  "gadgets-card": always,
  "upkeep-card": (on) => on.printer === true,
  "filament-card": (on) => on.printer === true,
  "worklog-card": always,
  "make-card": always,
  "studios-card": always,
};

export const guestCards = [
  "inbox-card", "shared-card", "changes-card", "lists-section", "bins-card", "deliveries-card", "here-card", "daymap-card", "wrapped-card", "routines-card", "projects-card", "home-devices", "home-explorer", "house-map", "privacy", "canvas-card", "uses-card",
  "cantdo-card", "patches-card", "sensors-card", "faults-card",
  "printlist-card",
  "wake-card",
  "scenes-card",
  "printer-card",
  "models-card",
  "modellib-card",
  "filament-card",
  "worklog-card",
  "make-card",
  "studios-card",
  "making-card",
  "mail-card",
  "gadgets-card",
  "lib-card",
  "today-card",
  "playtime-card",
  "expiry",
  "catch-up",
];

/**
 * @param {Flags} on
 * @returns {string[]}
 */
export function guestCardsOn(on) {
  return guestCards.filter((card) => card !== "mail-card" || on.emailReader === true);
}

/** @type {Page[]} */
export const pages = [
  { id: "home", tab: "home", place: "tab", name: "Home", about: "", icon: "", tone: "", views: [{ id: "all", name: "Home", cards: ["ring", "morning-card", "mode"] }] },
  { id: "media", tab: "media", place: "tab", name: "Watch and play", about: "", icon: "", tone: "", views: [{ id: "watch", name: "Watch", cards: ["lib-card", "library-card"] }, { id: "listen", name: "Listen", cards: ["spotify-card"] }, { id: "downloads", name: "Downloads", cards: ["downloads-card"] }] },
  { id: "wall", tab: "room", place: "room", name: "Wall", about: "The wand, the trackpad and the screens", icon: "pad", tone: "blue", views: [{ id: "wand", name: "Wand", cards: ["wand-card"] }, { id: "trackpad", name: "Trackpad", cards: ["trackpad-card", "nunchuk-card"] }, { id: "screens", name: "Screens", cards: ["tvs-card", "projector-card", "cast-card", "pair-screen"] }] },
  { id: "more", tab: "more", place: "tab", name: "Server", about: "", icon: "", tone: "", holds: true, views: [{ id: "all", name: "Server", cards: ["health-card"] }] },
  { id: "travel", tab: "travel", place: "tab", name: "Travel", about: "The next train, boards and plans", icon: "train", tone: "blue", views: [{ id: "now", name: "Now", cards: ["train-card", "tsh-card"] }, { id: "boards", name: "Boards", cards: ["board-card"] }, { id: "plan", name: "Plan", cards: ["txc-card", "jny-card", "lpl-card"] }, { id: "stats", name: "Stats", cards: ["commute-card"] }] },
  { id: "lists", tab: "day", place: "day", name: "Lists", about: "Reminders and more", icon: "bell", tone: "yellow", views: [{ id: "reminders", name: "Reminders", cards: ["reminders-card"] }, { id: "countdowns", name: "Countdowns", cards: ["countdowns-card"] }, { id: "lists", name: "Lists", cards: ["lists-section"] }, { id: "watching", name: "Watching", cards: ["watchers"] }] },
  { id: "calendar", tab: "day", place: "day", name: "Calendar & mail", about: "Your day, from Google", icon: "calendar", tone: "accent", views: [{ id: "calendar", name: "Calendar", cards: ["calendar-card"] }, { id: "email", name: "Email", cards: ["mail-card"] }] },
  { id: "weather", tab: "day", place: "day", name: "Weather", about: "Where you are", icon: "cloud", tone: "blue", views: [{ id: "all", name: "Weather", cards: ["here-card"] }] },
  { id: "bins", tab: "day", place: "day", name: "Bins", about: "Which bins, and when", icon: "bin", tone: "mint", views: [{ id: "all", name: "Bins", cards: ["bins-card"] }] },
  { id: "deliveries", tab: "day", place: "day", name: "Deliveries", about: "What's on its way", icon: "parcel", tone: "mint", views: [{ id: "all", name: "Deliveries", cards: ["deliveries-card"] }] },
  { id: "jarvis", tab: "jarvis", place: "tab", name: "Jarvis", about: "What he's sent, and what to say", icon: "mic", tone: "purple", views: [{ id: "say", name: "Say", cards: ["phrases-card"] }, { id: "inbox", name: "Inbox", cards: ["needs-card", "patches-card", "changes-card", "inbox-card", "shared-card", "cantdo-card"] }, { id: "routines", name: "Routines", cards: ["routines-card"] }, { id: "claude", name: "Claude", cards: ["canvas-card"] }] },
  { id: "day", tab: "day", place: "tab", name: "Your day", about: "Where you've been, and what happened", icon: "clock", tone: "yellow", holds: true, views: [{ id: "map", name: "Map", cards: ["daymap-card"] }, { id: "timeline", name: "Timeline", cards: ["today-card"] }, { id: "play", name: "Play time", cards: ["playtime-card"] }, { id: "year", name: "Year", cards: ["wrapped-card"] }] },
  { id: "deals", tab: "room", place: "room", name: "Deals", about: "What's cheap now", icon: "tag", tone: "warm", views: [{ id: "hunt", name: "Hunt", cards: ["deals-hunt", "deals-ideas"] }, { id: "best", name: "Best", cards: ["deals"] }, { id: "type", name: "Types", cards: ["deals-types"] }, { id: "searches", name: "Searches", cards: ["deals-watching"] }, { id: "worth", name: "Worth", cards: ["deals-worth"] }] },
  { id: "studios", tab: "workshop", place: "workshop", name: "Studios", about: "Circuits, parts, robots, PCs, gadgets, films", icon: "wrench", tone: "warm", holds: true, views: [{ id: "all", name: "Studios", cards: ["studios-card"] }] },
  { id: "projects", tab: "workshop", place: "workshop", name: "Projects", about: "What you're building", icon: "folder", tone: "accent", views: [{ id: "making", name: "Making", cards: ["making-card"] }, { id: "list", name: "Code", cards: ["projects-card"] }, { id: "cards", name: "Card game", cards: ["deckbuilder-card"] }, { id: "catch-up", name: "Where was I?", cards: ["catch-up"] }] },
  { id: "parts", tab: "workshop", place: "workshop", name: "Parts drawer", about: "What you've got in", icon: "chip", tone: "blue", views: [{ id: "all", name: "Parts drawer", cards: ["parts-card"] }] },
  { id: "workshop", tab: "workshop", place: "tab", name: "Workshop", about: "Everything you make with", icon: "wrench", tone: "warm", holds: true, views: [{ id: "make", name: "Make", cards: ["make-card"] }, { id: "print", name: "Print", cards: ["printlist-card", "printer-card"] }, { id: "models", name: "Models", cards: ["modellib-card", "models-card"] }, { id: "filament", name: "Filament", cards: ["filament-card", "upkeep-card"] }, { id: "log", name: "Log", cards: ["worklog-card"] }] },
  { id: "circuits", tab: "workshop", place: "studios", name: "Circuit studio", about: "Build circuits, run them, learn them", icon: "bolt", tone: "yellow", views: [], file: "circuits.html" },
  { id: "forge", tab: "workshop", place: "studios", name: "Design studio", about: "Design parts and machines, check they print, take things apart", icon: "cube", tone: "mint", views: [], file: "forge.html" },
  { id: "robots", tab: "workshop", place: "studios", name: "Robotics studio", about: "Build a robot, watch it learn to walk, make it for real", icon: "bolt", tone: "accent", views: [], file: "robots.html" },
  { id: "pc", tab: "workshop", place: "studios", name: "PC studio", about: "Plan a PC, check it fits, learn to build it", icon: "chip", tone: "accent", views: [], file: "pc.html" },
  { id: "gadgetstudio", tab: "workshop", place: "studios", name: "Gadget studio", about: "Cases to fit your parts", icon: "chip", tone: "yellow", views: [], file: "gadget.html" },
  { id: "explainer", tab: "workshop", place: "studios", name: "Explainers", about: "Films of how things work", icon: "film", tone: "purple", views: [], file: "explainer.html" },
  { id: "drive", tab: "workshop", place: "workshop", name: "Drive mode", about: "See through the robot, and drive it", icon: "pad", tone: "blue", views: [], file: "drive.html" },
  { id: "benchcam", tab: "workshop", place: "workshop", name: "Build with Jarvis", about: "A step at a time, with your phone watching the board", icon: "mic", tone: "purple", views: [], file: "benchcam.html" },
  { id: "benchlight", tab: "workshop", place: "workshop", name: "Bench light", about: "A projector lights up the hole you want", icon: "bulb", tone: "mint", views: [], file: "bench-light.html", needs: "benchCamera" },
  { id: "flights", tab: "workshop", place: "workshop", name: "Flight tracker", about: "How far, how fast and how it flew, from a video", icon: "plane", tone: "accent", views: [], file: "flight.html" },
  { id: "room", tab: "room", place: "tab", name: "House", about: "Lights, scenes, the door, sensors and build walk-throughs", icon: "bulb", tone: "warm", holds: true, views: [{ id: "lights", name: "Lights", cards: ["lights-card", "wake-card", "scenes-card"] }, { id: "door", name: "Door", cards: ["door-card"] }, { id: "sensors", name: "Sensors", cards: ["sensors-card"] }, { id: "build", name: "Build", cards: ["guide-card"] }] },
  { id: "gadgets", tab: "room", place: "room", name: "Gadgets", about: "Game pads, your own gadgets and sensor boards", icon: "pad", tone: "purple", views: [{ id: "all", name: "Gadgets", cards: ["gadgets-card"] }] },
  { id: "health", tab: "more", place: "more", name: "Health", about: "The doctor, alerts, backups, Wi-Fi", icon: "pulse", tone: "warm", views: [{ id: "all", name: "Health", cards: ["doctor-card", "explain-card", "alerts-card", "status-card", "backup-card", "wifi-card", "faults-card", "speed-card"] }] },
  { id: "house", tab: "room", place: "room", name: "Around the house", about: "What's on the network", icon: "network", tone: "mint", views: [{ id: "devices", name: "Devices", cards: ["home-devices"] }, { id: "explorer", name: "Out there", cards: ["home-explorer"] }, { id: "map", name: "House map", cards: ["house-map"] }, { id: "room", name: "3D room", cards: ["room-twin-card"] }] },
  { id: "security", tab: "more", place: "more", name: "Security", about: "Lockdown, and who's logged in", icon: "shield", tone: "blue", holds: true, views: [{ id: "all", name: "Security", cards: ["lockdown-card", "devices", "expiry"] }] },
  { id: "privacy", tab: "more", place: "security", name: "What the hub knows about me", about: "Everything it keeps, and how to forget it", icon: "eye", tone: "purple", views: [{ id: "all", name: "What the hub knows about me", cards: ["privacy"] }] },
  { id: "updates", tab: "more", place: "more", name: "Updates", about: "Newer versions of what's running", icon: "refresh", tone: "accent", views: [{ id: "all", name: "Updates", cards: ["image-updates"] }] },
  { id: "settings", tab: "settings", place: "tab", name: "Settings", about: "What's switched on, and logging out", icon: "toggle", tone: "muted", holds: true, views: [{ id: "all", name: "Settings", cards: ["switches-card"] }] },
  { id: "uses", tab: "settings", place: "settings", name: "What I use", about: "Most opened to never, on the phone and the wall", icon: "bars", tone: "accent", views: [{ id: "all", name: "What I use", cards: ["uses-card"] }] },
];

/** @type {Tile[]} */
export const tiles = [
  { id: "train", name: "Next train", cards: ["train-card"], page: "travel", view: "now", tone: "blue", shape: "tall" },
  { id: "reminders", name: "Reminders", cards: ["reminders-card"], page: "lists", view: "reminders", tone: "yellow", shape: "" },
  { id: "calendar", name: "Calendar", cards: ["calendar-card"], page: "calendar", view: "calendar", tone: "accent", shape: "" },
  { id: "weather", name: "Weather", cards: ["here-card"], page: "weather", view: "all", tone: "blue", shape: "" },
  { id: "bins", name: "Bins", cards: ["bins-card"], page: "bins", view: "all", tone: "mint", shape: "" },
  { id: "inbox", name: "From Jarvis", cards: ["inbox-card"], page: "jarvis", view: "inbox", tone: "purple", shape: "wide" },
  { id: "deliveries", name: "Deliveries", cards: ["deliveries-card"], page: "deliveries", view: "all", tone: "mint", shape: "" },
  { id: "countdowns", name: "Countdowns", cards: ["countdowns-card"], page: "lists", view: "countdowns", tone: "yellow", shape: "" },
  { id: "email", name: "Email", cards: ["mail-card"], page: "calendar", view: "email", tone: "accent", shape: "" },
  { id: "say", name: "Say to Jarvis", cards: ["phrases-card"], page: "jarvis", view: "say", tone: "purple", shape: "" },
  { id: "today", name: "Your day", cards: ["today-card", "playtime-card"], page: "day", view: "timeline", tone: "accent", shape: "wide" },
];

/** @type {TabId[]} */
export const tabIds = ["home", "day", "travel", "room", "media", "workshop", "more", "jarvis", "settings"];

/** @type {Record<string, string>} */
export const movedHashes = { server: "more", wand: "wall", deck: "wall", notebook: "workshop/log" };

export const sheets = ["menu-sheet", "board-sheet", "countdowns-sheet", "phrase-sheet", "deal-sheet", "explain-sheet", "deckbuilder-edit", "notebook-sheet", "parts-sheet", "pick-sheet", "read-sheet", "routines-sheet", "mode-sheet", "note-dialog", "find-sheet", "speed-sheet", "recent-sheet", "scene-sheet", "printer-sheet", "model-sheet", "modellib-sheet", "sensors-sheet", "gadgets-sheet", "printer-timing-sheet", "upkeep-sheet", "filament-sheet", "worklog-sheet", "printer-past-sheet", "design-sheet", "pieces-sheet", "making-sheet", "addto-sheet", "email-sheet", "trainmap-sheet", "spotify-sheet", "nunchuk-sheet"];

export const tilesBefore = ["travel", "lists", "jarvis", "day"];

/** @type {string[]} */
export const openIds = [
  ...pages.flatMap((page) => [page.id, ...(page.views.length < 2 ? [] : page.views.map((view) => `${page.id}/${view.id}`))]),
  ...["status", "health", ...tiles.map((tile) => tile.id), ...tilesBefore].map((tile) => `tile:${tile}`),
  ...sheets.map((sheet) => `sheet:${sheet}`),
  ...Object.keys(cardRules).map((card) => `again:${card}`),
];

/**
 * @param {string} id
 * @returns {Page | null}
 */
export function pageOf(id) {
  return pages.find((page) => page.id === id) ?? null;
}

/**
 * @param {string} id
 * @returns {Page[]}
 */
export function inside(id) {
  return pageOf(id)?.holds === true ? pages.filter((page) => page.place === id) : [];
}

/**
 * @param {Page} page
 * @returns {string[]}
 */
export function wayTo(page) {
  const over = pageOf(page.place);
  return over?.holds !== true ? [page.tab] : isTab(over.id) ? [over.id] : [...wayTo(over), over.id];
}

/**
 * @param {string} id
 * @returns {id is TabId}
 */
export function isTab(id) {
  return /** @type {string[]} */ (tabIds).includes(id);
}

/**
 * @param {string} id
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {boolean}
 */
export function cardOn(id, on, gone = new Set()) {
  return !gone.has(id) && cardRules[id]?.(on) === true;
}

/**
 * @param {Page} page
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {View[]}
 */
export function viewsOn(page, on, gone) {
  return page.views.filter((view) => view.cards.some((card) => cardOn(card, on, gone)));
}

/**
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {Page[]}
 */
export function sectionsOn(on, gone) {
  return pages.filter((page) => !isTab(page.id) && pageOn(page, on, gone));
}

/**
 * @param {Page} page
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {boolean}
 */
export function pageOn(page, on, gone) {
  if (page.needs !== undefined && on[page.needs] !== true) return false;
  return isTab(page.id) || page.file !== undefined || viewsOn(page, on, gone).length > 0 || inside(page.id).some((inner) => inner.file === undefined && pageOn(inner, on, gone));
}

/**
 * @param {Tile[]} given
 * @returns {Tile[]}
 */
export function laidOut(given) {
  const waiting = [...given];
  /** @type {Tile[]} */
  const placed = [];
  let half = false;
  /** @param {number} many */
  const small = (many) => {
    for (let count = 0; count < many; count++) placed.push(...waiting.splice(waiting.findIndex((one) => one.shape === ""), 1));
  };
  const stretch = () => {
    const last = placed.pop();
    if (last !== undefined) placed.push({ ...last, shape: "wide" });
  };
  const fill = () => {
    if (!half) return;
    if (waiting.some((one) => one.shape === "")) small(1);
    else stretch();
    half = false;
  };
  for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
    if (next.shape === "") {
      placed.push(next);
      half = !half;
      continue;
    }
    fill();
    const beside = waiting.filter((one) => one.shape === "").length >= 2;
    placed.push(next.shape === "tall" && !beside ? { ...next, shape: "wide" } : next);
    if (next.shape === "tall" && beside) small(2);
  }
  fill();
  return placed;
}

/**
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @param {readonly string[]} [but]
 * @returns {Tile[]}
 */
export function tilesOn(on, gone, but = []) {
  const live = tiles.filter((tile) => !but.includes(tile.id) && cardOn(tile.cards[0], on, gone));
  return laidOut(live);
}

/**
 * @param {string} hash
 * @returns {Route}
 */
export function routeFrom(hash) {
  const [asked, view] = hash.replace(/^#/, "").split("/");
  const [first, second = view] = (Object.hasOwn(movedHashes, asked) ? movedHashes[asked] : asked).split("/");
  const page = pageOf(first);
  if (page === null) return { page: "home", view: null };
  return { page: page.id, view: page.views.find((view) => view.id === second)?.id ?? null };
}

/**
 * @param {Route} route
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {Route}
 */
export function settled(route, on, gone) {
  const page = pageOf(route.page);
  if (page === null) return { page: "home", view: null };
  const views = viewsOn(page, on, gone);
  if (!pageOn(page, on, gone)) return { page: page.tab, view: null };
  const view = views.find((one) => one.id === route.view) ?? views[0];
  return { page: page.id, view: view?.id ?? null };
}

/**
 * @param {Route} route
 * @param {Flags} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {string}
 */
export function hashOf(route, on, gone) {
  const page = pageOf(route.page);
  if (page === null) return "";
  const first = viewsOn(page, on, gone)[0]?.id ?? null;
  if (route.view === null || route.view === first) return page.id === "home" ? "" : `#${page.id}`;
  return `#${page.id}/${route.view}`;
}
