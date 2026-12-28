import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { GadgetsSetUp } from "../gadgets/setup.js";
import type { Drive } from "../robots/drive.js";
import type { JarvisDesk } from "../wall/jarvis.js";
import { pageShownMs } from "../wall/pages.js";
import type { Hand } from "../nunchuk/hand.js";
import type { Choice } from "../nunchuk/sets.js";
import { createKeptSetup, type KeptSetup } from "./kept.js";
import type { FilmStore, FilmWriter } from "./film.js";
import type { LogStore } from "./log-store.js";
import { createRecorder } from "./log.js";
import { createPadReader, padKeeps, padLeaves, padName, padWho } from "./pad.js";
import type { RaceStore } from "./race-store.js";
import { createRace } from "./race.js";
import { driveModeRoutes } from "./routes.js";
import { createSession, type Session } from "./session.js";
import { steady } from "./shared.js";
import { createWaits } from "./waits.js";

export const tickEveryMs = 50;
export const wallAgainMs = 60_000;
export const drivePage = "drive";

export type DriveModeSetUp = {
  prefix: string;
  on: boolean;
  file?: string;
  kept?: KeptSetup;
  logs: LogStore;
  films: FilmStore;
  races: RaceStore;
  now?: () => number;
  origins: readonly string[];
  guest: () => boolean;
  locked: () => boolean;
  held: () => boolean;
  gadgets: Pick<GadgetsSetUp, "gadgets" | "takeOver" | "heard">;
  studio: Pick<Drive, "join" | "stop" | "look">;
  wall?: Pick<JarvisDesk, "keepPage">;
  hand: (session: Session) => Hand;
  choose: (next: Choice) => Promise<"saved" | "not saved">;
};

export function setUpDriveMode(app: FastifyInstance, wiring: DriveModeSetUp): Session {
  const waits = createWaits();
  const kept = wiring.kept ?? createKeptSetup({ file: wiring.file, note: (line) => app.log.warn({ drive: { event: "set-up" } }, line) });
  const { logs, films, races } = wiring;
  let ticking: NodeJS.Timeout | undefined;
  let asked = "";
  let wallAt = 0;
  const now = wiring.now ?? steady;
  const save = async (setup: ReturnType<Session["setup"]>): Promise<void> => {
    asked = JSON.stringify(setup);
    await kept.save(setup);
  };
  let savedId = "";
  let film: { id: string; writer: FilmWriter; view: string; n: number; full: boolean } | null = null;
  const recorder = createRecorder({
    now,
    done(log) {
      savedId = log.head.id;
      void logs.add(log).catch(() => {
        app.log.warn({ drive: { event: "log not saved" } }, "a drive's log couldn't be saved");
        return films.remove(log.head.id).catch(() => undefined);
      });
    },
  });
  let recording = true;
  const race = createRace({ now, store: races });
  let racing = true;
  const raced = (work: () => void): void => {
    if (!racing) return;
    try {
      work();
    } catch {
      racing = false;
      race.off();
      app.log.warn({ drive: { event: "race given up" } }, "the race broke, so there's no more of it in this drive");
    }
  };
  const record = (work: () => void): void => {
    if (!recording) return;
    try {
      work();
    } catch {
      recording = false;
      recorder.drop();
      app.log.warn({ drive: { event: "log given up" } }, "this drive's log broke, so it isn't being kept");
    }
  };
  const filmed = (): void => {
    try {
      const drive = recorder.current();
      if (film !== null && film.id !== drive?.id) {
        const { id, writer } = film;
        film = null;
        writer.end(id === savedId);
      }
      if (!recording) session.film(false);
      if (drive === null || drive.resting || !session.filming()) return;
      const shown = session.shown();
      if (shown === null || (shown.view === film?.view && shown.n === film.n)) return;
      film ??= { id: drive.id, writer: films.write(drive.id), view: "", n: 0, full: false };
      Object.assign(film, { view: shown.view, n: shown.n });
      const did = film.writer.add(drive.t, shown.bytes);
      if (did === "kept") return;
      if (did === "full") film.full = true;
      else {
        film.writer.end(false);
        film = null;
      }
      stopFilm("video stopped");
    } catch {
      stopFilm("video given up");
    }
  };
  const stopFilm = (event: string): void => {
    session.film(false);
    app.log.warn({ drive: { event } }, "the video of this drive stopped by itself");
  };
  const tick = (): void => {
    if (wiring.locked()) session.stop("locked");
    else if (wiring.guest()) session.stop("guests");
    session.tick();
    if (session.isOn()) {
      record(() => recorder.tick(session.look(), session.tallies(), session.sight()));
      raced(() => race.tick(session.look(), session.tallies()));
    }
    filmed();
    if (!session.isOn() || now() - wallAt < wallAgainMs) return;
    wallAt = now();
    wiring.wall?.keepPage?.(drivePage, Date.now(), Date.now() + pageShownMs);
  };
  const session = createSession({
    now: wiring.now,
    changed() {
      waits.stir();
      if (session.isOn() && JSON.stringify(session.setup()) !== asked) void save(session.setup()).catch(() => app.log.warn({ drive: { event: "not saved" } }, "the robot's speed couldn't be saved, so it's as it was after a restart"));
    },
    turned(on, why, counts) {
      clearInterval(ticking);
      if (why !== null) record(() => recorder.end(why));
      if (why !== null) filmed();
      recording = true;
      race.off();
      racing = true;
      if (on) {
        wallAt = now();
        ticking = setInterval(tick, tickEveryMs);
        ticking.unref();
        wiring.studio.stop("again");
        app.log.info({ drive: { event: "on", want: session.wants() } }, "drive mode went on");
      } else app.log.info({ drive: { event: "off", why, seconds: Math.round(counts.ms / 1000), sticks: counts.sticks, reports: counts.reports, pictures: counts.pictures } }, "drive mode went off");
      wiring.studio.look();
    },
  });
  app.addHook("onReady", async () => {
    void films.list().catch(() => undefined);
    await races.load();
  });
  if (wiring.on) {
    app.addHook("onReady", async () => {
      const setup = await kept.load();
      asked = JSON.stringify(setup);
      session.set(setup);
    });
    const read = createPadReader(() => randomBytes(4).toString("hex"), wiring.now);
    wiring.studio.join({ on: session.isOn, stop: () => session.stop("other"), sticks: (sticks, held) => void session.sticks(padWho, padName, read(sticks, held)) });
    wiring.gadgets.takeOver(({ gadget, button }) => {
      if ((gadget.kind !== "pad" && gadget.kind !== "clipon") || !session.isOn() || wiring.held()) return null;
      if (button !== padLeaves) return padKeeps.includes(button) ? {} : null;
      session.stop("button");
      return { press: { move: "close" } };
    }, session.isOn);
  }
  app.register(driveModeRoutes, { prefix: wiring.prefix, on: wiring.on, session, waits, logs, films, race, hand: wiring.hand(session), choose: wiring.choose, filmFull: () => film?.full === true, gadgets: wiring.gadgets.gadgets, origins: wiring.origins, guest: wiring.guest, locked: wiring.locked, save, heard: (id) => wiring.gadgets.heard(id), now: wiring.now });
  app.addHook("preClose", async () => {
    session.stop("closing");
    waits.close();
    await logs.settled();
    await films.settled();
    await races.settled();
  });
  return session;
}
