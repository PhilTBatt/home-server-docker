import type { Hint } from "./guide.js";
import { paper } from "./mat.js";
import type { PointWhy } from "./point.js";
import type { Step, Why } from "./scan.js";

export const startWords = "Print the mat and lay it flat in good light. Stand the thing, up to 7 cm tall, in the middle of it, then go round it with the camera. Pictures take themselves.";
export const printWords = "Print it on A4 at 100%, not “fit to page”.";
export const stillWords = "Camera on a stand? Keep it still and turn the mat instead.";
export const privateWords = "The pictures never leave this device.";
export const moveWords = "Once it's started, don't move the thing on the mat.";
export const lineWords = "Measure the line under the mat: it should be 200 mm";
export const lineBadWords = "That doesn't look right. Measure the long line under the mat in mm: it should be close to 200.";
export const hiddenWords = "The camera went off because this page went out of view.";
export const lostWords = "The camera stopped: another app took it, or it was unplugged.";
export const idleWords = "Nothing happened for 20 minutes, so the camera went off.";
export const brokeWords = "The part that does the sums stopped, so the pictures are gone. This device may be short of memory: close other tabs, then start again.";
export const makeBrokeWords = "Making it stopped part way. This device may be short of memory: close other tabs, then try again.";
export const no3dWords = "This screen can't draw 3D, but you can still save the model.";
export const unsavedWords = "This clears the pictures and the model.";

export const hints: Readonly<Record<Hint, string>> = {
  mat: "I can't see the mat",
  inside: "Get the whole mat in the picture",
  closer: "Move closer",
  back: "Move back a little",
  up: "Go a bit higher",
  still: "Hold it still",
  round: "Carry on round",
  half: "Turn half way round",
  lower: "Go lower",
  higher: "Go higher",
  above: "Hold it straight above",
  done: "That's everywhere. Tap Make it",
};

export const steps: Readonly<Record<Step, string>> = {
  places: "Working out where each picture was taken",
  outline: "Finding the thing's outline",
  shape: "Carving the shape",
  tops: "Measuring the tops",
  skin: "Colouring it in",
};

export const whys: Readonly<Record<Why, string>> = {
  few: "There weren't enough good pictures. Take some more from round it.",
  mat: "The mat couldn't be seen in enough of the pictures. Take some more with the whole mat showing.",
  nothing: "Nothing was found standing on the mat. Stand the thing in the middle, then start again.",
  big: "It's bigger than the mat, so it can't be measured. Try something that fits inside the ring of squares.",
  tall: "It came out over 7 cm tall, and above that the mat can't measure it properly. Try it lying down, or something lower.",
};

export const plenty = 30;

export function countWords(taken: number, enough: number): string {
  const pictures = `${taken} ${taken === 1 ? "picture" : "pictures"}`;
  if (taken < enough) return `${pictures}. ${enough - taken} more to make it.`;
  return taken < plenty ? `${pictures}. You can make it now, but it comes out much better from ${plenty}.` : `${pictures}. That's plenty.`;
}

export function sizeWords({ wide, deep, high }: { wide: number; deep: number; high: number }): string {
  const mm = (value: number): string => String(Math.round(value * 10) / 10);
  return `${mm(wide)} wide, ${mm(deep)} deep, ${mm(high)} mm high`;
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function nameAt(now: Date): string {
  const two = (value: number): string => String(value).padStart(2, "0");
  return `Scan ${now.getDate()} ${months[now.getMonth()]} ${two(now.getHours())}:${two(now.getMinutes())}`;
}

export function readLine(text: string): number | null {
  const plain = text.trim().replace(/\s*mm$/i, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(plain)) return null;
  const line = Number(plain);
  return line >= paper.shortest && line <= paper.longest ? line : null;
}

export const lightStartWords = "Open Bench light on the projector and pick This is the light. Stand this phone where it sees the whole mat, and leave the thing where it was when you scanned it.";
export const lightStillWords = "Keep the phone still while the dots flash. You can pick it up after.";
export const tapWords = "Tap the model and the light goes there.";
export const lightIdleWords = "Nothing happened for 20 minutes, so the light went off. Line it up again to use it.";
export const noLightThereWords = "The light doesn't reach that far. Tap somewhere nearer the middle.";
export const behindLightWords = "That spot's in the light's shadow. Tap a side that faces the light.";
export const movedLightWords = "Line it up again if the mat, the thing or the light moves.";

export const lightWhys: Readonly<Record<PointWhy, string>> = {
  mat: "I can't see the mat from here. Move the phone so the whole mat's in the picture, then try again.",
  unseen: "I couldn't see any of the lights. Point the projector at the mat and make the room a bit dimmer.",
  few: "I only saw a few of the lights. Move the projector so it covers the whole mat, or make the room a bit dimmer.",
  uneven: "The lights didn't land where the model says they should. Something moved, so keep it all still and try again. If the thing has moved since the scan, scan it again.",
  shape: "I need three flat, level spots on top of the thing to check the light against, and I couldn't find them on this one.",
  stopped: "The screen or the camera stopped part way. Check both are still open, then try again.",
};

export const landWords = (off: number): string => `In the last check it landed about ${Math.max(1, Math.round(off))} mm out.`;
