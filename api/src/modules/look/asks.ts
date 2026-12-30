export type AskTab = "ask" | "doit" | "findout" | "makeme";
export type HisNeed = "tools" | "actions" | "web" | "canvas" | "pages" | "ideas";
export type HubNeed = "lights" | "spotify" | "reminders" | "printer" | "restart" | "tvs" | "commute" | "calendar" | "lists" | "design" | "parts" | "backup" | "canvas" | "pages";
export type AskLine = { id: string; tab: AskTab; head: string; says: string; by: string | null; claude: string | null; tools: readonly string[]; his: readonly HisNeed[]; hub: readonly HubNeed[]; guests?: "too" | "only" };
export type ShowTile = { id: string; head: string; says: string; thing: ShowThing; page: string; tab?: string };
export type ShowThing = "outside" | "city" | "print" | "train" | "week" | "moon" | "films" | "game" | "record";
export type AskNames = { light: string | null; tv: string | null; app: string | null; station?: string | null };

const code = (id: string, tab: AskTab, head: string, says: string, by: string, more: Partial<AskLine> = {}): AskLine => ({ id, tab, head, says, by, claude: null, tools: [], his: [], hub: [], ...more });
const claude = (id: string, tab: AskTab, head: string, says: string, why: string, more: Partial<AskLine> = {}): AskLine => ({ id, tab, head, says, by: null, claude: why, tools: [], his: [], hub: [], ...more });

export const askLines: readonly AskLine[] = [
  code("film-lights", "doit", "Lights", "Film lights, please", "room-scene", { hub: ["lights"], guests: "too" }),
  code("the-time", "doit", "The time", "What’s the time?", "time", { guests: "only" }),
  code("the-date", "doit", "The date", "What’s the date?", "date", { guests: "only" }),
  claude("quiet-music", "doit", "Music", "Play something quiet", "he picks what to play and asks a yes", { tools: ["get_spotify_search", "spotify_play"], his: ["tools", "actions"], hub: ["spotify"] }),
  claude("remind-me", "doit", "Reminders", "Remind me at nine to lock up", "he reads the time out of the sentence", { tools: ["set_reminder"], his: ["tools", "actions"], hub: ["reminders"] }),
  claude("pause-print", "doit", "Printer", "Pause the print", "stopping the printer needs his yes", { tools: ["pause_print"], his: ["tools", "actions"], hub: ["printer"] }),
  code("hows-the-print", "doit", "Printer", "How’s the print?", "printer-status", { hub: ["printer"] }),
  claude("restart-app", "doit", "Server", "Restart {app}", "a restart needs his yes", { tools: ["restart_apps"], his: ["tools", "actions"], hub: ["restart"] }),
  code("server-check", "doit", "Server", "How’s the server?", "server-check"),
  code("wall-on-tv", "doit", "Telly", "Put the wall on the {tv} TV", "tv-open", { hub: ["tvs"] }),
  code("milk", "doit", "Shopping", "Add milk to the shopping list", "list-add", { hub: ["lists"] }),
  code("find-phone", "doit", "Your phone", "Find my phone", "find-phone"),
  code("a-mode", "doit", "Modes", "Gaming mode", "gaming"),
  code("a-note", "doit", "Notes", "Note this: the lid needs longer screws", "note"),
  claude("heat-pump", "findout", "How it works", "How does a heat pump work?", "any question that isn’t a set phrase", { guests: "too" }),
  claude("which-longer", "findout", "Settle it", "Which is longer, a bus or a whale?", "any question that isn’t a set phrase", { guests: "too" }),
  claude("last-backup", "findout", "Your things", "When did I last back up?", "he reads the backup’s own record", { tools: ["get_backup"], his: ["tools"], hub: ["backup"] }),
  code("my-train", "findout", "Trains", "When’s my train?", "trains"),
  claude("my-parts", "findout", "Parts", "What can I make from my parts?", "he reads the parts drawer and thinks about it", { tools: ["get_parts"], his: ["tools", "ideas"], hub: ["parts"] }),
  claude("resistors", "findout", "Learn", "Teach me about resistors", "any question that isn’t a set phrase", { guests: "too" }),
  code("giraffes", "findout", "Look it up", "Look up how tall giraffes are", "look-up", { his: ["web"], guests: "too" }),
  code("quiz", "findout", "Quiz", "Quiz me on trains", "quiz"),
  code("missed", "findout", "Catch up", "What did I miss?", "what-did-i-miss"),
  claude("garden-page", "makeme", "A page", "Make me a page about the garden", "he has Claude Code write it", { tools: ["make_wall_page"], his: ["tools", "canvas", "pages"] }),
  claude("delays-chart", "makeme", "A chart", "Chart my train delays", "he reads the commute and draws a card", { tools: ["get_commute", "show_on_wall"], his: ["tools", "canvas"], hub: ["commute"] }),
  claude("bike-gears", "makeme", "A picture", "Show me how a bike’s gears work", "he draws it as steps on a card", { tools: ["show_on_wall"], his: ["tools", "canvas"] }),
  claude("packing", "makeme", "A list", "Start a packing list with my charger on it", "a new list is started by adding to it", { tools: ["add_to_list"], his: ["tools", "actions"], hub: ["lists"] }),
  claude("saturday", "makeme", "A plan", "Plan my Saturday", "he reads the calendar and the weather", { tools: ["get_calendar", "show_on_wall"], his: ["tools", "canvas"], hub: ["calendar"] }),
  code("cable-clip", "makeme", "A part", "Design me a cable clip", "design-new", { hub: ["design"] }),
];

export const askTops: readonly AskLine[] = [
  code("light-down", "doit", "", "Turn the {light} down", "lights-level", { hub: ["lights"], guests: "too" }),
];

export const stationAsks = {
  from: claude("trains-from", "findout", "Trains", "Trains from {station}", "he works out which station is meant and reads its board", { tools: ["get_station_board"], his: ["tools"] }),
  show: claude("station-board", "ask", "Trains", "Show me the board at {station}", "he works out which station is meant and puts its board up", { tools: ["show_station_board"], his: ["tools"] }),
} as const;

export const showTiles: readonly ShowTile[] = [
  { id: "weather", head: "The weather", says: "show me the weather", thing: "outside", page: "weather" },
  { id: "city", head: "The city", says: "show me the server", thing: "city", page: "server" },
  { id: "print", head: "The print", says: "show me the print", thing: "print", page: "printer" },
  { id: "trains", head: "My trains", says: "show me my trains", thing: "train", page: "train" },
  { id: "week", head: "What’s on", says: "show my calendar", thing: "week", page: "calendar" },
  { id: "sky", head: "The sky", says: "show me the stars", thing: "moon", page: "sky" },
  { id: "films", head: "The library", says: "show me the library", thing: "films", page: "library" },
  { id: "music", head: "What’s playing", says: "show me the music", thing: "record", page: "music" },
];

export const switchesTaken: readonly string[] = ["PROJECTOR"];
export const mostTiles = 6;
export const mostSaid = 48;

export function said(words: string): string {
  return `“${words.charAt(0).toUpperCase()}${words.slice(1)}”`;
}

export function filled(words: string, names: AskNames): string | null {
  const whole = words.replace(/\{(light|tv|app|station)\}/g, (_, name: keyof AskNames) => names[name] ?? "{}");
  return whole.includes("{}") || whole.length > mostSaid ? null : whole;
}

const lightEnds = /\b(?:lights?|lamps?|bulbs?|strips?|leds?)$/;
const notALight = /\b(?:printer|tv|projector|traffic|party|fairy|are|is|was|were|did|do|does|why|what|which|who|when|how|can|could|should|would|will|have|has|if|not|keep|leave|left|it|them|i|you|we|and|or)\b/;

export function lightToSay(names: readonly string[]): string {
  return names.find((name) => lightEnds.test(name) && !notALight.test(name) && name.split(" ").length <= 4 && name.length <= 20) ?? "lights";
}

export type AskCan = { told: ReadonlySet<string> | null; his: ReadonlySet<HisNeed> | null; hub: ReadonlySet<HubNeed>; names: AskNames; guest: boolean };

export function works(line: AskLine, can: AskCan): boolean {
  if (can.guest ? line.guests === undefined : line.guests === "only") return false;
  if (!line.hub.every((need) => can.hub.has(need))) return false;
  if (filled(line.says, can.names) === null) return false;
  if (can.told === null || can.his === null) return true;
  const his = can.his;
  return line.his.every((need) => his.has(need)) && (line.by === null || can.told.has(line.by));
}

export function linesFor(tab: AskTab, can: AskCan): { id: string; head: string; say: string }[] {
  const heads = new Set<string>();
  const found: { id: string; head: string; say: string }[] = [];
  for (const line of askLines) {
    if (line.tab !== tab || heads.has(line.head) || !works(line, can)) continue;
    heads.add(line.head);
    found.push({ id: line.id, head: line.head, say: filled(line.says, can.names) as string });
  }
  return found.slice(0, mostTiles);
}

export function topFor(tab: AskTab, can: AskCan): { id: string; say: string } | null {
  const line = askTops.find((one) => one.tab === tab && works(one, can));
  return line === undefined ? null : { id: line.id, say: filled(line.says, can.names) as string };
}

export function wordsOf(id: string, can: AskCan): string | null {
  const line = [...askLines, ...askTops].find((one) => one.id === id);
  return line === undefined || can.told === null || can.his === null || !works(line, can) ? null : (filled(line.says, can.names)?.replaceAll("’", "'") ?? null);
}
