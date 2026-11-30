import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { isOfficeDays, trainCardShown } from "./office-day.js";

const day = (office, oneOff = false) => ({ day: "2026-12-01", weekday: "tue", office, oneOff });

test("the API's office days are read strictly", () => {
  assert.equal(isOfficeDays({ days: ["tue", "thu"], today: day(true), tomorrow: day(false), oneOffs: [] }), true);
  for (const bad of [null, [], {}, { days: "tue", today: day(true), tomorrow: day(true) }, { days: [], today: { ...day(true), office: "yes" }, tomorrow: day(true) }, { days: [], today: day(true) }]) assert.equal(isOfficeDays(bad), false, JSON.stringify(bad));
});

test("the next-train card hides only on a home day, and shows as before with office days off or unreadable", () => {
  assert.equal(trainCardShown(200, { days: ["tue"], today: day(false), tomorrow: day(true) }), false);
  assert.equal(trainCardShown(200, { days: ["tue"], today: day(true, true), tomorrow: day(false) }), true);
  assert.equal(trainCardShown(404, { error: "Office days are switched off" }), true);
  assert.equal(trainCardShown(200, { nonsense: true }), true);
  assert.equal(trainCardShown(0, null), true);
});

test("on a home day the Reminders card, alone in its pair once the train card is hidden, spans the full width", () => {
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(style, /\.pair:not\(:has\(> :not\(\[hidden\]\) ~ :not\(\[hidden\]\)\)\) \{\n  grid-template-columns: minmax\(0, 1fr\);\n\}/);
});
