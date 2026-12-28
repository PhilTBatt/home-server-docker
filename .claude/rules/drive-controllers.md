---
paths:
  - "hub/drive-sticks*.js"
  - "hub/drive-try*"
  - "hub/drive-nunchuk*.js"
  - "hub/circuits/boards/nunchuk*.py"
  - "hub/circuits/boards/part_nunchuk.py"
  - "hub/nunchuk-*.js"
  - "api/src/modules/nunchuk/**"
---

# Drive mode's controllers and the Nunchuk

- `docs/drive-controllers.md` is the wiring, the steps and what each controller does. The messages, the rates and the table are drive mode's contract, in `hub/drive-shared.js` and `hub/drive-examples.json`.
- `hub/drive-sticks.js` is the only place a page reads a controller. Never read a pad, a drive key or a tilt anywhere else on a drive page, or two things will press one button. It holds the only rule for which one counts (`pick`): the one held keeps it until it's let go, then any other that's held, then one that has just started moving or had a button pressed (`taken`). One that's been leaning all along isn't in his hand: a Nunchuk put down reads as pushed for as long as it lies there.
- **Go is only ever true for something seen let go first** (`gates`), and never while the page is hidden or not in front (`awake`, `forget`). That `go: false` is the one message that doesn't wait for one already on its way: `n` makes the hub drop the older one if it lands second.
- While our own Nunchuk is plugged in (`plugged`) the sticks on the glass are hidden, let go of and not read, and `there` leaves them and the tilt out. Only the Nunchuk does it: some phones list things that aren't controllers.
- A press is an edge, and the hub counts edges, so a tap is queued (`waiting`) and sent as one message with the bit and one without. Never send `held` straight through: a tap shorter than a message would be lost, and two quick ones would be one. A tap whose message failed isn't sent again: the hub may have had it, and two of "faster" are worse than none.
- `calm` is worked out in there from `ageMs()`, and only while it's going, since a slowed push couldn't move the menu's highlight. The page mustn't do it again.
- A `standard` pad that shows the same for `stillMs` has its sticks put to rest (`silent`), as `host/pad.py` has it, because a browser shows a dead pad's last push till the computer drops it. **Its trigger and buttons stay as they are.** Saying `go: false` there would count as a real let-go, here and at the hub, and a twitch would then drive with a trigger nobody has let go of.
- A pad is read only with the `standard` mapping, or as our own Nunchuk by its name. Anything else is listed as one this browser doesn't know and never drives, because its trigger can't be told from its sticks.
- The Nunchuk over USB is found by "Nunchuk" in its name, never by its number: 2e8a:0005 is any Pico with MicroPython, and it has to stay that so Thonny finds it. `readNunchuk` knows the three ways browsers number it by how many buttons there are. Changing `SAYS`, the button bits or the axes in `nunchuk_usb.py` means changing that too, and `hub/drive-nunchuk-usb.test.js` has every byte.
- The last axis is a beat that's different in every report, with the thumb stick's up and down in its size (`beaten`, `pushOf`), missing out the older program's 25, 40 and 55 so that one reads as a stick at rest. It's there since a spare button would press Back or OK on an Android phone outside the hub. A browser shows a hung Pico's last report for ever, Z held and all, and this is the only thing that tells: keep it changing in every report, away from the middle, where Linux rounds to nothing, and under 0.6 of the way, where `host/pad.py` would call it a push of a stick on the wall. The buttons stay clear of the triggers for the same reason: a right trigger on the wall can be hold to talk.
- **The hub decides what a Nunchuk's button does, never a page or the Pico** (record 0376): `take` in `api/src/modules/nunchuk/hand.ts`. The set never changes while Z is held, Z counts only once it's been let go in the set it's in (`free`), and the stick has to come back to the middle after a change (`wait`). Every message goes on to `session.sticks`, with `go: false` and still sticks unless the set is the robot, or drive mode wouldn't know it had let go.
- Its presses go through `controlsSet.step`, which can't answer Jarvis's yes or no. Never give it a move that says yes or talks. It can pick Mute in the wall's menu like any controller; nothing there unmutes.
- A new button in a set changes `doesOf` in `sets.ts` too: it's the guide the phone draws, so nothing is written twice on the pages.
- A tap of Z is a let-go within `tapMostMs`, so a page or a wire that drops out mid-hold doesn't pick. One quicker than a message is sent late with everything else still (`quickZ`), never while the set's the robot. The page sends one still message (`postOwn`) before the first real one, or the hub would take Z for held since before.
- With guests here the hub passes on only stillness, whatever the set.
- `hub/nunchuk-pass.js` is how the app and the wall pass on one that's plugged in: `createSticks` with `only`, which reads no keyboard, pad or thumbs. `padHere` leaves it out by name, or the wall would read it as a controller as well.
- `machine.USBDevice` is used as it is, with no package. The built-in serial port is always kept (`BUILTIN_DEFAULT`), and C held at the start skips `nunchuk_usb` altogether. Never let either go: together they're the way back in.
- Whether a computer is on the other end of the lead is read from the chip's count of USB frames (`FRAMES`, a register that's the same on both Picos), because a charger never sends one and MicroPython doesn't say when a lead is pulled or a laptop sleeps.
- `part_nunchuk.py` is one or the other: with a computer on the lead it never posts sticks, or one press would count twice. `early` runs before the Wi-Fi (`gadget_main.py`), so it works with no Wi-Fi at all, and it goes on until the Wi-Fi is up and Z isn't held, so a new program on trial still gets to ask the hub.
- While Z is held on the lead, `step` doesn't return, so the update check can't stop the robot in the middle. Don't add anything slow to that loop. Over the Wi-Fi, what's sent is worked out as it's written (`body`, a function handed to `link.ask`), like a press's `ago`: a message that waited seconds for a connection must not say Z is still held.
- The Pico's milliseconds go round, so a time that's looked at much later is compared with `since` (`nunchuk.py`), never `ticks_diff` alone.
- Six bytes all 0 or all 255, or a tilt right at either end of its range, are never a reading: 0 is "pressed" for both buttons. One report never presses anything: `feel` in `nunchuk.py` wants Z in two running (letting go needs one), C the same in two running either way, and two without Z before a new hold can start (`free`).
- Everything in `nunchuk.py` that looks like a direction (`Level`, `Axis`) is right-handed: right, ahead, up. The Nunchuk's own numbers are left, back, up. `Axis` gives a twist the wrong way round if either side is made left-handed.
- `hub/drive-nunchuk-rig.js` is the made-up wires (a real one, a copy, a MotionPlus, an MPU-6050) and a made-up computer that sets the Pico up over USB as a real one does. The tests run the real MicroPython, so they take a minute or two.
