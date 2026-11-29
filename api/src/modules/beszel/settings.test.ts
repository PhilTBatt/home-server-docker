import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultBeszelUrl, readBeszelUrl, validBeszelPassword, validBeszelSystem, validBeszelUser } from "./settings.js";

test("Beszel's address follows AdGuard's rules: http or https, no login, query, fragment or spaces, with the trailing slash taken off", () => {
  assert.equal(defaultBeszelUrl, "http://beszel:8090");
  assert.deepEqual(["http://beszel:8090", "https://beszel.example:8443/", "http://192.0.2.5:8090/beszel/"].map(readBeszelUrl), ["http://beszel:8090", "https://beszel.example:8443", "http://192.0.2.5:8090/beszel"]);
  for (const bad of ["beszel:8090", "ftp://beszel", "http://user:pass@beszel:8090", "http://beszel:8090/?x=1", "http://beszel:8090/#x", "http://bes zel", "http://", "javascript:alert(1)", "http://beszel\\:8090"]) assert.equal(readBeszelUrl(bad), null, bad);
});

test("Beszel's user is an email: 3 to 200 printable characters, no spaces, exactly one @ with something either side", () => {
  for (const good of ["hub@example.org", "a@b", `${"x".repeat(190)}@example.org`.slice(0, 200)]) assert.ok(validBeszelUser(good), good);
  for (const bad of ["", "@b", "a@", "ab", "hub", "hub@@example.org", "h@b@example.org", "hub @example.org", "hub@exa\tmple.org", "hub@ex\u00e9mple.org", `${"x".repeat(200)}@example.org`]) assert.ok(!validBeszelUser(bad), bad);
});

test("Beszel's password is 1 to 200 characters with no control characters, and the system's name 1 to 80", () => {
  for (const good of ["p", "pass word: \u00e9", "y".repeat(200)]) assert.ok(validBeszelPassword(good), good);
  for (const bad of ["", "line\nbreak", "bell\u0007", "del\u007f", "c1\u0085", "y".repeat(201)]) assert.ok(!validBeszelPassword(bad), JSON.stringify(bad));
  for (const good of ["home-server", "Home Server \u00e9", "s".repeat(80)]) assert.ok(validBeszelSystem(good), good);
  for (const bad of ["", "tab\tname", "s".repeat(81)]) assert.ok(!validBeszelSystem(bad), JSON.stringify(bad));
});
