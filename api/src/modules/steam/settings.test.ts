import assert from "node:assert/strict";
import { test } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { validSteamId, validSteamKey } from "./settings.js";

test("a Steam key is 32 hex digits, in either case, and nothing else", () => {
  for (const good of ["0123456789ABCDEF0123456789ABCDEF", "0123456789abcdef0123456789abcdef"]) assert.ok(validSteamKey(good), good);
  for (const bad of ["", "0123456789ABCDEF0123456789ABCDE", "0123456789ABCDEF0123456789ABCDEF0", "0123456789ABCDEF0123456789ABCDEG", "0123456789ABCDEF 123456789ABCDEF", "0123456789ABCDEF0123456789ABCDE\n"]) assert.ok(!validSteamKey(bad), JSON.stringify(bad));
});

test("a Steam ID is the 17-digit 64-bit id, starting 7656119", () => {
  for (const good of ["76561190000000001", "76561197960265727"]) assert.ok(validSteamId(good), good);
  for (const bad of ["", "7656119000000000", "765611900000000011", "86561190000000001", "STEAM_0:1:1", "7656119000000000a", "76561190000000001\n", "https://steamcommunity.com/id/someone"]) assert.ok(!validSteamId(bad), JSON.stringify(bad));
});

test("made-up Steam IDs in these tests sit below the first real account's number, so none is anyone's", async () => {
  const files = (await readdir(import.meta.dirname)).filter((name) => name.endsWith(".test.js"));
  assert.ok(files.length > 0);
  for (const name of files) {
    const text = await readFile(`${import.meta.dirname}/${name}`, "utf8");
    for (const found of text.match(/7656119\d{10}/g) ?? []) assert.ok(BigInt(found) <= 76561197960265727n, `${name}: ${found}`);
  }
});
