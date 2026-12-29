import type { FastifyPluginAsync } from "fastify";
import type { Features } from "../../config.js";
import { homeOf } from "./folders.js";
import type { JarvisDesk } from "./jarvis.js";
import { shownMsOf, wallFolders, wallPages } from "./pages.js";
import { barTabOf, nameOf, placeHidden, titleOfPlace } from "./places.js";

export const pageAbout: Readonly<Record<string, string>> = {
  daymap: "Your day: where it's taken you so far, bit by bit, with what happened and tomorrow.",
  commute: "Your commute this month: the trains I saw, how many were on time, and what delays have cost you.",
  today: "What happened today: everything the hub noticed today, in order, like alerts, reminders and train changes.",
  goodnight: "Goodnight: what's left tonight and what tomorrow holds.",
  calendar: "Your calendar: this week, day by day, with the month and your reminders beside it.",
  month: "The month in your calendar, with the busy days standing out.",
  reminder: "Your reminders and timers: what's coming up, when each one is due, and any that repeat.",
  weather: "The weather at home: what it's doing now, with tonight, tomorrow and the week beside it.",
  train: "Your trains: the next ones for your journey, with when each is due, any delay, its platform and your change.",
  trainrun: "A train's journey: every stop on one train's run, with its booked and expected times.",
  departures: "A departure board: each train's time, where it's going, its platform and whether it's on time.",
  server: "The server as a city: a building for each app, lit when it's running, with its health, memory and network beside it.",
  health: "The server's health: whether each container is well, the checks the server runs on itself, and its vital signs like memory, disk and heat.",
  network: "The network: every device on it, which ones use the shield, and how much it blocks.",
  growth: "How the server was built: the city going up a stage at a time, from the first two apps to now.",
  code: "The code: a tower for each day of changes, from the first one to now.",
  security: "What's protected: the front door, passwords and keys, guests and backups, and how each one is doing.",
  backup: "The backup: when the server was last backed up, whether it worked, and how many backups are kept.",
  how: "How I work: what happens between you speaking and me answering, and every part of me, solid when it's on and dim when it's off.",
  brain: "The brain as a galaxy: a cluster for each folder of your notes and a star for each note, with new notes arriving as comets.",
  tiny: "The tiny AI: a very small language model making up a dinosaur story, with the parts it uses lit up as it chooses each word.",
  ask: "What you can ask me, in words that work: things to show, to do, to find out and to make.",
  library: "The library: what you're part way through, what's new, what's downloading and everything there is.",
  media: "What's new to watch: the newest things in the library, what's playing, what's coming up and what's downloading.",
  games: "Your games: how long you've played this week, which ones, and what's on now.",
  music: "Now playing: what's playing on Spotify, the song and the artist, and how far through it is.",
  bench: "The workbench: whatever you're building, taken apart, with the step you're on.",
  circuit: "Your circuit: the breadboard open in the circuit studio on your phone, drawn large, with its LEDs lit and current moving while it runs there.",
  pc: "Your PC: the build open in the PC studio on your phone, in 3D with the side panel off, what it's still missing and what it has cost so far.",
  model: "A model in 3D: one model from your library, drawn still, with its title, author and licence. Say turn it round, tip it up, zoom in or next plate to move it.",
  models: "Models found: what the last search of the model sites brought back, each with its picture, author, licence and where it's from.",
  printer: "The 3D printer: what it's doing, how far through the print it is, when it'll be done and the layer it's on, and what's wrong in plain words when something fails.",
  timelapse: "The last print's timelapse: one camera picture for each layer, played in a loop, with the file's name and when it ended.",
  sky: "The night sky over the house: what's up tonight and when to look, with the moon, the planets and the space station.",
  dealwatch: "Deals: the best things under your price now, with everything I'm watching for you beside them.",
  moon: "The moon tonight: how much of it is lit, when it rises and sets, and the week ahead.",
  robots: "The robots learning to walk and explore in a made-up room, and the family tree of how they got better.",
  settings: "Settings: what's connected, every switch, the Wi-Fi for guests and every page there is.",
  switches: "The switches: every switch of mine and the hub's, grouped, and whether each one is on or off.",
  pages: "The map of maps: every page I can show, in folders, with what to say to open each one.",
  roadmap: "The build list: what's planned, in progress, built and applied, from the list in the brain, with what's next.",
  built: "A page I put together from the hub's cards to answer what you asked.",
  claudepage: "A page Claude made for you, from what you asked for.",
  shared: "Shared things: what you shared to the hub from other apps, newest first, and the ones marked as things to print.",
  sensors: "The sensors: how warm and how damp your room is, whether its door and window are open and since when, and how damp the filament box is, from your own sensor boards.",
  drive: "Drive mode: what the robot's camera sees, with a rough map from its sensor, who's driving and how far behind the picture is.",
  inbox: "Your inbox: what needs you first, like an app that's stopped or bins to put out, then what's only good to know.",
  myroom: "Your room: how warm it is, whether the window's open, and which lights are on.",
  maze: "The marble maze: tilt the Nunchuk to roll a marble home, against the clock or against somebody else.",
  overnight: "While you slept: what went on overnight, what I held back, and what's there this morning.",
};

export type LookingPage = { id: string; title: string; folder: string | null; about: string | null; private: boolean; tab?: { id: string; title: string } };
export type LookingView = { page: LookingPage | null; guest: boolean };

export const wallOffLooking = { error: "The wall is switched off" };

export function lookingAt(desk: Pick<JarvisDesk, "view">, at: number, guest: boolean, privatePages: readonly string[]): LookingView {
  const open = desk.view(at).page;
  if (open === null || open.ageMs >= shownMsOf(open)) return { page: null, guest };
  const known = wallPages.find((page) => page.id === open.id);
  const hidden = placeHidden(privatePages, guest ? "guest" : null).open(open);
  const about = [nameOf(open), ...(open.tab === undefined ? [] : [open.tab, barTabOf(open.tab)]), open.id].map((name) => pageAbout[name]).find((words) => words !== undefined);
  return {
    page: {
      id: open.id,
      title: known?.title ?? open.id,
      folder: hidden ? null : (wallFolders.find((one) => one.id === homeOf(open.id)?.folder)?.title ?? null),
      about: hidden ? null : (about ?? null),
      private: hidden,
      ...(hidden || open.tab === undefined || open.tab === open.id ? {} : { tab: { id: open.tab, title: titleOfPlace(open.tab) } }),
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
