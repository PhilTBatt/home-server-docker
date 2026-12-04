// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { canShare, copyLink, errorText, isShareReply, shareData, shareLink, shareLinkPattern, shareView, shareWords } from "./train-share-card.js";

const link = "https://www.realtimetrains.co.uk/service/gb-nr:SA0718/2026-03-10/detailed";
const reply = { link, source: "on-board", guessed: false, onBoardMissed: false, view: "detailed", standIn: false, title: "ignored", text: "ignored", train: { departs: "07:18", from: "Alpha Central", fromCode: "XAC", to: "Hotel Halt", day: "2026-03-10", headcode: "2A57" }, unverified: [], credit: "Train times from Realtime Trains (realtimetrains.co.uk)" };

test("the phone takes only a reply whose link is RTT's public train page, built the hub's way", () => {
  assert.ok(isShareReply(reply));
  assert.ok(isShareReply({ ...reply, link: "https://www.realtimetrains.co.uk/service/gb-nr:P35195/2026-03-10" }));
  for (const bad of ["http://www.realtimetrains.co.uk/service/gb-nr:SA0718/2026-03-10/detailed", "https://www.realtimetrains.co.uk.evil.test/service/gb-nr:SA0718/2026-03-10", "https://www.realtimetrains.co.uk/service/gb-nr:SA0718/2026-03-10/detailed?x=1", "https://www.realtimetrains.co.uk/service/gb-nr:SA0718/2026-03-10/detailed#x", "data:text/plain,x", "https://example.invalid/", `${link}\n`]) {
    assert.ok(!shareLinkPattern.test(bad), bad);
    assert.ok(!isShareReply({ ...reply, link: bad }), bad);
    assert.equal(shareData(bad), null);
  }
  for (const broken of [{ ...reply, source: "wall" }, { ...reply, guessed: "no" }, { ...reply, train: { ...reply.train, departs: "7:18" } }, { ...reply, train: { ...reply.train, from: "" } }, { ...reply, standIn: undefined }, null, []]) assert.ok(!isShareReply(broken), JSON.stringify(broken));
});

test("the card says which train and why, and warns that a stand-in link won't open", () => {
  if (!isShareReply(reply)) throw new Error("bad fixture");
  assert.deepEqual(shareView(reply), { train: "The 07:18 from Alpha Central to Hotel Halt", note: "The train you said you're on.", link });
  assert.match(shareView({ ...reply, guessed: true }).note, /check it's yours/);
  assert.equal(shareView({ ...reply, source: "shown" }).note, "The train on the wall.");
  assert.match(shareView({ ...reply, source: "shown", onBoardMissed: true }).note, /wasn't found/);
  assert.match(shareView({ ...reply, standIn: true }).note, /made-up train and won't open/);
  assert.equal(errorText({ error: "Nope", choices: ["A", "B"] }, 409), "Nope: A, B.");
  assert.equal(errorText(null, 502), "The hub said 502.");
});

test("sharing sends fixed words and the link, never the hub's own text; a closed sheet, a lost tap and no share sheet each say so", async () => {
  /** @type {unknown[]} */
  const sent = [];
  const ok = { share: async (/** @type {unknown} */ data) => void sent.push(data) };
  assert.equal(await shareLink(ok, link), "sent");
  assert.deepEqual(sent, [{ title: "My train", text: "Follow my train on Realtime Trains", url: link }]);
  const failing = (/** @type {string} */ name) => ({ share: async () => Promise.reject(Object.assign(new Error("x"), { name })) });
  assert.equal(await shareLink(failing("AbortError"), link), "closed");
  assert.equal(await shareLink(failing("NotAllowedError"), link), "tap");
  assert.equal(await shareLink(failing("DataError"), link), "failed");
  assert.equal(await shareLink({}, link), "none");
  assert.equal(await shareLink({ share: ok.share, canShare: () => false }, link), "none");
  assert.equal(await shareLink(ok, "https://example.invalid/"), "failed");
  assert.equal(sent.length, 1, "nothing but the checked link is ever shared");
  assert.ok(canShare(ok, { title: "t", text: "t", url: link }));
  assert.ok(Object.values(shareWords).every((words) => words.length > 0));
});

test("copying takes only the checked link and says when the clipboard refuses", async () => {
  /** @type {string[]} */
  const copied = [];
  const board = { clipboard: { writeText: async (/** @type {string} */ text) => void copied.push(text) } };
  assert.equal(await copyLink(board, link), true);
  assert.equal(await copyLink(board, "https://example.invalid/"), false);
  assert.deepEqual(copied, [link]);
  assert.equal(await copyLink({ clipboard: { writeText: async () => Promise.reject(new Error("no")) } }, link), false);
  assert.equal(await copyLink({}, link), false);
});
