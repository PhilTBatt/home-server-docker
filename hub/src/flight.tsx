import { render } from "preact";
import { dropSecondTaps } from "../second-tap.js";
import { FlightPage } from "./flight/ui/flight-page.js";
import { arrive } from "./studio/back.js";

const app = document.getElementById("fl-app");
const waiting = document.getElementById("fl-waiting");
arrive(window);
dropSecondTaps(document);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<FlightPage />, app);
}
