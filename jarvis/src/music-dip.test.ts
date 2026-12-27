import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { busyFor, dipCallMs, dipOffWaitMs, dipRenewMs, dipSender, dipWall, hubDip, silentChat, withDip, type DipPost } from "./music-dip.js";
import { createWall, playOnWall, type WallActivity, type WallReport } from "./wall.js";

const report = (activity: WallActivity): WallReport => ({ activity, muted: null, heard: null, said: null });

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15));
}

function watcher(post?: DipPost) {
  const told: boolean[] = [];
  const clock = { at: 0 };
  const now = () => clock.at;
  const posted: DipPost = post ?? (async (busy) => (told.push(busy), "taken"));
  const dip = createWall({ send: dipSender(posted), gapMs: 0, heartbeatMs: 60_000, now });
  const shownReports: WallReport[] = [];
  const shown = createWall({ send: async (one) => void shownReports.push(one), gapMs: 0, heartbeatMs: 60_000, now });
  return { told, clock, dip, shown, shownReports, chat: withDip(shown.chat, dip.chat)!, close: () => (dip.close(), shown.close()) };
}

test("he counts as busy while he's heard the wake word, listening, working on a spoken answer, asking or talking, and not while looking things up or idle", () => {
  assert.deepEqual(
    (["waiting", "heard", "listening", "thinking", "looking", "speaking", "done", "needs"] as const).filter(busyFor),
    ["heard", "listening", "thinking", "speaking", "needs"],
  );
});

test("the hub is told only when it changes, and again while he stays busy so the hub's hold doesn't run out", async () => {
  const told: boolean[] = [];
  let at = 0;
  const send = dipSender(async (busy) => (told.push(busy), "taken"), () => at);
  const signal = new AbortController().signal;
  await send(report("waiting"), signal);
  await send(report("waiting"), signal);
  await send(report("listening"), signal);
  at += 1_000;
  await send(report("speaking"), signal);
  at += dipRenewMs - 1_000;
  await send(report("speaking"), signal);
  await send(report("thinking"), signal);
  await send(report("done"), signal);
  at += dipRenewMs * 5;
  await send(report("waiting"), signal);
  assert.deepEqual(told, [false, true, true, false]);
});

test("a hub without the dip is left alone for ten minutes, and a failed telling is tried again the next time", async () => {
  const told: boolean[] = [];
  let at = 0;
  let answer: "taken" | "off" | "fail" = "off";
  const send = dipSender(async (busy) => {
    told.push(busy);
    if (answer === "fail") throw new Error("the hub answered 500");
    return answer;
  }, () => at);
  const signal = new AbortController().signal;
  await send(report("listening"), signal);
  at += dipOffWaitMs - 1;
  await send(report("listening"), signal);
  await send(report("waiting"), signal);
  assert.deepEqual(told, [true]);
  at += 1;
  answer = "fail";
  await assert.rejects(send(report("listening"), signal), /500/);
  answer = "taken";
  await send(report("listening"), signal);
  await send(report("listening"), signal);
  assert.deepEqual(told, [true, true, true]);
});

test("it posts only busy, with his token, to the hub's dip, gives up after two seconds, and reads a 404 as no dip", async () => {
  const seen: { auth: string | undefined; type: string | undefined; body: string; url: string | undefined; method: string | undefined }[] = [];
  const statuses = [200, 404, 403, 0];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      seen.push({ auth: request.headers.authorization, type: request.headers["content-type"], body, url: request.url, method: request.method });
      const status = statuses.shift() ?? 200;
      if (status === 0) return;
      response.statusCode = status;
      response.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const post = hubDip("the-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  try {
    assert.equal(await post(true, new AbortController().signal), "taken");
    assert.equal(await post(false, new AbortController().signal), "off");
    await assert.rejects(post(true, new AbortController().signal), { message: "the hub answered 403" });
    const started = Date.now();
    const late = new Promise<"late">((resolve) => setTimeout(() => resolve("late"), dipCallMs + 1_000).unref());
    assert.notEqual(await Promise.race([post(true, new AbortController().signal).catch(() => "given up"), late]), "late");
    assert.ok(Date.now() - started < dipCallMs + 1_000);
  } finally {
    server.closeAllConnections();
    server.close();
  }
  assert.deepEqual(seen[0], { auth: "Bearer the-token", type: "application/json", body: '{"busy":true}', url: "/spotify/dip", method: "POST" });
  assert.equal(seen[1].body, '{"busy":false}');
});

test("listening, a spoken answer and its yes question reach both the wall and the dip; typed and phone answers and his words reach only the wall", async () => {
  const { told, clock, shown, shownReports, chat, close } = watcher();
  try {
    chat.woke();
    chat.listening(true);
    await settle();
    assert.deepEqual(told, [true]);
    chat.listening(false);
    chat.heard({ text: "what's the weather", recordedMs: 0, textMs: 0 });
    const answer = chat.answer();
    answer.text("Rain later.");
    await settle();
    assert.deepEqual(told, [true]);
    assert.equal(shownReports.at(-1)?.heard?.text, "what's the weather");
    assert.equal(shownReports.at(-1)?.said, "Rain later.");
    const yes = await answer.asking(Promise.resolve(true));
    assert.equal(yes, true);
    clock.at += 2_000;
    answer.end(true);
    await settle();
    assert.deepEqual(told, [true, false]);
    const typed = chat.quiet.answer();
    await settle();
    assert.deepEqual(told, [true, false]);
    assert.equal(shown.quiet(), false);
    typed.end(true);
    clock.at += 3_000;
    const held = chat.hold?.("listening", null);
    await settle();
    assert.deepEqual(told, [true, false, true]);
    held?.();
    await settle();
    assert.deepEqual(told, [true, false, true, false]);
  } finally {
    close();
  }
});

test("when guests come, his words go off the wall through the dip too", async () => {
  const { shownReports, chat, close } = watcher();
  try {
    chat.heard({ text: "what's my week like", recordedMs: 0, textMs: 0 });
    chat.answer().text("The doctor's on Tuesday.");
    await settle();
    chat.forgetWords?.();
    await settle();
    assert.deepEqual([shownReports.at(-1)?.heard, shownReports.at(-1)?.said], [null, null]);
  } finally {
    close();
  }
});

test("his speech counts as busy, and nothing he says waits on the hub, even one that never answers", async () => {
  const told: boolean[] = [];
  const never: DipPost = (busy) => (told.push(busy), new Promise(() => {}));
  const { dip, chat, close } = watcher(never);
  try {
    const parts = { play: async (_sound: Uint8Array, _signal: AbortSignal) => {} };
    const started = Date.now();
    await playOnWall(parts, dip).play(new Uint8Array(2), new AbortController().signal);
    chat.listening(true);
    chat.listening(false);
    const answer = chat.answer();
    answer.end(true);
    assert.ok(Date.now() - started < 50);
    await settle();
    assert.deepEqual(told, [true]);
  } finally {
    close();
  }
});

test("without the dip the wall's chat is unchanged, and without the wall the dip still hears, with nothing shown", async () => {
  const { dip, shown, told, close } = watcher();
  try {
    assert.equal(withDip(shown.chat, undefined), shown.chat);
    assert.equal(withDip(undefined, undefined), undefined);
    const alone = withDip(undefined, dip.chat)!;
    assert.equal(alone.quiet, silentChat);
    alone.listening(true);
    await settle();
    assert.deepEqual(told, [true]);
    alone.listening(false);
    const watching = alone.lookUp();
    watching.progress({ searches: 1, sites: [] });
    watching.end("answered");
    await settle();
    assert.deepEqual(told, [true, false]);
  } finally {
    close();
  }
});

test("jarvis.ts feeds the dip his chat, his speech and page mode's listening, and closes it", () => {
  const jarvis = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(jarvis, /dipWatch = config\.hubToken !== null \? dipWall\(hubDip\(config\.hubToken\), \{ now \}\) : undefined;/);
  assert.match(jarvis, /wall: withDip\(quieting\?\.chat \?\? shown\?\.chat, dipWatch\?\.chat\),/);
  assert.match(jarvis, /playOnWall\(playOnWall\(speakerParts\(from\), dipWatch\), shown, /);
  assert.match(jarvis, /\n  dipWatch\?\.close\(\);\n/);
  assert.doesNotMatch(jarvis, /dipWatch[^\n]*(earsCall|earsCaller|startTalk)/);
});

test("closing tells the hub he's no longer busy, without waiting, so a clean stop doesn't leave the music down for the lease", async () => {
  const told: boolean[] = [];
  const watch = dipWall(async (busy) => (told.push(busy), "taken"), { gapMs: 0, heartbeatMs: 60_000 });
  watch.chat.listening(true);
  await settle();
  assert.deepEqual(told, [true]);
  const hanging = dipWall((busy) => (told.push(busy), new Promise(() => {})), { gapMs: 0, heartbeatMs: 60_000 });
  const started = Date.now();
  watch.close();
  hanging.close();
  assert.ok(Date.now() - started < 50);
  await settle();
  assert.deepEqual(told, [true, false, false]);
  const failing = dipWall(async () => {
    throw new Error("the hub answered 500");
  });
  failing.close();
  await settle();
});
