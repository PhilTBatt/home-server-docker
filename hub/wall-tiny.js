// @ts-check

export const tinyAddress = "tiny/index.html?from=wall";
export const tinyOnClass = "wt-on";
/** @type {readonly (readonly [string, string])[]} */
export const tinyFrameRules = [
  ["class", "wt-frame"],
  ["title", "The tiny AI, writing a dinosaur story"],
  ["sandbox", "allow-scripts"],
  ["allow", "camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'"],
  ["referrerpolicy", "no-referrer"],
  ["inert", ""],
  ["src", tinyAddress],
];

/**
 * @param {{ page: string, tab: string } | null} up
 * @returns {boolean}
 */
export function tinyUp(up) {
  return up !== null && up.page === "how" && up.tab === "tiny";
}

function takeKeysBack() {
  setTimeout(() => {
    if (document.activeElement instanceof HTMLIFrameElement) document.activeElement.blur();
  }, 0);
}

/**
 * @param {HTMLElement} box
 * @param {boolean} on
 */
export function showTiny(box, on) {
  const frame = box.querySelector(`iframe.${tinyFrameRules[0][1]}`);
  if (on === (frame !== null)) return;
  box.classList.toggle(tinyOnClass, on);
  if (frame !== null) {
    window.removeEventListener("blur", takeKeysBack);
    frame.remove();
    return;
  }
  window.addEventListener("blur", takeKeysBack);
  const made = document.createElement("iframe");
  for (const [name, value] of tinyFrameRules) made.setAttribute(name, value);
  box.querySelector("canvas")?.after(made);
}
