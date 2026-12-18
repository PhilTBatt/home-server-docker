import assert from "node:assert/strict";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, mock, test } from "node:test";
import type { Problem } from "../system/alerts.js";
import { createBatcher, goesStraight, type BatchStore } from "./batch.js";
import { batchWith, clearOnNtfy, createCodesStore, createNotifier, holdWith, notificationFor, postToNtfy, safeLink, sendPastBatch, sendToNtfy, settleMs, viewAction, type CodesStore, type Notification } from "./notifier.js";

const diskLow: Problem = { code: "disk-low", message: "Disk is low: 22 of 230 GB free." };
const memoryLow: Problem = { code: "memory-low", message: "Memory is low: 700 of 8000 MB available." };
const wifi: Problem = { code: "wifi-reconnects", message: "Wi-Fi reconnected 1 time in the last 24 hours." };

const sample: Notification = { title: "Home Hub: 1 problem", message: diskLow.message, tags: "warning" };

afterEach(() => {
  mock.restoreAll();
  holdWith(undefined);
  batchWith(undefined);
});

function fakeNtfy(status = 200) {
  return mock.method(globalThis, "fetch", async () => new Response(null, { status }));
}

test("nothing to say when there were no problems and still aren't", () => {
  assert.equal(notificationFor([], []), null);
});

test("a new problem produces a warning with its message", () => {
  assert.deepEqual(notificationFor([], [diskLow]), {
    title: "Home Hub: 1 problem",
    message: "Disk is low: 22 of 230 GB free.",
    tags: "warning", click: "https://hub.home/#health",
    unbatched: true,
  });
});

test("several new problems are listed one per line, in the order given", () => {
  assert.deepEqual(notificationFor([], [diskLow, memoryLow, wifi]), {
    title: "Home Hub: 3 problems",
    message: [diskLow.message, memoryLow.message, wifi.message].join("\n"),
    tags: "warning", click: "https://hub.home/#health",
    unbatched: true,
  });
});

test("the same problems again produce nothing", () => {
  assert.equal(notificationFor(["disk-low"], [diskLow]), null);
});

test("the same problems in a different order produce nothing", () => {
  assert.equal(notificationFor(["memory-low", "disk-low"], [diskLow, memoryLow]), null);
});

test("the same problem with different numbers produces nothing", () => {
  const worse: Problem = { code: "disk-low", message: "Disk is low: 5 of 230 GB free." };
  assert.equal(notificationFor(["disk-low"], [worse]), null);
});

test("problems going away produce an all-clear", () => {
  assert.deepEqual(notificationFor(["disk-low", "wifi-reconnects"], []), {
    title: "Home Hub: all clear",
    message: "No problems on the server.",
    tags: "white_check_mark", click: "https://hub.home/#health",
    unbatched: true,
  });
});

test("an extra problem produces a message listing everything current", () => {
  const result = notificationFor(["disk-low"], [diskLow, memoryLow]);
  assert.equal(result?.title, "Home Hub: 2 problems");
  assert.equal(result?.message, `${diskLow.message}\n${memoryLow.message}`);
});

test("one of two problems clearing produces a message with what's left", () => {
  const result = notificationFor(["disk-low", "memory-low"], [memoryLow]);
  assert.deepEqual(result, { title: "Home Hub: 1 problem", message: memoryLow.message, tags: "warning", click: "https://hub.home/#health", unbatched: true });
});

test("one problem swapping for another produces a message", () => {
  const result = notificationFor(["disk-low"], [memoryLow]);
  assert.equal(result?.message, memoryLow.message);
});

test("the previous list passed in is left unchanged", () => {
  const previous = ["wifi-reconnects", "disk-low"];
  notificationFor(previous, [diskLow]);
  assert.deepEqual(previous, ["wifi-reconnects", "disk-low"]);
});

test("sendToNtfy posts the message to the topic with a title and tags", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("my-topic", sample);
  assert.equal(fetchMock.mock.callCount(), 1);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, "https://ntfy.sh/my-topic");
  assert.equal(options?.method, "POST");
  assert.equal(options?.body, sample.message);
  const headers = new Headers(options?.headers);
  assert.equal(headers.get("Title"), "Home Hub: 1 problem");
  assert.equal(headers.get("Tags"), "warning");
});

test("sendToNtfy keeps an odd topic name inside the path", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("a/b?c", sample);
  assert.equal(fetchMock.mock.calls[0].arguments[0], "https://ntfy.sh/a%2Fb%3Fc");
});

test("sendToNtfy throws when ntfy refuses the message", async () => {
  fakeNtfy(429);
  await assert.rejects(sendToNtfy("my-topic", sample), /ntfy replied 429/);
});

test("sendToNtfy passes a timeout signal so a hung ntfy can't hold up the checks", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("my-topic", sample);
  assert.ok(fetchMock.mock.calls[0].arguments[1]?.signal instanceof AbortSignal);
});

test("sendToNtfy waits 10 seconds by default", async () => {
  fakeNtfy();
  const timeoutMock = mock.method(AbortSignal, "timeout");
  await sendToNtfy("my-topic", sample);
  assert.equal(timeoutMock.mock.callCount(), 1);
  assert.equal(timeoutMock.mock.calls[0].arguments[0], 10_000);
});

test("sendToNtfy gives up when ntfy doesn't answer within the timeout", async () => {
  mock.method(globalThis, "fetch", (_input: unknown, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      const neverAborted = setTimeout(() => reject(new Error("never aborted")), 1000);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(neverAborted);
        reject(init.signal?.reason);
      });
    });
  });
  const started = Date.now();
  await assert.rejects(sendToNtfy("my-topic", sample, 50), (error: Error) => error.name === "TimeoutError");
  assert.ok(Date.now() - started < 1000);
});

test("the first check sends nothing when all is well", async () => {
  const fetchMock = fakeNtfy();
  const check = createNotifier("my-topic", async () => []);
  assert.equal(await check(), false);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("the first check sends a message when there is a problem", async () => {
  const fetchMock = fakeNtfy();
  const check = createNotifier("my-topic", async () => [diskLow]);
  assert.equal(await check(), true);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("a problem is only sent once while it lasts, then the all-clear once", async () => {
  const fetchMock = fakeNtfy();
  const readings: Problem[][] = [[diskLow], [diskLow], [diskLow], [], [], []];
  const check = createNotifier("my-topic", async () => readings.shift() ?? []);
  const sent = [];
  for (let i = 0; i < 6; i++) {
    sent.push(await check());
  }
  assert.deepEqual(sent, [true, false, false, true, false, false]);
  assert.equal(fetchMock.mock.callCount(), 2);
  assert.equal(fetchMock.mock.calls[0].arguments[1]?.body, diskLow.message);
  assert.equal(fetchMock.mock.calls[1].arguments[1]?.body, "No problems on the server.");
});

test("a failed send is retried on the next check", async () => {
  let status = 500;
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status }));
  const check = createNotifier("my-topic", async () => [diskLow]);
  await assert.rejects(check(), /ntfy replied 500/);
  status = 200;
  assert.equal(await check(), true);
  assert.equal(await check(), false);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("a send that times out is retried on the next check", async () => {
  let calls = 0;
  const fetchMock = mock.method(globalThis, "fetch", async () => {
    calls += 1;
    if (calls === 1) {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }
    return new Response(null, { status: 200 });
  });
  const check = createNotifier("my-topic", async () => [diskLow]);
  await assert.rejects(check(), (error: Error) => error.name === "TimeoutError");
  assert.equal(await check(), true);
  assert.equal(await check(), false);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("a failure reading the problems sends nothing", async () => {
  const fetchMock = fakeNtfy();
  const check = createNotifier("my-topic", async () => {
    throw new Error("disk read failed");
  });
  await assert.rejects(check(), /disk read failed/);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("each notifier keeps its own memory", async () => {
  const fetchMock = fakeNtfy();
  const first = createNotifier("topic-one", async () => [diskLow]);
  const second = createNotifier("topic-two", async () => [diskLow]);
  assert.equal(await first(), true);
  assert.equal(await second(), true);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("a notification with no link sends no Click header", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("my-topic", sample);
  const headers = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
  assert.equal(headers.get("Click"), null);
  assert.deepEqual([...headers.keys()].sort(), ["tags", "title"]);
});

test("a notification with an https link sends it as the Click header, so a tap opens it", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("my-topic", { ...sample, click: "https://www.ebay.co.uk/itm/123456789012" });
  const headers = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
  assert.equal(headers.get("Click"), "https://www.ebay.co.uk/itm/123456789012");
  assert.equal(headers.get("Title"), "Home Hub: 1 problem");
  assert.equal(fetchMock.mock.calls[0].arguments[1]?.body, sample.message);
});

test("a link that isn't plain https is left off, and the message still goes", async () => {
  const bad = [
    "http://www.ebay.co.uk/itm/1",
    "javascript:alert(1)",
    "intent://scan/#Intent;scheme=zxing;end",
    "file:///etc/passwd",
    "ntfy://ntfy.sh/other-topic",
    "//www.ebay.co.uk/itm/1",
    "www.ebay.co.uk/itm/1",
    "",
    "https://",
    " https://www.ebay.co.uk/itm/1",
    "https://www.ebay.co.uk/itm/1 ",
    "https://www.ebay.co.uk/itm/1\r\nX-Priority: 5",
    "https://www.ebay.co.uk/itm/1\nActions: http, Open, https://example.com",
    "https://www.ebay.co.uk/itm/\u0000",
    "https://www.ebay.co.uk/itm/caf\u00e9",
    "https://user:pass@www.ebay.co.uk/itm/1",
    "https://user@www.ebay.co.uk/itm/1",
    `https://www.ebay.co.uk/itm/${"1".repeat(500)}`,
  ];
  for (const click of bad) {
    const fetchMock = fakeNtfy();
    await sendToNtfy("my-topic", { ...sample, click });
    assert.equal(fetchMock.mock.callCount(), 1, `nothing sent for ${JSON.stringify(click)}`);
    const headers = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
    assert.equal(headers.get("Click"), null, `Click sent for ${JSON.stringify(click)}`);
    assert.equal(fetchMock.mock.calls[0].arguments[1]?.body, sample.message);
    mock.restoreAll();
  }
});

test("safeLink keeps an ordinary https link exactly, with its path and query", () => {
  assert.equal(safeLink("https://www.ebay.co.uk/itm/123?hash=item1"), "https://www.ebay.co.uk/itm/123?hash=item1");
  assert.equal(safeLink("https://hub.home/"), "https://hub.home/");
  assert.equal(safeLink("https://hub.home/#travel/now"), "https://hub.home/#travel/now");
});

test("safeLink gives nothing for a missing link", () => {
  assert.equal(safeLink(undefined), null);
});

test("the problem notifier's own messages open the app's Health page", async () => {
  const fetchMock = fakeNtfy();
  const check = createNotifier("my-topic", async () => [diskLow]);
  await check();
  assert.equal(new Headers(fetchMock.mock.calls[0].arguments[1]?.headers).get("Click"), "https://hub.home/#health");
});

test("a deal watcher problem is announced like any other, and its going gets an all-clear", async () => {
  const fetchMock = fakeNtfy();
  const keys: Problem = { code: "deals-source", message: "The deal watcher can't check its searches: eBay refused the keys." };
  const readings: Problem[][] = [[], [keys], [keys], [diskLow, keys], [diskLow], []];
  const check = createNotifier("my-topic", async () => readings.shift() ?? []);
  const sent = [];
  for (let i = 0; i < 6; i++) sent.push(await check());
  assert.deepEqual(sent, [false, true, false, true, true, true]);
  assert.equal(fetchMock.mock.calls[0].arguments[1]?.body, keys.message);
  assert.equal(fetchMock.mock.calls[1].arguments[1]?.body, `${diskLow.message}\n${keys.message}`);
  assert.equal(fetchMock.mock.calls[3].arguments[1]?.body, "No problems on the server.");
});

test("a deal problem whose wording changes but whose kind doesn't isn't announced twice", () => {
  const down: Problem = { code: "deals-source", message: "The deal watcher can't check its searches: couldn't reach eBay." };
  assert.equal(notificationFor(["deals-source"], [down]), null);
});

test("sendToNtfy sends a priority only when it isn't the default", async () => {
  const sent = async (priority: Notification["priority"]) => {
    const fetchMock = fakeNtfy();
    await sendToNtfy("my-topic", { ...sample, priority });
    const headers = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
    mock.restoreAll();
    return headers.get("Priority");
  };
  assert.equal(await sent(4), "4");
  assert.equal(await sent(2), "2");
  assert.equal(await sent(5), "5");
  assert.equal(await sent(1), "1");
  assert.equal(await sent(3), null);
  assert.equal(await sent(undefined), null);
  assert.equal(await sent(9 as unknown as 5), null);
  assert.equal(await sent("5\r\nX-Evil: 1" as unknown as 5), null);
});
test("with no holder, as with MODES off, every message goes straight to ntfy", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("my-topic", sample);
  await sendToNtfy("my-topic", { ...sample, urgent: true });
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("a holder that takes a message keeps it from ntfy, and the sender still hears it went", async () => {
  const fetchMock = fakeNtfy();
  const held: { topic: string; notification: Notification }[] = [];
  holdWith((topic, notification) => {
    held.push({ topic, notification });
    return true;
  });
  await sendToNtfy("my-topic", sample);
  assert.equal(fetchMock.mock.callCount(), 0);
  assert.deepEqual(held, [{ topic: "my-topic", notification: sample }]);
});

test("an urgent message is never offered to the holder", async () => {
  const fetchMock = fakeNtfy();
  let asked = 0;
  holdWith(() => {
    asked++;
    return true;
  });
  await sendToNtfy("my-topic", { ...sample, urgent: true });
  assert.equal(asked, 0);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("a holder that doesn't take a message lets it through", async () => {
  const fetchMock = fakeNtfy();
  holdWith(() => false);
  await sendToNtfy("my-topic", sample);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("postToNtfy never asks the holder, so held messages can be sent later", async () => {
  const fetchMock = fakeNtfy();
  holdWith(() => true);
  await postToNtfy("my-topic", sample);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("the urgent mark is never sent to ntfy as a header", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("my-topic", { ...sample, urgent: true });
  const headers = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
  assert.deepEqual([...headers.keys()].sort(), ["tags", "title"]);
});

test("the notifier's own checks go through the holder too", async () => {
  const fetchMock = fakeNtfy();
  holdWith(() => true);
  const check = createNotifier("my-topic", async () => [diskLow]);
  assert.equal(await check(), true);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("a sequence ID goes to ntfy as X-Sequence-ID, and only one that's letters, digits, - and _", async () => {
  const header = async (sequence: string | undefined) => {
    const fetchMock = fakeNtfy();
    await sendToNtfy("my-topic", { ...sample, sequence });
    const headers = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
    mock.restoreAll();
    return headers.get("X-Sequence-ID");
  };
  assert.equal(await header("find-0a1b2c3d"), "find-0a1b2c3d");
  assert.equal(await header("watcher_1"), "watcher_1");
  assert.equal(await header(undefined), null);
  assert.equal(await header("a/b"), null);
  assert.equal(await header("x\r\nEvil: 1"), null);
  assert.equal(await header("x".repeat(65)), null);
  assert.equal(await header(""), null);
});

test("clearOnNtfy sends a PUT to the topic's sequence ID with /clear, and throws when ntfy refuses", async () => {
  const fetchMock = fakeNtfy();
  await clearOnNtfy("a/b", "find-0a1b2c3d");
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, "https://ntfy.sh/a%2Fb/find-0a1b2c3d/clear");
  assert.equal(options?.method, "PUT");
  assert.ok(options?.signal instanceof AbortSignal);
  mock.restoreAll();
  fakeNtfy(500);
  await assert.rejects(clearOnNtfy("t", "find-1"), { message: "ntfy replied 500" });
});

test("clearOnNtfy never sends a sequence ID that isn't one", async () => {
  const fetchMock = fakeNtfy();
  await assert.rejects(clearOnNtfy("t", "../x"), { message: "That isn't a sequence ID" });
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("with no batcher, as with NOTIFY_BATCH off, nothing is offered to one and every message goes on as before", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("my-topic", sample);
  await sendToNtfy("my-topic", { ...sample, unbatched: true });
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("bedtime's holder is asked first: what it takes never reaches the batcher, and what it lets through is offered to the batcher", async () => {
  const fetchMock = fakeNtfy();
  const asked: string[] = [];
  let bedtime = true;
  holdWith(() => (asked.push("bedtime"), bedtime));
  batchWith(() => (asked.push("batch"), true));
  await sendToNtfy("my-topic", sample);
  assert.deepEqual(asked, ["bedtime"]);
  bedtime = false;
  await sendToNtfy("my-topic", sample);
  assert.deepEqual(asked, ["bedtime", "bedtime", "batch"]);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("a batcher that doesn't take a message lets it through, and an urgent one skips bedtime but is still offered to the batcher, which decides", async () => {
  const fetchMock = fakeNtfy();
  const offered: Notification[] = [];
  batchWith((_topic, notification) => (offered.push(notification), false));
  await sendToNtfy("my-topic", { ...sample, urgent: true });
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.deepEqual(offered, [{ ...sample, urgent: true }]);
});

test("the unbatched mark is never sent to ntfy as a header", async () => {
  const fetchMock = fakeNtfy();
  await sendToNtfy("my-topic", { ...sample, unbatched: true });
  const headers = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
  assert.deepEqual([...headers.keys()].sort(), ["tags", "title"]);
});

test("sendPastBatch never asks the batcher, but bedtime still holds what it sends, so batching never lets anything out early", async () => {
  const fetchMock = fakeNtfy();
  let batchAsked = 0;
  batchWith(() => (batchAsked++, true));
  const held: Notification[] = [];
  holdWith((_topic, notification) => (held.push(notification), true));
  await sendPastBatch("my-topic", sample);
  assert.deepEqual([fetchMock.mock.callCount(), batchAsked, held.length], [0, 0, 1]);
  holdWith(() => false);
  await sendPastBatch("my-topic", sample);
  assert.deepEqual([fetchMock.mock.callCount(), batchAsked], [1, 0]);
});

test("server problem and all-clear alerts go straight past a batcher that holds everything else", async () => {
  const fetchMock = fakeNtfy();
  const store: BatchStore = { load: async () => "missing", save: async () => {} };
  const batcher = createBatcher({ store, settings: { on: true, minutes: 30 }, topic: "my-topic", send: async () => {} });
  batchWith((topic, notification) => batcher.take(topic, notification, new Date()));
  const readings: Problem[][] = [[diskLow], [diskLow, memoryLow], []];
  const check = createNotifier("my-topic", async () => readings.shift() ?? []);
  assert.deepEqual([await check(), await check(), await check()], [true, true, true]);
  const titles = fetchMock.mock.calls.map((call) => new Headers(call.arguments[1]?.headers).get("title"));
  assert.deepEqual(titles, ["Home Hub: 1 problem", "Home Hub: 2 problems", "Home Hub: all clear"]);
  assert.equal(batcher.view().count, 0);
  for (const one of [notificationFor([], [diskLow]), notificationFor(["disk-low"], [])]) assert.ok(one !== null && one.unbatched === true && goesStraight(one));
  await sendToNtfy("my-topic", sample);
  assert.deepEqual([fetchMock.mock.callCount(), batcher.view().count], [3, 1]);
});

test("a view button goes to ntfy as one action that clears the notification, only with a safe link and a plain label", async () => {
  const fetchMock = fakeNtfy();
  await postToNtfy("my-topic", { ...sample, view: { label: "On my way", url: "https://hub.test/#on-my-way" } });
  const headers = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
  assert.equal(headers.get("actions"), "view, On my way, https://hub.test/#on-my-way, clear=true");
  for (const view of [{ label: "On my way", url: "http://hub.test/" }, { label: "On my way", url: "https://hub.test/a,b" }, { label: "Go; now", url: "https://hub.test/" }, { label: "", url: "https://hub.test/" }]) assert.equal(viewAction(view), null, JSON.stringify(view));
  assert.equal(viewAction(undefined), null);
});


function fakeCodes(start: string[] | null = null) {
  const disk = { codes: start, saves: 0, fail: false };
  const store: CodesStore = {
    load: async () => disk.codes,
    save: async (codes) => {
      if (disk.fail) throw new Error("disk full");
      disk.saves++;
      disk.codes = codes;
    },
  };
  return { disk, store };
}

const dealsSource: Problem = { code: "deals-source", message: "The deal watcher can't check its searches: eBay is down." };

test("a problem the phone was told about isn't said again after a restart, and its all clear still comes", async () => {
  const fetchMock = fakeNtfy();
  const { disk, store } = fakeCodes();
  assert.equal(await createNotifier("my-topic", async () => [diskLow], { store })(), true);
  assert.deepEqual(disk.codes, ["disk-low"]);
  assert.equal(await createNotifier("my-topic", async () => [diskLow], { store })(), false, "said once already");
  assert.equal(await createNotifier("my-topic", async () => [], { store })(), true);
  assert.deepEqual(fetchMock.mock.calls.map((call) => call.arguments[1]?.body), [diskLow.message, "No problems on the server."]);
  assert.deepEqual(disk.codes, []);
});

test("what was told is saved only once it has gone, and a save that fails is tried again at the next check", async () => {
  let status = 500;
  mock.method(globalThis, "fetch", async () => new Response(null, { status }));
  const { disk, store } = fakeCodes();
  const said: string[] = [];
  const check = createNotifier("my-topic", async () => [diskLow], { store, warn: (line) => void said.push(line) });
  await assert.rejects(check(), /ntfy replied 500/);
  assert.equal(disk.saves, 0);
  status = 200;
  disk.fail = true;
  assert.equal(await check(), true, "the alert still goes");
  assert.equal(await check(), false);
  assert.equal(said.length, 1, "one line in the log");
  disk.fail = false;
  assert.equal(await check(), false);
  assert.deepEqual(disk.codes, ["disk-low"]);
});

test("an alert held for bedtime isn't saved as told until it has really gone, so a restart in the night doesn't lose it", async () => {
  const fetchMock = fakeNtfy();
  const { disk, store } = fakeCodes();
  let holding = 1;
  holdWith(() => true);
  const check = createNotifier("my-topic", async () => [diskLow], { store, stillHeld: () => holding > 0 });
  assert.equal(await check(), true);
  assert.equal(await check(), false);
  assert.deepEqual([disk.codes, fetchMock.mock.callCount()], [null, 0]);
  holding = 0;
  assert.equal(await check(), false);
  assert.deepEqual(disk.codes, ["disk-low"]);
});

test("after a restart, a problem the API has to find again itself isn't called clear until it's had time to", async () => {
  const fetchMock = fakeNtfy();
  const clock = { now: 1_000_000 };
  const readings: Problem[][] = [[], [memoryLow], [memoryLow], [memoryLow]];
  const { disk, store } = fakeCodes(["deals-source"]);
  const check = createNotifier("my-topic", async () => readings.shift() ?? [], { store, now: () => clock.now });
  assert.equal(await check(), false, "nothing to say yet: the deal watcher has only just started");
  assert.equal(await check(), true, "something new still goes at once");
  assert.deepEqual(disk.codes, ["memory-low", "deals-source"]);
  assert.equal(await check(), false);
  clock.now += settleMs;
  assert.equal(await check(), true);
  assert.deepEqual([disk.codes, fetchMock.mock.calls.map((call) => call.arguments[1]?.body)], [["memory-low"], [memoryLow.message, memoryLow.message]]);
  const both = fakeCodes(["disk-low", "deals-source"]);
  const part = createNotifier("my-topic", async () => [], { store: both.store, now: () => clock.now });
  assert.equal(await part(), false, "the disk is fine, but it can't say all clear yet");
  clock.now += settleMs;
  assert.equal(await part(), true);
  assert.deepEqual(both.disk.codes, []);
  const back = fakeCodes(["deals-source"]);
  const found: Problem[][] = [[], [dealsSource], []];
  const again = createNotifier("my-topic", async () => found.shift() ?? [], { store: back.store, now: () => clock.now });
  assert.deepEqual([await again(), await again(), await again()], [false, false, true], "found again, so he isn't told twice, and once it goes that's said at once");
});

test("the told problems' file keeps short codes only, readable by the API alone, and anything else in it is read as nothing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "codes-"));
  try {
    const path = join(dir, "alert-codes.json");
    const store = createCodesStore(path);
    assert.equal(await store.load(), null);
    await store.save(["disk-low", "deals-limit"]);
    assert.deepEqual([await store.load(), (await stat(path)).mode & 0o777], [["disk-low", "deals-limit"], 0o600]);
    for (const bad of ["{not json", "{}", '["Disk is low: 22 GB"]', "[3]", JSON.stringify(Array(41).fill("disk-low"))]) {
      await writeFile(path, bad);
      assert.equal(await store.load(), null, bad.slice(0, 20));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
