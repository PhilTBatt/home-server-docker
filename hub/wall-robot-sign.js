// @ts-check
import { createRobotSign } from "./robot-sign.js";

export const wallSignSays = "Jarvis is looking through the robot";

/** @type {ReturnType<typeof createRobotSign> | null} */
let sign = null;

/** @returns {ReturnType<typeof createRobotSign>} */
function made() {
  const pill = document.createElement("div");
  pill.id = "rs-sign";
  pill.className = "rs-sign";
  pill.setAttribute("role", "status");
  pill.hidden = true;
  (document.getElementById("stage") ?? document.body).append(pill);
  return createRobotSign({
    ask: (address, init) => fetch(address, init),
    show(looking) {
      pill.textContent = looking ? wallSignSays : "";
      pill.hidden = !looking;
    },
    seen: () => true,
  });
}

/** @param {{ jarvisDrives?: unknown } | null} picture */
export function showRobotSign(picture) {
  const on = picture?.jarvisDrives === true;
  if (!on && sign === null) return;
  sign ??= made();
  sign.use(on);
}
