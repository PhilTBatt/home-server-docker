import assert from "node:assert/strict";
import { test } from "node:test";
import { optionsFor } from "./options.js";
import { kindParts, manifestOf, programTexts } from "./pico.js";

test("a Nunchuk's Pico fetches all three of its files, the USB one too, and starts it before the Wi-Fi", () => {
  const files = manifestOf(kindParts.nunchuk).files.map((file) => file.as);
  assert.deepEqual(files, ["gadget_link.py", "gadget_main.py", "gadget_update.py", "part_nunchuk.py", "nunchuk.py", "nunchuk_usb.py", "drive_mix.py"]);
  assert.match(programTexts["gadget_main.py"] ?? "", /"nunchuk" in mine\.get\("parts", \[\]\)/);
});

test("its tilt is on until it's turned off, and is nobody else's setting", () => {
  assert.deepEqual(optionsFor(kindParts.nunchuk, {}), { tilt: true });
  assert.deepEqual(optionsFor(kindParts.nunchuk, { tilt: false }), { tilt: false });
  assert.deepEqual(optionsFor(kindParts.controller, { tilt: false }), {});
});
