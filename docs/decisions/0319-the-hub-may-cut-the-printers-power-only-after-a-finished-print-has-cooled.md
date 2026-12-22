# 0319. The hub may cut the printer's power, only after a finished print has cooled

- Date: 2026-12-22
- Status: accepted

## Context
The printer sits switched on between prints, and a smart plug with a power meter would let the hub turn it off afterwards and say what each print cost in electricity. But the plug feeds a machine with two heaters and a fan that keeps cooling the nozzle after the heater goes off. Cutting power at the wrong moment ruins a print at best, and at worst stops the fan while the nozzle is hot, which cooks filament into the heat break. So the question is exactly when software may cut it, and who else may.

## Options considered
- Cut on a timer after the finish: simple, but a timer knows nothing about how hot the printer is. Not chosen.
- Cut when the plug's watts fall to an idle figure: works without the printer link, but the idle figure is a guess until the real printer is measured, and a paused print also draws little. Not chosen.
- Cut only on what the printer itself reports, and only after a print the hub saw finish: needs the link to be live, and does nothing when it isn't. Chosen.
- Let Jarvis or Claude Code switch the plug: no. Nothing a voice or a tool can reach cuts or restores power to a heater.
- Plug: a Shelly Plus Plug UK, read and switched over its own documented local HTTP API with its cloud off. A plug whose local protocol is undocumented was ruled out. The hub talks to it through a two-call adapter (`read`, `set`) so another make could be added.

## Decision
One switch, `PRINTER_PLUG`, off until the plug exists. The hub cuts the power only when all of these hold: the hub itself saw a print end as finished (never failed, stopped, or ended while it wasn't watching); "Turn off after prints" is ticked and "Leave it on this time" isn't; the hub isn't sending it the next print; the plug reads as on; the link to the printer is live with a report in the last five minutes; the printer says finished or idle (never preparing, printing or paused); the printer has said it isn't updating its own firmware; both heater targets are zero; and the nozzle and the bed have both stayed under the safe temperature (45 °C unless set) for three unbroken minutes. Anything it can't see counts as a reason not to cut, and what the printer said before the line dropped doesn't count as seen until it says it again. It gives up three hours after the finish, never cuts while the hub is locked down, and forgets a pending cut at a restart, when the card says that's why it was left on. After a failed print it leaves the power on and the ping says so.

"Turn off after prints" starts ticked: turning the switch on is already the deliberate act, and a plug that does nothing until a second tick would look broken. Both ticks, and the On and Off buttons, take only the phone's own login from the hub's own page. On is always allowed. Off by hand is refused in the middle of a print, during a firmware update and while the hub is sending the next print, and asks first when the printer is hot or the hub can't see it, which includes the few minutes after a dropped line before the printer has said again what it's doing. Jarvis and Claude Code only read the power and the watts.

## Confidence and the case against
Fairly sure of the rule; unsure of the numbers. Nothing here has met a real printer or a real plug. 45 °C is a common figure for when a PLA print lets go of the plate and well under where heat creep matters, but it is a default, not a measurement, and the A1's fan behaviour after a print is unverified. The strongest case against: a printer left on is harmless and cheap (a few watts), while any automatic power cut can go wrong in a way nobody thought of, so the safest rule is no rule. The answer is that every check fails towards leaving it on, and one tick turns the rule off.

The plug's password, when set, goes over plain HTTP as a SHA-256 digest (never the password itself), on the home network only. Anything on the Wi-Fi can still see that traffic, and a plug with no password can be switched by anything on the Wi-Fi, guests included.

## Consequences
The printer is off between prints, so the hub shows it as not answering until it's turned on again from the phone or at the plug; a print can't be started until then. Each print's record gains the energy it used, from the plug's counter at its start and end, priced with one setting; a print the hub didn't see start or end has none, rather than a figure for part of it or for the hours after. A power cut the hub didn't make (the plug's own button, a fuse) still looks like the printer vanishing mid-print. The stand-in plug in tests and the lab speaks the same HTTP shape, so the first day with the real one is a check of field names, not a rewrite.
