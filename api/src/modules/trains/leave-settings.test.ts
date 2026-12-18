import assert from "node:assert/strict";
import { test } from "node:test";
import type { AlertSettings } from "./alerts.js";
import { defaultLeaveLink, readLeave, readLeaveLink } from "./leave-settings.js";

const alerts: AlertSettings = { days: ["tue"], start: 7 * 60, end: 8 * 60 + 30, reminder: 6 * 60 + 45 };
const base = { trainAlerts: true, alerts };
const all = { LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12", LEAVE_SPARE_MINUTES: "4" };

test("off, and never an error, until the train and the walk are both set; LEAVE_TRAIN alone is kept for the change watch", () => {
  assert.deepEqual(readLeave({}, base), { settings: null, notAllowed: [] });
  for (const left of ["on", "off", "yes"]) assert.deepEqual(readLeave({ LEAVE_NUDGE: left }, base), { settings: null, notAllowed: [] }, left);
  assert.deepEqual(readLeave({ LEAVE_WALK_MINUTES: "12" }, base), { settings: null, notAllowed: [] }, "the walk with no train of yours");
  assert.deepEqual(readLeave({ LEAVE_TRAIN: "07:14" }, base).settings, { nudge: false, train: "07:14", walk: 0, spare: 0, link: null });
  assert.equal(readLeave({ LEAVE_TRAIN: "07:14" }, { ...base, trainAlerts: false }).settings, null, "nothing to follow without the train alerts");
});

test("it's there with the train alerts, the train and the walk, whatever a line left for LEAVE_NUDGE says; the spare minutes default to none and the button to the hub's address", () => {
  assert.deepEqual(readLeave(all, base).settings, { nudge: true, train: "07:14", walk: 12, spare: 4, link: defaultLeaveLink });
  assert.deepEqual(readLeave({ ...all, LEAVE_SPARE_MINUTES: undefined, LEAVE_APP_URL: "none" }, base).settings, { nudge: true, train: "07:14", walk: 12, spare: 0, link: null });
  assert.equal(readLeave({ ...all, LEAVE_APP_URL: "https://hub.test/app/" }, base).settings?.link, "https://hub.test/app/");
  assert.deepEqual(readLeave(all, { ...base, trainAlerts: false }), { settings: null, notAllowed: [] }, "and plainly off without the alerts");
  for (const left of ["on", "off", "yes"]) assert.deepEqual(readLeave({ ...all, LEAVE_NUDGE: left }, base), readLeave(all, base), left);
});

test("bad values are refused with what's allowed", () => {
  const refused = (more: Record<string, string>) => readLeave({ ...all, ...more }, base).notAllowed;
  for (const value of ["7:14", "soon", "24:00"]) assert.match(refused({ LEAVE_TRAIN: value })[0] ?? "", /^LEAVE_TRAIN \(your usual train's time/, value);
  assert.deepEqual(refused({ LEAVE_TRAIN: "06:59" }), ["LEAVE_TRAIN (a train inside TRAIN_ALERT_WINDOW)"]);
  assert.deepEqual(refused({ LEAVE_TRAIN: "08:30" }), []);
  for (const value of ["0", "61", "1.5", "ten"]) assert.match(refused({ LEAVE_WALK_MINUTES: value })[0] ?? "", /^LEAVE_WALK_MINUTES/, value);
  for (const value of ["31", "-1", "x"]) assert.match(refused({ LEAVE_SPARE_MINUTES: value })[0] ?? "", /^LEAVE_SPARE_MINUTES/, value);
  assert.equal(readLeave({ ...all, LEAVE_SPARE_MINUTES: "0" }, base).settings?.spare, 0);
  for (const value of ["http://hub.test/", "https://user:pw@hub.test/", "https://hub.test/?a=1", "https://hub.test/#x", "https://hub.test/a,b", "https://hub.test/a;b", "hub.test"]) assert.match(refused({ LEAVE_APP_URL: value })[0] ?? "", /^LEAVE_APP_URL/, value);
  assert.equal(readLeaveLink("https://hub.test"), "https://hub.test/");
});
