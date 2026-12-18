import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultJobsUrl, defaultPremisesUrl, readBins, readEvening, readPostcode, safeBinsUrl } from "./settings.js";

const on = { BINS_HOUSE: "12", BINS_STREET: "Example Street", BINS_POSTCODE: "zz9 9zz" };

test("bin day is off until any of the house, street and postcode is set, whatever a line left for BINS says, and nothing else is read till then", () => {
  assert.deepEqual(readBins({}), { settings: null, missing: [], notAllowed: [] });
  for (const left of ["on", "off", "yes"]) {
    assert.deepEqual(readBins({ BINS: left, BINS_EVENING: "99", BINS_JOBS_URL: "nowhere" }), { settings: null, missing: [], notAllowed: [] }, left);
    assert.deepEqual(readBins({ ...on, BINS: left }), readBins(on), left);
  }
});

test("on, it needs the house, street and postcode, keeps the council's addresses unless set, and reads the evening time", () => {
  assert.deepEqual(readBins(on).settings, { premisesUrl: defaultPremisesUrl, jobsUrl: defaultJobsUrl, house: "12", street: "Example Street", postcode: "ZZ99ZZ", evening: 1080 });
  assert.deepEqual(readBins({ BINS_HOUSE: "12" }).missing, ["BINS_STREET", "BINS_POSTCODE"]);
  assert.deepEqual(readBins({ BINS_STREET: "Example Street" }).missing, ["BINS_HOUSE", "BINS_POSTCODE"]);
  assert.deepEqual(readBins({ BINS_POSTCODE: "zz9 9zz" }).missing, ["BINS_HOUSE", "BINS_STREET"]);
  assert.equal(readBins({ ...on, BINS_EVENING: "19:30" }).settings?.evening, 1170);
  assert.deepEqual(readBins({ ...on, BINS_HOUSE: "Flat 1, 12", BINS_STREET: "St. Mary's Road (North)" }).settings?.house, "Flat 1, 12");
});

test("each setting is checked, and the message names the setting and the rule, never the value", () => {
  const read = readBins({ ...on, BINS_HOUSE: "12<script>", BINS_STREET: "123", BINS_POSTCODE: "nowhere", BINS_EVENING: "6pm", BINS_JOBS_URL: "http://opendata.leeds.gov.uk/downloads/bins/dm_jobs.csv" });
  assert.equal(read.settings, null);
  assert.deepEqual(read.notAllowed.map((one) => one.split(" ")[0]), ["BINS_JOBS_URL", "BINS_HOUSE", "BINS_STREET", "BINS_POSTCODE", "BINS_EVENING"]);
  assert.ok(!read.notAllowed.some((one) => one.includes("script") || one.includes("nowhere")));
  assert.equal(readBins({ ...on, BINS_HOUSE: "x".repeat(41) }).settings, null);
});

test("the files must be https .csv addresses on the council's open data host only, with no user, port, query or fragment", () => {
  assert.equal(safeBinsUrl(defaultPremisesUrl), defaultPremisesUrl);
  for (const bad of ["http://opendata.leeds.gov.uk/downloads/bins/dm_jobs.csv", "https://evil.example/dm_jobs.csv", "https://opendata.leeds.gov.uk.evil.example/dm_jobs.csv", "https://x.opendata.leeds.gov.uk/dm_jobs.csv", "https://user@opendata.leeds.gov.uk/dm_jobs.csv", "https://opendata.leeds.gov.uk:8443/dm_jobs.csv", "https://opendata.leeds.gov.uk/dm_jobs.csv?x=1", "https://opendata.leeds.gov.uk/dm_jobs.csv#a", "https://opendata.leeds.gov.uk/downloads/bins/", "https://opendata.leeds.gov.uk/{x}.csv"]) assert.equal(safeBinsUrl(bad), null, bad);
});

test("postcodes are read without spaces in capitals, and the evening is from noon to 23:00", () => {
  assert.deepEqual(["zz9 9zz", "ZZ99ZZ", "A1 1AA", "AB12 3CD", "A1A 1AA", "12345", "ZZ9 9Z"].map(readPostcode), ["ZZ99ZZ", "ZZ99ZZ", "A11AA", "AB123CD", "A1A1AA", null, null]);
  assert.deepEqual(["12:00", "23:00", "11:59", "23:01", "18:60", "1800"].map(readEvening), [720, 1380, null, null, null, null]);
});
