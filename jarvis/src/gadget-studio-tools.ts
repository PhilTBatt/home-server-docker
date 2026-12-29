export const gadgetStudioNoYesTools = ["start_gadget"];
export const gadgetPartWords: Readonly<Record<string, string>> = { keypad: "a keypad", oled: "a small screen", dial: "a dial", dialtwo: "a second dial", air: "an air sensor", light: "a light sensor", door: "a door contact", wheels: "two motors with wheels", phone: "a phone holder" };
export const gadgetOdd = "start a gadget in the Gadget studio with details the hub won't accept";

const namePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_-]{0,39}$/;

export function startGadgetText(input: unknown): string {
  const { name, parts, first } = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  if (typeof name !== "string" || !namePattern.test(name) || !Array.isArray(parts) || parts.length === 0 || (first !== undefined && first !== "vcc" && first !== "gnd")) return gadgetOdd;
  const words = parts.map((one) => (typeof one === "string" && Object.hasOwn(gadgetPartWords, one) ? gadgetPartWords[one] : undefined));
  if (words.some((one) => one === undefined)) return gadgetOdd;
  return `start a gadget called ${name} in the Gadget studio, with ${words.length < 2 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`}${first === undefined ? "" : `, wired for a screen whose first pin says ${first.toUpperCase()}`}`;
}
