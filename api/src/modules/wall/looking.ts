import type { FastifyPluginAsync } from "fastify";
import type { Features } from "../../config.js";
import { homeOf } from "./folders.js";
import type { JarvisDesk } from "./jarvis.js";
import { isPrivate, shownMsOf, wallFolders, wallPages } from "./pages.js";

export const pageAbout: Readonly<Record<string, string>> = {
  server: "The server as a map: each container grouped with the ones it works with, joined to what it talks to, with how each one is doing.",
  train: "Your trains: the next ones for your journey, with when each is due, any delay, its platform and your change.",
  backup: "The backup: when the server was last backed up, whether it worked, and how many backups are kept.",
  alerts: "Alerts: the hub's latest alerts, newest first, each with when it came and what it was about.",
  reminder: "Your reminders and timers: what's coming up, when each one is due, and any that repeat.",
  music: "Now playing: what's playing on Spotify, the song and the artist, and how far through it is.",
  switches: "The switches: every switch of mine and the hub's, grouped, and whether each one is on or off.",
  security: "What's protected: the layers that keep the server safe, like the network, logins, updates and backups, and how each one is doing.",
  health: "The server's health: whether each container is well, the checks the server runs on itself, and its vital signs like memory, disk and heat.",
  code: "The code: the test suites, the latest commits and how the code has grown.",
  how: "How I work: what happens between you speaking and me answering, and every part of me, solid when it's on and dim when it's off.",
  brain: "The brain as a galaxy: a cluster for each folder of your notes and a star for each note, with new notes arriving as comets.",
  timeline: "How far we've come: the Home Hub's story, from the first patch to now.",
  roadmap: "The build list: what's planned, in progress, built and applied, from the list in the brain, with what's next.",
  pages: "The map of maps: every page I can show, in folders, with what to say to open each one.",
  today: "What happened today: everything the hub noticed today, in order, like alerts, reminders and train changes.",
  weather: "The weather: the forecast for today and the next few days.",
  media: "What's new to watch: the newest things in the library, what's playing, what's coming up and what's downloading.",
  modes: "The modes: normal, gaming, coding, bedtime, away and guest, and how the hub changes in each one.",
  remember: "What to remember: your reminders by day, and your notes.",
  calendar: "Your calendar: what's coming up, by day.",
  goodnight: "Goodnight: what's left tonight and what tomorrow holds.",
  departures: "A departure board: each train's time, where it's going, its platform and whether it's on time.",
  railradar: "Rail radar: trains moving on the map, with where each one is worked out from its times between stations, not from GPS.",
  reach: "How far in an hour: the map shaded by how long it takes to get anywhere by train and tram.",
  trainrun: "A train's journey: every stop on one train's run, with its booked and expected times.",
  built: "A page I put together from the hub's cards to answer what you asked.",
  claudepage: "A page Claude made for you, from what you asked for.",
  shared: "Shared things: what you shared to the hub from other apps, newest first, and the ones marked as things to print.",
  circuit: "Your circuit: the breadboard open in the circuit studio on your phone, drawn large, with its LEDs lit and current moving while it runs there.",
  model: "A model in 3D: one model from your library, drawn still, with its title, author and licence. Say turn it round, tip it up, zoom in or next plate to move it.",
  models: "Models found: what the last search of the model sites brought back, each with its picture, author, licence and where it's from.",
  sensors: "The sensors: how warm and how damp your room is, whether its door and window are open and since when, and how damp the filament box is, from your own sensor boards.",
  pc: "Your PC: the build open in the PC studio on your phone, in 3D with the side panel off, what it's still missing and what it has cost so far.",
  timelapse: "The last print's timelapse: one camera picture for each layer, played in a loop, with the file's name and when it ended.",
  printer: "The 3D printer: what it's doing, how far through the print it is, when it'll be done and the layer it's on, and what's wrong in plain words when something fails.",
};

export type LookingPage = { id: string; title: string; folder: string | null; about: string | null; private: boolean };
export type LookingView = { page: LookingPage | null; guest: boolean };

export const wallOffLooking = { error: "The wall is switched off" };

export function lookingAt(desk: Pick<JarvisDesk, "view">, at: number, guest: boolean, privatePages: readonly string[]): LookingView {
  const open = desk.view(at).page;
  if (open === null || open.ageMs >= shownMsOf(open)) return { page: null, guest };
  const known = wallPages.find((page) => page.id === open.id);
  const hidden = guest && isPrivate(privatePages, open.id);
  return {
    page: {
      id: open.id,
      title: known?.title ?? open.id,
      folder: hidden ? null : (wallFolders.find((one) => one.id === homeOf(open.id)?.folder)?.title ?? null),
      about: hidden ? null : (pageAbout[open.id] ?? null),
      private: hidden,
    },
    guest,
  };
}

export const looking: FastifyPluginAsync<{ features: Features; desk?: Pick<JarvisDesk, "view">; guest: () => boolean; privatePages: readonly string[]; now?: () => number }> = async (app, options) => {
  app.get("/looking", { logLevel: "warn" }, async (_request, reply) => {
    if (!options.features.wall || options.desk === undefined) return reply.code(404).send(wallOffLooking);
    return reply.header("cache-control", "no-store").send(lookingAt(options.desk, (options.now ?? Date.now)(), options.guest(), options.privatePages));
  });
};
