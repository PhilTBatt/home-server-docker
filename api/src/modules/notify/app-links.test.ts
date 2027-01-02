import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { reportReadyPing } from "../canvas/report.js";
import { capNotification, digestNotification, watchingNotification } from "../deals/alert.js";
import { floodAlert, newDeviceAlert } from "../devices/devices.js";
import { worthReadingNote } from "../email/daily.js";
import { lookDoneNote } from "../email/look.js";
import { warningFor } from "../expiry/checker.js";
import { updatesNotification } from "../imagewatch/watch.js";
import { inboxBuzz } from "../inbox/routes.js";
import { lockedNote, pinSetNote, undoneNote } from "../lockdown/lockdown.js";
import { suggestion } from "../lockdown/suggest.js";
import { heldNotification } from "../modes/modes.js";
import { findNotification } from "../phone/routes.js";
import { printNotification } from "../printer/ping.js";
import { nightlyNotification } from "../chores/nightly.js";
import { spendNotification } from "../spend/spend.js";
import { changeNotification } from "../trains/alerts.js";
import { journeyReminder } from "../trains/journey-alerts.js";
import { expiredNotification, firedNotification } from "../watchers/kinds.js";
import { trainNotification, type TrainReading } from "../watchers/train.js";
import { appLinks } from "./app-links.js";
import { batchNotification } from "./batch.js";
import { notificationFor, safeLink, viewAction, type Notification } from "./notifier.js";

const source = join(import.meta.dirname, "..", "..", "..", "src");

const opens: Record<string, string> = {
  "benchcam/setup.ts": "Build with Jarvis, at the build that's open, where only his tap starts the camera",
  "canvas/report.ts": "Pages from Claude, on Jarvis's page",
  "chores/nightly.ts": "nothing: last night's tests are only on Home's Good morning card, while the morning runs",
  "deals/alert.ts": "the listing, or Deals",
  "devices/devices.ts": "Every device",
  "disruptions/disruptions.ts": "Travel, at Now",
  "door/notes.ts": "My room",
  "email/daily.ts": "Calendar, at Email",
  "email/look.ts": "Calendar, at Email",
  "expiry/checker.ts": "Security",
  "imagewatch/watch.ts": "Updates",
  "inbox/routes.ts": "Jarvis's inbox",
  "lockdown/lockdown.ts": "Security",
  "lockdown/suggest.ts": "Security",
  "memwatch/use.ts": "Health",
  "modes/modes.ts": "Home, since it's several at once",
  "sensors/window-cold.ts": "My room",
  "notify/batch.ts": "Home, since it's several at once",
  "notify/daily.ts": "Health",
  "notify/notifier.ts": "Health",
  "phone/routes.ts": "nothing: it's the phone ringing to be found",
  "filament/climate.ts": "Workshop, where the Filament card shows the box and how long each spool has been out",
  "printer/ping.ts": "Workshop, where the Printer card shows the last picture behind the login",
  "printer/watch.ts": "Workshop, where the Printer card shows the picture Jarvis judged, behind the login",
  "printer/upkeep.ts": "Workshop, where the Upkeep card has the job that's due and its steps",
  "reminders/reminders.ts": "Lists, at Reminders",
  "roadmap/apply.ts": "Jarvis's inbox, where the zips are",
  "spend/spend.ts": "nothing: what Jarvis spends has no page in the app",
  "system/backup-watch.ts": "Health",
  "trains/alerts.ts": "Travel, at Now",
  "trains/journey-alerts.ts": "Travel, at Now",
  "trains/leave.ts": "Travel, at Now, or the address in LEAVE_APP_URL",
  "watchers/kinds.ts": "Downloads, Health or Watching",
  "watchers/train.ts": "Travel, at Now",
  "zips/routes.ts": "Jarvis's inbox, where the waiting zips are",
};

function files(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
}

test("every file that makes a phone notification says here what a tap on it opens, and uses the app's links for it", () => {
  const modules = join(source, "modules");
  const senders = files(modules).filter((name) => {
    const text = readFileSync(join(modules, name), "utf8");
    return /\bNotification\b|swapNotification/.test(text) && /\btags: (?:"|drop \? ")/.test(text);
  });
  assert.deepEqual(senders.sort(), Object.keys(opens).sort());
  for (const [name, what] of Object.entries(opens)) assert.equal(readFileSync(join(modules, name), "utf8").includes("appLinks."), !what.startsWith("nothing"), name);
});

test("the hub's address with a page in it is written in one place", () => {
  const found = files(source).filter((name) => /hub\.home\/#/.test(readFileSync(join(source, name), "utf8")));
  assert.deepEqual(found, []);
  for (const link of Object.values(appLinks)) {
    assert.match(link, /^https:\/\/hub\.home\/(?:#[a-z]+(?:\/[a-z]+)?)?$/, "only the path: no id, no words, nothing after a ?");
    assert.equal(safeLink(link), link);
    assert.equal(viewAction({ label: "Open the hub", url: link }), `view, Open the hub, ${link}, clear=true`);
  }
});

test("each notification opens its page", () => {
  const readings = { disk: { freeGB: 149, totalGB: 1000 } } as Parameters<typeof firedNotification>[1];
  const clicks = (notes: (Notification | null)[]) => notes.map((note) => note?.click);
  const day = new Date("2026-12-14T08:05:00.000Z");
  assert.deepEqual(clicks([lockedNote, pinSetNote, undoneNote, suggestion({ reason: "wrong logins", count: 12 }), warningFor([{ name: "A key", date: "2026-12-21", note: null, daysLeft: 7, overdue: false }])]), Array(5).fill(appLinks.security));
  assert.deepEqual([lockedNote.view?.url, suggestion({ reason: "new device away", count: 1 }).view?.url], [appLinks.security, appLinks.security]);
  assert.deepEqual(clicks([newDeviceAlert(1), newDeviceAlert(30), floodAlert()]), Array(3).fill(appLinks.everyDevice));
  assert.deepEqual(clicks([updatesNotification(["jellyfin"]), updatesNotification(["jellyfin"], ["jellyfin"])]), Array(2).fill(appLinks.updates));
  assert.deepEqual(clicks([changeNotification(["late"], false), changeNotification(["gone"], true), journeyReminder({ journeys: [], walk: 5, messages: [] } as unknown as Parameters<typeof journeyReminder>[0], { start: 420, end: 540 }, 400)]), Array(3).fill(appLinks.travel));
  assert.deepEqual(clicks([notificationFor([], [{ code: "disk-low", message: "Disk is low." }]), notificationFor(["disk-low"], [])]), Array(2).fill(appLinks.health));
  assert.deepEqual(clicks([batchNotification([{ at: day.toISOString(), title: "Two things" }], 1), heldNotification([], 0, 2)]), Array(2).fill(appLinks.home));
  assert.deepEqual(clicks([inboxBuzz]), [appLinks.inbox]);
  assert.deepEqual(clicks([lookDoneNote(0), lookDoneNote(23), worthReadingNote(1), worthReadingNote(3)]), Array(4).fill(appLinks.email));
  const printed = { name: "hook", minutes: 95, layer: 12, layers: 40, errors: [], hot: false };
  assert.deepEqual(clicks([printNotification({ ...printed, result: "finished" }), printNotification({ ...printed, result: "failed" })]), [appLinks.printer, appLinks.printer]);
  assert.deepEqual(clicks([reportReadyPing]), [appLinks.claudePages]);
  assert.deepEqual(clicks([digestNotification([], false), capNotification(20), watchingNotification([], false)]), [appLinks.deals, appLinks.deals, appLinks.dealSearches]);
  assert.deepEqual(clicks([firedNotification({ kind: "download-finished", name: "alpha" }, {}), firedNotification({ kind: "disk-free-below", percent: 15 }, readings), expiredNotification({ kind: "disk-free-below", percent: 15 }, 24, false)]), [appLinks.downloads, appLinks.health, appLinks.watching]);
  const train = { kind: "train-due", at: "08:31", booked: "08:31", side: "leave", minutes: 10 } as unknown as Parameters<typeof trainNotification>[0];
  const read = (more: Partial<TrainReading>) => trainNotification(train, { cancelled: false, gone: false, expectedMs: day.getTime(), late: null, platform: "2", ...more } as TrainReading, day.getTime());
  assert.deepEqual(clicks([read({}), read({ cancelled: true }), read({ gone: true }), expiredNotification(train, 24, false)]), [appLinks.travel, appLinks.travel, appLinks.travel, appLinks.watching]);
  const spent = spendNotification({ day: { date: "2026-12-14", usd: 1 }, month: { month: "2026-12", usd: 1 }, limits: { day: 1, month: 20 } } as unknown as Parameters<typeof spendNotification>[0], { period: "day", percent: 100 });
  const nightly = nightlyNotification({ state: "failed", failed: ["api"], timedOut: false } as unknown as Parameters<typeof nightlyNotification>[0]);
  assert.deepEqual(clicks([findNotification, spent, nightly]), [undefined, undefined, undefined]);
});
