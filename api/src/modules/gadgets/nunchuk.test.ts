import assert from "node:assert/strict";
import { test } from "node:test";
import { optionsFor } from "./options.js";
import { kindParts, manifestOf, programTexts } from "./pico.js";

test("a Nunchuk's Pico fetches all three of its files, the USB one too, and starts it before the Wi-Fi", () => {
  const files = manifestOf(kindParts.nunchuk).files.map((file) => file.as);
  assert.deepEqual(files, ["gadget_link.py", "gadget_main.py", "gadget_update.py", "part_nunchuk.py", "nunchuk.py", "nunchuk_usb.py", "drive_mix.py"]);
  assert.match(programTexts["gadget_main.py"] ?? "", /"nunchuk" in mine\.get\("parts", \[\]\)/);
});

test("its tilt and working only the hub are on until they're turned off, and are nobody else's settings", () => {
  assert.deepEqual(optionsFor(kindParts.nunchuk, {}), { tilt: true, hubonly: true });
  assert.deepEqual(optionsFor(kindParts.nunchuk, { tilt: false }), { tilt: false, hubonly: true });
  assert.deepEqual(optionsFor(kindParts.nunchuk, { hubonly: false }), { tilt: true, hubonly: false });
  assert.deepEqual(optionsFor(kindParts.controller, { tilt: false, hubonly: false }), {});
});
