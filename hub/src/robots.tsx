import { render } from "preact";
import { arrive } from "./studio/back.js";
import { Studio } from "./robots/ui/studio.js";

const app = document.getElementById("rb-app");
const waiting = document.getElementById("rb-waiting");
const open = new URLSearchParams(location.search).get("open");
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio open={open} />, app);
}
