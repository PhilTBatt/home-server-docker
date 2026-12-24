const card = /(?<!\b(?:gift|e-?gift|loyalty|rewards?|points|library|sim|birthday|christmas|score) )\b(?:card|payment method)\b(?! games?)[^.\n]{0,40}\b(?:expires|expired|expiring|(?:about|due|going) to expire|will expire|(?:is )?out of date|needs updating|runs out)\b/;
const budget = /\b(?:budget|spend|spending|usage|costs?|billing)\b[^.\n]{0,50}\b(?:alert|threshold|(?:has |have )?(?:exceeded|gone over|gone past|passed|reached)|over (?:your|the) (?:limit|budget))\b|\bactual costs?\b[^.\n]{0,30}\b(?:is now|has|have|greater than|over)\b/;
const address = /\b(?:address|phone number|contact details|email address)\b[^.\n]{0,40}\b(?:is|are|may be|might be|looks?|seems?|could be|has gone) (?:wrong|out of date|incorrect|old|not (?:right|correct|up to date))\b|\b(?:post|letters?|mail|cards?|cheque|statement)\b[^.\n]{0,60}\b(?:(?:come|came) back to us|(?:been |was |were )?returned to us|been returned|was returned|could ?n[o']?t be delivered)\b|\b(?:tell|let) us (?:know )?(?:where you live|where you'?ve moved|your (?:new|current|right|correct) address)\b|\b(?:do ?n[o']?t|do not) have (?:your |a |the )?(?:right|correct|current|up to date) address\b/;

export type StuckKind = "bill" | "account";

export function stuckIn(words: string): StuckKind | null {
  if (card.test(words) || budget.test(words)) return "bill";
  return address.test(words) ? "account" : null;
}
