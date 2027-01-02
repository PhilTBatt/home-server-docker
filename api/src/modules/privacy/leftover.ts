import { dirname, join } from "node:path";
import { pagesFolder } from "../canvas/claude-pages.js";
import { commuteFile } from "../commute/log.js";
import { dayMapFolder, tallyFile } from "../daymap/tally.js";
import { dealsDir } from "../deals/setup.js";
import { deckbuilderDir } from "../deckbuilder/deckbuilder.js";
import { createDeliveries, deliveriesFile } from "../deliveries/deliveries.js";
import { createDevices } from "../devices/devices.js";
import { defaultDevicesFile } from "../devices/settings.js";
import { dogLogFile } from "../dogs/log.js";
import { emailTitle } from "../email/privacy.js";
import { emailFolder } from "../email/store.js";
import { eventsFolder } from "../events/feed.js";
import { stockFileName } from "../filament/stock.js";
import { watchedFile } from "../football/watched.js";
import { defaultHouseMapFile } from "../housemap/settings.js";
import { inboxFile } from "../inbox/inbox.js";
import { listsFile } from "../lists/lists.js";
import { locationFolder } from "../location/store.js";
import { faultsFolder } from "../faults/faults.js";
import { modelPicturesFolder } from "../models/setup.js";
import { dataDir } from "../modes/setup.js";
import { notebookFolder } from "../notebook/book.js";
import { pageReviewFile } from "../pagereview/review.js";
import { createParty, partyFile } from "../party/party.js";
import { playTimeFolder, sessionsFile } from "../playtime/watch.js";
import { framesFolder } from "../printer/frames.js";
import { historyName } from "../printer/history.js";
import { filesFolder, manifestName } from "../printer/prints.js";
import { lapseFolder } from "../printer/timelapse.js";
import { upkeepFileName } from "../printer/upkeep.js";
import { scenesFile } from "../scenes/scenes.js";
import { readingsFile } from "../sensors/sensors.js";
import { sharedFile } from "../shared/shared.js";
import { favouritesFile } from "../stations/favourites.js";
import { forgetLast, lastFile } from "../trainlines/last.js";
import { platformsFile } from "../trainexplorer/platforms.js";
import { monthTallyFile } from "../wall/month-tally.js";
import { footballNoForget, guidesNoForget, type StoreParts } from "./setup.js";
import { leftoverStore, type Leftover, type PersonalStore } from "./stores.js";

export type LeftoverFiles = NonNullable<StoreParts["files"]> & { deliveries?: string; email?: string; phoneInbox?: string; faults?: string; shared?: string; lists?: string; pageReview?: string; houseMap?: string; monthTally?: string; platforms?: string; claudePages?: string; scenes?: string; sensorReadings?: string; modelPictures?: string; printer?: string; filament?: string; stationFavourites?: string; lastTrain?: string; deckPresses?: string };

export const devicesLeftHolds = "The devices file from when it was on: which hours each device on the home network was online, and which devices the hub knows; forgetting it clears the hours and keeps the devices and your names for them";
export const deliveriesLeftHolds = "The deliveries file from when it was on: each delivery picked out of email subjects, and a fingerprint of each subject read; forgetting it empties the deliveries and keeps the fingerprints, so they aren't picked up again";
export const emailLeftHolds = "What it saved while it was switched on: what each email was judged, one line about the ones that mattered, sender fingerprints, what could be undone, and the names and addresses of senders you stopped; forgetting it removes the lot";
export const partyLeftHolds = "The party file from when it was on: each game played while party mode was on and when, and your games list; forgetting it empties the plays and keeps the games list";
export const locationLeftHolds = "What it saved while it was switched on: the phone's trail of positions, each day's summary and where you last were; forgetting it keeps your named places";
export const deckbuilderLeftHolds = "The runs the game sent while it was switched on: when each started and ended, its seed, cards, choices and how it ended; forgetting it keeps the card table";
export const notebookLeftNoForget = "It's your own record of boards, prints and experiments: switch the lab notebook back on to delete an entry, and copies sent to the brain stay there";

export const deckLeftHolds = "How many times each button of the phone's old Stream Deck tab was pressed, and when the first press was: numbers only, and nothing reads them now";
export const sensorsLeftHolds = "What the sensor boards sent while it was switched on: temperature, humidity, light, movement and doors or windows; forgetting it keeps the boards and their tokens";

export const leftoverFilesIn = (dir: string): Required<LeftoverFiles> => ({ events: join(dir, "events"), patterns: join(dir, "patterns.json"), playTime: join(dir, "playtime", "sessions.json"), devices: join(dir, "devices", "devices.json"), dogs: join(dir, "dogs.json"), football: join(dir, "football", "watched.json"), dealGuides: join(dir, "guides.json"), deckbuilder: join(dir, "deckbuilder"), location: join(dir, "location"), commute: join(dir, "commute.json"), dayTally: join(dir, "daymap"), notebook: join(dir, "notebook"), party: join(dir, "party.json"), deliveries: join(dir, "deliveries.json"), email: join(dir, "email"), phoneInbox: join(dir, "phone-inbox.json"), faults: join(dir, "faults"), shared: join(dir, "shared.json"), lists: join(dir, "lists.json"), pageReview: join(dir, "page-review.json"), houseMap: join(dir, "house-map.json"), monthTally: join(dir, "month-tally.json"), platforms: join(dir, "train-explorer", "platforms.json"), claudePages: join(dir, "canvas", "pages"), scenes: join(dir, "scenes.json"), sensorReadings: join(dir, "sensor-readings.json"), modelPictures: join(dir, "model-pictures"), printer: join(dir, "printer"), filament: join(dir, "filament.json"), stationFavourites: join(dir, "station-favourites.json"), lastTrain: join(dir, "last-train.json"), deckPresses: join(dir, "deck", "presses.json") });

export function leftovers(files: LeftoverFiles = {}): Leftover[] {
  const deliveries = files.deliveries ?? deliveriesFile;
  const devices = files.devices ?? defaultDevicesFile;
  const party = files.party ?? partyFile;
  const location = files.location ?? locationFolder;
  const notebook = files.notebook ?? notebookFolder;
  const printer = files.printer ?? join(dataDir, "printer");
  return [
    { id: "events", title: "What happened today", paths: [files.events ?? eventsFolder] },
    { id: "patterns", title: "Your habits", paths: [files.patterns ?? join(dataDir, "patterns.json")] },
    { id: "playtime", title: "Play time", paths: [files.playTime ?? join(playTimeFolder, sessionsFile)] },
    { id: "devices", title: "Device history", paths: [devices], holds: devicesLeftHolds, forget: async () => createDevices({ file: devices, namesFile: join(dirname(devices), "names.json") }).forgetHistory?.() },
    { id: "dogs", title: "The dog log", paths: [files.dogs ?? dogLogFile] },
    { id: "football", title: "Football: what you've watched", paths: [files.football ?? watchedFile], noForget: footballNoForget },
    { id: "deal-guides", title: "Deal watcher: your guide prices", paths: [files.dealGuides ?? join(dealsDir, "guides.json")], noForget: guidesNoForget },
    { id: "deckbuilder", title: "Deckbuilder runs", paths: [join(files.deckbuilder ?? deckbuilderDir, "runs.jsonl")], holds: deckbuilderLeftHolds },
    { id: "location", title: "Where you've been", paths: [join(location, "trail"), join(location, "days.json"), join(location, "state.json")], holds: locationLeftHolds },
    { id: "commute", title: "Commute stats", paths: [files.commute ?? commuteFile] },
    { id: "daymap", title: "Day map counts", paths: [join(files.dayTally ?? dayMapFolder, tallyFile)] },
    { id: "notebook", title: "The lab notebook", paths: [notebook, join(notebook, "photos")], noForget: notebookLeftNoForget },
    { id: "party", title: "What was played at parties", paths: [party], holds: partyLeftHolds, forget: () => createParty({ file: party }).forget() },
    { id: "claude-pages", title: "Pages from Claude", paths: [files.claudePages ?? pagesFolder] },
    { id: "deliveries", title: "Deliveries", paths: [deliveries], holds: deliveriesLeftHolds, forget: () => createDeliveries({ mail: { read: () => Promise.reject(new Error("switched off")) }, file: deliveries }).forget() },
    { id: "email", title: emailTitle, paths: [files.email ?? emailFolder], holds: emailLeftHolds },
    { id: "phone-inbox", title: "The phone inbox", paths: [files.phoneInbox ?? inboxFile] },
    { id: "fault-reports", title: "Fault reports", paths: [files.faults ?? faultsFolder] },
    { id: "shared", title: "Things you shared to the hub", paths: [files.shared ?? sharedFile] },
    { id: "month-tally", title: "What Jarvis did this month", paths: [files.monthTally ?? monthTallyFile] },
    { id: "lists", title: "Your lists", paths: [files.lists ?? listsFile] },
    { id: "page-review", title: "Your page review", paths: [files.pageReview ?? pageReviewFile] },
    { id: "house-map", title: "Your house map", paths: [files.houseMap ?? defaultHouseMapFile] },
    { id: "train-platforms", title: "Usual platforms", paths: [files.platforms ?? platformsFile] },
    { id: "station-favourites", title: "Your favourite stations", paths: [files.stationFavourites ?? favouritesFile] },
    { id: "last-train", title: "Your last train journey", paths: [files.lastTrain ?? lastFile], forget: () => forgetLast(files.lastTrain ?? lastFile, new Date()) },
    { id: "scenes", title: "Your room scenes", paths: [files.scenes ?? scenesFile] },
    { id: "sensors", title: "Your sensor boards' readings", paths: [files.sensorReadings ?? readingsFile], holds: sensorsLeftHolds },
    { id: "model-search", title: "Your last model search", paths: [files.modelPictures ?? join(dataDir, modelPicturesFolder)] },
    { id: "print-files", title: "Sliced files for the printer", paths: [join(printer, filesFolder), join(printer, manifestName)] },
    { id: "print-frames", title: "Last camera picture of each print", paths: [join(printer, framesFolder)] },
    { id: "past-prints", title: "Past prints", paths: [join(printer, historyName)] },
    { id: "print-lapses", title: "Print timelapses", paths: [join(printer, lapseFolder)] },
    { id: "printer-upkeep", title: "Printer upkeep", paths: [join(printer, upkeepFileName)] },
    { id: "filament", title: "Your filament", paths: [files.filament ?? join(dataDir, stockFileName)] },
    { id: "deck", title: "The old Stream Deck's press counts", paths: [files.deckPresses ?? join(dataDir, "deck", "presses.json")], holds: deckLeftHolds, gone: true },
  ];
}

export const leftoverStores = (files: LeftoverFiles = {}): PersonalStore[] => leftovers(files).map(leftoverStore);
