import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { hearSentencesPath, loadSentences, runHearTest } from "./hear-test.js";
import { whisperText } from "./whisper.js";

const sentences = await loadSentences(() => readFile(hearSentencesPath, "utf8"));
if (typeof sentences === "string") {
  process.stderr.write(`The hearing test didn't start: ${sentences}.\n`);
  process.exitCode = 1;
} else {
  const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  const readLine = async () => {
    const next = await lines.next();
    return next.done === true ? null : next.value;
  };
  process.exitCode = await runHearTest({ env: process.env, say: (line) => process.stdout.write(`${line}\n`), toText: whisperText(), readLine, sentences });
  process.stdin.destroy();
}
