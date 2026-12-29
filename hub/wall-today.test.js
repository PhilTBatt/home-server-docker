// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { farGap, isTodayPage, labelGap, labelWidth, mostLabels, riverEnd, riverStart, riverX, riverY, sourceOf, sources, tickY, todayView } from "./wall-today.js";

/**
 * @param {Partial<import("./wall-today.js").TodayPage>} [over]
 * @returns {import("./wall-today.js").TodayPage}
 */
function page(over = {}) {
  return {
    kind: "today",
    day: "2026-11-28",
    now: "21:30",
    span: 1290,
    hours: [{ text: "00:00", minute: 0 }, { text: "06:00", minute: 360 }, { text: "12:00", minute: 720 }, { text: "18:00", minute: 1080 }],
    events: [
      { seq: 1, kind: "hub.started", title: "The hub started", time: "03:00", minute: 180 },
      { seq: 2, kind: "morning.up", title: "Up for the morning, by voice", time: "06:40", minute: 400 },
      { seq: 3, kind: "trains.changed", title: "A train you watch changed", time: "07:14", minute: 434 },
      { seq: 4, kind: "mode.switched", title: "Mode: Gaming, by voice", time: "17:40", minute: 1060 },
      { seq: 5, kind: "phone.rang", title: "Your phone was rung", time: "19:05", minute: 1145 },
    ],
    more: 0,
    reach: "home",
    ...over,
  };
}

test("the day's page is checked before it's drawn", () => {
  assert.equal(isTodayPage(page()), true);
  const good = page();
  const one = good.events[0];
  for (const bad of [
    null,
    { ...good, kind: "timeline" },
    { ...good, day: "28 Nov" },
    { ...good, now: "24:00" },
    { ...good, span: 59 },
    { ...good, span: 1501 },
    { ...good, more: -1 },
    { ...good, reach: "guest" },
    { ...good, hours: [{ text: "6am", minute: 360 }] },
    { ...good, hours: [{ text: "06:00", minute: 1501 }] },
    { ...good, hours: [...good.hours, good.hours[0]] },
    { ...good, events: [{ ...one, seq: 0 }] },
    { ...good, events: [{ ...one, kind: "Hub Started" }] },
    { ...good, events: [{ ...one, title: "" }] },
    { ...good, events: [{ ...one, title: "x".repeat(101) }] },
    { ...good, events: [{ ...one, time: "3:00" }] },
    { ...good, events: [{ ...one, minute: 1501 }] },
    { ...good, events: Array.from({ length: 201 }, (_, i) => ({ ...one, seq: i + 1 })) },
  ]) assert.equal(isTodayPage(bad), false, JSON.stringify(bad)?.slice(0, 90));
  assert.equal(isTodayPage({ ...good, events: [] }), true);
});

test("each kind of event has its source and colour, and a kind the wall doesn't know is Other", () => {
  assert.deepEqual(sourceOf("mode.switched"), { name: "Modes", tone: "cyan" }, "a fixed colour, not the mode's own, so it never matches another source");
  assert.deepEqual(sourceOf("phone.rang"), { name: "Find my phone", tone: "warm" });
  assert.deepEqual(sourceOf("backup.done"), { name: "Other", tone: "grey" });
  assert.deepEqual(sourceOf("toString"), { name: "Other", tone: "grey" });
});

test("every kind the hub's feed can post has a source on the wall, coloured as the day's board draws it", () => {
  const kinds = ["hub.started", "mode.switched", "reminder.due", "trains.changed", "phone.rang", "session.waiting", "screen.paired", "projector.switched", "morning.up", "backup.ran", "container.stopped", "container.started", "container.unhealthy", "monitor.down", "monitor.up", "note.arrived", "deal.found", "lookup.finished", "watcher.fired", "spend.warned", "reminder.snoozed", "dogs.fed", "dogs.walked", "game.achievement", "sound.heard", "print.started", "print.finished", "print.failed", "print.watch.paused", "printer.power"];
  assert.deepEqual([...kinds].sort(), Object.keys(sources).sort());
  for (const kind of kinds) assert.equal(isTodayPage({ ...page(), events: page().events.map((/** @type {any} */ one) => ({ ...one, kind })) }), true, `the wall takes a day with ${kind}`);
  assert.deepEqual(sourceOf("spend.warned"), { name: "Jarvis's spend", tone: "warm" });
  for (const kind of ["dogs.fed", "dogs.walked"]) assert.deepEqual(sourceOf(kind), { name: "The dogs", tone: "soft" }, kind);
  assert.deepEqual(sourceOf("backup.ran"), { name: "Backups", tone: "mint" });
  for (const kind of ["container.stopped", "container.started", "container.unhealthy", "monitor.down", "monitor.up", "watcher.fired"]) assert.deepEqual(sourceOf(kind), { name: "Health and watchers", tone: "yellow" }, kind);
  assert.deepEqual(sourceOf("note.arrived"), { name: "The brain", tone: "purple" });
  assert.deepEqual(sourceOf("deal.found"), { name: "Deals", tone: "mint" });
  assert.deepEqual(sourceOf("lookup.finished"), { name: "Look-ups", tone: "blue" });
  const tones = new Set(["cyan", "yellow", "mint", "blue", "warm", "purple", "soft", "grey"]);
  assert.ok(Object.values(sources).every((one) => tones.has(one.tone)));
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  for (const tone of tones) assert.ok(css.includes(`.td-drop.t-${tone},`), tone);
});

test("a day with a container, a monitor and a watcher counts them as one source in the key", () => {
  const view = todayView(page({ events: [
    { seq: 1, kind: "container.stopped", title: "sonarr stopped", time: "04:12", minute: 252 },
    { seq: 2, kind: "monitor.down", title: "A Kuma monitor went down", time: "04:13", minute: 253 },
    { seq: 3, kind: "watcher.fired", title: "Watcher 0000000b fired", time: "21:10", minute: 1270 },
    { seq: 4, kind: "backup.ran", title: "The backup ran", time: "21:20", minute: 1280 },
  ] }));
  assert.deepEqual(view.sources.map((one) => [one.name, one.count, one.tone]), [["Health and watchers", 3, "yellow"], ["Backups", 1, "mint"]]);
});

test("each event is a drop on the river at its time, the newest marked, and every one has its words when there's room", () => {
  const view = todayView(page());
  assert.deepEqual(view.drops.map((drop) => drop.x), page().events.map((event) => riverX(event.minute, 1290)));
  assert.ok(view.drops.every((drop) => drop.y === riverY(drop.x)));
  assert.deepEqual(view.drops.map((drop) => drop.newest), [false, false, false, false, true]);
  assert.deepEqual(view.drops.map((drop) => drop.tone), ["yellow", "soft", "mint", "cyan", "warm"]);
  assert.ok(view.drops.every((drop) => drop.label !== null));
  assert.deepEqual(view.drops.map((drop) => drop.label?.above), [true, false, true, false, true], "the newest goes above, then they take turns");
  const { edge, ...newest } = view.drops[4].label ?? { edge: 0 };
  assert.deepEqual(newest, { x: riverX(1145, 1290) - labelWidth / 2, above: true, far: false, time: "19:05", title: "Your phone was rung" });
  assert.ok(edge < view.drops[4].y);
  assert.ok(view.flowPath.startsWith(`M${riverStart},${riverY(riverStart)} L`) && view.flowPath.endsWith(`${riverEnd},${riverY(riverEnd)}`));
  assert.equal(view.river.split(" ").length, view.flowPath.split(" L").length);
  assert.equal(riverX(0, 1290), riverStart);
  assert.equal(riverX(1290, 1290), riverEnd);
});

test("on a busy day only the newest get words, no two labels on one side overlap, and every label stays on the wall", () => {
  const events = Array.from({ length: 200 }, (_, i) => ({ seq: i + 1, kind: i % 3 === 0 ? "mode.switched" : "phone.rang", title: `Event ${i} ${"x".repeat(80)}`, time: "12:00", minute: Math.floor(i * 6.4) }));
  const view = todayView(page({ events, more: 40 }));
  const labels = view.drops.flatMap((drop) => (drop.label === null ? [] : [drop.label]));
  assert.ok(labels.length > 0 && labels.length <= mostLabels, String(labels.length));
  assert.ok(view.drops[199].label !== null, "the newest always has its words");
  for (const above of [true, false]) {
    for (const far of [true, false]) {
      const lane = labels.filter((label) => label.above === above && label.far === far).sort((a, b) => a.x - b.x);
      for (let i = 1; i < lane.length; i++) assert.ok(lane[i].x >= lane[i - 1].x + labelWidth, `${above} ${far}: ${lane[i - 1].x} ${lane[i].x}`);
    }
  }
  assert.ok(labels.some((label) => label.far), "a crowded stretch uses the outer row too");
  assert.ok(labels.every((label) => label.x >= 32 && label.x + labelWidth <= 1248));
  assert.ok(labels.every((label) => label.title.length <= 48));
  const spread = todayView(page({ events: Array.from({ length: 30 }, (_, i) => ({ seq: i + 1, kind: "phone.rang", title: `Ring ${i}`, time: "09:00", minute: i * 43 })) }));
  assert.equal(spread.drops.filter((drop) => drop.label !== null).length, 12, "with room for more, it stops at twelve");
  assert.equal(mostLabels, 12);
  const different = todayView(page({ events: Array.from({ length: 30 }, (_, i) => ({ seq: i + 1, kind: "phone.rang", title: `Ring ${i}`, time: "09:00", minute: 540 })) }));
  assert.deepEqual([...different.drops].reverse().flatMap((drop) => (drop.label === null ? [] : [[drop.label.above, drop.label.far]])), [[true, false], [false, false], [true, true], [false, true]], "thirty different ones at once: one in each row, the newest nearest");
  const same = todayView(page({ events: Array.from({ length: 30 }, (_, i) => ({ seq: i + 1, kind: "phone.rang", title: "Your phone was rung", time: "09:00", minute: 540 })) }));
  assert.deepEqual(same.drops.map((drop) => drop.label !== null).lastIndexOf(true), 29);
  assert.equal(same.drops.filter((drop) => drop.label !== null).length, 1, "a run of the same one has its words once");
  const apart = todayView(page({ events: [{ seq: 1, kind: "phone.rang", title: "Your phone was rung", time: "02:00", minute: 120 }, { seq: 2, kind: "phone.rang", title: "Your phone was rung", time: "19:00", minute: 1140 }] }));
  assert.equal(apart.drops.filter((drop) => drop.label !== null).length, 2, "the same words far apart are both shown");
});

test("a long label is cut by whole characters, so an emoji at its end is there or gone, never half", () => {
  for (const start of ["", "a"]) {
    const { drops } = todayView(page({ events: [{ seq: 1, kind: "phone.rang", title: `${start}${"\u{1F389}".repeat(60)}`, time: "09:00", minute: 540 }] }));
    const title = drops[0].label?.title ?? "";
    assert.equal(title, title.toWellFormed());
    assert.ok(title.endsWith("\u2026") && [...title].length <= 48);
  }
});

test("every label keeps clear of the river along its whole width, and of the hours below", () => {
  for (const events of [page().events, Array.from({ length: 120 }, (_, i) => ({ seq: i + 1, kind: "mode.switched", title: `Mode ${i}`, time: "12:00", minute: i * 11 }))]) {
    const view = todayView(page({ events }));
    for (const drop of view.drops) {
      const label = drop.label;
      if (label === null) continue;
      const gap = label.far ? farGap : labelGap;
      for (let x = Math.max(riverStart, label.x); x <= Math.min(riverEnd, label.x + labelWidth); x += 5) {
        if (label.above) assert.ok(label.edge <= riverY(x) - gap, `above at ${x}: ${label.edge} ${riverY(x)}`);
        else assert.ok(label.edge >= riverY(x) + gap, `below at ${x}: ${label.edge} ${riverY(x)}`);
      }
      if (label.above) assert.ok(label.edge <= drop.y - gap && label.edge - 50 >= 70, String(label.edge));
      else assert.ok(label.edge >= drop.y + gap && label.edge + 50 <= tickY, String(label.edge));
    }
  }
});

test("the hours run along the bottom up to now, without crowding now", () => {
  assert.deepEqual(todayView(page()).ticks.map((tick) => tick.text), ["00:00", "06:00", "12:00", "18:00", "Now \u00b7 21:30"]);
  assert.deepEqual(todayView(page({ span: 1140, now: "19:00" })).ticks.map((tick) => tick.text), ["00:00", "06:00", "12:00", "Now \u00b7 19:00"]);
  assert.deepEqual(todayView(page({ span: 60, now: "00:10", events: [] })).ticks.map((tick) => tick.text), ["Now \u00b7 00:10"]);
  const back = todayView(page({ span: 1200, now: "19:00", hours: [{ text: "00:00", minute: 0 }, { text: "06:00", minute: 420 }, { text: "12:00", minute: 780 }, { text: "18:00", minute: 1140 }] }));
  assert.deepEqual(back.ticks.slice(0, 3).map((tick) => [tick.text, tick.x]), [["00:00", riverX(0, 1200)], ["06:00", riverX(420, 1200)], ["12:00", riverX(780, 1200)]], "each hour where the API says it falls, so a clock-change day lines up with its events");
  assert.equal(todayView(page()).ticks.at(-1)?.x, riverEnd);
});

test("the pills count what happened, say when the latest was, and say when only what anyone may see is shown", () => {
  assert.deepEqual(todayView(page()).pills.map((pill) => pill.text), ["5 things happened", "Latest at 19:05"]);
  assert.deepEqual(todayView(page({ more: 12, reach: "room" })).pills, [{ text: "17 things happened", tone: "plain" }, { text: "Latest at 19:05", tone: "plain" }, { text: "Only what anyone may see", tone: "warn" }]);
  const quiet = todayView(page({ events: [] }));
  assert.deepEqual([quiet.pills, quiet.empty, quiet.sources], [[{ text: "Nothing yet", tone: "plain" }], true, []]);
});

test("the key counts each source seen today, in the order they first came", () => {
  const view = todayView(page({ events: [...page().events, { seq: 6, kind: "mode.switched", title: "Mode: Normal, by voice", time: "21:10", minute: 1270 }, { seq: 7, kind: "backup.done", title: "Something new", time: "21:20", minute: 1280 }] }));
  assert.deepEqual(view.sources.map((one) => [one.name, one.count, one.tone]), [["The hub", 1, "yellow"], ["You", 1, "soft"], ["Trains", 1, "mint"], ["Modes", 2, "cyan"], ["Find my phone", 1, "warm"], ["Other", 1, "grey"]]);
});

test("the note says what the river is, and what's left out", () => {
  assert.equal(todayView(page()).note, "Everything the hub\u2019s events feed has kept today, newest at the right, coloured by where it came from.");
  assert.equal(todayView(page({ reach: "room", more: 3 })).note, "Everything the hub\u2019s events feed has kept today, newest at the right, coloured by where it came from. Guest mode is on, so only what anyone in the room may see is here. The latest 5 are drawn, and 3 earlier ones aren\u2019t.");
});
