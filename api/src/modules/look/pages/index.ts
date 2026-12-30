import type { HomeReader, LookPages } from "../look.js";
import { askLook, type AskParts } from "./ask.js";
import { benchLook, type BenchParts } from "./bench.js";
import { calendarLook, type CalendarParts } from "./calendar.js";
import { daymapLook, type DaymapParts } from "./daymap.js";
import { dealsLook, type DealsLookParts } from "./deals.js";
import { departuresLook, type DeparturesParts } from "./departures.js";
import { driveLook } from "./drive.js";
import { gamesLook, type GamesParts } from "./games.js";
import { homeLook, type HomeParts } from "./home.js";
import { howLook, type HowParts } from "./how.js";
import { inboxLook, type InboxParts } from "../../wallpages/inbox.js";
import { libraryLook, type LibraryParts } from "./library.js";
import { mazeLook, type MazePageParts } from "../../wallpages/maze.js";
import { musicLook, type MusicParts } from "./music.js";
import { myroomLook, type MyRoomParts } from "../../wallpages/myroom.js";
import { overnightLook, type OvernightParts } from "./overnight.js";
import { printerLook, type PrinterLookParts } from "./printer.js";
import { securityLook, type SecurityParts } from "./security.js";
import { serverLook, type ServerParts } from "./server.js";
import { settingsLook, type SettingsParts } from "./settings.js";
import { skyLook, type SkyParts } from "./sky.js";
import { trainLook, type TrainParts } from "./train.js";
import { weatherLook, type WeatherParts } from "./weather.js";

export type LookParts = {
  home: HomeParts;
  daymap: DaymapParts;
  calendar: CalendarParts;
  weather: WeatherParts;
  train: TrainParts;
  departures: DeparturesParts;
  server: ServerParts;
  security: SecurityParts;
  how: HowParts;
  ask: AskParts;
  library: LibraryParts;
  games: GamesParts;
  music: MusicParts;
  bench: BenchParts;
  printer: PrinterLookParts;
  sky: SkyParts;
  dealwatch: DealsLookParts;
  settings: SettingsParts;
  overnight: OvernightParts;
  inbox: InboxParts;
  myroom: MyRoomParts;
  maze: MazePageParts;
};

export function lookPages(parts: LookParts): LookPages {
  return {
    daymap: daymapLook(parts.daymap),
    calendar: calendarLook(parts.calendar),
    weather: weatherLook(parts.weather),
    train: trainLook(parts.train),
    departures: departuresLook(parts.departures),
    server: serverLook(parts.server),
    security: securityLook(parts.security),
    how: howLook(parts.how),
    ask: askLook(parts.ask),
    library: libraryLook(parts.library),
    games: gamesLook(parts.games),
    music: musicLook(parts.music),
    bench: benchLook(parts.bench),
    printer: printerLook(parts.printer),
    sky: skyLook(parts.sky),
    dealwatch: dealsLook(parts.dealwatch),
    settings: settingsLook(parts.settings),
    overnight: overnightLook(parts.overnight),
    inbox: inboxLook(parts.inbox),
    myroom: myroomLook(parts.myroom),
    maze: mazeLook(parts.maze),
    drive: driveLook(),
  };
}

export function lookHome(parts: LookParts): HomeReader | undefined {
  return homeLook(parts.home);
}
