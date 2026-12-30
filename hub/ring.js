// @ts-check

/**
 * @typedef {"ok" | "problem" | "unknown" | "unread" | "off"} PartState
 * @typedef {{ services: PartState, backup: PartState, alerts: PartState, worst: string | null, doctor: "ok" | "warn" | "problem" | null, fine: number | null, counted: number | null, backupAt: string | null, diskFree: number | null, alertsUp: number | null, backupOld?: boolean }} RingState
 * @typedef {{ name: string, state: "ok" | "warn" | "problem" | "off" }} Check
 * @typedef {{ title: string, count: string, line: string, look: boolean }} HealthFace
 */

const svgSpace = "http://www.w3.org/2000/svg";
const around = 2 * Math.PI * 80;
const gap = 18;
const ringColours = { services: "#5EE3B0", backup: "#8FA8FF", alerts: "#F5D547", problem: "#FF9F5A", unknown: "#3A4A63" };
/** @type {["services" | "backup" | "alerts", number, number][]} */
const arcs = [["services", 0, 200], ["backup", 218, 130], ["alerts", 366, around - 366 - gap]];

/**
 * @returns {RingState}
 */
export function newRing() {
  return { services: "unknown", backup: "unknown", alerts: "unknown", worst: null, doctor: null, fine: null, counted: null, backupAt: null, diskFree: null, alertsUp: null };
}

/**
 * @param {RingState} ring
 * @param {"services" | "backup" | "alerts"} part
 * @returns {string}
 */
export function ringColour(ring, part) {
  const state = ring[part];
  return state === "ok" ? ringColours[part] : state === "problem" ? ringColours.problem : ringColours.unknown;
}

/**
 * @param {RingState} ring
 * @returns {HealthFace}
 */
export function healthFace(ring) {
  const states = [ring.services, ring.backup, ring.alerts];
  const look = states.includes("problem");
  const unread = states.filter((state) => state === "unread").length;
  const problem = ring.worst !== null ? `Needs a look: ${ring.worst}` : ring.backup !== "problem" ? "An alert is up" : ring.backupOld === true ? "No recent backup" : "The backup failed";
  const parts = [
    ring.backupAt === null ? null : ring.backup === "problem" && ring.backupOld !== true ? `Backup failed ${ring.backupAt}` : `Backup ${ring.backupAt}`,
    ring.diskFree === null ? null : `${ring.diskFree}% disk free`,
    ring.alertsUp === null ? null : ring.alertsUp === 0 ? "no alerts" : `${ring.alertsUp} ${ring.alertsUp === 1 ? "alert" : "alerts"}`,
  ];
  return {
    title: look ? problem : states.includes("unknown") ? "Checking" : unread === states.length ? "Couldn't read the hub" : unread > 0 ? "Couldn't check everything" : "All good",
    count: ring.fine === null || ring.counted === null ? "-" : `${ring.fine}/${ring.counted}`,
    line: parts.filter((part) => part !== null).join(" · "),
    look,
  };
}

/**
 * @template {Check} T
 * @param {T[]} checks
 * @returns {T[]}
 */
export function worstFirst(checks) {
  const order = ["problem", "warn", "ok"];
  return order.flatMap((state) => checks.filter((check) => check.state === state));
}

/**
 * @param {Check[]} services
 * @returns {string}
 */
export function servicesWords(services) {
  const look = services.filter((check) => check.state !== "ok").length;
  return `${services.length} ${services.length === 1 ? "service" : "services"}, ${look === 0 ? "all fine" : look === 1 ? "1 needs a look" : `${look} need a look`}`;
}

/**
 * @param {RingState} ring
 * @param {{ size: number, thick: number, words: string | null }} how
 * @returns {SVGSVGElement}
 */
export function ringPicture(ring, how) {
  const svg = document.createElementNS(svgSpace, "svg");
  for (const [name, value] of Object.entries({ width: how.size, height: how.size, viewBox: "0 0 196 196", "aria-hidden": "true" })) svg.setAttribute(name, String(value));
  /** @param {Record<string, string | number>} more */
  const circle = (more) => {
    const one = document.createElementNS(svgSpace, "circle");
    for (const [name, value] of Object.entries({ cx: 98, cy: 98, r: 80, fill: "none", "stroke-width": how.thick, ...more })) one.setAttribute(name, String(value));
    svg.append(one);
  };
  circle({ stroke: "#1B2638" });
  for (const [part, from, long] of arcs) circle({ stroke: ringColour(ring, part), "stroke-dasharray": `${long} ${Math.ceil(around - long)}`, "stroke-dashoffset": -from, transform: "rotate(-90 98 98)", "stroke-linecap": "round", class: `ring-${part}` });
  if (how.words !== null) {
    const words = document.createElementNS(svgSpace, "text");
    for (const [name, value] of Object.entries({ x: 98, y: 111, "text-anchor": "middle", fill: "#E4ECF5", "font-size": 38, "font-weight": 700, class: "ring-words" })) words.setAttribute(name, String(value));
    words.textContent = how.words;
    svg.append(words);
  }
  return svg;
}
