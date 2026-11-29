import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultKumaUrl, kumaSlug, readKumaUrl, validKumaSlug } from "./settings.js";

test("Kuma's address follows AdGuard's rules: http or https, no login, query, fragment or spaces, with the trailing slash taken off", () => {
  assert.equal(defaultKumaUrl, "http://kuma:3001");
  assert.deepEqual(["http://kuma:3001", "https://kuma.example:3443/", "http://192.0.2.5:3001/kuma/"].map(readKumaUrl), ["http://kuma:3001", "https://kuma.example:3443", "http://192.0.2.5:3001/kuma"]);
  for (const bad of ["kuma:3001", "ftp://kuma", "http://user:pass@kuma:3001", "http://user@kuma:3001", "http://kuma:3001/?x=1", "http://kuma:3001/#x", "http://ku ma", "http://", "javascript:alert(1)", "http://kuma\\:3001"]) assert.equal(readKumaUrl(bad), null, bad);
});

test("a status page's slug is what Kuma 2.5.12's checkSlug allows: letters and digits with single dashes between, up to 64, lowercased as Kuma does", () => {
  for (const good of ["home", "default", "home-hub", "Home-Hub", "HOME", "a1-b2-c3", "0", "a".repeat(64)]) assert.ok(validKumaSlug(good), good);
  assert.deepEqual(["home", "Home-Hub", "HOME", "bad--slug"].map(kumaSlug), ["home", "home-hub", "home", null]);
  for (const bad of ["", "-home", "home-", "ho--me", "ho_me", "ho me", " home", "home/x", "../x", "ho.me", "h\u00f3me", "home%2f", "a".repeat(65)]) assert.ok(!validKumaSlug(bad), JSON.stringify(bad));
});
