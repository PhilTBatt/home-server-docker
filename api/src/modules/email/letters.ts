import { unseenCharacters } from "../../unseen.js";

const lookalikes: Record<string, string> = {
  "\u0430": "a", "\u0435": "e", "\u043e": "o", "\u0440": "p", "\u0441": "c", "\u0443": "y", "\u0445": "x", "\u0456": "i", "\u0458": "j", "\u04bb": "h", "\u0455": "s", "\u0501": "d", "\u051b": "q", "\u051d": "w", "\u043a": "k", "\u043c": "m", "\u0442": "t", "\u0432": "b", "\u043d": "h", "\u0433": "r", "\u04cf": "l", "\u0406": "i",
  "\u03b1": "a", "\u03b5": "e", "\u03bf": "o", "\u03c1": "p", "\u03c5": "u", "\u03bd": "v", "\u03b9": "i", "\u03ba": "k", "\u03c4": "t", "\u03c7": "x", "\u03b7": "n", "\u03b2": "b", "\u03c9": "w", "\u03b3": "y",
  "\u0131": "i", "\u0142": "l", "\u00f8": "o", "\u0111": "d", "\u0127": "h", "\u0261": "g", "\u0251": "a", "\u0254": "c", "\u029f": "l", "\u1d00": "a", "\u0299": "b", "\u1d04": "c", "\u1d05": "d", "\u1d07": "e", "\u0262": "g", "\u029c": "h", "\u026a": "i", "\u1d0a": "j", "\u1d0b": "k", "\u1d0d": "m", "\u0274": "n", "\u1d0f": "o", "\u1d18": "p", "\u0280": "r", "\u1d1b": "t", "\u1d1c": "u", "\u1d20": "v", "\u1d21": "w", "\u028f": "y", "\u1d22": "z", "\u2044": "/", "\u00df": "ss",
  "\u0585": "o", "\u057d": "u", "\u0578": "n", "\u0570": "h", "\u0581": "g",
};

export function plainLetters(text: string): string {
  const bare = text.replace(unseenCharacters, (found) => (/[\n\u2028\u2029]/.test(found) ? "\n" : /[\t\r\v\f\u0085]/.test(found) ? " " : "")).normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();
  return /^[\x00-\x7f]*$/.test(bare) ? bare : bare.replace(/[^\x00-\x7f]/gu, (char) => lookalikes[char] ?? char).replace(/[\u2018\u2019\u201b\u02bc]/g, "'").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u201c\u201d]/g, '"');
}

export function shapes(text: string): string {
  return plainLetters(text).replace(/rn/g, "m").replace(/vv/g, "w").replace(/[i1|!]/g, "l").replace(/0/g, "o").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/8/g, "b");
}

export function mixesAlphabets(text: string): boolean {
  return text.split(/[.\s-]+/).some((word) => {
    const found = [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u, /\p{Script=Armenian}/u].filter((alphabet) => alphabet.test(word));
    return found.length > 1;
  });
}

export function nearly(one: string, two: string): boolean {
  if (one === two || Math.abs(one.length - two.length) > 1) return one === two;
  let start = 0;
  while (start < one.length && start < two.length && one[start] === two[start]) start += 1;
  let ends = 0;
  while (ends < one.length - start && ends < two.length - start && one[one.length - 1 - ends] === two[two.length - 1 - ends]) ends += 1;
  const left = one.slice(start, one.length - ends);
  const right = two.slice(start, two.length - ends);
  return Math.max(left.length, right.length) <= 1 || (left.length === 2 && right.length === 2 && left[0] === right[1] && left[1] === right[0]);
}
