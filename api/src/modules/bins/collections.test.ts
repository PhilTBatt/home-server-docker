import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addressKey, binDays, binsFile, binsFolder, christmasNote, collectionDate, createBins, download, eveningLine, findCollections, findPremises, isBinsFile, matchProblem, mostKept, notYet, refreshEveryMs, retryMs, saidFile, type BinsFile } from "./collections.js";
import { sampleJobs, samplePremises, sampleSettings } from "./fixtures.js";
import { csvFields, fileLines } from "./lines.js";

async function* linesOf(text: string): AsyncGenerator<string> {
  for (const line of text.split(/\r?\n/)) yield line;
}

async function inFolder(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "bins-"));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function councilFetch(files: { premises: string | (() => Response); jobs: string | (() => Response) }) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const answer = (body: string | (() => Response)) => (typeof body === "string" ? new Response(body, { status: 200 }) : body());
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return answer(String(url).endsWith("dm_premises.csv") ? files.premises : files.jobs);
  }) as typeof fetch;
  return { fetcher, calls };
}

const monday = new Date("2026-12-07T12:00:00Z");
const mondayEvening = new Date("2026-12-07T18:30:00Z");

test("CSV fields keep quoted commas and doubled quotes, trim spaces, and an unclosed quote is refused", () => {
  assert.deepEqual(csvFields('105,"ROSE COTTAGE, THE GREEN",,EXAMPLE STREET'), ["105", "ROSE COTTAGE, THE GREEN", "", "EXAMPLE STREET"]);
  assert.deepEqual(csvFields(' 7 , "say ""hi""" ,x'), ["7", 'say "hi"', "x"]);
  assert.equal(csvFields('1,"open'), null);
});

test("files are read line by line in UTF-16 with its mark, UTF-8 with its mark, or Windows-1252 without one, CRLF or LF, and a line over the limit stops the read", async () => {
  await inFolder(async (dir) => {
    const text = "PremisesID,Street\r\n1,CAFÉ ROAD\r\n2,LAST";
    const files: Record<string, Buffer> = {
      utf16: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]),
      utf8: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]),
      plain: Buffer.from(text, "latin1"),
    };
    for (const [name, bytes] of Object.entries(files)) {
      await writeFile(join(dir, name), bytes);
      const seen: string[] = [];
      for await (const line of fileLines(join(dir, name))) seen.push(line);
      assert.deepEqual(seen, ["PremisesID,Street", "1,CAFÉ ROAD", "2,LAST"], name);
    }
    await writeFile(join(dir, "long"), `1,${"A".repeat(50)}\n`);
    await assert.rejects(async () => {
      for await (const line of fileLines(join(dir, "long"), 20)) assert.ok(line);
    }, /couldn't be read/);
  });
});

test("collection dates are read as day/month/two-digit year as the council writes them, a four-digit year or ISO too, and impossible dates are refused", () => {
  assert.deepEqual(["08/12/26", "8/12/2026", "2026-12-08", "31/02/26", "12/31/26", "", "08-12-26"].map(collectionDate), ["2026-12-08", "2026-12-08", "2026-12-08", null, null, null, null]);
});

test("the address is found by street, house number or name and postcode, ignoring case, spaces and punctuation; the header and other streets are skipped and leading zeros dropped", async () => {
  const found = await findPremises(linesOf(samplePremises), sampleSettings);
  assert.deepEqual(found, { rows: 5, street: 4, house: 2, ids: ["102"] });
  const named = await findPremises(linesOf(samplePremises), { house: "rose cottage the green", street: "example st.reet".replace(".", ""), postcode: "ZZ99ZZ" });
  assert.deepEqual(named.ids, ["105"]);
  const flat = await findPremises(linesOf(samplePremises), { house: "Flat 1, 12", street: "Other Road", postcode: "ZZ99ZY" });
  assert.deepEqual(flat.ids, ["103"]);
  const noPostcode = await findPremises(linesOf("PremisesID,Address1,Address2,Street\n0000102, ,12,EXAMPLE STREET"), sampleSettings);
  assert.deepEqual(noPostcode.ids, ["102"], "a file with no postcode column matches on house and street alone");
});

test("a failed match says which setting to check with counts only, never the address", async () => {
  const problems = [
    matchProblem({ rows: 0, street: 0, house: 0, ids: [] }),
    matchProblem(await findPremises(linesOf(samplePremises), { ...sampleSettings, street: "Nowhere Lane" })),
    matchProblem(await findPremises(linesOf(samplePremises), { ...sampleSettings, house: "99" })),
    matchProblem(await findPremises(linesOf(samplePremises), { ...sampleSettings, postcode: "ZZ11ZZ" })),
    matchProblem({ rows: 9, street: 3, house: 2, ids: ["1", "2"] }),
    matchProblem({ rows: 9, street: 3, house: 1, ids: ["1"] }),
  ];
  assert.deepEqual(problems.map((one) => one?.match(/BINS_[A-Z]+|empty/g) ?? null), [["empty"], ["BINS_STREET"], ["BINS_STREET", "BINS_HOUSE"], ["BINS_HOUSE", "BINS_STREET", "BINS_POSTCODE"], ["BINS_HOUSE", "BINS_STREET", "BINS_POSTCODE"], null]);
  for (const problem of problems) assert.ok(problem === null || !/12|EXAMPLE|Example|ZZ9|Nowhere|99/.test(problem.replace(/matched \d+/, "")), problem ?? "");
});

test("collections are kept for that premises only, from today on, once each, soonest first, at most the limit", async () => {
  const found = await findCollections(linesOf(sampleJobs), "102", "2026-12-07");
  assert.deepEqual(found, { rows: 9, mine: 7, kept: [{ date: "2026-12-08", bin: "BLACK" }, { date: "2026-12-08", bin: "GREEN" }, { date: "2026-12-15", bin: "BROWN" }, { date: "2026-12-15", bin: "FOOD" }, { date: "2026-12-22", bin: "BLACK" }] });
  assert.equal((await findCollections(linesOf(sampleJobs), "102", "2026-12-07", 2)).kept.length, 2);
  const odd = await findCollections(linesOf("1,purple!!,08/12/26\n1,<script>,09/12/26"), "1", "2026-12-01");
  assert.deepEqual(odd.kept.map((one) => one.bin), ["PURPLE", "SCRIPT"]);
});

test("days group the bins by date with the weekday and days away, and the evening line names them", () => {
  const collections = [{ date: "2026-12-06", bin: "GREEN" }, { date: "2026-12-08", bin: "BLACK" }, { date: "2026-12-08", bin: "GREEN" }, { date: "2026-12-15", bin: "FOOD" }];
  assert.deepEqual(binDays(collections, "2026-12-07"), [{ date: "2026-12-08", weekday: "Tue", inDays: 1, bins: ["black bin", "green bin"] }, { date: "2026-12-15", weekday: "Tue", inDays: 8, bins: ["food bin"] }]);
  assert.equal(binDays(collections, "2026-12-07", 1).length, 1);
  assert.equal(eveningLine(["green bin"]), "The green bin goes out tonight for tomorrow's collection.");
  assert.equal(eveningLine(["black bin", "green bin", "food bin"]), "The black, green and food bins go out tonight for tomorrow's collection.");
});

test("from 15 December to 5 January the downloads are daily and a note shows when the file still has a bank-holiday collection or is over 3 days old; otherwise weekly and no note", () => {
  const fresh = (built: string, dates: string[]) => ({ built, collections: dates.map((date) => ({ date, bin: "BLACK" })) });
  assert.equal(refreshEveryMs(new Date("2026-11-20T12:00:00Z")), 7 * 86_400_000);
  assert.equal(refreshEveryMs(new Date("2026-12-20T12:00:00Z")), 86_400_000);
  assert.equal(refreshEveryMs(new Date("2027-01-05T12:00:00Z")), 86_400_000);
  assert.equal(christmasNote(fresh("2026-12-01T03:00:00Z", ["2026-12-25"]), new Date("2026-12-10T12:00:00Z")), null);
  assert.match(christmasNote(fresh("2026-12-19T03:00:00Z", ["2026-12-25"]), new Date("2026-12-20T12:00:00Z")) ?? "", /bank holiday.*leeds\.gov\.uk/);
  assert.match(christmasNote(fresh("2026-12-15T03:00:00Z", ["2026-12-24"]), new Date("2026-12-20T12:00:00Z")) ?? "", /read on 15 Dec/);
  assert.equal(christmasNote(fresh("2026-12-19T03:00:00Z", ["2026-12-24", "2026-12-31"]), new Date("2026-12-20T12:00:00Z")), null);
});

test("the download is one GET to the council's address, never following a redirect, and refuses a reply too big, an error status, a stream past the limit or a redirect", async () => {
  await inFolder(async (dir) => {
    const part = join(dir, "part");
    const ok = councilFetch({ premises: "a,b\n", jobs: "" });
    assert.equal(await download(sampleSettings.premisesUrl, part, 100, ok.fetcher), 4);
    assert.deepEqual([ok.calls[0].url, ok.calls[0].init?.redirect, (ok.calls[0].init?.headers as Record<string, string>).accept, ok.calls[0].init?.method], [sampleSettings.premisesUrl, "error", "text/csv", undefined]);
    assert.equal(Object.keys(ok.calls[0].init?.headers ?? {}).length, 1, "no key or cookie is sent");
    const big = councilFetch({ premises: () => new Response("x", { headers: { "content-length": "1000" } }), jobs: "" });
    await assert.rejects(download(sampleSettings.premisesUrl, part, 100, big.fetcher), /over 0.0001 MB/);
    await assert.rejects(download(sampleSettings.premisesUrl, part, 5, councilFetch({ premises: "123456789", jobs: "" }).fetcher), /over/);
    await assert.rejects(download(sampleSettings.premisesUrl, part, 100, councilFetch({ premises: () => new Response("no", { status: 404 }), jobs: "" }).fetcher), /404, so check BINS_PREMISES_URL/);
    await assert.rejects(download(sampleSettings.premisesUrl, part, 100, councilFetch({ premises: () => new Response("no", { status: 503 }), jobs: "" }).fetcher), /replied 503/);
    const redirected = (async () => {
      throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
    }) as typeof fetch;
    await assert.rejects(download(sampleSettings.premisesUrl, part, 100, redirected), /redirected somewhere else/);
  });
});

test("refresh downloads both files, keeps only that address's coming collections (mode 600 in a 700 folder, no address in it), removes the downloads, logs numbers only, and is due again only after a week or when the address changes", async () => {
  await inFolder(async (dir) => {
    const { fetcher, calls } = councilFetch({ premises: samplePremises, jobs: sampleJobs });
    const logged: { facts: Record<string, number | string>; line: string }[] = [];
    const log = { info: (facts: Record<string, number | string>, line: string) => logged.push({ facts, line }), warn: (facts: Record<string, number | string>, line: string) => logged.push({ facts, line }) };
    const bins = createBins({ settings: sampleSettings, dir, fetcher, log });
    await assert.rejects(bins.view(false, monday), { message: notYet });
    assert.equal(await bins.refresh(monday), true);
    assert.deepEqual(calls.map((one) => one.url), [sampleSettings.premisesUrl, sampleSettings.jobsUrl]);
    const folder = join(dir, binsFolder);
    assert.deepEqual(await readdir(folder), [binsFile]);
    assert.equal((await stat(folder)).mode & 0o777, 0o700);
    assert.equal((await stat(join(folder, binsFile))).mode & 0o777, 0o600);
    const text = await readFile(join(folder, binsFile), "utf8");
    assert.ok(!/EXAMPLE|Example|ZZ9|"12"|102/.test(text), "neither the address nor the council's id is kept");
    const kept: unknown = JSON.parse(text);
    assert.ok(isBinsFile(kept));
    assert.equal(kept.address, addressKey(sampleSettings));
    assert.equal(kept.collections.length, 5);
    const view = await bins.view(false, monday);
    assert.ok(!("guest" in view));
    assert.deepEqual([view.next.length, view.next[0], view.tomorrow, view.stale, view.note, view.failed], [3, { date: "2026-12-08", weekday: "Tue", inDays: 1, bins: ["black bin", "green bin"] }, ["black bin", "green bin"], false, null, null]);
    assert.match(view.credit, /Leeds City Council.*Open Government Licence v3\.0/);
    for (const { facts } of logged) for (const [key, value] of Object.entries(facts)) assert.ok(typeof value === "number" || /^[a-z ]+$/.test(value), `${key} is a number or a step word`);
    assert.ok(!JSON.stringify(logged).match(/EXAMPLE|Example|ZZ9|leeds\.gov/));
    assert.deepEqual(logged.map((one) => one.facts.step), ["premises", "jobs", "downloaded"]);
    assert.deepEqual([logged[0].facts.rows, logged[0].facts.street, logged[0].facts.house, logged[0].facts.matched, logged[1].facts.rows, logged[1].facts.mine, logged[1].facts.kept], [5, 4, 2, 1, 9, 7, 5]);
    assert.equal(await bins.refresh(new Date("2026-12-13T12:00:00Z")), false, "not again within the week");
    assert.equal(calls.length, 2);
    assert.equal(await bins.refresh(new Date("2026-12-14T12:00:01Z")), true, "a week on, and daily from 15 December, it downloads again");
    const moved = createBins({ settings: { ...sampleSettings, house: "10" }, dir, fetcher });
    await assert.rejects(moved.view(false, monday), { message: notYet }, "a file kept for another address counts as none");
  });
});

test("a failed match or an empty collections file keeps the last good bin days, says why on the view, waits 6 hours before trying again and logs which stage", async () => {
  await inFolder(async (dir) => {
    const good = createBins({ settings: sampleSettings, dir, fetcher: councilFetch({ premises: samplePremises, jobs: sampleJobs }).fetcher });
    assert.equal(await good.refresh(monday), true);
    const weekOn = new Date("2026-12-14T13:00:00Z");
    const logged: Record<string, number | string>[] = [];
    const empty = councilFetch({ premises: samplePremises, jobs: "PremisesID,Type,CollectionDate\r\n" });
    const bins = createBins({ settings: sampleSettings, dir, fetcher: empty.fetcher, log: { info: (facts) => logged.push(facts), warn: (facts) => logged.push(facts) } });
    assert.equal(await bins.refresh(weekOn), false);
    const view = await bins.view(false, weekOn);
    assert.ok(!("guest" in view));
    assert.match(view.failed ?? "", /collections file was empty, so the bin days already kept stay/);
    assert.equal(view.next[0].date, "2026-12-15");
    assert.deepEqual(logged.at(-1), { step: "failed", stage: "empty", ms: logged.at(-1)?.ms });
    assert.equal(await bins.refresh(new Date(weekOn.getTime() + retryMs - 1000)), false);
    assert.equal(empty.calls.length, 2, "no new try inside 6 hours");
    const unmatched = createBins({ settings: { ...sampleSettings, postcode: "ZZ11ZZ" }, dir, fetcher: councilFetch({ premises: samplePremises, jobs: sampleJobs }).fetcher });
    assert.equal(await unmatched.refresh(weekOn), false);
    await assert.rejects(unmatched.view(false, weekOn), /The last try failed: BINS_HOUSE and BINS_STREET matched 2 premises but none with BINS_POSTCODE/);
    assert.deepEqual(await readdir(join(dir, binsFolder)), [binsFile], "the downloads are removed after a failure too");
    const cut = createBins({ settings: sampleSettings, dir, fetcher: councilFetch({ premises: () => new Response("x", { status: 500 }), jobs: "" }).fetcher });
    assert.equal(await cut.refresh(weekOn), false);
  });
});

test("the evening card and line come from the set time the day before a collection, not in guest mode, and the line is said once, remembered across restarts, and held in bedtime and away", async () => {
  await inFolder(async (dir) => {
    const bins = createBins({ settings: sampleSettings, dir, fetcher: councilFetch({ premises: samplePremises, jobs: sampleJobs }).fetcher });
    assert.equal(await bins.card("normal", mondayEvening), null, "nothing before the first download");
    assert.deepEqual(await bins.evening("normal", mondayEvening), { due: null, said: null, waiting: "no bin days" }, "nothing says there's no collection tomorrow before it's known");
    await bins.refresh(monday);
    assert.equal(await bins.card("normal", new Date("2026-12-07T17:59:00Z")), null);
    assert.deepEqual(await bins.card("normal", mondayEvening), { key: "2026-12-08", title: "Bins out tonight", bins: ["Black bin", "Green bin"], line: "The black and green bins go out tonight for tomorrow's collection.", note: null });
    assert.equal(await bins.card("guest", mondayEvening), null);
    const keptText = await readFile(join(dir, binsFolder, binsFile), "utf8");
    await writeFile(join(dir, binsFolder, binsFile), JSON.stringify({ ...JSON.parse(keptText), collections: [{ date: "2026-12-25", bin: "GREEN" }] }));
    assert.deepEqual(await bins.card("normal", new Date("2026-12-24T18:30:00Z")), { key: "2026-12-25", title: "Bins out tonight", bins: ["Green bin"], line: "The green bin goes out tonight for tomorrow's collection.", note: "Christmas: dates may move. Check leeds.gov.uk." }, "a short Christmas note on the wall's card");
    await writeFile(join(dir, binsFolder, binsFile), keptText);
    assert.equal(await bins.card("normal", new Date("2026-12-08T18:30:00Z")), null, "no collection on Wednesday");
    assert.deepEqual(await bins.evening("normal", new Date("2026-12-07T17:00:00Z")), { due: null, said: null, waiting: "before" });
    assert.deepEqual(await bins.evening("normal", new Date("2026-12-08T19:00:00Z")), { due: null, said: null, waiting: "none tomorrow" });
    for (const mode of ["guest", "bedtime", "away"]) assert.equal((await bins.evening(mode, mondayEvening)).waiting, "quiet", mode);
    assert.deepEqual(await bins.evening("gaming", mondayEvening), { due: { key: "2026-12-08", line: "The black and green bins go out tonight for tomorrow's collection." }, said: null, waiting: null });
    assert.equal(await bins.said("2026-12-09", "normal", mondayEvening), false);
    assert.equal(await bins.said("2026-12-08", "bedtime", mondayEvening), false);
    assert.equal(await bins.said("2026-12-08", "normal", mondayEvening), true);
    assert.equal(await bins.said("2026-12-08", "normal", mondayEvening), false);
    assert.equal((await stat(join(dir, binsFolder, saidFile))).mode & 0o777, 0o600);
    const restarted = createBins({ settings: sampleSettings, dir });
    assert.equal((await restarted.evening("normal", mondayEvening)).waiting, "said");
    await writeFile(join(dir, binsFolder, saidFile), "nonsense");
    assert.equal((await createBins({ settings: sampleSettings, dir }).evening("normal", mondayEvening)).waiting, "unreadable");
  });
});

test("guest mode gives nothing at all, and the stored file is checked before it's used", async () => {
  await inFolder(async (dir) => {
    const bins = createBins({ settings: sampleSettings, dir });
    assert.deepEqual(await bins.view(true, monday), { at: monday.toISOString(), guest: true, next: [], tomorrow: null, note: null, credit: (await import("./collections.js")).credit });
    const good: BinsFile = { version: 1, built: monday.toISOString(), address: addressKey(sampleSettings), collections: [{ date: "2026-12-08", bin: "BLACK" }], rows: { premises: 1, jobs: 1 } };
    assert.ok(isBinsFile(good));
    for (const bad of [{ ...good, version: 2 }, { ...good, address: "street" }, { ...good, collections: [{ date: "8/12/26", bin: "BLACK" }] }, { ...good, collections: [{ date: "2026-12-08", bin: "<b>" }] }, { ...good, collections: Array.from({ length: mostKept + 1 }, () => good.collections[0]) }]) assert.equal(isBinsFile(bad), false);
  });
});
