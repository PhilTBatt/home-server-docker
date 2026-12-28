import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { offline, openPage, replied } from "./page-rig.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { askedSays, imageServices, imageUpdatesFrom, pinnedAction, pinnedSteps, showImageUpdates, updateAnswer, updateEnd, updateQuestion, updatesGroups, updatesLine, updatesSummary } from "./updates-card.js";

const fixture = {"check":{"state":"ok","why":null,"at":"2026-11-29T10:00:00.000Z","next":"2026-11-30T10:00:00.000Z"},"runningAt":"2026-11-29T10:00:00.000Z","runningWhy":null,"newer":2,"images":[{"service":"adguard","image":"adguard/adguardhome:latest","running":"sha256:3a3a3a3a3a3a","latest":"sha256:3a3a3a3a3a3a","newer":false,"pinned":false,"why":null,"notes":"https://github.com/AdguardTeam/AdGuardHome/releases"},{"service":"homepage","image":"ghcr.io/gethomepage/homepage:latest","running":"sha256:3a3a3a3a3a3a","latest":"sha256:3a3a3a3a3a3a","newer":false,"pinned":false,"why":null,"notes":"https://github.com/gethomepage/homepage/releases"},{"service":"jellyfin","image":"jellyfin/jellyfin:latest","running":"sha256:3a3a3a3a3a3a","latest":"sha256:9c9c9c9c9c9c","newer":true,"pinned":false,"why":null,"notes":"https://github.com/jellyfin/jellyfin/releases"},{"service":"qbittorrent","image":"lscr.io/linuxserver/qbittorrent:latest","running":"sha256:3a3a3a3a3a3a","latest":"sha256:3a3a3a3a3a3a","newer":false,"pinned":false,"why":null,"notes":"https://github.com/linuxserver/docker-qbittorrent/releases"},{"service":"prowlarr","image":"lscr.io/linuxserver/prowlarr:latest","running":"sha256:3a3a3a3a3a3a","latest":"sha256:3a3a3a3a3a3a","newer":false,"pinned":false,"why":null,"notes":"https://github.com/linuxserver/docker-prowlarr/releases"},{"service":"sonarr","image":"lscr.io/linuxserver/sonarr:latest","running":"sha256:3a3a3a3a3a3a","latest":"sha256:9c9c9c9c9c9c","newer":true,"pinned":false,"why":null,"notes":"https://github.com/linuxserver/docker-sonarr/releases"},{"service":"radarr","image":"lscr.io/linuxserver/radarr:latest","running":"sha256:3a3a3a3a3a3a","latest":"sha256:3a3a3a3a3a3a","newer":false,"pinned":false,"why":null,"notes":"https://github.com/linuxserver/docker-radarr/releases"},{"service":"byparr","image":"ghcr.io/thephaseless/byparr:latest","running":"sha256:3a3a3a3a3a3a","latest":null,"newer":null,"pinned":false,"why":"the registry says too many requests (429): the next daily check tries again","notes":"https://github.com/ThePhaseless/Byparr/releases"},{"service":"seerr","image":"ghcr.io/seerr-team/seerr:latest","running":null,"latest":"sha256:3a3a3a3a3a3a","newer":null,"pinned":false,"why":"Not running","notes":"https://github.com/seerr-team/seerr/releases"}]};

const timeOf = (/** @type {string} */ at) => at.slice(11, 16);

test("the API's real GET /image-updates reply is accepted as it is", () => {
  assert.deepEqual(imageUpdatesFrom(fixture), fixture);
  assert.deepEqual(imageServices, fixture.images.map((row) => row.service));
});

test("anything odd is refused whole", () => {
  const bad = [
    null,
    [],
    { ...fixture, check: { ...fixture.check, state: "maybe" } },
    { ...fixture, newer: -1 },
    { ...fixture, images: [...fixture.images, fixture.images[0]] },
    { ...fixture, images: [{ ...fixture.images[0], service: "beszel" }] },
    { ...fixture, images: [{ ...fixture.images[0], notes: "https://example.org/releases" }] },
    { ...fixture, images: [{ ...fixture.images[0], notes: ["java", "script:alert(1)"].join("") }] },
    { ...fixture, images: [{ ...fixture.images[0], running: "sha256:3a3a" }] },
    { ...fixture, images: [{ ...fixture.images[0], image: "adguard/adguardhome:v1" }] },
    { ...fixture, images: [{ ...fixture.images[0], why: "<b>x</b>\u202e" }] },
    { ...fixture, images: [{ ...fixture.images[0], pinned: "yes" }] },
    { ...fixture, images: [{ ...fixture.images[0], pinned: undefined }] },
  ];
  for (const reply of bad) assert.equal(imageUpdatesFrom(reply), null, JSON.stringify(reply).slice(0, 80));
});

test("the summary says when it checked and how many are newer, or why the check failed", () => {
  const shown = imageUpdatesFrom(fixture);
  assert.ok(shown !== null);
  assert.equal(updatesSummary(shown, timeOf), "Checked 10:00: 2 containers have a newer image.");
  assert.equal(updatesSummary({ ...shown, newer: 0 }, timeOf), "Checked 10:00: nothing newer that it can see, and it couldn't tell for 1.");
  const all = shown.images.map((row) => ({ ...row, newer: false, why: null }));
  assert.equal(updatesSummary({ ...shown, newer: 0, images: all }, timeOf), "Checked 10:00: nothing newer.");
  assert.equal(updatesSummary({ ...shown, check: { state: "failed", why: "Another chore was running, so the check waits half an hour", at: "2026-11-28T10:00:00.000Z", next: null } }, timeOf), "The last check failed: Another chore was running, so the check waits half an hour. Checked 10:00: 2 containers have a newer image.");
  assert.equal(updatesSummary({ ...shown, check: { state: "never", why: null, at: null, next: "2026-11-29T10:02:00.000Z" } }, timeOf), "Not checked yet: the first check is at 10:02.");
});

test("newer ones get a button; the rest are listed as up to date or can't tell, with why", () => {
  const shown = imageUpdatesFrom(fixture);
  assert.ok(shown !== null);
  const groups = updatesGroups(shown);
  assert.deepEqual(groups.newer.map((row) => row.service), ["jellyfin", "sonarr"]);
  assert.deepEqual(groups.current, ["adguard", "homepage", "qbittorrent", "prowlarr", "radarr"]);
  assert.deepEqual(groups.unknown, ["byparr (the registry says too many requests (429): the next daily check tries again)", "seerr (Not running)"]);
});

test("the yes names the one container and says it restarts, and the answer is the chore's id or the API's error", () => {
  assert.equal(updateQuestion("jellyfin"), "Update jellyfin now? The server pulls its newest image and restarts the container, so jellyfin stops for a minute or so.");
  assert.equal(updateAnswer(200, { id: "0123456789abcdef", job: "update-jellyfin" }), askedSays);
  assert.equal(updateAnswer(409, { error: "Nothing newer is known for that container: the daily check says when there is" }), "Couldn't update it: Nothing newer is known for that container: the daily check says when there is.");
  assert.equal(updateAnswer(500, "<html>"), "Couldn't update it: the API replied 500.");
});

test("with UPDATE_WATCH off (a 404) the card stays hidden and nothing else is asked", async () => {
  /** @type {string[]} */
  const asked = [];
  const part = () => ({ textContent: "", replaceChildren: () => undefined });
  const parts = { ".updates-summary": part(), ".updates-list": part(), ".updates-rest": part(), ".updates-status": part() };
  const section = /** @type {HTMLElement} */ (/** @type {unknown} */ ({ hidden: true, querySelector: (/** @type {keyof typeof parts} */ name) => parts[name] }));
  await showImageUpdates(section, true, { fetch: /** @type {typeof fetch} */ (async (url) => (asked.push(String(url)), new Response(JSON.stringify({ error: "off" }), { status: 404 }))) });
  assert.equal(section.hidden, true);
  assert.deepEqual(asked, ["/api/image-updates"]);
});

test("with imageUpdates not in the features list the card stays hidden and nothing is asked at all", async () => {
  /** @type {string[]} */
  const asked = [];
  const part = () => ({ textContent: "", replaceChildren: () => undefined });
  const parts = { ".updates-summary": part(), ".updates-list": part(), ".updates-rest": part(), ".updates-status": part() };
  const section = /** @type {HTMLElement} */ (/** @type {unknown} */ ({ hidden: false, querySelector: (/** @type {keyof typeof parts} */ name) => parts[name] }));
  await showImageUpdates(section, false, { fetch: /** @type {typeof fetch} */ (async (url) => (asked.push(String(url)), new Response("{}", { status: 200 }))) });
  assert.equal(section.hidden, true);
  assert.deepEqual(asked, []);
});

test("each Release notes link is at least 44px tall, so it can be tapped on a phone", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const rule = /\n\.updates-list a \{\n((?:  .*\n)*)\}/.exec(css)?.[1] ?? "";
  assert.match(rule, /  display: inline-flex;\n/);
  assert.match(rule, /  min-height: 44px;\n/);
});

test("a newer row that's pinned by digest gets the pin's words instead of an Update button; one that isn't keeps its button", async () => {
  const element = () => {
    /** @type {any} */
    const one = { textContent: "", children: /** @type {any[]} */ ([]) };
    one.append = (/** @type {any[]} */ ...kids) => one.children.push(...kids);
    one.replaceChildren = (/** @type {any[]} */ ...kids) => (one.children = kids);
    one.addEventListener = () => undefined;
    return one;
  };
  const parts = { ".updates-summary": element(), ".updates-list": element(), ".updates-rest": element(), ".updates-status": element() };
  const section = /** @type {HTMLElement} */ (/** @type {unknown} */ ({ hidden: true, querySelector: (/** @type {keyof typeof parts} */ name) => parts[name] }));
  /** @type {any} */ (globalThis).document = { createElement: element };
  const reply = { ...fixture, images: fixture.images.map((row) => (row.service === "jellyfin" ? { ...row, pinned: true } : row)) };
  await showImageUpdates(section, true, { fetch: /** @type {typeof fetch} */ (async () => new Response(JSON.stringify(reply), { status: 200 })), timeOf });
  const rows = parts[".updates-list"].children;
  assert.deepEqual(rows.map((/** @type {any} */ item) => item.children.map((/** @type {any} */ part) => part.textContent)), [
    ["jellyfin", "Release notes", pinnedAction],
    ["sonarr", "Release notes", "Update"],
  ]);
  assert.equal(rows[0].className, "updates-held");
  assert.match(parts[".updates-rest"].textContent, /like jellyfin: docker pull jellyfin\/jellyfin:latest prints the new digest, .* then docker compose up -d jellyfin\./, "what to do by hand is under the list, once");
  assert.equal(parts[".updates-summary"].textContent, "Checked 10:00: 2 containers have a newer image.", "a newer build is still told");
});

test("a check that couldn't tell never says nothing's newer, on the page or on More, and an old one has its day", async () => {
  const shown = imageUpdatesFrom(fixture);
  assert.ok(shown !== null);
  const blind = { ...shown, newer: 0, check: { ...shown.check, at: "2026-11-02T10:00:00.000Z" }, images: shown.images.map((row) => ({ ...row, newer: null, latest: null, why: "the registry couldn't be reached" })) };
  assert.equal(updatesSummary(blind, timeOf), "Checked 10:00: it couldn't tell for any of them.");
  assert.deepEqual(updatesLine(blind), { text: "Couldn't tell for any of them", look: true });
  const stopped = { ...shown, newer: 0, images: shown.images.map((row) => (row.why === null ? { ...row, newer: false } : { ...row, newer: null, why: "Not running" })) };
  assert.deepEqual(updatesLine(stopped), { text: "Nothing newer", look: false }, "one that isn't running isn't a check that failed");
  assert.deepEqual(updatesLine({ ...shown, newer: 0, images: shown.images.map((row) => (row.service === "byparr" ? row : { ...row, newer: false })) }), { text: "Nothing newer \u00b7 can't tell for 1", look: false });
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/image-updates": blind }, hash: "#updates" });
  assert.match(page.byId("image-updates").querySelector(".updates-summary").textContent, /^Checked (?:2 Nov|Nov 2): it couldn't tell/, "a weekday alone would look like this week");
});

test("the release notes keep to one line, and a pinned one's words go under it", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\n\.updates-list a \{[^}]*\n  white-space: nowrap;\n/);
  assert.match(css, /\n\.updates-list li \{\n  flex-wrap: wrap;\n\}/);
  assert.match(css, /\n\.updates-held \.small \{\n  flex-basis: 100%;\n\}/);
  assert.match(css, /\n\.updates-rest \{\n  overflow-wrap: anywhere;\n\}/, "an image's long name stays in the card");
});

test("the pinned steps are only there while a pinned one has something newer", () => {
  const shown = imageUpdatesFrom(fixture);
  assert.ok(shown !== null);
  assert.equal(pinnedSteps(shown), "");
  assert.equal(pinnedSteps({ ...shown, images: shown.images.map((row) => ({ ...row, pinned: true, newer: false })) }), "");
});

test("an update is followed to its end: done, failed, turned down or never picked up, it says which and reads the list again", async () => {
  const id = "0123456789abcdef";
  const ends = /** @type {[any, RegExp][]} */ ([
    [{ state: "done", exit: 0 }, /^jellyfin is updated and running again\.$/],
    [{ state: "done", exit: 73 }, /^The download failed, so jellyfin wasn't touched\.$/],
    [{ state: "done", exit: 1 }, /^jellyfin was asked to update but didn't finish\. On the server, docker compose ps jellyfin says/],
    [{ state: "refused", why: "the hub is locked down" }, /^jellyfin wasn't updated: the hub is locked down\.$/],
    [{ state: "dropped" }, /^The server's runner didn't pick it up, so jellyfin wasn't touched\./],
  ]);
  for (const [result, words] of ends) assert.match(updateEnd("jellyfin", result) ?? "", words);
  assert.equal(updateEnd("jellyfin", { state: "refused" }), "jellyfin wasn't updated: the server's runner turned it down.");
  for (const going of [{ state: "waiting" }, { state: "running" }, null, {}]) assert.equal(updateEnd("jellyfin", going), null);
  let chore = /** @type {any} */ ({ state: "waiting" });
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/image-updates/jellyfin/update": { id }, [`/api/chores/${id}`]: () => chore }, hash: "#updates" });
  const says = () => page.byId("image-updates").querySelector(".updates-status").textContent;
  const button = () => page.byId("image-updates").querySelectorAll(".updates-list button")[0];
  button().click();
  await page.settle();
  assert.deepEqual([says(), button().disabled], [askedSays, true]);
  page.replies[`/api/chores/${id}`] = offline;
  await page.pass(6_050);
  assert.equal(says(), askedSays, "a hub that can't be reached for a moment is asked again");
  page.replies[`/api/chores/${id}`] = () => chore;
  const reads = page.asked("/api/image-updates");
  chore = { state: "done", exit: 73 };
  await page.pass(3_050);
  assert.deepEqual([says(), page.asked("/api/image-updates") > reads], ["The download failed, so jellyfin wasn't touched.", true]);
  page.replies[`/api/chores/${id}`] = () => replied(404, { error: "No chore with that id" });
  button().click();
  await page.settle();
  await page.pass(15_050);
  assert.match(says(), /^Couldn't tell how updating jellyfin went\./);
  let asks = 0;
  page.replies[`/api/chores/${id}`] = () => (asks++ % 3 === 0 ? { state: "running" } : replied(404, { error: "No chore with that id" }));
  button().click();
  await page.settle();
  await page.pass(20 * 60_000, 3_000);
  assert.equal(says(), askedSays, "a miss or two between answers isn't the end of it");
  await page.pass(3 * 60_000, 3_000);
  assert.match(says(), /^Couldn't tell how updating jellyfin went\./, "and it's never followed for ever");
  page.replies["POST /api/image-updates/jellyfin/update"] = offline;
  page.forget();
  button().click();
  await page.settle();
  assert.deepEqual([says(), button().disabled], ["Couldn't reach the API, so it may not have been asked. Try again in a moment.", false]);
  page.replies["POST /api/image-updates/jellyfin/update"] = { id };
  page.replies[`/api/chores/${id}`] = () => replied(401, { error: "Unauthorized" });
  button().click();
  await page.settle();
  page.forget();
  await page.pass(60_000);
  assert.deepEqual([page.shown("login-form"), page.asked(`/api/chores/${id}`)], [true, 1], "a login that's run out isn't asked with again and again");
});

test("what it can't tell is never called nothing newer, and why is said once and never as can't tell (can't tell)", async () => {
  const shown = imageUpdatesFrom(fixture);
  assert.ok(shown !== null);
  const same = shown.images.map((row) => ({ ...row, newer: row.newer === null ? null : false, latest: row.running }));
  assert.equal(updatesSummary({ ...shown, newer: 0, images: same }, timeOf), "Checked 10:00: nothing newer that it can see, and it couldn't tell for 1.");
  const blind = { ...fixture, newer: 0, runningAt: null, runningWhy: "The hub couldn't read the running digests file", images: fixture.images.map((row) => ({ ...row, running: null, newer: null, why: null })) };
  const part = () => ({ textContent: "", replaceChildren: () => undefined });
  const parts = { ".updates-summary": part(), ".updates-list": part(), ".updates-rest": part(), ".updates-status": part() };
  const section = /** @type {HTMLElement} */ (/** @type {unknown} */ ({ hidden: true, querySelector: (/** @type {keyof typeof parts} */ name) => parts[name] }));
  const show = (/** @type {object} */ reply) => showImageUpdates(section, true, { fetch: /** @type {typeof fetch} */ (async () => new Response(JSON.stringify(reply), { status: 200 })), timeOf });
  await show(blind);
  assert.equal(parts[".updates-summary"].textContent, "Checked 10:00: it couldn't tell for any of them.");
  assert.equal(parts[".updates-rest"].textContent, "Can't tell: adguard, homepage, jellyfin, qbittorrent, prowlarr, sonarr, radarr, byparr, seerr. The hub couldn't read the running digests file.");
  await show({ ...blind, runningWhy: "The runner hasn't written the running digests yet: is home-hub-runner@<user>.path enabled?" });
  assert.match(parts[".updates-rest"].textContent, /seerr\. The runner hasn't written .* enabled\?$/);
});
