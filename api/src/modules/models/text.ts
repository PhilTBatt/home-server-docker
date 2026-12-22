import { cutWhole, unseenCharacters } from "../../unseen.js";

export const modelTextAsked = 4000;
export const modelTitleMost = 80;
export const modelAuthorMost = 40;
export const modelAboutMost = 400;
export const modelQueryMost = 80;
export const licenceNotStated = "licence not stated";

export function modelText(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const flat = value.slice(0, modelTextAsked).replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const cut = cutWhole(flat, most).trim();
  return cut === "" ? null : cut;
}

export function modelTitle(value: unknown): string | null {
  return modelText(value, modelTitleMost);
}

export function modelQuery(value: unknown): string | null {
  if (typeof value !== "string" || value.length > modelTextAsked) return null;
  return modelText(value, modelQueryMost);
}

export function modelCount(value: unknown): number | null {
  const number = typeof value === "string" && /^\d{1,12}$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number >= 0 && number <= 999_999_999_999 ? number : null;
}

export function modelAmount(value: unknown, most: number): number | null {
  const number = typeof value === "string" && /^\d{1,7}(\.\d{1,6})?$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && number > 0 && number <= most ? number : null;
}

export function modelNumberId(value: unknown): string | null {
  const text = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
  return typeof text === "string" && /^[1-9]\d{0,11}$/.test(text) ? text : null;
}

export function licenceChip(...said: unknown[]): string {
  const text = said
    .filter((one): one is string => typeof one === "string")
    .map((one) => one.slice(0, 200).toLowerCase())
    .join(" ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (text === "") return licenceNotStated;
  if (/\bcc ?0\b|\bcc zero\b|public domain/.test(text)) return "CC0";
  if (/\blgpl\b|lesser general public/.test(text)) return "LGPL";
  if (/\bgpl\b|gnu general public|\bgnu gpl\b/.test(text)) return "GPL";
  if (/\bbsd\b/.test(text)) return "BSD";
  if (/\bmit\b/.test(text)) return "MIT";
  if (/standard digital file|\bsdfl\b/.test(text)) return "SDFL";
  if (/all rights reserved/.test(text)) return "All rights reserved";
  if (/creative commons|\bcc\b|attribution|\bby\b/.test(text)) {
    const parts = ["BY"];
    if (/non ?commercial|\bnc\b/.test(text)) parts.push("NC");
    if (/no ?deriv|\bnd\b/.test(text)) parts.push("ND");
    if (/share ?alike|\bsa\b/.test(text)) parts.push("SA");
    return `CC ${parts.join("-")}`;
  }
  return licenceNotStated;
}

export const openSourceChips: readonly string[] = ["GPL", "LGPL", "BSD", "MIT"];

export function licenceMeans(chip: string): string | null {
  if (chip === licenceNotStated) return "The source didn't say which licence it has, so check its page before sharing a print or a remix.";
  if (chip === "CC0") return "Free to use any way you like.";
  if (chip === "SDFL" || chip === "All rights reserved") return "For printing yourself only: no sharing the file, no remixes, no selling.";
  if (openSourceChips.includes(chip)) return "An open-source licence: keep its notice with the files and with anything made from them.";
  if (!chip.startsWith("CC BY")) return "The hub doesn't know this model's licence, so check its page before sharing a print or a remix.";
  const says = ["Credit the author with the title, the link and the licence."];
  if (chip.includes("NC")) says.push("Personal printing only, nothing sold.");
  if (chip.includes("ND")) says.push("A remix must not be shared.");
  if (chip.includes("SA")) says.push("A remix carries the same licence.");
  return says.join(" ");
}
