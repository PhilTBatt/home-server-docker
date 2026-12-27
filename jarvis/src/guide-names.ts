export const starterNames: readonly string[] = ["one led", "two leds one switch", "light up button", "dimmer", "charge a capacitor", "transistor switch", "pico blink", "button and led", "fading led", "rainbow strip", "tilt sensor", "night light", "weather sensor", "light meter", "small screen", "dial", "joystick", "keypad", "lcd screen", "servo sweep", "distance sensor", "room box", "room sensor board", "filament box board", "door board", "window board", "doorway board"];

const building = /^(?:let's build|lets build|let us build|help me build|walk me through building|walk me through|take me through building|take me through) (?:the |my |a |an )?(.+)$/;
const circuitName = /^((?:[a-z0-9]+ ){0,5}[a-z0-9]+) circuit$/;
const pointing = /^(?:(?:this|that|these|those|it|its|up|on|in|into|out|some|any|another|your|our|his|her|their)\b.*|open|same|other|whole|next|last|new|first|current|studio|simple|short|real|printed|electrical|electric)$/;

export function circuitNamed(request: string): string | null {
  const wanted = building.exec(request)?.[1] ?? null;
  if (wanted === null) return null;
  const name = wanted.replace(/ (?:for real|on the breadboard|on a breadboard)$/, "");
  const own = name.replace(/ (?:circuit|starter)$/, "");
  if (starterNames.includes(own)) return own;
  const circuit = circuitName.exec(name)?.[1] ?? null;
  return circuit === null || pointing.test(circuit) ? null : circuit;
}
