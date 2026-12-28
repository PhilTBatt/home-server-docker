type PicoBoard = { name: string; file: string; drive: string; shell: string };

export const picoWH: PicoBoard = { name: "Pico WH", file: "RPI_PICO_W", drive: "RPI-RP2", shell: "Raspberry Pi Pico W" };
export const pico2W: PicoBoard = { name: "Pico 2 W", file: "RPI_PICO2_W", drive: "RP2350", shell: "Raspberry Pi Pico 2 W" };

const interpreter = "On the laptop: install Thonny from thonny.org. In Run, Configure interpreter..., choose MicroPython (Raspberry Pi Pico), leave the port on < Try to detect port automatically > and press OK. Then press Stop, the red stop sign.";
const ignored = "Done when: the drive goes away and stays away. If it comes back, that was the other board's file: a Pico ignores it without a word. This is needed once per board.";

export function newPicoSteps(pico: PicoBoard): string[] {
  const other = pico === picoWH ? pico2W : picoWH;
  return [
    `On the laptop: from micropython.org/download/${pico.file} get ${pico.file}-20260824-v1.29.0.uf2. It is MicroPython v1.29.0, the version the studio runs, built for the ${pico.name}. The board is in the file's name: one that starts ${other.file} is the ${other.name}'s. Done when: the file is in Downloads.`,
    `On the ${pico.name}: hold BOOTSEL while you plug its USB lead into the laptop, then let go. Done when: a drive called ${pico.drive} appears on the laptop. If it's called ${other.drive}, this is a ${other.name} and needs the ${other.file} file.`,
    `On the laptop: drag the .uf2 file onto the ${pico.drive} drive. ${ignored}`,
    `${interpreter} Done when: the shell at the bottom says MicroPython and ${pico.shell}, then >>>.`,
  ];
}

export const eitherPicoSteps: readonly string[] = [
  "On the laptop: from micropython.org/download/RPI_PICO_W get RPI_PICO_W-20260824-v1.29.0.uf2 for a Pico WH, or from micropython.org/download/RPI_PICO2_W get RPI_PICO2_W-20260824-v1.29.0.uf2 for the Pico 2 W. It is MicroPython v1.29.0, the version the studio runs. Done when: the file is in Downloads.",
  "On the Pico: hold BOOTSEL while you plug its USB lead into the laptop, then let go. Done when: a drive appears on the laptop. RPI-RP2 is a Pico WH and needs the RPI_PICO_W file. RP2350 is a Pico 2 W and needs the RPI_PICO2_W one.",
  `On the laptop: drag the .uf2 file onto that drive. ${ignored}`,
  `${interpreter} Done when: the shell at the bottom says MicroPython and Raspberry Pi Pico W, or Pico 2 W, then >>>.`,
];

export function setupFileSteps(pico: string, screen = false): string[] {
  return [
    `In Thonny: with the Pico plugged into the laptop${screen ? " and nothing plugged onto it" : ""}, choose File, Open..., then This computer if it asks, and open gadget-setup.py from Downloads. It is the only file this ${screen ? "controller" : "board"} needs. Don't run it yet. Done when: import machine is its first line.`,
    "In Thonny: press Stop, the red stop sign, on a new Pico too. It stops whatever the Pico is running. Done when: the last thing in the shell is >>>.",
    "In Thonny: straight away, press Run, the green button with the white arrow, once. A Pico with a program on it soon starts that again. Done when: the shell prints wrote and a file's name a few times, then Set up. Restarting.",
    "In Thonny: red words come next, PROBLEM IN THONNY'S BACK-END with EOF in them. That is normal: the Pico has restarted and Thonny has lost it. If there is no wrote above them, the old program got in first: pull the lead out and in, press Stop in the first few seconds, then Run. Once there is, close Thonny. Done when: you've seen Set up. Restarting. and Thonny is shut.",
    screen
      ? `On the ${pico}: pull its lead out, fit the screen board as the wiring steps say, then plug the lead back in. Not before now: an old program can hold a pin high that a button joins to ground, GP15 and the A button for one, and putting MicroPython on again leaves the old main.py there. The set-up file has just replaced it. Done when: the board sits level with the USB ends together, and the lead is back in.`
      : `On the ${pico}: pull its lead out, wait a moment, then plug it back in. Thonny can stop the new program while it looks for the Pico, and this starts it again. Done when: the lead is back in, with Thonny still shut.`,
    `On the laptop: delete gadget-setup.py. It holds your Wi-Fi password and the ${screen ? "controller" : "board"}'s token. Done when: it is nowhere on the laptop or in the repo.`,
  ];
}

export const stopTrouble = "Thonny loses the board about 8 seconds after you press Stop: that is the watchdog restarting it, as it would after a real hang, and nothing can switch it off. Type what you need straight after Stop, or press Stop again once it is back. For a new set-up file the same: Stop, then Run straight after. If red words come with no wrote above them, pull the lead out and in, press Stop in the first few seconds, then Run.";
export const neverHeard = "The Gadgets page never says Heard just now: Thonny can leave the new program stopped. Shut Thonny, pull the Pico's lead out, plug it back in and watch the Pico's own small light for a minute. It keeps blinking, or stops and starts again: it can't get on the Wi-Fi, so the name or password in the set-up file was wrong, or the board is out of range. A Pico joins 2.4 GHz networks only. It blinks for a few seconds, then stays off: it's on the Wi-Fi, so if the page still says nothing, the server's address was wrong. It never blinks: its program isn't on it. Whichever it is, make a new set-up file on the Gadgets page and run that one.";
