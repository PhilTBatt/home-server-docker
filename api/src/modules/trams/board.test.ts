import assert from "node:assert/strict";
import { test } from "node:test";
import { askTrams, boardOf, createTrams, fetchTrams, messageOf, rowsOf, towardsMatch, tramsMs, viewOf } from "./board.js";
import type { TramSettings } from "./settings.js";

const settings: TramSettings = { key: "test-tram-key", url: "https://api.tfgm.com/odata/Metrolinks", header: "Ocp-Apim-Subscription-Key", out: { from: "Example Square", to: "Example Quay", towards: ["Example Quay"] }, home: { from: "Example Quay", to: "Example Square", towards: ["Example Square"] }, change: 8 };
const now = new Date("2026-12-01T08:30:20Z");

export function stopRow(fields: Record<string, unknown>): Record<string, unknown> {
  return { Id: 1, Line: "Example Line", TLAREF: "EXS", PIDREF: "EXS-TPID01", StationLocation: "Example Square", AtcoCode: "9400ZZEXAMPLE1", Direction: "Outgoing", Dest0: "", Carriages0: "", Status0: "", Wait0: "", Dest1: "", Carriages1: "", Status1: "", Wait1: "", Dest2: "", Carriages2: "", Status2: "", Wait2: "", Dest3: "", Carriages3: "", Status3: "", MessageBoard: "<no message>", Wait3: "", LastUpdated: "2026-12-01T08:30:00Z", ...fields };
}

export const sample = {
  "@odata.context": "https://api.tfgm.com/odata/$metadata#Metrolinks",
  value: [
    stopRow({ Dest0: "Example Quay", Carriages0: "Double", Status0: "Due", Wait0: "3", Dest1: "Elsewhere", Carriages1: "Single", Status1: "Due", Wait1: "5", Dest2: "Example Quay via Middle", Carriages2: "Single", Status2: "Due", Wait2: "15", MessageBoard: "Made-up works <b>this</b> weekend." }),
    stopRow({ Id: 2, PIDREF: "EXS-TPID02", Direction: "Outgoing", Dest0: "Example Quay", Carriages0: "Double", Status0: "Due", Wait0: "3", Dest1: "See Tram Front", Wait1: "7", Dest2: "Example Quay", Status2: "Arrived", Wait2: "0" }),
    stopRow({ Id: 3, PIDREF: "EXS-TPID03", Direction: "Incoming", Dest0: "Example Square", Wait0: "2" }),
    stopRow({ Id: 4, StationLocation: "Example Quay", TLAREF: "EXQ", PIDREF: "EXQ-TPID01", Dest0: "Example Square", Carriages0: "Single", Status0: "Departing", Wait0: 1, Dest1: "Example Square", Status1: "Due", Wait1: "13" }),
    stopRow({ Id: 5, StationLocation: "Somewhere Else", Dest0: "Example Quay", Wait0: "1" }),
  ],
};

test("a TfGM stop list gives the trams heading for the stop from each platform's rows, soonest first, once each, with leaving times worked out from the stop's update and the wait", () => {
  const view = viewOf(sample, settings, now);
  assert.deepEqual(view.out, {
    from: "Example Square",
    to: "Example Quay",
    trams: [
      { leaves: "08:30", inMinutes: 0, destination: "Example Quay", platform: null, status: "arrived", carriages: null },
      { leaves: "08:33", inMinutes: 3, destination: "Example Quay", platform: null, status: "due", carriages: "Double" },
      { leaves: "08:45", inMinutes: 15, destination: "Example Quay via Middle", platform: null, status: "due", carriages: "Single" },
    ],
    message: "Made-up works this weekend.",
    updated: "2026-12-01T08:30:00.000Z",
    stale: false,
  });
  assert.deepEqual(view.home.trams.map((tram) => [tram.leaves, tram.status]), [["08:31", "departing"], ["08:43", "due"]]);
  assert.deepEqual([view.at, view.change], ["2026-12-01T08:30:20.000Z", 8]);
});

test("in summer time the leaving times are London's clock, an hour on from UTC", () => {
  const summer = { value: [stopRow({ Dest0: "Example Quay", Wait0: "3", LastUpdated: "2026-07-01T07:30:00Z" })] };
  assert.deepEqual(boardOf(rowsOf(summer), settings.out, new Date("2026-07-01T07:30:20Z")).trams.map((tram) => tram.leaves), ["08:33"]);
});

test("stop names match whatever their case, a destination matches exactly or with its via, and a placeholder destination is never counted", () => {
  assert.equal(boardOf(rowsOf(sample), { ...settings.out, from: "EXAMPLE SQUARE" }, now).trams.length, 3);
  assert.equal(towardsMatch("Example Quay via Middle", ["example quay"]), true);
  assert.equal(towardsMatch("Example Quayside", ["Example Quay"]), false);
  assert.equal(boardOf(rowsOf(sample), { ...settings.out, towards: ["See Tram Front"] }, now).trams.length, 0);
});

test("HTML comes out of the stop's message, and no message is null", () => {
  assert.equal(messageOf("Made-up works <b>this</b> weekend."), "Made-up works this weekend.");
  assert.equal(messageOf("<no message>"), null);
  assert.equal(messageOf(""), null);
  assert.equal(messageOf(7), null);
});

test("a stop TfGM last updated over 10 minutes ago is stale, and its waits count from now instead", () => {
  const old = { value: [stopRow({ Dest0: "Example Quay", Wait0: "4", LastUpdated: "2026-12-01T08:10:00Z" })] };
  const board = boardOf(rowsOf(old), settings.out, now);
  assert.deepEqual([board.stale, board.trams[0].leaves, board.trams[0].inMinutes], [true, "08:34", 4]);
  const never = boardOf(rowsOf({ value: [stopRow({ Dest0: "Example Quay", Wait0: "4", LastUpdated: "not a time" })] }), settings.out, now);
  assert.deepEqual([never.stale, never.updated], [true, null]);
  assert.deepEqual(boardOf(rowsOf({ value: [] }), settings.out, now), { from: "Example Square", to: "Example Quay", trams: [], message: null, updated: null, stale: false });
});

test("a tram that was due to go over a minute ago isn't on the board, however old TfGM's update, and one at the stop still is", () => {
  const eight = { value: [stopRow({ Dest0: "Example Quay", Wait0: "1", Dest1: "Example Quay", Wait1: "9", LastUpdated: "2026-12-01T08:22:20Z" })] };
  const board = boardOf(rowsOf(eight), settings.out, now);
  assert.deepEqual([board.stale, board.trams.map((tram) => [tram.leaves, tram.inMinutes])], [false, [["08:31", 1]]]);
  const minute = { value: [stopRow({ Dest0: "Example Quay", Status0: "Departing", Wait0: "0", LastUpdated: "2026-12-01T08:29:20Z" })] };
  assert.deepEqual(boardOf(rowsOf(minute), settings.out, now).trams.map((tram) => tram.inMinutes), [0]);
});

test("odd waits, odd rows and a reply that isn't a stop list are left out or refused in plain words", () => {
  const odd = { value: [stopRow({ Dest0: "Example Quay", Wait0: "-1", Dest1: "Example Quay", Wait1: "abc", Dest2: "Example Quay", Wait2: "999", Dest3: "Example Quay", Wait3: 2.5 }), "row", null, []] };
  assert.equal(boardOf(rowsOf(odd), settings.out, now).trams.length, 0);
  assert.deepEqual(boardOf(rowsOf({ Value: [stopRow({ Dest0: "Example Quay", Wait0: "2" })] }), settings.out, now).trams.length, 1);
  for (const body of [null, [], "x", { value: "x" }, {}]) assert.throws(() => rowsOf(body), { message: "TfGM's reply wasn't a list of stops" });
});

test("TfGM is asked at TRAMS_URL with the key in its own header only, JSON, never following a redirect, within a time limit", async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => (calls.push({ url: String(url), init }), Response.json(sample))) as typeof fetch;
  const view = await fetchTrams(settings, undefined, fetcher, () => now);
  assert.equal(view.out.trams.length, 3);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.tfgm.com/odata/Metrolinks");
  assert.deepEqual(calls[0].init?.headers, { "Ocp-Apim-Subscription-Key": "test-tram-key", accept: "application/json" });
  assert.equal(calls[0].init?.redirect, "error");
  assert.ok(calls[0].init?.signal instanceof AbortSignal);
  assert.equal(calls[0].url.includes("test-tram-key"), false);
  assert.equal(calls[0].url.includes("Example"), false);
  assert.equal(tramsMs, 8_000);
});

test("TfGM's failures are plain words that never hold the key or TfGM's own reply", async () => {
  const replying = (status: number) => (async () => new Response("secret body test-tram-key", { status })) as typeof fetch;
  const cases: [typeof fetch, string][] = [
    [replying(401), "TfGM refused the key (401), so check TFGM_KEY and TRAMS_KEY_HEADER"],
    [replying(403), "TfGM refused the key (403), so check TFGM_KEY and TRAMS_KEY_HEADER"],
    [replying(404), "TfGM replied 404, so check TRAMS_URL"],
    [replying(429), "TfGM refused the read (429) for asking too often"],
    [replying(500), "TfGM replied 500"],
    [(async () => new Response("not json", { status: 200 })) as typeof fetch, "TfGM's reply wasn't JSON"],
    [(async () => {
      throw new TypeError("fetch failed", { cause: new Error("redirect mode is set to error") });
    }) as typeof fetch, "TfGM's address redirected somewhere else, so check TRAMS_URL"],
    [(async () => {
      throw new TypeError("fetch failed test-tram-key", { cause: new Error("getaddrinfo ENOTFOUND") });
    }) as typeof fetch, "TfGM couldn't be reached (no connection)"],
    [(async () => {
      throw new DOMException("timed out", "TimeoutError");
    }) as typeof fetch, "TfGM couldn't be reached (no answer within 8 seconds)"],
  ];
  for (const [fetcher, message] of cases) {
    await assert.rejects(askTrams(settings, undefined, fetcher), (error: Error) => error.message === message && !error.message.includes("test-tram-key") && !error.message.includes("secret"));
  }
});

test("the hub keeps TfGM's answer for a minute and shares it, and forgets a failure so the next ask tries again", async () => {
  let asked = 0;
  let failing = false;
  const fetcher = (async () => {
    asked++;
    return failing ? new Response("", { status: 500 }) : Response.json(sample);
  }) as typeof fetch;
  let clock = 0;
  const trams = createTrams(settings, fetcher, () => now, 60_000, () => clock);
  await trams();
  await trams();
  clock = 59_000;
  await trams();
  assert.equal(asked, 1);
  clock = 61_000;
  failing = true;
  await assert.rejects(trams(), { message: "TfGM replied 500" });
  failing = false;
  await trams();
  assert.equal(asked, 3);
});
