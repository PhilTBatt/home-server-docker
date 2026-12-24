import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { EmailWork } from "./email-asks.js";
import { claudeSays, realJarvis, toClaude, type Asked } from "./real-jarvis-stand-in.js";

const typed = "what do you make of the weather";
const question: EmailWork = {
  work: "0123456789abcdef",
  kind: "answer",
  today: "2026-12-23",
  question: "When's my quimblefrax MOT?",
  mail: [{ n: 1, from: "Example Garage", domain: "garage.example", checked: true, subject: "Your marmalade MOT", date: "2026-12-12", list: false, snippet: "It's due", text: "Your marmalade MOT is due by 3 March." }],
};
const answer = { n: 1, say: "Your MOT is due by 3 March, from the garage's email on the 12th." };
const itsWords = ["quimblefrax", "marmalade", "3 March"];

const aboutEmail = (asked: Asked) => toClaude(asked) && itsWords.some((word) => asked.body.includes(word));
const toEmail = (asked: Asked) => asked.path.startsWith("/email");
const bodies = (asked: Asked[]) => asked.map((one) => JSON.parse(one.body) as unknown);

async function setUp(t: TestContext) {
  const hub = { locked: false, waiting: [question] };
  const house = await realJarvis({
    hub: (asked) => {
      if (asked.path === "/lockdown") return { body: { locked: hub.locked } };
      if (asked.path === "/system/features") return { body: { lockdown: true, emailReader: true } };
      if (asked.path === "/email/next?lane=quick") return hub.waiting.length === 0 ? null : { body: hub.waiting.shift() };
      if (asked.path === "/email/next?lane=slow") return null;
      if (asked.path.startsWith("/email/work/")) return { body: {} };
      return aboutEmail(asked) ? claudeSays(JSON.stringify(answer)) : undefined;
    },
    swaps: [{ file: "email-desk", from: /emailShutMs = [\d_]+/, to: "emailShutMs = 20" }],
  });
  t.after(() => house.close());
  return { hub, house };
}

test("started for real, he takes a question about an email from the hub, asks Claude once and hands the answer back, and none of it is shown or kept", async (t) => {
  const { house } = await setUp(t);
  const him = await house.start();
  const handedBack = () => house.asked.filter((one) => one.path === `/email/work/${question.work}`);
  await house.until(() => handedBack().length > 0, "the answer to come back");
  await him.type(typed);
  assert.equal(await him.end(), 0, him.output());

  const asked = house.asked.filter(aboutEmail);
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].headers["x-api-key"], asked[0].headers.authorization, asked[0].body.includes(house.secrets.hub)], [house.secrets.claude, undefined, false]);
  assert.deepEqual((bodies(handedBack()) as { answer: unknown }[]).map((one) => one.answer), [answer]);
  assert.ok(house.asked.filter(toEmail).every((one) => one.headers.authorization === `Bearer ${house.secrets.hub}` && !JSON.stringify(one).includes(house.secrets.claude)));
  const files = await house.kept();
  assert.match(files, /"kind":"email".*"asked":"answer".*"ended":"answered"/, "its cost is kept");
  for (const word of [...itsWords, house.secrets.claude, house.secrets.hub]) assert.ok(![him.output(), files].some((text) => text.includes(word)), `"${word}" was shown or kept`);
  const elsewhere = house.asked.filter((one) => !aboutEmail(one) && !toEmail(one));
  assert.ok(elsewhere.some(toClaude) && !elsewhere.some((one) => itsWords.some((word) => one.body.includes(word))), "nothing of it went with anything else he sent");
});

test("started for real in a lockdown, he doesn't ask for any email work, and gives Claude none", async (t) => {
  const { hub, house } = await setUp(t);
  hub.locked = true;
  const him = await house.start();
  await him.type(typed);
  assert.equal(await him.end(), 0, him.output());
  assert.match(him.output(), /the hub is locked down/);
  assert.deepEqual([house.asked.filter(toEmail).length, house.asked.filter(aboutEmail).length], [0, 0]);
});
