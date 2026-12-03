import { keepBuiltPage, keptPrivateSay, keptUnreadableSay } from "./built-words.js";
import { builtListed, claudePagesListed, errorOf, hubAsk, hubOffNote, reasonOf, type CodeWordReply, type WallPageWords } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";

export const pageKeptSay = "Kept. It's in your pages on the phone.";
export const pageKeptAlreadySay = "That page is kept already.";
export const noPageToKeepSay = "There's no page on the wall to keep.";
export const thirtyKeptSay = "Thirty pages are kept already, so forget one in the app first.";
const keepFailed = "I couldn't keep that page.";

export async function keepClaudePage(token: string | null, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply | "none"> {
  if (token === null) return { say: keepFailed, note: hubOffNote };
  try {
    const { status, fields } = await hubAsk("/canvas/pages/keep", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" }, signal, url);
    if (status === 200) return { say: fields.already === true ? pageKeptAlreadySay : pageKeptSay };
    if (status === 409 && typeof fields.error === "string" && fields.error.startsWith("Thirty pages")) return { say: thirtyKeptSay };
    if (status === 409 || status === 404) return "none";
    if (status === 403) return { say: keptPrivateSay };
    if (status === 503) return { say: keptUnreadableSay, note: `the hub said: ${errorOf(fields, status)}` };
    return { say: keepFailed, note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: keepFailed, note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function keepShowingPage(token: string | null, pages: readonly WallPageWords[] | null | undefined, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (claudePagesListed(pages)) {
    const kept = await keepClaudePage(token, signal, url);
    if (kept !== "none") return kept;
    if (!builtListed(pages)) return { say: noPageToKeepSay };
  }
  return keepBuiltPage(token, signal, url);
}
