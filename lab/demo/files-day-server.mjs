import { createHash } from "node:crypto";
import { dice, hourMs, minuteMs } from "./files-day-time.mjs";

const records = [
  [214, "One compose file runs everything", "The server had three ways of starting things, and after a restart one of them was always forgotten.", ["A script per service: easy to write, easy to forget", "One compose file: one place to look, one command to run", "A cluster: far more than one small machine needs"], "One compose file, kept in git, starts every service.", "Easy to rebuild from nothing. A mistake in the file can stop everything, so it is checked before each restart."],
  [201, "The hub answers only inside the house", "The hub can turn lights on and read a calendar, so who can reach it matters more than how it looks.", ["Open to the internet with a password: one bad password from trouble", "Home network and a private tunnel only: nothing to find from outside"], "Only the home network and the private tunnel can reach it.", "No sharing a link with friends. Nothing to scan from outside either."],
  [186, "Backups run at two in the morning", "A backup during the evening made films stutter.", ["Evening: easy to notice if it fails", "Two in the morning: nobody is using anything"], "Back up at 02:00, and say so on the wall only when one is missed.", "A failure is found in the morning, not at the time."],
  [171, "Jarvis asks before anything that can't be undone", "He can now lock up, delete lists and print things.", ["Trust every sentence: quick, and wrong one time in fifty", "Ask about everything: nobody would use him", "Ask only when it can't be undone"], "He acts at once on things that can be undone, and asks first about the rest.", "A little slower for a few things. No lost shopping lists so far."],
  [158, "The wall shows one thing at a time", "The first wall page had eleven cards and nobody read any of them.", ["Smaller cards: tidier, still unread", "One big thing, changing with the day"], "The wall shows the one thing that matters next, and the rest is a page away.", "Each page has to earn its place."],
  [139, "Trains come from the live board", "The timetable said 07:33. The platform said otherwise.", ["Timetable only: always there, often wrong", "Live board, with the timetable behind it"], "Use the live board, and fall back to the timetable when it can't be read.", "It needs a key, and it is honest about being late."],
  [117, "Sensors send, the hub never asks", "Battery sensors that wait to be asked last a week.", ["Ask every minute: simple, flat batteries", "Let each board wake, send and sleep"], "Boards wake, send one reading and go back to sleep.", "A quiet board looks the same as a broken one for five minutes."],
  [92, "Prints are watched, never stopped, by the hub", "A camera can spot a failed print, but it is sometimes wrong.", ["Stop the print: saves filament, ruins a good print when wrong", "Say something and let a person choose"], "The hub says what it sees and leaves the choice to a person.", "An overnight failure wastes some filament."],
  [64, "Robots learn in a simulator first", "The first walking robot fell off the bench twice in an evening.", ["Learn on the real one: true to life, hard on motors", "Learn in a simulator, then try the best few"], "Every walk is learned in the simulator and only the best three are tried for real.", "The simulator's floor is kinder than the kitchen's."],
  [37, "One switch for each thing, not two", "Some features needed two switches on together, and one alone did nothing.", ["Keep both: precise, confusing", "One switch for each thing you would turn off"], "Two switches that only work together become one.", "Less to fine tune. Much less to explain."],
  [12, "Made-up data for anyone trying the hub", "Showing the hub to somebody meant showing them a real calendar.", ["Screenshots: safe, and dull", "The real hub with a made-up house behind it"], "Anyone trying it gets their own hub with an invented house, gone when they close it.", "The made-up house has to be kept tidy like a real one."],
];

const brain = {
  "me/house.md": ["The flat", "What fits where", "Two bedrooms, one long hall and a kitchen that faces west.\n\n- The fuse box is behind the coats.\n- The hall radiator needs bleeding every autumn.\n- The good screwdrivers live in [[workshop]]."],
  "me/biscuit.md": ["Biscuit", "Walks, food and the vet", "A small brown dog with opinions.\n\n- Breakfast at half seven, tea at quarter to six.\n- Booster every spring. Flea tablet on Saturdays.\n- Walks best along the harbour: see [[harbour-walks]]."],
  "me/cooking.md": ["Things worth cooking twice", "Dinners that worked", "- Tomato pasta with far more garlic than it says.\n- Lemon chickpeas on toast.\n- Soup from whatever is left."],
  "projects/home-hub.md": ["Home hub", "The server, the wall and Jarvis", "The thing that runs the house.\n\n- Next step: make the train page read well from the sofa.\n- Idea: a quiet hour when the wall goes dim.\n- Uses: [[sensors]], [[jarvis]]."],
  "projects/robot.md": ["Little rover", "Four wheels and a camera", "- Next step: softer tyres, the hard ones slip on the tiles.\n- Idea: let it find its own way back to the charger.\n- Learned in the simulator first: see [[learning-to-walk]]."],
  "projects/weather-clock.md": ["Weather clock", "A clock that shows the next six hours", "- Next step: a smaller case, printed in two halves.\n- Idea: a hand that points at the next dry hour.\n- Uses the same board as [[sensors]]."],
  "knowledge/sensors.md": ["Sensors that last", "Boards, batteries and sleep", "- Sleep between readings. A board that stays awake lasts a week.\n- Capacitive soil sensors outlive the cheap ones.\n- Every board names itself."],
  "knowledge/workshop.md": ["Workshop notes", "Filament, screws and glue", "- PLA for brackets indoors, PETG near the kettle.\n- M3 screws fix nearly everything."],
  "knowledge/learning-to-walk.md": ["Teaching a robot to walk", "What worked in the simulator", "- Short legs learn faster.\n- Score how far, then how tidily.\n- Forty generations is usually enough."],
  "knowledge/jarvis.md": ["How Jarvis answers", "Short, then more if asked", "- One sentence first.\n- He says when he doesn't know."],
  "ideas/harbour-walks.md": ["Harbour walks", "Routes that end near a café", "- Out along the wall and back through the gardens: 40 minutes.\n- The long way round: an hour and a half, with one steep bit."],
  "ideas/someday.md": ["Someday", "Good ideas without a date", "- A bench made from the old shelves.\n- A map of every walk so far.\n- A light that follows the sunset."],
};

const waiting = [
  [1, "The tyres need to be softer", "Tried the rover on the kitchen tiles. It slips on every turn.\n\n- TPU at 15% infill felt about right by hand.\n- Worth one test print before the full set."],
  [3, "A quieter evening wall", "After nine the wall feels too bright from the sofa.\n\n- Dim it to a third.\n- Keep the clock."],
];

const digest = (text) => `sha256:${createHash("sha256").update(text).digest("hex")}`;

export async function serverFiles({ now, put, load, dayOf, at, iso, isoShort, ago, back }) {
  const { hex, whole } = dice(7);
  const backedUp = now > at(0, "02:10") ? at(0, "02:04") : at(-1, "02:04");
  const hub = "/var/lib/home-hub";
  put(`${hub}/backup-last-run`, `${isoShort(backedUp)} ok\n`);
  put(`${hub}/backup-last-success`, `${isoShort(backedUp)}\n`);
  put(`${hub}/backup-drill.json`, { checkedAt: isoShort(at(-6, "03:30")), result: "pass", bytes: 48_213_770, step: null });
  put(`${hub}/updates.json`, { checkedAt: isoShort(now - 25 * minuteMs), total: 3, security: 0, reboot: false });
  put("/var/log/wifi-watchdog/reconnects.log", [74, 51, 29, 11].map((days) => `${isoShort(at(-days, "04:12"))} reconnected\n`).join(""));

  const { watchedImages } = await load("imagewatch/images.js");
  const running = Object.fromEntries(watchedImages.map((one) => [one.service, digest(one.service)]));
  put("/chores/results/image-digests.json", { checkedAt: isoShort(now - 3 * hourMs), running, pinned: [] });
  put("/data/image-updates.json", { checkedAt: iso(now - 3 * hourMs), latest: { ...running, jellyfin: digest("jellyfin next") }, why: {}, told: { jellyfin: digest("jellyfin next") } });

  const suites = [["api", 3184], ["mcp", 212], ["jarvis", 946], ["ears", 138]];
  const tested = suites.map(([name, count]) => `== ${name}\nℹ tests ${count}\nℹ pass ${count}\nℹ fail 0\n`).join("");
  for (const [job, when, seconds, text] of [["run-tests", at(-1, "21:40"), 412, tested], ["rebuild-api", at(-1, "21:52"), 96, "Building api\nApplied: 2 new routes\nHealthy after 6 seconds\n"], ["pull-images", at(-4, "19:10"), 148, "Everything was already up to date\n"]]) {
    const id = hex(16);
    put(`/chores/results/${id}.json`, { id, state: "done", job, exit: 0, timedOut: false, seconds, startedAt: isoShort(when), endedAt: isoShort(when + seconds * 1000), limitSeconds: 3600, why: null });
    put(`/chores/results/${id}.out`, text);
  }

  const commit = (text) => createHash("sha1").update(text).digest("hex");
  let commits = 0;
  let patches = 0;
  const history = back(221).slice(0, 220).flatMap((day, index) => {
    const more = [3, 1, 0, 4, 2, 0, 6, 5, 2, 0, 1, 3, 7, 4][(index * 5) % 14];
    if (more === 0) return [];
    commits += more;
    patches += Math.round(more * 0.6);
    return [[day, commits, patches]];
  });
  put("/data/patches/counts.json", { at: isoShort(at(-1, "22:05")), commits, patches, tests: suites.reduce((sum, [, count]) => sum + count, 0), days: history });
  const batches = [["softer-evening-wall", 3, 1], ["train-page-from-the-sofa", 2, 4], ["sensor-names", 1, 8], ["robots-learn-faster", 4, 13], ["tidier-lists", 2, 19]].reverse();
  let number = patches - batches.reduce((sum, [, count]) => sum + count, 0);
  const runs = batches.map(([name, count, days]) => {
    const first = number + 1;
    number += count;
    return { name, first, last: number, at: isoShort(at(-days, "21:30")), tip: commit(name) };
  });
  put("/data/patches/log.jsonl", runs.map(({ first, last, at: when, tip }) => `${JSON.stringify({ at: when, did: "apply", result: "ok", first, last, tip })}\n`).join(""));
  put("/data/patches/numbers.tsv", runs.map((run) => `${run.name}\tbatch\t${run.first}\n`).join(""));
  put("/data/patches/waiting.json", { at: isoShort(now - 2 * hourMs), next: number + 1, waiting: [{ name: "rover-finds-its-charger", patches: 2, why: "ready" }] });
  put("/data/patches/asked.txt", `${dayOf(-2)} Show tomorrow's first train on the goodnight page\n${dayOf(-5)} A bigger clock when music is playing\n`);

  for (const [index, [days, title, context, options, decision, after]] of records.entries()) {
    const number4 = String(index + 1).padStart(4, "0");
    const file = `${number4}-${title.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-")}.md`;
    put(`/decisions/${file}`, `# ${number4}. ${title}\n\n- Date: ${dayOf(-days)}\n- Status: accepted\n\n## Context\n${context}\n\n## Options considered\n${options.map((one) => `- ${one}`).join("\n")}\n\n## Decision\n${decision}\n\n## Confidence and the case against\nFairly sure. The strongest case against is that it's one more thing to look after.\n\n## Consequences\n${after}\n`);
  }

  const areas = Map.groupBy(Object.entries(brain), ([path]) => path.split("/")[0]);
  put("/brain/README.md", "# Notes\n\nA made-up notebook for the demo. Nobody real is in it.\n");
  const index = `# Index\n\n${[...areas].map(([area, notes]) => `## ${area[0].toUpperCase()}${area.slice(1)}\n\n${notes.map(([path, [title, about]]) => `- [${title}](${path}): ${about}`).join("\n")}`).join("\n\n")}\n`;
  for (const folder of ["/brain", "/jarvis/brain"]) put(`${folder}/index.md`, index);
  for (const [path, [title, about, text]] of Object.entries(brain)) for (const folder of ["/brain", "/jarvis/brain"]) put(`${folder}/${path}`, `# ${title}\n\n${about}.\n\n${text}\n`);
  put("/brain/roadmap.md", `# Roadmap\n\n## In progress\n\n- ${patches + 3}. The rover finds its own charger · ready to try\n- ${patches + 4}. A weather clock in a smaller case\n\n## Planned\n\n- A quiet hour for the wall · dim after nine\n- Show tomorrow's first train at goodnight\n- A map of every walk so far\n- Water the plants by themselves · needs a pump\n\n## Built\n\n- Sensors that name themselves\n- Robots learn three times faster\n\n## Applied\n\n- A softer wall in the evening\n- Trains you can read from the sofa\n- Tidier lists\n`);
  for (const [days, title, text] of waiting) put(`/memory/inbox/${dayOf(-days)}-${hex(6)}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.md`, `# ${title}\n\n${text}\n`);

  put("/expiry/items.json", { items: [["Passport", 412, "Renew online, allow three weeks"], ["Home insurance", 96, "Compare two quotes first"], ["Domain name", 203, null], ["Dog insurance", 148, null], ["Library card", 271, "Just show it at the desk"]].map(([name, days, note]) => ({ name, date: dayOf(days), ...(note === null ? {} : { note }) })) });
  put("/data/projects/next.json", { "example/home-hub": { text: "Make the train page read well from the sofa", at: ago(2, "21:10") }, "example/robot": { text: "Print softer tyres", at: ago(1, "20:30") }, "example/weather-clock": { text: "A smaller case, in two halves", at: ago(9, "19:00") } });

  const inLab = [["api", "node", 3184, 96], ["mcp", "node", 212, 14], ["jarvis", "node", 946, 41], ["ears", "python", 138, 22]];
  const mission = `${hub}/mission`;
  const nightOf = now > at(0, "05:30") ? 0 : -1;
  for (const [back1, names] of [[nightOf, ["0641-evening-dim.patch", "0642-dim-tests.patch"]], [nightOf - 2, ["0637-sensor-names.patch"]]]) {
    const began = at(back1, "03:10");
    const name = isoShort(began).replace(/[-:]/g, "");
    put(`${mission}/lab-try/${name}.json`, { kind: "lab-try", version: 1, id: name, startedAt: isoShort(began), finishedAt: isoShort(began + 236_000), seconds: 236, ok: true, base: commit(`base${back1}`), head: commit(`head${back1}`), stoppedAt: null, patches: names.map((one) => ({ name: one, applied: true, files: whole(2, 6), invisible: 0 })), suites: inLab.map(([suite, kind, tests, seconds]) => ({ name: suite, kind, ok: true, tests, pass: tests, fail: 0, cancelled: 0, skipped: 0, seconds })), hostTests: [["backup", 31, 9], ["hub-update", 44, 12]].map(([test, passed, seconds]) => ({ name: `${test}.test.sh`, ok: true, passed, failed: 0, seconds })), rehearsal: { ran: true, pages: Array.from({ length: 8 }, () => ({ shot: true, cspErrors: 0, scriptErrors: 0 })) } });
  }
  put(`${mission}/overnight/${dayOf(nightOf - 1)}.json`, { night: dayOf(nightOf - 1), result: "ran", started: isoShort(at(nightOf - 1, "23:45")), ended: isoShort(at(nightOf, "02:20")), waiting: 0, tasks: [] });
  put(`${mission}/pulled.json`, { at: isoShort(at(nightOf, "05:10")), ok: true, tries: 2, nights: 1 });
}
