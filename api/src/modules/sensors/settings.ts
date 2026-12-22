export const defaultEmptyMinutes = 20;
export const emptyMinutesRange = [5, 120] as const;
export const defaultColdBelow = 8;
export const coldBelowRange = [-10, 25] as const;

export type SensorRuleSettings = { wall?: { minutes: number }; doorLights?: true; windowPing?: { below: number } };
export type SensorSettings = { on: true } & SensorRuleSettings;
export const automationIds = ["wall", "doorLights", "windowPing"] as const;
export type AutomationId = (typeof automationIds)[number];
export type AutomationView = { id: AutomationId; name: string; on: boolean; setting: string; detail: string };

function whole(text: string, range: readonly [number, number]): number | null {
  if (!/^-?(?:0|[1-9]\d{0,2})$/.test(text)) return null;
  const value = Number(text);
  return value >= range[0] && value <= range[1] ? value : null;
}

export function readSensorRules(env: Record<string, string | undefined>, has: { sensors: boolean; wall: boolean; lights: boolean; place: boolean; topic: boolean }): { settings: SensorRuleSettings; notAllowed: string[] } {
  const notAllowed: string[] = [];
  const text = (name: string) => (env[name] ?? "").trim();
  const choice = (name: string): boolean => {
    const value = text(name);
    if (value === "" || value === "off") return false;
    if (value === "on") return true;
    notAllowed.push(`${name} (off or on)`);
    return false;
  };
  const wallOn = choice("SENSORS_WAKE_WALL");
  const doorOn = choice("SENSORS_DOOR_LIGHTS");
  const windowOn = choice("SENSORS_WINDOW_PING");
  const minutesText = text("SENSORS_EMPTY_MINUTES");
  const minutes = minutesText === "" ? defaultEmptyMinutes : whole(minutesText, emptyMinutesRange);
  if (minutes === null) notAllowed.push(`SENSORS_EMPTY_MINUTES (how many minutes with no movement before the room counts as empty, a whole number from ${emptyMinutesRange[0]} to ${emptyMinutesRange[1]}, like ${defaultEmptyMinutes})`);
  const belowText = text("SENSORS_COLD_BELOW");
  const below = belowText === "" ? defaultColdBelow : whole(belowText, coldBelowRange);
  if (below === null) notAllowed.push(`SENSORS_COLD_BELOW (cold is colder than this many degrees C outside, a whole number from ${coldBelowRange[0]} to ${coldBelowRange[1]}, like ${defaultColdBelow})`);
  if (wallOn && !(has.sensors && has.wall)) notAllowed.push("SENSORS_WAKE_WALL (on needs SENSORS=on and the wall, WALL_TOKEN, too)");
  if (doorOn && !(has.sensors && has.lights && has.place)) notAllowed.push("SENSORS_DOOR_LIGHTS (on needs SENSORS=on, LIGHTS=on and the forecast's place, FORECAST_LATITUDE and FORECAST_LONGITUDE, too, to know when it's dark)");
  if (windowOn && !(has.sensors && has.place && has.topic)) notAllowed.push("SENSORS_WINDOW_PING (on needs SENSORS=on, the forecast's place, FORECAST_LATITUDE and FORECAST_LONGITUDE, and NTFY_TOPIC too)");
  if (notAllowed.length > 0 || !has.sensors) return { settings: {}, notAllowed };
  return { settings: { ...(wallOn ? { wall: { minutes: minutes ?? defaultEmptyMinutes } } : {}), ...(doorOn ? { doorLights: true as const } : {}), ...(windowOn ? { windowPing: { below: below ?? defaultColdBelow } } : {}) }, notAllowed };
}

export function automationsView(settings: SensorRuleSettings | undefined, numbers: { minutes: number; below: number } = { minutes: defaultEmptyMinutes, below: defaultColdBelow }): AutomationView[] {
  const minutes = settings?.wall?.minutes ?? numbers.minutes;
  const below = settings?.windowPing?.below ?? numbers.below;
  return [
    { id: "wall", name: "Movement wakes the wall", on: settings?.wall !== undefined, setting: "SENSORS_WAKE_WALL", detail: `The wall rests once the room has been still for ${minutes} minutes` },
    { id: "doorLights", name: "The door lights the room after dark", on: settings?.doorLights === true, setting: "SENSORS_DOOR_LIGHTS", detail: "Only when the room's lights are all off, never in bedtime or away mode" },
    { id: "windowPing", name: "A ping when the window's open and it's cold", on: settings?.windowPing !== undefined, setting: "SENSORS_WINDOW_PING", detail: `Open for 10 minutes while it's colder than ${below}\u00b0C outside, once an opening` },
  ];
}
