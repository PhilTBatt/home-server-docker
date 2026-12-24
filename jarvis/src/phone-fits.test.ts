import assert from "node:assert/strict";
import { test } from "node:test";
import { actionQuestion, describeAction, hubActionTools, hubLaterTools, lookupMs, mostPhoneQuestion } from "./hub-tools.js";
import { lookUpToolName } from "./look-up-tool.js";
import { fitsPhone, phoneQuestion } from "./phone.js";
import { phoneWordQuestion } from "./phone-words.js";
import { restartNames } from "./restart-tools.js";
import { pageToolName } from "./wall-page.js";

const wide = "\u{1f600}";
const lure = "a.example ";
const id = "0a1b2c3d";
const device = "d".repeat(128);
const uri = `spotify:playlist:${"a".repeat(22)}`;
const track = `spotify:track:${"a".repeat(22)}`;
const station = `A${"a".repeat(59)}`;

async function longestOfEach(): Promise<Record<string, string>> {
  const described = (name: string, input: unknown) =>
    describeAction(
      name,
      input,
      async () => ({ name: wide.repeat(400), percent: 100 }),
      undefined,
      lookupMs,
      async (kind, mediaId) => ({ kind, mediaId, title: `x${wide.repeat(200)}`, year: null, status: "unknown" }),
      async () => ({ title: wide.repeat(400), year: 2000, device: wide.repeat(400) }),
      async () => true,
    );
  const patterns = ["bedtime", "trains", "backup", `snooze-${id}`].map((key) => actionQuestion("accept_pattern", { key }));
  return {
    scan_library: actionQuestion("scan_library", {}),
    pause_print: actionQuestion("pause_print", {}),
    stop_print: actionQuestion("stop_print", {}),
    stop_download: await described("stop_download", { hash: "a".repeat(40) }),
    start_download: await described("start_download", { hash: "a".repeat(40) }),
    add_watcher: actionQuestion("add_watcher", { kind: "download-finished", name: "n".repeat(40), hours: 168, then: `${lure}${wide.repeat(400)}` }),
    cancel_watcher: actionQuestion("cancel_watcher", { id }),
    cancel_reminder: actionQuestion("cancel_reminder", { id }),
    run_chore: actionQuestion("run_chore", { job: `switch-off-${"a".repeat(30)}` }),
    request_media: await described("request_media", { mediaId: 999_999_999, kind: "series", title: wide.repeat(40) }),
    accept_pattern: patterns.reduce((longest, one) => (one.length > longest.length ? one : longest)),
    update_container: await described("update_container", { service: "qbittorrent" }),
    play_library: await described("play_library", { itemId: "a".repeat(32), sessionId: "b".repeat(64), fromStart: true }),
    save_room_layout: actionQuestion("save_room_layout", { name: wide.repeat(16), replace: id }),
    set_scene: actionQuestion("set_scene", { scene: "wwwwwwww-wwwwwwww-wwwwwwww" }),
    cancel_countdown: actionQuestion("cancel_countdown", { id }),
    remove_from_list: actionQuestion("remove_from_list", { id, list: "aaaaaaaa aaaaaaa aaaaaaa" }),
    clear_list: actionQuestion("clear_list", { list: "aaaaaaaa aaaaaaa aaaaaaa" }),
    send_to_phone: actionQuestion("send_to_phone", { text: wide.repeat(4000) }),
    watch_train: actionQuestion("watch_train", { from: station, at: "23:59", to: station, day: "tomorrow", minutes: 120 }),
    set_leave_plan: actionQuestion("set_leave_plan", { place: `A${"a".repeat(29)}`, arrive: "23:59", day: "tomorrow" }),
    clear_leave_plan: actionQuestion("clear_leave_plan", { day: "tomorrow" }),
    spotify_play: actionQuestion("spotify_play", { uri, device }),
    spotify_pause: actionQuestion("spotify_pause", { device }),
    spotify_next: actionQuestion("spotify_next", { device }),
    spotify_previous: actionQuestion("spotify_previous", { device }),
    spotify_seek: actionQuestion("spotify_seek", { positionMs: 86_400_000, device }),
    spotify_volume: actionQuestion("spotify_volume", { percent: 100, device }),
    spotify_shuffle: actionQuestion("spotify_shuffle", { on: false, device }),
    spotify_repeat: actionQuestion("spotify_repeat", { mode: "context", device }),
    spotify_queue_add: actionQuestion("spotify_queue_add", { uri, device }),
    spotify_transfer: actionQuestion("spotify_transfer", { device, play: true }),
    party_skip_vote: actionQuestion("party_skip_vote", {}),
    restart_apps: actionQuestion("restart_apps", { apps: Object.keys(restartNames) }),
    open_door: actionQuestion("open_door", {}),
    close_door: actionQuestion("close_door", {}),
    start_robot_run: actionQuestion("start_robot_run", { robot: "0000000c", goal: "push", generations: 2000 }),
    stop_robot_run: actionQuestion("stop_robot_run", {}),
    spotify_playlist_add: actionQuestion("spotify_playlist_add", { uris: Array.from({ length: 100 }, () => track), playlist: "a".repeat(22) }),
    spotify_save: actionQuestion("spotify_save", { uris: Array.from({ length: 40 }, () => track) }),
    save_routine: actionQuestion("save_routine", { name: wide.repeat(400), steps: Array.from({ length: 5 }, () => wide.repeat(400)) }),
    remove_routine: actionQuestion("remove_routine", { id }),
    set_later: actionQuestion("set_later", { request: `${lure}${wide.repeat(400)}`, at: "2026-09-30T22:59:00+01:00" }),
    set_reminder: actionQuestion("set_reminder", { text: `${lure}${wide.repeat(400)}`, repeat: "weekdays", urgent: true }),
    [lookUpToolName]: actionQuestion(lookUpToolName, { question: wide.repeat(400), quality: "better" }),
    [pageToolName]: actionQuestion(pageToolName, { brief: wide.repeat(5000), quality: "better" }),
    "a code word from the phone": phoneWordQuestion(wide.repeat(300), "make tomorrow a day off: no morning alarm, train alerts or office nudges"),
  };
}

test("the longest yes question Jarvis can build of every kind fits on the phone whole, so none is ever refused for its length or shown cut short", async () => {
  const built = await longestOfEach();
  for (const name of [...hubActionTools, ...hubLaterTools, "set_reminder", lookUpToolName, pageToolName]) assert.ok(Object.hasOwn(built, name), `${name} asks for a yes, so its longest question belongs in this test`);
  const lengths = Object.entries(built).map(([name, question]) => [name, phoneQuestion(question).length] as const);
  for (const [name, length] of lengths) {
    assert.ok(length > 0 && !built[name].includes("the hub won't accept"), `${name}: the longest is one the hub would take`);
    assert.ok(length <= mostPhoneQuestion, `${name}: ${length} characters, and the phone shows at most ${mostPhoneQuestion}`);
    assert.equal(fitsPhone(built[name]), true, name);
  }
  const longest = lengths.reduce((most, one) => (one[1] > most[1] ? one : most));
  assert.deepEqual(longest, ["save_routine", 1354], "the longest of all: a routine whose name and five steps are each 100 characters that count as two");
  assert.equal(phoneQuestion(actionQuestion("save_routine", { name: "n".repeat(40), steps: Array.from({ length: 5 }, () => "s".repeat(100)) })).length, 694, "a routine of plain letters at the hub's own limits, which the phone used to cut at 500");
});

test("a question with no limit of its own is the one kind that can pass the phone's cap, and it's caught there", () => {
  const endless = actionQuestion("set_reminder", { text: "Bins", repeat: "x".repeat(mostPhoneQuestion) });
  assert.equal(fitsPhone(endless), false, "a repeat the hub wouldn't take is shown in full, so it has no limit");
  assert.equal(fitsPhone(actionQuestion("set_reminder", { text: "Bins", repeat: "weekdays" })), true);
});
