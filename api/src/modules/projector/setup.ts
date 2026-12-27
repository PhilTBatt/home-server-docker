import type { ProjectorLog, ProjectorSettings } from "./projector.js";
import { createProjector, projectorWordsFor, type Projector } from "./projector.js";
import { workerLink } from "./link.js";
import { createKeptStore, createPairingStore } from "./store.js";
import { createLgTv, createTvGate, lgWordsFor, readLgPairing } from "./lg.js";
import { tvPairingFile, type Tv, type TvSettings } from "./tvs.js";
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

function lgTvFor(tv: Tv, log: ProjectorLog): TvRemote {
  const file = tvPairingFile(tv.id);
  const gate = createTvGate();
  return { id: tv.id, name: tv.name, kind: "lg", gate, remote: createLgTv({ host: tv.host, store: createKeptStore(readLgPairing, "/projector", () => Date.now(), file), words: lgWordsFor(tv.name, file), gate, log }) };
}

export function tvsFor(settings: TvSettings, log: ProjectorLog): TvRemote[] {
  return settings.list.map((tv, index) => tv.kind === "lg" ? lgTvFor(tv, numberedLog(log, index + 2)) : ({
    id: tv.id,
    name: tv.name,
    remote: createProjector({ settings: { host: tv.host, power: "wake-sleep" }, store: createPairingStore("/projector", undefined, tvPairingFile(tv.id)), open: workerLink, log: numberedLog(log, index + 2), words: projectorWordsFor(`${tv.name} TV`, tvPairingFile(tv.id)) }),
  }));
}
