import assert from "node:assert/strict";
import { test } from "node:test";
import type { Reminder } from "../reminders/reminders.js";
import { cutWords, rememberDays, rememberFliesShown, rememberItemsShown, rememberNotes, rememberPage, rememberTextMost } from "./remember.js";

const now = new Date("2026-11-30T14:00:00.000Z");

function reminder(id: string, text: string, fields: Partial<Reminder> = {}): Reminder {
  const at = fields.at === undefined ? "2026-11-30T20:00:00.000Z" : fields.at;
  return { id, text, kind: "reminder", mode: null, first: at ?? "2026-11-30T09:00:00.000Z", at, repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-11-29T10:00:00.000Z", ...fields };
}

const kept: Reminder[] = [
  reminder("0000000b", "Bins out", { at: "2026-11-30T20:00:00.000Z", repeat: "daily" }),
  reminder("0000000a", "Take the laundry out", { at: "2026-11-30T14:34:00.000Z" }),
  reminder("0000000c", "Order the new mic", { at: "2026-12-01T09:00:00.000Z" }),
  reminder("0000000d", "Ring the garage", { at: null, snoozedTo: "2026-12-01T18:00:00.000Z", firedAt: "2026-11-30T10:00:00.000Z" }),
  reminder("0000000e", "Water the plants", { at: null, firedAt: "2026-11-30T09:00:00.000Z" }),
  reminder("0000000f", "Try look-ups on auto", { at: "2026-12-03T12:00:00.000Z", repeat: "weekly" }),
  reminder("00000010", "Move the room round", { at: "2026-12-06T23:30:00.000Z" }),
  reminder("00000011", "Book the boiler service", { at: "2026-12-07T09:00:00.000Z" }),
  reminder("00000012", "Bedtime", { kind: "mode", mode: "bedtime", at: "2026-11-30T22:00:00.000Z" }),
];

test("reminders are laid out by London day, today, tomorrow and the rest of the week, soonest first, with the next one due marked and the rest counted as later", () => {
  const page = rememberPage(kept, { count: 3, days: ["2026-11-28", "2026-11-29", null] }, false, now);
  assert.deepEqual(Object.keys(page).sort(), ["columns", "guest", "kind", "later", "notes"]);
  assert.deepEqual([page.kind, page.guest, page.later], ["remember", false, 1]);
  assert.deepEqual(page.columns.map((column) => column.day), [...rememberDays]);
  assert.deepEqual(page.columns.map((column) => [column.count, column.items.map((item) => item.text)]), [
    [3, ["Water the plants", "Take the laundry out", "Bins out"]],
    [2, ["Order the new mic", "Ring the garage"]],
    [2, ["Try look-ups on auto", "Move the room round"]],
  ]);
  assert.deepEqual(page.columns[0].items[0], { text: "Water the plants", at: "2026-11-30T09:00:00.000Z", repeat: null, snoozed: false, wentOff: true, next: false }, "one that went off and wasn't done or snoozed stays on today, with when it went off");
  assert.deepEqual(page.columns[0].items[1], { text: "Take the laundry out", at: "2026-11-30T14:34:00.000Z", repeat: null, snoozed: false, wentOff: false, next: true });
  assert.deepEqual(page.columns[0].items[2], { text: "Bins out", at: "2026-11-30T20:00:00.000Z", repeat: "daily", snoozed: false, wentOff: false, next: false });
  assert.deepEqual(page.columns[1].items[1], { text: "Ring the garage", at: "2026-12-01T18:00:00.000Z", repeat: null, snoozed: true, wentOff: false, next: false }, "a snoozed one is placed by when it's snoozed to");
  assert.equal(page.columns.flatMap((column) => column.items).filter((item) => item.next).length, 1, "only one glows");
  assert.ok(!JSON.stringify(page).includes("Bedtime"), "a timed mode switch isn't something to remember");
  assert.ok(!JSON.stringify(page).includes("boiler"), "one more than a week away is only counted");
  for (const column of page.columns) for (const item of column.items) assert.deepEqual(Object.keys(item).sort(), ["at", "next", "repeat", "snoozed", "text", "wentOff"]);
  assert.deepEqual(page.notes, { state: "ok", count: 3, days: ["2026-11-28", "2026-11-29", null] });
});

test("in guest mode the page keeps the times and drops every reminder's words", () => {
  const page = rememberPage(kept, { count: 1, days: ["2026-11-29"] }, true, now);
  assert.equal(page.guest, true);
  const items = page.columns.flatMap((column) => column.items);
  assert.equal(items.length, 7);
  assert.ok(items.every((item) => item.text === null));
  for (const words of ["Bins", "laundry", "mic", "garage", "plants", "look-ups", "room"]) assert.ok(!JSON.stringify(page).includes(words), words);
  assert.deepEqual(items.map((item) => item.at), rememberPage(kept, null, false, now).columns.flatMap((column) => column.items.map((item) => item.at)));
});

test("a day is London's day, so a reminder just after midnight in summer is tomorrow's", () => {
  const summer = new Date("2026-07-01T22:30:00.000Z");
  const page = rememberPage([reminder("00000001", "Late one", { at: "2026-07-01T23:30:00.000Z" }), reminder("00000002", "Early one", { at: "2026-07-01T22:50:00.000Z" })], undefined, false, summer);
  assert.deepEqual(page.columns.map((column) => column.items.map((item) => item.text)), [["Early one"], ["Late one"], []]);
});

test("each column shows at most five and counts the rest, and words are tidied and cut to 40 characters", () => {
  const many = Array.from({ length: 8 }, (_, i) => reminder(`000000${(i + 16).toString(16)}`, i === 0 ? "A very long reminder about something that goes on and on and on" : `Tidy\u200b up\n${i}`, { at: new Date(Date.parse("2026-11-30T15:00:00.000Z") + i * 60_000).toISOString() }));
  const page = rememberPage(many, undefined, false, now);
  assert.equal(page.columns[0].count, 8);
  assert.equal(page.columns[0].items.length, rememberItemsShown);
  const first = page.columns[0].items[0].text ?? "";
  assert.equal(first.length, rememberTextMost);
  assert.ok(first.endsWith("\u2026"));
  assert.equal(page.columns[0].items[1].text, "Tidy up 1");
  assert.deepEqual(rememberPage([], undefined, false, now).columns.map((column) => [column.count, column.items.length]), [[0, 0], [0, 0], [0, 0]]);
});

test("notes come from the fireflies' own count and days: off when they're off, failed when unread, at most six days, never more than the count", () => {
  assert.deepEqual(rememberNotes(undefined), { state: "off", count: 0, days: [] });
  assert.deepEqual(rememberNotes(null), { state: "failed", count: 0, days: [] });
  assert.deepEqual(rememberNotes("failed"), { state: "failed", count: 0, days: [] });
  const twelve = Array.from({ length: 12 }, (_, i) => `2026-11-${String(i + 10).padStart(2, "0")}`);
  const notes = rememberNotes({ count: 40, days: twelve });
  assert.equal(notes.days.length, rememberFliesShown);
  assert.deepEqual(notes.days, twelve.slice(-6), "the newest six");
  assert.equal(notes.count, 40);
  assert.deepEqual(rememberNotes({ count: 0, days: [] }), { state: "ok", count: 0, days: [] });
  assert.deepEqual(rememberNotes({ count: 2, days: ["2026-11-29", "a file name.md"] }).days, ["2026-11-29", null], "anything that isn't a date is dropped to unknown");
});

test("words are cut by code points, so an emoji is never split in half", () => {
  const smile = "\u{1f600}";
  const long = `${"x".repeat(38)}${smile}${smile}${smile}`;
  assert.equal([...long].length, 41);
  const cut = cutWords(long, rememberTextMost);
  assert.equal(cut, `${"x".repeat(38)}${smile}\u2026`);
  assert.equal([...cut].length, rememberTextMost);
  assert.doesNotMatch(cut, /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/, "no half an emoji");
  assert.equal(cutWords(`${"x".repeat(39)}${smile}`, rememberTextMost), `${"x".repeat(39)}${smile}`, "40 code points fit whole, though it's 41 UTF-16 units");
  const page = rememberPage([reminder("00000001", long, { at: "2026-11-30T15:00:00.000Z" })], undefined, false, now);
  assert.equal(page.columns[0].items[0].text, cut);
});

const fixtureReminders: Reminder[] = [
  reminder("0000000a", "Water the plants", { at: null, firedAt: "2026-11-30T09:00:00.000Z" }),
  reminder("0000000b", "Take the laundry out", { at: "2026-11-30T14:34:00.000Z" }),
  reminder("0000000c", "Bins out", { at: "2026-11-30T20:00:00.000Z", repeat: "daily" }),
  reminder("0000000d", "Order the new mic", { at: "2026-12-01T08:30:00.000Z" }),
  reminder("0000000e", "Sign up for the forecast key", { at: null, snoozedTo: "2026-12-01T17:30:00.000Z", firedAt: "2026-11-30T10:00:00.000Z" }),
  reminder("0000000f", "Look at the security patches", { at: "2026-12-01T19:00:00.000Z" }),
  reminder("00000010", "Try look-ups on auto", { at: "2026-12-03T12:00:00.000Z", repeat: "weekly" }),
  reminder("00000011", "Move the room round", { at: "2026-12-05T10:00:00.000Z" }),
  reminder("00000012", "Book the boiler service", { at: "2026-12-09T09:00:00.000Z" }),
  reminder("00000013", "Bedtime", { kind: "mode", mode: "bedtime", at: "2026-11-30T22:00:00.000Z" }),
];

test("the hub's fixtures in hub/wall-remember.test.js are this code's real output, pasted", () => {
  assert.equal(JSON.stringify(rememberPage(fixtureReminders, { count: 9, days: ["2026-11-24", "2026-11-26", "2026-11-28", "2026-11-29", null, "2026-11-30"] }, false, now)), '{"kind":"remember","guest":false,"columns":[{"day":"today","count":3,"items":[{"text":"Water the plants","at":"2026-11-30T09:00:00.000Z","repeat":null,"snoozed":false,"wentOff":true,"next":false},{"text":"Take the laundry out","at":"2026-11-30T14:34:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":true},{"text":"Bins out","at":"2026-11-30T20:00:00.000Z","repeat":"daily","snoozed":false,"wentOff":false,"next":false}]},{"day":"tomorrow","count":3,"items":[{"text":"Order the new mic","at":"2026-12-01T08:30:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false},{"text":"Sign up for the forecast key","at":"2026-12-01T17:30:00.000Z","repeat":null,"snoozed":true,"wentOff":false,"next":false},{"text":"Look at the security patches","at":"2026-12-01T19:00:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false}]},{"day":"week","count":2,"items":[{"text":"Try look-ups on auto","at":"2026-12-03T12:00:00.000Z","repeat":"weekly","snoozed":false,"wentOff":false,"next":false},{"text":"Move the room round","at":"2026-12-05T10:00:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false}]}],"later":1,"notes":{"state":"ok","count":9,"days":["2026-11-24","2026-11-26","2026-11-28","2026-11-29",null,"2026-11-30"]}}');
  assert.equal(JSON.stringify(rememberPage(fixtureReminders, { count: 2, days: ["2026-11-29", "2026-11-30"] }, true, now)), '{"kind":"remember","guest":true,"columns":[{"day":"today","count":3,"items":[{"text":null,"at":"2026-11-30T09:00:00.000Z","repeat":null,"snoozed":false,"wentOff":true,"next":false},{"text":null,"at":"2026-11-30T14:34:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":true},{"text":null,"at":"2026-11-30T20:00:00.000Z","repeat":"daily","snoozed":false,"wentOff":false,"next":false}]},{"day":"tomorrow","count":3,"items":[{"text":null,"at":"2026-12-01T08:30:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false},{"text":null,"at":"2026-12-01T17:30:00.000Z","repeat":null,"snoozed":true,"wentOff":false,"next":false},{"text":null,"at":"2026-12-01T19:00:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false}]},{"day":"week","count":2,"items":[{"text":null,"at":"2026-12-03T12:00:00.000Z","repeat":"weekly","snoozed":false,"wentOff":false,"next":false},{"text":null,"at":"2026-12-05T10:00:00.000Z","repeat":null,"snoozed":false,"wentOff":false,"next":false}]}],"later":1,"notes":{"state":"ok","count":2,"days":["2026-11-29","2026-11-30"]}}');
});

type Shape = "text" | "wordsOrNull" | "instant" | "date" | "boolean" | "count" | readonly (string | null)[] | { readonly [key: string]: Shape } | { readonly list: Shape; readonly most: number } | { readonly orNull: Shape };

const itemShape = { text: "wordsOrNull", at: "instant", repeat: ["daily", "weekdays", "weekly", null], snoozed: "boolean", wentOff: "boolean", next: "boolean" } as const;
const pageShape = {
  kind: ["remember"],
  guest: "boolean",
  columns: { list: { day: [...rememberDays], count: "count", items: { list: itemShape, most: rememberItemsShown } }, most: 3 },
  later: "count",
  notes: { state: ["ok", "off", "failed"], count: "count", days: { list: { orNull: "date" }, most: rememberFliesShown } },
} as const;

function fits(value: unknown, shape: Shape, where: string): void {
  if (Array.isArray(shape)) return assert.ok((shape as readonly unknown[]).includes(value), `${where} is one of ${JSON.stringify(shape)}`);
  if (typeof shape === "string") {
    const ok = {
      text: typeof value === "string",
      wordsOrNull: value === null || (typeof value === "string" && value.length > 0 && [...value].length <= rememberTextMost && value.trim() === value),
      instant: typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value),
      date: typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value),
      boolean: typeof value === "boolean",
      count: typeof value === "number" && Number.isInteger(value) && value >= 0,
    }[shape];
    return assert.ok(ok, `${where} is ${shape}: ${JSON.stringify(value)}`);
  }
  const record = shape as Record<string, Shape>;
  if ("orNull" in record) return value === null ? undefined : fits(value, record.orNull, where);
  if ("list" in record && "most" in record && Object.keys(record).length === 2) {
    assert.ok(Array.isArray(value) && value.length <= (record.most as unknown as number), `${where} is a list of at most ${String(record.most)}`);
    return (value as unknown[]).forEach((one, i) => fits(one, record.list, `${where}[${i}]`));
  }
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value), `${where} is an object`);
  assert.deepEqual(Object.keys(value).sort(), Object.keys(record).sort(), `${where} has exactly the keys the hub takes`);
  for (const key of Object.keys(record)) fits((value as Record<string, unknown>)[key], record[key], `${where}.${key}`);
}

test("every remember page has exactly the keys and types the hub's isRememberPage takes", () => {
  const pages = [
    rememberPage(fixtureReminders, { count: 9, days: ["2026-11-24", null] }, false, now),
    rememberPage(fixtureReminders, { count: 2, days: ["2026-11-29"] }, true, now),
    rememberPage([], undefined, false, now),
    rememberPage(kept, null, false, now),
    rememberPage([reminder("00000001", `${"x".repeat(60)}\u{1f600}`), reminder("00000002", "\u200b  \n  spaced  ")], "failed", false, now),
  ];
  for (const [i, page] of pages.entries()) fits(page, pageShape, `page ${i}`);
});
