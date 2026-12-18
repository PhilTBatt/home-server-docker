import { featureLabels, switchKeys, type Features, type SwitchFeature } from "../../config.js";
import { switchJobOf } from "../chores/chores.js";
import { flippingOf, type Flipping, type JarvisSwitchesView } from "../wall/switchboard.js";
import { howGroups } from "../wall/how.js";
import { choreSwitchesOn, noTapWhy, phoneTap, switchState } from "./flip.js";
import { hubSettings, isOn, jarvisNameOf, settingCategories, settingUnset, settingWord, type Seen } from "./registry.js";

export type SettingRow = { key: string; name: string; value: string; given: boolean; on: boolean; flip: string | null; say: string | null; tap: boolean; warning: string | null; why?: string };
export type SettingGroup = { id: string; name: string; about: string; on: number; rows: SettingRow[] };
export type SettingsPage = { flipping: Flipping; tapping: boolean; hub: { on: number; off: number; groups: SettingGroup[] }; jarvis: { on: number; off: number; ageMs: number; groups: SettingGroup[] } | null; jarvisSoon?: true };

export const jarvisOtherGroup = { id: "other", name: "Everything else of his", about: "Switches of his that aren't in a group yet" };

export function settingsPage(seen: Readonly<Record<string, Seen>>, features: Features, jarvis: JarvisSwitchesView | null, taps = false, soon = false): SettingsPage {
  const flipping = flippingOf(features);
  const tapping = taps && flipping === "on";
  const spoken = new Map<string, string>((Object.keys(switchKeys) as SwitchFeature[]).map((feature) => [switchKeys[feature], featureLabels[feature]]));
  const groups: SettingGroup[] = settingCategories.map((category) => {
    const rows = hubSettings
      .filter((entry) => entry.category === category.id)
      .map((entry) => {
        const { value, given } = seen[entry.key] ?? { value: settingUnset, given: false };
        const on = isOn({ value, given });
        const say = flipping === "on" && (on || choreSwitchesOn(entry.key)) ? (spoken.get(entry.key) ?? null) : null;
        const now = tapping ? switchState(entry.key, features, seen) : null;
        const tap = now === null ? null : phoneTap(entry.key, !now);
        const why = tapping ? noTapWhy(entry.key, features, seen) : null;
        return { key: entry.key, name: entry.name, value, given, on, flip: say === null ? null : switchJobOf(entry.key, !on), say, tap: tap?.allowed === true, warning: tap?.allowed === true ? tap.warning : null, ...(why === null ? {} : { why }) };
      });
    return { ...category, on: rows.filter((row) => row.on).length, rows };
  });
  const all = groups.flatMap((group) => group.rows);
  const hub = { on: all.filter((row) => row.on).length, off: all.filter((row) => !row.on).length, groups };
  if (jarvis === null) return { flipping, tapping, hub, jarvis: null, ...(soon ? { jarvisSoon: true as const } : {}) };
  const told = new Map(jarvis.switches);
  const placed = new Set<string>();
  const rowOf = (key: string): SettingRow => {
    const said = told.get(key);
    const value = said !== undefined && settingWord.test(said) ? said : settingUnset;
    const given = value !== settingUnset;
    return { key, name: jarvisNameOf(key), value, given, on: isOn({ value, given }), flip: null, say: null, tap: false, warning: null };
  };
  const his: SettingGroup[] = howGroups
    .map((group) => {
      const rows = group.switches.filter((key) => told.has(key)).map((key) => (placed.add(key), rowOf(key)));
      return { id: group.id, name: group.name, about: group.says, on: rows.filter((row) => row.on).length, rows };
    })
    .filter((group) => group.rows.length > 0);
  const rest = jarvis.switches.filter(([key]) => !placed.has(key)).map(([key]) => rowOf(key));
  if (rest.length > 0) his.push({ ...jarvisOtherGroup, on: rest.filter((row) => row.on).length, rows: rest });
  const hisRows = his.flatMap((group) => group.rows);
  return { flipping, tapping, hub, jarvis: { on: hisRows.filter((row) => row.on).length, off: hisRows.filter((row) => !row.on).length, ageMs: jarvis.ageMs, groups: his } };
}
