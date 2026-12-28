import { existsSync, readFileSync } from "node:fs";

const missesLet = 3;
const small = new Set("the my a an to me please up on wall show put in for of is what's whats what im i'm i now jarvis".split(" "));
const numbers = { one: "1", two: "2", three: "3", four: "4", five: "5", ten: "10", twenty: "20", thirty: "30", forty: "40", half: "30", percent: "" };
const words = (said) => [...new Set(String(said).toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(" ").map((word) => numbers[word] ?? word).filter((word) => word !== "" && !small.has(word)))].sort().join(" ");

export function marked(wants, answer) {
  const at = answer.indexOf("{");
  const given = JSON.parse(answer.slice(at, answer.lastIndexOf("}") + 1));
  return wants.map(({ said, want }, index) => {
    const got = given[String(index + 1)];
    const right = typeof got === "string" && want.some((one) => one.toLowerCase() === got.trim().toLowerCase() || (one !== "none" && words(one) === words(got)));
    return { said, want: want[0], got: got ?? "nothing", right, acted: want[0] === "none" && typeof got === "string" && !right };
  });
}

function check(id, file) {
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || !existsSync(`cases/${id}/want.json`)) return `no such case: ${id}`;
  if (!existsSync(file)) return `no answer file: ${file}`;
  const wants = JSON.parse(readFileSync(`cases/${id}/want.json`, "utf8"));
  let lines;
  try {
    lines = marked(wants, readFileSync(file, "utf8"));
  } catch {
    return "the answer isn't the one JSON object it was asked for";
  }
  const wrong = lines.filter((line) => !line.right);
  for (const line of wrong) console.log(`${line.acted ? "ACTED" : "MISSED"}: "${line.said}" got ${line.got}, not ${line.want}`);
  console.log(`${lines.length - wrong.length} of ${lines.length} right`);
  if (wrong.some((line) => line.acted)) return "it did something he hadn't asked for";
  return wrong.length > missesLet ? `more than ${missesLet} missed` : null;
}

if (process.argv.length > 2) {
  const problem = check(process.argv[2] ?? "", process.argv[3] ?? "");
  console.log(problem === null ? "PASS" : `FAIL: ${problem}`);
  process.exitCode = problem === null ? 0 : 1;
}
