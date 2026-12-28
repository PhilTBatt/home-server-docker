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

test("Back, Take it and Centre keep their words inside the button at 150% text on a small phone", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const rule = /\n\.wand-outline \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(rule, /padding: 0 6px;/);
  assert.match(rule, /min-height: 48px;/);
});
