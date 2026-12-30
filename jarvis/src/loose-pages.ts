const wallVerb = /^(?:(?:can|could|will|would) (?:you|we|i) |(?:i|we) (?:want|need) to |let us (?:have )?)?(?:show|see|put|get|give|bring|pull|open|watch)\b|\b(?:page|wall|screen)\b/;
const shown = "(?:show (?:me|us)(?: (?:it|that))?|let (?:me|us) (?:see|have a look)|(?:put|get) (?:it|that) (?:up|on (?:the )?(?:wall|screen)))";
const fronted = new RegExp(`^(?:(?:so|and|right|well) )*(how|what|where|which) (do|did|can|could|is|are|have) (.+?) (?:and )?${shown}$`);

function askedFirst(words: string): string[] {
  const found = fronted.exec(words);
  if (found === null) return [];
  const [, asks, verb, rest] = found;
  const who = /^(you|i|we|they|guests) (.+)$/.exec(rest);
  if (who !== null) return [`show me ${asks} ${who[1]} ${verb === "do" ? "" : `${verb} `}${who[2]}`];
  if (/^(?:is|are)$/.test(verb) && asks === "where") return [`show me where ${rest.replace(/ at$/, "")} ${verb}`, `show me ${rest.replace(/ at$/, "")}`];
  return asks === "what" && verb === "is" ? [`show me what is ${rest}`, `show me ${rest.replace(/^on /, "")}`] : [];
}

function shorter(words: string): string {
  const timed = words.replace(/^((?:keep|leave|hold) .*\bup) (?=(?:half an hour|an hour|\d{1,3} (?:minutes?|hours?))$)/, "$1 for ");
  if (!wallVerb.test(timed)) return timed;
  return timed
    .replace(/ (?:(?:would|will|could|can) you|as a whole)$/, "")
    .replace(/\b(every|all)( (?!.*\b(?:every|all)\b).+?) (?:that )?(?:there (?:is|are)|(?:you|we|i) have(?: got)?|going)$/, "$1$2")
    .replace(/\bevery single\b/, "every")
    .replace(/\b(?:all )?(?:the |of the )*(?:things|stuff) (?:that )?(?=(?:i|you|we) )/, "what ")
    .replace(/\b(what|how|where) (you|i|we) have (?:just |already )?(?!got\b|to\b)(?=[a-z]+(?:ed|nd|nt|ne|en|t)\b)/, "$1 $2 ")
    .replace(/\bhow you do your ([a-z]{3,}?)(?:ing|s)\b/, "how you $1")
    .replace(/\b(?:(?:the|that|a) )?(?:page|1|tab) (?:up )?(?:with|about|showing|that shows) (?=[a-z]+)/, "");
}

export function pageWays(words: string): string[] {
  const less = shorter(words);
  return [...new Set([...askedFirst(words).flatMap((one) => [one, shorter(one)]), less])].filter((one) => one !== words);
}

export function mendedWords(words: string, known: ReadonlySet<string>): string | null {
  if (!wallVerb.test(words)) return null;
  const all = words.split(" ");
  for (let at = 1; at < all.length; at++) {
    const both = `${all[at]}${all[at + 1] ?? ""}`;
    if (at + 1 < all.length && !known.has(all[at + 1]) && known.has(both) && /^(?:the|my|your|that)$/.test(all[at - 1])) return [...all.slice(0, at), both, ...all.slice(at + 2)].join(" ");
    for (let cut = 4; cut <= all[at].length - 4; cut++) if (!known.has(all[at]) && known.has(all[at].slice(0, cut)) && known.has(all[at].slice(cut))) return [...all.slice(0, at), all[at].slice(0, cut), all[at].slice(cut), ...all.slice(at + 1)].join(" ");
  }
  return null;
}
