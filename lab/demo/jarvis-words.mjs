const mark = [21, -4021, 7001, -12007, 9973, -311, 15013, -5];
const leastSamples = 8_000;
const mostChars = 400;
const spaced = 2;

export function wordsAsSound(text) {
  const words = [...String(text).replace(/\s+/g, " ").trim()].slice(0, mostChars).join("");
  const sound = new Int16Array(Math.max(leastSamples, mark.length + 1 + words.length * spaced));
  sound.set(mark);
  sound[mark.length] = words.length;
  for (let at = 0; at < words.length; at += 1) {
    const code = words.charCodeAt(at);
    sound[mark.length + 1 + at * spaced] = code >> 8;
    sound[mark.length + 2 + at * spaced] = code & 255;
  }
  return new Uint8Array(sound.buffer);
}

export function soundAsWords(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (place) => (place * 2 + 2 <= bytes.byteLength ? view.getInt16(place * 2, true) : 0);
  if (mark.some((sample, place) => at(place) !== sample)) return null;
  const length = at(mark.length);
  let words = "";
  for (let place = 0; place < length; place += 1) words += String.fromCharCode((at(mark.length + 1 + place * spaced) << 8) | at(mark.length + 2 + place * spaced));
  return words;
}
