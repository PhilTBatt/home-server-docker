// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { byHandWords, mostPanelSwitches, panelBox, panelColumns, panelFit, panelRows, blockBox, blockColumns, blockFit, categoriesOf, flipShownMs, howWords, howWordsByCategory, isSwitchboard, mostBlockRows, mostCategories, mostCategoryRows, mostSwitchRows, roomyRows, switchboardView } from "./wall-switches.js";

/** @returns {import("./wall-switches.js").Switchboard} */
function board(reminders = false, jarvis = true) {
  return {
    kind: "switches",
    flipping: "on",
    groups: [
      {
        id: "hub",
        rows: [
          { key: "ALERTS", label: "alerts", on: true, value: "on", flip: "switch-off-alerts" },
          { key: "REMINDERS", label: "reminders", on: reminders, value: reminders ? "on" : "off", flip: reminders ? "switch-off-reminders" : "switch-on-reminders" },
        ],
      },
      { id: "hand", rows: [{ key: "LOGIN_GUARD", label: "login guard", on: true, value: "on", flip: null }] },
      { id: "jarvis", rows: jarvis ? [{ key: "JARVIS_VOICE", label: "voice", on: true, value: "kokoro", flip: null }, { key: "JARVIS_GUEST", label: "guest", on: false, value: "off", flip: null }] : [] },
    ],
    jarvisAgeMs: jarvis ? 1000 : null,
  };
}

test("the hub's switches page is checked before it's drawn", () => {
  assert.equal(isSwitchboard(board()), true);
  const good = board();
  for (const bad of [
    null,
    [],
    { ...good, kind: "server" },
    { ...good, flipping: "maybe" },
    { ...good, groups: good.groups.slice(0, 2) },
    { ...good, groups: [good.groups[1], good.groups[0], good.groups[2]] },
    { ...good, jarvisAgeMs: -1 },
    { ...good, jarvisAgeMs: "1" },
    { ...good, groups: [{ id: "hub", rows: [{ ...good.groups[0].rows[0], key: "alerts" }] }, good.groups[1], good.groups[2]] },
    { ...good, groups: [{ id: "hub", rows: [{ ...good.groups[0].rows[0], value: "a long persona" }] }, good.groups[1], good.groups[2]] },
    { ...good, groups: [{ id: "hub", rows: [{ ...good.groups[0].rows[0], flip: "rebuild-api" }] }, good.groups[1], good.groups[2]] },
    { ...good, groups: [{ id: "hub", rows: [{ ...good.groups[0].rows[0], label: "" }] }, good.groups[1], good.groups[2]] },
    { ...good, groups: [{ id: "hub", rows: [{ ...good.groups[0].rows[0], on: "yes" }] }, good.groups[1], good.groups[2]] },
    { ...good, groups: [{ id: "hub", rows: Array.from({ length: mostSwitchRows + 1 }, () => good.groups[0].rows[0]) }, good.groups[1], good.groups[2]] },
  ]) assert.equal(isSwitchboard(bad), false, JSON.stringify(bad)?.slice(0, 120));
});

test("the hub's panel has its switches then the two by hand, counted together, and Jarvis's panel his own", () => {
  const { view } = switchboardView(board(), {}, 0);
  assert.deepEqual(
    view.panels.map((panel) => [panel.id, panel.title, panel.count, panel.rows.map((row) => [row.label, row.on, row.sub, row.hand])]),
    [
      ["hub", "The hub", "2 of 3 on", [["alerts", true, "ALERTS", false], ["reminders", false, "REMINDERS", false], ["login guard", true, "LOGIN_GUARD · by hand", true]]],
      ["jarvis", "Jarvis", "1 of 2 on", [["voice · kokoro", true, "JARVIS_VOICE", false], ["guest", false, "JARVIS_GUEST", false]]],
    ],
  );
  assert.equal(view.said, "Every switch, and whether it's on");
  assert.deepEqual(view.panels.map((panel) => panel.empty), ["", ""]);
});

test("before Jarvis has told the hub, his panel says why it's empty", () => {
  const jarvis = switchboardView(board(false, false), {}, 0).view.panels[1];
  assert.deepEqual([jarvis.count, jarvis.rows, jarvis.empty], ["", [], "Jarvis hasn't told the hub his switches. He does every 5 minutes while he runs with his login for the hub."]);
});

test("a switch that changed since the last read flips, for a few seconds, and one seen for the first time doesn't", () => {
  const first = switchboardView(board(false), {}, 1000);
  assert.deepEqual(first.view.panels[0].rows.map((row) => row.flipped), [false, false, false]);
  const second = switchboardView(board(true), first.seen, 31_000);
  assert.deepEqual(second.view.panels[0].rows.map((row) => [row.key, row.on, row.flipped]), [["ALERTS", true, false], ["REMINDERS", true, true], ["LOGIN_GUARD", true, false]]);
  assert.equal(switchboardView(board(true), second.seen, 31_000 + flipShownMs - 1).view.panels[0].rows[1].flipped, true);
  assert.equal(switchboardView(board(true), second.seen, 31_000 + flipShownMs).view.panels[0].rows[1].flipped, false);
  assert.equal(switchboardView(board(true), switchboardView(board(true), second.seen, 40_000).seen, 41_000).view.panels[0].rows[1].flipped, false, "reading it again unchanged doesn't flip it again");
});

test("the words at the bottom say how a switch is flipped, or why nothing is flipped for you", () => {
  assert.match(howWords("on"), /^With JARVIS_HUB_ACTIONS on, say “switch on deals” and Jarvis asks for your yes first/);
  assert.match(howWords("on"), /putting it back if the hub doesn't come back/);
  assert.match(howWords("chores-off"), /^Dev chores are off \(CHORES\), so nothing here is flipped for you/);
  assert.match(howWords("off"), /^Switch flipping is off \(SWITCHES\), so nothing here is flipped for you/);
  for (const flipping of ["on", "chores-off", "off"]) assert.match(howWords(flipping), /jarvis\/\.env/);
  assert.equal(switchboardView({ ...board(), flipping: "off" }, {}, 0).view.how, howWords("off"));
});

test("a group of up to 110 rows is read, Jarvis's included, and 111 isn't, the same most the API takes of his switches", () => {
  const good = board();
  /** @type {(count: number) => import("./wall-switches.js").SwitchRow[]} */
  const rows = (count) => Array.from({ length: count }, (_, i) => ({ key: `JARVIS_SWITCH_${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`, label: "a switch", on: i % 2 === 0, value: i % 2 === 0 ? "on" : "off", flip: null }));
  assert.equal(mostSwitchRows, 110);
  for (const at of [0, 2]) {
    const groups = (count) => good.groups.map((group, i) => (i === at ? { ...group, rows: rows(count) } : group));
    assert.equal(isSwitchboard({ ...good, groups: groups(mostSwitchRows) }), true, `${good.groups[at].id}: 110`);
    assert.equal(isSwitchboard({ ...good, groups: groups(mostSwitchRows + 1) }), false, `${good.groups[at].id}: 111`);
  }
  assert.equal(switchboardView({ ...good, groups: [good.groups[0], good.groups[1], { id: "jarvis", rows: rows(61) }] }, {}, 0).view.blocks?.at(-1)?.dots.length, undefined, "without categories there are no blocks");
  assert.equal(switchboardView({ ...good, categories: [category("day", 3, 1)], groups: [good.groups[0], good.groups[1], { id: "jarvis", rows: rows(61) }] }, {}, 0).view.blocks?.at(-1)?.dots.length, 61, "61 of his switches are drawn, where 60 was the most");
  const api = readFileSync(new URL("../api/src/modules/wall/switchboard.ts", import.meta.url), "utf8");
  assert.equal(Number(/^export const mostJarvisSwitches = (\d+);$/m.exec(api)?.[1]), mostSwitchRows, "so the wall draws every switch the hub takes from him");
});

/**
 * @param {string} id
 * @param {number} count
 * @param {number} on
 * @param {string} [name]
 * @returns {import("./wall-switches.js").SwitchCategory}
 */
function category(id, count, on, name = `${id} switch`) {
  return { id, name: `The ${id} ones`, rows: Array.from({ length: count }, (_, i) => ({ key: `${id.toUpperCase()}_${i + 1}`, name: `${name} ${i + 1}`, on: i < on })) };
}

/**
 * @param {number} count
 * @returns {import("./wall-switches.js").SwitchCategory[]}
 */
function manyCategories(count) {
  return Array.from({ length: count }, (_, i) => category(`c${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`, 3, 1));
}

test("without categories the page is read and drawn exactly as it was", () => {
  const plain = switchboardView(board(), {}, 0);
  assert.deepEqual(Object.keys(plain.view), ["panels", "how", "said"]);
  assert.deepEqual([plain.view.said, plain.view.how], ["Every switch, and whether it's on", howWords("on", 1)]);
  assert.deepEqual(Object.keys(plain.seen), ["ALERTS", "REMINDERS", "LOGIN_GUARD", "JARVIS_VOICE", "JARVIS_GUEST"]);
  const withThem = switchboardView({ ...board(), categories: [category("day", 3, 1)] }, {}, 0);
  assert.deepEqual(withThem.view.panels, plain.view.panels, "the two panels are still worked out the same");
  assert.deepEqual(Object.keys(withThem.seen).slice(0, 5), Object.keys(plain.seen));
});

test("the categories are checked before anything of theirs is drawn, and anything odd is refused whole", () => {
  const good = [category("day", 3, 1), category("wall", 2, 0)];
  assert.equal(categoriesOf(good), good);
  const row = good[0].rows[0];
  /** @type {(rows: unknown[]) => unknown} */
  const withRows = (rows) => [{ ...good[0], rows }];
  for (const bad of [
    undefined,
    null,
    [],
    {},
    "day",
    [null],
    [good[0], good[0]],
    [good[0], { ...good[1], id: "day" }],
    [good[0], { ...good[1], rows: [good[0].rows[0]] }],
    manyCategories(mostCategories + 1),
    [{ ...good[0], id: "Day" }],
    [{ ...good[0], id: "d" }],
    [{ ...good[0], id: "day one" }],
    [{ ...good[0], id: 7 }],
    [{ ...good[0], id: ["day"] }],
    [{ ...good[0], name: "" }],
    [{ ...good[0], name: "n".repeat(41) }],
    [{ ...good[0], name: "<b>Your day</b>" }],
    [{ ...good[0], name: " Your day" }],
    [{ ...good[0], name: "Your day " }],
    [{ ...good[0], name: "Your\u200bday" }],
    [{ ...good[0], name: 7 }],
    [{ ...good[0], name: ["Your day"] }],
    [{ ...good[0], about: "The morning" }],
    [{ ...good[0], on: 1 }],
    [{ id: "day", name: "Your day" }],
    [{ ...good[0], rows: "rows" }],
    withRows([]),
    withRows(category("day", mostCategoryRows + 1, 1).rows),
    withRows([null]),
    withRows([{ ...row, key: "day" }]),
    withRows([{ ...row, key: "D" }]),
    withRows([{ ...row, key: "<B>" }]),
    withRows([{ ...row, key: `D${"A".repeat(40)}` }]),
    withRows([{ ...row, key: 7 }]),
    withRows([{ ...row, key: ["DAY_1"] }]),
    withRows([{ ...row, name: "" }]),
    withRows([{ ...row, name: "n".repeat(49) }]),
    withRows([{ ...row, name: "reminders " }]),
    withRows([{ ...row, name: "-reminders" }]),
    withRows([{ ...row, name: "reminders\u202e" }]),
    withRows([{ ...row, name: "reminders\nand more" }]),
    withRows([{ ...row, name: "<img src=x>" }]),
    withRows([{ ...row, name: "caf\u00e9 lights" }]),
    withRows([{ ...row, name: 7 }]),
    withRows([{ ...row, name: ["reminders"] }]),
    withRows([{ ...row, on: "on" }]),
    withRows([{ ...row, on: 1 }]),
    withRows([{ key: row.key, name: row.name }]),
    withRows([{ ...row, value: "on" }]),
    withRows([{ ...row, phone: "desk" }]),
  ]) assert.equal(categoriesOf(bad), null, JSON.stringify(bad)?.slice(0, 160));
  assert.notEqual(categoriesOf(manyCategories(mostCategories)), null);
  assert.notEqual(categoriesOf([category("day", mostCategoryRows, 4)]), null);
  assert.notEqual(categoriesOf(withRows([{ key: "WALL_GAMES_R9", name: "where was I? (it's new): a; b & c/d + e-f, 5%!", on: true }])), null, "a name in the file may hold a number, and a plain name the marks the list uses");
  assert.notEqual(categoriesOf([{ ...good[0], name: "n".repeat(40) }]), null);
  assert.notEqual(categoriesOf(withRows([{ ...row, name: "n".repeat(48) }])), null);
});

test("categories that are refused never blank the page: it's still a switchboard, drawn as the two panels, and says so", () => {
  const plain = switchboardView(board(), {}, 0);
  for (const odd of [null, [], "day", manyCategories(mostCategories + 1), [{ ...category("day", 3, 1), name: "<b>Your day</b>" }]]) {
    const sent = { ...board(), categories: odd };
    assert.equal(isSwitchboard(sent), true);
    const built = switchboardView(sent, {}, 0);
    assert.deepEqual(Object.keys(built.view), ["panels", "how", "said"]);
    assert.deepEqual([built.view.panels, built.view.how], [plain.view.panels, plain.view.how]);
    assert.equal(built.view.said, "The list by category can't be drawn, so these are the main switches only");
    assert.deepEqual(built.seen, plain.seen);
  }
});

test("with categories the page is a block for each and then Jarvis's: a dot for every switch, and names only for ones that are on, as many as fit", () => {
  const long = "a much longer name for this one, number";
  const { view } = switchboardView({ ...board(), categories: [category("day", 8, 7), category("wall", 3, 0), category("lab", 2, 2), category("pages", 25, 6), category("phone", 4, 3, long)] }, {}, 0);
  assert.deepEqual(Object.keys(view), ["panels", "how", "said", "rows", "blocks"]);
  assert.equal(view.said, "18 of 42 of the hub's switches on · 1 of 2 of Jarvis's");
  assert.equal(view.how, howWordsByCategory("on", 2));
  assert.equal(view.rows, 3);
  const blocks = view.blocks ?? [];
  assert.deepEqual(blocks.map((block) => [block.title, block.count, block.dots.length, block.dots.filter((dot) => dot.on).length, block.names.map((named) => named.text), block.more]), [
    ["The day ones", "7 of 8 on", 8, 7, ["day switch 1", "day switch 2", "day switch 3", "day switch 4"], "+3 more on"],
    ["The wall ones", "0 of 3 on", 3, 0, [], "all off"],
    ["The lab ones", "2 of 2 on", 2, 2, ["lab switch 1", "lab switch 2"], ""],
    ["The pages ones", "6 of 25 on", 25, 6, ["pages switch 1", "pages switch 2"], "+4 more on"],
    ["The phone ones", "3 of 4 on", 4, 3, [`${long} 1`, `${long} 2`], "+1 more on"],
    ["Jarvis", "1 of 2 on", 2, 1, ["voice · kokoro"], ""],
  ]);
  assert.deepEqual(blocks.map((block) => [block.his, block.span, block.small, block.lines, block.note]), [[false, 1, false, 5, ""], [false, 1, false, 5, ""], [false, 1, false, 5, ""], [false, 1, false, 3, ""], [false, 1, false, 5, ""], [true, 1, false, 6, ""]]);
  assert.deepEqual(blocks[0].dots.slice(6), [{ on: true, flipped: false }, { on: false, flipped: false }]);
  const untold = switchboardView({ ...board(false, false), categories: [category("day", 1, 1)] }, {}, 0).view;
  assert.equal(untold.said, "1 of 1 of the hub's switches on");
  const his = (untold.blocks ?? [])[1];
  assert.deepEqual([his.title, his.count, his.dots, his.names, his.more, his.note, his.span], ["Jarvis", "Not told yet", [], [], "", "He sends his switches every 5 minutes while he runs with his login for the hub.", 5]);
});

test("in categories the words at the bottom say what a lit dot means and where the names are, and don't speak of marks that aren't drawn", () => {
  for (const flipping of ["on", "chores-off", "off"]) {
    const words = howWordsByCategory(flipping, 23);
    assert.match(words, /^A lit dot is a switch that's on, or set to a choice, in api\/\.env, as the hub read it when it started\. Only switches that are on are named here; every switch's name is on the phone's Switches page\. /);
    assert.match(words, /Jarvis's own switches change in jarvis\/\.env\.$/);
    assert.equal(/by hand/.test(words), false);
  }
  assert.match(howWordsByCategory("on", 23), /say “switch on deals” and Jarvis asks for your yes first, for the 23 main switches\./);
  assert.match(howWordsByCategory("chores-off", 23), /Dev chores are off \(CHORES\), so nothing is flipped for you/);
  assert.match(howWordsByCategory("off", 23), /Switch flipping is off \(SWITCHES\), so nothing is flipped for you/);
  assert.equal(switchboardView({ ...board(), flipping: "off", categories: [category("day", 1, 1)] }, {}, 0).view.how, howWordsByCategory("off", 2));
});

test("with the phone's Apply on, the words at the bottom say most switches can be changed there too, and only then", () => {
  assert.equal(howWordsByCategory("on", 23, true), `${howWordsByCategory("on", 23).replace(" Jarvis's own", " Or change most of them on the phone's Switches page, then Apply. Jarvis's own")}`);
  for (const flipping of ["chores-off", "off"]) assert.equal(howWordsByCategory(flipping, 23, true), howWordsByCategory(flipping, 23));
  assert.equal(switchboardView({ ...board(), phone: true, categories: [category("day", 1, 1)] }, {}, 0).view.how, howWordsByCategory("on", 2, true));
  assert.equal(switchboardView({ ...board(), categories: [category("day", 1, 1)] }, {}, 0).view.how, howWordsByCategory("on", 2));
  assert.equal(/Apply/.test(howWordsByCategory("on", 2)), false);
});

test("a category switch that changed since the last read is ringed and named first, on or off, for a few seconds", () => {
  const first = switchboardView({ ...board(), categories: [category("day", 8, 6)] }, {}, 1000);
  assert.deepEqual((first.view.blocks ?? [])[0].dots.map((dot) => dot.flipped), Array(8).fill(false), "one seen for the first time hasn't changed");
  assert.deepEqual(Object.keys(first.seen).slice(5, 7), ["category DAY_1", "category DAY_2"], "remembered apart from the panels' rows");
  const second = switchboardView({ ...board(), categories: [category("day", 8, 7)] }, first.seen, 31_000);
  const block = (second.view.blocks ?? [])[0];
  assert.deepEqual(block.dots.map((dot) => dot.flipped), [false, false, false, false, false, false, true, false]);
  assert.deepEqual(block.names, [{ text: "day switch 7 · now on", flipped: true }, { text: "day switch 1", flipped: false }, { text: "day switch 2", flipped: false }, { text: "day switch 3", flipped: false }]);
  assert.equal(block.more, "+3 more on");
  assert.deepEqual(second.view.panels[0].rows.map((row) => row.flipped), [false, false, false], "the panels' rows keep their own memory");
  assert.equal((switchboardView({ ...board(), categories: [category("day", 8, 7)] }, second.seen, 31_000 + flipShownMs - 1).view.blocks ?? [])[0].dots[6].flipped, true);
  const later = switchboardView({ ...board(), categories: [category("day", 8, 7)] }, second.seen, 31_000 + flipShownMs);
  assert.deepEqual([(later.view.blocks ?? [])[0].dots[6].flipped, (later.view.blocks ?? [])[0].names[0]], [false, { text: "day switch 1", flipped: false }]);
  const off = (switchboardView({ ...board(), categories: [category("day", 8, 5)] }, second.seen, 60_000).view.blocks ?? [])[0];
  assert.deepEqual([off.names.map((named) => named.text), off.more], [["day switch 6 · now off", "day switch 7 · now off", "day switch 1", "day switch 2"], "+3 more on"]);
  const jarvisFlip = switchboardView({ ...board(false, true), categories: [category("day", 1, 1)], groups: [board().groups[0], board().groups[1], { id: "jarvis", rows: [{ key: "JARVIS_VOICE", label: "voice", on: true, value: "kokoro", flip: null }, { key: "JARVIS_GUEST", label: "guest", on: true, value: "on", flip: null }] }] }, switchboardView({ ...board(), categories: [category("day", 1, 1)] }, {}, 0).seen, 5000).view.blocks ?? [];
  assert.deepEqual(jarvisFlip[1].names, [{ text: "guest · now on", flipped: true }, { text: "voice · kokoro", flipped: false }]);
  const tight = switchboardView({ ...board(), categories: [...manyCategories(18), category("day", 24, 23)] }, switchboardView({ ...board(), categories: [...manyCategories(18), category("day", 24, 24)] }, {}, 0).seen, 5000).view.blocks ?? [];
  assert.deepEqual([tight[18].lines, tight[18].names, tight[18].more], [1, [{ text: "day switch 24 · now off", flipped: true }], ""], "with room for one line, the one that just changed has it");
});

test("the blocks fit a 1280 by 720 wall: six across, three rows while there's room and four after, Jarvis's taking what's left of the last row", () => {
  assert.deepEqual([blockColumns, roomyRows, mostBlockRows, mostCategories, mostCategoryRows], [6, 3, 4, 23, 30]);
  /** @type {(count: number) => [number | undefined, number, number]} */
  const laidOut = (count) => {
    const { view } = switchboardView({ ...board(), categories: manyCategories(count) }, {}, 0);
    const blocks = view.blocks ?? [];
    return [view.rows, blocks.length, blocks[blocks.length - 1].span];
  };
  assert.deepEqual([1, 5, 6, 16, 17, 18, 23].map(laidOut), [[3, 2, 5], [3, 6, 1], [3, 7, 6], [3, 17, 2], [3, 18, 1], [4, 19, 6], [4, 24, 1]]);
  for (let count = 1; count <= mostCategories; count++) {
    const [rows, blocks, span] = laidOut(count);
    assert.ok(blocks - 1 + span === blockColumns * Math.ceil(blocks / blockColumns) && (rows ?? 0) <= mostBlockRows && (rows ?? 0) >= Math.ceil(blocks / blockColumns), `${count} categories`);
  }
  assert.equal(switchboardView({ ...board(), categories: manyCategories(mostCategories + 1) }, {}, 0).view.blocks, undefined, "more than fit falls back to the two panels");
  assert.deepEqual([blockFit(12, 1, 3, 2), blockFit(13, 1, 3, 2), blockFit(24, 1, 3, 2), blockFit(30, 1, 3, 2)], [{ small: false, lines: 5, letters: 26 }, { small: false, lines: 4, letters: 26 }, { small: false, lines: 4, letters: 26 }, { small: false, lines: 3, letters: 26 }]);
  assert.deepEqual([blockFit(100, 2, 3, 1), blockFit(62, 2, 3, 1), blockFit(100, 1, 3, 1), blockFit(0, 2, 3, 1)], [{ small: false, lines: 3, letters: 28 }, { small: false, lines: 4, letters: 28 }, { small: true, lines: 3, letters: 26 }, { small: false, lines: 7, letters: 28 }]);
  assert.deepEqual([blockFit(21, 1, 4, 2), blockFit(30, 1, 4, 2), blockFit(100, 1, 4, 1), blockFit(100, 6, 4, 1)], [{ small: false, lines: 1, letters: 26 }, { small: false, lines: 0, letters: 26 }, { small: true, lines: 0, letters: 26 }, { small: false, lines: 2, letters: 29 }]);
  const box = blockBox;
  for (const rows of [roomyRows, mostBlockRows]) {
    for (let span = 1; span <= blockColumns; span++) {
      const width = (span * (box.width - (blockColumns - 1) * box.gap)) / blockColumns + (span - 1) * box.gap - 2 * (box.padX + box.edge);
      const inside = (box.height - (rows - 1) * box.gap) / rows - 2 * (box.padY + box.edge);
      for (const [most, titleLines] of [[span === 1 ? mostCategoryRows : 0, 2], [mostSwitchRows, 1]]) {
        for (let dots = 0; dots <= most; dots++) {
          const fit = blockFit(dots, span, rows, titleLines);
          const [size, gap] = fit.small ? [box.smallDot, box.smallGap] : [box.dot, box.dotGap];
          const dotsTall = dots === 0 ? 0 : Math.ceil(dots / Math.floor((width + gap) / (size + gap))) * (size + gap) - gap + box.after;
          const used = titleLines * box.title + box.count + dotsTall + (fit.lines > 0 ? box.after + fit.lines * box.name : 0);
          assert.ok(used <= inside, `${dots} dots, ${span} wide, ${rows} rows: ${used} of ${inside}`);
        }
      }
    }
  }
});

test("the sums the blocks are laid out by are the sizes in the wall's stylesheet", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  /** @type {(selector: string) => string} */
  const rule = (selector) => css.split(`\n${selector} {\n`)[1]?.split("\n}")[0] ?? "";
  const box = blockBox;
  const panels = rule(".sw-panels");
  assert.deepEqual([/left: (\d+)px;/.exec(panels)?.[1], /right: (\d+)px;/.exec(panels)?.[1]], ["32", "32"]);
  assert.equal(box.width, 1280 - 32 - 32);
  const cats = rule(".switches.cats .sw-panels");
  assert.match(cats, new RegExp(`grid-template-columns: repeat\\(${blockColumns}, minmax\\(0, 1fr\\)\\);`));
  assert.match(cats, /grid-template-rows: repeat\(var\(--rows, 3\), minmax\(0, 1fr\)\);/);
  assert.match(cats, new RegExp(`gap: ${box.gap}px;`));
  assert.equal(box.height, 720 - Number(/top: (\d+)px;/.exec(cats)?.[1]) - Number(/bottom: (\d+)px;/.exec(cats)?.[1]));
  const block = rule(".sw-cat");
  assert.match(block, new RegExp(`padding: ${box.padY}px ${box.padX}px;`));
  assert.match(block, new RegExp(`border: ${box.edge}px solid`));
  assert.match(block, /grid-column: span var\(--span, 1\);/);
  assert.match(block, /overflow: hidden;/);
  assert.match(css, /\n\* \{\n  box-sizing: border-box;\n\}/);
  assert.match(rule(".sw-cat .sw-name"), new RegExp(`line-height: ${box.title}px;`));
  assert.match(rule(".sw-cat .sw-name"), /-webkit-line-clamp: 2;/);
  assert.match(rule(".sw-cat .sw-count"), new RegExp(`line-height: ${box.count}px;`));
  assert.match(rule(".sw-dots"), new RegExp(`margin-top: ${box.after}px;[^]*gap: ${box.dotGap}px;`));
  assert.match(rule(".sw-dot"), new RegExp(`width: ${box.dot}px;\\n  height: ${box.dot}px;`));
  assert.match(rule(".sw-cat.small .sw-dots"), new RegExp(`gap: ${box.smallGap}px;`));
  assert.match(rule(".sw-cat.small .sw-dot"), new RegExp(`width: ${box.smallDot}px;\\n  height: ${box.smallDot}px;`));
  const names = rule(".sw-names");
  assert.match(names, new RegExp(`margin-top: ${box.after}px;`));
  assert.match(names, new RegExp(`max-height: calc\\(var\\(--lines, 0\\) \\* ${box.name}px\\);`));
  assert.match(names, new RegExp(`column-gap: ${box.nameGap}px;`));
  assert.match(names, /grid-template-columns: repeat\(var\(--span, 1\), minmax\(0, 1fr\)\);/);
  assert.match(names, /overflow: hidden;/);
  const named = rule(".sw-named,\n.sw-more");
  assert.match(named, new RegExp(`font-size: 12px;\\n  line-height: ${box.name}px;`));
  assert.match(named, /-webkit-line-clamp: 2;/);
  assert.match(rule(".sw-note"), new RegExp(`margin: ${box.after}px 0 0;[^]*line-height: ${box.name}px;`));
});

test("the hub's own list of categories fits the roomy layout, and every name on it passes the wall's check", () => {
  const registry = readFileSync(new URL("../api/src/modules/settings/registry.ts", import.meta.url), "utf8");
  /** @type {(line: string, field: string) => string} */
  const fieldOf = (line, field) => new RegExp(`\\b${field}: "([^"]*)"`).exec(line)?.[1] ?? "";
  const lines = registry.split("\n");
  const listed = lines.filter((line) => line.startsWith("  { id: ")).map((line) => ({ id: fieldOf(line, "id"), name: fieldOf(line, "name") }));
  const entries = lines.filter((line) => line.startsWith("  { key: ")).map((line) => ({ key: fieldOf(line, "key"), name: fieldOf(line, "name"), id: fieldOf(line, "category") }));
  const written = [...registry.matchAll(/\bkey: "/g)].length;
  assert.ok(listed.length >= 16 && written > 0 && entries.length === written, `${listed.length} categories and ${entries.length} switches read from the hub's list of ${written}`);
  assert.deepEqual(entries.filter((entry) => !listed.some((one) => one.id === entry.id)), [], "every switch is in a category that was read");
  const categories = listed.map(({ id, name }) => ({ id, name, rows: entries.filter((entry) => entry.id === id).map(({ key, name: plain }, i) => ({ key, name: plain, on: i % 2 === 0 })) }));
  assert.equal(categories.reduce((sum, one) => sum + one.rows.length, 0), entries.length);
  assert.ok(Math.max(...categories.map((one) => one.rows.length)) <= mostCategoryRows);
  assert.notEqual(categoriesOf(categories), null, "a name or a key the wall would refuse puts the wall back on the two panels: change the name, or the wall's check with it");
  assert.ok(categories.length + 1 <= blockColumns * roomyRows, `${categories.length} categories and Jarvis's block no longer fit ${blockColumns} by ${roomyRows}: the wall still draws them, ${mostBlockRows} rows deep with room for fewer names, up to ${mostCategories}; past that it goes back to the two panels, so change the layout in hub/wall-switches.js and hub/wall.css first`);
  const { view } = switchboardView({ ...board(), categories }, {}, 0);
  assert.deepEqual([view.rows, view.blocks?.length], [roomyRows, categories.length + 1]);
});

test("the wall draws the blocks only when the view has them, with textContent only, and draws again once a change has been shown long enough", () => {
  const page = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const from = page.indexOf("function showSwitches(");
  const drawing = page.slice(from, page.indexOf("\n}\n", from));
  assert.match(drawing, /box\.classList\.toggle\("cats", blocks !== undefined\);/);
  assert.match(drawing, /if \(blocks !== undefined\) \{/);
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(drawing), false);
  assert.equal(drawing.split(".textContent = ").length - 1, 11);
  assert.match(drawing, /if \(box\.dataset\.shown === key && Date\.now\(\) < switchesSettleAt\) return true;/);
  assert.match(drawing, /switchesSettleAt = blocks\?\.some\(\(block\) => block\.dots\.some\(\(dot\) => dot\.flipped\)\) === true \? Date\.now\(\) \+ flipShownMs : Infinity;/);
  assert.match(page, /\nlet switchesSettleAt = Infinity;\n/);
  assert.equal(/p-\$\{block|`sw-cat \$\{block\.(id|title)/.test(drawing), false, "nothing the hub sent becomes a class name");
});

test("a panel with more switches than fit shows the first of them and says how many more there are and how many of those are on, and the words at the top stop saying every switch", () => {
  /** @type {(count: number) => import("./wall-switches.js").SwitchRow[]} */
  const rows = (count) => Array.from({ length: count }, (_, i) => ({ key: `JARVIS_SWITCH_${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`, label: "a switch", on: i % 3 !== 0, value: i % 3 !== 0 ? "on" : "off", flip: null }));
  /** @type {(count: number) => import("./wall-switches.js").SwitchboardView} */
  const viewOf = (count) => switchboardView({ ...board(), groups: [board().groups[0], board().groups[1], { id: "jarvis", rows: rows(count) }] }, {}, 0).view;
  assert.deepEqual([panelColumns, panelRows, mostPanelSwitches], [3, 13, 39]);
  const fits = viewOf(mostPanelSwitches);
  assert.deepEqual([fits.panels[1].rows.length, fits.panels[1].more, fits.said], [39, "", "Every switch, and whether it's on"], "exactly a panel's worth is drawn whole, with nothing said");
  const over = viewOf(mostPanelSwitches + 1);
  assert.deepEqual([over.panels[1].rows.length, over.panels[1].more, over.panels[1].count], [38, "and 2 more, 1 on", "26 of 40 on"], "one too many: the last place says what's left, so the rows and that line still fill the panel exactly");
  assert.equal(over.said, "As many switches as fit, and whether each is on");
  const most = viewOf(mostSwitchRows);
  assert.deepEqual([most.panels[1].rows.length, most.panels[1].more, most.panels[1].count], [38, "and 72 more, 48 on", "73 of 110 on"], "the count at the top is always of all of them");
  assert.equal(most.panels[1].rows.length + 1, mostPanelSwitches);
  assert.deepEqual(most.panels[1].rows.map((row) => row.key), rows(38).map((row) => row.key), "the first ones he sent, in his order");
  assert.deepEqual([most.panels[0].more, most.panels[0].rows.length], ["", 3], "the hub's panel is fitted the same way, and has room");
  const hubOver = switchboardView({ ...board(), groups: [{ id: "hub", rows: rows(38).map((row) => ({ ...row, key: row.key.replace("JARVIS_", "HUB_") })) }, { id: "hand", rows: [board().groups[1].rows[0], { key: "DEALS_AI", label: "AI deal checks", on: false, value: "off", flip: null }] }, board().groups[2]] }, {}, 0).view;
  assert.deepEqual([hubOver.panels[0].rows.length, hubOver.panels[0].more], [38, "and 2 more, 1 on"]);
  assert.equal(Object.keys(switchboardView({ ...board(), groups: [board().groups[0], board().groups[1], { id: "jarvis", rows: rows(100) }] }, {}, 0).seen).length, 103, "a switch that isn't drawn is still remembered, so it doesn't flash when it comes into view");
  assert.deepEqual(panelFit([]), { rows: [], more: "" });
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  /** @type {(selector: string) => string} */
  const rule = (selector) => css.split(`\n${selector} {\n`)[1]?.split("\n}")[0] ?? "";
  assert.equal(panelBox.height, 720 - Number(/top: (\d+)px;/.exec(rule(".sw-panels"))?.[1]) - Number(/bottom: (\d+)px;/.exec(rule(".sw-panels"))?.[1]));
  assert.match(rule(".sw-panel"), new RegExp(`border: ${panelBox.edge}px solid [^;]+;\\n  border-radius: 16px;\\n  padding: ${panelBox.pad}px 19px;[^]*\\n  gap: ${panelBox.after}px;\\n  overflow: hidden;`));
  assert.match(rule(".sw-head"), new RegExp(`\\n  height: ${panelBox.head}px;`));
  assert.match(rule(".sw-row"), new RegExp(`\\n  height: ${panelBox.row}px;`));
  assert.match(rule(".sw-grid"), new RegExp(`grid-template-columns: repeat\\(${panelColumns}, minmax\\(0, 1fr\\)\\);\\n  gap: ${panelBox.rowGap}px 16px;`));
  const room = panelBox.height - 2 * (panelBox.pad + panelBox.edge) - panelBox.head - panelBox.after;
  assert.ok(panelRows * (panelBox.row + panelBox.rowGap) - panelBox.rowGap <= room && (panelRows + 1) * (panelBox.row + panelBox.rowGap) - panelBox.rowGap > room, "as many whole rows as the panel has room for, and not one more");
  const page = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(page, /\n      if \(panel\.more !== ""\) \{\n        const rest = made\("div", "sw-row sw-rest"\);\n        rest\.textContent = panel\.more;\n        grid\.append\(rest\);\n      \}\n/, "what's left is said in the grid's last place, as text");
});

test("the words at the bottom count the switches marked by hand from the page's own list", () => {
  assert.deepEqual([byHandWords(0), byHandWords(1), byHandWords(2), byHandWords(3), byHandWords(12)], ["", ", and the one marked by hand is never flipped for you", ", and the two marked by hand are never flipped for you", ", and the three marked by hand are never flipped for you", ", and the 12 marked by hand are never flipped for you"]);
  assert.match(howWords("on", 3), /Jarvis's own switches change in jarvis\/\.env, and the three marked by hand are never flipped for you\.$/);
  assert.match(howWords("on"), /Jarvis's own switches change in jarvis\/\.env\.$/, "with none marked by hand it says nothing about them");
  assert.equal(switchboardView(board(), {}, 0).view.how, howWords("on", 1));
  const three = { ...board(), groups: [board().groups[0], { id: "hand", rows: [board().groups[1].rows[0], { key: "DEALS_AI", label: "AI deal checks", on: false, value: "off", flip: null }, { key: "LOGIN_SESSIONS", label: "a login per device", on: false, value: "off", flip: null }] }, board().groups[2]] };
  assert.equal(switchboardView(three, {}, 0).view.how, howWords("on", 3));
  assert.match(switchboardView(three, {}, 0).view.how, /the three marked by hand/);
  const api = readFileSync(new URL("../api/src/modules/wall/switchboard.ts", import.meta.url), "utf8");
  const hand = api.slice(api.indexOf("const hand: SwitchRow[] = ["), api.indexOf("const jarvisRows"));
  assert.equal(hand.split("{ key: ").length - 1, 3, "the hub sends three by hand today, which is what the wall then says");
});
