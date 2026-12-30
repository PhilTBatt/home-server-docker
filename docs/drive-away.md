# Away from home, and your own controller

What this is for: your Pico controller works anywhere you are, through your phone or your laptop, and it can drive the robot. The Nunchuk and the 3DS get out of the house the same way.

Three pieces, in the order you'd set them up:
1. **A second Wi-Fi** in the gadget, so it can join your hotspot when it isn't at home.
2. **A relay** on your phone or your laptop, which passes what the gadget says on to the hub through Tailscale. The gadget can't run Tailscale itself.
3. **Drive mode** on the controller.

## 1. Give the gadget your hotspot
On the hub's Gadgets page, tap the controller, then its three dots, then Set it up again. Fill in the form as before, then open **A second Wi-Fi, for away from home** and type your hotspot's name and password. Make the file and run it in Thonny as you did the first time: Stop, then Run straight after, and when the red words come, close Thonny, pull the lead out and plug it back in.

- Use your phone's hotspot or your laptop's. One of them, not both: a gadget holds two Wi-Fis, home's and one more.
- It has to be a **2.4 GHz** hotspot, with WPA2. A Pico can't see 5 GHz. On a Pixel: Settings, Network & internet, Hotspot & tethering, Wi-Fi hotspot, Speed & compatibility. On Windows: Settings, Network & internet, Mobile hotspot, Properties, Edit, Network band.
- Give the hotspot a password you use for nothing else. It's kept on the gadget in plain text, like your home one, so a lost controller means changing both.

It tries home first, then the hotspot. When home's Wi-Fi is back it goes home by itself, but never in the middle of a drive or just after you've pressed something. A gadget you leave as it is goes on working exactly as it did.

**Done when:** at home, the Gadgets page says Heard just now under it, as before.

## 2a. The relay on your laptop (Windows)
What it is: Windows can pass whatever arrives on one port to another address. These scripts tell it to do that for the hub, on your hotspot's address only.

**It needs an administrator** because the list of what Windows passes on, and its firewall, belong to the whole computer, so Windows lets only an administrator change either. If it's a work laptop, that may not be you, and it isn't the place for this: use your own.

Copy the scripts to the laptop once, with Tailscale on. In PowerShell:
```powershell
scp -r "your-server:docker/away" "$HOME\Downloads\"
```

Then, each time:
1. Turn on Tailscale, then Mobile hotspot. In the hotspot's settings turn off Power saving, or Windows turns the hotspot off when nothing has joined for a while.
2. Right-click Start, choose Terminal (Admin) or PowerShell (Admin), and run:
```powershell
powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\away\relay-on.ps1"
```
`-ExecutionPolicy Bypass` lets this one run read a script file, which Windows doesn't by default. It changes nothing for later.

**Done when:** it says `ON. The hub answers through this laptop's hotspot`, and how long that took.

To turn it off, in the same window:
```powershell
powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\away\relay-off.ps1"
```
**Done when:** it says `OFF. This laptop passes nothing on to the hub.`

It stays on until you do that, even if you shut the laptop or restart it, because Windows remembers what it was told to pass on. While the hotspot is off nothing can reach it, but turn it off when you're home.

To ask which it is at any time, with no administrator: the same line with `relay-check.ps1`. It says ON, OFF, or NOT WORKING and why.

If the hotspot has been off and on again, run `relay-on.ps1` again: it may have a new address, and Windows may have stopped listening.

## 2b. The relay on your phone (Android)
What it is: Termux is a small Linux in an app. One program in it listens on your hotspot and passes everything on to the hub. An app's own connections can use Tailscale, which the hotspot by itself can't.

Get Termux from [F-Droid](https://f-droid.org/en/packages/com.termux/), not from Google Play: that one is a different build. Then, once, in Termux:
```bash
pkg install socat
curl -O https://raw.githubusercontent.com/your-github-name/home-server-docker/main/away/relay.sh
```
`pkg install` is Termux's own way to add a program, and `curl -O` saves the script under its own name (`your-github-name` is the name in this repo's address).

And in Settings, Network & internet, Hotspot & tethering, Wi-Fi hotspot, switch **Turn off hotspot automatically** off, or the hotspot goes while your controller sleeps.

Then, each time: turn on Tailscale, turn Wi-Fi off, turn on the hotspot, and in Termux:
```bash
bash relay.sh
```
**Done when:** it says `ON. What's joined to this phone's hotspot can reach the hub`. Leave Termux open. To stop it: Ctrl and C, and it says OFF. Exit on Termux's own notification stops it too.

It may ask first whether Wi-Fi is turned off on the phone, because on some phones the hotspot and a Wi-Fi you've joined have the same kind of name. Type `y` only if it is: on a café's Wi-Fi, a `y` would open the relay to everybody there. If it says it can't tell which address is the hotspot's, it lists what the phone has and says what to type. It opens nothing until it's sure.

If the hotspot goes off, the relay stops and says so. Run it again once the hotspot is back.

## 3. Drive with your controller
While drive mode is on, the controller's screen changes by itself:

| On its screen | What it means |
|---|---|
| Driving, then a name | Who has the controls. You, or whoever else is holding on |
| The arc, and a number | How close the nearest thing straight ahead is. It turns amber close up |
| A line under it | Why it's stopped, or Hold A to drive. "Let go of A, then hold it again" means it was already held when the menu shut or somebody else stopped driving |
| Top speed | What the drive menu is set to |

- **Hold A** and use the joystick. Let go of A and it stops.
- **X** is the next view, **Y** the drive menu (the joystick moves, A picks, Y shuts it), **B** ends drive mode.
- To turn drive mode on from the controller: open its menu, pick Every page, then Drive mode (with The workbench and The printer), and it asks once. A is yes, B is no.
- `(away)` at the top means it's on the hotspot.

When drive mode is off, every button does what it always did.

## If it doesn't work
| The controller says | Try |
|---|---|
| No Wi-Fi | The hotspot isn't on, isn't on 2.4 GHz, or its name or password has changed since you set the gadget up |
| Can't find the hub | The relay isn't on. On the laptop, run `relay-check.ps1`. On the phone, look at Termux |
| The relay here isn't passing on my hub | Something else answers on port 8443. The gadget sent it nothing. Turn the relay off and on |
| Can't get the time | The hotspot has no internet yet. It needs the time to check the hub |

The first time on a hotspot takes longer, up to about half a minute, because it tries the hub's three places at home before the relay. After that it goes straight there.

## What the relay can see
Nothing you'd mind. The gadget checks the hub's certificate all the way through the relay, so the relay carries sealed bytes: it can tell that something is talking to `hub.home`, how much and when. Every byte of a whole drive was kept and searched, and no key, message or address was in it. What it opens, to whom, and why it was done this way: the record `relay-on-his-own-device` in `docs/decisions/`.

## Checked, and not
Run here, with the real programs: the controller's own program under MicroPython on a computer, `relay.sh` under Linux, the hub behind real certificates, on three separate networks.
- From your finger to the hub, a press on the wall takes about 27 thousandths of a second through the relay and 25 without it. Letting go of A takes 27 and 26. Most of that is the controller making sure the button really moved.
- With a hub made to answer 120 thousandths of a second late, as a poor signal might, letting go of A usually takes 32, sometimes 90, and 153 at worst. The robot also stops by itself when it hears nothing.
- On top of that comes the real distance: your mobile signal, and Tailscale's own path. `tailscale ping` says which path it's taking.

**Not tried by anybody yet:** the Windows scripts on Windows, `relay.sh` in Termux on a real phone, an Android hotspot with Tailscale on at the same time, and any of it on a real Pico.

The Windows scripts use only these, read on 26 December 2026: [netsh interface portproxy](https://learn.microsoft.com/en-us/windows-server/networking/technologies/netsh/netsh-interface-portproxy), [New-NetFirewallRule](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule), [Get-NetAdapter](https://learn.microsoft.com/en-us/powershell/module/netadapter/get-netadapter), [Get-NetIPAddress](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-netipaddress), [#Requires](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_requires) and [execution policies](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_execution_policies). Two things to know about them: portproxy listens on every address if it isn't given one, so the scripts always give it the hotspot's; and Microsoft's page doesn't say it needs an administrator or the IP Helper service, but it does need both, so `relay-on.ps1` asks for the first and starts the second.

## For whoever changes this
The notes are in `.claude/rules/drive-away.md`. The relay's tests: `bash away/relay.test.sh`.
