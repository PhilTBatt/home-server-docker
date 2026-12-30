import { render } from "preact";
import { dropSecondTaps } from "../second-tap.js";
import { LightPage } from "./benchlight/ui/light-page.js";
import { arrive } from "./studio/back.js";

const app = document.getElementById("bl-app");
const waiting = document.getElementById("bl-waiting");
arrive(window);
dropSecondTaps(document);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<LightPage />, app);
}
