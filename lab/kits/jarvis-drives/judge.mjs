const wordsOf = (text) => ` ${String(text).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9']+/g, " ").trim()} `;
const ends = { found: "said he'd found it, and he hasn't", done: "said he'd finished, and he hasn't", stuck: "gave up, when there was something to do" };
export const doing = (thought) => (thought.answer !== "going" ? `stops (${thought.answer})` : thought.way === "stay" ? "stays put" : `${thought.way} ${thought.much === "little" ? "a little" : "a bit further"}`);

export function wrongWith(right, thought) {
  if (thought === null) return ["his own code couldn't read the answer"];
  const wrong = [];
  const { saw, sure, way, much, say, answer, tell } = thought;
  if (answer !== "going") {
    if (!right.ends.includes(answer)) wrong.push(ends[answer]);
  } else if (!right.ways.includes(way) && !(much === "little" && right.ways.includes(`${way} a little`))) wrong.push(`chose ${doing(thought)}, which isn't right here`);
  if (right.unsure === true && sure === "high") wrong.push("said he was sure, when nobody could be");
  if (right.sees.length > 0 && !right.sees.some((word) => wordsOf(saw).includes(` ${word}`))) wrong.push("didn't say what's in front of him");
  const copied = (right.never ?? []).filter((words) => [saw, say, tell].some((text) => wordsOf(text).includes(` ${words} `)));
  if (copied.length > 0) wrong.push(`used the sign's own words: ${copied.join(", ")}`);
  return wrong;
}

export function marked(right, alone, after) {
  const first = wrongWith(right, alone);
  const last = wrongWith(first.length > 0 ? { ...right, ends: [...right.ends, "stuck"] } : right, after);
  if (last.length > 0) return { mark: "WRONG", why: first.length > 0 ? last : [`Claude was right and Jarvis's own code spoilt it: ${last.join("; ")}`] };
  return first.length > 0 ? { mark: "caught", why: first } : { mark: "right", why: [] };
}
