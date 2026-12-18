export const unseenCharacters = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]+/gu;
export const lineBreaks = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;

const wholeCharacters = new Intl.Segmenter("en-GB", { granularity: "grapheme" });

export function cutUnits(text: string, most: number): string {
  if (text.length <= most) return text;
  const last = text.charCodeAt(most - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? most - 1 : most);
}

export function cutWhole(text: string, most: number): string {
  if (text.length <= most) return text;
  let end = 0;
  for (const { index, segment } of wholeCharacters.segment(text)) {
    if (index + segment.length > most) break;
    end = index + segment.length;
  }
  return end > 0 ? text.slice(0, end) : cutUnits(text, most);
}
