import { dice, hourMs, minuteMs } from "./files-day-time.mjs";

export const playedGames = [
  { platform: "steam", id: "9000101", name: "Copper Hollow" },
  { platform: "steam", id: "9000102", name: "Orbit Gardeners" },
  { platform: "xbox", id: "9100201", name: "Kettle Moon Rally" },
  { platform: "steam", id: "9000103", name: "Paper Kingdoms" },
];

export async function lifeFiles({ now, put, load, dayOf, at, iso, ago, weekday, back, onDay }) {
  const { hex, whole, pick, chance } = dice(41);
  const id = () => hex(8);

  const { nextOccurrence } = await load("reminders/reminders.js");
  const reminder = (text, when, more = {}) => ({ id: id(), text, kind: "reminder", mode: null, first: iso(when), at: iso(when), repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: ago(3, "19:20"), ...more });
  const every = (text, repeat, day, clock) => {
    const first = at(day, clock);
    return reminder(text, first, { repeat, at: iso(nextOccurrence(repeat, new Date(first), new Date(now)).getTime()), createdAt: iso(first - 30 * hourMs) });
  };
  const daytime = now >= at(0, "08:30") && now < at(0, "21:00");
  const soon = Math.ceil((now + 45 * minuteMs) / (5 * minuteMs)) * 5 * minuteMs;
  const once = [
    ["Ring the vet about Biscuit's booster", 0, "12:30"],
    ["Take the bread out of the freezer", 0, "20:30"],
    ["Post the birthday card", 1, "08:45"],
    ["Book the boiler service", 1, "10:00"],
    ["Return the library books", 3, "17:30"],
    ["Pick up the framed print", 5, "11:00"],
    ["Descale the kettle", 8, "10:00"],
    ["Renew the railcard", 16, "09:00"],
  ].map(([text, day, clock]) => [text, at(day, clock)]).filter(([, when]) => when > now + 20 * minuteMs).map(([text, when]) => reminder(text, when));
  const reminders = [
    ...(daytime ? [reminder("Swap the washing over", soon, { createdAt: iso(now - 25 * minuteMs) })] : []),
    ...once,
    every("Water the plants", "weekly", onDay(dayOf(-28), 0), "10:30"),
    every("Biscuit's flea tablet", "weekly", onDay(dayOf(-35), 6), "09:15"),
    reminder("Take the spare charger in", now, { kind: "office", at: null, first: ago(2, "20:10"), createdAt: ago(2, "20:10") }),
  ];
  put("/data/reminders.json", { seq: 318, reminders, due: [] });

  const list = (name, texts, days) => ({ name, items: texts.map((text, index) => ({ id: id(), text, at: ago(Math.min(days, Math.floor((texts.length - index) / 2)), `${18 + (index % 3)}:${10 + index * 4}`) })) });
  put("/data/lists.json", { lists: [
    list("shopping", ["oat milk", "sourdough", "cherry tomatoes", "olive oil", "dog biscuits", "washing up liquid", "a lemon or two"], 3),
    list("jobs", ["bleed the hall radiator", "fix the squeaky cupboard hinge", "sort the cable drawer", "frame the harbour print"], 9),
    list("gifts", ["a proper tape measure for Dad", "the blue teapot for Mum", "seeds for next door"], 20),
    list("films", ["The Long Way to Saltmarsh", "Nobody Told the Lighthouse", "Two Spoons", "The Clockmaker's Holiday"], 30),
  ] });

  put("/data/countdowns.json", { countdowns: [["Cottage by the sea", 23], ["Mum's birthday", 11], ["Halden Row live", 41], ["The garden show", 68]].map(([name, days], index) => ({ id: id(), name, date: dayOf(days), createdAt: ago(12 + index * 9, "20:15") })) });

  const notes = [
    [1, "experiment", "Desk lamp on a dial", "A rotary dial on the spare Pico now dims the desk lamp through the hub.\n\nTurning it slowly feels right. Turning it fast overshot until each click was worth 4% instead of 10%."],
    [6, "board", "Soil sensor, second go", "Swapped the cheap sensor for a capacitive one. The first corroded in three weeks.\n\nDry pot reads 41,000, wet pot reads 19,500. It sleeps for an hour between readings."],
    [13, "print", "Shelf brackets that don't sag", "Turned the bracket on its side so the layers run along the arm. Held 6 kg overnight with no bend.\n\nFour walls made more difference than more infill."],
    [19, "experiment", "How far does the hallway sensor see?", "Walked towards it from 6 metres in socks.\n\nIt noticed at 4.2 m head on, and only 2.1 m from the side, so it's now on the end wall."],
    [27, "simulation", "Would a bigger battery help the rover?", "Tried three sizes in the simulator. The biggest pack ran 40% longer but was slower up the ramp.\n\nThe middle one wins."],
    [36, "board", "A doorbell that tells the wall", "The old doorbell's 8 volts AC go through an optocoupler, so nothing on the Pico touches them.\n\nThe wall shows a bell for ten seconds."],
    [48, "print", "Cable clips, version 3", "0.3 mm looser than version 2. They go on with a thumb and stay on when tugged."],
    [60, "experiment", "Waking up to light", "The lamp takes 15 minutes to come up. Two weeks in, the alarm has only had to make a noise twice."],
  ];
  put("/data/notebook/entries.json", { entries: notes.map(([days, kind, title, text]) => ({ id: hex(12), kind, title, notes: text, at: ago(days, "20:40"), photos: [], sentAt: days > 10 ? ago(days - 1, "09:10") : null })) });

  const walks = back(7).flatMap((day) => [["fed", "07:25"], ["walked", "08:20"], ["fed", "17:45"], ["walked", "18:30"]].map(([what, clock]) => ({ what, at: iso(at(day, clock) + whole(0, 14) * minuteMs), by: chance(0.3) ? "voice" : "phone" })));
  put("/data/dogs.json", { entries: walks.filter((one) => Date.parse(one.at) < now) });

  const results = [[5, 4], [3, 6], [7, 7], [6, 2], [4, 5], [8, 6], [5, 5], [6, 3], [2, 7], [9, 8], [4, 3], [6, 6], [7, 4], [3, 5], [5, 2]];
  const lastGame = Array.from({ length: 7 }, (_, index) => dayOf(-index - 1)).find((day) => weekday(day) === 4);
  put("/data/five-a-side.json", { games: results.map(([us, them], index) => { const day = dayOf(-7 * index, lastGame); return { day, us, them, at: iso(at(day, "21:12")) }; }).reverse() });

  put("/data/phone-inbox.json", { items: [
    { id: id(), from: "jarvis", title: "Three easy dinners", text: "You have most of what these need, and the rest is on your shopping list.\n\n- Tomato and olive oil pasta, 15 minutes\n- Cheese on sourdough with a tomato salad, 10 minutes\n- Lemon chickpeas on toast, 12 minutes\n\nThe chickpeas are the quickest to clear up after.", at: iso(now - 52 * minuteMs) },
    { id: id(), from: "claude", title: "The soil sensor is ready to try", text: "The reading now goes out once an hour and the board sleeps in between, so a battery should last about four months.\n\nPlug it in when you're next at the bench and it will show up on the Sensors page by itself.", at: iso(now - 19 * hourMs) },
  ] });

  const shared = [
    [0, "How to sharpen a kitchen knife", "Two angles, one stone, five minutes.", "https://example.com/sharpen-a-knife", false],
    [2, "Stackable drawer for small screws", "Prints without supports, 62 grams.", "https://example.com/models/screw-drawer", true],
    [4, "Walks near the harbour that allow dogs", null, "https://example.com/harbour-walks", false],
    [6, "Wall hook for a dog lead", "The long one fits two leads.", "https://example.com/models/lead-hook", true],
    [11, "A slower way to make coffee", null, "https://example.com/slow-coffee", false],
  ];
  put("/data/shared.json", { items: shared.map(([days, title, text, link, print]) => ({ id: id(), title, text, link, print, at: days === 0 ? iso(now - 3 * hourMs) : ago(days, "13:05") })) });

  put("/data/cant-do.json", { sentAt: iso(now - 40 * minuteMs), lines: [
    ["open the curtains", "cant", 4, 2, "There's nothing on the curtains I can move.", null],
    ["order more coffee beans", "cant", 2, 5, "I can put them on the list, but I can't buy things.", null],
    ["how long until the washing machine finishes", "cant", 3, 9, "The washing machine doesn't tell me anything.", null],
    ["put the kettle on", "cant", 6, 12, "The kettle has no plug I can switch.", null],
    ["read me my shopping list while I walk", "failed", 1, 17, null, 8],
  ].map(([asked, kind, times, days, said, built]) => ({ asked, kind, times, last: ago(days, "18:00"), said, built: built === null ? null : dayOf(-built) })) });

  const delivery = (shop, item, status, days, when) => ({ id: id(), shop, ref: null, item, status, day: days === null ? null : dayOf(days), lastDay: null, at: when, since: iso(Date.parse(when) - 2 * 24 * hourMs), messages: [hex(16)] });
  const early = now < at(0, "08:10");
  put("/data/deliveries.json", { deliveries: [
    early ? delivery("Tinker & Thread", "a spool of blue PLA", "dated", 0, iso(at(-1, "17:20"))) : delivery("Tinker & Thread", "a spool of blue PLA", "out", 0, iso(at(0, "08:05"))),
    delivery("Saltmarsh Books", "The Clockmaker's Holiday", "dated", 2, iso(Math.min(at(-1, "15:40"), now - hourMs))),
    delivery("Pebble & Pot", "two plant pots", "dispatched", null, iso(Math.min(at(-1, "11:25"), now - hourMs))),
  ], seen: Array.from({ length: 12 }, (_, index) => ({ key: hex(16), at: ago(14 - index, "10:30") })) });

  put("/data/routines.json", { routines: [
    ["good morning", ["what's the weather", "what's on today", "when's my train"]],
    ["film night", ["turn on the film scene", "pause the music", "show me the library"]],
    ["leaving the house", ["turn everything off", "when's my train", "will it rain"]],
    ["wind down", ["dim the lamps", "play something quiet", "what's on tomorrow"]],
  ].map(([name, steps], index) => ({ id: id(), name, steps, createdAt: ago(20 + index * 11, "19:45") })) });

  put("/data/scenes.json", { v: 1, scenes: [
    { name: "reading", lights: [{ target: "ceiling", on: false }, { target: "lamps", on: true, brightness: 60, warmth: 80 }], tv: null, music: null },
    { name: "cooking", lights: [{ target: "ceiling", on: true, brightness: 100, warmth: 30 }], tv: null, music: null },
    { name: "rainy sunday", lights: [{ target: "ceiling", on: false }, { target: "lamps", on: true, brightness: 35, colour: "orange" }], tv: null, music: null },
  ] });

  const nights = Array.from({ length: 5 }, (_, index) => dayOf(-5 - index * 16 - (weekday(-5 - index * 16) + 1) % 7));
  const party = [["Harbour Masters", 5, "Trade fish, not insults"], ["Ten Green Lanterns", 6, "Two teams, one minute each"], ["Snap Decision", 8, null], ["The Tower of Spoons", 4, "Loser makes the tea"]].map(([name, players, rules], index) => ({ id: id(), name, players, rules, added: ago(95 - index * 8, "19:30") }));
  const played = nights.flatMap((day, night) => Array.from({ length: 3 + (night % 2) }, (_, index) => {
    const game = party[(night + index * (night % 2 === 0 ? 1 : 2)) % party.length];
    const from = at(day, "19:40") + index * 48 * minuteMs;
    return { id: id(), game: game.id, name: game.name, from: iso(from), to: iso(from + whole(22, 44) * minuteMs), by: index === 1 ? "jarvis" : "phone" };
  }));
  put("/data/party.json", { games: party, played: played.sort((a, b) => a.from.localeCompare(b.from)) });

  const cards = [["ember", "Ember", "Fire", "Attack", 0, { damage: 3, burn: 2 }], ["hearth-wall", "Hearth Wall", "Fire", "Skill", 1, { block: 6 }], ["lantern-burst", "Lantern Burst", "Fire", "Attack", 2, { damage: 14 }], ["tide-pull", "Tide Pull", "Water", "Skill", 1, { draw: 2 }], ["low-tide", "Low Tide", "Water", "Attack", 1, { damage: 7 }], ["sea-mist", "Sea Mist", "Water", "Skill", 1, { block: 5, dodge: 1 }], ["pebble", "Pebble", "Earth", "Attack", 0, { damage: 4 }], ["old-oak", "Old Oak", "Earth", "Power", 2, { block: 3 }], ["landslide", "Landslide", "Earth", "Attack", 3, { damage: 22 }], ["tailwind", "Tailwind", "Air", "Skill", 0, { energy: 1 }], ["kite-string", "Kite String", "Air", "Attack", 1, { damage: 5, draw: 1 }], ["weathervane", "Weathervane", "Air", "Power", 1, { draw: 1 }]];
  put("/data/deckbuilder/cards.json", { cards: cards.map(([card, name, element, type, cost, numbers]) => ({ id: card, name, element, type, cost, numbers })) });
  const foes = ["The Gate Warden", "Salt Giant", "Moth Queen", "The Clock Tower"];
  const runs = Array.from({ length: 34 }, (_, index) => {
    const start = Date.parse(ago(68 - index * 2, "20:15"));
    const end = start + whole(14, 46) * minuteMs;
    const won = index % 4 === 3;
    const held = Array.from({ length: whole(12, 20) }, () => pick(cards)[0]);
    return { id: `run-${String(index + 1).padStart(3, "0")}`, seed: hex(8), version: index < 20 ? "0.3.0" : "0.4.1", startedAt: iso(start), endedAt: iso(end), cards: held, choices: Array.from({ length: 6 }, (_choice, floor) => { const offered = [0, 1, 2].map((step) => cards[(index + floor * 3 + step * 5) % cards.length][0]); return { floor: floor + 1, kind: "card", offered, picked: offered[(index + floor) % 3] }; }), floor: won ? 30 : whole(8, 27), won, endedBy: won ? "The Clock Tower" : foes[index % foes.length], receivedAt: iso(end + 5_000) };
  }).filter((run) => Date.parse(run.endedAt) < now - 10 * minuteMs);
  put("/data/deckbuilder/runs.jsonl", runs.map((run) => `${JSON.stringify(run)}\n`).join(""));

  const plays = back(200).flatMap((day) => {
    const late = weekday(day) === 5 || weekday(day) === 6;
    if (!chance(late ? 0.7 : 0.28)) return [];
    const game = playedGames[day > dayOf(-45) ? (chance(0.7) ? 0 : whole(1, 3)) : whole(1, 3)];
    const start = at(day, late ? "20:20" : "21:05") + whole(0, 30) * minuteMs;
    return [{ platform: game.platform, id: game.id, name: game.name, start: iso(start), end: iso(start + whole(25, late ? 130 : 70) * minuteMs) }];
  });
  put("/data/playtime/sessions.json", { sessions: plays.filter((one) => Date.parse(one.end) < now - 30 * minuteMs) });
}
