import assert from "node:assert/strict";
import { test } from "node:test";
import { noGuard, noProgram } from "./look-up-claude.js";
import { researchProblem } from "./research-claude.js";
import { researchSetting } from "./research-config.js";
import { researchStartLine } from "./research.js";

const ready = { webToken: "plan-token", hubTools: true, lockdown: true };

test("JARVIS_RESEARCH is off unless on, and on needs the plan token, his hub token and the lockdown watch, saying which is missing", () => {
  assert.equal(researchSetting({}, ready), false);
  assert.equal(researchSetting({ JARVIS_RESEARCH: "off" }, { webToken: null, hubTools: false, lockdown: false }), false, "off needs nothing");
  assert.equal(researchSetting({ JARVIS_RESEARCH: "on" }, ready), true);
  for (const value of ["yes", "On", "1"]) assert.throws(() => researchSetting({ JARVIS_RESEARCH: value }, ready), /JARVIS_RESEARCH must be on or off/, value);
  assert.throws(() => researchSetting({ JARVIS_RESEARCH: "on" }, { ...ready, webToken: null }), /Missing setting: JARVIS_WEB_TOKEN/);
  assert.throws(() => researchSetting({ JARVIS_RESEARCH: "on" }, { ...ready, hubTools: false }), /needs JARVIS_HUB_TOOLS=on too/);
  assert.throws(() => researchSetting({ JARVIS_RESEARCH: "on" }, { ...ready, lockdown: false }), /a lockdown must stop it, so it needs JARVIS_LOCKDOWN=on too/);
});

test("at start he says research is on and its limits, or on but not working and why", async () => {
  assert.equal(await researchProblem("/nowhere", null), noProgram);
  assert.equal(await researchProblem("/nowhere", "/bin/sh"), noGuard);
  assert.equal(await researchProblem(new URL(import.meta.url).pathname, "/bin/sh"), null);
  assert.match(researchStartLine(null), /^Research: on, by Claude Code on your Claude plan \(opus\), searching the web and opening pages through the look-ups' address guard, one at a time, at most 20 minutes and 5 a day\./);
  assert.match(researchStartLine(null, true), /only on the sites its own searches found/);
  assert.equal(researchStartLine(noGuard), `Research: on, but it won't work, so he hasn't got start_research. ${noGuard}`);
});
