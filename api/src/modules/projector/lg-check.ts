import net from "node:net";
import { lgConnect, lgPort, type LgConnect, type SocketMiss } from "./lg-socket.js";
import { greet, openLgTalk } from "./lg-talk.js";
import type { Tv } from "./tvs.js";

export const oldPort = 3000;
export const portMs = 4_000;
export const talkMs = 4_000;
export const pairPollMs = 1_000;
export const mostPairPolls = 160;

export type PortSays = "open" | "shut" | "silent";
export type HubSays = { status: number; body: Record<string, unknown> } | null;
export type CheckParts = {
  tvs: readonly Tv[] | null;
  asked: string;
  say: (line: string) => void;
  port: (host: string, port: number) => Promise<PortSays>;
  hello: (host: string) => Promise<{ ok: true; version: string | null } | { ok: false; why: SocketMiss }>;
  hub: (method: "GET" | "POST", path: string) => Promise<HubSays>;
  pause: (ms: number) => Promise<void>;
};

type Seen = { paired: boolean; busy: string | null; problem: string | null; wakes: boolean };

export function askPort(host: string, port: number, ms = portMs): Promise<PortSays> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (says: PortSays) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(says);
    };
    const timer = setTimeout(() => done("silent"), ms);
    socket.on("connect", () => done("open"));
    socket.on("error", (error) => done((error as NodeJS.ErrnoException).code === "ECONNREFUSED" ? "shut" : "silent"));
  });
}

export async function askHello(host: string, connect: LgConnect = lgConnect): Promise<{ ok: true; version: string | null } | { ok: false; why: SocketMiss }> {
  const opened = await openLgTalk({ host, pin: null, waitMs: talkMs, connect });
  if (!opened.ok) return opened;
  const hello = await greet(opened.talk, () => 2_000);
  opened.talk.close();
  if (hello === null) return { ok: false, why: "odd" };
  const version = [hello.payload.deviceOSReleaseVersion, hello.payload.deviceOSVersion].find((one) => typeof one === "string" && /^\d{1,3}(?:\.\d{1,3}){1,3}$/.test(one));
  return { ok: true, version: typeof version === "string" ? version : null };
}

export function askHub(token: string, base = "http://127.0.0.1:3000"): CheckParts["hub"] {
  return async (method, path) => {
    try {
      const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(method === "POST" ? { "content-type": "application/json" } : {}) }, ...(method === "POST" ? { body: "{}" } : {}), signal: AbortSignal.timeout(20_000) });
      const body: unknown = await response.json().catch(() => null);
      return { status: response.status, body: typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {} };
    } catch {
      return null;
    }
  };
}

const reached: Record<Exclude<PortSays, "open">, string> = {
  shut: "Something's at its address, but port 3001 is shut. Look under Settings, Support, IP control settings on the TV, and check the address in PROJECTOR_TVS is the TV's.",
  silent: "Nothing answered. Switch the TV on with its remote, and check the address in PROJECTOR_TVS is the TV's (it's in the TV's network settings).",
};

function errorIn(says: HubSays): string {
  if (says === null) return "The hub's API didn't answer.";
  return typeof says.body.error === "string" ? `${says.body.error}.` : `The hub answered ${says.status}.`;
}

export async function checkTv(parts: CheckParts): Promise<boolean> {
  const { say, hub } = parts;
  const lgs = (parts.tvs ?? []).filter((tv) => tv.kind === "lg");
  const named = parts.asked.trim().toLowerCase().replace(/ tv$/, "");
  const tv = named === "" && lgs.length === 1 ? lgs[0] : lgs.find((one) => one.name === named || one.id === named);
  if (parts.tvs === null) return say("PROJECTOR_TVS in api/.env can't be read. bash host/settings-check.sh hub says what's wrong with it."), false;
  if (lgs.length === 0) return say("No LG TV is set up. Add lg:, a name and the TV's address to PROJECTOR_TVS in api/.env, like lg:bedroom@192.168.1.31, then docker compose up -d --wait api."), false;
  if (tv === undefined) return say(`${named === "" ? "There's more than one LG TV" : "There's no LG TV with that name"}. Say which: bash host/tv-check.sh ${lgs.map((one) => one.name).join(", or bash host/tv-check.sh ")}`), false;

  say(`Checking the ${tv.name} TV. Nothing here shows its address or its key, so all of it can be pasted into a chat.`);
  const [used, old] = [await parts.port(tv.host, lgPort), await parts.port(tv.host, oldPort)];
  const older = old === "open" ? "Port 3000, the older one, is open too, but the hub doesn't use it." : "Port 3000, the older one, isn't, and the hub doesn't need it.";
  if (used !== "open") return say(`1. Can the hub reach it? No. ${reached[used]}${old === "open" ? " Port 3000, the older one, is open, but the hub won't use it, because it isn't encrypted." : ""}`), false;
  say(`1. Can the hub reach it? Yes, on port 3001. ${older}`);

  const hello = await parts.hello(tv.host);
  if (!hello.ok) return say("2. Does it talk like an LG TV? No: it took the call, but didn't say hello the way an LG TV does. Switch it off at the plug for a minute and run this again."), false;
  say(`2. Does it talk like an LG TV? Yes.${hello.version === null ? "" : ` It says its software is webOS ${hello.version}.`}`);

  const look = async (): Promise<Seen | string> => {
    const says = await hub("GET", "/projector/tvs");
    if (says === null || says.status !== 200) return errorIn(says);
    const one = (Array.isArray(says.body.tvs) ? (says.body.tvs as Array<Record<string, unknown>>) : []).find((each) => each.id === tv.id);
    if (one === undefined) return "The hub was started before this TV was in its settings: docker compose up -d --wait api, then run this again.";
    return { paired: one.paired === true, busy: typeof one.busy === "string" ? one.busy : null, problem: typeof one.problem === "string" ? one.problem : null, wakes: one.wakes === true };
  };
  let seen = await look();
  if (typeof seen === "string") return say(`3. Will it let the hub in? Couldn't ask. ${seen}`), false;
  if (seen.paired) say("3. Will it let the hub in? It already has.");
  else {
    if (seen.busy === null) {
      const started = await hub("POST", `/projector/tvs/${tv.id}/pair`);
      if (started === null || started.status !== 202) return say(`3. Will it let the hub in? Couldn't ask. ${errorIn(started)}`), false;
    }
    let told = false;
    for (let polls = 0; polls < mostPairPolls; polls++) {
      seen = await look();
      if (typeof seen === "string" || seen.busy === null) break;
      if (seen.busy === "ok" && !told) {
        told = true;
        say("3. Will it let the hub in? It's asking you now. Look at the TV and press OK with its remote (you have about two minutes)...");
      }
      await parts.pause(pairPollMs);
    }
    if (typeof seen === "string") return say(`   ${seen}`), false;
    if (!seen.paired) return say(`${told ? "  " : "3. Will it let the hub in?"} No. ${seen.problem === null ? "It didn't finish" : seen.problem}.`), false;
    say(`${told ? "  " : "3. Will it let the hub in?"} Yes.`);
  }
  if (seen.problem !== null && /couldn't be saved/.test(seen.problem)) return say(`4. Is the key kept? No. ${seen.problem}. Check that projector/ belongs to you: ls -ld projector`), false;
  say("4. Is the key kept? Yes, in projector/ on the server, where only the hub reads it.");

  const opened = await hub("POST", `/projector/tvs/${tv.id}/open`);
  if (opened === null || opened.status !== 200) {
    say(`5. Does it open the wall? No. ${errorIn(opened)}`);
    return false;
  }
  if (opened.body.told !== true) say("5. Does it open the wall? It didn't say. Look at the TV: if the wall isn't up, run this again.");
  else say("5. Does it open the wall? It says yes. Look at the TV: if it shows a certificate warning or a pairing code instead, that's once for this address.");
  const now = await look();
  const wakes = typeof now === "string" ? seen.wakes : now.wakes;
  say(`6. Can the hub switch it on? ${wakes ? "It knows how to try, and only trying shows if it works: press Off on the phone's TVs card, wait a minute, then On." : "Not when it's off: the TV didn't say which network card to wake, so use its remote for on."}`);
  return true;
}
