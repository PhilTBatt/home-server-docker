import { render } from "preact";
import { dropSecondTaps } from "../second-tap.js";
import { ScanPage } from "./scan/ui/scan-page.js";
import { arrive } from "./studio/back.js";

const app = document.getElementById("sc-app");
const waiting = document.getElementById("sc-waiting");
arrive(window);
dropSecondTaps(document);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<ScanPage />, app);
}
