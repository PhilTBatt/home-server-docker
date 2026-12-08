export type KeyState = "set" | "part" | "unset";
export type KeyRow = { id: string; name: string; settings: readonly string[] };

export const keyRows: readonly KeyRow[] = [
  { id: "rail", name: "train times", settings: ["RAIL_DATA_KEY"] },
  { id: "arrivals", name: "train arrivals", settings: ["RAIL_ARRIVALS_KEY"] },
  { id: "disruptions", name: "the train disruptions feed", settings: ["DISRUPTIONS_KEY"] },
  { id: "rtt", name: "Realtime Trains", settings: ["RTT_TOKEN"] },
  { id: "tfgm", name: "trams", settings: ["TFGM_KEY"] },
  { id: "planes", name: "planes overhead", settings: ["PLANES_KEY"] },
  { id: "metoffice", name: "the Met Office forecast", settings: ["METOFFICE_API_KEY"] },
  { id: "ebay", name: "eBay", settings: ["EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET"] },
  { id: "github", name: "GitHub", settings: ["GITHUB_TOKEN"] },
  { id: "github-catch-up", name: "GitHub, for where was I", settings: ["CATCH_UP_GITHUB_TOKEN"] },
  { id: "github-projects", name: "GitHub, for projects", settings: ["PROJECTS_GITHUB_TOKEN"] },
  { id: "google", name: "the Google sign-in", settings: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] },
  { id: "youtube", name: "YouTube", settings: ["YOUTUBE_API_KEY"] },
  { id: "spotify", name: "the Spotify sign-in", settings: ["SPOTIFY_CLIENT_ID"] },
  { id: "steam", name: "Steam", settings: ["STEAM_API_KEY"] },
  { id: "xbox", name: "Xbox", settings: ["XBOX_API_KEY"] },
  { id: "football", name: "football scores", settings: ["FOOTBALL_KEY"] },
  { id: "tailscale", name: "Tailscale", settings: ["TAILSCALE_CLIENT_ID", "TAILSCALE_CLIENT_SECRET"] },
  { id: "ntfy", name: "phone alerts", settings: ["NTFY_TOPIC"] },
  { id: "healthchecks", name: "the heartbeat", settings: ["HEALTHCHECK_URL"] },
];

export function keysOf(env: Record<string, string | undefined>): Record<string, KeyState> {
  const states: Record<string, KeyState> = {};
  for (const row of keyRows) {
    const have = row.settings.filter((name) => (env[name] ?? "").trim() !== "").length;
    states[row.id] = have === 0 ? "unset" : have === row.settings.length ? "set" : "part";
  }
  return states;
}

export type GeneralRow = { id: string; name: string; value: string; set: boolean; where: string; link: string | null };
export type GeneralGroup = { id: string; name: string; about: string; rows: GeneralRow[] };
export type GeneralPage = { groups: GeneralGroup[] };

export const generalLinks = { switches: "switches.html", privacy: "/#server", hub: "/" } as const;

export type GeneralFacts = {
  switches: { on: number; off: number } | null;
  jarvis: { on: number; off: number } | null;
  volumes: "on" | "off" | "unknown";
  officeDays: readonly string[] | null;
  walk: number | null;
  tramChange: number | null;
  routines: { saved: number; most: number } | null;
  later: { waiting: number; most: number } | null;
  hiddenPages: number | null;
  privacy: boolean;
  keys: Readonly<Record<string, KeyState>>;
};

export function walkOf(leave: { nudge: boolean; walk: number } | undefined): number | null {
  return leave?.nudge === true && leave.walk > 0 ? leave.walk : null;
}

export function laterWaiting(reminders: readonly { kind: string; firedAt: unknown }[]): number {
  return reminders.filter((one) => one.kind === "ask" && one.firedAt === null).length;
}

const dayNames: Record<string, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

function listed(words: readonly string[]): string {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function minutes(count: number): string {
  return counted(count, "minute", "minutes");
}

export function generalPage(facts: GeneralFacts): GeneralPage {
  const row = (id: string, name: string, value: string, set: boolean, where: string, link: string | null = null): GeneralRow => ({ id, name, value, set, where, link });
  const heard = "Kept by Jarvis, who doesn't tell the hub";
  const sound = (id: string, name: string, say: string): GeneralRow =>
    facts.volumes === "on"
      ? row(id, name, heard, true, `Say "${say}", or ask "what's your volume" to hear it.`)
      : facts.volumes === "off"
        ? row(id, name, "One volume for everything he says", false, "The JARVIS_VOLUME line in jarvis/.env. A volume for each kind needs JARVIS_VOLUMES on there.")
        : row(id, name, "Jarvis hasn't told the hub his switches yet", false, "He does when he's running with JARVIS_WALL on.");
  const groups: GeneralGroup[] = [
    {
      id: "switches",
      name: "Switches",
      about: "What's on and what's off",
      rows: [
        facts.switches === null
          ? row("hub-switches", "the hub's switches", "The Switches page is switched off", false, "SETTINGS=on in api/.env on the server.")
          : row("hub-switches", "the hub's switches", `${facts.switches.on} on, ${facts.switches.off} off`, true, "Every one is on the Switches page, in categories.", generalLinks.switches),
        ...(facts.switches === null ? [] : [facts.jarvis === null ? row("jarvis-switches", "Jarvis's switches", "Jarvis hasn't told the hub his switches yet", false, "He does when he's running with JARVIS_WALL on.") : row("jarvis-switches", "Jarvis's switches", `${facts.jarvis.on} on, ${facts.jarvis.off} off`, true, "They're on the Switches page too, under the hub's.")]),
      ],
    },
    {
      id: "sound",
      name: "Sound",
      about: "How loud Jarvis is",
      rows: [sound("voice", "Jarvis's voice", "set your volume to 60"), sound("alarm", "the morning alarm", "alarm volume 40"), sound("reminders", "reminders and alerts", "set the reminders volume to 30")],
    },
    {
      id: "day",
      name: "Your day",
      about: "The days and minutes the hub plans around",
      rows: [
        facts.officeDays === null
          ? row("office-days", "office days", "Not set", false, "The OFFICE_DAYS line in api/.env on the server, like tue,thu.")
          : row("office-days", "office days", listed(facts.officeDays.map((day) => dayNames[day] ?? day)), true, 'The OFFICE_DAYS line in api/.env on the server. For one day, tell Jarvis "I\'m going in tomorrow" or "I\'m working from home today".'),
        facts.walk === null ? row("walk", "the walk to the station", "Not set", false, "The LEAVE_WALK_MINUTES line in api/.env, with LEAVE_NUDGE on.") : row("walk", "the walk to the station", minutes(facts.walk), true, "The LEAVE_WALK_MINUTES line in api/.env on the server."),
        facts.tramChange === null ? row("tram-change", "from the train to the tram", "Not set", false, "The TRAMS_CHANGE_MINUTES line in api/.env, with TRAMS or TRAM_TIMETABLE on.") : row("tram-change", "from the train to the tram", minutes(facts.tramChange), true, "The TRAMS_CHANGE_MINUTES line in api/.env on the server."),
      ],
    },
    {
      id: "does",
      name: "Things Jarvis does for you",
      about: "What's saved for him to do",
      rows: [
        facts.routines === null ? row("routines", "routines", "Routines are switched off", false, "ROUTINES=on in api/.env on the server.") : row("routines", "routines", `${facts.routines.saved} saved, of ${facts.routines.most} at most`, facts.routines.saved > 0, "The Routines card on the hub page, or ask Jarvis to make one.", generalLinks.hub),
        facts.later === null ? row("later", "set for later", "Doing things later is switched off", false, "REMINDERS_LATER=on in api/.env, with REMINDERS on.") : row("later", "set for later", `${facts.later.waiting} waiting, of ${facts.later.most} at most`, facts.later.waiting > 0, 'Ask Jarvis, like "stop the music in 30 minutes".'),
      ],
    },
    {
      id: "guest",
      name: "Hidden in guest mode",
      about: "What a guest can't open",
      rows: [
        facts.hiddenPages === null
          ? row("hidden-pages", "wall pages", "Guest mode needs MODES and WALL on", false, "Both are switches in api/.env on the server.")
          : row("hidden-pages", "wall pages", facts.hiddenPages === 0 ? "None" : counted(facts.hiddenPages, "page", "pages"), facts.hiddenPages > 0, "The WALL_PRIVATE_PAGES line in api/.env on the server. A few pages add themselves when they're switched on."),
      ],
    },
    {
      id: "privacy",
      name: "Privacy and keys",
      about: "What the hub knows, and which outside services have a key. A key itself is never shown",
      rows: [
        facts.privacy ? row("knows", "what the hub knows about me", "On the hub page's Server tab", true, "It lists everything the hub keeps about you.", generalLinks.privacy) : row("knows", "what the hub knows about me", "Switched off", false, "PRIVACY=on in api/.env on the server."),
        ...keyRows.map((key) => {
          const state = facts.keys[key.id] ?? "unset";
          const lines = `${listed(key.settings)} in api/.env on the server`;
          return row(`key-${key.id}`, `a key for ${key.name}`, state === "set" ? "Set" : state === "part" ? "Half set" : "Not set", state === "set", state === "part" ? `It needs both: ${lines}.` : `${lines}.`);
        }),
      ],
    },
  ];
  return { groups };
}
