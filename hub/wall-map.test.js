// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isServerMap, stateWord } from "./wall-map.js";

/** @returns {import("./wall-map.js").ServerMap} */
function map() {
  return {
    kind: "server",
    host: "your-server",
    nodes: [
      { id: "caddy", group: "front", x: 512, y: 376, size: 11, fx: "gate", side: "left", note: "", state: "ok" },
      { id: "api", group: "front", x: 640, y: 264, size: 16, fx: "spokes", side: "right", note: "", state: "ok" },
      { id: "rail data", group: "outside", x: 448, y: 96, size: 13, fx: "external", side: "above", note: "", state: "warn" },
      { id: "kuma", group: "watching", x: 672, y: 592, size: 11, fx: "heart", side: "below", note: "", state: "unchecked" },
      { id: "tailscale", group: "network", x: 352, y: 616, size: 8, fx: "sparkle", side: "right", note: "on the host", state: "unchecked" },
    ],
    links: [
      { from: "caddy", to: "api", packets: true, outside: false },
      { from: "api", to: "rail data", packets: false, outside: true },
      { from: "api", to: "nowhere", packets: false, outside: false },
    ],
    chips: [{ text: "Everything's OK: 9 checks fine.", tone: "good" }],
    watched: 3,
  };
}

test("the server map is checked before it's drawn, and anything odd in it means the plain card instead", () => {
  assert.ok(isServerMap(map()));
  const odd = [
    null,
    { ...map(), kind: "trains" },
    { ...map(), nodes: "x" },
    { ...map(), nodes: [{ ...map().nodes[0], x: 2000 }] },
    { ...map(), nodes: [{ ...map().nodes[0], y: -1 }] },
    { ...map(), nodes: [{ ...map().nodes[0], group: "garden" }] },
    { ...map(), nodes: [{ ...map().nodes[0], state: "great" }] },
    { ...map(), nodes: [{ ...map().nodes[0], side: "middle" }] },
    { ...map(), nodes: [{ ...map().nodes[0], id: "" }] },
    { ...map(), nodes: [{ ...map().nodes[0], id: "x".repeat(41) }] },
    { ...map(), links: [{ from: "a", to: "b", packets: "yes", outside: false }] },
    { ...map(), chips: [{ text: "hi", tone: "loud" }] },
    { ...map(), chips: Array.from({ length: 7 }, () => ({ text: "hi", tone: "good" })) },
    { ...map(), watched: -1 },
  ];
  for (const bad of odd) assert.equal(isServerMap(bad), false, JSON.stringify(bad).slice(0, 80));
});

test("a node's state is named only when it needs one", () => {
  assert.deepEqual(["ok", "warn", "problem", "off", "unchecked"].map(stateWord), ["", "needs a look", "problem", "off", ""]);
});
