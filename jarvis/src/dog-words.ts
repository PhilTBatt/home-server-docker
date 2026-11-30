export type DogThing = "fed" | "walked";
export type DogWord = { what: DogThing; asked: boolean };

const doers = "(?:i|i've|i have|we|we've|we have|someone's|someone has|somebody's|somebody has)";
const askers = "(?:anyone|anybody|someone|somebody|you|we|i)";
const meals = "(?:breakfast|dinner|tea|food|their food)";
const soFar = "(?: yet| today| this morning| this evening| tonight)?";

const fedSaid = new RegExp(`^(?:${doers} (?:just |already )?fed the dogs|(?:the )?dogs (?:have been|have just been|have already been|are|were) fed|(?:the )?dogs fed|(?:the )?dogs have (?:just )?(?:eaten|had their ${meals}))$`);
const walkedSaid = new RegExp(`^(?:${doers} (?:just |already )?(?:walked the dogs|(?:taken|took) the dogs (?:out(?: for a walk)?|for a walk))|(?:the )?dogs (?:have been|have just been|have already been|were) (?:walked|out for a walk)|(?:the )?dogs walked)$`);
const fedAsked = new RegExp(`^(?:(?:has|have) ${askers} fed the dogs${soFar}|did ${askers} feed the dogs${soFar}|(?:have|were|are) the dogs (?:been )?fed${soFar}|have the dogs (?:eaten|had their ${meals})${soFar}|when were the dogs (?:last )?fed|when did the dogs (?:last )?eat|when did ${askers} (?:last )?feed the dogs)$`);
const walkedAsked = new RegExp(`^(?:(?:has|have) ${askers} walked the dogs${soFar}|(?:has|have) ${askers} taken the dogs out${soFar}|did ${askers} walk the dogs${soFar}|did ${askers} take the dogs out${soFar}|(?:have|were) the dogs (?:been )?(?:walked|out)${soFar}|have the dogs had (?:a|their) walk${soFar}|when were the dogs (?:last )?walked|when did the dogs (?:last )?go out|when did ${askers} (?:last )?walk the dogs)$`);

export function dogWordFor(request: string, questioned: boolean): DogWord | null {
  if (fedAsked.test(request)) return { what: "fed", asked: true };
  if (walkedAsked.test(request)) return { what: "walked", asked: true };
  if (questioned) return null;
  if (fedSaid.test(request)) return { what: "fed", asked: false };
  if (walkedSaid.test(request)) return { what: "walked", asked: false };
  return null;
}
