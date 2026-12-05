// @ts-check

export const roadmapStates = ["ok", "missing", "failed"];
export const roadmapSectionIds = ["planned", "progress", "built", "applied"];
export const roadmapMostItems = 40;
export const roadmapItemsShown = 7;
const roadmapTitles = /** @type {Record<string, string>} */ ({ planned: "Planned", progress: "In progress", built: "Built", applied: "Applied" });
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff<>]/;
const stamp = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
const numberPattern = /^\d{1,4}[a-z]?$/;
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

/**
 * @typedef {{ number: string | null, title: string, note: string | null }} RoadmapItem
 * @typedef {{ id: string, title: string, items: RoadmapItem[], more: number }} RoadmapSection
 * @typedef {{ kind: "roadmap", state: "ok" | "missing" | "failed", why: string | null, file: string, changedAt: string | null, sections: RoadmapSection[], next: (RoadmapItem & { section: string }) | null, skipped: number, cut: boolean }} RoadmapPage
 * @typedef {{ number: string, title: string, note: string }} RoadmapItemView
 * @typedef {{ id: string, title: string, count: string, items: RoadmapItemView[], more: string, empty: boolean }} RoadmapColumn
 * @typedef {{ headline: string, sub: string, tone: "ok" | "quiet" | "warn", columns: RoadmapColumn[], note: string }} RoadmapView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {string[]} keys
 * @returns {boolean}
 */
function keysAre(value, keys) {
  return isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isWords(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100_000;
}

/**
 * @param {unknown} value
 * @returns {value is RoadmapItem}
 */
function isItem(value) {
  return keysAre(value, ["number", "title", "note"]) && isObject(value) && (value.number === null || (typeof value.number === "string" && numberPattern.test(value.number))) && isWords(value.title, 100) && (value.note === null || isWords(value.note, 80));
}

/**
 * @param {unknown} value
 * @returns {value is RoadmapPage}
 */
export function isRoadmapPage(value) {
  if (!keysAre(value, ["kind", "state", "why", "file", "changedAt", "sections", "next", "skipped", "cut"]) || !isObject(value) || value.kind !== "roadmap") return false;
  if (!roadmapStates.includes(String(value.state)) || value.file !== "roadmap.md" || !isCount(value.skipped) || typeof value.cut !== "boolean") return false;
  if ((value.state === "ok") !== (value.why === null) || !(value.why === null || isWords(value.why, 120))) return false;
  if (!(value.changedAt === null || (typeof value.changedAt === "string" && stamp.test(value.changedAt) && Number.isFinite(Date.parse(value.changedAt))))) return false;
  const sections = value.sections;
  if (!Array.isArray(sections) || sections.length !== roadmapSectionIds.length) return false;
  const good = sections.every((section, at) => keysAre(section, ["id", "title", "items", "more"]) && isObject(section) && section.id === roadmapSectionIds[at] && section.title === roadmapTitles[roadmapSectionIds[at]] && Array.isArray(section.items) && section.items.length <= roadmapMostItems && section.items.every(isItem) && isCount(section.more));
  if (!good) return false;
  const next = value.next;
  if (next !== null && !(keysAre(next, ["number", "title", "note", "section"]) && isObject(next) && (next.section === "progress" || next.section === "planned") && isItem({ number: next.number, title: next.title, note: next.note }))) return false;
  return value.state === "ok" || sections.every((section) => isObject(section) && Array.isArray(section.items) && section.items.length === 0);
}

/**
 * @param {RoadmapItem} item
 * @returns {string}
 */
function itemWords(item) {
  return item.number === null ? item.title : `${item.number} · ${item.title}`;
}

/**
 * @param {RoadmapPage} page
 * @returns {RoadmapView}
 */
export function roadmapView(page) {
  const columns = page.sections.map((section) => {
    const total = section.items.length + section.more;
    const rest = total - Math.min(section.items.length, roadmapItemsShown);
    return {
      id: section.id,
      title: section.title,
      count: String(total),
      items: section.items.slice(0, roadmapItemsShown).map((item) => ({ number: item.number ?? "", title: item.title, note: item.note ?? "" })),
      more: rest > 0 ? `and ${rest} more` : "",
      empty: total === 0,
    };
  });
  const where = "From roadmap.md in the brain, kept by the planning chat";
  if (page.state === "missing") return { headline: "No build list yet", sub: "Add roadmap.md to the top of the brain, with Planned, In progress, Built and Applied sections", tone: "quiet", columns, note: where };
  if (page.state === "failed") return { headline: "Couldn't read the build list", sub: page.why ?? "The hub couldn't read roadmap.md just now", tone: "warn", columns, note: where };
  const next = page.next;
  const changed = page.changedAt === null ? "" : ` · changed ${day.format(new Date(page.changedAt))}`;
  const skipped = page.skipped === 0 ? "" : ` · ${page.skipped} ${page.skipped === 1 ? "line" : "lines"} not read`;
  const cut = page.cut ? " · only the start of a long file" : "";
  return {
    headline: next === null ? "Nothing planned right now" : `Next: ${itemWords(next)}`,
    sub: next === null ? "Everything on the list is built or applied" : [next.section === "progress" ? "In progress" : "First on the plan", next.note ?? ""].filter((part) => part !== "").join(" · "),
    tone: next === null ? "quiet" : "ok",
    columns,
    note: `${where}${changed}${skipped}${cut}`,
  };
}
