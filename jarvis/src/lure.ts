import { hiddenCharacters } from "./look-up.js";

export function lureText(text: string): string {
  return text.normalize("NFKC").replace(new RegExp(hiddenCharacters.source, "gu"), "").replace(/[\u3002\uff0e\uff61]/g, ".").replace(/\.\p{M}+/gu, ".");
}

export function looksLikeAddress(text: string): boolean {
  const plain = lureText(text);
  return /https?:|www\./i.test(plain) || /(?<![\p{N}.])\p{N}{1,3}(?:\.\p{N}{1,3}){3}(?![\p{N}])/u.test(plain) || /[\p{L}\p{N}-]\.(?:xn--[\p{L}\p{N}-]+|\p{L}{2,})(?![\p{L}\p{N}])/u.test(plain);
}
