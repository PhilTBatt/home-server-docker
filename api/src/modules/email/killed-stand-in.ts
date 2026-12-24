import { emailKit } from "./look-stand-in.js";
import { standInMail } from "./stand-in.js";

const start = Date.parse("2026-12-23T10:00:00.000Z");
const dayMs = 86_400_000;

export const killedMail = () =>
  Array.from({ length: 80 }, (_, i) => {
    const at = start - (i + 1) * dayMs;
    if (i % 4 !== 0) return standInMail({ id: `s${i}`, at, account: i % 3 === 0 ? "b" : "a", from: `Shop ${i % 9} <o@shop${i % 9}.example>`, subject: "50% off", text: "Sale", labels: ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"] });
    return standInMail({ id: `b${i}`, at, account: i % 3 === 0 ? "b" : "a", from: `Firm ${i} <bills@firm${i}.example>`, subject: `Invoice ${i}`, text: "Please pay it." });
  });

export async function lookUntilDone(dir?: string, tellAt?: number): Promise<{ list: string[]; judged: number; counted: number; bad: number }> {
  const kit = emailKit({ dir, mail: killedMail(), start });
  await kit.email.ready();
  if (kit.email.look.view().state === "running") kit.email.look.resume();
  else {
    kit.email.look.count();
    await kit.email.look.settled();
    kit.email.look.start();
  }
  if (tellAt !== undefined) {
    await kit.until(() => kit.email.look.view().done >= tellAt);
    await kit.store.save();
    process.send?.("part way");
  }
  await kit.email.look.settled();
  await kit.email.close();
  const data = kit.store.data();
  return { list: kit.email.important.ranked().map((one) => one.key), judged: data.judged.size, counted: [...data.senders.values()].reduce((sum, one) => sum + one.total, 0), bad: Object.values(data.aside).filter((at) => at !== null).length };
}

if (process.argv[2] === "look") {
  const done = await lookUntilDone(process.argv[3], process.argv[4] === undefined ? undefined : Number(process.argv[4]));
  process.send?.(done);
  process.disconnect?.();
}
