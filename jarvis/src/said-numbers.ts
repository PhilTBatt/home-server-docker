const small = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const steps: readonly [number, string][] = [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1000, "thousand"]];
const ordinals: Readonly<Record<string, string>> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };
const parts: Readonly<Record<number, readonly [string, string]>> = { 2: ["half", "halves"], 3: ["third", "thirds"], 4: ["quarter", "quarters"], 5: ["fifth", "fifths"], 6: ["sixth", "sixths"], 8: ["eighth", "eighths"], 10: ["tenth", "tenths"], 16: ["sixteenth", "sixteenths"] };

export const mostCounted = 999_999_999_999_999;

function underHundred(n: number): string {
  if (n < 20) return small[n];
  return n % 10 === 0 ? tens[n / 10] : `${tens[Math.floor(n / 10)]}-${small[n % 10]}`;
}

function underThousand(n: number): string {
  if (n < 100) return underHundred(n);
  const rest = n % 100;
  return `${small[Math.floor(n / 100)]} hundred${rest === 0 ? "" : ` and ${underHundred(rest)}`}`;
}

export function cardinal(n: number): string {
  if (n < 1000) return underThousand(n);
  const said: string[] = [];
  let rest = n;
  for (const [size, name] of steps) {
    if (rest < size) continue;
    said.push(`${underThousand(Math.floor(rest / size))} ${name}`);
    rest %= size;
  }
  if (rest === 0) return said.join(" ");
  return `${said.join(" ")} ${rest < 100 ? "and " : ""}${underThousand(rest)}`;
}

export function ordinal(n: number): string {
  const said = cardinal(n);
  const at = Math.max(said.lastIndexOf(" "), said.lastIndexOf("-")) + 1;
  const last = said.slice(at);
  return said.slice(0, at) + (ordinals[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : last.endsWith("t") ? `${last}h` : `${last}th`));
}

export function singly(digits: string): string {
  return [...digits.replace(/\D/g, "")].map((digit) => (digit === "0" ? "oh" : small[Number(digit)])).join(" ");
}

export function inGroups(digits: string): string {
  const plain = digits.replace(/\D/g, "");
  const groups: string[] = [];
  let at = 0;
  if (plain.length === 11 && plain.startsWith("0")) groups.push(plain.slice(0, (at = 5)));
  while (plain.length - at > 4) groups.push(plain.slice(at, (at += 3)));
  groups.push(plain.slice(at));
  return groups.filter((group) => group !== "").map(singly).join(", ");
}

export function withOh(two: string): string {
  return two.startsWith("0") ? singly(two) : cardinal(Number(two));
}

export function inPairs(digits: string): string {
  const n = Number(digits);
  if (digits.startsWith("0")) return digits.length === 2 ? singly(digits) : inGroups(digits);
  if (digits.length < 3) return cardinal(n);
  if (digits.length > 4) return singly(digits);
  if (n % 1000 === 0) return cardinal(n);
  const [front, back] = [digits.slice(0, -2), digits.slice(-2)];
  return back === "00" ? `${cardinal(Number(front))} hundred` : `${cardinal(Number(front))} ${withOh(back)}`;
}

export function asCode(digits: string): string {
  return digits.length < 3 ? withOh(digits) : digits.length === 3 && /^[1-9]00$/.test(digits) ? cardinal(Number(digits)) : singly(digits);
}

export function yearSaid(digits: string): string {
  const n = Number(digits);
  if (n >= 2000 && n < 2010) return cardinal(n);
  return digits.endsWith("00") ? `${cardinal(n / 100)} hundred` : `${cardinal(Math.floor(n / 100))} ${withOh(digits.slice(2))}`;
}

export function numberSaid(written: string): string {
  const plain = written.replace(/,/g, "");
  const [whole, after] = plain.split(".");
  if (after !== undefined) return `${whole === "" ? "" : `${Number(whole) === 0 ? "nought" : cardinal(Number(whole))} `}point ${singly(after)}`;
  if (whole.length > 1 && whole.startsWith("0")) return inGroups(whole);
  if (whole.length > 15 || (whole.length > 6 && !written.includes(",") && !whole.endsWith("000"))) return inGroups(whole);
  return cardinal(Number(whole));
}

export function partSaid(top: number, bottom: number): string | null {
  const names = parts[bottom];
  if (names === undefined || top < 1 || top >= bottom || (top > 1 && (bottom === 5 || bottom === 6 || bottom === 10))) return null;
  return top === 1 ? `${bottom === 8 ? "an" : "a"} ${names[0]}` : `${cardinal(top)} ${names[1]}`;
}
