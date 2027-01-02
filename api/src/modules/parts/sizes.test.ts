import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { createDrawer } from "./drawer.js";
import { partRoutes } from "./routes.js";
import { noSuchSize, sizeSayShape, sizesFileBad, sizesFull, sizesNotSaved } from "./size-routes.js";
import { oddNameSays, oddSizeSays, readSizeWords, sizeWordIn, tooManySays, whichSideSays, whichUnitSays } from "./size-words.js";
import { cellWords, createSizeBook, findSized, joinedSides, mostSizes, noSides, readSides, readSizesFile, sizeSays, type Sides, type Sized } from "./sizes.js";

const at = new Date("2027-01-02T10:00:00.000Z");
const box = (long: number | null, wide: number | null, thick: number | null): Sides => ({ ...noSides, long, wide, thick });
const sized = (name: string, size: Sides, id = "0000000a"): Sized => ({ id, name, ...size, changed: at.toISOString() });
const folder = () => mkdtemp(join(tmpdir(), "sizes-"));

test("a size is read however it's said: millimetres, centimetres, number words, labels either side, and the biggest number is its length", () => {
  const cases: [string, string, Sides][] = [
    ["my battery box is 73 by 62 by 21", "Battery box", box(73, 62, 21)],
    ["Remember my 4 x AA battery box is 7.3cm by 6.2cm by 2.1cm.", "4xAA battery box", box(73, 62, 21)],
    ["4xAA battery box 21x73x62 mm", "4xAA battery box", box(73, 62, 21)],
    ["the four double a battery box is seventy three by sixty two by twenty one millimetres", "4xAA battery box", box(73, 62, 21)],
    ["pixel 7 phone: 15 tall by 7.4cm wide and 1.2 thick", "Pixel 7 phone", box(150, 74, 12)],
    ["pixel 7 is 150 by 74 by 12 mm", "Pixel 7", box(150, 74, 12)],
    ["3 x aa box is 6.7cmx 4.6", "3xAA box", box(67, 46, null)],
    ["my cable is 5 mm thick", "Cable", box(null, null, 5)],
    ["save the size of my mug as 82 mm diameter and 95 tall", "Mug", { ...noSides, long: 95, across: 82 }],
    ["my tray: length 90 width 60", "Tray", box(90, 60, null)],
    ["my pixel 7 150 by 74 by 12", "Pixel 7", box(150, 74, 12)],
    ["my phone's 150 by 74 by 12 mm", "Phone", box(150, 74, 12)],
    ["note down that my lamp is about 70 mm wide", "Lamp", box(null, 70, null)],
    ["USB cable 1 m: 4 mm thick", "USB cable 1 m", box(null, null, 4)],
    ["Size 8 bolt: 50 mm wide", "Size 8 bolt", box(null, 50, null)],
    ["Pi 4 85 x 56 mm", "Pi 4", box(85, 56, null)],
    ["my mug is 9 cm wide and 8 cm tall", "Mug", box(80, 90, null)],
    ["my box is 100 long by 50 high by 200 wide", "Box", box(100, 200, 50)],
    ["my box is 73 long 62 deep 21 high", "Box", box(73, 62, 21)],
    ["my box 2 is 30 by 40", "Box 2", box(40, 30, null)],
    ["my lamp is 73 mm, 62 mm, 21 mm", "Lamp", box(73, 62, 21)],
    ["my shelf is 1.2 metres long", "Shelf", box(1200, null, null)],
    ["my lid is 2 mm thick and 40 mm wide", "Lid", box(null, 40, 2)],
  ];
  for (const [said, name, size] of cases) assert.deepEqual(sizeWordIn(said), { kind: "save", name, size }, said);
});

test("a size that could be read two ways is asked about and never guessed", () => {
  for (const [said, says] of [
    ["my battery box is 7.3 by 6.2 by 2.1", whichUnitSays],
    ["my battery box is 7 by 6", whichUnitSays],
    ["my cable is 5 mm", whichSideSays],
    ["my box is 1 by 2 by 3 by 4 mm", tooManySays],
    ["my shed is 4 metres long", oddSizeSays],
    ["my @@ is 20 mm wide", oddNameSays],
    ["my box is 30 mm wide and 40 mm wide", whichSideSays],
  ]) assert.deepEqual(sizeWordIn(said), { kind: "unsure", says }, said);
});

test("things that aren't a size are left alone", () => {
  for (const said of ["my train is 5 minutes late", "the room is 21 degrees", "remember it's 20 mm wide", "make me a box 20 mm wide with a lid", "my battery is at 50 percent", "my mug is not 8 cm wide", "my mug is about 8 to 9 cm wide", "my desk is one metre twenty by sixty centimetres", "what's the time", "remember my mum's birthday", ""]) assert.equal(sizeWordIn(said), null, said);
});

test("asking names the thing", () => {
  assert.deepEqual(sizeWordIn("How big is my battery box?"), { kind: "ask", name: "Battery box" });
  assert.deepEqual(sizeWordIn("what are the measurements of my phone"), { kind: "ask", name: "Phone" });
  assert.deepEqual(sizeWordIn("what size is the 3 x aa box"), { kind: "ask", name: "3xAA box" });
  assert.deepEqual(sizeWordIn("how thick is my phone"), { kind: "ask", name: "Phone" });
  assert.deepEqual(sizeWordIn("do you know how wide my phone is"), { kind: "ask", name: "Phone" });
  assert.equal(cellWords("3 triple a cells"), "3xAAA cells");
});

test("what the hub shows for a size reads back as the same size", () => {
  for (const size of [box(73, 62, 21), box(150, 74, null), box(null, null, 5), box(null, 12.5, 2), { ...noSides, long: 95, across: 82 }, { ...noSides, across: 14.5 }]) assert.deepEqual(readSizeWords(sizeSays(size)), { size }, sizeSays(size));
});

test("a thing is found by its whole name first, then by the start or end of it, and two that fit are both given back", () => {
  const four = sized("4xAA battery box", box(73, 62, 21), "00000004");
  const three = sized("3xAA battery box", box(67, 46, 15), "00000003");
  const phone = sized("Pixel 7 phone", box(150, 74, 12), "00000007");
  const all = [four, three, phone];
  assert.deepEqual(findSized(all, "4 x aa battery boxes"), { found: four });
  assert.deepEqual(findSized(all, "4xaa"), { found: four });
  assert.deepEqual(findSized(all, "phone"), { found: phone });
  assert.deepEqual(findSized(all, "google pixel 7 phone"), { found: phone });
  assert.deepEqual(findSized(all, "battery box"), { several: [four, three] });
  assert.equal(findSized(all, "battery"), null);
  assert.equal(findSized([sized("iPhone 12", box(147, 72, 7))], "12"), null, "a bare number is never a thing");
  assert.equal(findSized([sized("Battery box", box(73, 62, 21))], "3xAA battery box"), null, "another box's number isn't dropped to make it fit");
  assert.equal(findSized([sized("Box", box(50, 40, 30))], "battery box"), null, "a short name isn't a longer one");
  assert.equal(findSized([sized("Long desk", box(600, 400, 18))], "screws on my long desk"), null);
  assert.equal(findSized([sized("Cable", box(null, null, 5))], "5 cables"), null);
});

test("a later size changes only what was said, and a round thing doesn't keep a box's sides", () => {
  assert.deepEqual(joinedSides(box(150, 74, 12), box(null, null, 11)), box(150, 74, 11));
  assert.deepEqual(joinedSides(box(150, 74, 12), { ...noSides, across: 80 }), { ...noSides, across: 80 });
  assert.deepEqual(joinedSides({ ...noSides, across: 80, long: 95 }, box(70, 60, 10)), box(70, 60, 10));
  assert.deepEqual(joinedSides({ ...noSides, across: 80 }, box(95, null, null)), { ...noSides, across: 80, long: 95 });
  assert.equal(readSides({ across: 5, wide: 5 }), null);
  assert.equal(readSides({}), null);
});

test("the book is kept on disk, one size for each name, and a bad file is never written over", async () => {
  const file = join(await folder(), "part-sizes.json");
  const book = createSizeBook({ file });
  assert.deepEqual(await book.view(), { sizes: [] });
  const first = await book.save("Battery box", box(72, 62, 21), at);
  const second = await book.save("battery boxes", box(73, 62, null), at);
  assert.deepEqual([second.was?.long, second.now.long, second.now.thick, second.now.id === first.now.id, second.now.name], [72, 73, 21, true, "Battery box"]);
  assert.deepEqual((await book.save("Battery box", box(73, 62, null), at, true)).now.thick, null, "whole replaces every side");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual((await createSizeBook({ file }).view()).sizes.map((one) => one.name), ["Battery box"]);
  assert.equal(await book.rename("Battery box", "Flat battery box", at), true);
  await book.save("Mug", { ...noSides, across: 80 }, at);
  assert.equal(await book.rename("Mug", "Flat battery box", at), false, "a rename never takes another thing's size");
  await writeFile(file, '{"sizes":[{"id":"x"}]}');
  const notes: unknown[] = [];
  const bad = createSizeBook({ file, note: (facts) => void notes.push(facts.event) });
  assert.deepEqual(await bad.view(), { sizes: [], damaged: true });
  await assert.rejects(bad.save("Mug", { ...noSides, across: 80 }, at), /bad/);
  assert.equal(await readFile(file, "utf8"), '{"sizes":[{"id":"x"}]}');
  assert.deepEqual(notes, ["bad sizes file"]);
  assert.equal(readSizesFile(JSON.stringify({ sizes: [sized("Mug", box(1, 1, 1)), sized("mugs", box(2, 2, 2), "0000000b")] })), null);
  const many = (count: number) => JSON.stringify({ sizes: Array.from({ length: count }, (_, n) => sized(`Box ${n}`, box(1, 1, 1), n.toString(16).padStart(8, "0"))) });
  assert.deepEqual([readSizesFile(many(mostSizes))?.length, readSizesFile(many(mostSizes + 1))], [mostSizes, null]);
});

test("a file put there after the hub started is read, so sizes can be handed over without a restart", async () => {
  const file = join(await folder(), "part-sizes.json");
  const book = createSizeBook({ file });
  assert.deepEqual(await book.view(), { sizes: [] });
  await writeFile(file, JSON.stringify({ sizes: [sized("Mug", box(1, 1, 1))] }));
  assert.equal((await book.view()).sizes[0].name, "Mug");
});

async function rig(save?: () => Promise<void>) {
  const dir = await folder();
  const book = createSizeBook({ file: join(dir, "part-sizes.json"), ...(save === undefined ? {} : { save }) });
  const drawer = createDrawer({ file: join(dir, "parts.json") });
  const app = Fastify();
  app.decorateRequest("caller", "login" as never);
  app.register(partRoutes, { prefix: "/parts", drawer, sizes: book, now: () => at });
  const say = (body: unknown) => app.inject({ method: "POST", url: "/parts/sizes/say", payload: body as object });
  return { app, book, drawer, say, dir };
}

test("one line saves, tells and asks which, and a part in the drawer lends its name", async () => {
  const { app, say, drawer } = await rig();
  const part = await drawer.add({ name: "4xAA Battery Box" }, at);
  const saved = (await say({ request: "my 4 x aa battery box is 72 by 62 by 21" })).json();
  assert.deepEqual([saved.did, saved.says, saved.sizes.length], ["saved", "Saved: 4xAA Battery Box, 72 by 62 by 21 mm.", 1]);
  assert.equal((await say({ request: "my 4xAA battery box is 73 by 62 mm" })).json().says, "Saved: 4xAA Battery Box, 73 by 62 by 21 mm. It was 72 by 62 by 21 mm.");
  assert.equal((await say({ request: "how big is my battery box" })).json().says, "4xAA Battery Box: 73 by 62 by 21 mm.");
  await say({ request: "my 3xAA battery box is 67 by 46 by 15" });
  const which = (await say({ request: "how big is my battery box" })).json();
  assert.deepEqual([which.did, which.says], ["unsure", "Which one: the 3xAA battery box or the 4xAA Battery Box?"]);
  assert.equal((await say({ request: "what size is my three double a battery box" })).json().says, "3xAA battery box: 67 by 46 by 15 mm.");
  const view = (await app.inject({ url: "/parts" })).json();
  assert.deepEqual(view.sizes.map((one: Sized) => one.name), ["3xAA battery box", "4xAA Battery Box"]);
  const renamed = (await app.inject({ method: "PATCH", url: `/parts/${part.id}`, payload: { name: "Flat box" } })).json();
  assert.deepEqual(renamed.view.sizes.map((one: Sized) => one.name), ["3xAA battery box", "Flat box"], "a renamed part keeps its size");
  await app.inject({ method: "DELETE", url: `/parts/${part.id}` });
  const box = (await app.inject({ url: "/parts/sizes" })).json().sizes.find((one: Sized) => one.name === "Flat box");
  assert.equal(box.long, 73, "taking the part out of the drawer keeps its size");
  assert.equal((await app.inject({ method: "DELETE", url: `/parts/sizes/${box.id}` })).json().sizes.length, 1);
  assert.equal((await say({ request: "how big is the moon" })).json().did, "unknown");
  assert.equal((await say({ request: "what size is my kettle" })).json().did, "unknown");
  assert.equal((await say({ request: "what's for tea" })).json().did, "unknown");
  const id = (await app.inject({ url: "/parts/sizes" })).json().sizes[0].id;
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/parts/sizes/${id}` })).json(), { sizes: [] });
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/parts/sizes/${id}` })).json(), noSuchSize);
});

test("a bad body, a full book, a damaged file and a failed save each say so", async () => {
  const { say, dir } = await rig();
  for (const body of [{}, { request: "" }, { request: 5 }, { request: "x".repeat(401) }, { request: "a", more: 1 }, { request: "a", whole: "yes" }]) {
    const reply = await say(body);
    assert.deepEqual([reply.statusCode, reply.json()], [400, sizeSayShape]);
  }
  await writeFile(join(dir, "part-sizes.json"), JSON.stringify({ sizes: Array.from({ length: mostSizes }, (_, index) => sized(`Thing ${index}`, box(1, 1, 1), index.toString(16).padStart(8, "0"))) }));
  assert.deepEqual((await say({ request: "my mug is 30 by 40" })).json(), sizesFull);
  const other = await rig();
  await writeFile(join(other.dir, "part-sizes.json"), "nope");
  assert.deepEqual((await other.say({ request: "my mug is 30 by 40" })).json(), sizesFileBad);
  assert.deepEqual((await other.say({ request: "what size is my mug" })).json(), sizesFileBad, "a file it can't read isn't the same as no size");
  assert.equal((await other.app.inject({ url: "/parts" })).json().sizesDamaged, true);
  const failing = await rig(() => Promise.reject(new Error("disk")));
  const reply = await failing.say({ request: "my mug is 30 by 40" });
  assert.deepEqual([reply.statusCode, reply.json()], [500, sizesNotSaved]);
  assert.deepEqual((await failing.book.view()).sizes, []);
});
