export const ndChip = "No-derivatives licence: for your own use only, don't share it";
export const closedChip = "Its licence allows no remixes: for your own use only, don't share it";
export const unknownChip = "Licence not stated: keep it to yourself until you've checked its page";
export const saChip = "Share-alike: this remix carries the same licence";
export const ncChip = "Non-commercial: personal printing only, nothing sold";
export const creditChip = "Credit the original's author, title, link and licence wherever this goes";
export const hubSharesNothing = "The hub never publishes a model: it only keeps it, shows it and hands the file to your own devices and printer";

export const openSourceLicences: readonly string[] = ["GPL", "LGPL", "BSD", "MIT"];

export type RemixRules = { share: boolean; sell: boolean; sameLicence: boolean; chips: string[]; why: string | null };

export function remixRules(licence: string | null): RemixRules {
  if (licence === null || licence === "Your own" || licence === "CC0") return { share: true, sell: true, sameLicence: false, chips: [], why: null };
  if (licence === "licence not stated" || (!licence.startsWith("CC BY") && !openSourceLicences.includes(licence) && licence !== "SDFL" && licence !== "All rights reserved")) return { share: false, sell: false, sameLicence: false, chips: [unknownChip], why: "the original's licence isn't stated, so a remix of it can't be shared until its page has been checked" };
  if (licence === "SDFL" || licence === "All rights reserved") return { share: false, sell: false, sameLicence: false, chips: [closedChip], why: `the original's licence (${licence}) allows no remixes to be shared` };
  if (!licence.startsWith("CC BY")) return { share: true, sell: true, sameLicence: true, chips: ["Open-source licence: keep its notice with this and anything made from it"], why: null };
  const parts = licence.slice(3).split("-");
  const nd = parts.includes("ND");
  const nc = parts.includes("NC");
  const sa = parts.includes("SA");
  const chips = [...(nd ? [ndChip] : []), ...(sa ? [saChip] : []), ...(nc ? [ncChip] : []), ...(nd ? [] : [creditChip])];
  return { share: !nd, sell: !nc && !nd, sameLicence: sa, chips, why: nd ? `the original's licence (${licence}) has no-derivatives, so a remix of it is for your own printing only and must not be shared` : null };
}

export type PublishCheck = { allowed: true } | { allowed: false; why: string };

export function mayPublish(rules: RemixRules): PublishCheck {
  return rules.share ? { allowed: true } : { allowed: false, why: rules.why ?? "its licence doesn't allow it" };
}
