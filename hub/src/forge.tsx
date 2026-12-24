import { render } from "preact";
import { arrive } from "./studio/back.js";
import { Studio } from "./forge/ui/studio.js";

const app = document.getElementById("fg-app");
const waiting = document.getElementById("fg-waiting");
const wanted = new URLSearchParams(window.location.search).get("open");
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio open={wanted !== null && /^[0-9a-f]{8}$/.test(wanted) ? wanted : null} />, app);
}
