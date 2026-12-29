import assert from "node:assert/strict";
import { test } from "node:test";
import { activities, createJarvisDesk, lookUpKeptMs, lookUpSteps, mostCards, mostHeardChars, mostSaidChars, mostSearches, mostSiteChars, readReport, runningMs, siteStates, wordsKeptMs, type JarvisReport, type LookUp } from "./jarvis.js";
import { pageHeldLongestMs, pageShownMs } from "./pages.js";

const quiet: JarvisReport = { activity: "waiting", muted: false, heard: null, said: null, lookUp: null };

test("a report is read when it has every part right", () => {
  assert.deepEqual(readReport({ activity: "speaking", muted: false, heard: { text: "what's on tomorrow", voice: "owner", slot: null }, said: "Bins go out tonight." }), { activity: "speaking", muted: false, heard: { text: "what's on tomorrow", voice: "owner", slot: null }, said: "Bins go out tonight.", lookUp: null });
});

test("every activity is allowed, and nothing else", () => {
  for (const activity of activities) assert.equal((readReport({ ...quiet, activity }) as JarvisReport).activity, activity);
  for (const activity of ["idle", "Speaking", "", null, 3]) assert.deepEqual(readReport({ ...quiet, activity }), { refused: `activity must be one of ${activities.join(", ")}` });
});

test("muted, heard and said can be left out, and count as unknown or nothing", () => {
  assert.deepEqual(readReport({ activity: "waiting" }), { activity: "waiting", muted: null, heard: null, said: null, lookUp: null });
});

test("anything that isn't an object, or has other fields, is refused", () => {
  for (const body of [null, "waiting", [], 1]) assert.deepEqual(readReport(body), { refused: "Send a JSON object with activity, muted, heard and said" });
  assert.deepEqual(readReport({ ...quiet, words: "hi" }), { refused: "Only activity, muted, heard, said, lookUp, answers, using, yes are allowed" });
  assert.deepEqual(readReport({ ...quiet, heard: { text: "hi", voice: null, slot: null, who: "pat" } }), { refused: "heard must be null or an object with text, voice and slot" });
});

test("muted must be true, false or null", () => {
  assert.deepEqual(readReport({ ...quiet, muted: "yes" }), { refused: "muted must be true, false or null" });
  assert.equal((readReport({ ...quiet, muted: null }) as JarvisReport).muted, null);
  assert.equal((readReport({ ...quiet, muted: true }) as JarvisReport).muted, true);
});

test("what was heard needs words, a known voice and a slot only for another voice", () => {
  assert.deepEqual(readReport({ ...quiet, heard: { text: "  ", voice: null, slot: null } }), { refused: "heard.text must be what was heard" });
  assert.deepEqual(readReport({ ...quiet, heard: { text: "hi", voice: "pat", slot: null } }), { refused: "heard.voice must be null or one of owner, other, unknown" });
  assert.deepEqual(readReport({ ...quiet, heard: { text: "hi", voice: "other", slot: 5 } }), { refused: "heard.slot must be null or a whole number from 0 to 4" });
  assert.deepEqual(readReport({ ...quiet, heard: { text: "hi", voice: "other", slot: 1.5 } }), { refused: "heard.slot must be null or a whole number from 0 to 4" });
  assert.deepEqual(readReport({ ...quiet, heard: { text: "hi", voice: "owner", slot: 2 } }), { refused: "heard.slot is only for another known voice" });
  assert.deepEqual((readReport({ ...quiet, heard: { text: "hi", voice: "other", slot: 4 } }) as JarvisReport).heard, { text: "hi", voice: "other", slot: 4 });
  assert.deepEqual((readReport({ ...quiet, heard: { text: "hi" } }) as JarvisReport).heard, { text: "hi", voice: null, slot: null });
});

test("words are tidied and cut to their limits", () => {
  const report = readReport({ ...quiet, heard: { text: `a\u0007b${"x".repeat(400)}`, voice: null, slot: null }, said: `one\r\ntwo${"y".repeat(700)}` }) as JarvisReport;
  assert.equal(report.heard?.text.length, mostHeardChars);
  assert.ok(report.heard?.text.startsWith("a b"));
  assert.equal(report.said?.length, mostSaidChars);
  assert.ok(report.said?.startsWith("one\ntwo"));
  assert.equal((readReport({ ...quiet, said: "   " }) as JarvisReport).said, null);
  assert.deepEqual(readReport({ ...quiet, said: 5 }), { refused: "said must be null or Jarvis's words" });
});

test("before Jarvis reports, the desk says he isn't running", () => {
  assert.deepEqual(createJarvisDesk().view(1000), { seq: 0, running: false, activity: "waiting", muted: null, heard: null, said: null, saidAgeMs: null, lookUp: null, page: null, homeTab: null, opens: 0, backs: 0 });
});

test("a report is shown with how long ago the words came, and moves seq on", () => {
  const desk = createJarvisDesk();
  assert.equal(desk.report({ activity: "thinking", muted: false, heard: { text: "hi", voice: "other", slot: 2 }, said: null, lookUp: null }, 1000), 1);
  assert.deepEqual(desk.view(1500), { seq: 1, running: true, activity: "thinking", muted: false, heard: { text: "hi", voice: "other", slot: 2, ageMs: 500 }, said: null, saidAgeMs: null, lookUp: null, page: null, homeTab: null, opens: 0, backs: 0 });
});

test("the same report again keeps seq and the words' ages, so a heartbeat wakes nobody", () => {
  const desk = createJarvisDesk();
  const report: JarvisReport = { activity: "speaking", muted: false, heard: { text: "hi", voice: null, slot: null }, said: "Hello.", lookUp: null };
  desk.report(report, 1000);
  assert.equal(desk.report({ ...report, heard: { text: "hi", voice: null, slot: null } }, 21_000), 1);
  const view = desk.view(21_000);
  assert.equal(view.heard?.ageMs, 20_000);
  assert.equal(view.saidAgeMs, 20_000);
});

test("growing words count as new, and their age starts again", () => {
  const desk = createJarvisDesk();
  desk.report({ ...quiet, activity: "speaking", said: "Hello." }, 1000);
  assert.equal(desk.report({ ...quiet, activity: "speaking", said: "Hello. Bins tonight." }, 2000), 2);
  assert.equal(desk.view(2500).saidAgeMs, 500);
});

test("words are forgotten a minute after they came, even while the same words keep being sent", () => {
  const desk = createJarvisDesk();
  desk.report({ ...quiet, heard: { text: "hi", voice: null, slot: null }, said: "Hello." }, 1000);
  desk.report({ ...quiet, heard: { text: "hi", voice: null, slot: null }, said: "Hello." }, 1000 + wordsKeptMs - 1);
  assert.notEqual(desk.view(1000 + wordsKeptMs).heard, null);
  const later = desk.view(1001 + wordsKeptMs);
  assert.deepEqual([later.heard, later.said, later.saidAgeMs], [null, null, null]);
});

test("words forgotten aren't brought back by a heartbeat holding the same words", () => {
  const desk = createJarvisDesk();
  const heard = { text: "hi", voice: null, slot: null };
  desk.report({ ...quiet, heard, said: "Hello." }, 1000);
  assert.equal(desk.view(2000 + wordsKeptMs).said, null);
  desk.report({ ...quiet, heard, said: "Hello." }, 3000 + wordsKeptMs);
  const view = desk.view(3000 + wordsKeptMs);
  assert.deepEqual([view.heard, view.said], [null, null]);
});

test("the same words can be shown again once something else came between", () => {
  const desk = createJarvisDesk();
  desk.report({ ...quiet, said: "Hello." }, 1000);
  desk.view(2000 + wordsKeptMs);
  desk.report({ ...quiet, said: null }, 3000 + wordsKeptMs);
  desk.report({ ...quiet, said: "Hello." }, 4000 + wordsKeptMs);
  assert.deepEqual([desk.view(4000 + wordsKeptMs).said, desk.view(4000 + wordsKeptMs).saidAgeMs], ["Hello.", 0]);
});

test("new words after forgotten ones are shown", () => {
  const desk = createJarvisDesk();
  desk.report({ ...quiet, said: "Hello." }, 1000);
  desk.view(2000 + wordsKeptMs);
  desk.report({ ...quiet, said: "Bins tonight." }, 3000 + wordsKeptMs);
  assert.equal(desk.view(3000 + wordsKeptMs).said, "Bins tonight.");
});

test("words forgotten are shown when they're really said again after different words, with no empty report between", () => {
  const desk = createJarvisDesk();
  const heard = (text: string) => ({ text, voice: null, slot: null });
  desk.report({ ...quiet, heard: heard("lights on"), said: "Done." }, 1000);
  const old = 2000 + wordsKeptMs;
  desk.report({ ...quiet, heard: heard("lights on"), said: "Done." }, old);
  assert.deepEqual([desk.view(old).heard, desk.view(old).said], [null, null]);
  desk.report({ ...quiet, heard: heard("what's next"), said: "Bins tonight." }, old + 1000);
  desk.report({ ...quiet, heard: heard("lights on"), said: "Done." }, old + 2000);
  const again = desk.view(old + 2000);
  assert.deepEqual([again.heard?.text, again.heard?.ageMs, again.said, again.saidAgeMs], ["lights on", 0, "Done.", 0]);
});

test("with no report for a while he counts as not running, and his state is dropped", () => {
  const desk = createJarvisDesk();
  desk.report({ activity: "speaking", muted: true, heard: { text: "hi", voice: null, slot: null }, said: "Hi.", lookUp: null }, 1000);
  assert.equal(desk.view(1000 + runningMs).running, true);
  assert.deepEqual(desk.view(1001 + runningMs), { seq: 2, running: false, activity: "waiting", muted: null, heard: null, said: null, saidAgeMs: null, lookUp: null, page: null, homeTab: null, opens: 0, backs: 0 });
  assert.equal(desk.view(5000 + runningMs).seq, 2);
  assert.equal(desk.report({ ...quiet }, 6000 + runningMs), 3);
});

test("waiting ends at once when seq has moved, and when a report comes", async () => {
  const desk = createJarvisDesk();
  const never = new AbortController().signal;
  desk.report(quiet, 1000);
  await desk.waitForChange(0, 60_000, never);
  let woke = false;
  const waiting = desk.waitForChange(1, 60_000, never).then(() => (woke = true));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(woke, false);
  desk.report(quiet, 2000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(woke, false);
  desk.report({ ...quiet, activity: "listening" }, 3000);
  await waiting;
  assert.equal(woke, true);
});

test("waiting ends after its time, or when called off", async () => {
  const desk = createJarvisDesk();
  const began = Date.now();
  await desk.waitForChange(0, 30, new AbortController().signal);
  assert.ok(Date.now() - began >= 25);
  const stop = new AbortController();
  const waiting = desk.waitForChange(0, 60_000, stop.signal);
  stop.abort();
  await waiting;
  stop.abort();
  await desk.waitForChange(0, 60_000, stop.signal);
});

test("a page opened on the wall shows for two minutes, from when it was opened, then the main page comes back", () => {
  const desk = createJarvisDesk();
  const before = desk.view(1000).seq;
  const opened = desk.openPage("server", "words", 1000);
  assert.equal(opened, before + 1);
  assert.equal(desk.view(1000).opens, 1, "each opening is counted, so a screen can tell a new one from the same one read again");
  assert.deepEqual(desk.view(61_000).page, { id: "server", tab: "server", by: "words", ageMs: 60_000 });
  assert.equal(desk.view(1000 + pageShownMs - 1).page?.id, "server");
  const atEnd = desk.view(1000 + pageShownMs);
  assert.deepEqual([atEnd.page, atEnd.seq], [null, opened + 1], "its end moves the number on, so a screen waiting hears of it");
});

test("if the server's clock steps back while a page is open, its age reads as nought, never less", () => {
  const desk = createJarvisDesk();
  desk.openPage("server", "words", 60_000);
  assert.deepEqual(desk.view(1000).page, { id: "server", tab: "server", by: "words", ageMs: 0 });
});

test("opening another page replaces the first and starts its two minutes again, and back closes it at once", () => {
  const desk = createJarvisDesk();
  desk.openPage("server", "words", 0);
  desk.openPage("deals", "jarvis", 100_000);
  assert.deepEqual(desk.view(200_000).page, { id: "dealwatch", tab: "dealwatch", by: "jarvis", ageMs: 100_000 });
  assert.equal(desk.view(200_000).opens, 2);
  const seq = desk.view(200_000).seq;
  assert.equal(desk.closePage(200_000), true);
  assert.deepEqual([desk.view(200_000).page, desk.view(200_000).seq, desk.view(200_000).backs], [null, seq + 1, 1]);
  assert.equal(desk.closePage(200_000), false, "back with nothing open on the hub says so");
  assert.deepEqual([desk.view(200_000).seq, desk.view(200_000).backs], [seq + 2, 2], "but still counts, so a screen with a card of its own open closes it too");
  desk.openPage("server", "words", 300_000);
  assert.equal(desk.closePage(300_000 + pageShownMs + 1), false, "a page whose time is up is already gone");
});

test("a page can be kept up past its time, from what it shows, without counting as a new opening; never shortened, never reopened and never past twelve hours", () => {
  const desk = createJarvisDesk();
  desk.openPage("circuit", "words", 1000);
  const seq = desk.view(1000).seq;
  assert.equal(desk.keepPage?.("circuit", 100_000, 100_000 + pageShownMs), true);
  assert.deepEqual([desk.view(100_000).opens, desk.view(100_000).seq], [1, seq], "a hold wakes nobody and isn't a new opening");
  assert.deepEqual(desk.view(1000 + pageShownMs).page, { id: "bench", tab: "bench", what: "circuit", by: "words", ageMs: pageShownMs, shownMs: 99_000 + pageShownMs });
  assert.equal(desk.keepPage?.("circuit", 150_000, 120_000), false, "a hold never shortens the page");
  assert.equal(desk.keepPage?.("server", 150_000, 900_000), false, "only the page that's open can be held");
  assert.equal(desk.view(100_000 + pageShownMs - 1).page?.id, "bench");
  assert.equal(desk.view(100_000 + pageShownMs).page, null, "it closes once the hold runs out");
  assert.equal(desk.keepPage?.("circuit", 100_000 + pageShownMs, 900_000), false, "a page whose time is up isn't brought back");
  desk.openPage("circuit", "words", 1_000_000);
  desk.closePage(1_000_100);
  assert.deepEqual([desk.keepPage?.("circuit", 1_000_200, 2_000_000), desk.view(1_000_200).page], [false, null], "back is never undone by a hold");
  desk.openPage("circuit", "words", 0);
  desk.keepPage?.("circuit", 60_000, pageHeldLongestMs * 2);
  assert.equal(desk.view(0).page?.shownMs, pageHeldLongestMs);
});

test("a page opening wakes a screen waiting on the long poll", { timeout: 5_000 }, async () => {
  const desk = createJarvisDesk();
  const seq = desk.view(0).seq;
  const waiting = desk.waitForChange(seq, 4_000, new AbortController().signal);
  setTimeout(() => desk.openPage("alerts", "words", 0), 20);
  const started = Date.now();
  await waiting;
  assert.ok(Date.now() - started < 2_000);
});

const looking: LookUp = { step: "reading", searches: 2, cards: [{ site: "example.org", state: "read" }, { site: "example.net", state: "found" }] };

test("a look-up is read with its step, how many searches and up to four cards, each a site and how far it got", () => {
  assert.deepEqual((readReport({ ...quiet, activity: "looking", lookUp: looking }) as JarvisReport).lookUp, looking);
  for (const step of lookUpSteps) assert.equal((readReport({ ...quiet, lookUp: { ...looking, step } }) as JarvisReport).lookUp?.step, step);
  for (const state of siteStates) assert.equal((readReport({ ...quiet, lookUp: { ...looking, cards: [{ site: "example.org", state }] } }) as JarvisReport).lookUp?.cards[0].state, state);
  assert.equal((readReport({ ...quiet, lookUp: { ...looking, searches: mostSearches } }) as JarvisReport).lookUp?.searches, 99);
  assert.equal((readReport({ ...quiet, lookUp: null }) as JarvisReport).lookUp, null);
  assert.equal((readReport(quiet) as JarvisReport).lookUp, null);
});

test("a look-up that's the wrong shape is refused with why", () => {
  const card = { site: "example.org", state: "read" };
  const cases: Array<[unknown, string]> = [
    ["reading", "lookUp must be null or an object with step, searches and cards"],
    [{ ...looking, question: "what's new" }, "lookUp must be null or an object with step, searches and cards"],
    [{ ...looking, step: "thinking" }, "lookUp.step must be one of asking, searching, reading, answering"],
    [{ ...looking, searches: -1 }, "lookUp.searches must be a whole number from 0 to 99"],
    [{ ...looking, searches: 100 }, "lookUp.searches must be a whole number from 0 to 99"],
    [{ ...looking, searches: 1.5 }, "lookUp.searches must be a whole number from 0 to 99"],
    [{ ...looking, searches: "2" }, "lookUp.searches must be a whole number from 0 to 99"],
    [{ ...looking, cards: "example.org" }, "lookUp.cards must be a list of at most 4"],
    [{ ...looking, cards: Array.from({ length: mostCards + 1 }, (_, i) => ({ site: `s${i}.example`, state: "found" })) }, "lookUp.cards must be a list of at most 4"],
    [{ ...looking, cards: ["example.org"] }, "each of lookUp.cards must be an object with site and state"],
    [{ ...looking, cards: [{ ...card, title: "Releases" }] }, "each of lookUp.cards must be an object with site and state"],
    [{ ...looking, cards: [{ ...card, state: "opened" }] }, "each card's state must be one of found, reading, read, not read"],
    [{ ...looking, cards: [{ ...card, site: 5 }] }, "each card's site must be a site's name"],
  ];
  for (const [lookUp, refused] of cases) assert.deepEqual(readReport({ ...quiet, lookUp }), { refused }, JSON.stringify(lookUp));
});

test("a card whose site isn't a plain site name of up to 64 characters, ending in a dot and a name, is dropped, not shown, and so is a second card for the same site", () => {
  const long = `${"a".repeat(mostSiteChars - 8)}.example`;
  const cards = [long, `a${long}`, "Example.org", "[::1]", "a b.example", "", "a..example", "xn--bcher-kva.example", "192.168.1.1", "localhost", "example.org"].map((site) => ({ site, state: "found" }));
  const read = (sites: typeof cards) => (readReport({ ...quiet, lookUp: { ...looking, cards: sites } }) as JarvisReport).lookUp?.cards.map((one) => one.site);
  assert.deepEqual(read(cards.slice(0, 4)), [long]);
  assert.deepEqual(read(cards.slice(4, 8)), ["xn--bcher-kva.example"]);
  assert.deepEqual(read([...cards.slice(8), { site: "example.org", state: "read" }]), ["example.org"], "an address that's only numbers, or a name with no dot, is dropped too");
});

test("a look-up that changes moves seq on and is shown, the same one again on a heartbeat doesn't, and one unchanged for 90 seconds stops showing", () => {
  const desk = createJarvisDesk();
  desk.report({ ...quiet, activity: "looking" }, 1000);
  assert.equal(desk.report({ ...quiet, activity: "looking", lookUp: looking }, 2000), 2);
  assert.deepEqual(desk.view(2000).lookUp, looking);
  assert.equal(desk.report({ ...quiet, activity: "looking", lookUp: { ...looking, cards: [...looking.cards] } }, 20_000), 2, "the same cards again wake nobody");
  assert.equal(desk.report({ ...quiet, activity: "looking", lookUp: { ...looking, cards: [{ site: "example.org", state: "read" }, { site: "example.net", state: "read" }] } }, 30_000), 3);
  assert.equal(desk.report({ ...quiet, activity: "looking", lookUp: { ...looking, searches: 3, cards: [{ site: "example.org", state: "read" }, { site: "example.net", state: "read" }] } }, 40_000), 4);
  assert.equal(desk.report({ ...quiet, activity: "thinking", lookUp: { ...looking, step: "answering", searches: 3, cards: [{ site: "example.org", state: "read" }, { site: "example.net", state: "read" }] } }, 50_000), 5);
  const last = { ...looking, step: "answering" as const, searches: 3, cards: [{ site: "example.org", state: "read" as const }, { site: "example.net", state: "read" as const }] };
  for (let at = 70_000; at <= 50_000 + lookUpKeptMs; at += 20_000) desk.report({ ...quiet, activity: "thinking", lookUp: last }, at);
  assert.deepEqual(desk.view(50_000 + lookUpKeptMs).lookUp, last);
  assert.equal(desk.view(50_001 + lookUpKeptMs).lookUp, null);
  assert.equal(desk.report({ ...quiet }, 60_000 + lookUpKeptMs), 6);
  assert.equal(desk.view(60_000 + lookUpKeptMs).lookUp, null);
});

test("the answers Jarvis is offering are passed to the wall for its say hints, short plain text only, and left out when there are none", () => {
  const desk = createJarvisDesk();
  const asked = readReport({ ...quiet, answers: ["I'm up", "5 more minutes"] }) as JarvisReport;
  assert.deepEqual(asked.answers, ["I'm up", "5 more minutes"]);
  const before = desk.report(quiet, 0);
  assert.equal("answers" in desk.view(0), false, "with none, the view is as it always was");
  const after = desk.report(asked, 10);
  assert.ok(after > before, "new answers wake the wall");
  assert.deepEqual(desk.view(10).answers, ["I'm up", "5 more minutes"]);
  assert.equal(desk.report(asked, 20), after, "the same answers again wake nobody");
  assert.ok(desk.report(quiet, 30) > after);
  assert.equal("answers" in desk.view(30), false);
  for (const answers of [[], ["<script>"], ["a", "b", "c", "d"], "yes", ["x".repeat(41)]]) assert.ok("refused" in readReport({ ...quiet, answers }), JSON.stringify(answers));
});
