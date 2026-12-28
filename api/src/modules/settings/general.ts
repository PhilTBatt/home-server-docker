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
  { id: "thingiverse", name: "Thingiverse", settings: ["THINGIVERSE_TOKEN"] },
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

export const generalLinks = { switches: "switches.html", privacy: "/#privacy", routines: "/#jarvis/routines" } as const;

export const soundIds = ["voice", "alarm", "reminders"] as const;
export type SoundId = (typeof soundIds)[number];
export type GeneralVolumes = ({ state: "known"; ageMs: number; quiet: boolean; defaults: readonly string[] } & Record<SoundId, number>) | { state: "old" } | { state: "never" };

export type GeneralFacts = {
  switches: { on: number; off: number } | null;
  jarvis: { on: number; off: number } | null;
  his: Readonly<Record<string, string>> | null;
  volumes: GeneralVolumes | null;
  soon?: boolean;
  officeDays: readonly string[] | null;
  walk: number | "unused" | null;
  trainChange: number | null;
  tramChange: { minutes: number; given: boolean } | null;
  routines: { saved: number; most: number } | null;
  later: { waiting: number; most: number } | null;
  hiddenPages: number | null;
  privacy: boolean;
  keys: Readonly<Record<string, KeyState>>;
};

export function tramChangeOf(trams: { change: number } | undefined, timetable: { change: number; out: unknown } | undefined, given: boolean): { minutes: number; given: boolean } | null {
  const minutes = trams?.change ?? (timetable !== undefined && timetable.out !== null ? timetable.change : undefined);
  return minutes === undefined ? null : { minutes, given };
}

export function hiddenPagesOf(wall: boolean, modes: boolean, listed: number): number | null {
  return wall && modes ? listed : null;
}

export function walkOf(leave: { nudge: boolean; walk: number } | undefined, given: boolean): number | "unused" | null {
  if (leave?.nudge === true && leave.walk > 0) return leave.walk;
  return given ? "unused" : null;
}

export function trainChangeOf(trains: boolean, journey: { walk: number } | undefined): number | null {
  return trains && journey !== undefined ? journey.walk : null;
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

export function sentAgo(ageMs: number): string {
  const whole = Math.floor(ageMs / 60_000);
  return whole < 1 ? "sent just now" : `sent ${minutes(whole)} ago`;
}

export function volumeWords(volumes: Extract<GeneralVolumes, { state: "known" }>, id: SoundId): string {
  const level = volumes[id];
  const how = volumes.quiet && id !== "alarm" ? `${level} in quiet mode` : volumes.defaults.includes(id) ? `${level} (his default)` : String(level);
  return `${how}, ${sentAgo(volumes.ageMs)}`;
}

export const jarvisTellsEveryMs = 5 * 60_000;
export const jarvisFirstWaitMs = jarvisTellsEveryMs + 60_000;
export const jarvisTellsEvery = "every few minutes";

export function jarvisSoon(startedAt: number | undefined, at: number): boolean {
  return startedAt !== undefined && at >= startedAt && at - startedAt <= jarvisFirstWaitMs;
}

export const jarvisTellsWhen = "He does when he's running, while his switch for reading the hub (JARVIS_HUB_TOOLS) is on.";
export const volumesOld = "Not known: Jarvis last sent them over 15 minutes ago";
export const volumesNever = "Not known: Jarvis hasn't sent his volumes yet";
export const volumesSoon = `Waiting for Jarvis to send them: he does ${jarvisTellsEvery}`;
export const switchesSoon = "Waiting for Jarvis to send them";
export const switchesSoonWhere = `The hub has only just started. He sends them ${jarvisTellsEvery} while his switch for reading the hub (JARVIS_HUB_TOOLS) is on.`;

export function generalPage(facts: GeneralFacts): GeneralPage {
  const row = (id: string, name: string, value: string, set: boolean, where: string, link: string | null = null): GeneralRow => ({ id, name, value, set, where, link });
  const heard = "Kept by Jarvis, who doesn't tell the hub";
  const his = (key: string): "on" | "off" | "unknown" => (facts.his === null ? "unknown" : facts.his[key] === "on" ? "on" : "off");
  const told = his("JARVIS_VOLUMES_SHOWN") === "on" ? facts.volumes : null;
  const loud = (id: SoundId): { value: string; set: boolean } => (told === null ? { value: heard, set: true } : told.state === "known" ? { value: volumeWords(told, id), set: !told.defaults.includes(id) } : { value: told.state === "old" ? volumesOld : facts.soon === true ? volumesSoon : volumesNever, set: false });
  const sound = (id: SoundId, name: string, say: string): GeneralRow =>
    facts.his !== null
      ? row(id, `${name}: volume`, loud(id).value, loud(id).set, `Say "${say}", or ask "what's your volume" to hear it.`)
      : facts.soon === true
        ? row(id, `${name}: volume`, "Waiting for Jarvis to send his switches", false, switchesSoonWhere)
        : row(id, `${name}: volume`, "Jarvis hasn't told the hub his switches yet", false, jarvisTellsWhen);
  const officeSay = his("JARVIS_OFFICE_DAYS") === "on" ? ' For one day, tell Jarvis "I\'m going in tomorrow" or "I\'m working from home today".' : his("JARVIS_OFFICE_DAYS") === "off" ? " To tell Jarvis about one day, turn on his switch for it (JARVIS_OFFICE_DAYS) in his settings file, then restart him." : "";
  const laterSay = his("JARVIS_HUB_ACTIONS") === "on" ? 'Ask Jarvis, like "stop the music in 30 minutes".' : his("JARVIS_HUB_ACTIONS") === "off" ? "To ask Jarvis for one, turn on his switch for doing things on the hub (JARVIS_HUB_ACTIONS) in his settings file on the server, then restart him." : "Jarvis sets these when you ask him, while his switch for doing things on the hub (JARVIS_HUB_ACTIONS) is on.";
  const groups: GeneralGroup[] = [
    {
      id: "switches",
      name: "Switches",
      about: "What's on and what's off",
      rows: [
        facts.switches === null
          ? row("hub-switches", "the hub's switches", "The Switches page isn't there", false, "The hub couldn't read its own list of switches.")
          : row("hub-switches", "the hub's switches", `${facts.switches.on} on, ${facts.switches.off} off`, true, "Every one is on the Switches page, in categories.", generalLinks.switches),
        ...(facts.switches === null ? [] : [facts.jarvis === null ? (facts.soon === true ? row("jarvis-switches", "Jarvis's switches", switchesSoon, false, switchesSoonWhere) : row("jarvis-switches", "Jarvis's switches", "Jarvis hasn't told the hub his switches yet", false, jarvisTellsWhen)) : row("jarvis-switches", "Jarvis's switches", `${facts.jarvis.on} on, ${facts.jarvis.off} off`, true, "They're on the Switches page too, under the hub's.")]),
      ],
    },
    {
      id: "sound",
      name: "Sound",
      about: "How loud Jarvis is: his three volumes",
      rows: [sound("voice", "Jarvis's voice", "set your volume to 60"), sound("alarm", "the morning alarm", "alarm volume 40"), sound("reminders", "reminders and alerts", "set the reminders volume to 30")],
    },
    {
      id: "day",
      name: "Your day",
      about: "The days and minutes the hub plans around",
      rows: [
        facts.officeDays === null
          ? row("office-days", "office days", "Not set", false, "Set OFFICE_DAYS in the hub's settings file on the server, like tue,thu.")
          : row("office-days", "office days", listed(facts.officeDays.map((day) => dayNames[day] ?? day)), true, `Change OFFICE_DAYS in the hub's settings file on the server.${officeSay}`),
        facts.walk === null
          ? row("walk", "the walk from home to the station", "Not set", false, "Set LEAVE_WALK_MINUTES in the hub's settings file on the server, and LEAVE_TRAIN beside it.")
          : facts.walk === "unused"
            ? row("walk", "the walk from home to the station", "Not used", false, "LEAVE_WALK_MINUTES is set, but it only counts with LEAVE_TRAIN set beside it, in the hub's settings file on the server.")
            : row("walk", "the walk from home to the station", minutes(facts.walk), true, "Change LEAVE_WALK_MINUTES in the hub's settings file on the server. The hub says leave this long before your train is expected to go, plus any LEAVE_SPARE_MINUTES."),
        ...(facts.trainChange === null ? [] : [row("train-change", "the change between trains", minutes(facts.trainChange), true, "TRAINS_CHANGE_MINUTES in the hub's settings file, or TRAINS_HOME_CHANGE_MINUTES if set for the way home. Counted from the board's expected time in to the next train leaving; shorter shows as tight.")]),
        facts.tramChange === null
          ? row("tram-change", "from the train to the tram", "Not used", false, "Set TRAMS_CHANGE_MINUTES in the hub's settings file on the server, once TRAMS or TRAM_TIMETABLE is on with your stops.")
          : facts.tramChange.given
            ? row("tram-change", "from the train to the tram", minutes(facts.tramChange.minutes), true, "Change TRAMS_CHANGE_MINUTES in the hub's settings file. Counted from when the board expects the train in, not from when you're off it, so allow for a slow arrival as well as the walk.")
            : row("tram-change", "from the train to the tram", `${minutes(facts.tramChange.minutes)} (not set)`, false, "The hub's usual number. For your own, set TRAMS_CHANGE_MINUTES in its settings file: it counts from when the board expects the train in, so cover a slow arrival and the walk."),
      ],
    },
    {
      id: "does",
      name: "Things Jarvis does for you",
      about: "What's saved for him to do",
      rows: [
        facts.routines === null ? row("routines", "routines", "The hub has no routines", false, "The hub couldn't read them.") : row("routines", "routines", `${facts.routines.saved} saved, of ${facts.routines.most} at most`, facts.routines.saved > 0, "On Jarvis's page in the app, at Routines, or ask him to make one.", generalLinks.routines),
        facts.later === null ? row("later", "set for later", "Doing things later is switched off", false, "Set REMINDERS_LATER to on in the hub's settings file on the server, with NTFY_TOPIC set for reminders.") : row("later", "set for later", `${facts.later.waiting} waiting, of ${facts.later.most} at most`, facts.later.waiting > 0, laterSay),
      ],
    },
    {
      id: "guest",
      name: "Hidden in guest mode",
      about: "What a guest can't open",
      rows: [
        facts.hiddenPages === null
          ? row("hidden-pages", "wall pages marked private", "The hub has no wall yet", false, "It's there once WALL_TOKEN is set in the hub's settings file on the server.")
          : row("hidden-pages", "wall pages marked private", facts.hiddenPages === 0 ? "None" : counted(facts.hiddenPages, "page", "pages"), facts.hiddenPages > 0, "Change WALL_PRIVATE_PAGES in the hub's settings file on the server. A few pages add themselves when they're switched on. It counts the names listed, whether or not each page is on."),
      ],
    },
    {
      id: "privacy",
      name: "Privacy and keys",
      about: "What the hub knows, and which outside services have a key. A key itself is never shown",
      rows: [
        facts.privacy ? row("knows", "what the hub knows about me", "On the app's Security page", true, "It lists everything the hub keeps about you.", generalLinks.privacy) : row("knows", "what the hub knows about me", "Switched off", false, "Set PRIVACY to on in the hub's settings file on the server."),
        ...keyRows.map((key) => {
          const state = facts.keys[key.id] ?? "unset";
          const lines = `${listed(key.settings)} in the hub's settings file on the server`;
          return row(`key-${key.id}`, `a key for ${key.name}`, state === "set" ? "Set" : state === "part" ? "Half set" : "Not set", state === "set", state === "part" ? `It needs both: ${lines}.` : state === "unset" ? `Set ${lines}.` : `${lines}.`);
        }),
      ],
    },
  ];
  return { groups };
}

export function generalNames(facts: Omit<GeneralFacts, "switches" | "jarvis" | "his" | "volumes" | "soon">): { id: string; name: string; about: string }[] {
  return generalPage({ ...facts, switches: null, jarvis: null, his: null, volumes: null })
    .groups.filter((group) => group.id !== "switches")
    .flatMap((group) => group.rows.map((row) => ({ id: row.id, name: row.name, about: group.name })));
}
