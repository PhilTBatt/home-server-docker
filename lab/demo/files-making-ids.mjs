export function idOf(words, long = 8) {
  let out = "";
  for (let part = 0; out.length < long; part += 1) {
    let value = 0x811c9dc5 ^ part;
    for (const one of words) value = Math.imul(value ^ one.codePointAt(0), 0x01000193) >>> 0;
    out += value.toString(16).padStart(8, "0");
  }
  return out.slice(0, long);
}
