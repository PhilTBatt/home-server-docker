import type { ProjectorLog, ProjectorSettings } from "./projector.js";
import { createProjector, projectorWordsFor, type Projector } from "./projector.js";
import { workerLink } from "./link.js";
import { createPairingStore } from "./store.js";
import { tvPairingFile, type TvSettings } from "./tvs.js";
import type { TvRemote } from "./routes.js";
import type { EventSink } from "../events/feed.js";

export function projectorFor(settings: ProjectorSettings, log: ProjectorLog, events?: EventSink): Projector {
  return createProjector({ settings, store: createPairingStore(), open: workerLink, log, events });
}

export function numberedLog(log: ProjectorLog, tv: number): ProjectorLog {
  return {
    info: (fields, message) => log.info?.({ ...fields, tv }, message),
    warn: (fields, message) => log.warn?.({ ...fields, tv }, message),
  };
}

export function tvsFor(settings: TvSettings, log: ProjectorLog): TvRemote[] {
  return settings.list.map((tv, index) => ({
    id: tv.id,
    name: tv.name,
    remote: createProjector({ settings: { host: tv.host, power: "wake-sleep" }, store: createPairingStore("/projector", undefined, tvPairingFile(tv.id)), open: workerLink, log: numberedLog(log, index + 2), words: projectorWordsFor(`${tv.name} TV`, tvPairingFile(tv.id)) }),
  }));
}
