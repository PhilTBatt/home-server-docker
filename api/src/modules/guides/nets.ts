import { picoPins, stripOf, type Circuit, type Hole, type Kind, type Part } from "../circuits/model.js";

export type Role = "plus" | "minus" | "pin" | "none";
export type Net = { role: Role; legs: { part: Part; leg: number }[]; gpio: string | null };
export type Nets = { of(hole: Hole): Net; same(one: Hole, other: Hole): boolean };

export const sources: readonly Kind[] = ["battery", "supply"];
const resistances: readonly Kind[] = ["resistor", "pot", "ldr"];
const links: readonly Kind[] = ["button", "switch", "reed"];

export function netsOf(circuit: Circuit): Nets {
  const parent = new Map<string, string>();
  const find = (strip: string): string => {
    let at = strip;
    while (parent.get(at) !== undefined && parent.get(at) !== at) at = parent.get(at) as string;
    return at;
  };
  for (const wire of circuit.wires) {
    const from = find(stripOf(wire.from));
    const to = find(stripOf(wire.to));
    if (from !== to) parent.set(from, to);
  }
  const nets = new Map<string, Net>();
  const netAt = (strip: string): Net => {
    const root = find(strip);
    const known = nets.get(root);
    if (known !== undefined) return known;
    const made: Net = { role: "none", legs: [], gpio: null };
    nets.set(root, made);
    return made;
  };
  for (const part of circuit.parts) {
    part.at.forEach((hole, leg) => {
      const net = netAt(stripOf(hole));
      net.legs.push({ part, leg });
      const pin = part.kind === "pico" ? picoPins[leg] : undefined;
      if (sources.includes(part.kind)) net.role = leg === 1 ? "minus" : net.role === "minus" ? "minus" : "plus";
      else if (pin?.role === "gnd") net.role = "minus";
      else if (pin?.name === "VBUS" || pin?.name === "3V3(OUT)" || pin?.name === "VSYS") net.role = net.role === "minus" ? "minus" : "plus";
      else if (pin?.gpio !== undefined && pin.gpio !== null) {
        net.gpio ??= pin.name;
        if (net.role === "none") net.role = "pin";
      }
    });
  }
  return { of: (hole) => netAt(stripOf(hole)), same: (one, other) => find(stripOf(one)) === find(stripOf(other)) };
}

function rolesPast(nets: Nets, from: Net, tap: Net, through: readonly Kind[]): Set<Role> {
  const seen = new Set<Net>([tap, from]);
  const next: Net[] = [from];
  const found = new Set<Role>();
  for (let net = next.pop(); net !== undefined; net = next.pop()) {
    if (net.role === "plus" || net.role === "minus") {
      found.add(net.role);
      continue;
    }
    for (const { part } of net.legs) {
      if (!resistances.includes(part.kind) && !through.includes(part.kind)) continue;
      for (const other of part.at.map(nets.of)) {
        if (seen.has(other)) continue;
        seen.add(other);
        next.push(other);
      }
    }
  }
  return found;
}

export function dividerOf(nets: Nets, part: Part): { tap: Hole; other: Part } | null {
  for (const [end, tap] of part.at.entries()) {
    const net = nets.of(tap);
    const far = nets.of(part.at[1 - end] as Hole);
    if (net.role === "plus" || net.role === "minus" || far === net) continue;
    const through = net.gpio === null ? links : links.filter((kind) => kind !== "button");
    const own = rolesPast(nets, far, net, through);
    for (const one of net.legs) {
      if (one.part.id === part.id || !resistances.includes(one.part.kind)) continue;
      const past = one.part.at.map(nets.of).filter((other) => other !== net).flatMap((other) => [...rolesPast(nets, other, net, through)]);
      if ((own.has("plus") && past.includes("minus")) || (own.has("minus") && past.includes("plus"))) return { tap, other: one.part };
    }
  }
  return null;
}

export function linked(nets: Nets, one: Hole, other: Hole, through: readonly Kind[] = links): boolean {
  const [from, to] = [nets.of(one), nets.of(other)];
  const seen = new Set<Net>([from]);
  for (const net of seen) for (const { part } of net.legs) if (through.includes(part.kind)) for (const hole of part.at) seen.add(nets.of(hole));
  return seen.has(to);
}
