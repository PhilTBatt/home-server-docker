import type { Why } from "./types.js";

export const whyWords: Readonly<Record<Why, string>> = {
  unseen: "I couldn't see any of the lights. Point the camera at the lit part, make the room a bit dimmer, and check the screen's bright.",
  few: "I only saw a few of the lights, not enough to line up. Move the camera back so it sees more of the lit part, then try again.",
  uneven: "The lights didn't land where one flat surface would put them. Something moved, or something tall is in the way. Keep the phone still and try again.",
  "off-board": "The light doesn't reach enough of the board, or I can't see it land near the corners. Slide the board further into the lit part, then try again.",
  "not-lit": "I couldn't see that light land. Move your hand out of the way, or make the room a bit dimmer.",
  stopped: "The screen or the camera stopped part way. Check both are still open, then try again.",
};
