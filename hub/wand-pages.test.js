// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("the wand's page buttons are at least 44px tall, so a thumb hits them", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const rule = css.match(/\n\.wand-page \{([^}]*)\}/);
  assert.ok(rule);
  const height = rule[1].match(/min-height: (\d+)px;/);
  assert.ok(height);
  assert.ok(Number(height[1]) >= 44, height[1]);
});
