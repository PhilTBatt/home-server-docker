import { render } from "preact";
import { Studio } from "./circuits/ui/studio.js";

const app = document.getElementById("cs-app");
const waiting = document.getElementById("cs-waiting");
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio />, app);
}
