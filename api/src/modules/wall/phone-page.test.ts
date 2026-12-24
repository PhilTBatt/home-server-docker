import assert from "node:assert/strict";
import test from "node:test";
import { phonePage } from "./phone-page.js";

test("the phone page says how it rings, how long it's been ringing, never past its time, and how the last one ended", () => {
  assert.deepEqual(phonePage({ ringing: null, last: null }, { ring: "once", seconds: 30 }), { kind: "phone", ring: "once", limit: 30, ringing: null, last: null });
  assert.deepEqual(phonePage({ ringing: { forMs: 14_900, sends: 3, failed: 1 }, last: { how: "found", ms: 41_400, agoMs: 7_260_000, sends: 9, failed: 0 } }, { ring: "repeat", seconds: 60 }), {
    kind: "phone",
    ring: "repeat",
    limit: 60,
    ringing: { ms: 14_900, sends: 3, failed: 1 },
    last: { how: "found", seconds: 41, minutesAgo: 121 },
  });
  assert.equal(phonePage({ ringing: { forMs: 31_000, sends: 1, failed: 0 }, last: null }, { ring: "clear", seconds: 30 }).ringing?.ms, 30_000);
  assert.deepEqual(phonePage({ ringing: null, last: { how: "once", ms: null, agoMs: 59_999, sends: 1, failed: 0 } }, { ring: "once", seconds: 30 }).last, { how: "once", seconds: null, minutesAgo: 0 });
});
