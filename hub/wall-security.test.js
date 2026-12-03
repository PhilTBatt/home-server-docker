// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { extraCardIds, isSecurityPage, knockAngles, ringRadii, securityCentre, securityNote, securityView } from "./wall-security.js";

/** @returns {import("./wall-security.js").SecurityPage} */
function page(wrong = 0, look = 2) {
  const ids = ["internet", "tailscale", "home", "caddy", "tokens", "networks"];
  return {
    kind: "security",
    quiet: wrong === 0,
    wrong,
    look,
    rings: ids.map((id) => ({ id, label: id === "tokens" && wrong > 0 ? `Tokens · ${wrong} wrong today` : id, tone: id === "tokens" && wrong > 0 ? "warn" : "good" })),
    cards: ["ways", "keys", "risky", "secrets", "today", "running"].map((id) => ({ id, title: `The ${id}`, rows: [{ k: "A row", v: "None", tone: "good" }], look: id === "risky" })),
    knocks: Math.min(5, wrong),
  };
}

test("the hub's security page is checked before it's drawn", () => {
  assert.equal(isSecurityPage(page()), true);
  const good = page();
  for (const bad of [
    null,
    { ...good, kind: "server" },
    { ...good, quiet: "yes" },
    { ...good, wrong: -1 },
    { ...good, knocks: 6 },
    { ...good, knocks: 1.5 },
    { ...good, rings: good.rings.slice(1) },
    { ...good, rings: [good.rings[1], good.rings[0], ...good.rings.slice(2)] },
    { ...good, rings: good.rings.map((ring) => ({ ...ring, tone: "red" })) },
    { ...good, rings: good.rings.map((ring) => ({ ...ring, label: "x".repeat(41) })) },
    { ...good, cards: good.cards.slice(0, 5) },
    { ...good, cards: good.cards.map((card) => ({ ...card, rows: [{ k: "A", v: "x".repeat(41), tone: "good" }] })) },
    { ...good, cards: good.cards.map((card) => ({ ...card, rows: Array.from({ length: 5 }, () => card.rows[0]) })) },
    { ...good, cards: good.cards.map((card) => ({ ...card, look: "no" })) },
    { ...good, cards: good.cards.map((card) => ({ ...card, rows: [{ k: "A", v: "B", tone: "red" }] })) },
    { ...good, cards: good.cards.map((card) => ({ ...card, rows: [{ k: "", v: "B", tone: "good" }] })) },
  ]) assert.equal(isSecurityPage(bad), false, JSON.stringify(bad)?.slice(0, 100));
});

test("the rings are drawn round one centre, biggest first, each label just above its ring", () => {
  const view = securityView(page());
  assert.deepEqual(view.rings.map((ring) => ring.size), ringRadii.map((r) => r * 2));
  for (const ring of view.rings) {
    assert.equal(ring.left + ring.size / 2, securityCentre.x, ring.id);
    assert.equal(ring.top + ring.size / 2, securityCentre.y, ring.id);
    assert.equal(ring.labelTop, ring.top - 8, ring.id);
  }
  assert.ok(view.rings.every((ring) => ring.left >= 0 && ring.left + ring.size <= 608), "the rings stay left of the cards");
});

test("with nothing wrong it's all quiet with no knocks, and any wrong tokens knock once each, up to five", () => {
  const quiet = securityView(page(0, 2));
  assert.deepEqual([quiet.quiet, quiet.look, quiet.lookTone, quiet.knocks], ["All quiet", "· 2 things to look at", "warn", []]);
  assert.equal(securityView(page(0, 1)).look, "· 1 thing to look at");
  assert.equal(securityView(page(0, 0)).look, "");
  const busy = securityView(page(7, 3));
  assert.deepEqual([busy.quiet, busy.lookTone], ["7 wrong today", "warm"]);
  assert.deepEqual(busy.knocks.map((knock) => knock.angle), knockAngles);
  assert.deepEqual(securityView(page(2)).knocks, [{ angle: 180, delay: -0 }, { angle: 140, delay: -0.9 }]);
  assert.equal(busy.rings.find((ring) => ring.id === "tokens")?.warn, true);
  assert.equal(securityView(page(1234)).quiet, "1,234 wrong today");
  assert.match(securityNote, /White dots bouncing off the outside are a picture/, "the page says which knocks are real");
  assert.match(securityNote, /^No way in from the internet and Tailscale only are how the router and Tailscale were set up, which the hub can't check\./, "and which claims nothing checks");
});

/** @returns {import("./wall-security.js").SecurityCard} */
function updates(rows = [{ k: "Waiting", v: "12", tone: "plain" }, { k: "Security", v: "3", tone: "warn" }, { k: "Restart needed", v: "Yes", tone: "warn" }, { k: "Counted", v: "Sun 29 Nov, 21:00 \u00b7 over 3 hours ago", tone: "warn" }]) {
  return { id: "updates", title: "Updates", rows, look: rows.some((row) => row.tone === "warn") };
}

test("the page is checked with or without the updates card last, and nothing else extra", () => {
  const good = page();
  assert.deepEqual(extraCardIds, ["updates"]);
  assert.equal(isSecurityPage(good), true);
  assert.equal(isSecurityPage({ ...good, look: 5, cards: [...good.cards, updates()] }), true);
  const why = "The server hasn't counted its updates yet: see home-hub-updates.timer";
  assert.equal(isSecurityPage({ ...good, cards: [...good.cards, updates([{ k: "Not counted", v: why, tone: "warn" }])] }), true, "a failed count's why is up to 80 characters on its one row");
  assert.equal(updates([{ k: "Not counted", v: why, tone: "warn" }]).look, true, "a failed count is something to look at");
  assert.equal(isSecurityPage({ ...good, cards: [...good.cards, updates([{ k: "Not counted", v: "w".repeat(80), tone: "plain" }])] }), true);
  for (const bad of [
    { ...good, cards: [...good.cards, updates(), updates()] },
    { ...good, cards: [...good.cards, { ...updates(), id: "extra" }] },
    { ...good, cards: [...good.cards, { ...good.cards[0] }] },
    { ...good, cards: [updates(), ...good.cards] },
    { ...good, cards: [...good.cards.slice(0, 5), updates(), good.cards[5]] },
    { ...good, cards: [...good.cards.slice(0, 5), updates()] },
    { ...good, cards: [...good.cards, updates([{ k: "Not counted", v: "w".repeat(81), tone: "plain" }])] },
    { ...good, cards: [...good.cards, updates([{ k: "Not counted", v: "w", tone: "red" }])] },
    { ...good, cards: [...good.cards, updates([...updates().rows, { k: "Fifth", v: "x", tone: "plain" }])] },
    { ...good, cards: [...good.cards, { ...updates(), title: "" }] },
    { ...good, cards: [...good.cards.slice(0, 5), { ...good.cards[5], rows: [{ k: "A", v: "x".repeat(41), tone: "good" }] }, updates()] },
  ]) assert.equal(isSecurityPage(bad), false, JSON.stringify(bad.cards.map((card) => card.id)));
});

test("the cards make room for the updates card when it's there", () => {
  const without = securityView(page());
  assert.equal(without.more, false);
  const added = { ...page(0, 3), cards: [...page().cards, updates()] };
  const view = securityView(added);
  assert.equal(view.more, true);
  assert.deepEqual(view.cards.map((card) => card.id), ["ways", "keys", "risky", "secrets", "today", "running", "updates"]);
  assert.equal(view.look, "\u00b7 3 things to look at");
  assert.equal(view.quiet, "All quiet", "updates to look at never make it less quiet: that's wrong tokens only");
});

test("a Keys card with Jarvis's own token is a fourth row the page takes, and the sheet keeps any four-row card's title and rows inside it, as for the backups card", () => {
  const good = page();
  const keys = ["Hub token \u00b7 everything", "Wall token \u00b7 reads the wall", "Login guard", "Jarvis's token \u00b7 everything"].map((k) => ({ k, v: "Set", tone: "good" }));
  assert.equal(isSecurityPage({ ...good, cards: good.cards.map((card) => (card.id === "keys" ? { ...card, rows: keys } : card)) }), true);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((rule) => ({ selectors: rule[1].split(",").map((one) => one.trim()), body: rule[2] }));
  const ruleFor = (/** @type {string} */ selector) => rules.filter((rule) => rule.selectors.includes(selector)).map((rule) => rule.body).join("");
  for (const id of ["running", "keys"]) {
    assert.match(ruleFor(`.sec-card.c-${id} .sec-card-title`), /flex-shrink: 0;/, id);
    assert.match(ruleFor(`.sec-card.c-${id} .sec-row:first-of-type:nth-last-of-type(4) ~ .sec-row`), /margin-top: -4px;/, id);
    assert.match(ruleFor(`.sec-card.c-${id} .sec-row:first-of-type:nth-last-of-type(4)`), /padding-bottom: 3px;/, id);
  }
});
