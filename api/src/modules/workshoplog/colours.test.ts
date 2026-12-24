import assert from "node:assert/strict";
import { test } from "node:test";
import type { PrintItem } from "../printlist/printlist.js";
import { modelColours } from "./colours.js";
import type { LogEntry } from "./log.js";

const print = (hex: string | null) => ({ id: "0123456789ab", name: "hook", plate: 1, result: "finished", minutes: 9, grams: null, filament: { type: "PLA", colour: null, hex, brand: null, spool: null }, settings: null, cost: null }) as LogEntry["print"];
const entry = (at: string, model: LogEntry["model"], made: LogEntry["print"]): LogEntry => ({ id: "0123456789ac", kind: made === null ? "build" : "print", at, title: "hook", own: false, print: made, guide: null, model, tag: null, notes: "", worked: null, wrong: [], photos: [] });
const mine = (id: string) => ({ kind: "library", id, title: "Hook", by: "hand" }) as const;
const listed = (id: string) => ({ kind: "list", id, title: "Hook", by: "name" }) as const;
const item = (id: string, model: string | null): PrintItem => ({ id, text: "A hook", at: "2026-12-20T10:00:00.000Z", note: null, done: null, model: model === null ? null : { id: model, title: "Hook" } });

test("a model's colour is the filament of its newest print that knows one, tied to it straight or through the print list", () => {
  const entries = [entry("2026-12-20T10:00:00.000Z", mine("000000aa"), print("#FFFFFF")), entry("2026-12-22T10:00:00.000Z", mine("000000aa"), print("#E2572B")), entry("2026-12-23T10:00:00.000Z", mine("000000aa"), print(null)), entry("2026-12-21T10:00:00.000Z", listed("000000b1"), print("#161616")), entry("2026-12-21T10:00:00.000Z", listed("000000b2"), print("#00FF00")), entry("2026-12-21T10:00:00.000Z", listed("000000b3"), print("#00FF00")), entry("2026-12-24T10:00:00.000Z", mine("000000aa"), null), entry("2026-12-24T10:00:00.000Z", null, print("#00FF00"))];
  assert.deepEqual([...modelColours(entries, [item("000000b1", "000000bb"), item("000000b2", null)])], [["000000aa", "#e2572b"], ["000000bb", "#161616"]]);
  assert.deepEqual([...modelColours([], [])], []);
});
