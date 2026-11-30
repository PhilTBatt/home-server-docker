import assert from "node:assert/strict";
import { test } from "node:test";
import { createDiagnostics } from "../diagnostics/run.js";
import { diagnosticsPage } from "./diagnostics.js";

const fixtureRunning = "{\"kind\":\"diagnostics\",\"guest\":false,\"startedAt\":\"2026-11-30T09:00:00.000Z\",\"endedAt\":null,\"running\":true,\"state\":\"running\",\"summary\":\"Reading the last test run: 4 of 5 done\",\"needCount\":2,\"needs\":[\"Jellyfin: Not answering\",\"Tailscale needs a look: a limit nearly used or a key near expiry\"],\"offer\":null,\"steps\":[{\"id\":\"doctor\",\"name\":\"Server doctor\",\"doing\":\"Asking the server doctor\",\"state\":\"problem\",\"detail\":\"12 of 13 checks fine\",\"ms\":1840},{\"id\":\"connections\",\"name\":\"Connections\",\"doing\":\"Checking every outside connection\",\"state\":\"warn\",\"detail\":\"11 of 12 working\",\"ms\":12},{\"id\":\"backup\",\"name\":\"Backups\",\"doing\":\"Reading the last backup\",\"state\":\"ok\",\"detail\":\"Last backup 30 Nov at 03:00\",\"ms\":3},{\"id\":\"security\",\"name\":\"Security\",\"doing\":\"Going through the security checks\",\"state\":\"ok\",\"detail\":\"6 of 6 areas fine\",\"ms\":25},{\"id\":\"suites\",\"name\":\"Test suites\",\"doing\":\"Reading the last test run\",\"state\":\"running\",\"detail\":\"\",\"ms\":null}]}";
const fixtureDone = "{\"kind\":\"diagnostics\",\"guest\":false,\"startedAt\":\"2026-11-30T09:00:00.000Z\",\"endedAt\":\"2026-11-30T09:00:01.886Z\",\"running\":false,\"state\":\"problem\",\"summary\":\"All done. 2 things need you.\",\"needCount\":2,\"needs\":[\"Jellyfin: Not answering\",\"Tailscale needs a look: a limit nearly used or a key near expiry\"],\"offer\":\"Want the suites run now? Say run the suites, and I'll ask for your yes before starting them.\",\"steps\":[{\"id\":\"doctor\",\"name\":\"Server doctor\",\"doing\":\"Asking the server doctor\",\"state\":\"problem\",\"detail\":\"12 of 13 checks fine\",\"ms\":1840},{\"id\":\"connections\",\"name\":\"Connections\",\"doing\":\"Checking every outside connection\",\"state\":\"warn\",\"detail\":\"11 of 12 working\",\"ms\":12},{\"id\":\"backup\",\"name\":\"Backups\",\"doing\":\"Reading the last backup\",\"state\":\"ok\",\"detail\":\"Last backup 30 Nov at 03:00\",\"ms\":3},{\"id\":\"security\",\"name\":\"Security\",\"doing\":\"Going through the security checks\",\"state\":\"ok\",\"detail\":\"6 of 6 areas fine\",\"ms\":25},{\"id\":\"suites\",\"name\":\"Test suites\",\"doing\":\"Reading the last test run\",\"state\":\"ok\",\"detail\":\"\",\"ms\":6}]}";

export async function sampleView() {
  let clock = Date.parse("2026-11-30T09:00:00.000Z");
  const answers = [
    { state: "problem", detail: "12 of 13 checks fine", needs: ["Jellyfin: Not answering"] },
    { state: "warn", detail: "11 of 12 working", needs: ["Tailscale needs a look: a limit nearly used or a key near expiry"] },
    { state: "ok", detail: "Last backup 30 Nov at 03:00", needs: [] },
    { state: "ok", detail: "6 of 6 areas fine", needs: [] },
  ] as const;
  const ids = ["doctor", "connections", "backup", "security", "suites"] as const;
  let hold: () => void = () => undefined;
  const diagnostics = createDiagnostics({
    offer: true,
    clock: () => clock,
    checks: ids.map((id, index) => ({
      id,
      run: async () => {
        clock += [1840, 12, 3, 25, 0][index];
        if (id === "suites") await new Promise<void>((resolve) => (hold = resolve));
        return { ...(answers[index] ?? { state: "ok", detail: "", needs: [] }), needs: [...(answers[index]?.needs ?? [])] };
      },
    })),
  });
  diagnostics.since(clock);
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
  const running = diagnostics.since(0);
  clock += 6;
  hold();
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  return { running, done: diagnostics.since(0) };
}

test("the page has what each step needs on the wall, in order, as it runs and when it's done", async () => {
  const { running, done } = await sampleView();
  const page = diagnosticsPage(running, false);
  assert.deepEqual(Object.keys(page), ["kind", "guest", "startedAt", "endedAt", "running", "state", "summary", "needCount", "needs", "offer", "steps"]);
  assert.deepEqual(page.steps.map((step) => [step.id, step.state, step.ms]), [["doctor", "problem", 1840], ["connections", "warn", 12], ["backup", "ok", 3], ["security", "ok", 25], ["suites", "running", null]]);
  for (const step of page.steps) assert.deepEqual(Object.keys(step), ["id", "name", "doing", "state", "detail", "ms"]);
  assert.equal(page.summary, "Reading the last test run: 4 of 5 done");
  assert.equal(page.offer, null);
  const finished = diagnosticsPage(done, false);
  assert.equal(finished.summary, "All done. 2 things need you.");
  assert.deepEqual(finished.needs, ["Jellyfin: Not answering", "Tailscale needs a look: a limit nearly used or a key near expiry"]);
});

test("in guest mode the page has nothing at all", async () => {
  assert.deepEqual(diagnosticsPage((await sampleView()).done, true), { kind: "diagnostics", guest: true, startedAt: null, endedAt: null, running: false, state: null, summary: "", needCount: 0, needs: [], offer: null, steps: [] });
});

test("the pasted fixtures in hub/wall-diagnostics.test.js are this output", async () => {
  const { running, done } = await sampleView();
  assert.equal(JSON.stringify(diagnosticsPage(running, false)), fixtureRunning);
  assert.equal(JSON.stringify(diagnosticsPage(done, false)), fixtureDone);
});
