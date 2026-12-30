// @ts-check
import { picTile } from "./pic-tile.js";
import { briefs, pictures, toneOf } from "./place-map.js";

/** @param {string} id @returns {HTMLElement} */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {{ open: (sheet: HTMLDialogElement, from: HTMLElement) => void }} sheets
 */
export function createNunchukSlot(sheets) {
  const sheet = /** @type {HTMLDialogElement} */ (byId("nunchuk-sheet"));
  const card = byId("nunchuk-card");
  const home = /** @type {HTMLElement} */ (card.parentElement);
  const tile = picTile({ page: "nunchuk", name: "Nunchuk", art: pictures.nunchuk, tone: toneOf("workshop"), line: briefs.nunchuk, press: () => {
    byId("nunchuk-here").append(card);
    sheets.open(sheet, tile);
  } });
  tile.setAttribute("aria-haspopup", "dialog");
  tile.hidden = true;
  byId("make-tiles").append(tile);
  sheet.addEventListener("close", () => home.append(card));
  return {
    /** @param {boolean} on */
    show(on) {
      tile.hidden = !on;
      if (!on && sheet.open) sheet.close();
    },
  };
}
