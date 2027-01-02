import assert from "node:assert/strict";
import { Buffer as RealBuffer } from "node:buffer";
import crypto from "node:crypto";
import { test } from "node:test";
import { Buffer as Ours } from "./node/buffer.mjs";
import * as mine from "./node/crypto.mjs";

const bytes = (size) => Array.from({ length: size }, (_, index) => (index * 73 + 41) & 255);
const same = (one, other, what) => assert.deepEqual(typeof one === "object" ? Array.from(one) : one, typeof other === "object" ? Array.from(other) : other, what);

test("the demo's Buffer reads and writes what Node's does", () => {
  const words = "Zoë's 12°C \u{1F916} plain";
  for (const encoding of ["utf8", "hex", "base64", "base64url", "latin1"]) {
    for (const size of [0, 1, 2, 3, 64, 255]) {
      const text = RealBuffer.from(bytes(size)).toString(encoding);
      assert.equal(Ours.from(bytes(size)).toString(encoding), text, `${encoding} ${size}`);
      same(Ours.from(text, encoding), RealBuffer.from(text, encoding), `${encoding} ${size} back`);
    }
  }
  assert.equal(Ours.byteLength(words), RealBuffer.byteLength(words));
  const both = [Ours, RealBuffer].map((kind) => {
    const made = kind.alloc(40, "ab");
    made.writeUInt32BE(0xdeadbeef, 0);
    made.writeInt16LE(-2, 4);
    made.writeDoubleBE(Math.PI, 8);
    made.writeFloatLE(1.5, 16);
    made.write("hello", 20);
    return [Array.from(made), made.readUInt32BE(0), made.readInt16LE(4), made.readDoubleBE(8), made.readFloatLE(16), made.indexOf("llo"), made.lastIndexOf("ab"), made.includes("zz"), made.subarray(20, 25).toString(), JSON.stringify(made.subarray(0, 3)), made.slice(1, 4).equals(made.subarray(1, 4)), made.readUIntLE(0, 6), kind.compare(made, kind.alloc(3))];
  });
  assert.deepEqual(both[0], both[1]);
  assert.throws(() => Ours.alloc(2).readUInt32BE(0), { code: "ERR_OUT_OF_RANGE" });
});

test("the demo's sums are Node's sums", () => {
  for (const name of ["sha256", "sha1", "md5", "sha512"]) {
    for (const size of [0, 1, 55, 56, 63, 64, 65, 111, 112, 127, 128, 129, 1000]) {
      const given = RealBuffer.from(bytes(size));
      assert.equal(mine.createHash(name).update(given).digest("hex"), crypto.createHash(name).update(given).digest("hex"), `${name} ${size}`);
      assert.equal(mine.createHmac(name, given).update("words").digest("base64"), crypto.createHmac(name, given).update("words").digest("base64"), `${name} keyed ${size}`);
    }
  }
  const parts = mine.createHash("sha256");
  for (const part of ["one", "two", "three".repeat(40)]) parts.update(part);
  assert.equal(parts.digest("hex"), crypto.createHash("sha256").update(`onetwo${"three".repeat(40)}`).digest("hex"));
  same(mine.scryptSync("1234", RealBuffer.from("salt"), 64), crypto.scryptSync("1234", "salt", 64));
});

test("the demo's random things are the right shape", () => {
  assert.match(mine.randomUUID(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(mine.randomBytes(70_000).length, 70_000);
  for (let turn = 0; turn < 200; turn += 1) assert.ok([3, 4, 5].includes(mine.randomInt(3, 6)));
  assert.equal(mine.timingSafeEqual(Ours.from("ab"), Ours.from("ab")), true);
  assert.equal(mine.timingSafeEqual(Ours.from("ab"), Ours.from("ac")), false);
});
