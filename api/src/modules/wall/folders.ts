import { wallFolders, type WallFolder } from "./pages.js";
import type { MapTile, PageMap } from "./page-map.js";

export type Home = { folder: string; section: string };
export type FolderTile = { id: string; title: string; say: string | null; count: number; sections: { name: string; say: string | null; count: number }[] };
export type FolderMap = Omit<PageMap, "pages"> & { pages: (MapTile & { section: string })[]; folders: FolderTile[]; open: string | null };
export type FolderPick = { open(folder: string, opens: number): void; shut(): void; opened(opens: number): string | null; hold(opens: () => number): (() => void) | null };

export const folderIds: readonly string[] = wallFolders.map((folder) => folder.id);
export const guessedHome: Home = { folder: "folderhouse", section: "Extras" };

export const guessWords: Readonly<Record<string, readonly string[]>> = {
  "folderday Trains": ["train", "trains", "rail", "tram", "trams", "station", "commute", "journey", "departures", "travel"],
  "folderday Weather": ["weather", "forecast", "rain", "sky", "stars", "sun", "wind"],
  "folderday Plans": ["calendar", "plan", "plans", "reminder", "reminders", "week", "tomorrow", "diary", "goodnight", "today"],
  "folderday Mail": ["mail", "email", "inbox", "letters"],
  "folderday Me": ["me", "my", "year", "notebook", "project", "projects", "playtime", "habits", "goals"],
  "folderday Fun": ["music", "party", "song", "songs", "playlist", "fun", "quiz", "game", "games", "dinosaur", "dinosaurs"],
  "folderserver Health": ["server", "health", "memory", "cpu", "disk", "container", "containers", "uptime", "alerts", "diagnostics"],
  "folderserver Security": ["security", "backup", "backups", "password", "passwords", "login", "logins", "connections", "accounts"],
  "folderserver Code": ["code", "github", "test", "tests", "commit", "commits", "repo", "repos", "build", "builds"],
  "folderjarvis Jarvis": ["jarvis", "brain", "voice", "assistant", "modes"],
  "folderhouse Devices": ["phone", "wifi", "network", "device", "devices", "laptop"],
  "folderhouse House": ["house", "room", "rooms", "home", "kitchen", "garden", "circuit", "circuits", "parts"],
  "folderhouse Media": ["film", "films", "movie", "movies", "show", "shows", "tv", "watch", "media", "library"],
  "folderhouse Extras": ["football", "deal", "deals", "price", "prices", "shopping"],
  "foldersettings Switches": ["switch", "switches", "settings", "volume", "volumes", "routine", "routines"],
};

export function isFolderId(value: unknown): value is string {
  return typeof value === "string" && folderIds.includes(value);
}

export function folderSay(folder: WallFolder): string[] {
  return [...folder.say, ...folder.sections.flatMap((section) => section.say)];
}

export function folderPages(): { id: string; title: string; say: string[] }[] {
  return wallFolders.map((folder) => ({ id: folder.id, title: folder.title, say: folderSay(folder) }));
}

export function homeOf(id: string): Home | null {
  for (const folder of wallFolders) for (const section of folder.sections) if (section.ids.includes(id)) return { folder: folder.id, section: section.name };
  return null;
}

export function isHome(folder: unknown, section?: unknown): boolean {
  const found = wallFolders.find((one) => one.id === folder);
  return found !== undefined && (section === undefined || found.sections.some((one) => one.name === section));
}

export function guessHome(...texts: readonly string[]): Home {
  const words = texts.join(" ").toLowerCase().split(/[^a-z]+/).filter((word) => word !== "");
  let best: Home = guessedHome;
  let most = 0;
  for (const [key, list] of Object.entries(guessWords)) {
    const count = words.filter((word) => list.includes(word)).length;
    if (count > most) {
      const [folder, ...section] = key.split(" ");
      best = { folder, section: section.join(" ") };
      most = count;
    }
  }
  return best;
}

export function firstSectionOf(folder: string): string {
  return wallFolders.find((one) => one.id === folder)?.sections[0]?.name ?? guessedHome.section;
}

export function createFolderPick(): FolderPick {
  let picked: { folder: string; opens: number } | null = null;
  const opened = (opens: number) => (picked !== null && picked.opens === opens ? picked.folder : null);
  return {
    open(folder, opens) {
      picked = { folder, opens };
    },
    shut() {
      picked = null;
    },
    opened,
    hold(opens) {
      const folder = opened(opens());
      return folder === null ? null : () => void (picked = { folder, opens: opens() });
    },
  };
}

export function folderMap(map: PageMap, open: string | null, kept: Readonly<Record<string, Home>> = {}): FolderMap {
  const placed = map.pages.map((page) => ({ ...page, home: kept[page.id] ?? homeOf(page.id) ?? guessedHome }));
  const folders: FolderTile[] = wallFolders.map((folder) => {
    const mine = placed.filter((page) => page.home.folder === folder.id);
    const first = folderSay(folder)[0] ?? null;
    return { id: folder.id, title: folder.title, say: first, count: mine.length, sections: folder.sections.map((section) => ({ name: section.name, say: section.say[0] ?? first, count: mine.filter((page) => page.home.section === section.name).length })) };
  });
  const order = (page: (typeof placed)[number]) => {
    const sections = wallFolders.find((folder) => folder.id === page.home.folder)?.sections ?? [];
    const at = sections.findIndex((section) => section.name === page.home.section);
    const inside = at < 0 ? -1 : sections[at].ids.indexOf(page.id);
    return at * 1000 + (inside < 0 ? 999 : inside);
  };
  const pages = open === null ? [] : placed.filter((page) => page.home.folder === open).sort((one, other) => order(one) - order(other)).map(({ home, ...page }) => ({ ...page, section: home.section }));
  return { ...map, pages, folders, open };
}
