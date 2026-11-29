import assert from "node:assert/strict";
import { test } from "node:test";
import { githubEveryMs, validGithubToken } from "./settings.js";

test("GITHUB_TOKEN takes only a fine-grained token, checked as catch-up checks its own", () => {
  assert.ok(validGithubToken("github_pat_test_0123456789abcdefghij"));
  for (const bad of ["", "ghp_0123456789abcdefghij0123456789", "github_pat_short", "github_pat_test 0123456789abcdefghij", "github_pat_test_0123456789abcdefghij\n"]) assert.ok(!validGithubToken(bad), JSON.stringify(bad));
});

test("GitHub is read every 30 minutes", () => {
  assert.equal(githubEveryMs, 1_800_000);
});
